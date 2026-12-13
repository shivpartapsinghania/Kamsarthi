import { SupabaseClient } from '@supabase/supabase-js';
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
  EvidenceItem,
  AccountAppeal,
  JobNotification,
  WorkerJobAlertPreferences,
  AuditLog,
  GovernmentInfoItem,
  PaymentRecord,
  FeedSyncRun,
  GovernmentCategory,
} from '../../types/index.ts';
import {
  db,
  UploadedDocument,
  BackgroundJobLock,
  BackgroundJobExecution,
  calculateDistanceKm,
  evaluateJobWorkerMatch,
  mapPgUser,
  mapPgWorkerProfile,
  mapPgEmployerProfile,
  mapPgJob,
  mapPgApplication,
  mapPgDiary,
  mapPgPaymentRecord,
  mapPgPrefs,
  mapPgNotification,
  mapPgComplaint,
  mapPgEvidence,
  mapPgAppeal,
  mapPgDocument,
  mapPgAuditLog,
  mapPgGovInfo,
  mapPgScheme,
  mapPgNews,
  mapPgLearning,
  mapPgJobLock,
  mapPgJobExecution,
  mapPgFeedSyncRun,
} from './db.ts';
import { config } from '../config/env.ts';
import {
  getPgPool,
  getServiceAdminClient,
  isPostgresPoolConfigured,
  isSupabaseAdminConfigured,
  withPgTransaction,
} from './supabase.ts';

function assertDbConfigured() {
  if (config.isProduction && !isPostgresPoolConfigured() && !isSupabaseAdminConfigured()) {
    throw new Error('PRODUCTION_DB_NOT_CONFIGURED: Persistent PostgreSQL/Supabase credentials are required.');
  }
}

export interface JobSearchParams {
  search?: string;
  occupation?: string;
  city?: string;
  locality?: string;
  pincode?: string;
  wageType?: string;
  experience?: number;
  radius?: number;
  userLat?: number;
  userLng?: number;
  minWage?: number;
  page?: number;
  limit?: number;
  actorId?: string;
  actorRole?: string;
  userClient?: SupabaseClient;
}

export class DbOperations {
  // =========================================================================
  // USERS & PROFILES
  // =========================================================================

  public static async listUsers(): Promise<User[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.users ORDER BY created_at DESC');
      return res.rows.map(mapPgUser);
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('users')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(`Failed to list users: ${error.message}`);
      return (data || []).map(mapPgUser);
    }
    return db.readDevStoreSync().users;
  }

  public static async getWorkerProfile(
    userId: string,
    userClient?: SupabaseClient
  ): Promise<WorkerProfile | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.worker_profiles WHERE user_id = $1 LIMIT 1', [userId]);
      return res.rows[0] ? mapPgWorkerProfile(res.rows[0]) : null;
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client
        .from('worker_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new Error(`Failed to fetch worker profile: ${error.message}`);
      return data ? mapPgWorkerProfile(data) : null;
    }
    return db.readDevStoreSync().workerProfiles.find((w) => w.userId === userId) || null;
  }

  public static async listWorkerProfiles(): Promise<WorkerProfile[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.worker_profiles');
      return res.rows.map(mapPgWorkerProfile);
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient().from('worker_profiles').select('*');
      if (error) throw new Error(`Failed to list worker profiles: ${error.message}`);
      return (data || []).map(mapPgWorkerProfile);
    }
    return db.readDevStoreSync().workerProfiles;
  }

  public static async getEmployerProfile(
    userId: string,
    userClient?: SupabaseClient
  ): Promise<EmployerProfile | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.employer_profiles WHERE user_id = $1 LIMIT 1', [userId]);
      return res.rows[0] ? mapPgEmployerProfile(res.rows[0]) : null;
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client
        .from('employer_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new Error(`Failed to fetch employer profile: ${error.message}`);
      return data ? mapPgEmployerProfile(data) : null;
    }
    return db.readDevStoreSync().employerProfiles.find((e) => e.userId === userId) || null;
  }

  public static async updateUserAccountStatus(user: User, audit: AuditLog): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `UPDATE public.users SET status = $1, suspension_reason = $2, updated_at = NOW() WHERE id = $3`,
            [user.status || 'active', user.suspensionReason || null, user.id]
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
      const { error } = await sb
        .from('users')
        .update({
          status: user.status || 'active',
          suspension_reason: user.suspensionReason || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);
      if (error) throw new Error(`Failed to update user account status: ${error.message}`);
      await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      const idx = ds.users.findIndex((u) => u.id === user.id);
      if (idx >= 0) {
        ds.users[idx] = { ...ds.users[idx], status: user.status, suspensionReason: user.suspensionReason };
      }
      ds.auditLogs.unshift(audit);
    });
  }

  // =========================================================================
  // JOBS & GEOSPATIAL SEARCH
  // =========================================================================

  public static async getJobById(jobId: string): Promise<JobPosting | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.jobs WHERE id = $1 LIMIT 1', [jobId]);
      return res.rows[0] ? mapPgJob(res.rows[0]) : null;
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient().from('jobs').select('*').eq('id', jobId).maybeSingle();
      if (error) throw new Error(`Failed to fetch job: ${error.message}`);
      return data ? mapPgJob(data) : null;
    }
    return db.readDevStoreSync().jobPostings.find((j) => j.id === jobId) || null;
  }

  public static async updateJobStatus(jobId: string, status: JobPosting['status'], audit: AuditLog): Promise<JobPosting | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const res = await client.query(
            `UPDATE public.jobs SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
            [status, jobId]
          );
          if (!res.rows[0]) return null;
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
          return mapPgJob(res.rows[0]);
        },
        { userId: audit.actorId, role: audit.actorRole }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data, error } = await sb
        .from('jobs')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', jobId)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`Failed to update job status: ${error.message}`);
      if (!data) return null;
      await db.appendAuditLog(audit);
      return mapPgJob(data);
    }

    return db.mutateDevStoreSync((ds) => {
      const job = ds.jobPostings.find((j) => j.id === jobId);
      if (!job) return null;
      job.status = status;
      ds.auditLogs.unshift(audit);
      return { ...job };
    });
  }

  public static async listJobs(params: JobSearchParams = {}): Promise<{
    jobs: JobPosting[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    assertDbConfigured();
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const lat = params.userLat ?? 12.9716;
    const lng = params.userLng ?? 77.5946;

    let rawJobs: JobPosting[] = [];

    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      if (
        params.actorRole !== 'admin' &&
        !params.actorId &&
        params.userLat !== undefined &&
        params.userLng !== undefined &&
        params.radius &&
        params.radius > 0
      ) {
        const res = await pool.query(
          `SELECT j.*, s.distance_km
           FROM public.search_nearby_jobs($1, $2, $3, $4, $5, 100, 0) s
           JOIN public.jobs j ON j.id = s.job_id
           ORDER BY s.distance_km ASC, j.posted_at DESC`,
          [
            lat,
            lng,
            params.radius,
            params.city && params.city.toLowerCase() !== 'all' ? params.city : null,
            params.occupation && params.occupation !== 'all' ? params.occupation : null,
          ]
        );
        rawJobs = res.rows.map(mapPgJob);
      } else {
        const res = await pool.query(
          `SELECT *, ROUND((ST_DistanceSphere(COALESCE(geom, ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)), ST_SetSRID(ST_MakePoint($1, $2), 4326)) / 1000.0)::numeric, 1)::double precision AS distance_km
           FROM public.jobs
           ORDER BY distance_km ASC, posted_at DESC`,
          [lng, lat]
        );
        rawJobs = res.rows.map(mapPgJob);
      }
    } else if (isSupabaseAdminConfigured()) {
      const client = params.userClient || getServiceAdminClient();
      const { data, error } = await client.from('jobs').select('*').order('posted_at', { ascending: false });
      if (error) throw new Error(`Failed to fetch jobs: ${error.message}`);
      rawJobs = (data || []).map(mapPgJob);
    } else {
      rawJobs = [...db.readDevStoreSync().jobPostings];
    }

    // Filter visibility (open jobs, or admin, or owner)
    let results = rawJobs.filter(
      (j) => j.status === 'open' || params.actorRole === 'admin' || (params.actorId && j.employerId === params.actorId)
    );

    const authedWorkerId = params.actorRole === 'worker' ? params.actorId : undefined;
    const workerProfile = authedWorkerId ? await this.getWorkerProfile(authedWorkerId, params.userClient) : null;
    const workerPrefs = authedWorkerId ? await this.getWorkerPreferences(authedWorkerId, workerProfile, params.userClient) : undefined;

    results = results.map((job) => {
      const dist = job.distanceKm ?? calculateDistanceKm(lat, lng, job.location.lat, job.location.lng);
      let matchScore = 65;
      let matchReasons: string[] = [];

      if (workerProfile && workerPrefs) {
        const evalResult = evaluateJobWorkerMatch(job, workerProfile, workerPrefs);
        matchScore = evalResult.scorePercent;
        matchReasons = evalResult.reasons;
      } else {
        const reasons: string[] = [];
        let score = 50;
        if (dist <= 2) {
          score += 35;
          reasons.push(`Hyperlocal: Within 2 km of your search location (${dist} km)`);
        } else if (dist <= 5) {
          score += 25;
          reasons.push(`Nearby site: Within 5 km radius (${dist} km)`);
        } else if (dist <= 15) {
          score += 15;
          reasons.push(`Accessible commute: ${dist} km away`);
        }
        if (job.wageAmount >= 800) {
          score += 15;
          reasons.push(`Competitive rate: ₹${job.wageAmount}/${job.wageType}`);
        }
        if (job.perks?.food || job.perks?.safetyGear || job.perks?.transport) {
          score += 10;
          reasons.push(
            `Perks included: ${[
              job.perks?.food ? 'Food' : '',
              job.perks?.transport ? 'Transport' : '',
              job.perks?.safetyGear ? 'Safety Gear' : '',
            ]
              .filter(Boolean)
              .join(', ')}`
          );
        }
        matchScore = Math.min(100, Math.max(40, score));
        matchReasons = reasons;
      }

      return {
        ...job,
        distanceKm: dist,
        isSampleListing: Boolean(job.isSampleListing),
        matchScore,
        matchReasons,
      };
    });

    if (params.radius && params.radius > 0) {
      results = results.filter((job) => (job.distanceKm ?? 0) <= params.radius!);
    }
    if (params.city && params.city.trim() && params.city.toLowerCase() !== 'all') {
      const qCity = params.city.toLowerCase().trim();
      results = results.filter((job) => job.location.city.toLowerCase().includes(qCity));
    }
    if (params.locality && params.locality.trim()) {
      const qLocality = params.locality.toLowerCase().trim();
      results = results.filter(
        (job) =>
          job.location.area.toLowerCase().includes(qLocality) ||
          (job.location.landmark && job.location.landmark.toLowerCase().includes(qLocality))
      );
    }
    if (params.pincode && params.pincode.trim()) {
      const qPin = params.pincode.trim();
      results = results.filter((job) => job.location.pincode.startsWith(qPin));
    }
    if (params.occupation && params.occupation !== 'all') {
      const qOcc = params.occupation.toLowerCase();
      results = results.filter(
        (job) =>
          job.occupation.toLowerCase().includes(qOcc) ||
          job.requiredSkills.some((s) => s.toLowerCase().includes(qOcc))
      );
    }
    if (params.wageType && params.wageType !== 'all') {
      results = results.filter((job) => job.wageType === params.wageType);
    }
    if (params.experience !== undefined && !isNaN(Number(params.experience))) {
      const maxExp = Number(params.experience);
      results = results.filter((job) => (job.requiredExperienceYears || 0) <= maxExp);
    }
    if (params.minWage && params.minWage > 0) {
      results = results.filter((job) => job.wageAmount >= params.minWage!);
    }
    if (params.search && params.search.trim()) {
      const q = params.search.toLowerCase().trim();
      results = results.filter(
        (job) =>
          job.title.toLowerCase().includes(q) ||
          job.occupation.toLowerCase().includes(q) ||
          job.location.area.toLowerCase().includes(q) ||
          job.location.city.toLowerCase().includes(q) ||
          job.location.pincode.includes(q) ||
          job.employerName.toLowerCase().includes(q) ||
          job.requiredSkills.some((s) => s.toLowerCase().includes(q))
      );
    }

    results.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
    const total = results.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    return {
      jobs: results.slice(offset, offset + limit),
      total,
      page,
      limit,
      totalPages,
    };
  }

  // =========================================================================
  // JOB APPLICATIONS
  // =========================================================================

  public static async getApplicationById(
    appId: string,
    userClient?: SupabaseClient
  ): Promise<JobApplication | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.job_applications WHERE id = $1 LIMIT 1', [appId]);
      return res.rows[0] ? mapPgApplication(res.rows[0]) : null;
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client
        .from('job_applications')
        .select('*')
        .eq('id', appId)
        .maybeSingle();
      if (error) throw new Error(`Failed to fetch application: ${error.message}`);
      return data ? mapPgApplication(data) : null;
    }
    return db.readDevStoreSync().jobApplications.find((a) => a.id === appId) || null;
  }

  public static async listApplications(params: {
    actorId: string;
    actorRole: string;
    page?: number;
    limit?: number;
    userClient?: SupabaseClient;
  }): Promise<{ applications: JobApplication[]; total: number; page: number; limit: number }> {
    assertDbConfigured();
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const offset = (page - 1) * limit;

    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      if (params.actorRole === 'admin') {
        const res = await pool.query(
          `SELECT * FROM public.job_applications ORDER BY applied_at DESC LIMIT $1 OFFSET $2`,
          [limit, offset]
        );
        const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM public.job_applications`);
        return { applications: res.rows.map(mapPgApplication), total: countRes.rows[0].cnt, page, limit };
      }
      const col = params.actorRole === 'employer' ? 'employer_id' : 'worker_id';
      const res = await pool.query(
        `SELECT * FROM public.job_applications WHERE ${col} = $1 ORDER BY applied_at DESC LIMIT $2 OFFSET $3`,
        [params.actorId, limit, offset]
      );
      const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM public.job_applications WHERE ${col} = $1`, [
        params.actorId,
      ]);
      return { applications: res.rows.map(mapPgApplication), total: countRes.rows[0].cnt, page, limit };
    }

    if (params.userClient || isSupabaseAdminConfigured()) {
      const client = params.userClient || getServiceAdminClient();
      let query = client
        .from('job_applications')
        .select('*', { count: 'exact' })
        .order('applied_at', { ascending: false })
        .range(offset, offset + limit - 1);
      if (params.actorRole === 'employer') {
        query = query.eq('employer_id', params.actorId);
      } else if (params.actorRole !== 'admin') {
        query = query.eq('worker_id', params.actorId);
      }
      const { data, count, error } = await query;
      if (error) throw new Error(`Failed to list applications: ${error.message}`);
      return {
        applications: (data || []).map(mapPgApplication),
        total: count ?? (data?.length || 0),
        page,
        limit,
      };
    }

    const ds = db.readDevStoreSync();
    const scoped =
      params.actorRole === 'admin'
        ? ds.jobApplications
        : params.actorRole === 'employer'
        ? ds.jobApplications.filter((a) => a.employerId === params.actorId)
        : ds.jobApplications.filter((a) => a.workerId === params.actorId);
    return {
      applications: scoped.slice(offset, offset + limit),
      total: scoped.length,
      page,
      limit,
    };
  }

  public static async applyToJob(params: {
    jobId: string;
    workerId: string;
    dailyWageBid?: number;
    note?: string;
    ipAddress: string;
    userClient?: SupabaseClient;
  }): Promise<JobApplication> {
    assertDbConfigured();
    const appId = `app_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const res = await client.query(`SELECT * FROM public.apply_to_job_tx($1, $2, $3, $4, $5, $6)`, [
            appId,
            params.jobId,
            params.workerId,
            params.dailyWageBid ?? null,
            params.note ?? null,
            params.ipAddress,
          ]);
          return mapPgApplication(res.rows[0]);
        },
        { userId: params.workerId, role: 'worker' }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const job = await this.getJobById(params.jobId);
      if (!job) throw new Error('JOB_NOT_FOUND');
      if (job.status !== 'open') throw new Error('JOB_NOT_OPEN');
      if (job.filledCount >= job.vacancies) throw new Error('JOB_VACANCIES_FILLED');

      const { data: existingRow, error: dupErr } = await sb
        .from('job_applications')
        .select('id')
        .eq('job_id', params.jobId)
        .eq('worker_id', params.workerId)
        .maybeSingle();
      if (dupErr) throw new Error(`Failed to verify duplicate application: ${dupErr.message}`);
      if (existingRow) throw new Error('DUPLICATE_APPLICATION');

      const worker = await db.findUserById(params.workerId);
      const workerProfile = await this.getWorkerProfile(params.workerId);

      const newApp: JobApplication = {
        id: appId,
        jobId: job.id,
        jobTitle: job.title,
        employerId: job.employerId,
        employerName: job.employerName,
        workerId: params.workerId,
        workerName: worker?.name || 'Applicant Worker',
        workerPhoneMasked: worker?.phone || 'Hidden',
        workerOccupation: workerProfile?.occupation || job.occupation,
        workerExperience: workerProfile?.experienceYears || 0,
        workerSkills: workerProfile?.skills || [job.occupation],
        appliedAt: new Date().toISOString(),
        status: 'applied',
        dailyWageBid: params.dailyWageBid && params.dailyWageBid > 0 ? params.dailyWageBid : job.wageAmount,
        note: params.note || 'Ready to start on agreed date.',
      };

      const writer = params.userClient || sb;
      const { error: insErr } = await writer.from('job_applications').insert({
        id: newApp.id,
        job_id: newApp.jobId,
        job_title: newApp.jobTitle,
        employer_id: newApp.employerId,
        employer_name: newApp.employerName,
        worker_id: newApp.workerId,
        worker_name: newApp.workerName,
        worker_phone_masked: newApp.workerPhoneMasked,
        worker_occupation: newApp.workerOccupation,
        worker_experience: newApp.workerExperience,
        worker_skills: newApp.workerSkills,
        daily_wage_bid: newApp.dailyWageBid,
        note: newApp.note,
        status: newApp.status,
        applied_at: newApp.appliedAt,
      });
      if (insErr) {
        if (insErr.message.includes('duplicate') || insErr.code === '23505') {
          throw new Error('DUPLICATE_APPLICATION');
        }
        throw new Error(`Failed to create job application: ${insErr.message}`);
      }

      await db.appendAuditLog({
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: params.workerId,
        actorRole: 'worker',
        action: 'JOB_APPLICATION_SUBMITTED',
        details: `Applied for ${job.title} with bid ₹${newApp.dailyWageBid}`,
        ipAddress: params.ipAddress,
      });

      return newApp;
    }

    return db.mutateDevStoreSync((ds) => {
      const job = ds.jobPostings.find((j) => j.id === params.jobId);
      if (!job) throw new Error('JOB_NOT_FOUND');
      if (job.status !== 'open') throw new Error('JOB_NOT_OPEN');
      if (job.filledCount >= job.vacancies) throw new Error('JOB_VACANCIES_FILLED');
      if (ds.jobApplications.some((a) => a.jobId === params.jobId && a.workerId === params.workerId)) {
        throw new Error('DUPLICATE_APPLICATION');
      }

      const worker = ds.users.find((u) => u.id === params.workerId);
      const workerProfile = ds.workerProfiles.find((w) => w.userId === params.workerId);

      const newApp: JobApplication = {
        id: appId,
        jobId: job.id,
        jobTitle: job.title,
        employerId: job.employerId,
        employerName: job.employerName,
        workerId: params.workerId,
        workerName: worker?.name || 'Applicant Worker',
        workerPhoneMasked: worker?.phone || 'Hidden',
        workerOccupation: workerProfile?.occupation || job.occupation,
        workerExperience: workerProfile?.experienceYears || 0,
        workerSkills: workerProfile?.skills || [job.occupation],
        appliedAt: new Date().toISOString(),
        status: 'applied',
        dailyWageBid: params.dailyWageBid && params.dailyWageBid > 0 ? params.dailyWageBid : job.wageAmount,
        note: params.note || 'Ready to start on agreed date.',
      };

      ds.jobApplications.unshift(newApp);
      ds.auditLogs.unshift({
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: params.workerId,
        actorRole: 'worker',
        action: 'JOB_APPLICATION_SUBMITTED',
        details: `Applied for ${job.title} with bid ₹${newApp.dailyWageBid}`,
        ipAddress: params.ipAddress,
      });
      return newApp;
    });
  }

  public static async updateApplicationStatus(params: {
    appId: string;
    status: JobApplication['status'];
    actorId: string;
    actorRole: string;
    ipAddress: string;
    userClient?: SupabaseClient;
  }): Promise<JobApplication> {
    assertDbConfigured();

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const existingRes = await client.query(`SELECT * FROM public.job_applications WHERE id = $1 FOR UPDATE`, [
            params.appId,
          ]);
          const row = existingRes.rows[0];
          if (!row) throw new Error('APPLICATION_NOT_FOUND');

          const previousStatus = row.status;
          const updRes = await client.query(
            `UPDATE public.job_applications SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
            [params.status, params.appId]
          );

          if (params.status === 'hired' && previousStatus !== 'hired') {
            await client.query(`UPDATE public.employer_profiles SET total_hires = total_hires + 1 WHERE user_id = $1`, [
              row.employer_id,
            ]);
            await client.query(`UPDATE public.jobs SET filled_count = filled_count + 1 WHERE id = $1`, [row.job_id]);
          }

          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              new Date().toISOString(),
              params.actorId,
              params.actorRole,
              'APPLICATION_STATUS_UPDATE',
              `Application ${params.appId} status updated from ${previousStatus} to ${params.status} for worker ${row.worker_name}`,
              params.ipAddress || '0.0.0.0',
            ]
          );
          return mapPgApplication(updRes.rows[0]);
        },
        { userId: params.actorId, role: params.actorRole }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const existing = await this.getApplicationById(params.appId, params.userClient);
      if (!existing) throw new Error('APPLICATION_NOT_FOUND');
      const previousStatus = existing.status;

      const writer = params.userClient || sb;
      const { data: updatedRow, error: updErr } = await writer
        .from('job_applications')
        .update({ status: params.status, updated_at: new Date().toISOString() })
        .eq('id', params.appId)
        .select('*')
        .single();
      if (updErr) throw new Error(`Failed to update application status: ${updErr.message}`);

      if (params.status === 'hired' && previousStatus !== 'hired') {
        const emp = await this.getEmployerProfile(existing.employerId);
        if (emp) {
          const { error: empErr } = await sb
            .from('employer_profiles')
            .update({ total_hires: emp.totalHires + 1 })
            .eq('user_id', existing.employerId);
          if (empErr) throw new Error(`Failed to increment employer hires: ${empErr.message}`);
        }
        const job = await this.getJobById(existing.jobId);
        if (job) {
          const { error: jobErr } = await sb
            .from('jobs')
            .update({ filled_count: job.filledCount + 1 })
            .eq('id', existing.jobId);
          if (jobErr) throw new Error(`Failed to increment job filled count: ${jobErr.message}`);
        }
      }

      await db.appendAuditLog({
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: 'APPLICATION_STATUS_UPDATE',
        details: `Application ${params.appId} status updated from ${previousStatus} to ${params.status} for worker ${existing.workerName}`,
        ipAddress: params.ipAddress,
      });

      return mapPgApplication(updatedRow);
    }

    return db.mutateDevStoreSync((ds) => {
      const appItem = ds.jobApplications.find((a) => a.id === params.appId);
      if (!appItem) throw new Error('APPLICATION_NOT_FOUND');
      const previousStatus = appItem.status;
      appItem.status = params.status;
      if (params.status === 'hired' && previousStatus !== 'hired') {
        const empProfile = ds.employerProfiles.find((e) => e.userId === appItem.employerId);
        if (empProfile) empProfile.totalHires += 1;
        const job = ds.jobPostings.find((j) => j.id === appItem.jobId);
        if (job) job.filledCount += 1;
      }
      ds.auditLogs.unshift({
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: 'APPLICATION_STATUS_UPDATE',
        details: `Application ${params.appId} status updated from ${previousStatus} to ${params.status} for worker ${appItem.workerName}`,
        ipAddress: params.ipAddress,
      });
      return { ...appItem };
    });
  }

  // =========================================================================
  // WORK DIARIES & PAYMENTS
  // =========================================================================

  public static async getWorkDiaryById(
    diaryId: string,
    userClient?: SupabaseClient
  ): Promise<WorkDiaryEntry | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query('SELECT * FROM public.work_diaries WHERE id = $1 LIMIT 1', [diaryId]);
      return res.rows[0] ? mapPgDiary(res.rows[0]) : null;
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client.from('work_diaries').select('*').eq('id', diaryId).maybeSingle();
      if (error) throw new Error(`Failed to fetch work diary: ${error.message}`);
      return data ? mapPgDiary(data) : null;
    }
    return db.readDevStoreSync().workDiaryEntries.find((w) => w.id === diaryId) || null;
  }

  public static async listWorkDiaries(params: {
    actorId: string;
    actorRole: string;
    page?: number;
    limit?: number;
    userClient?: SupabaseClient;
  }): Promise<{
    entries: WorkDiaryEntry[];
    total: number;
    page: number;
    limit: number;
    summary: {
      totalDaysWorked: number;
      totalEarned: number;
      totalReceived: number;
      totalPending: number;
      employerConfirmedCount: number;
      workerReportedCount: number;
    };
  }> {
    assertDbConfigured();
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(params.limit) || 100));
    const offset = (page - 1) * limit;

    let allScoped: WorkDiaryEntry[] = [];

    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const res =
        params.actorRole === 'admin'
          ? await pool.query(`SELECT * FROM public.work_diaries ORDER BY work_date DESC, created_at DESC`)
          : await pool.query(
              `SELECT * FROM public.work_diaries WHERE worker_id = $1 OR employer_id = $1 ORDER BY work_date DESC, created_at DESC`,
              [params.actorId]
            );
      allScoped = res.rows.map(mapPgDiary);
    } else if (params.userClient || isSupabaseAdminConfigured()) {
      const client = params.userClient || getServiceAdminClient();
      let query = client
        .from('work_diaries')
        .select('*')
        .order('work_date', { ascending: false })
        .order('created_at', { ascending: false });
      if (params.actorRole !== 'admin') {
        query = query.or(`worker_id.eq.${params.actorId},employer_id.eq.${params.actorId}`);
      }
      const { data, error } = await query;
      if (error) throw new Error(`Failed to list work diaries: ${error.message}`);
      allScoped = (data || []).map(mapPgDiary);
    } else {
      const ds = db.readDevStoreSync();
      allScoped =
        params.actorRole === 'admin'
          ? ds.workDiaryEntries
          : ds.workDiaryEntries.filter((w) => w.workerId === params.actorId || w.employerId === params.actorId);
    }

    const totalEarned = allScoped.reduce((acc, curr) => acc + curr.totalEarned, 0);
    const totalReceived = allScoped.reduce((acc, curr) => acc + curr.paymentReceived, 0);
    const totalPending = allScoped.reduce((acc, curr) => acc + curr.balancePending, 0);
    const employerConfirmedCount = allScoped.filter((e) => e.status === 'employer_confirmed').length;
    const workerReportedCount = allScoped.filter((e) => e.status === 'recorded').length;

    return {
      entries: allScoped.slice(offset, offset + limit),
      total: allScoped.length,
      page,
      limit,
      summary: {
        totalDaysWorked: allScoped.length,
        totalEarned,
        totalReceived,
        totalPending,
        employerConfirmedCount,
        workerReportedCount,
      },
    };
  }

  public static async listPaymentRecords(diaryId?: string): Promise<PaymentRecord[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const res = diaryId
        ? await pool.query(`SELECT * FROM public.payment_records WHERE diary_id = $1 ORDER BY recorded_at DESC`, [diaryId])
        : await pool.query(`SELECT * FROM public.payment_records ORDER BY recorded_at DESC LIMIT 200`);
      return res.rows.map(mapPgPaymentRecord);
    }
    if (isSupabaseAdminConfigured()) {
      let query = getServiceAdminClient()
        .from('payment_records')
        .select('*')
        .order('recorded_at', { ascending: false });
      if (diaryId) query = query.eq('diary_id', diaryId);
      else query = query.limit(200);
      const { data, error } = await query;
      if (error) throw new Error(`Failed to fetch payment records: ${error.message}`);
      return (data || []).map(mapPgPaymentRecord);
    }
    const records = db.readDevStoreSync().paymentRecords || [];
    return diaryId ? records.filter((r) => r.diaryId === diaryId) : records;
  }

  // =========================================================================
  // NOTIFICATIONS & PREFERENCES
  // =========================================================================

  public static async listNotifications(workerId?: string): Promise<JobNotification[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const res = workerId
        ? await pool.query(`SELECT * FROM public.job_notifications WHERE worker_id = $1 ORDER BY created_at DESC`, [
            workerId,
          ])
        : await pool.query(`SELECT * FROM public.job_notifications ORDER BY created_at DESC LIMIT 500`);
      return res.rows.map(mapPgNotification);
    }
    if (isSupabaseAdminConfigured()) {
      let query = getServiceAdminClient()
        .from('job_notifications')
        .select('*')
        .order('created_at', { ascending: false });
      if (workerId) query = query.eq('worker_id', workerId);
      else query = query.limit(500);
      const { data, error } = await query;
      if (error) throw new Error(`Failed to list notifications: ${error.message}`);
      return (data || []).map(mapPgNotification);
    }
    const all = db.readDevStoreSync().jobNotifications;
    return workerId ? all.filter((n) => n.workerId === workerId) : all;
  }

  public static async saveNotifications(notifs: JobNotification[]): Promise<void> {
    if (notifs.length === 0) return;
    assertDbConfigured();

    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      for (const n of notifs) {
        await pool.query(
          `INSERT INTO public.job_notifications (id, worker_id, job_id, job_title, occupation, employer_name, wage_amount, location_area, distance_km, match_reasons, match_score_percent, is_read, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
          [
            n.id,
            n.workerId,
            n.jobId,
            n.jobTitle,
            n.occupation,
            n.employerName,
            n.wageAmount,
            n.locationArea,
            n.distanceKm,
            n.matchReasons,
            n.matchScorePercent,
            n.read,
            n.createdAt,
          ]
        );
      }
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('job_notifications').insert(
        notifs.map((n) => ({
          id: n.id,
          worker_id: n.workerId,
          job_id: n.jobId,
          job_title: n.jobTitle,
          occupation: n.occupation,
          employer_name: n.employerName,
          wage_amount: n.wageAmount,
          location_area: n.locationArea,
          distance_km: n.distanceKm,
          match_reasons: n.matchReasons,
          match_score_percent: n.matchScorePercent,
          is_read: n.read,
          created_at: n.createdAt,
        }))
      );
      if (error) throw new Error(`Failed to save notifications: ${error.message}`);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      for (const n of notifs) {
        if (!ds.jobNotifications.some((e) => e.workerId === n.workerId && e.jobId === n.jobId)) {
          ds.jobNotifications.unshift(n);
        }
      }
    });
  }

  public static async markNotificationRead(
    notifId: string,
    actorId: string,
    userClient?: SupabaseClient
  ): Promise<JobNotification | null> {
    assertDbConfigured();

    if (isPostgresPoolConfigured()) {
      const existing = await getPgPool()!.query(`SELECT * FROM public.job_notifications WHERE id = $1 LIMIT 1`, [
        notifId,
      ]);
      if (!existing.rows[0]) return null;
      if (existing.rows[0].worker_id !== actorId) throw new Error('RLS_VIOLATION');
      const res = await getPgPool()!.query(
        `UPDATE public.job_notifications SET is_read = true WHERE id = $1 AND worker_id = $2 RETURNING *`,
        [notifId, actorId]
      );
      return res.rows[0] ? mapPgNotification(res.rows[0]) : null;
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: row, error: fetchErr } = await sb
        .from('job_notifications')
        .select('*')
        .eq('id', notifId)
        .maybeSingle();
      if (fetchErr) throw new Error(`Failed to fetch notification: ${fetchErr.message}`);
      if (!row) return null;
      if (row.worker_id !== actorId) throw new Error('RLS_VIOLATION');

      const writer = userClient || sb;
      const { data: updated, error: updErr } = await writer
        .from('job_notifications')
        .update({ is_read: true })
        .eq('id', notifId)
        .eq('worker_id', actorId)
        .select('*')
        .single();
      if (updErr) throw new Error(`Failed to mark notification read: ${updErr.message}`);
      return mapPgNotification(updated);
    }

    return db.mutateDevStoreSync((ds) => {
      const notif = ds.jobNotifications.find((n) => n.id === notifId);
      if (!notif) return null;
      if (notif.workerId !== actorId) throw new Error('RLS_VIOLATION');
      notif.read = true;
      return { ...notif };
    });
  }

  public static async markAllNotificationsRead(actorId: string, userClient?: SupabaseClient): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query(`UPDATE public.job_notifications SET is_read = true WHERE worker_id = $1`, [actorId]);
      return;
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { error } = await client
        .from('job_notifications')
        .update({ is_read: true })
        .eq('worker_id', actorId);
      if (error) throw new Error(`Failed to mark all notifications read: ${error.message}`);
      return;
    }
    db.mutateDevStoreSync((ds) => {
      ds.jobNotifications.forEach((n) => {
        if (n.workerId === actorId) n.read = true;
      });
    });
  }

  public static async getWorkerPreferences(
    userId: string,
    profile?: WorkerProfile | null,
    userClient?: SupabaseClient
  ): Promise<WorkerJobAlertPreferences> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `SELECT * FROM public.worker_alert_preferences WHERE user_id = $1 LIMIT 1`,
        [userId]
      );
      if (res.rows[0]) return mapPgPrefs(res.rows[0]);
    } else if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client
        .from('worker_alert_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new Error(`Failed to fetch worker preferences: ${error.message}`);
      if (data) return mapPgPrefs(data);
    } else {
      const found = db.readDevStoreSync().workerAlertPreferences.find((p) => p.userId === userId);
      if (found) return found;
    }

    const wp = profile === undefined ? await this.getWorkerProfile(userId, userClient) : profile;
    return {
      userId,
      enabled: true,
      preferredTrades: wp ? [wp.occupation] : ['Plumber'],
      maxRadiusKm: 25,
      minDailyWage: Math.max(0, Number(wp?.expectedDailyWage) || 0),
      alertSound: true,
    };
  }

  public static async listWorkerAlertPreferences(): Promise<WorkerJobAlertPreferences[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(`SELECT * FROM public.worker_alert_preferences`);
      return res.rows.map(mapPgPrefs);
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient().from('worker_alert_preferences').select('*');
      if (error) throw new Error(`Failed to list preferences: ${error.message}`);
      return (data || []).map(mapPgPrefs);
    }
    return db.readDevStoreSync().workerAlertPreferences;
  }

  public static async upsertPreferences(
    prefs: WorkerJobAlertPreferences,
    audit: AuditLog,
    userClient?: SupabaseClient
  ): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `INSERT INTO public.worker_alert_preferences (user_id, enabled, preferred_trades, max_radius_km, min_daily_wage, alert_sound, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,NOW())
             ON CONFLICT (user_id) DO UPDATE SET enabled=EXCLUDED.enabled, preferred_trades=EXCLUDED.preferred_trades, max_radius_km=EXCLUDED.max_radius_km, min_daily_wage=EXCLUDED.min_daily_wage, alert_sound=EXCLUDED.alert_sound, updated_at=NOW()`,
            [prefs.userId, prefs.enabled, prefs.preferredTrades, prefs.maxRadiusKm, prefs.minDailyWage, prefs.alertSound]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        },
        { userId: prefs.userId, role: 'worker' }
      );
      return;
    }

    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { error } = await client.from('worker_alert_preferences').upsert({
        user_id: prefs.userId,
        enabled: prefs.enabled,
        preferred_trades: prefs.preferredTrades,
        max_radius_km: prefs.maxRadiusKm,
        min_daily_wage: prefs.minDailyWage,
        alert_sound: prefs.alertSound,
      });
      if (error) throw new Error(`Failed to save worker preferences: ${error.message}`);
      await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      const idx = ds.workerAlertPreferences.findIndex((p) => p.userId === prefs.userId);
      if (idx >= 0) ds.workerAlertPreferences[idx] = prefs;
      else ds.workerAlertPreferences.push(prefs);
      ds.auditLogs.unshift(audit);
    });
  }

  // =========================================================================
  // COMPLAINTS, EVIDENCE & APPEALS
  // =========================================================================

  public static async getComplaintById(
    key: string,
    userClient?: SupabaseClient
  ): Promise<Complaint | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `SELECT * FROM public.complaints WHERE id = $1 OR complaint_id = $1 LIMIT 1`,
        [key]
      );
      return res.rows[0] ? mapPgComplaint(res.rows[0]) : null;
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client
        .from('complaints')
        .select('*')
        .or(`id.eq.${key},complaint_id.eq.${key}`)
        .maybeSingle();
      if (error) throw new Error(`Failed to fetch complaint: ${error.message}`);
      return data ? mapPgComplaint(data) : null;
    }
    return db.readDevStoreSync().complaints.find((c) => c.id === key || c.complaintId === key) || null;
  }

  public static async listComplaints(params: {
    actorId?: string;
    actorRole?: string;
    page?: number;
    limit?: number;
    userClient?: SupabaseClient;
  } = {}): Promise<{ complaints: Complaint[]; total: number; page: number; limit: number }> {
    assertDbConfigured();
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(params.limit) || 50));
    const offset = (page - 1) * limit;

    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      if (!params.actorId || params.actorRole === 'admin') {
        const res = await pool.query(`SELECT * FROM public.complaints ORDER BY created_at DESC LIMIT $1 OFFSET $2`, [
          limit,
          offset,
        ]);
        const countRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM public.complaints`);
        return { complaints: res.rows.map(mapPgComplaint), total: countRes.rows[0].cnt, page, limit };
      }
      const res = await pool.query(
        `SELECT * FROM public.complaints WHERE reporter_id = $1 OR target_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [params.actorId, limit, offset]
      );
      const countRes = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM public.complaints WHERE reporter_id = $1 OR target_id = $1`,
        [params.actorId]
      );
      return { complaints: res.rows.map(mapPgComplaint), total: countRes.rows[0].cnt, page, limit };
    }

    if (params.userClient || isSupabaseAdminConfigured()) {
      const client = params.userClient || getServiceAdminClient();
      let query = client
        .from('complaints')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);
      if (params.actorId && params.actorRole !== 'admin') {
        query = query.or(`reporter_id.eq.${params.actorId},target_id.eq.${params.actorId}`);
      }
      const { data, count, error } = await query;
      if (error) throw new Error(`Failed to list complaints: ${error.message}`);
      return {
        complaints: (data || []).map(mapPgComplaint),
        total: count ?? (data?.length || 0),
        page,
        limit,
      };
    }

    const all = db.readDevStoreSync().complaints;
    const scoped =
      !params.actorId || params.actorRole === 'admin'
        ? all
        : all.filter((c) => c.reporterId === params.actorId || c.targetId === params.actorId);
    return {
      complaints: scoped.slice(offset, offset + limit),
      total: scoped.length,
      page,
      limit,
    };
  }

  public static async createComplaint(cmp: Complaint, audit: AuditLog, userClient?: SupabaseClient): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `INSERT INTO public.complaints (id, complaint_id, reporter_id, reporter_role, target_type, target_id, target_name, reason, description, evidence_notes, status, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [
              cmp.id,
              cmp.complaintId,
              cmp.reporterId,
              cmp.reporterRole,
              cmp.targetType,
              cmp.targetId,
              cmp.targetName,
              cmp.reason,
              cmp.description,
              cmp.evidenceNotes || null,
              cmp.status,
              cmp.createdAt,
            ]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        },
        { userId: audit.actorId, role: audit.actorRole }
      );
      return;
    }

    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { error } = await client.from('complaints').insert({
        id: cmp.id,
        complaint_id: cmp.complaintId,
        reporter_id: cmp.reporterId,
        reporter_role: cmp.reporterRole,
        target_type: cmp.targetType,
        target_id: cmp.targetId,
        target_name: cmp.targetName,
        reason: cmp.reason,
        description: cmp.description,
        evidence_notes: cmp.evidenceNotes || null,
        status: cmp.status,
        created_at: cmp.createdAt,
      });
      if (error) throw new Error(`Failed to submit complaint: ${error.message}`);
      await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      ds.complaints.unshift(cmp);
      ds.auditLogs.unshift(audit);
    });
  }

  public static async updateComplaintStatus(cmp: Complaint, audit: AuditLog): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `UPDATE public.complaints SET status=$1, admin_notes=$2, resolved_at=$3 WHERE id=$4`,
            [cmp.status, cmp.adminNotes || null, cmp.resolvedAt || null, cmp.id]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        },
        { userId: audit.actorId, role: 'admin' }
      );
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient()
        .from('complaints')
        .update({ status: cmp.status, admin_notes: cmp.adminNotes || null, resolved_at: cmp.resolvedAt || null })
        .eq('id', cmp.id);
      if (error) throw new Error(`Failed to update complaint status: ${error.message}`);
      await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      const idx = ds.complaints.findIndex((c) => c.id === cmp.id);
      if (idx >= 0) ds.complaints[idx] = cmp;
      ds.auditLogs.unshift(audit);
    });
  }

  public static async listEvidence(complaintKey: string, userClient?: SupabaseClient): Promise<EvidenceItem[]> {
    assertDbConfigured();
    const complaint = await this.getComplaintById(complaintKey, userClient);
    const keys = complaint ? [complaintKey, complaint.id, complaint.complaintId] : [complaintKey];

    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `SELECT * FROM public.evidence_items WHERE complaint_id = ANY($1) ORDER BY uploaded_at DESC`,
        [keys]
      );
      return res.rows.map(mapPgEvidence);
    }

    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client
        .from('evidence_items')
        .select('*')
        .in('complaint_id', keys)
        .order('uploaded_at', { ascending: false });
      if (error) throw new Error(`Failed to fetch complaint evidence: ${error.message}`);
      return (data || []).map(mapPgEvidence);
    }

    return db
      .readDevStoreSync()
      .evidenceItems.filter((e) => keys.includes(e.complaintId));
  }

  public static async createEvidence(evd: EvidenceItem, audit: AuditLog, userClient?: SupabaseClient): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `INSERT INTO public.evidence_items (id, complaint_id, uploader_id, uploader_name, title, document_type, storage_ref, sha256_checksum, notes, verified_by_officer, uploaded_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [
              evd.id,
              evd.complaintId,
              evd.uploaderId,
              evd.uploaderName,
              evd.title,
              evd.documentType,
              evd.storageRef,
              evd.sha256Checksum,
              evd.notes || null,
              Boolean(evd.verifiedByOfficer),
              evd.uploadedAt,
            ]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        },
        { userId: audit.actorId, role: audit.actorRole }
      );
      return;
    }

    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { error } = await client.from('evidence_items').insert({
        id: evd.id,
        complaint_id: evd.complaintId,
        uploader_id: evd.uploaderId,
        uploader_name: evd.uploaderName,
        title: evd.title,
        document_type: evd.documentType,
        storage_ref: evd.storageRef,
        sha256_checksum: evd.sha256Checksum,
        notes: evd.notes || null,
        verified_by_officer: Boolean(evd.verifiedByOfficer),
        uploaded_at: evd.uploadedAt,
      });
      if (error) throw new Error(`Failed to insert complaint evidence: ${error.message}`);
      await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      ds.evidenceItems.unshift(evd);
      ds.auditLogs.unshift(audit);
    });
  }

  public static async listAppeals(actorId?: string, actorRole?: string, userClient?: SupabaseClient): Promise<AccountAppeal[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const res =
        actorRole === 'admin' || !actorId
          ? await pool.query(`SELECT * FROM public.account_appeals ORDER BY submitted_at DESC`)
          : await pool.query(`SELECT * FROM public.account_appeals WHERE user_id = $1 ORDER BY submitted_at DESC`, [actorId]);
      return res.rows.map(mapPgAppeal);
    }

    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      let query = client.from('account_appeals').select('*').order('submitted_at', { ascending: false });
      if (actorRole !== 'admin' && actorId) {
        query = query.eq('user_id', actorId);
      }
      const { data, error } = await query;
      if (error) throw new Error(`Failed to list appeals: ${error.message}`);
      return (data || []).map(mapPgAppeal);
    }

    const all = db.readDevStoreSync().accountAppeals;
    return actorRole === 'admin' || !actorId ? all : all.filter((a) => a.userId === actorId);
  }

  public static async getAppealById(key: string): Promise<AccountAppeal | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `SELECT * FROM public.account_appeals WHERE id = $1 OR appeal_id = $1 LIMIT 1`,
        [key]
      );
      return res.rows[0] ? mapPgAppeal(res.rows[0]) : null;
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('account_appeals')
        .select('*')
        .or(`id.eq.${key},appeal_id.eq.${key}`)
        .maybeSingle();
      if (error) throw new Error(`Failed to fetch appeal: ${error.message}`);
      return data ? mapPgAppeal(data) : null;
    }
    return db.readDevStoreSync().accountAppeals.find((a) => a.id === key || a.appealId === key) || null;
  }

  public static async createAppeal(appeal: AccountAppeal, user: User | undefined, audit: AuditLog): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `INSERT INTO public.account_appeals (id, appeal_id, user_id, user_name, user_role, reason, statement, evidence_notes, status, submitted_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [
              appeal.id,
              appeal.appealId,
              appeal.userId,
              appeal.userName,
              appeal.userRole,
              appeal.reason,
              appeal.statement,
              appeal.evidenceNotes || null,
              appeal.status,
              appeal.submittedAt,
            ]
          );
          if (user) {
            await client.query(`UPDATE public.users SET status = 'appeal_pending', updated_at = NOW() WHERE id = $1`, [
              user.id,
            ]);
          }
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        },
        { userId: audit.actorId, role: audit.actorRole }
      );
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { error: appErr } = await sb.from('account_appeals').insert({
        id: appeal.id,
        appeal_id: appeal.appealId,
        user_id: appeal.userId,
        user_name: appeal.userName,
        user_role: appeal.userRole,
        reason: appeal.reason,
        statement: appeal.statement,
        evidence_notes: appeal.evidenceNotes || null,
        status: appeal.status,
        submitted_at: appeal.submittedAt,
      });
      if (appErr) throw new Error(`Failed to submit appeal: ${appErr.message}`);
      if (user) {
        const { error: uErr } = await sb.from('users').update({ status: 'appeal_pending' }).eq('id', user.id);
        if (uErr) throw new Error(`Failed to update user status for appeal: ${uErr.message}`);
      }
      await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      ds.accountAppeals.unshift(appeal);
      if (user) {
        const u = ds.users.find((x) => x.id === user.id);
        if (u) u.status = 'appeal_pending';
      }
      ds.auditLogs.unshift(audit);
    });
  }

  public static async reviewAppealTx(params: {
    appealKey: string;
    status: AccountAppeal['status'];
    adminRemarks?: string;
    adminId: string;
    ipAddress: string;
  }): Promise<{ appeal: AccountAppeal; user: User | null }> {
    assertDbConfigured();
    const now = new Date().toISOString();

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const existingRes = await client.query(
            `SELECT * FROM public.account_appeals WHERE id = $1 OR appeal_id = $1 FOR UPDATE`,
            [params.appealKey]
          );
          if (!existingRes.rows[0]) throw new Error('APPEAL_NOT_FOUND');

          const appealRes = await client.query(
            `UPDATE public.account_appeals SET status = $1, admin_remarks = $2, reviewed_at = $3, reviewed_by = $4 WHERE id = $5 RETURNING *`,
            [params.status, params.adminRemarks || null, now, params.adminId, existingRes.rows[0].id]
          );
          const appeal = mapPgAppeal(appealRes.rows[0]);

          let user: User | null = null;
          if (params.status === 'appeal_approved') {
            const uRes = await client.query(
              `UPDATE public.users SET status = 'active', suspension_reason = NULL, updated_at = NOW() WHERE id = $1 RETURNING *`,
              [appeal.userId]
            );
            user = uRes.rows[0] ? mapPgUser(uRes.rows[0]) : null;
          } else if (params.status === 'appeal_rejected') {
            const uRes = await client.query(
              `UPDATE public.users SET status = 'suspended', updated_at = NOW() WHERE id = $1 RETURNING *`,
              [appeal.userId]
            );
            user = uRes.rows[0] ? mapPgUser(uRes.rows[0]) : null;
          }

          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              `log_appeal_rev_${Date.now()}`,
              now,
              params.adminId,
              'admin',
              'ACCOUNT_APPEAL_DETERMINATION',
              `Appeal ${appeal.appealId} determination: ${params.status}. Remarks: ${params.adminRemarks || 'None'}`,
              params.ipAddress,
            ]
          );

          return { appeal, user };
        },
        { userId: params.adminId, role: 'admin' }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const existing = await this.getAppealById(params.appealKey);
      if (!existing) throw new Error('APPEAL_NOT_FOUND');

      const { data: updatedAppealRow, error: aplErr } = await sb
        .from('account_appeals')
        .update({
          status: params.status,
          admin_remarks: params.adminRemarks || null,
          reviewed_at: now,
          reviewed_by: params.adminId,
        })
        .eq('id', existing.id)
        .select('*')
        .single();
      if (aplErr) throw new Error(`Failed to review appeal: ${aplErr.message}`);

      let updatedUser: User | null = null;
      if (params.status === 'appeal_approved' || params.status === 'appeal_rejected') {
        const uUpdate =
          params.status === 'appeal_approved'
            ? { status: 'active', suspension_reason: null }
            : { status: 'suspended' };
        const { data: uRow, error: uErr } = await sb
          .from('users')
          .update(uUpdate)
          .eq('id', existing.userId)
          .select('*')
          .maybeSingle();
        if (uErr) throw new Error(`Failed to update appellant account status: ${uErr.message}`);
        updatedUser = uRow ? mapPgUser(uRow) : null;
      }

      await db.appendAuditLog({
        id: `log_appeal_rev_${Date.now()}`,
        timestamp: now,
        actorId: params.adminId,
        actorRole: 'admin',
        action: 'ACCOUNT_APPEAL_DETERMINATION',
        details: `Appeal ${existing.appealId} determination: ${params.status}. Remarks: ${params.adminRemarks || 'None'}`,
        ipAddress: params.ipAddress,
      });

      return { appeal: mapPgAppeal(updatedAppealRow), user: updatedUser };
    }

    return db.mutateDevStoreSync((ds) => {
      const appeal = ds.accountAppeals.find((a) => a.id === params.appealKey || a.appealId === params.appealKey);
      if (!appeal) throw new Error('APPEAL_NOT_FOUND');
      appeal.status = params.status;
      appeal.adminRemarks = params.adminRemarks;
      appeal.reviewedAt = now;
      appeal.reviewedBy = params.adminId;

      const targetUser = ds.users.find((u) => u.id === appeal.userId) || null;
      if (targetUser) {
        if (params.status === 'appeal_approved') {
          targetUser.status = 'active';
          targetUser.suspensionReason = undefined;
        } else if (params.status === 'appeal_rejected') {
          targetUser.status = 'suspended';
        }
      }

      ds.auditLogs.unshift({
        id: `log_appeal_rev_${Date.now()}`,
        timestamp: now,
        actorId: params.adminId,
        actorRole: 'admin',
        action: 'ACCOUNT_APPEAL_DETERMINATION',
        details: `Appeal ${appeal.appealId} determination: ${params.status}. Remarks: ${params.adminRemarks || 'None'}`,
        ipAddress: params.ipAddress,
      });

      return { appeal: { ...appeal }, user: targetUser ? { ...targetUser } : null };
    });
  }

  // =========================================================================
  // DOCUMENTS, AUDIT LOGS & ADMIN STATS
  // =========================================================================

  public static async getDocumentById(docId: string, userClient?: SupabaseClient): Promise<UploadedDocument | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(`SELECT * FROM public.uploaded_documents WHERE id = $1 LIMIT 1`, [docId]);
      return res.rows[0] ? mapPgDocument(res.rows[0]) : null;
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      const { data, error } = await client.from('uploaded_documents').select('*').eq('id', docId).maybeSingle();
      if (error) throw new Error(`Failed to fetch document: ${error.message}`);
      return data ? mapPgDocument(data) : null;
    }
    return db.readDevStoreSync().uploadedDocuments.find((d) => d.id === docId) || null;
  }

  public static async listDocuments(actorId?: string, actorRole?: string, userClient?: SupabaseClient): Promise<UploadedDocument[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const res =
        actorRole === 'admin' || !actorId
          ? await pool.query(`SELECT * FROM public.uploaded_documents ORDER BY uploaded_at DESC`)
          : await pool.query(`SELECT * FROM public.uploaded_documents WHERE user_id = $1 ORDER BY uploaded_at DESC`, [actorId]);
      return res.rows.map(mapPgDocument);
    }
    if (userClient || isSupabaseAdminConfigured()) {
      const client = userClient || getServiceAdminClient();
      let query = client.from('uploaded_documents').select('*').order('uploaded_at', { ascending: false });
      if (actorRole !== 'admin' && actorId) {
        query = query.eq('user_id', actorId);
      }
      const { data, error } = await query;
      if (error) throw new Error(`Failed to list documents: ${error.message}`);
      return (data || []).map(mapPgDocument);
    }
    const docs = db.readDevStoreSync().uploadedDocuments;
    return actorRole === 'admin' || !actorId ? docs : docs.filter((d) => d.userId === actorId);
  }

  public static async saveDocumentRecord(doc: UploadedDocument, audit: AuditLog): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(
        async (client) => {
          await client.query(
            `INSERT INTO public.uploaded_documents (id, user_id, document_type, original_name, sanitized_filename, storage_path, storage_bucket, mime_type, file_size_bytes, sha256_checksum, is_verified, uploaded_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
            [
              doc.id,
              doc.userId,
              doc.documentType,
              doc.originalName,
              doc.sanitizedFilename,
              doc.storagePath,
              doc.storageBucket || 'local_vault',
              doc.mimeType,
              doc.sizeBytes,
              doc.sha256Checksum,
              doc.isVerified,
              doc.uploadedAt,
            ]
          );
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        },
        { userId: audit.actorId, role: audit.actorRole }
      );
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('uploaded_documents').insert({
        id: doc.id,
        user_id: doc.userId,
        document_type: doc.documentType,
        original_name: doc.originalName,
        sanitized_filename: doc.sanitizedFilename,
        storage_path: doc.storagePath,
        storage_bucket: doc.storageBucket || 'local_vault',
        mime_type: doc.mimeType,
        file_size_bytes: doc.sizeBytes,
        sha256_checksum: doc.sha256Checksum,
        is_verified: doc.isVerified,
        uploaded_at: doc.uploadedAt,
      });
      if (error) throw new Error(`Failed to persist uploaded document record: ${error.message}`);
      await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      ds.uploadedDocuments.unshift(doc);
      ds.auditLogs.unshift(audit);
    });
  }

  public static async listAuditLogs(page = 1, limit = 100): Promise<{ logs: AuditLog[]; total: number; page: number; limit: number }> {
    assertDbConfigured();
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
    const offset = (safePage - 1) * safeLimit;

    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const [rowsRes, cntRes] = await Promise.all([
        pool.query(`SELECT * FROM public.audit_logs ORDER BY timestamp DESC LIMIT $1 OFFSET $2`, [safeLimit, offset]),
        pool.query(`SELECT COUNT(*)::int AS cnt FROM public.audit_logs`),
      ]);
      return { logs: rowsRes.rows.map(mapPgAuditLog), total: cntRes.rows[0].cnt, page: safePage, limit: safeLimit };
    }

    if (isSupabaseAdminConfigured()) {
      const { data, count, error } = await getServiceAdminClient()
        .from('audit_logs')
        .select('*', { count: 'exact' })
        .order('timestamp', { ascending: false })
        .range(offset, offset + safeLimit - 1);
      if (error) throw new Error(`Failed to list audit logs: ${error.message}`);
      return { logs: (data || []).map(mapPgAuditLog), total: count ?? (data?.length || 0), page: safePage, limit: safeLimit };
    }

    const logs = db.readDevStoreSync().auditLogs;
    return { logs: logs.slice(offset, offset + safeLimit), total: logs.length, page: safePage, limit: safeLimit };
  }

  public static async getAdminStats(): Promise<{
    totalWorkers: number;
    totalEmployers: number;
    totalJobs: number;
    openComplaints: number;
    pendingVerifications: number;
    totalAuditLogs: number;
    totalDocuments: number;
    totalEvidence: number;
    pendingAppeals: number;
    suspendedAccounts: number;
    totalApplications: number;
    totalWorkDiaries: number;
  }> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const res = await pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM public.users WHERE role = 'worker') AS total_workers,
          (SELECT COUNT(*)::int FROM public.users WHERE role = 'employer') AS total_employers,
          (SELECT COUNT(*)::int FROM public.jobs) AS total_jobs,
          (SELECT COUNT(*)::int FROM public.complaints WHERE status IN ('submitted', 'under_review')) AS open_complaints,
          (SELECT COUNT(*)::int FROM public.users WHERE kyc_status = 'pending') AS pending_verifications,
          (SELECT COUNT(*)::int FROM public.audit_logs) AS total_audit_logs,
          (SELECT COUNT(*)::int FROM public.uploaded_documents) AS total_documents,
          (SELECT COUNT(*)::int FROM public.evidence_items) AS total_evidence,
          (SELECT COUNT(*)::int FROM public.account_appeals WHERE status IN ('submitted', 'under_review')) AS pending_appeals,
          (SELECT COUNT(*)::int FROM public.users WHERE status = 'suspended') AS suspended_accounts,
          (SELECT COUNT(*)::int FROM public.job_applications) AS total_applications,
          (SELECT COUNT(*)::int FROM public.work_diaries) AS total_work_diaries
      `);
      const r = res.rows[0];
      return {
        totalWorkers: r.total_workers,
        totalEmployers: r.total_employers,
        totalJobs: r.total_jobs,
        openComplaints: r.open_complaints,
        pendingVerifications: r.pending_verifications,
        totalAuditLogs: r.total_audit_logs,
        totalDocuments: r.total_documents,
        totalEvidence: r.total_evidence,
        pendingAppeals: r.pending_appeals,
        suspendedAccounts: r.suspended_accounts,
        totalApplications: r.total_applications,
        totalWorkDiaries: r.total_work_diaries,
      };
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const [users, jobs, complaints, audits, docs, evidence, appeals, apps, diaries] = await Promise.all([
        sb.from('users').select('role, kyc_status, status'),
        sb.from('jobs').select('id', { count: 'exact', head: true }),
        sb.from('complaints').select('status'),
        sb.from('audit_logs').select('id', { count: 'exact', head: true }),
        sb.from('uploaded_documents').select('id', { count: 'exact', head: true }),
        sb.from('evidence_items').select('id', { count: 'exact', head: true }),
        sb.from('account_appeals').select('status'),
        sb.from('job_applications').select('id', { count: 'exact', head: true }),
        sb.from('work_diaries').select('id', { count: 'exact', head: true }),
      ]);
      if (users.error) throw new Error(`Failed to compute admin stats: ${users.error.message}`);
      const uRows = users.data || [];
      const cRows = complaints.data || [];
      const aRows = appeals.data || [];
      return {
        totalWorkers: uRows.filter((u) => u.role === 'worker').length,
        totalEmployers: uRows.filter((u) => u.role === 'employer').length,
        totalJobs: jobs.count || 0,
        openComplaints: cRows.filter((c) => c.status === 'submitted' || c.status === 'under_review').length,
        pendingVerifications: uRows.filter((u) => u.kyc_status === 'pending').length,
        totalAuditLogs: audits.count || 0,
        totalDocuments: docs.count || 0,
        totalEvidence: evidence.count || 0,
        pendingAppeals: aRows.filter((a) => a.status === 'submitted' || a.status === 'under_review').length,
        suspendedAccounts: uRows.filter((u) => u.status === 'suspended').length,
        totalApplications: apps.count || 0,
        totalWorkDiaries: diaries.count || 0,
      };
    }

    const ds = db.readDevStoreSync();
    return {
      totalWorkers: ds.users.filter((u) => u.role === 'worker').length,
      totalEmployers: ds.users.filter((u) => u.role === 'employer').length,
      totalJobs: ds.jobPostings.length,
      openComplaints: ds.complaints.filter((c) => c.status === 'submitted' || c.status === 'under_review').length,
      pendingVerifications: ds.users.filter((u) => u.kycStatus === 'pending').length,
      totalAuditLogs: ds.auditLogs.length,
      totalDocuments: ds.uploadedDocuments.length,
      totalEvidence: ds.evidenceItems.length,
      pendingAppeals: ds.accountAppeals.filter((a) => a.status === 'submitted' || a.status === 'under_review').length,
      suspendedAccounts: ds.users.filter((u) => u.status === 'suspended').length,
      totalApplications: ds.jobApplications.length,
      totalWorkDiaries: ds.workDiaryEntries.length,
    };
  }

  // =========================================================================
  // GOVERNMENT INFORMATION CENTRE, SCHEMES, NEWS & LEARNING
  // =========================================================================

  public static async listGovernmentSchemes(): Promise<GovernmentScheme[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(`SELECT * FROM public.government_schemes ORDER BY name ASC`);
      return res.rows.map(mapPgScheme);
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient().from('government_schemes').select('*').order('name');
      if (error) throw new Error(`Failed to fetch government schemes: ${error.message}`);
      return (data || []).map(mapPgScheme);
    }
    return db.readDevStoreSync().governmentSchemes;
  }

  public static async listLearningResources(category?: string): Promise<LearningResource[]> {
    assertDbConfigured();
    let items: LearningResource[] = [];
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(`SELECT * FROM public.learning_resources`);
      items = res.rows.map(mapPgLearning);
    } else if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient().from('learning_resources').select('*');
      if (error) throw new Error(`Failed to fetch learning resources: ${error.message}`);
      items = (data || []).map(mapPgLearning);
    } else {
      items = db.readDevStoreSync().learningResources;
    }

    if (category && category !== 'all') {
      items = items.filter((l) => l.category === category);
    }
    return items;
  }

  public static async insertLearningResource(resource: LearningResource): Promise<LearningResource> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query(
        `INSERT INTO public.learning_resources
         (id, title, hindi_title, kannada_title, category, channel_name, duration_minutes, video_url, thumbnail_url, description, level)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           hindi_title = EXCLUDED.hindi_title,
           kannada_title = EXCLUDED.kannada_title,
           category = EXCLUDED.category,
           channel_name = EXCLUDED.channel_name,
           duration_minutes = EXCLUDED.duration_minutes,
           video_url = EXCLUDED.video_url,
           thumbnail_url = EXCLUDED.thumbnail_url,
           description = EXCLUDED.description,
           level = EXCLUDED.level`,
        [
          resource.id,
          resource.title,
          resource.hindiTitle || null,
          resource.kannadaTitle || null,
          resource.category,
          resource.channelName,
          resource.durationMinutes,
          resource.videoUrl,
          resource.thumbnailUrl,
          resource.description,
          resource.level,
        ]
      );
      return resource;
    }
    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('learning_resources').upsert({
        id: resource.id,
        title: resource.title,
        hindi_title: resource.hindiTitle || null,
        kannada_title: resource.kannadaTitle || null,
        category: resource.category,
        channel_name: resource.channelName,
        duration_minutes: resource.durationMinutes,
        video_url: resource.videoUrl,
        thumbnail_url: resource.thumbnailUrl,
        description: resource.description,
        level: resource.level,
      });
      if (error) throw new Error(`Failed to save learning resource: ${error.message}`);
      return resource;
    }
    db.mutateDevStoreSync((ds) => {
      const idx = ds.learningResources.findIndex((r) => r.id === resource.id);
      if (idx >= 0) {
        ds.learningResources[idx] = resource;
      } else {
        ds.learningResources.unshift(resource);
      }
    });
    return resource;
  }

  public static async listGovernmentInfoItems(filters: {
    category?: GovernmentCategory;
    state?: string;
    occupation?: string;
    language?: 'en' | 'hi' | 'kn';
    search?: string;
    staleOnly?: boolean;
    status?: string;
  } = {}): Promise<GovernmentInfoItem[]> {
    assertDbConfigured();
    let items: GovernmentInfoItem[] = [];

    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(`SELECT * FROM public.government_info_items ORDER BY published_date DESC`);
      items = res.rows.map(mapPgGovInfo);
    } else if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('government_info_items')
        .select('*')
        .order('published_date', { ascending: false });
      if (error) throw new Error(`Failed to list government info items: ${error.message}`);
      items = (data || []).map(mapPgGovInfo);
    } else {
      items = [...db.readDevStoreSync().governmentInfoItems];
    }

    if (filters.category) {
      items = items.filter((item) => item.category === filters.category);
    }
    if (filters.state && filters.state !== 'All India' && filters.state !== 'all') {
      items = items.filter(
        (item) => item.state === 'All India' || item.state.toLowerCase() === filters.state!.toLowerCase()
      );
    }
    if (filters.occupation && filters.occupation !== 'All') {
      items = items.filter(
        (item) =>
          item.targetOccupations.includes('All') ||
          item.targetOccupations.some((occ) => occ.toLowerCase().includes(filters.occupation!.toLowerCase()))
      );
    }
    if (filters.language) {
      items = items.filter((item) => item.languages.includes(filters.language!));
    }
    if (filters.status) {
      items = items.filter((item) => item.status === filters.status);
    }
    if (filters.search && filters.search.trim()) {
      const q = filters.search.toLowerCase().trim();
      items = items.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          (item.titleHindi && item.titleHindi.toLowerCase().includes(q)) ||
          (item.titleKannada && item.titleKannada.toLowerCase().includes(q)) ||
          item.description.toLowerCase().includes(q) ||
          item.department.toLowerCase().includes(q) ||
          item.benefits.some((b) => b.toLowerCase().includes(q)) ||
          item.eligibilityCriteria.some((e) => e.toLowerCase().includes(q))
      );
    }
    if (filters.staleOnly) {
      items = items.filter((item) => {
        const diffDays = Math.floor((Date.now() - new Date(item.lastVerifiedAt).getTime()) / 86400000);
        return diffDays > 30 || item.isStale;
      });
    }

    return items;
  }

  public static async getGovernmentInfoItemById(id: string): Promise<GovernmentInfoItem | null> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(`SELECT * FROM public.government_info_items WHERE id = $1 LIMIT 1`, [id]);
      return res.rows[0] ? mapPgGovInfo(res.rows[0]) : null;
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('government_info_items')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error(`Failed to fetch government info item: ${error.message}`);
      return data ? mapPgGovInfo(data) : null;
    }
    return db.readDevStoreSync().governmentInfoItems.find((i) => i.id === id) || null;
  }

  public static async saveGovernmentInfoItem(item: GovernmentInfoItem, audit?: AuditLog): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await withPgTransaction(async (client) => {
        await client.query(
          `INSERT INTO public.government_info_items (id, category, title, title_hindi, title_kannada, department, description, description_hindi, description_kannada, target_occupations, state, languages, eligibility_criteria, benefits, required_documents, official_source_url, source_domain, is_verified_govt_source, published_date, last_verified_at, is_stale, staleness_days, duplicate_checksum, application_steps, helpline_number, video_metadata, verified_by_admin_id, admin_correction_notes, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
           ON CONFLICT (id) DO UPDATE SET
             title=EXCLUDED.title, official_source_url=EXCLUDED.official_source_url, source_domain=EXCLUDED.source_domain,
             is_verified_govt_source=EXCLUDED.is_verified_govt_source, last_verified_at=EXCLUDED.last_verified_at,
             is_stale=EXCLUDED.is_stale, staleness_days=EXCLUDED.staleness_days, duplicate_checksum=EXCLUDED.duplicate_checksum,
             eligibility_criteria=EXCLUDED.eligibility_criteria, benefits=EXCLUDED.benefits,
             verified_by_admin_id=EXCLUDED.verified_by_admin_id, admin_correction_notes=EXCLUDED.admin_correction_notes,
             status=EXCLUDED.status`,
          [
            item.id, item.category, item.title, item.titleHindi || null, item.titleKannada || null,
            item.department, item.description, item.descriptionHindi || null, item.descriptionKannada || null,
            item.targetOccupations, item.state, item.languages, item.eligibilityCriteria, item.benefits,
            item.requiredDocuments, item.officialSourceUrl, item.sourceDomain, item.isVerifiedGovtSource,
            item.publishedDate, item.lastVerifiedAt, item.isStale, item.stalenessDays, item.duplicateChecksum,
            item.applicationSteps || [], item.helplineNumber || null,
            item.videoMetadata ? JSON.stringify(item.videoMetadata) : null,
            item.verifiedByAdminId || null, item.adminCorrectionNotes || null, item.status || 'active',
          ]
        );
        if (audit) {
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [audit.id, audit.timestamp, audit.actorId, audit.actorRole, audit.action, audit.details, audit.ipAddress || '0.0.0.0']
          );
        }
      });
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('government_info_items').upsert({
        id: item.id,
        category: item.category,
        title: item.title,
        title_hindi: item.titleHindi || null,
        title_kannada: item.titleKannada || null,
        department: item.department,
        description: item.description,
        description_hindi: item.descriptionHindi || null,
        description_kannada: item.descriptionKannada || null,
        target_occupations: item.targetOccupations,
        state: item.state,
        languages: item.languages,
        eligibility_criteria: item.eligibilityCriteria,
        benefits: item.benefits,
        required_documents: item.requiredDocuments,
        official_source_url: item.officialSourceUrl,
        source_domain: item.sourceDomain,
        is_verified_govt_source: item.isVerifiedGovtSource,
        published_date: item.publishedDate,
        last_verified_at: item.lastVerifiedAt,
        is_stale: item.isStale,
        staleness_days: item.stalenessDays,
        duplicate_checksum: item.duplicateChecksum,
        application_steps: item.applicationSteps || [],
        helpline_number: item.helplineNumber || null,
        video_metadata: item.videoMetadata || null,
        verified_by_admin_id: item.verifiedByAdminId || null,
        admin_correction_notes: item.adminCorrectionNotes || null,
        status: item.status || 'active',
      });
      if (error) throw new Error(`Failed to save government info item: ${error.message}`);
      if (audit) await db.appendAuditLog(audit);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      const idx = ds.governmentInfoItems.findIndex((i) => i.id === item.id);
      if (idx >= 0) ds.governmentInfoItems[idx] = item;
      else ds.governmentInfoItems.unshift(item);
      if (audit) ds.auditLogs.unshift(audit);
    });
  }

  public static async listNewsArticles(includePending = false): Promise<NewsArticle[]> {
    assertDbConfigured();
    let articles: NewsArticle[] = [];
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(`SELECT * FROM public.news_articles ORDER BY published_at DESC`);
      articles = res.rows.map(mapPgNews);
    } else if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('news_articles')
        .select('*')
        .order('published_at', { ascending: false });
      if (error) throw new Error(`Failed to fetch news articles: ${error.message}`);
      articles = (data || []).map(mapPgNews);
    } else {
      articles = [...db.readDevStoreSync().newsArticles];
    }

    if (includePending) return articles;
    return articles.filter((a) => a.verificationStatus !== 'rejected');
  }

  public static async insertNewsArticlesDedup(articles: NewsArticle[]): Promise<{
    insertedCount: number;
    duplicatesSkipped: number;
  }> {
    assertDbConfigured();
    if (articles.length === 0) return { insertedCount: 0, duplicatesSkipped: 0 };

    if (isPostgresPoolConfigured()) {
      let insertedCount = 0;
      let duplicatesSkipped = 0;
      await withPgTransaction(async (client) => {
        for (const a of articles) {
          const res = await client.query(
            `INSERT INTO public.news_articles (id, headline, summary, category, source, source_url, published_at, state, is_official_pib, duplicate_checksum, verification_status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             ON CONFLICT DO NOTHING RETURNING id`,
            [
              a.id,
              a.headline,
              a.summary,
              a.category,
              a.source,
              a.sourceUrl,
              a.publishedAt,
              a.state,
              a.isOfficialPib,
              a.duplicateChecksum || null,
              a.verificationStatus || 'pending_admin_review',
            ]
          );
          if (res.rows.length > 0) insertedCount++;
          else duplicatesSkipped++;
        }
      });
      return { insertedCount, duplicatesSkipped };
    }

    if (isSupabaseAdminConfigured()) {
      const existing = await this.listNewsArticles(true);
      const existingChecksums = new Set(existing.map((e) => e.duplicateChecksum).filter(Boolean));
      const existingUrls = new Set(existing.map((e) => e.sourceUrl));
      const toInsert = articles.filter(
        (a) => !(a.duplicateChecksum && existingChecksums.has(a.duplicateChecksum)) && !existingUrls.has(a.sourceUrl)
      );
      if (toInsert.length > 0) {
        const { error } = await getServiceAdminClient().from('news_articles').insert(
          toInsert.map((a) => ({
            id: a.id,
            headline: a.headline,
            summary: a.summary,
            category: a.category,
            source: a.source,
            source_url: a.sourceUrl,
            published_at: a.publishedAt,
            state: a.state,
            is_official_pib: a.isOfficialPib,
            duplicate_checksum: a.duplicateChecksum || null,
            verification_status: a.verificationStatus || 'pending_admin_review',
          }))
        );
        if (error) throw new Error(`Failed to insert synced news articles: ${error.message}`);
      }
      return {
        insertedCount: toInsert.length,
        duplicatesSkipped: articles.length - toInsert.length,
      };
    }

    return db.mutateDevStoreSync((ds) => {
      const existingChecksums = new Set(ds.newsArticles.map((e) => e.duplicateChecksum).filter(Boolean));
      const existingUrls = new Set(ds.newsArticles.map((e) => e.sourceUrl));
      const existingHeadlines = new Set(ds.newsArticles.map((e) => e.headline.trim().toLowerCase()));
      let insertedCount = 0;
      let duplicatesSkipped = 0;
      for (const a of articles) {
        const dup =
          (a.duplicateChecksum && existingChecksums.has(a.duplicateChecksum)) ||
          existingUrls.has(a.sourceUrl) ||
          existingHeadlines.has(a.headline.trim().toLowerCase());
        if (dup) {
          duplicatesSkipped++;
        } else {
          ds.newsArticles.unshift(a);
          if (a.duplicateChecksum) existingChecksums.add(a.duplicateChecksum);
          existingUrls.add(a.sourceUrl);
          existingHeadlines.add(a.headline.trim().toLowerCase());
          insertedCount++;
        }
      }
      return { insertedCount, duplicatesSkipped };
    });
  }

  public static async verifyNewsArticle(
    articleId: string,
    adminId: string,
    status: 'verified' | 'rejected',
    ipAddress = '0.0.0.0'
  ): Promise<NewsArticle | null> {
    assertDbConfigured();
    const now = new Date().toISOString();

    if (isPostgresPoolConfigured()) {
      return await withPgTransaction(
        async (client) => {
          const res = await client.query(
            `UPDATE public.news_articles SET verification_status = $1, verified_by_admin_id = $2, verified_at = $3 WHERE id = $4 RETURNING *`,
            [status, adminId, now, articleId]
          );
          if (!res.rows[0]) return null;
          await client.query(
            `INSERT INTO public.audit_logs (id, timestamp, actor_id, actor_role, action, details, ip_address) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
              `log_news_ver_${Date.now()}`,
              now,
              adminId,
              'admin',
              'NEWS_ARTICLE_VERIFICATION',
              `Admin marked article "${res.rows[0].headline}" [${articleId}] as ${status}.`,
              ipAddress,
            ]
          );
          return mapPgNews(res.rows[0]);
        },
        { userId: adminId, role: 'admin' }
      );
    }

    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('news_articles')
        .update({
          verification_status: status,
          verified_by_admin_id: adminId,
          verified_at: now,
        })
        .eq('id', articleId)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`Failed to verify news article: ${error.message}`);
      if (!data) return null;
      await db.appendAuditLog({
        id: `log_news_ver_${Date.now()}`,
        timestamp: now,
        actorId: adminId,
        actorRole: 'admin',
        action: 'NEWS_ARTICLE_VERIFICATION',
        details: `Admin marked article "${data.headline}" [${articleId}] as ${status}.`,
        ipAddress,
      });
      return mapPgNews(data);
    }

    return db.mutateDevStoreSync((ds) => {
      const article = ds.newsArticles.find((a) => a.id === articleId);
      if (!article) return null;
      article.verificationStatus = status;
      article.verifiedByAdminId = adminId;
      article.verifiedAt = now;
      ds.auditLogs.unshift({
        id: `log_news_ver_${Date.now()}`,
        timestamp: now,
        actorId: adminId,
        actorRole: 'admin',
        action: 'NEWS_ARTICLE_VERIFICATION',
        details: `Admin marked article "${article.headline}" [${articleId}] as ${status}.`,
        ipAddress,
      });
      return { ...article };
    });
  }

  public static async recordFeedSyncRun(run: FeedSyncRun): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query(
        `INSERT INTO public.feed_sync_runs (id, feed_key, feed_name, feed_url, status, items_fetched, items_inserted, duplicates_skipped, error_message, synced_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          run.id,
          run.feedKey,
          run.feedName,
          run.feedUrl || null,
          run.status,
          run.itemsFetched,
          run.itemsInserted,
          run.duplicatesSkipped,
          run.errorMessage || null,
          run.syncedAt,
        ]
      );
      return;
    }

    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('feed_sync_runs').insert({
        id: run.id,
        feed_key: run.feedKey,
        feed_name: run.feedName,
        feed_url: run.feedUrl || null,
        status: run.status,
        items_fetched: run.itemsFetched,
        items_inserted: run.itemsInserted,
        duplicates_skipped: run.duplicatesSkipped,
        error_message: run.errorMessage || null,
        synced_at: run.syncedAt,
      });
      if (error) throw new Error(`Failed to record feed sync run: ${error.message}`);
      return;
    }

    db.mutateDevStoreSync((ds) => {
      ds.feedSyncRuns = ds.feedSyncRuns || [];
      ds.feedSyncRuns.unshift(run);
      if (ds.feedSyncRuns.length > 50) ds.feedSyncRuns = ds.feedSyncRuns.slice(0, 50);
    });
  }

  public static async listFeedSyncRuns(limit = 20): Promise<FeedSyncRun[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `SELECT * FROM public.feed_sync_runs ORDER BY synced_at DESC LIMIT $1`,
        [limit]
      );
      return res.rows.map(mapPgFeedSyncRun);
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('feed_sync_runs')
        .select('*')
        .order('synced_at', { ascending: false })
        .limit(limit);
      if (error) throw new Error(`Failed to list feed sync runs: ${error.message}`);
      return (data || []).map(mapPgFeedSyncRun);
    }
    return (db.readDevStoreSync().feedSyncRuns || []).slice(0, limit);
  }

  // =========================================================================
  // DISTRIBUTED SCHEDULER LOCKS & EXECUTION HISTORY
  // =========================================================================

  public static async acquireJobLock(jobId: string, instanceId: string, leaseSeconds = 300): Promise<boolean> {
    assertDbConfigured();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + leaseSeconds * 1000).toISOString();

    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `INSERT INTO public.background_job_locks (job_id, locked_by, locked_at, expires_at)
         VALUES ($1, $2, NOW(), $3)
         ON CONFLICT (job_id) DO UPDATE
         SET locked_by = EXCLUDED.locked_by, locked_at = NOW(), expires_at = EXCLUDED.expires_at
         WHERE public.background_job_locks.expires_at < NOW() OR public.background_job_locks.locked_by = $2
         RETURNING job_id`,
        [jobId, instanceId, expiresAt]
      );
      return res.rows.length > 0;
    }

    if (isSupabaseAdminConfigured()) {
      const sb = getServiceAdminClient();
      const { data: existing, error: fetchErr } = await sb
        .from('background_job_locks')
        .select('*')
        .eq('job_id', jobId)
        .maybeSingle();
      if (fetchErr) throw new Error(`Failed to read job lock: ${fetchErr.message}`);
      if (existing && new Date(existing.expires_at).getTime() > now.getTime() && existing.locked_by !== instanceId) {
        return false;
      }
      const { error: upsertErr } = await sb.from('background_job_locks').upsert({
        job_id: jobId,
        locked_by: instanceId,
        locked_at: now.toISOString(),
        expires_at: expiresAt,
      });
      if (upsertErr) throw new Error(`Failed to acquire job lock: ${upsertErr.message}`);
      return true;
    }

    return db.mutateDevStoreSync((ds) => {
      ds.backgroundJobLocks = ds.backgroundJobLocks || [];
      const existing = ds.backgroundJobLocks.find((l) => l.jobId === jobId);
      if (existing && new Date(existing.expiresAt).getTime() > now.getTime() && existing.lockedBy !== instanceId) {
        return false;
      }
      const newLock: BackgroundJobLock = {
        jobId,
        lockedBy: instanceId,
        lockedAt: now.toISOString(),
        expiresAt,
      };
      if (existing) {
        Object.assign(existing, newLock);
      } else {
        ds.backgroundJobLocks.push(newLock);
      }
      return true;
    });
  }

  public static async releaseJobLock(jobId: string, instanceId: string): Promise<void> {
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query(`DELETE FROM public.background_job_locks WHERE job_id = $1 AND locked_by = $2`, [
        jobId,
        instanceId,
      ]);
      return;
    }
    if (isSupabaseAdminConfigured()) {
      await getServiceAdminClient()
        .from('background_job_locks')
        .delete()
        .eq('job_id', jobId)
        .eq('locked_by', instanceId);
      return;
    }
    if (db.isUsingDevDiskStore()) {
      db.mutateDevStoreSync((ds) => {
        ds.backgroundJobLocks = (ds.backgroundJobLocks || []).filter(
          (l) => !(l.jobId === jobId && l.lockedBy === instanceId)
        );
      });
    }
  }

  public static async findJobExecutionByIdempotencyKey(key: string): Promise<BackgroundJobExecution | null> {
    if (!key) return null;
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const res = await getPgPool()!.query(
        `SELECT * FROM public.background_job_executions WHERE idempotency_key = $1 LIMIT 1`,
        [key]
      );
      return res.rows[0] ? mapPgJobExecution(res.rows[0]) : null;
    }
    if (isSupabaseAdminConfigured()) {
      const { data, error } = await getServiceAdminClient()
        .from('background_job_executions')
        .select('*')
        .eq('idempotency_key', key)
        .maybeSingle();
      if (error) throw new Error(`Failed to lookup job idempotency key: ${error.message}`);
      return data ? mapPgJobExecution(data) : null;
    }
    return (db.readDevStoreSync().backgroundJobExecutions || []).find((e) => e.idempotencyKey === key) || null;
  }

  public static async recordJobExecutionStart(exec: BackgroundJobExecution): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query(
        `INSERT INTO public.background_job_executions (id, job_id, trigger_source, idempotency_key, status, started_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [exec.id, exec.jobId, exec.triggerSource, exec.idempotencyKey || null, exec.status, exec.startedAt]
      );
      return;
    }
    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient().from('background_job_executions').insert({
        id: exec.id,
        job_id: exec.jobId,
        trigger_source: exec.triggerSource,
        idempotency_key: exec.idempotencyKey || null,
        status: exec.status,
        started_at: exec.startedAt,
      });
      if (error) throw new Error(`Failed to record job execution start: ${error.message}`);
      return;
    }
    db.mutateDevStoreSync((ds) => {
      ds.backgroundJobExecutions = ds.backgroundJobExecutions || [];
      ds.backgroundJobExecutions.unshift(exec);
      if (ds.backgroundJobExecutions.length > 100) ds.backgroundJobExecutions = ds.backgroundJobExecutions.slice(0, 100);
    });
  }

  public static async recordJobExecutionFinish(params: {
    id: string;
    status: 'completed' | 'failed';
    resultSummary?: string;
    errorMessage?: string;
    finishedAt: string;
    durationMs: number;
  }): Promise<void> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      await getPgPool()!.query(
        `UPDATE public.background_job_executions SET status=$1, result_summary=$2, error_message=$3, finished_at=$4, duration_ms=$5 WHERE id=$6`,
        [params.status, params.resultSummary || null, params.errorMessage || null, params.finishedAt, params.durationMs, params.id]
      );
      return;
    }
    if (isSupabaseAdminConfigured()) {
      const { error } = await getServiceAdminClient()
        .from('background_job_executions')
        .update({
          status: params.status,
          result_summary: params.resultSummary || null,
          error_message: params.errorMessage || null,
          finished_at: params.finishedAt,
          duration_ms: params.durationMs,
        })
        .eq('id', params.id);
      if (error) throw new Error(`Failed to record job execution finish: ${error.message}`);
      return;
    }
    db.mutateDevStoreSync((ds) => {
      const ex = (ds.backgroundJobExecutions || []).find((e) => e.id === params.id);
      if (ex) {
        ex.status = params.status;
        ex.resultSummary = params.resultSummary;
        ex.errorMessage = params.errorMessage;
        ex.finishedAt = params.finishedAt;
        ex.durationMs = params.durationMs;
      }
    });
  }

  public static async listJobExecutions(jobId?: string, limit = 50): Promise<BackgroundJobExecution[]> {
    assertDbConfigured();
    if (isPostgresPoolConfigured()) {
      const pool = getPgPool()!;
      const res = jobId
        ? await pool.query(
            `SELECT * FROM public.background_job_executions WHERE job_id = $1 ORDER BY started_at DESC LIMIT $2`,
            [jobId, limit]
          )
        : await pool.query(`SELECT * FROM public.background_job_executions ORDER BY started_at DESC LIMIT $1`, [limit]);
      return res.rows.map(mapPgJobExecution);
    }
    if (isSupabaseAdminConfigured()) {
      let query = getServiceAdminClient()
        .from('background_job_executions')
        .select('*')
        .order('started_at', { ascending: false })
        .limit(limit);
      if (jobId) query = query.eq('job_id', jobId);
      const { data, error } = await query;
      if (error) throw new Error(`Failed to list job executions: ${error.message}`);
      return (data || []).map(mapPgJobExecution);
    }
    const execs = db.readDevStoreSync().backgroundJobExecutions || [];
    return (jobId ? execs.filter((e) => e.jobId === jobId) : execs).slice(0, limit);
  }
}
