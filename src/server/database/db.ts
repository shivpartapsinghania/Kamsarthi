import crypto from 'node:crypto';
import fs from 'fs';
import path from 'path';
import {
  User,
  WorkerProfile,
  EmployerProfile,
  JobPosting,
  JobApplication,
  WorkDiaryEntry,
  GovernmentScheme,
  NewsArticle,
  LearningResource,
  Complaint,
  AuditLog,
  WorkerJobAlertPreferences,
  JobNotification,
  EvidenceItem,
  AccountAppeal,
  GovernmentInfoItem,
  PaymentRecord,
  FeedSyncRun,
} from '../../types/index.ts';
import { config } from '../config/env.ts';
import { logger } from '../services/logger.ts';
import {
  getDevDemoSeed,
  getPublicReferenceSeed,
  PersistentDataset,
  UploadedDocument,
  BackgroundJobLock,
  BackgroundJobExecution,
} from './seedData.ts';
import {
  getPgPool,
  getServiceAdminClient,
  isPostgresPoolConfigured,
  isSupabaseAdminConfigured,
  withPgTransaction,
} from './supabase.ts';

export type { UploadedDocument, BackgroundJobLock, BackgroundJobExecution };

// Haversine distance formula (PostGIS ST_DistanceSphere parity)
export function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function normalizeDatasetDefaults(raw: Partial<PersistentDataset>): PersistentDataset {
  const pub = getPublicReferenceSeed();
  return {
    users: raw.users || [],
    workerProfiles: raw.workerProfiles || [],
    employerProfiles: raw.employerProfiles || [],
    jobPostings: raw.jobPostings || [],
    jobApplications: raw.jobApplications || [],
    workDiaryEntries: raw.workDiaryEntries || [],
    governmentSchemes:
      raw.governmentSchemes && raw.governmentSchemes.length > 0 ? raw.governmentSchemes : pub.governmentSchemes,
    newsArticles: raw.newsArticles && raw.newsArticles.length > 0 ? raw.newsArticles : pub.newsArticles,
    learningResources:
      raw.learningResources && raw.learningResources.length > 0 ? raw.learningResources : pub.learningResources,
    complaints: raw.complaints || [],
    auditLogs: raw.auditLogs || [],
    workerAlertPreferences: raw.workerAlertPreferences || [],
    jobNotifications: raw.jobNotifications || [],
    uploadedDocuments: raw.uploadedDocuments || [],
    evidenceItems: raw.evidenceItems || [],
    accountAppeals: raw.accountAppeals || [],
    governmentInfoItems:
      raw.governmentInfoItems && raw.governmentInfoItems.length > 0
        ? raw.governmentInfoItems
        : pub.governmentInfoItems,
    paymentRecords: raw.paymentRecords || [],
    backgroundJobLocks: raw.backgroundJobLocks || [],
    backgroundJobExecutions: raw.backgroundJobExecutions || [],
    feedSyncRuns: raw.feedSyncRuns || [],
  };
}

/**
 * Persistent Database Repository
 * - Production: Strictly PostgreSQL / Supabase (never falls back to demo disk storage).
 * - Local Dev/Test (when neither PG nor Supabase configured): Every read/write goes directly
 *   against the atomic disk store on DEV_STORE_PATH so separate server instances & restarts stay consistent.
 */
class Database {
  public users: User[] = [];
  public workerProfiles: WorkerProfile[] = [];
  public employerProfiles: EmployerProfile[] = [];
  public jobPostings: JobPosting[] = [];
  public jobApplications: JobApplication[] = [];
  public workDiaryEntries: WorkDiaryEntry[] = [];
  public governmentSchemes: GovernmentScheme[] = [];
  public newsArticles: NewsArticle[] = [];
  public learningResources: LearningResource[] = [];
  public complaints: Complaint[] = [];
  public auditLogs: AuditLog[] = [];
  public workerAlertPreferences: WorkerJobAlertPreferences[] = [];
  public jobNotifications: JobNotification[] = [];
  public uploadedDocuments: UploadedDocument[] = [];
  public evidenceItems: EvidenceItem[] = [];
  public accountAppeals: AccountAppeal[] = [];
  public governmentInfoItems: GovernmentInfoItem[] = [];
  public paymentRecords: PaymentRecord[] = [];
  public backgroundJobLocks: BackgroundJobLock[] = [];
  public backgroundJobExecutions: BackgroundJobExecution[] = [];
  public feedSyncRuns: FeedSyncRun[] = [];

  private isTransactionActive = false;

  constructor() {
    this.bootstrapSync();
  }

  public getStorageBackend(): 'postgresql' | 'supabase_rest' | 'dev_disk_store' {
    if (isPostgresPoolConfigured()) return 'postgresql';
    if (isSupabaseAdminConfigured()) return 'supabase_rest';
    return 'dev_disk_store';
  }

  public isUsingDevDiskStore(): boolean {
    return !config.isProduction && !isPostgresPoolConfigured() && !isSupabaseAdminConfigured();
  }

  private assertNotUnconfiguredProduction() {
    if (config.isProduction && !isPostgresPoolConfigured() && !isSupabaseAdminConfigured()) {
      throw new Error('PRODUCTION_DB_NOT_CONFIGURED: Persistent PostgreSQL/Supabase credentials are required.');
    }
  }

  private bootstrapSync() {
    if (config.isProduction) {
      const pub = getPublicReferenceSeed();
      this.governmentSchemes = pub.governmentSchemes;
      this.newsArticles = pub.newsArticles;
      this.learningResources = pub.learningResources;
      this.governmentInfoItems = pub.governmentInfoItems;
      return;
    }

    if (this.isUsingDevDiskStore()) {
      const storePath = path.resolve(config.database.devStorePath);
      if (fs.existsSync(storePath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8')) as Partial<PersistentDataset>;
          this.applyDataset(normalizeDatasetDefaults(parsed));
          return;
        } catch (err) {
          logger.warn('Failed to read dev persistence store, re-initializing dev fixtures', {
            context: 'Database',
            metadata: { error: String(err) },
          });
        }
      }
      const seeded = normalizeDatasetDefaults(getDevDemoSeed());
      this.applyDataset(seeded);
      this.writeDevStoreAtomic(seeded);
    } else {
      const pub = getPublicReferenceSeed();
      this.governmentSchemes = pub.governmentSchemes;
      this.newsArticles = pub.newsArticles;
      this.learningResources = pub.learningResources;
      this.governmentInfoItems = pub.governmentInfoItems;
    }
  }

  public async initializeFromRemote(): Promise<void> {
    this.assertNotUnconfiguredProduction();
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query('SELECT 1');
      logger.info('PostgreSQL connection verified', { context: 'Database' });
    } else if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('users').select('id', { count: 'exact', head: true });
      if (error) {
        throw new Error(`Supabase connection verification failed: ${error.message}`);
      }
      logger.info('Supabase database connection verified', { context: 'Database' });
    } else if (!config.isProduction) {
      this.readDevStoreSync();
    }
  }

  public reloadFromDevDisk(): void {
    if (!this.isUsingDevDiskStore()) return;
    this.readDevStoreSync();
  }

  public resetDevStoreToSeed(): void {
    if (config.isProduction) {
      throw new Error('Cannot reset production database.');
    }
    const seeded = normalizeDatasetDefaults(getDevDemoSeed());
    this.applyDataset(seeded);
    if (this.isUsingDevDiskStore()) {
      this.writeDevStoreAtomic(seeded);
    }
  }

  public readDevStoreSync(): PersistentDataset {
    if (config.isProduction) {
      throw new Error('Dev disk store access is forbidden in production.');
    }
    const storePath = path.resolve(config.database.devStorePath);
    if (!fs.existsSync(storePath)) {
      const seeded = normalizeDatasetDefaults(getDevDemoSeed());
      this.writeDevStoreAtomic(seeded);
      this.applyDataset(seeded);
      return seeded;
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const normalized = normalizeDatasetDefaults(JSON.parse(raw) as Partial<PersistentDataset>);
    this.applyDataset(normalized);
    return normalized;
  }

  public writeDevStoreAtomic(dataset: PersistentDataset): void {
    if (!this.isUsingDevDiskStore()) return;
    const storePath = path.resolve(config.database.devStorePath);
    const dir = path.dirname(storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tempPath = `${storePath}.tmp_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    fs.writeFileSync(tempPath, JSON.stringify(dataset, null, 2), { mode: 0o600 });
    fs.renameSync(tempPath, storePath);
  }

  public mutateDevStoreSync<T>(mutator: (dataset: PersistentDataset) => T): T {
    const dataset = this.readDevStoreSync();
    const snapshot = JSON.stringify(dataset);
    try {
      const result = mutator(dataset);
      this.applyDataset(dataset);
      this.writeDevStoreAtomic(dataset);
      return result;
    } catch (err) {
      this.applyDataset(JSON.parse(snapshot));
      throw err;
    }
  }

  public applyDataset(data: PersistentDataset) {
    this.users = data.users;
    this.workerProfiles = data.workerProfiles;
    this.employerProfiles = data.employerProfiles;
    this.jobPostings = data.jobPostings;
    this.jobApplications = data.jobApplications;
    this.workDiaryEntries = data.workDiaryEntries;
    this.governmentSchemes = data.governmentSchemes;
    this.newsArticles = data.newsArticles;
    this.learningResources = data.learningResources;
    this.complaints = data.complaints;
    this.auditLogs = data.auditLogs;
    this.workerAlertPreferences = data.workerAlertPreferences;
    this.jobNotifications = data.jobNotifications;
    this.uploadedDocuments = data.uploadedDocuments;
    this.evidenceItems = data.evidenceItems;
    this.accountAppeals = data.accountAppeals;
    this.governmentInfoItems = data.governmentInfoItems;
    this.paymentRecords = data.paymentRecords || [];
    this.backgroundJobLocks = data.backgroundJobLocks || [];
    this.backgroundJobExecutions = data.backgroundJobExecutions || [];
    this.feedSyncRuns = data.feedSyncRuns || [];
  }

  public async persist(): Promise<void> {
    if (this.isUsingDevDiskStore()) {
      const payload: PersistentDataset = normalizeDatasetDefaults({
        users: this.users,
        workerProfiles: this.workerProfiles,
        employerProfiles: this.employerProfiles,
        jobPostings: this.jobPostings,
        jobApplications: this.jobApplications,
        workDiaryEntries: this.workDiaryEntries,
        governmentSchemes: this.governmentSchemes,
        newsArticles: this.newsArticles,
        learningResources: this.learningResources,
        complaints: this.complaints,
        auditLogs: this.auditLogs,
        workerAlertPreferences: this.workerAlertPreferences,
        jobNotifications: this.jobNotifications,
        uploadedDocuments: this.uploadedDocuments,
        evidenceItems: this.evidenceItems,
        accountAppeals: this.accountAppeals,
        governmentInfoItems: this.governmentInfoItems,
        paymentRecords: this.paymentRecords,
        backgroundJobLocks: this.backgroundJobLocks,
        backgroundJobExecutions: this.backgroundJobExecutions,
        feedSyncRuns: this.feedSyncRuns,
      });
      this.writeDevStoreAtomic(payload);
    }
  }

  public async transaction<T>(operation: () => Promise<T> | T): Promise<T> {
    if (this.isTransactionActive) {
      return await operation();
    }

    this.isTransactionActive = true;
    const preSnapshot = this.isUsingDevDiskStore() ? JSON.stringify(this.readDevStoreSync()) : null;
    const startTime = Date.now();

    try {
      const result = await operation();
      this.isTransactionActive = false;
      await this.persist();
      logger.info('Database transaction committed successfully', {
        context: 'DatabaseTransaction',
        durationMs: Date.now() - startTime,
      });
      return result;
    } catch (err: any) {
      if (preSnapshot && this.isUsingDevDiskStore()) {
        const restored = normalizeDatasetDefaults(JSON.parse(preSnapshot));
        this.applyDataset(restored);
        this.writeDevStoreAtomic(restored);
      }
      this.isTransactionActive = false;
      logger.error('Database transaction aborted and rolled back cleanly', err, {
        context: 'DatabaseTransaction',
        durationMs: Date.now() - startTime,
      });
      throw err;
    }
  }

  // --- PERSISTENT REPOSITORY METHODS ---

  public async appendAuditLog(entry: AuditLog): Promise<void> {
    this.assertNotUnconfiguredProduction();
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query(
        `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
        [entry.id, entry.timestamp, entry.actorId, entry.actorRole, entry.action, entry.details, entry.ipAddress || '0.0.0.0']
      );
      return;
    }
    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('audit_logs').insert({
        id: entry.id,
        timestamp: entry.timestamp,
        actor_id: entry.actorId,
        actor_role: entry.actorRole,
        action: entry.action,
        details: entry.details,
        ip_address: entry.ipAddress || '0.0.0.0',
      });
      if (error) throw new Error(`Failed to insert audit log: ${error.message}`);
      return;
    }
    this.mutateDevStoreSync((ds) => {
      ds.auditLogs.unshift(entry);
    });
  }

  public async findUserByAuthUserId(authUserId: string): Promise<User | undefined> {
    this.assertNotUnconfiguredProduction();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.users WHERE auth_user_id = $1 LIMIT 1', [authUserId]);
      return res.rows[0] ? mapPgUser(res.rows[0]) : undefined;
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('users')
        .select('*')
        .eq('auth_user_id', authUserId)
        .maybeSingle();
      if (error) throw new Error(`Failed to query user by authUserId: ${error.message}`);
      return data ? mapPgUser(data) : undefined;
    }
    const ds = this.readDevStoreSync();
    return ds.users.find((u) => u.authUserId === authUserId);
  }

  public async findUserById(userId: string): Promise<User | undefined> {
    this.assertNotUnconfiguredProduction();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.users WHERE id = $1 LIMIT 1', [userId]);
      return res.rows[0] ? mapPgUser(res.rows[0]) : undefined;
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient().from('users').select('*').eq('id', userId).maybeSingle();
      if (error) throw new Error(`Failed to query user by id: ${error.message}`);
      return data ? mapPgUser(data) : undefined;
    }
    const ds = this.readDevStoreSync();
    return ds.users.find((u) => u.id === userId);
  }

  public async saveUserWithProfile(params: {
    user: User;
    workerProfile?: WorkerProfile;
    employerProfile?: EmployerProfile;
    preferences?: WorkerJobAlertPreferences;
  }): Promise<void> {
    this.assertNotUnconfiguredProduction();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(async (client) => {
        await client.query(
          `INSERT INTO public.users (id, auth_user_id, name, phone_masked, phone_hash, role, email, preferred_language, city, state, verified_mobile, verified_identity, verified_business, verified_skills, kyc_status, status, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, role=EXCLUDED.role, city=EXCLUDED.city, state=EXCLUDED.state, phone_masked=EXCLUDED.phone_masked, phone_hash=EXCLUDED.phone_hash, verified_business=EXCLUDED.verified_business, updated_at=NOW()`,
          [
            params.user.id,
            params.user.authUserId || null,
            params.user.name,
            params.user.phone,
            params.user.phoneHash || '',
            params.user.role,
            params.user.email || null,
            params.user.preferredLanguage,
            params.user.city,
            params.user.state,
            params.user.verifiedBadges.mobile,
            params.user.verifiedBadges.identity,
            params.user.verifiedBadges.business,
            params.user.verifiedBadges.skills,
            params.user.kycStatus,
            params.user.status || 'active',
            params.user.createdAt,
          ]
        );
        if (params.workerProfile) {
          const wp = params.workerProfile;
          await client.query(
            `INSERT INTO public.worker_profiles (user_id, occupation, skills, experience_years, expected_daily_wage, availability, rating, completed_jobs_count, latitude, longitude, geom, city, area, state, pincode, emergency_contacts)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, ST_SetSRID(ST_MakePoint($10, $9), 4326), $11,$12,$13,$14,$15)
             ON CONFLICT (user_id) DO UPDATE SET occupation=EXCLUDED.occupation, skills=EXCLUDED.skills, expected_daily_wage=EXCLUDED.expected_daily_wage, updated_at=NOW()`,
            [
              wp.userId,
              wp.occupation,
              wp.skills,
              wp.experienceYears,
              wp.expectedDailyWage,
              wp.availability,
              wp.rating,
              wp.completedJobsCount,
              wp.currentLocation.lat,
              wp.currentLocation.lng,
              wp.currentLocation.city,
              wp.currentLocation.area,
              wp.currentLocation.state,
              wp.currentLocation.pincode,
              JSON.stringify(wp.emergencyContacts || []),
            ]
          );
        }
        if (params.employerProfile) {
          const ep = params.employerProfile;
          await client.query(
            `INSERT INTO public.employer_profiles (user_id, company_name, business_type, gstin, business_address, verified_at, rating, total_hires)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT (user_id) DO UPDATE SET company_name=EXCLUDED.company_name, business_type=EXCLUDED.business_type, gstin=EXCLUDED.gstin, business_address=EXCLUDED.business_address, updated_at=NOW()`,
            [ep.userId, ep.companyName, ep.businessType, ep.gstin || null, ep.businessAddress, ep.verifiedAt || null, ep.rating, ep.totalHires]
          );
        }
        if (params.preferences) {
          const pr = params.preferences;
          await client.query(
            `INSERT INTO public.worker_alert_preferences (user_id, enabled, preferred_trades, max_radius_km, min_daily_wage, alert_sound)
             VALUES ($1,$2,$3,$4,$5,$6)
             ON CONFLICT (user_id) DO NOTHING`,
            [pr.userId, pr.enabled, pr.preferredTrades, pr.maxRadiusKm, pr.minDailyWage, pr.alertSound]
          );
        }
      });
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { error: uErr } = await sb.from('users').upsert({
        id: params.user.id,
        auth_user_id: params.user.authUserId || null,
        name: params.user.name,
        phone_masked: params.user.phone,
        phone_hash: params.user.phoneHash || '',
        role: params.user.role,
        email: params.user.email || null,
        preferred_language: params.user.preferredLanguage,
        city: params.user.city,
        state: params.user.state,
        verified_mobile: params.user.verifiedBadges.mobile,
        verified_identity: params.user.verifiedBadges.identity,
        verified_business: params.user.verifiedBadges.business,
        verified_skills: params.user.verifiedBadges.skills,
        kyc_status: params.user.kycStatus,
        status: params.user.status || 'active',
        created_at: params.user.createdAt,
      });
      if (uErr) throw new Error(`Failed to upsert user: ${uErr.message}`);

      if (params.workerProfile) {
        const wp = params.workerProfile;
        const { error: wpErr } = await sb.from('worker_profiles').upsert({
          user_id: wp.userId,
          occupation: wp.occupation,
          skills: wp.skills,
          experience_years: wp.experienceYears,
          expected_daily_wage: wp.expectedDailyWage,
          availability: wp.availability,
          rating: wp.rating,
          completed_jobs_count: wp.completedJobsCount,
          latitude: wp.currentLocation.lat,
          longitude: wp.currentLocation.lng,
          city: wp.currentLocation.city,
          area: wp.currentLocation.area,
          state: wp.currentLocation.state,
          pincode: wp.currentLocation.pincode,
          emergency_contacts: wp.emergencyContacts || [],
        });
        if (wpErr) throw new Error(`Failed to upsert worker profile: ${wpErr.message}`);
      }

      if (params.employerProfile) {
        const ep = params.employerProfile;
        const { error: epErr } = await sb.from('employer_profiles').upsert({
          user_id: ep.userId,
          company_name: ep.companyName,
          business_type: ep.businessType,
          gstin: ep.gstin || null,
          business_address: ep.businessAddress,
          verified_at: ep.verifiedAt || null,
          rating: ep.rating,
          total_hires: ep.totalHires,
        });
        if (epErr) throw new Error(`Failed to upsert employer profile: ${epErr.message}`);
      }

      if (params.preferences) {
        const pr = params.preferences;
        const { error: prErr } = await sb.from('worker_alert_preferences').upsert({
          user_id: pr.userId,
          enabled: pr.enabled,
          preferred_trades: pr.preferredTrades,
          max_radius_km: pr.maxRadiusKm,
          min_daily_wage: pr.minDailyWage,
          alert_sound: pr.alertSound,
        });
        if (prErr) throw new Error(`Failed to upsert alert preferences: ${prErr.message}`);
      }
      return;
    }

    this.mutateDevStoreSync((ds) => {
      const existingIdx = ds.users.findIndex((u) => u.id === params.user.id);
      if (existingIdx >= 0) ds.users[existingIdx] = params.user;
      else ds.users.unshift(params.user);

      if (params.workerProfile) {
        const wpIdx = ds.workerProfiles.findIndex((w) => w.userId === params.workerProfile!.userId);
        if (wpIdx >= 0) ds.workerProfiles[wpIdx] = params.workerProfile;
        else ds.workerProfiles.push(params.workerProfile);
      }
      if (params.employerProfile) {
        const epIdx = ds.employerProfiles.findIndex((e) => e.userId === params.employerProfile!.userId);
        if (epIdx >= 0) ds.employerProfiles[epIdx] = params.employerProfile;
        else ds.employerProfiles.push(params.employerProfile);
      }
      if (params.preferences) {
        const prefIdx = ds.workerAlertPreferences.findIndex((p) => p.userId === params.preferences!.userId);
        if (prefIdx >= 0) ds.workerAlertPreferences[prefIdx] = params.preferences;
        else ds.workerAlertPreferences.push(params.preferences);
      }
    });
  }

  public async insertJobTx(job: JobPosting, audit: AuditLog): Promise<void> {
    this.assertNotUnconfiguredProduction();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `INSERT INTO public.jobs (id, employer_id, employer_name, employer_verified, title, occupation, required_skills, wage_amount, wage_type, latitude, longitude, geom, city, area, state, pincode, landmark, vacancies, filled_count, working_hours, duration, perk_accommodation, perk_food, perk_transport, perk_safety_gear, description, status, is_sample_listing, required_experience_years, posted_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,ST_SetSRID(ST_MakePoint($11,$10),4326),$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)`,
            [
              job.id, job.employerId, job.employerName, job.employerVerified, job.title, job.occupation,
              job.requiredSkills, job.wageAmount, job.wageType, job.location.lat, job.location.lng,
              job.location.city, job.location.area, job.location.state, job.location.pincode, job.location.landmark || '',
              job.vacancies, job.filledCount, job.workingHours, job.duration,
              job.perks.accommodation, job.perks.food, job.perks.transport, job.perks.safetyGear,
              job.description, job.status, Boolean(job.isSampleListing), job.requiredExperienceYears || 0, job.postedAt,
            ]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        },
        { userId: audit.actorId, role: audit.actorRole }
      );
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { error: jobErr } = await sb.from('jobs').insert({
        id: job.id,
        employer_id: job.employerId,
        employer_name: job.employerName,
        employer_verified: job.employerVerified,
        title: job.title,
        occupation: job.occupation,
        required_skills: job.requiredSkills,
        wage_amount: job.wageAmount,
        wage_type: job.wageType,
        latitude: job.location.lat,
        longitude: job.location.lng,
        city: job.location.city,
        area: job.location.area,
        state: job.location.state,
        pincode: job.location.pincode,
        landmark: job.location.landmark || '',
        vacancies: job.vacancies,
        filled_count: job.filledCount,
        working_hours: job.workingHours,
        duration: job.duration,
        perk_accommodation: job.perks.accommodation,
        perk_food: job.perks.food,
        perk_transport: job.perks.transport,
        perk_safety_gear: job.perks.safetyGear,
        description: job.description,
        status: job.status,
        is_sample_listing: Boolean(job.isSampleListing),
        required_experience_years: job.requiredExperienceYears || 0,
        posted_at: job.postedAt,
      });
      if (jobErr) throw new Error(`Failed to insert job: ${jobErr.message}`);

      const { error: auditErr } = await sb.from('audit_logs').insert({
        id: audit.id,
        timestamp: audit.timestamp,
        actor_id: audit.actorId,
        actor_role: audit.actorRole,
        action: audit.action,
        details: audit.details,
        ip_address: audit.ipAddress || '0.0.0.0',
      });
      if (auditErr) throw new Error(`Failed to record audit log for job insert: ${auditErr.message}`);
      return;
    }

    this.mutateDevStoreSync((ds) => {
      ds.jobPostings.unshift(job);
      ds.auditLogs.unshift(audit);
    });
  }

  public async insertDiaryEntryTx(
    entry: WorkDiaryEntry,
    audit: AuditLog
  ): Promise<{ entry: WorkDiaryEntry; deduplicated: boolean }> {
    this.assertNotUnconfiguredProduction();
    if (!Number.isFinite(entry.agreedDailyWage) || entry.agreedDailyWage <= 0) {
      throw new Error('INVALID_WAGE');
    }
    if (!Number.isFinite(entry.hoursWorked) || entry.hoursWorked <= 0 || entry.hoursWorked > 24) {
      throw new Error('INVALID_HOURS');
    }
    if (!Number.isFinite(entry.overtimeHours) || entry.overtimeHours < 0 || entry.overtimeHours > 16) {
      throw new Error('INVALID_OVERTIME');
    }
    if (!Number.isFinite(entry.paymentReceived) || entry.paymentReceived < 0 || entry.paymentReceived > entry.totalEarned) {
      throw new Error('INVALID_PAYMENT');
    }

    // Deterministic entry ID when clientSyncId is present ensures offline BackgroundSync retries never create duplicates
    if (entry.clientSyncId) {
      const digest = crypto
        .createHash('sha256')
        .update(`${entry.workerId}:${entry.clientSyncId}`)
        .digest('hex')
        .slice(0, 20);
      entry = {
        ...entry,
        id: `wde_sync_${digest}`,
        updatedAt: entry.updatedAt || entry.createdAt,
      };
    }

    const initialPaymentRecord: PaymentRecord | null =
      entry.paymentReceived > 0
        ? {
            id: `pay_init_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            diaryId: entry.id,
            workerId: entry.workerId,
            employerId: entry.employerId,
            amount: entry.paymentReceived,
            paymentMode: 'worker_reported',
            note: 'Initial advance / settlement logged with daily attendance',
            recordedBy: audit.actorId,
            confirmationStatus: 'worker_reported',
            recordedAt: entry.createdAt,
          }
        : null;

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const existing = await client.query(`SELECT * FROM public.work_diaries WHERE id = $1 LIMIT 1`, [entry.id]);
          if (existing.rows[0]) {
            return { entry: mapPgDiary(existing.rows[0]), deduplicated: true };
          }
          await client.query(
            `INSERT INTO public.work_diaries (id, worker_id, employer_id, employer_name, job_title, work_date, hours_worked, agreed_daily_wage, overtime_hours, overtime_wage, total_earned, payment_received, balance_pending, status, notes, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
            [
              entry.id, entry.workerId, entry.employerId || null, entry.employerName, entry.jobTitle || null,
              entry.workDate, entry.hoursWorked, entry.agreedDailyWage, entry.overtimeHours, entry.overtimeWage,
              entry.totalEarned, entry.paymentReceived, entry.balancePending, entry.status, entry.notes || null, entry.createdAt,
            ]
          );
          await client.query(
            `INSERT INTO public.attendance_records (id, diary_id, worker_id, work_date, hours_worked, overtime_hours, status)
             VALUES ($1,$2,$3,$4,$5,$6,'present')`,
            [`att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, entry.id, entry.workerId, entry.workDate, entry.hoursWorked, entry.overtimeHours]
          );
          if (initialPaymentRecord) {
            await client.query(
              `INSERT INTO public.payment_records (id, diary_id, worker_id, employer_id, amount, payment_mode, note, recorded_by, confirmation_status, recorded_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
              [
                initialPaymentRecord.id,
                initialPaymentRecord.diaryId,
                initialPaymentRecord.workerId,
                initialPaymentRecord.employerId || null,
                initialPaymentRecord.amount,
                initialPaymentRecord.paymentMode,
                initialPaymentRecord.note || null,
                initialPaymentRecord.recordedBy,
                initialPaymentRecord.confirmationStatus,
                initialPaymentRecord.recordedAt,
              ]
            );
          }
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
          return { entry, deduplicated: false };
        },
        { userId: audit.actorId, role: audit.actorRole }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: existingRow } = await sb.from('work_diaries').select('*').eq('id', entry.id).maybeSingle();
      if (existingRow) {
        return { entry: mapPgDiary(existingRow), deduplicated: true };
      }

      const { error: diaryErr } = await sb.from('work_diaries').insert({
        id: entry.id,
        worker_id: entry.workerId,
        employer_id: entry.employerId || null,
        employer_name: entry.employerName,
        job_title: entry.jobTitle || null,
        work_date: entry.workDate,
        hours_worked: entry.hoursWorked,
        agreed_daily_wage: entry.agreedDailyWage,
        overtime_hours: entry.overtimeHours,
        overtime_wage: entry.overtimeWage,
        total_earned: entry.totalEarned,
        payment_received: entry.paymentReceived,
        balance_pending: entry.balancePending,
        status: entry.status,
        notes: entry.notes || null,
        created_at: entry.createdAt,
      });
      if (diaryErr) throw new Error(`Failed to insert work diary: ${diaryErr.message}`);

      if (initialPaymentRecord) {
        const { error: payErr } = await sb.from('payment_records').insert({
          id: initialPaymentRecord.id,
          diary_id: initialPaymentRecord.diaryId,
          worker_id: initialPaymentRecord.workerId,
          employer_id: initialPaymentRecord.employerId || null,
          amount: initialPaymentRecord.amount,
          payment_mode: initialPaymentRecord.paymentMode,
          note: initialPaymentRecord.note || null,
          recorded_by: initialPaymentRecord.recordedBy,
          confirmation_status: initialPaymentRecord.confirmationStatus,
          recorded_at: initialPaymentRecord.recordedAt,
        });
        if (payErr) throw new Error(`Failed to insert payment record: ${payErr.message}`);
      }

      const { error: auditErr } = await sb.from('audit_logs').insert({
        id: audit.id,
        timestamp: audit.timestamp,
        actor_id: audit.actorId,
        actor_role: audit.actorRole,
        action: audit.action,
        details: audit.details,
        ip_address: audit.ipAddress || '0.0.0.0',
      });
      if (auditErr) throw new Error(`Failed to insert audit log for diary: ${auditErr.message}`);
      return { entry, deduplicated: false };
    }

    return this.mutateDevStoreSync((ds) => {
      const existing = ds.workDiaryEntries.find((w) => w.id === entry.id);
      if (existing) {
        return { entry: { ...existing }, deduplicated: true };
      }
      ds.workDiaryEntries.unshift(entry);
      if (initialPaymentRecord) {
        ds.paymentRecords = ds.paymentRecords || [];
        ds.paymentRecords.unshift(initialPaymentRecord);
      }
      ds.auditLogs.unshift(audit);
      return { entry, deduplicated: false };
    });
  }

  public async recordDiaryPaymentTx(params: {
    entryId: string;
    actorId: string;
    actorRole: string;
    amount: number;
    note?: string;
    ipAddress: string;
    idempotencyKey?: string;
  }): Promise<WorkDiaryEntry> {
    this.assertNotUnconfiguredProduction();
    if (!Number.isFinite(params.amount) || params.amount <= 0) {
      throw new Error('INVALID_PAYMENT_AMOUNT');
    }

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const res = await client.query(
            `SELECT * FROM public.record_diary_payment_tx($1, $2, $3, $4, $5, $6, $7)`,
            [
              params.entryId,
              params.actorId,
              params.actorRole,
              Math.round(params.amount),
              params.note || null,
              params.ipAddress,
              params.idempotencyKey || null,
            ]
          );
          return mapPgDiary(res.rows[0]);
        },
        { userId: params.actorId, role: params.actorRole }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: row, error: fetchErr } = await sb
        .from('work_diaries')
        .select('*')
        .eq('id', params.entryId)
        .maybeSingle();
      if (fetchErr) throw new Error(`Failed to fetch diary entry: ${fetchErr.message}`);
      if (!row) throw new Error('DIARY_NOT_FOUND');

      const entry = mapPgDiary(row);
      if (
        params.actorRole !== 'admin' &&
        entry.workerId !== params.actorId &&
        entry.employerId !== params.actorId
      ) {
        throw new Error('RLS_VIOLATION');
      }

      if (params.idempotencyKey) {
        const { data: dupRow, error: dupErr } = await sb
          .from('payment_records')
          .select('id')
          .eq('idempotency_key', params.idempotencyKey)
          .maybeSingle();
        if (dupErr) throw new Error(`Failed to check idempotency key: ${dupErr.message}`);
        if (dupRow) throw new Error('DUPLICATE_PAYMENT');
      }

      if (params.amount > entry.balancePending) {
        throw new Error('PAYMENT_EXCEEDS_BALANCE');
      }

      const isEmployerOrAdmin =
        params.actorRole === 'admin' || (Boolean(entry.employerId) && entry.employerId === params.actorId);
      const confirmationStatus = isEmployerOrAdmin ? 'employer_confirmed' : 'worker_reported';
      const newReceived = entry.paymentReceived + params.amount;
      const newPending = Math.max(0, entry.totalEarned - newReceived);
      const newStatus: WorkDiaryEntry['status'] =
        newPending === 0 && isEmployerOrAdmin ? 'employer_confirmed' : entry.status;
      const now = new Date().toISOString();
      const newNotes = params.note
        ? (entry.notes ? `${entry.notes} | ` : '') +
          `Payment update (${confirmationStatus}): +₹${params.amount} (${params.note})`
        : entry.notes;

      const { data: updatedRow, error: updErr } = await sb
        .from('work_diaries')
        .update({
          payment_received: newReceived,
          balance_pending: newPending,
          status: newStatus,
          confirmed_by_employer_id: isEmployerOrAdmin && newPending === 0 ? params.actorId : entry.confirmedByEmployerId || null,
          confirmed_at: isEmployerOrAdmin && newPending === 0 ? now : entry.confirmedAt || null,
          notes: newNotes || null,
          updated_at: now,
        })
        .eq('id', entry.id)
        .select('*')
        .single();
      if (updErr) throw new Error(`Failed to update diary payment: ${updErr.message}`);

      const { error: payErr } = await sb.from('payment_records').insert({
        id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        diary_id: entry.id,
        worker_id: entry.workerId,
        employer_id: entry.employerId || null,
        amount: Math.round(params.amount),
        payment_mode: confirmationStatus,
        note: params.note || null,
        recorded_by: params.actorId,
        idempotency_key: params.idempotencyKey || null,
        confirmation_status: confirmationStatus,
        confirmed_by: isEmployerOrAdmin ? params.actorId : null,
        confirmed_at: isEmployerOrAdmin ? now : null,
        recorded_at: now,
      });
      if (payErr) throw new Error(`Failed to insert payment record: ${payErr.message}`);

      const { error: auditErr } = await sb.from('audit_logs').insert({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actor_id: params.actorId,
        actor_role: params.actorRole,
        action: isEmployerOrAdmin ? 'PAYMENT_CONFIRMED_BY_EMPLOYER' : 'PAYMENT_REPORTED_BY_WORKER',
        details: `Recorded ₹${params.amount} (${confirmationStatus}) for entry ${params.entryId}. Remaining balance: ₹${newPending}`,
        ip_address: params.ipAddress,
      });
      if (auditErr) throw new Error(`Failed to insert audit log: ${auditErr.message}`);

      return mapPgDiary(updatedRow);
    }

    return this.mutateDevStoreSync((ds) => {
      const idx = ds.workDiaryEntries.findIndex((w) => w.id === params.entryId);
      if (idx === -1) throw new Error('DIARY_NOT_FOUND');

      const entry = { ...ds.workDiaryEntries[idx] };
      if (
        params.actorRole !== 'admin' &&
        entry.workerId !== params.actorId &&
        entry.employerId !== params.actorId
      ) {
        throw new Error('RLS_VIOLATION');
      }

      ds.paymentRecords = ds.paymentRecords || [];
      if (params.idempotencyKey && ds.paymentRecords.some((p) => p.idempotencyKey === params.idempotencyKey)) {
        throw new Error('DUPLICATE_PAYMENT');
      }

      if (params.amount > entry.balancePending) {
        throw new Error('PAYMENT_EXCEEDS_BALANCE');
      }

      const isEmployerOrAdmin =
        params.actorRole === 'admin' || (Boolean(entry.employerId) && entry.employerId === params.actorId);
      const confirmationStatus = isEmployerOrAdmin ? 'employer_confirmed' : 'worker_reported';
      const now = new Date().toISOString();

      entry.paymentReceived += Math.round(params.amount);
      entry.balancePending = Math.max(0, entry.totalEarned - entry.paymentReceived);
      if (entry.balancePending === 0 && isEmployerOrAdmin) {
        entry.status = 'employer_confirmed';
        entry.confirmedByEmployerId = params.actorId;
        entry.confirmedAt = now;
      }
      if (params.note) {
        entry.notes =
          (entry.notes ? `${entry.notes} | ` : '') +
          `Payment update (${confirmationStatus}): +₹${params.amount} (${params.note})`;
      }

      ds.workDiaryEntries[idx] = entry;
      ds.paymentRecords.unshift({
        id: `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        diaryId: entry.id,
        workerId: entry.workerId,
        employerId: entry.employerId,
        amount: Math.round(params.amount),
        paymentMode: confirmationStatus,
        note: params.note,
        recordedBy: params.actorId,
        idempotencyKey: params.idempotencyKey,
        confirmationStatus,
        confirmedBy: isEmployerOrAdmin ? params.actorId : undefined,
        confirmedAt: isEmployerOrAdmin ? now : undefined,
        recordedAt: now,
      });

      ds.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: isEmployerOrAdmin ? 'PAYMENT_CONFIRMED_BY_EMPLOYER' : 'PAYMENT_REPORTED_BY_WORKER',
        details: `Recorded ₹${params.amount} (${confirmationStatus}) for entry ${params.entryId}. Remaining balance: ₹${entry.balancePending}`,
        ipAddress: params.ipAddress,
      });

      return entry;
    });
  }

  public async confirmDiaryEntryTx(params: {
    entryId: string;
    actorId: string;
    actorRole: string;
    ipAddress: string;
  }): Promise<WorkDiaryEntry> {
    this.assertNotUnconfiguredProduction();
    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const res = await client.query(`SELECT * FROM public.confirm_work_diary_tx($1, $2, $3, $4)`, [
            params.entryId,
            params.actorId,
            params.actorRole,
            params.ipAddress,
          ]);
          return mapPgDiary(res.rows[0]);
        },
        { userId: params.actorId, role: params.actorRole }
      );
    }

    const now = new Date().toISOString();

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: row, error: fetchErr } = await sb
        .from('work_diaries')
        .select('*')
        .eq('id', params.entryId)
        .maybeSingle();
      if (fetchErr) throw new Error(`Failed to fetch diary entry: ${fetchErr.message}`);
      if (!row) throw new Error('DIARY_NOT_FOUND');

      const entry = mapPgDiary(row);
      if (params.actorRole !== 'admin' && entry.employerId !== params.actorId) {
        throw new Error('RLS_VIOLATION');
      }

      const { data: updatedRow, error: updErr } = await sb
        .from('work_diaries')
        .update({
          status: 'employer_confirmed',
          confirmed_by_employer_id: params.actorId,
          confirmed_at: now,
          updated_at: now,
        })
        .eq('id', params.entryId)
        .select('*')
        .single();
      if (updErr) throw new Error(`Failed to confirm work diary: ${updErr.message}`);

      const { error: payUpdErr } = await sb
        .from('payment_records')
        .update({ confirmation_status: 'employer_confirmed', confirmed_by: params.actorId, confirmed_at: now })
        .eq('diary_id', params.entryId)
        .eq('confirmation_status', 'worker_reported');
      if (payUpdErr) throw new Error(`Failed to confirm payment records: ${payUpdErr.message}`);

      const { error: auditErr } = await sb.from('audit_logs').insert({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actor_id: params.actorId,
        actor_role: params.actorRole,
        action: 'WORK_DIARY_EMPLOYER_CONFIRMED',
        details: `Confirmed work diary & settlement status for entry ${params.entryId}.`,
        ip_address: params.ipAddress,
      });
      if (auditErr) throw new Error(`Failed to log diary confirmation audit: ${auditErr.message}`);

      return mapPgDiary(updatedRow);
    }

    return this.mutateDevStoreSync((ds) => {
      const idx = ds.workDiaryEntries.findIndex((w) => w.id === params.entryId);
      if (idx === -1) throw new Error('DIARY_NOT_FOUND');

      const entry = { ...ds.workDiaryEntries[idx] };
      if (params.actorRole !== 'admin' && entry.employerId !== params.actorId) {
        throw new Error('RLS_VIOLATION');
      }

      entry.status = 'employer_confirmed';
      entry.confirmedByEmployerId = params.actorId;
      entry.confirmedAt = now;
      ds.workDiaryEntries[idx] = entry;

      ds.paymentRecords = (ds.paymentRecords || []).map((p) =>
        p.diaryId === params.entryId && p.confirmationStatus === 'worker_reported'
          ? { ...p, confirmationStatus: 'employer_confirmed', confirmedBy: params.actorId, confirmedAt: now }
          : p
      );

      ds.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: 'WORK_DIARY_EMPLOYER_CONFIRMED',
        details: `Confirmed work diary & settlement status for entry ${params.entryId}.`,
        ipAddress: params.ipAddress,
      });

      return entry;
    });
  }

  public async updateDiaryEntryTx(params: {
    entryId: string;
    actorId: string;
    actorRole: string;
    hoursWorked?: number;
    agreedDailyWage?: number;
    overtimeHours?: number;
    notes?: string;
    expectedUpdatedAt?: string;
    ipAddress: string;
  }): Promise<WorkDiaryEntry> {
    this.assertNotUnconfiguredProduction();
    const now = new Date().toISOString();

    const applyUpdate = (entry: WorkDiaryEntry): WorkDiaryEntry => {
      if (params.actorRole !== 'admin' && entry.workerId !== params.actorId) {
        throw new Error('RLS_VIOLATION');
      }
      if (entry.status !== 'recorded') {
        throw new Error('ENTRY_LOCKED');
      }
      const serverUpdated = entry.updatedAt || entry.createdAt;
      if (params.expectedUpdatedAt && serverUpdated && new Date(params.expectedUpdatedAt).getTime() < new Date(serverUpdated).getTime()) {
        const conflictErr: any = new Error('SYNC_CONFLICT');
        conflictErr.serverEntry = entry;
        throw conflictErr;
      }

      const hrs = params.hoursWorked !== undefined ? Number(params.hoursWorked) : entry.hoursWorked;
      const wage = params.agreedDailyWage !== undefined ? Number(params.agreedDailyWage) : entry.agreedDailyWage;
      const otHrs = params.overtimeHours !== undefined ? Number(params.overtimeHours) : entry.overtimeHours;
      if (!Number.isFinite(wage) || wage <= 0 || !Number.isFinite(hrs) || hrs <= 0 || hrs > 24 || otHrs < 0 || otHrs > 16) {
        throw new Error('INVALID_DIARY_UPDATE');
      }
      const otWage = Math.round(otHrs * (wage / hrs) * 1.5);
      const totalEarned = Math.round(wage + otWage);
      if (entry.paymentReceived > totalEarned) {
        throw new Error('INVALID_PAYMENT');
      }
      const balancePending = Math.max(0, totalEarned - entry.paymentReceived);
      return {
        ...entry,
        hoursWorked: hrs,
        agreedDailyWage: Math.round(wage),
        overtimeHours: otHrs,
        overtimeWage: otWage,
        totalEarned,
        balancePending,
        notes: params.notes !== undefined ? params.notes : entry.notes,
        updatedAt: now,
      };
    };

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const existingRes = await client.query(`SELECT * FROM public.work_diaries WHERE id = $1 FOR UPDATE`, [params.entryId]);
          if (!existingRes.rows[0]) throw new Error('DIARY_NOT_FOUND');
          const updated = applyUpdate(mapPgDiary(existingRes.rows[0]));
          const updRes = await client.query(
            `UPDATE public.work_diaries
             SET hours_worked=$1, agreed_daily_wage=$2, overtime_hours=$3, overtime_wage=$4, total_earned=$5, balance_pending=$6, notes=$7, updated_at=$8
             WHERE id=$9 RETURNING *`,
            [
              updated.hoursWorked,
              updated.agreedDailyWage,
              updated.overtimeHours,
              updated.overtimeWage,
              updated.totalEarned,
              updated.balancePending,
              updated.notes || null,
              now,
              updated.id,
            ]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              now,
              params.actorId,
              params.actorRole,
              'WORK_DIARY_ENTRY_UPDATED',
              `[DIARY:${updated.id}] Worker updated self-reported record: ${updated.hoursWorked}h, daily ₹${updated.agreedDailyWage}, total ₹${updated.totalEarned}.`,
              params.ipAddress,
            ]
          );
          return mapPgDiary(updRes.rows[0]);
        },
        { userId: params.actorId, role: params.actorRole }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: row, error: fetchErr } = await sb.from('work_diaries').select('*').eq('id', params.entryId).maybeSingle();
      if (fetchErr) throw new Error(`Failed to fetch diary entry: ${fetchErr.message}`);
      if (!row) throw new Error('DIARY_NOT_FOUND');

      const updated = applyUpdate(mapPgDiary(row));
      const { data: updRow, error: updErr } = await sb
        .from('work_diaries')
        .update({
          hours_worked: updated.hoursWorked,
          agreed_daily_wage: updated.agreedDailyWage,
          overtime_hours: updated.overtimeHours,
          overtime_wage: updated.overtimeWage,
          total_earned: updated.totalEarned,
          balance_pending: updated.balancePending,
          notes: updated.notes || null,
          updated_at: now,
        })
        .eq('id', updated.id)
        .select('*')
        .single();
      if (updErr) throw new Error(`Failed to update diary entry: ${updErr.message}`);

      await sb.from('audit_logs').insert({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actor_id: params.actorId,
        actor_role: params.actorRole,
        action: 'WORK_DIARY_ENTRY_UPDATED',
        details: `[DIARY:${updated.id}] Worker updated self-reported record: ${updated.hoursWorked}h, daily ₹${updated.agreedDailyWage}, total ₹${updated.totalEarned}.`,
        ip_address: params.ipAddress,
      });
      return mapPgDiary(updRow);
    }

    return this.mutateDevStoreSync((ds) => {
      const idx = ds.workDiaryEntries.findIndex((w) => w.id === params.entryId);
      if (idx === -1) throw new Error('DIARY_NOT_FOUND');
      const updated = applyUpdate({ ...ds.workDiaryEntries[idx] });
      ds.workDiaryEntries[idx] = updated;
      ds.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: 'WORK_DIARY_ENTRY_UPDATED',
        details: `[DIARY:${updated.id}] Worker updated self-reported record: ${updated.hoursWorked}h, daily ₹${updated.agreedDailyWage}, total ₹${updated.totalEarned}.`,
        ipAddress: params.ipAddress,
      });
      return updated;
    });
  }

  public async flagDiaryDisputeTx(params: {
    entryId: string;
    actorId: string;
    actorRole: string;
    reason: string;
    claimedAmount?: number;
    note?: string;
    ipAddress: string;
  }): Promise<{ entry: WorkDiaryEntry; evidenceHash: string }> {
    this.assertNotUnconfiguredProduction();
    const now = new Date().toISOString();

    const computeEvidence = (entry: WorkDiaryEntry) => {
      if (
        params.actorRole !== 'admin' &&
        entry.workerId !== params.actorId &&
        entry.employerId !== params.actorId
      ) {
        throw new Error('RLS_VIOLATION');
      }
      const canonical = JSON.stringify({
        entryId: entry.id,
        workerId: entry.workerId,
        employerId: entry.employerId || null,
        workDate: entry.workDate,
        hoursWorked: entry.hoursWorked,
        agreedDailyWage: entry.agreedDailyWage,
        overtimeHours: entry.overtimeHours,
        totalEarned: entry.totalEarned,
        paymentReceived: entry.paymentReceived,
        balancePending: entry.balancePending,
        flaggedBy: params.actorId,
        flaggedRole: params.actorRole,
        reason: params.reason.trim(),
        claimedAmount: params.claimedAmount ?? null,
        note: params.note?.trim() || null,
        flaggedAt: now,
      });
      const evidenceHash = crypto.createHash('sha256').update(canonical).digest('hex');
      const disputeReasonText = `[SHA256:${evidenceHash}] ${params.reason.trim()}${
        params.claimedAmount !== undefined ? ` (Claimed Pending: ₹${Math.round(params.claimedAmount)})` : ''
      }${params.note?.trim() ? ` — ${params.note.trim()}` : ''}`;
      return { evidenceHash, disputeReasonText };
    };

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const existingRes = await client.query(`SELECT * FROM public.work_diaries WHERE id = $1 FOR UPDATE`, [params.entryId]);
          if (!existingRes.rows[0]) throw new Error('DIARY_NOT_FOUND');
          const entry = mapPgDiary(existingRes.rows[0]);
          const { evidenceHash, disputeReasonText } = computeEvidence(entry);
          const updRes = await client.query(
            `UPDATE public.work_diaries SET status='disputed', dispute_reason=$1, updated_at=$2 WHERE id=$3 RETURNING *`,
            [disputeReasonText, now, entry.id]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              now,
              params.actorId,
              params.actorRole,
              'WORK_DIARY_DISPUTE_FLAGGED',
              `[DIARY:${entry.id}] [SHA256:${evidenceHash}] Two-way dispute flagged by ${params.actorRole}: ${disputeReasonText}`,
              params.ipAddress,
            ]
          );
          return { entry: mapPgDiary(updRes.rows[0]), evidenceHash };
        },
        { userId: params.actorId, role: params.actorRole }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: row, error: fetchErr } = await sb.from('work_diaries').select('*').eq('id', params.entryId).maybeSingle();
      if (fetchErr) throw new Error(`Failed to fetch diary entry: ${fetchErr.message}`);
      if (!row) throw new Error('DIARY_NOT_FOUND');
      const entry = mapPgDiary(row);
      const { evidenceHash, disputeReasonText } = computeEvidence(entry);

      const { data: updRow, error: updErr } = await sb
        .from('work_diaries')
        .update({ status: 'disputed', dispute_reason: disputeReasonText, updated_at: now })
        .eq('id', entry.id)
        .select('*')
        .single();
      if (updErr) throw new Error(`Failed to flag diary dispute: ${updErr.message}`);

      await sb.from('audit_logs').insert({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actor_id: params.actorId,
        actor_role: params.actorRole,
        action: 'WORK_DIARY_DISPUTE_FLAGGED',
        details: `[DIARY:${entry.id}] [SHA256:${evidenceHash}] Two-way dispute flagged by ${params.actorRole}: ${disputeReasonText}`,
        ip_address: params.ipAddress,
      });
      return { entry: mapPgDiary(updRow), evidenceHash };
    }

    return this.mutateDevStoreSync((ds) => {
      const idx = ds.workDiaryEntries.findIndex((w) => w.id === params.entryId);
      if (idx === -1) throw new Error('DIARY_NOT_FOUND');
      const entry = { ...ds.workDiaryEntries[idx] };
      const { evidenceHash, disputeReasonText } = computeEvidence(entry);
      entry.status = 'disputed';
      entry.disputeReason = disputeReasonText;
      entry.disputeEvidenceHash = evidenceHash;
      entry.updatedAt = now;
      ds.workDiaryEntries[idx] = entry;
      ds.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: 'WORK_DIARY_DISPUTE_FLAGGED',
        details: `[DIARY:${entry.id}] [SHA256:${evidenceHash}] Two-way dispute flagged by ${params.actorRole}: ${disputeReasonText}`,
        ipAddress: params.ipAddress,
      });
      return { entry, evidenceHash };
    });
  }

  public async respondToDiaryDisputeTx(params: {
    entryId: string;
    actorId: string;
    actorRole: string;
    responseNote: string;
    resolutionAction: 'counter_note' | 'accept_and_confirm';
    ipAddress: string;
  }): Promise<{ entry: WorkDiaryEntry; evidenceHash: string }> {
    this.assertNotUnconfiguredProduction();
    const now = new Date().toISOString();

    const buildCounterProof = (entry: WorkDiaryEntry) => {
      if (params.actorRole !== 'admin' && entry.employerId !== params.actorId) {
        throw new Error('RLS_VIOLATION');
      }
      if (entry.status !== 'disputed') {
        throw new Error('ENTRY_NOT_DISPUTED');
      }
      const canonical = JSON.stringify({
        entryId: entry.id,
        previousEvidenceHash: entry.disputeEvidenceHash || null,
        responderId: params.actorId,
        responderRole: params.actorRole,
        resolutionAction: params.resolutionAction,
        responseNote: params.responseNote.trim(),
        respondedAt: now,
      });
      const evidenceHash = crypto.createHash('sha256').update(canonical).digest('hex');
      const nextStatus: WorkDiaryEntry['status'] =
        params.resolutionAction === 'accept_and_confirm' ? 'employer_confirmed' : 'disputed';
      const appendedNote = `${entry.notes ? `${entry.notes} | ` : ''}[RESP_SHA256:${evidenceHash}] ${params.actorRole.toUpperCase()} (${params.resolutionAction}): ${params.responseNote.trim()}`;
      return { evidenceHash, nextStatus, appendedNote };
    };

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const existingRes = await client.query(`SELECT * FROM public.work_diaries WHERE id = $1 FOR UPDATE`, [params.entryId]);
          if (!existingRes.rows[0]) throw new Error('DIARY_NOT_FOUND');
          const entry = mapPgDiary(existingRes.rows[0]);
          const { evidenceHash, nextStatus, appendedNote } = buildCounterProof(entry);
          const updRes = await client.query(
            `UPDATE public.work_diaries
             SET status=$1, notes=$2, confirmed_by_employer_id=$3, confirmed_at=$4, updated_at=$5
             WHERE id=$6 RETURNING *`,
            [
              nextStatus,
              appendedNote,
              nextStatus === 'employer_confirmed' ? params.actorId : entry.confirmedByEmployerId || null,
              nextStatus === 'employer_confirmed' ? now : entry.confirmedAt || null,
              now,
              entry.id,
            ]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              now,
              params.actorId,
              params.actorRole,
              nextStatus === 'employer_confirmed' ? 'WORK_DIARY_DISPUTE_RESOLVED' : 'WORK_DIARY_DISPUTE_RESPONSE',
              `[DIARY:${entry.id}] [SHA256:${evidenceHash}] ${params.actorRole} response (${params.resolutionAction}): ${params.responseNote.trim()}`,
              params.ipAddress,
            ]
          );
          return { entry: mapPgDiary(updRes.rows[0]), evidenceHash };
        },
        { userId: params.actorId, role: params.actorRole }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: row, error: fetchErr } = await sb.from('work_diaries').select('*').eq('id', params.entryId).maybeSingle();
      if (fetchErr) throw new Error(`Failed to fetch diary entry: ${fetchErr.message}`);
      if (!row) throw new Error('DIARY_NOT_FOUND');
      const entry = mapPgDiary(row);
      const { evidenceHash, nextStatus, appendedNote } = buildCounterProof(entry);

      const { data: updRow, error: updErr } = await sb
        .from('work_diaries')
        .update({
          status: nextStatus,
          notes: appendedNote,
          confirmed_by_employer_id: nextStatus === 'employer_confirmed' ? params.actorId : entry.confirmedByEmployerId || null,
          confirmed_at: nextStatus === 'employer_confirmed' ? now : entry.confirmedAt || null,
          updated_at: now,
        })
        .eq('id', entry.id)
        .select('*')
        .single();
      if (updErr) throw new Error(`Failed to record dispute response: ${updErr.message}`);

      await sb.from('audit_logs').insert({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actor_id: params.actorId,
        actor_role: params.actorRole,
        action: nextStatus === 'employer_confirmed' ? 'WORK_DIARY_DISPUTE_RESOLVED' : 'WORK_DIARY_DISPUTE_RESPONSE',
        details: `[DIARY:${entry.id}] [SHA256:${evidenceHash}] ${params.actorRole} response (${params.resolutionAction}): ${params.responseNote.trim()}`,
        ip_address: params.ipAddress,
      });
      return { entry: mapPgDiary(updRow), evidenceHash };
    }

    return this.mutateDevStoreSync((ds) => {
      const idx = ds.workDiaryEntries.findIndex((w) => w.id === params.entryId);
      if (idx === -1) throw new Error('DIARY_NOT_FOUND');
      const entry = { ...ds.workDiaryEntries[idx] };
      const { evidenceHash, nextStatus, appendedNote } = buildCounterProof(entry);
      entry.status = nextStatus;
      entry.notes = appendedNote;
      entry.employerDisputeResponse = params.responseNote.trim();
      entry.updatedAt = now;
      if (nextStatus === 'employer_confirmed') {
        entry.confirmedByEmployerId = params.actorId;
        entry.confirmedAt = now;
        entry.disputeResolvedAt = now;
      }
      ds.workDiaryEntries[idx] = entry;
      ds.auditLogs.unshift({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: nextStatus === 'employer_confirmed' ? 'WORK_DIARY_DISPUTE_RESOLVED' : 'WORK_DIARY_DISPUTE_RESPONSE',
        details: `[DIARY:${entry.id}] [SHA256:${evidenceHash}] ${params.actorRole} response (${params.resolutionAction}): ${params.responseNote.trim()}`,
        ipAddress: params.ipAddress,
      });
      return { entry, evidenceHash };
    });
  }

  public async getDiaryAuditTrail(entryId: string): Promise<AuditLog[]> {
    this.assertNotUnconfiguredProduction();
    const pattern = `%${entryId}%`;
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `SELECT * FROM public.audit_logs WHERE details ILIKE $1 ORDER BY timestamp DESC LIMIT 100`,
        [pattern]
      );
      return res.rows.map(mapPgAuditLog);
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('audit_logs')
        .select('*')
        .ilike('details', pattern)
        .order('timestamp', { ascending: false })
        .limit(100);
      if (error) throw new Error(`Failed to fetch diary audit trail: ${error.message}`);
      return (data || []).map(mapPgAuditLog);
    }
    return db
      .readDevStoreSync()
      .auditLogs.filter((l) => l.details.includes(entryId))
      .slice(0, 100);
  }
}

// --- PG/SUPABASE ROW MAPPERS ---
export function mapPgUser(r: any): User {
  return {
    id: r.id,
    authUserId: r.auth_user_id || undefined,
    name: r.name,
    phone: r.phone_masked,
    phoneHash: r.phone_hash,
    role: r.role,
    email: r.email || undefined,
    avatarUrl: r.avatar_url || undefined,
    preferredLanguage: r.preferred_language || 'hi',
    city: r.city,
    state: r.state,
    verifiedBadges: {
      mobile: Boolean(r.verified_mobile),
      identity: Boolean(r.verified_identity),
      business: Boolean(r.verified_business),
      skills: Boolean(r.verified_skills),
    },
    kycStatus: r.kyc_status,
    status: r.status || 'active',
    suspensionReason: r.suspension_reason || undefined,
    kycDetails: r.kyc_details || undefined,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  };
}

export function mapPgWorkerProfile(r: any): WorkerProfile {
  return {
    userId: r.user_id,
    occupation: r.occupation,
    skills: r.skills || [],
    experienceYears: Number(r.experience_years) || 0,
    expectedDailyWage: Number(r.expected_daily_wage ?? 0),
    expectedMonthlyWage: r.expected_monthly_wage ? Number(r.expected_monthly_wage) : undefined,
    availability: r.availability || 'immediate',
    rating: Number(r.rating) || 5.0,
    completedJobsCount: Number(r.completed_jobs_count) || 0,
    currentLocation: {
      lat: Number(r.latitude),
      lng: Number(r.longitude),
      city: r.city,
      area: r.area,
      state: r.state,
      pincode: r.pincode,
    },
    bio: r.bio || undefined,
    emergencyContacts: r.emergency_contacts || [],
  };
}

export function mapPgEmployerProfile(r: any): EmployerProfile {
  return {
    userId: r.user_id,
    companyName: r.company_name,
    businessType: r.business_type,
    gstin: r.gstin || undefined,
    businessAddress: r.business_address,
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : undefined,
    rating: Number(r.rating) || 5.0,
    totalHires: Number(r.total_hires) || 0,
  };
}

export function mapPgJob(r: any): JobPosting {
  return {
    id: r.id,
    employerId: r.employer_id,
    employerName: r.employer_name,
    employerVerified: Boolean(r.employer_verified),
    title: r.title,
    occupation: r.occupation,
    requiredSkills: r.required_skills || [],
    wageAmount: Number(r.wage_amount),
    wageType: r.wage_type,
    location: {
      lat: Number(r.latitude),
      lng: Number(r.longitude),
      city: r.city,
      area: r.area,
      state: r.state,
      pincode: r.pincode,
      landmark: r.landmark || undefined,
    },
    vacancies: Number(r.vacancies),
    filledCount: Number(r.filled_count),
    workingHours: r.working_hours,
    duration: r.duration,
    perks: {
      accommodation: Boolean(r.perk_accommodation),
      food: Boolean(r.perk_food),
      transport: Boolean(r.perk_transport),
      safetyGear: Boolean(r.perk_safety_gear),
    },
    description: r.description,
    status: r.status,
    postedAt: r.posted_at instanceof Date ? r.posted_at.toISOString() : r.posted_at,
    isSampleListing: Boolean(r.is_sample_listing),
    requiredExperienceYears: Number(r.required_experience_years) || 0,
    distanceKm: r.distance_km !== undefined && r.distance_km !== null ? Number(r.distance_km) : undefined,
  };
}

export function mapPgApplication(r: any): JobApplication {
  return {
    id: r.id,
    jobId: r.job_id,
    jobTitle: r.job_title,
    employerId: r.employer_id,
    employerName: r.employer_name,
    workerId: r.worker_id,
    workerName: r.worker_name,
    workerPhoneMasked: r.worker_phone_masked,
    workerOccupation: r.worker_occupation,
    workerExperience: Number(r.worker_experience) || 0,
    workerSkills: r.worker_skills || [],
    appliedAt: r.applied_at instanceof Date ? r.applied_at.toISOString() : r.applied_at,
    status: r.status,
    dailyWageBid: r.daily_wage_bid ? Number(r.daily_wage_bid) : undefined,
    note: r.note || undefined,
  };
}

export function mapPgDiary(r: any): WorkDiaryEntry {
  const disputeReason = r.dispute_reason || undefined;
  const notes = r.notes || undefined;
  const shaMatch = typeof disputeReason === 'string' ? disputeReason.match(/\[SHA256:([a-f0-9]{64})\]/i) : null;
  const respMatch = typeof notes === 'string' ? notes.match(/\[RESP_SHA256:([a-f0-9]{64})\]\s*([^|]+)/i) : null;
  return {
    id: r.id,
    workerId: r.worker_id,
    employerId: r.employer_id || undefined,
    employerName: r.employer_name,
    jobTitle: r.job_title || undefined,
    workDate: r.work_date instanceof Date ? r.work_date.toISOString().split('T')[0] : String(r.work_date),
    hoursWorked: Number(r.hours_worked),
    agreedDailyWage: Number(r.agreed_daily_wage),
    overtimeHours: Number(r.overtime_hours),
    overtimeWage: Number(r.overtime_wage),
    totalEarned: Number(r.total_earned),
    paymentReceived: Number(r.payment_received),
    balancePending: Number(r.balance_pending),
    status: r.status,
    confirmedByEmployerId: r.confirmed_by_employer_id || undefined,
    confirmedAt: r.confirmed_at ? new Date(r.confirmed_at).toISOString() : undefined,
    notes,
    disputeReason,
    disputeEvidenceHash: shaMatch ? shaMatch[1] : undefined,
    employerDisputeResponse: respMatch ? respMatch[2].trim() : undefined,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  };
}

export function mapPgPaymentRecord(r: any): PaymentRecord {
  return {
    id: r.id,
    diaryId: r.diary_id,
    workerId: r.worker_id,
    employerId: r.employer_id || undefined,
    amount: Number(r.amount),
    paymentMode: r.payment_mode || 'cash_or_upi',
    note: r.note || undefined,
    recordedBy: r.recorded_by,
    idempotencyKey: r.idempotency_key || undefined,
    confirmationStatus: r.confirmation_status || 'worker_reported',
    confirmedBy: r.confirmed_by || undefined,
    confirmedAt: r.confirmed_at ? new Date(r.confirmed_at).toISOString() : undefined,
    recordedAt: r.recorded_at instanceof Date ? r.recorded_at.toISOString() : r.recorded_at,
  };
}

export function mapPgPrefs(r: any): WorkerJobAlertPreferences {
  return {
    userId: r.user_id,
    enabled: Boolean(r.enabled),
    preferredTrades: r.preferred_trades || [],
    maxRadiusKm: Number(r.max_radius_km) || 25,
    minDailyWage: Number(r.min_daily_wage ?? 0),
    alertSound: Boolean(r.alert_sound),
  };
}

export function mapPgNotification(r: any): JobNotification {
  return {
    id: r.id,
    workerId: r.worker_id,
    jobId: r.job_id,
    jobTitle: r.job_title,
    occupation: r.occupation,
    employerName: r.employer_name,
    wageAmount: Number(r.wage_amount),
    locationArea: r.location_area,
    distanceKm: Number(r.distance_km),
    matchReasons: r.match_reasons || [],
    matchScorePercent: Number(r.match_score_percent),
    read: Boolean(r.is_read),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  };
}

export function mapPgComplaint(r: any): Complaint {
  return {
    id: r.id,
    complaintId: r.complaint_id,
    reporterId: r.reporter_id,
    reporterRole: r.reporter_role,
    targetType: r.target_type,
    targetId: r.target_id,
    targetName: r.target_name,
    reason: r.reason,
    description: r.description,
    evidenceNotes: r.evidence_notes || undefined,
    status: r.status,
    adminNotes: r.admin_notes || undefined,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
    resolvedAt: r.resolved_at ? new Date(r.resolved_at).toISOString() : undefined,
  };
}

export function mapPgEvidence(r: any): EvidenceItem {
  return {
    id: r.id,
    complaintId: r.complaint_id,
    uploaderId: r.uploader_id,
    uploaderName: r.uploader_name,
    title: r.title,
    documentType: r.document_type,
    storageRef: r.storage_ref,
    sha256Checksum: r.sha256_checksum,
    notes: r.notes || undefined,
    verifiedByOfficer: Boolean(r.verified_by_officer),
    uploadedAt: r.uploaded_at instanceof Date ? r.uploaded_at.toISOString() : r.uploaded_at,
  };
}

export function mapPgAppeal(r: any): AccountAppeal {
  return {
    id: r.id,
    appealId: r.appeal_id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role,
    reason: r.reason,
    statement: r.statement,
    evidenceNotes: r.evidence_notes || undefined,
    status: r.status,
    adminRemarks: r.admin_remarks || undefined,
    submittedAt: r.submitted_at instanceof Date ? r.submitted_at.toISOString() : r.submitted_at,
    reviewedAt: r.reviewed_at ? new Date(r.reviewed_at).toISOString() : undefined,
    reviewedBy: r.reviewed_by || undefined,
  };
}

export function mapPgDocument(r: any): UploadedDocument {
  return {
    id: r.id,
    userId: r.user_id,
    documentType: r.document_type,
    originalName: r.original_name,
    sanitizedFilename: r.sanitized_filename,
    mimeType: r.mime_type,
    sizeBytes: Number(r.file_size_bytes),
    sha256Checksum: r.sha256_checksum,
    storagePath: r.storage_path,
    storageBucket: r.storage_bucket,
    isVerified: Boolean(r.is_verified),
    uploadedAt: r.uploaded_at instanceof Date ? r.uploaded_at.toISOString() : r.uploaded_at,
  };
}

export function mapPgAuditLog(r: any): AuditLog {
  return {
    id: r.id,
    timestamp: r.timestamp instanceof Date ? r.timestamp.toISOString() : r.timestamp,
    actorId: r.actor_id,
    actorRole: r.actor_role,
    action: r.action,
    details: r.details,
    ipAddress: r.ip_address || '0.0.0.0',
  };
}

export function mapPgGovInfo(r: any): GovernmentInfoItem {
  return {
    id: r.id,
    category: r.category,
    title: r.title,
    titleHindi: r.title_hindi || undefined,
    titleKannada: r.title_kannada || undefined,
    department: r.department,
    description: r.description,
    descriptionHindi: r.description_hindi || undefined,
    descriptionKannada: r.description_kannada || undefined,
    targetOccupations: r.target_occupations || [],
    state: r.state,
    languages: r.languages || ['en', 'hi', 'kn'],
    eligibilityCriteria: r.eligibility_criteria || [],
    benefits: r.benefits || [],
    requiredDocuments: r.required_documents || [],
    officialSourceUrl: r.official_source_url,
    sourceDomain: r.source_domain,
    isVerifiedGovtSource: Boolean(r.is_verified_govt_source),
    publishedDate: r.published_date,
    lastVerifiedAt: r.last_verified_at instanceof Date ? r.last_verified_at.toISOString() : r.last_verified_at,
    isStale: Boolean(r.is_stale),
    stalenessDays: Number(r.staleness_days) || 0,
    duplicateChecksum: r.duplicate_checksum,
    applicationSteps: r.application_steps || undefined,
    helplineNumber: r.helpline_number || undefined,
    videoMetadata: r.video_metadata || undefined,
    verifiedByAdminId: r.verified_by_admin_id || undefined,
    adminCorrectionNotes: r.admin_correction_notes || undefined,
    status: r.status || 'active',
  };
}

export function mapPgScheme(r: any): GovernmentScheme {
  return {
    id: r.id,
    name: r.name,
    hindiName: r.hindi_name || undefined,
    kannadaName: r.kannada_name || undefined,
    category: r.category,
    targetBeneficiaries: r.target_beneficiaries,
    description: r.description,
    eligibility: r.eligibility || [],
    benefits: r.benefits || [],
    requiredDocuments: r.required_documents || [],
    officialUrl: r.official_url,
    sourceName: r.source_name,
    lastVerified: r.last_verified,
    stateCoverage: r.state_coverage || ['All India'],
  };
}

export function mapPgNews(r: any): NewsArticle {
  return {
    id: r.id,
    headline: r.headline,
    summary: r.summary,
    category: r.category,
    source: r.source,
    sourceUrl: r.source_url,
    publishedAt: r.published_at instanceof Date ? r.published_at.toISOString() : r.published_at,
    state: r.state,
    isOfficialPib: Boolean(r.is_official_pib),
    duplicateChecksum: r.duplicate_checksum || undefined,
    verificationStatus: r.verification_status || 'pending_admin_review',
    verifiedByAdminId: r.verified_by_admin_id || undefined,
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : undefined,
  };
}

export function mapPgLearning(r: any): LearningResource {
  return {
    id: r.id,
    title: r.title,
    hindiTitle: r.hindi_title || undefined,
    kannadaTitle: r.kannada_title || undefined,
    category: r.category,
    channelName: r.channel_name,
    durationMinutes: Number(r.duration_minutes) || 10,
    videoUrl: r.video_url,
    thumbnailUrl: r.thumbnail_url,
    description: r.description,
    level: r.level || 'Beginner',
  };
}

export function mapPgJobLock(r: any): BackgroundJobLock {
  return {
    jobId: r.job_id,
    lockedBy: r.locked_by,
    lockedAt: r.locked_at instanceof Date ? r.locked_at.toISOString() : r.locked_at,
    expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : r.expires_at,
  };
}

export function mapPgJobExecution(r: any): BackgroundJobExecution {
  return {
    id: r.id,
    jobId: r.job_id,
    triggerSource: r.trigger_source,
    idempotencyKey: r.idempotency_key || undefined,
    status: r.status,
    resultSummary: r.result_summary || undefined,
    errorMessage: r.error_message || undefined,
    startedAt: r.started_at instanceof Date ? r.started_at.toISOString() : r.started_at,
    finishedAt: r.finished_at ? new Date(r.finished_at).toISOString() : undefined,
    durationMs: r.duration_ms !== undefined && r.duration_ms !== null ? Number(r.duration_ms) : undefined,
  };
}

export function mapPgFeedSyncRun(r: any): FeedSyncRun {
  return {
    id: r.id,
    feedKey: r.feed_key,
    feedName: r.feed_name,
    feedUrl: r.feed_url || undefined,
    status: r.status,
    itemsFetched: Number(r.items_fetched) || 0,
    itemsInserted: Number(r.items_inserted) || 0,
    duplicatesSkipped: Number(r.duplicates_skipped) || 0,
    errorMessage: r.error_message || undefined,
    syncedAt: r.synced_at instanceof Date ? r.synced_at.toISOString() : r.synced_at,
  };
}

export const db = new Database();

// Matching algorithm helper
export function evaluateJobWorkerMatch(
  job: JobPosting,
  workerProfile: WorkerProfile,
  preferences: WorkerJobAlertPreferences
): { isMatch: boolean; reasons: string[]; scorePercent: number; distanceKm: number } {
  const reasons: string[] = [];
  let score = 0;

  const dist = calculateDistanceKm(
    workerProfile.currentLocation.lat,
    workerProfile.currentLocation.lng,
    job.location.lat,
    job.location.lng
  );

  const jobOccupationLower = job.occupation.toLowerCase();
  const workerOccupationLower = workerProfile.occupation.toLowerCase();

  const isOccupationMatch =
    jobOccupationLower.includes(workerOccupationLower) ||
    workerOccupationLower.includes(jobOccupationLower) ||
    preferences.preferredTrades.some(
      (trade) =>
        job.occupation.toLowerCase().includes(trade.toLowerCase()) ||
        job.requiredSkills.some((s) => s.toLowerCase().includes(trade.toLowerCase()))
    );

  const matchedSkillsCount = job.requiredSkills.filter((reqSkill) =>
    workerProfile.skills.some((wSkill) => wSkill.toLowerCase().includes(reqSkill.toLowerCase()))
  ).length;

  if (isOccupationMatch) {
    score += 45;
    reasons.push(`Direct Trade match: ${job.occupation}`);
  } else if (matchedSkillsCount > 0) {
    score += 25;
    reasons.push(`Skills match: ${matchedSkillsCount} required skills matched`);
  }

  const maxRadius = preferences.maxRadiusKm || 25;
  if (dist <= maxRadius) {
    const distanceScore = Math.max(10, Math.round(30 * (1 - dist / maxRadius)));
    score += distanceScore;
    reasons.push(`Nearby site: ${dist} km away (Within ${maxRadius} km preference)`);
  }

  const minWage = Math.max(0, Number(preferences.minDailyWage) || 0);
  if (minWage > 0 && job.wageAmount >= minWage) {
    score += 25;
    if (job.wageAmount > minWage) {
      const extra = job.wageAmount - minWage;
      reasons.push(`Above target wage: ₹${job.wageAmount}/day (+₹${extra} above your minimum)`);
    } else {
      reasons.push(`Agreed wage: ₹${job.wageAmount}/day meets your ₹${minWage} minimum`);
    }
  } else if (minWage === 0) {
    reasons.push('No minimum wage filter set; compare the listed wage before applying.');
  }

  if (job.perks.food || job.perks.transport) {
    reasons.push(`Perks included: ${job.perks.food ? 'Food' : ''} ${job.perks.transport ? 'Transport' : ''}`.trim());
  }

  const meetsWagePreference = minWage === 0 || job.wageAmount >= minWage;
  const isMatch = isOccupationMatch && dist <= maxRadius && meetsWagePreference;

  return {
    isMatch,
    reasons,
    scorePercent: Math.min(100, Math.max(score, isMatch ? 75 : score)),
    distanceKm: dist,
  };
}
