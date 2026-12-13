import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { Request } from 'express';
import { UploadedDocument } from '../database/db.ts';
import { DbOperations } from '../database/operations.ts';
import { getServiceAdminClient, isSupabaseAdminConfigured } from '../database/supabase.ts';
import { AuthenticatedRequest } from '../middleware/auth.ts';
import { config } from '../config/env.ts';
import { logger } from './logger.ts';

const UPLOAD_DIR = path.resolve(config.upload.uploadDir);

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o700 });
}

const storage = multer.memoryStorage();

const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  if (config.upload.allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new Error(
        `Invalid file type (${file.mimetype}). Only JPEG, PNG, WebP, and PDF documents are permitted.`
      )
    );
  }
};

export const upload = multer({
  storage,
  limits: {
    fileSize: config.upload.maxFileSize,
    files: 1,
  },
  fileFilter,
});

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  const hex = buffer.subarray(0, 4).toString('hex').toLowerCase();
  if (mimeType === 'image/jpeg') return hex.startsWith('ffd8ff');
  if (mimeType === 'image/png') return hex === '89504e47';
  if (mimeType === 'application/pdf') return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  if (mimeType === 'image/webp') {
    return buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

export class StorageService {
  public static async saveDocument(
    req: AuthenticatedRequest,
    file: Express.Multer.File,
    documentType: UploadedDocument['documentType']
  ): Promise<UploadedDocument> {
    if (!req.user?.id) {
      throw new Error('Authentication required to upload documents.');
    }
    const userId = req.user.id;

    if (!validateMagicBytes(file.buffer, file.mimetype)) {
      throw new Error('Uploaded file content signature does not match declared MIME type.');
    }

    const hash = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const baseName = path.basename(file.originalname);
    const safeExt = path.extname(baseName).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const sanitizedFilename = `${documentType.toLowerCase()}_${userId}_${hash.substring(0, 12)}${safeExt}`;

    let storagePath = path.join(UPLOAD_DIR, sanitizedFilename);
    let storageBucket = 'local_vault';
    let remoteStoragePath: string | null = null;

    // Production documents must live in durable private object storage. Local disk
    // is only a development fallback because serverless/ephemeral filesystems are not durable.
    if (isSupabaseAdminConfigured()) {
      const remotePath = `${userId}/${sanitizedFilename}`;
      const sb = getServiceAdminClient();
      const { error } = await sb.storage.from('documents').upload(remotePath, file.buffer, {
        contentType: file.mimetype,
        upsert: true,
      });
      if (!error) {
        storagePath = remotePath;
        storageBucket = 'documents';
        remoteStoragePath = remotePath;
      } else if (config.isProduction) {
        logger.error('Private document storage is unavailable in production', error, {
          context: 'StorageService',
        });
        throw new Error('REMOTE_STORAGE_UNAVAILABLE: Document storage is temporarily unavailable. Please retry later.');
      } else {
        logger.warn('Supabase Storage upload failed; using development-only local vault', {
          context: 'StorageService',
          metadata: { error: error.message },
        });
        fs.writeFileSync(storagePath, file.buffer, { mode: 0o600 });
      }
    } else if (config.isProduction) {
      throw new Error('REMOTE_STORAGE_UNAVAILABLE: Private Supabase Storage is required for production document uploads.');
    } else {
      fs.writeFileSync(storagePath, file.buffer, { mode: 0o600 });
    }

    const docRecord: UploadedDocument = {
      id: `doc_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
      userId,
      documentType,
      originalName: baseName.replace(/[^a-zA-Z0-9._-]/g, '_'),
      sanitizedFilename,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      sha256Checksum: hash,
      storagePath,
      storageBucket,
      isVerified: false,
      uploadedAt: new Date().toISOString(),
    };

    try {
      await DbOperations.saveDocumentRecord(docRecord, {
        id: `log_upload_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: userId,
        actorRole: req.user.role,
        action: 'DOCUMENT_UPLOADED_SECURE',
        details: `Uploaded ${documentType} (${docRecord.originalName}, ${file.size} bytes). SHA256: ${hash.substring(0, 16)}...`,
        ipAddress: req.ip || '0.0.0.0',
      });
    } catch (error) {
      // Avoid orphaned private objects if the metadata/audit transaction fails.
      if (remoteStoragePath && isSupabaseAdminConfigured()) {
        await getServiceAdminClient().storage.from('documents').remove([remoteStoragePath]).catch(() => {});
      }
      throw error;
    }

    logger.info(`Secure document stored: ${docRecord.id}`, {
      actorId: userId,
      context: 'StorageService',
      metadata: { documentType, checksum: hash, sizeBytes: file.size, bucket: storageBucket },
    });

    return docRecord;
  }
}
