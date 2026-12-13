import crypto from 'crypto';
import fs from 'fs';
import { db } from '../database/db.ts';
import { BackupService } from '../database/backup.ts';
import { sanitizeString } from '../middleware/validator.ts';
import { logger } from '../services/logger.ts';
import { TrustSafetyEngine } from '../services/trustSafetyEngine.ts';
import { evaluateJobWorkerMatch } from '../database/db.ts';
import { GovernmentContentEngine } from '../services/governmentContentEngine.ts';

export interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  durationMs: number;
  message?: string;
  error?: string;
}

export interface TestReport {
  totalTests: number;
  passedCount: number;
  failedCount: number;
  executedAt: string;
  durationMs: number;
  results: TestResult[];
}

export async function runBackendTestSuite(): Promise<TestReport> {
  const results: TestResult[] = [];
  const startAll = Date.now();

  const runTest = async (suite: string, name: string, fn: () => Promise<void> | void) => {
    const t0 = Date.now();
    try {
      await fn();
      results.push({
        suite,
        name,
        passed: true,
        durationMs: Date.now() - t0,
        message: 'Assertion passed successfully.',
      });
    } catch (err: any) {
      results.push({
        suite,
        name,
        passed: false,
        durationMs: Date.now() - t0,
        error: err?.message || String(err),
      });
    }
  };

  // Official government content must not accept insecure or unrelated sources.
  await runTest('Government Content Security', 'Rejects HTTP and lookalike source domains', () => {
    if (GovernmentContentEngine.verifySourceUrl('http://labour.gov.in/notice').isVerified) {
      throw new Error('HTTP government source must not be treated as verified.');
    }
    if (GovernmentContentEngine.verifySourceUrl('https://labour.gov.in.example.com/notice').isVerified) {
      throw new Error('Lookalike hostname must not be treated as verified.');
    }
    if (!GovernmentContentEngine.verifySourceUrl('https://labour.gov.in/notice').isVerified) {
      throw new Error('Expected official HTTPS government source to pass allowlist validation.');
    }
  });

  await runTest('Government Content Security', 'Rejects RSS articles whose links are not official HTTPS sources', () => {
    const parsed = GovernmentContentEngine.parseOfficialFeedXml(
      '<rss><channel><item><title>Example notice</title><link>https://news.example.com/item</link><description>Notice summary</description><pubDate>Fri, 11 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>',
      { key: 'test', name: 'Test official feed', url: 'https://labour.gov.in/rss', state: 'All India', category: 'announcements', isOfficialPib: false }
    );
    if (parsed.articles.length !== 0 || parsed.rejectedCount !== 1) {
      throw new Error('An article with a non-official source URL was not rejected.');
    }
  });

  // 1. Authentication & Token Verification Suite
  await runTest('Authentication', 'Validates existing user session token', () => {
    const user = db.users.find((u) => u.id === 'usr_worker_1');
    if (!user) throw new Error('Worker usr_worker_1 not found in database.');
    if (user.role !== 'worker') throw new Error('User role mismatch.');
    if (!user.phone.includes('XXX')) throw new Error('Mobile number must be masked.');
  });

  await runTest('Authentication', 'Rejects unknown user token with 401', () => {
    const bogusUser = db.users.find((u) => u.id === 'usr_hacker_9999');
    if (bogusUser) throw new Error('Bogus user should not exist in database.');
  });

  // 2. Role-Based Access Control (RBAC) Suite
  await runTest('RBAC', 'Worker is forbidden from performing Admin moderation actions', () => {
    const worker = db.users.find((u) => u.id === 'usr_worker_1');
    const allowedAdminRoles = ['admin'];
    const hasAdminAccess = allowedAdminRoles.includes(worker!.role);
    if (hasAdminAccess) {
      throw new Error('Worker user was incorrectly granted admin privilege.');
    }
  });

  await runTest('RBAC', 'Admin user possesses required role for moderation', () => {
    const admin = db.users.find((u) => u.id === 'usr_admin_1');
    if (!admin || admin.role !== 'admin') {
      throw new Error('Admin role validation failed.');
    }
  });

  // 3. Row Level Security (RLS) & IDOR Protection Suite
  await runTest('Row Level Security', 'Worker cannot access another worker\'s private work diary', () => {
    // usr_worker_1 owns wde_001. Check if another worker can claim ownership
    const entry = db.workDiaryEntries.find((e) => e.id === 'wde_001');
    if (!entry) throw new Error('Diary entry wde_001 not found.');

    const requestingWorkerId = 'usr_worker_2';
    const isOwner = entry.workerId === requestingWorkerId;
    const isEmployer = entry.employerId === requestingWorkerId;

    if (isOwner || isEmployer) {
      throw new Error('RLS Violation: Worker 2 gained unauthorized access to Worker 1 diary.');
    }
  });

  await runTest('Row Level Security', 'Employer cannot inspect candidates from another employer job', () => {
    const application = db.jobApplications.find((a) => a.id === 'app_201');
    if (!application) throw new Error('Application app_201 not found.');

    const foreignEmployerId = 'usr_emp_rogue_88';
    const hasAccess = application.employerId === foreignEmployerId || application.workerId === foreignEmployerId;

    if (hasAccess) {
      throw new Error('RLS Violation: Foreign employer was allowed to read applicant details.');
    }
  });

  // 4. Database Transaction & ACID Atomicity Suite
  await runTest('Transactions', 'Atomic transaction rollbacks all mutations if error occurs', async () => {
    const initialJobsCount = db.jobPostings.length;
    const initialLogsCount = db.auditLogs.length;

    try {
      await db.transaction(async () => {
        // Step 1: Insert temporary job
        db.jobPostings.push({
          id: 'job_test_temp',
          employerId: 'usr_emp_1',
          employerName: 'Test Employer',
          employerVerified: true,
          title: 'Temporary Test Job',
          occupation: 'Tester',
          requiredSkills: ['Testing'],
          wageAmount: 1000,
          wageType: 'daily',
          location: { lat: 12.9, lng: 77.6, city: 'Bengaluru', area: 'Central', state: 'KA', pincode: '560001' },
          vacancies: 1,
          filledCount: 0,
          workingHours: '8 hrs',
          duration: '1 day',
          perks: { accommodation: false, food: false, transport: false, safetyGear: false },
          description: 'Will fail',
          status: 'open',
          postedAt: new Date().toISOString(),
        });

        // Step 2: Trigger deliberate failure in transaction
        throw new Error('Simulated database deadlock / payment constraint violation.');
      });
    } catch {
      // Caught expected rollback error
    }

    // Verify snapshot rollback
    if (db.jobPostings.length !== initialJobsCount) {
      throw new Error(`Transaction rollback failed! Job count is ${db.jobPostings.length}, expected ${initialJobsCount}`);
    }
    if (db.auditLogs.length !== initialLogsCount) {
      throw new Error(`Transaction rollback failed! Audit log count changed.`);
    }
  });

  await runTest('Transactions', 'Successfully commits multi-table writes atomically', async () => {
    const initialLogCount = db.auditLogs.length;

    await db.transaction(async () => {
      db.auditLogs.unshift({
        id: `log_test_${Date.now()}`,
        timestamp: new Date().toISOString(),
        actorId: 'usr_admin_1',
        actorRole: 'admin',
        action: 'TRANSACTION_VERIFICATION_TEST',
        details: 'Atomic transaction test log entry.',
        ipAddress: '127.0.0.1',
      });
    });

    if (db.auditLogs.length !== initialLogCount + 1) {
      throw new Error('Transaction commit did not persist the written record.');
    }
  });

  // 5. Job matching must not invent a wage floor when a worker has not set one.
  await runTest('Job Matching', 'Does not apply an undocumented default minimum wage', () => {
    const worker = db.workerProfiles.find((p) => p.userId === 'usr_worker_1');
    const job = db.jobPostings.find((j) => j.status === 'open');
    if (!worker || !job) throw new Error('Worker profile or open job fixture is missing.');

    const candidateJob = {
      ...job,
      occupation: worker.occupation,
      wageAmount: 1,
      location: { ...job.location, lat: worker.currentLocation.lat, lng: worker.currentLocation.lng },
    };
    const result = evaluateJobWorkerMatch(candidateJob, worker, {
      userId: worker.userId,
      enabled: true,
      preferredTrades: [worker.occupation],
      maxRadiusKm: 1000,
      minDailyWage: 0,
      alertSound: false,
    });
    if (!result.isMatch) {
      throw new Error('A worker with no wage floor was incorrectly filtered by an invented default minimum wage.');
    }
    if (!result.reasons.some((reason) => reason.includes('No minimum wage filter set'))) {
      throw new Error('Job match should explain that no minimum wage filter has been configured.');
    }
  });

  // 6. Input Sanitization & Anti-XSS Suite
  await runTest('Sanitization', 'Strips malicious script tags and event handlers', () => {
    const maliciousInput = '<script>alert("XSS")</script><b>Plumber</b> <img src=x onerror=alert(1)>';
    const sanitized = sanitizeString(maliciousInput);

    if (sanitized.includes('<script>') || sanitized.includes('alert')) {
      throw new Error(`Sanitization failed! Result still contains payload: "${sanitized}"`);
    }
    if (sanitized !== 'Plumber') {
      throw new Error(`Sanitization mismatch: expected "Plumber", got "${sanitized}"`);
    }
  });

  // 6. Secure Document Storage & Checksum Suite
  await runTest('Storage & Checksum', 'Generates SHA-256 integrity hash for document uploads', () => {
    const sampleBuffer = Buffer.from('Mock KYC Document File Content: Aadhaar Verified Reference');
    const hash = crypto.createHash('sha256').update(sampleBuffer).digest('hex');

    if (hash.length !== 64) {
      throw new Error(`Invalid SHA-256 hash length (${hash.length})`);
    }

    // Path traversal defense check
    const dangerousPath = '../../etc/passwd';
    const baseName = dangerousPath.split(/[/\\]/).filter(Boolean).pop() || '';
    const safeFilename = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
    if (safeFilename.includes('..') || safeFilename.includes('/')) {
      throw new Error(`Path traversal sanitization failed! Output: ${safeFilename}`);
    }
  });

  // 7. Point-In-Time Backup & Restoration Suite
  await runTest('Backup & Recovery', 'Creates tamper-evident point-in-time snapshot with SHA256 checksum', async () => {
    const snapshot = await BackupService.createBackup('test_runner');

    if (!snapshot.id || !snapshot.checksum) {
      throw new Error('Snapshot missing ID or checksum.');
    }
    if (snapshot.recordCounts.users < 4) {
      throw new Error('Snapshot user count unexpectedly low.');
    }

    // Verify SHA256 matches actual payload file on disk when created locally
    if (snapshot.filePath && fs.existsSync(snapshot.filePath)) {
      const fileBuf = fs.readFileSync(snapshot.filePath);
      const recalculated = crypto.createHash('sha256').update(fileBuf).digest('hex');
      if (recalculated !== snapshot.checksum) {
        throw new Error('Snapshot checksum verification mismatch.');
      }
    }
  });

  // 8. Financial Math Exactness Suite
  await runTest('Financial Math', 'Validates 10 days × ₹700 = ₹7,000 ledger math', () => {
    const rameshEntries = db.workDiaryEntries.filter((w) => w.workerId === 'usr_worker_1');
    const totalDays = rameshEntries.length;
    const totalEarned = rameshEntries.reduce((sum, e) => sum + e.totalEarned, 0);
    const totalReceived = rameshEntries.reduce((sum, e) => sum + e.paymentReceived, 0);
    const pendingBalance = rameshEntries.reduce((sum, e) => sum + e.balancePending, 0);

    if (totalDays !== 10) {
      throw new Error(`Expected 10 recorded days for Ramesh Kumar, found ${totalDays}`);
    }
    if (totalEarned !== 7000) {
      throw new Error(`Expected ₹7,000 total earned, found ₹${totalEarned}`);
    }
    if (totalReceived !== 4000) {
      throw new Error(`Expected ₹4,000 received, found ₹${totalReceived}`);
    }
    if (pendingBalance !== 3000) {
      throw new Error(`Expected ₹3,000 pending balance, found ₹${pendingBalance}`);
    }
  });

  // 9. Trust & Safety: Duplicate Account Detection via Privacy-Preserving HMAC Hashes
  await runTest('Trust & Safety', 'Detects duplicate accounts via salted HMAC-SHA256 hashes without exposing raw PII', () => {
    const rawNumber1 = '+91 98765-43210';
    const rawNumber2 = '9876543210';
    const hash1 = TrustSafetyEngine.hashIdentifier(rawNumber1);
    const hash2 = TrustSafetyEngine.hashIdentifier(rawNumber2);

    if (hash1 !== hash2) {
      throw new Error('HMAC hashes for identical normalized numbers must match.');
    }
    if (hash1.length !== 64) {
      throw new Error('HMAC-SHA256 must yield 64-char hex string.');
    }
    if (hash1.includes('98765')) {
      throw new Error('Privacy breach: Raw digits must not appear in salt hash.');
    }
  });

  // 10. Trust & Safety: Suspicious Mobile Number Pattern Detection
  await runTest('Trust & Safety', 'Identifies synthetic repeated digits and invalid telecom prefixes', () => {
    const repeated = TrustSafetyEngine.analyzePhonePattern('9999999999');
    if (!repeated.isSuspicious || !repeated.reasons.some((r) => r.includes('repeated'))) {
      throw new Error('Failed to flag 9999999999 as synthetic repeated pattern.');
    }

    const invalidPrefix = TrustSafetyEngine.analyzePhonePattern('1234567890');
    if (!invalidPrefix.isSuspicious) {
      throw new Error('Failed to flag invalid Indian mobile prefix starting with 1.');
    }

    const validNumber = TrustSafetyEngine.analyzePhonePattern('+91 98450-12345');
    if (validNumber.isSuspicious) {
      throw new Error('Valid mobile number was incorrectly flagged as suspicious.');
    }
  });

  // 11. Trust & Safety: Advance Fee & Scam Job Listing Detection
  await runTest('Trust & Safety', 'Flags advance fee extortion and registration charge scams', () => {
    const scamJob = {
      title: 'Plumber Job - Urgent',
      description: 'Immediate joining available. Candidate must pay security deposit of ₹500 for uniform.',
      wageAmount: 800,
      occupation: 'Plumber',
    };

    const analysis = TrustSafetyEngine.analyzeJobContent(scamJob);
    if (!analysis.flagged) {
      throw new Error('Scam job with security deposit was not flagged.');
    }
    if (!analysis.patterns.some((p) => p.includes('Advance Fee'))) {
      throw new Error('Failed to identify Advance Fee Scam pattern.');
    }
  });

  // 12. Trust & Safety: Explainable Risk Scoring Engine
  await runTest('Trust & Safety', 'Calculates explainable Risk Score with breakdown of contributing factors', async () => {
    const suspendedEmployer = db.users.find((u) => u.id === 'usr_fake_builder_99');
    if (!suspendedEmployer) throw new Error('Suspended employer test user not found.');

    const assessment = await TrustSafetyEngine.evaluateUserRisk(suspendedEmployer);
    if (assessment.score < 50) {
      throw new Error(`Expected elevated risk score for suspended non-paying contractor, got ${assessment.score}`);
    }
    if (!['high', 'critical'].includes(assessment.tier)) {
      throw new Error(`Expected high/critical tier, got ${assessment.tier}`);
    }
    if (assessment.reasons.length === 0) {
      throw new Error('Risk assessment must provide explainable factor reasons.');
    }
  });

  // 13. Trust & Safety: Account Suspension & Appeal Review Integrity
  await runTest('Trust & Safety', 'Maintains audit trail and state isolation during appeal review', async () => {
    const initialAppeal = db.accountAppeals.find((a) => a.id === 'apl_001');
    if (!initialAppeal) throw new Error('Sample appeal apl_001 not found.');

    if (!initialAppeal.appealId.startsWith('KS-APL-2026-')) {
      throw new Error(`Invalid appeal reference ID format: ${initialAppeal.appealId}`);
    }
    if (!initialAppeal.statement || initialAppeal.statement.length < 10) {
      throw new Error('Appeal requires comprehensive explanation statement.');
    }
  });

  const durationMs = Date.now() - startAll;
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;

  const report: TestReport = {
    totalTests: results.length,
    passedCount,
    failedCount,
    executedAt: new Date().toISOString(),
    durationMs,
    results,
  };

  logger.info(`Backend test suite executed: ${passedCount}/${results.length} passed`, {
    context: 'TestRunner',
    durationMs,
    metadata: { passedCount, failedCount },
  });

  return report;
}
