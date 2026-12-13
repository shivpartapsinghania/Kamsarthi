import os from 'os';
import { config } from '../config/env.ts';
import { evaluateJobWorkerMatch } from '../database/db.ts';
import { DbOperations } from '../database/operations.ts';
import { BackupService } from '../database/backup.ts';
import { GovernmentContentEngine } from './governmentContentEngine.ts';
import { logger } from './logger.ts';
import { JobNotification } from '../../types/index.ts';

export type JobTriggerSource = 'external_cron' | 'admin_manual' | 'dev_interval';

export interface BackgroundJobStatus {
  id: string;
  name: string;
  intervalMinutes: number;
  lastRunAt: string | null;
  lastTriggerSource: string | null;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'integration_pending';
  totalRuns: number;
  lastResult?: string;
}

interface RegisteredJob {
  id: string;
  name: string;
  intervalMinutes: number;
  handler: () => Promise<string>;
}

const INSTANCE_ID = `${os.hostname()}_pid${process.pid}_${Math.random().toString(36).slice(2, 6)}`;

export class BackgroundJobService {
  private static timers: Map<string, NodeJS.Timeout> = new Map();
  private static jobs: Map<string, RegisteredJob> = new Map();
  private static isInitialized = false;

  private static ensureRegistry() {
    if (this.jobs.size > 0) return;

    this.jobs.set('job_match_evaluator', {
      id: 'job_match_evaluator',
      name: 'Worker Job Match & Alert Dispatcher',
      intervalMinutes: 10,
      handler: () => this.runJobMatchEvaluator(),
    });

    this.jobs.set('news_sync_service', {
      id: 'news_sync_service',
      name: 'Official PIB / Labour RSS Feed Sync & Staleness Check',
      intervalMinutes: 60,
      handler: () => this.runNewsSync(),
    });

    this.jobs.set('db_backup_scheduler', {
      id: 'db_backup_scheduler',
      name: 'Persistent Database Backup & Verification Scheduler',
      intervalMinutes: 720,
      handler: async () => {
        const snapshot = await BackupService.createBackup('system_cron_worker');
        return `Backup manifest ${snapshot.id} recorded [mode=${snapshot.mode}, users=${snapshot.recordCounts.users}, jobs=${snapshot.recordCounts.jobPostings}]`;
      },
    });
  }

  /**
   * Registers background job definitions.
   * In production, recurring triggers MUST be invoked via external cron webhooks (/api/cron/run/:jobId)
   * secured by CRON_SECRET + DB distributed locking (no in-process production setInterval).
   */
  public static init() {
    if (this.isInitialized) return;
    this.isInitialized = true;
    this.ensureRegistry();

    if (config.scheduler.enableDevIntervals) {
      for (const job of this.jobs.values()) {
        const timer = setInterval(() => {
          this.executeJob(job.id, { triggerSource: 'dev_interval' }).catch((err) => {
            logger.error(`Dev interval job ${job.id} failed`, err, { context: 'BackgroundJobService' });
          });
        }, job.intervalMinutes * 60 * 1000);
        if (typeof timer.unref === 'function') timer.unref();
        this.timers.set(job.id, timer);
      }
      logger.info('BackgroundJobService registered with local dev interval timers.', {
        context: 'BackgroundJobService',
      });
    } else {
      logger.info(
        'BackgroundJobService registered in webhook/external-cron mode (in-process setInterval disabled).',
        { context: 'BackgroundJobService' }
      );
    }
  }

  public static isKnownJob(jobId: string): boolean {
    this.ensureRegistry();
    return this.jobs.has(jobId);
  }

  /**
   * Executes a registered job with idempotency deduplication, distributed DB lock,
   * and persistent execution history.
   */
  public static async executeJob(
    jobId: string,
    options: {
      triggerSource?: JobTriggerSource;
      idempotencyKey?: string;
    } = {}
  ): Promise<{ success: boolean; deduplicated?: boolean; locked?: boolean; result: string }> {
    this.ensureRegistry();
    const job = this.jobs.get(jobId);
    if (!job) {
      return { success: false, result: `Job ${jobId} not found` };
    }

    const triggerSource = options.triggerSource || 'admin_manual';

    if (options.idempotencyKey) {
      const existingExec = await DbOperations.findJobExecutionByIdempotencyKey(options.idempotencyKey);
      if (existingExec) {
        return {
          success: existingExec.status === 'completed',
          deduplicated: true,
          result: existingExec.resultSummary || `Duplicate idempotency key (${existingExec.status})`,
        };
      }
    }

    const lockAcquired = await DbOperations.acquireJobLock(
      jobId,
      INSTANCE_ID,
      config.scheduler.lockLeaseSeconds
    );
    if (!lockAcquired) {
      return {
        success: false,
        locked: true,
        result: `Job ${jobId} is currently locked by another active worker instance.`,
      };
    }

    const execId = `jexec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const startTime = Date.now();
    await DbOperations.recordJobExecutionStart({
      id: execId,
      jobId,
      triggerSource,
      idempotencyKey: options.idempotencyKey,
      status: 'running',
      startedAt: new Date(startTime).toISOString(),
    });

    try {
      const result = await job.handler();
      const finishedAt = new Date().toISOString();
      const durationMs = Date.now() - startTime;

      await DbOperations.recordJobExecutionFinish({
        id: execId,
        status: 'completed',
        resultSummary: result,
        finishedAt,
        durationMs,
      });

      logger.info(`Background job executed: ${jobId}`, {
        context: 'BackgroundJobService',
        durationMs,
        metadata: { triggerSource, result },
      });

      return { success: true, result };
    } catch (err: any) {
      const finishedAt = new Date().toISOString();
      const durationMs = Date.now() - startTime;
      const errMsg = err?.message || 'Error executing job';

      await DbOperations.recordJobExecutionFinish({
        id: execId,
        status: 'failed',
        errorMessage: errMsg,
        finishedAt,
        durationMs,
      });

      logger.error(`Background job failed: ${jobId}`, err, {
        context: 'BackgroundJobService',
        metadata: { triggerSource },
      });

      return { success: false, result: errMsg };
    } finally {
      await DbOperations.releaseJobLock(jobId, INSTANCE_ID).catch(() => {});
    }
  }

  public static async executeAllJobs(
    triggerSource: JobTriggerSource = 'external_cron',
    idempotencyPrefix?: string
  ): Promise<Record<string, { success: boolean; deduplicated?: boolean; locked?: boolean; result: string }>> {
    this.ensureRegistry();
    const results: Record<string, { success: boolean; deduplicated?: boolean; locked?: boolean; result: string }> = {};
    for (const jobId of this.jobs.keys()) {
      const key = idempotencyPrefix ? `${idempotencyPrefix}:${jobId}` : undefined;
      results[jobId] = await this.executeJob(jobId, { triggerSource, idempotencyKey: key });
    }
    return results;
  }

  private static async runJobMatchEvaluator(): Promise<string> {
    const [{ jobs: openJobs }, users, workerProfiles, allPrefs, existingNotifs] = await Promise.all([
      DbOperations.listJobs({ actorRole: 'admin', limit: 200 }),
      DbOperations.listUsers(),
      DbOperations.listWorkerProfiles(),
      DbOperations.listWorkerAlertPreferences(),
      DbOperations.listNotifications(),
    ]);

    const activeOpenJobs = openJobs.filter((j) => j.status === 'open');
    const existingSet = new Set(existingNotifs.map((n) => `${n.workerId}:${n.jobId}`));
    const newNotifications: JobNotification[] = [];

    for (const job of activeOpenJobs) {
      for (const user of users) {
        if (user.role !== 'worker') continue;
        const profile = workerProfiles.find((w) => w.userId === user.id);
        if (!profile) continue;

        const prefs = allPrefs.find((p) => p.userId === user.id);
        if (!prefs || !prefs.enabled) continue;

        const match = evaluateJobWorkerMatch(job, profile, prefs);
        if (match.isMatch) {
          const dedupKey = `${user.id}:${job.id}`;
          if (!existingSet.has(dedupKey)) {
            existingSet.add(dedupKey);
            newNotifications.push({
              id: `notif_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
              workerId: user.id,
              jobId: job.id,
              jobTitle: job.title,
              occupation: job.occupation,
              employerName: job.employerName,
              wageAmount: job.wageAmount,
              locationArea: `${job.location.area}, ${job.location.city}`,
              distanceKm: match.distanceKm,
              matchReasons: match.reasons,
              matchScorePercent: match.scorePercent,
              read: false,
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
    }

    if (newNotifications.length > 0) {
      await DbOperations.saveNotifications(newNotifications);
    }

    return `Evaluated ${activeOpenJobs.length} open jobs. Dispatched ${newNotifications.length} matching worker alerts.`;
  }

  private static async runNewsSync(): Promise<string> {
    const feedRes = await GovernmentContentEngine.syncOfficialNewsFeeds();
    const centreRes = await GovernmentContentEngine.runScheduledSync('system_cron_worker');
    return `${feedRes.message} | ${centreRes.syncSummary}`;
  }

  public static async getJobStatuses(): Promise<BackgroundJobStatus[]> {
    this.ensureRegistry();
    const executions = await DbOperations.listJobExecutions(undefined, 100);
    const statuses: BackgroundJobStatus[] = [];

    for (const job of this.jobs.values()) {
      const jobExecs = executions.filter((e) => e.jobId === job.id);
      const latest = jobExecs[0];
      statuses.push({
        id: job.id,
        name: job.name,
        intervalMinutes: job.intervalMinutes,
        lastRunAt: latest ? latest.startedAt : null,
        lastTriggerSource: latest ? latest.triggerSource : null,
        status: latest ? latest.status : 'idle',
        totalRuns: jobExecs.filter((e) => e.status === 'completed').length,
        lastResult: latest ? latest.resultSummary || latest.errorMessage : 'Awaiting trigger',
      });
    }

    return statuses;
  }

  public static shutdown() {
    for (const [id, timer] of this.timers.entries()) {
      clearInterval(timer);
      logger.info(`Stopped background job timer: ${id}`, { context: 'BackgroundJobService' });
    }
    this.timers.clear();
    this.isInitialized = false;
  }
}
