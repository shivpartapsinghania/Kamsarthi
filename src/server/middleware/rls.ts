import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth.ts';
import { db } from '../database/db.ts';
import { DbOperations } from '../database/operations.ts';
import { logger } from '../services/logger.ts';

// RLS guard for Work Diary entries
export async function checkDiaryOwnership(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const diaryId = req.params.id;
    const currentUserId = req.user?.id;
    const currentUserRole = req.user?.role;

    if (!currentUserId) {
      return res.status(401).json({ error: 'Authentication required for RLS validation.', code: 'AUTH_REQUIRED' });
    }

    if (currentUserRole === 'admin') {
      return next();
    }

    const entry = await DbOperations.getWorkDiaryById(diaryId, req.userClient);
    if (!entry) {
      return res.status(404).json({ error: 'Work diary entry not found.', code: 'NOT_FOUND' });
    }

    const isOwner = entry.workerId === currentUserId;
    const isAssignedEmployer = Boolean(entry.employerId && entry.employerId === currentUserId);

    if (!isOwner && !isAssignedEmployer) {
      logger.security('RLS VIOLATION: Unauthorized attempt to access foreign work diary', {
        actorId: currentUserId,
        actorRole: currentUserRole,
        path: req.originalUrl,
        ip: req.ip,
        metadata: { targetDiaryId: diaryId, targetOwner: entry.workerId },
      });

      await db.appendAuditLog({
        id: `log_rls_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        actorId: currentUserId,
        actorRole: currentUserRole || 'unknown',
        action: 'RLS_SECURITY_VIOLATION_BLOCKED',
        details: `Blocked attempt to access private work diary ${diaryId} owned by ${entry.workerId}`,
        ipAddress: req.ip || '0.0.0.0',
      });

      return res.status(403).json({
        error: 'Access Denied: Row Level Security policy prevents accessing records belonging to another worker or contractor.',
        code: 'RLS_VIOLATION',
      });
    }

    next();
  } catch (err: any) {
    logger.error('Diary RLS check error', err);
    return res.status(500).json({ error: 'Authorization check failed.' });
  }
}

// RLS guard for Job Applications
export async function checkApplicationAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const appId = req.params.id;
    const currentUserId = req.user?.id;
    const currentUserRole = req.user?.role;

    if (!currentUserId) {
      return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    }

    if (currentUserRole === 'admin') return next();

    const application = await DbOperations.getApplicationById(appId, req.userClient);
    if (!application) {
      return res.status(404).json({ error: 'Job application not found.', code: 'NOT_FOUND' });
    }

    const isApplicant = application.workerId === currentUserId;
    const isEmployer = application.employerId === currentUserId;

    if (!isApplicant && !isEmployer) {
      logger.security('RLS VIOLATION: Unauthorized attempt to access job application', {
        actorId: currentUserId,
        actorRole: currentUserRole,
        path: req.originalUrl,
        metadata: { appId, applicantId: application.workerId, employerId: application.employerId },
      });

      await db.appendAuditLog({
        id: `log_rls_app_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: currentUserId,
        actorRole: currentUserRole || 'unknown',
        action: 'RLS_APPLICATION_ACCESS_BLOCKED',
        details: `Blocked unauthorized access to application ${appId}`,
        ipAddress: req.ip || '0.0.0.0',
      });

      return res.status(403).json({
        error: 'Access Denied: You do not have permission to inspect or modify this candidate application.',
        code: 'RLS_VIOLATION',
      });
    }

    next();
  } catch (err: any) {
    logger.error('Application RLS check error', err);
    return res.status(500).json({ error: 'Authorization check failed.' });
  }
}

// RLS guard for Complaints & Evidence (Reporter, Target, or Admin only)
export async function checkComplaintAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const complaintKey = req.params.id;
    const currentUserId = req.user?.id;
    const currentUserRole = req.user?.role;

    if (!currentUserId) {
      return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    }

    if (currentUserRole === 'admin') return next();

    const complaint = await DbOperations.getComplaintById(complaintKey, req.userClient);
    if (!complaint) {
      return res.status(404).json({ error: 'Complaint not found.', code: 'NOT_FOUND' });
    }

    const isReporter = complaint.reporterId === currentUserId;
    const isTarget = complaint.targetId === currentUserId;

    if (!isReporter && !isTarget) {
      logger.security('RLS VIOLATION: Unauthorized grievance/evidence access blocked', {
        actorId: currentUserId,
        actorRole: currentUserRole,
        path: req.originalUrl,
        metadata: { complaintKey },
      });

      await db.appendAuditLog({
        id: `log_rls_cmp_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: currentUserId,
        actorRole: currentUserRole || 'unknown',
        action: 'RLS_COMPLAINT_ACCESS_BLOCKED',
        details: `Blocked unauthorized grievance/evidence access for ${complaintKey}`,
        ipAddress: req.ip || '0.0.0.0',
      });

      return res.status(403).json({
        error: 'Access Denied: Only the complainant, involved party, or authorized welfare officers can access grievance evidence.',
        code: 'RLS_VIOLATION',
      });
    }

    next();
  } catch (err: any) {
    logger.error('Complaint RLS check error', err);
    return res.status(500).json({ error: 'Authorization check failed.' });
  }
}

// RLS guard for Uploaded Documents
export async function checkDocumentAccess(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const docId = req.params.id;
    const currentUserId = req.user?.id;
    const currentUserRole = req.user?.role;

    if (!currentUserId) {
      return res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    }

    if (currentUserRole === 'admin') return next();

    const doc = await DbOperations.getDocumentById(docId, req.userClient);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found.', code: 'NOT_FOUND' });
    }

    if (doc.userId !== currentUserId) {
      logger.security('RLS VIOLATION: Unauthorized document download/access blocked', {
        actorId: currentUserId,
        actorRole: currentUserRole,
        path: req.originalUrl,
        metadata: { docId, ownerId: doc.userId },
      });

      await db.appendAuditLog({
        id: `log_rls_doc_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: currentUserId,
        actorRole: currentUserRole || 'unknown',
        action: 'RLS_DOCUMENT_ACCESS_BLOCKED',
        details: `Blocked unauthorized attempt to access document ${docId} owned by ${doc.userId}`,
        ipAddress: req.ip || '0.0.0.0',
      });

      return res.status(403).json({
        error: "Access Denied: You do not have permission to access another user's KYC or private document.",
        code: 'RLS_VIOLATION',
      });
    }

    next();
  } catch (err: any) {
    logger.error('Document RLS check error', err);
    return res.status(500).json({ error: 'Authorization check failed.' });
  }
}

// Data Masking Filter (DPDP 2023 Compliance)
export function maskWorkerProfileForPublic(profile: any, currentUserId?: string, userRole?: string) {
  const isSelf = profile.userId === currentUserId;
  const isAdmin = userRole === 'admin';

  if (isSelf || isAdmin) {
    return profile;
  }

  return {
    ...profile,
    currentLocation: {
      ...profile.currentLocation,
      lat: Math.round(profile.currentLocation.lat * 100) / 100,
      lng: Math.round(profile.currentLocation.lng * 100) / 100,
    },
    emergencyContacts: undefined,
  };
}
