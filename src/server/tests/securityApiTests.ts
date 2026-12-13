import crypto from 'crypto';
import WebSocket from 'ws';
import { createKaamSaathiServer } from '../app.ts';
import { db } from '../database/db.ts';
import { DbOperations } from '../database/operations.ts';
import { GovernmentContentEngine } from '../services/governmentContentEngine.ts';
import { signServerSessionToken } from '../middleware/auth.ts';
import { config } from '../config/env.ts';

function assert(condition: unknown, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

function createForgedJwt(userId: string, role: string): string {
  const b64url = (input: Buffer | string) =>
    Buffer.from(input).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      sub: userId,
      role,
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  );
  const sig = b64url(
    crypto.createHmac('sha256', 'wrong_forged_attacker_secret_key').update(`${header}.${payload}`).digest()
  );
  return `${header}.${payload}.${sig}`;
}

async function main() {
  await db.initializeFromRemote();
  const users = await DbOperations.listUsers();

  const worker1 = users.find((u) => u.id === 'usr_worker_1')!;
  const worker2 = users.find((u) => u.id === 'usr_worker_2')!;
  const employer1 = users.find((u) => u.id === 'usr_emp_1')!;
  const employer2 = users.find((u) => u.id === 'usr_emp_2')!;
  const admin1 = users.find((u) => u.id === 'usr_admin_1')!;

  assert(worker1 && worker2 && employer1 && employer2 && admin1, 'Required test personas missing.');

  const worker1Token = signServerSessionToken(worker1);
  const worker2Token = signServerSessionToken(worker2);
  const employer1Token = signServerSessionToken(employer1);
  const employer2Token = signServerSessionToken(employer2);
  const admin1Token = signServerSessionToken(admin1);

  const instance = createKaamSaathiServer({
    rateLimitOverrides: {
      globalMaxRequests: 1000,
      authMaxRequests: 4,
      authWindowMs: 60_000,
    },
  });

  await new Promise<void>((resolve) => {
    instance.server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = instance.server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const wsBaseUrl = `ws://127.0.0.1:${address.port}/ws`;

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => Promise<void>) {
    const start = Date.now();
    try {
      await fn();
      passed++;
      console.log(`PASS [${Date.now() - start}ms]: ${name}`);
    } catch (err: any) {
      failed++;
      console.error(`FAIL [${Date.now() - start}ms]: ${name} -> ${err?.message || err}`);
    }
  }

  try {
    await test('0. Government source verification rejects YouTube and non-HTTPS URLs', async () => {
      assert(!GovernmentContentEngine.verifySourceUrl('https://www.youtube.com/watch?v=example').isVerified, 'YouTube must not qualify as a government source');
      assert(!GovernmentContentEngine.verifySourceUrl('http://eshram.gov.in/').isVerified, 'HTTP must not qualify as a verified publication source');
      assert(GovernmentContentEngine.verifySourceUrl('https://eshram.gov.in/').isVerified, 'HTTPS e-Shram domain should remain allowlisted');
      assert(!GovernmentContentEngine.verifySourceUrl('https://fakegov.in.example.com/').isVerified, 'Lookalike domains must be rejected');
    });

    // 1. Unauthenticated users denied access
    await test('1. Unauthenticated requests to private routes return 401', async () => {
      const protectedRoutes = [
        '/api/auth/me',
        '/api/diary',
        '/api/applications',
        '/api/notifications',
        '/api/documents',
        '/api/complaints',
        '/api/admin/stats',
      ];
      for (const route of protectedRoutes) {
        const res = await fetch(`${baseUrl}${route}`);
        assert(res.status === 401, `Expected 401 for unauthenticated ${route}, got ${res.status}`);
      }
    });

    // 2. Invalid, malformed, and forged tokens rejected
    await test('2. Raw userId bearer tokens & forged JWT signatures are rejected with 401', async () => {
      const forged = createForgedJwt('usr_admin_1', 'admin');
      for (const badToken of ['usr_worker_1', 'usr_admin_1', 'not.a.jwt', forged]) {
        const res = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${badToken}` },
        });
        assert(res.status === 401, `Expected 401 for invalid/forged token "${badToken.slice(0, 16)}", got ${res.status}`);
      }
    });

    // 3. Workers cannot read or mutate another worker's private diary (IDOR/RLS)
    await test('3. Worker 2 cannot read or pay against Worker 1 private work diary', async () => {
      const singleRes = await fetch(`${baseUrl}/api/diary/wde_001`, {
        headers: { Authorization: `Bearer ${worker2Token}` },
      });
      assert(singleRes.status === 403, `Expected 403 reading Worker 1 diary entry, got ${singleRes.status}`);

      const payRes = await fetch(`${baseUrl}/api/diary/wde_001/payment`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${worker2Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ paymentAmount: 100 }),
      });
      assert(payRes.status === 403, `Expected 403 mutating Worker 1 diary entry, got ${payRes.status}`);

      const listRes = await fetch(`${baseUrl}/api/diary`, {
        headers: { Authorization: `Bearer ${worker2Token}` },
      });
      assert(listRes.status === 200, `Expected 200 for Worker 2 own diary list, got ${listRes.status}`);
      const listJson = (await listRes.json()) as any;
      assert(
        !listJson.entries.some((e: any) => e.workerId === 'usr_worker_1'),
        'Worker 2 diary listing leaked Worker 1 entries!'
      );
    });

    // 4. Employers cannot access another employer's applicants (IDOR/RLS)
    await test('4. Employer 2 cannot inspect or update Employer 1 job applicants', async () => {
      const readRes = await fetch(`${baseUrl}/api/applications/app_201`, {
        headers: { Authorization: `Bearer ${employer2Token}` },
      });
      assert(readRes.status === 403, `Expected 403 reading Employer 1 applicant app_201, got ${readRes.status}`);

      const patchRes = await fetch(`${baseUrl}/api/applications/app_201/status`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${employer2Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'hired' }),
      });
      assert(patchRes.status === 403, `Expected 403 updating Employer 1 applicant app_201, got ${patchRes.status}`);

      const listRes = await fetch(`${baseUrl}/api/applications`, {
        headers: { Authorization: `Bearer ${employer2Token}` },
      });
      const listJson = (await listRes.json()) as any;
      assert(
        !listJson.applications.some((a: any) => a.employerId === 'usr_emp_1'),
        'Employer 2 applications listing leaked Employer 1 applicants!'
      );
    });

    // 5. Workers cannot perform admin or employer actions
    await test('5. Workers are blocked from admin and employer-only operations (403)', async () => {
      const adminStats = await fetch(`${baseUrl}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${worker1Token}` },
      });
      assert(adminStats.status === 403, `Expected 403 on /api/admin/stats for worker, got ${adminStats.status}`);

      const auditLogs = await fetch(`${baseUrl}/api/admin/audit-logs`, {
        headers: { Authorization: `Bearer ${worker1Token}` },
      });
      assert(auditLogs.status === 403, `Expected 403 on /api/admin/audit-logs for worker, got ${auditLogs.status}`);

      const suspendAttempt = await fetch(`${baseUrl}/api/admin/users/usr_emp_1/suspend`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${worker1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Privilege escalation test' }),
      });
      assert(suspendAttempt.status === 403, `Expected 403 on user suspend for worker, got ${suspendAttempt.status}`);

      const postJobAttempt = await fetch(`${baseUrl}/api/jobs`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${worker1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'Unauthorized Job', occupation: 'Plumber', wageAmount: 700 }),
      });
      assert(postJobAttempt.status === 403, `Expected 403 posting job as worker, got ${postJobAttempt.status}`);

      // Confirm admin DOES have access
      const adminOk = await fetch(`${baseUrl}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${admin1Token}` },
      });
      assert(adminOk.status === 200, `Expected 200 on /api/admin/stats for admin, got ${adminOk.status}`);
    });

    // 6. Unauthorized document access & complaint evidence access blocked
    await test('6. Unauthorized document download & foreign complaint evidence access are blocked (403)', async () => {
      const dlRes = await fetch(`${baseUrl}/api/documents/doc_101/download`, {
        headers: { Authorization: `Bearer ${worker2Token}` },
      });
      assert(dlRes.status === 403, `Expected 403 downloading Worker 1 document doc_101 as Worker 2, got ${dlRes.status}`);

      const evRes = await fetch(`${baseUrl}/api/complaints/cmp_501/evidence`, {
        headers: { Authorization: `Bearer ${worker2Token}` },
      });
      assert(evRes.status === 403, `Expected 403 reading cmp_501 evidence as Worker 2, got ${evRes.status}`);

      const docsListRes = await fetch(`${baseUrl}/api/documents`, {
        headers: { Authorization: `Bearer ${worker2Token}` },
      });
      const docsJson = (await docsListRes.json()) as any;
      assert(
        !docsJson.documents.some((d: any) => d.id === 'doc_101'),
        'Worker 2 document list leaked Worker 1 doc_101!'
      );
    });

    // 7. WebSocket user impersonation blocked
    await test('7. WebSocket rejects raw userId claims & blocks token-vs-userId impersonation', async () => {
      // Case A: Raw userId without JWT
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsBaseUrl);
        let sawError = false;
        ws.on('open', () => {
          ws.send(JSON.stringify({ type: 'IDENTIFY', userId: 'usr_worker_1' }));
        });
        ws.on('message', (buf) => {
          const msg = JSON.parse(buf.toString());
          if (msg.type === 'AUTH_ERROR') sawError = true;
        });
        ws.on('close', (code) => {
          if (code === 4401 && sawError) resolve();
          else reject(new Error(`Expected WS close 4401 + AUTH_ERROR for unauthenticated IDENTIFY, got ${code}`));
        });
        ws.on('error', reject);
      });

      // Case B: Worker 2 token attempting to impersonate Worker 1
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsBaseUrl);
        let sawImpersonationError = false;
        ws.on('open', () => {
          ws.send(JSON.stringify({ type: 'IDENTIFY', token: worker2Token, userId: 'usr_worker_1' }));
        });
        ws.on('message', (buf) => {
          const msg = JSON.parse(buf.toString());
          if (msg.type === 'AUTH_ERROR' && msg.code === 'IMPERSONATION_BLOCKED') {
            sawImpersonationError = true;
          }
        });
        ws.on('close', (code) => {
          if (code === 4403 && sawImpersonationError) resolve();
          else reject(new Error(`Expected WS close 4403 + IMPERSONATION_BLOCKED, got ${code}`));
        });
        ws.on('error', reject);
      });

      // Case C: Legitimate authenticated WebSocket connection receives INIT_STATE for Worker 1
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsBaseUrl);
        ws.on('open', () => {
          ws.send(JSON.stringify({ type: 'IDENTIFY', token: worker1Token }));
        });
        ws.on('message', (buf) => {
          const msg = JSON.parse(buf.toString());
          if (msg.type === 'INIT_STATE' && msg.userId === 'usr_worker_1') {
            ws.close();
            resolve();
          } else {
            reject(new Error(`Unexpected WS message: ${buf.toString()}`));
          }
        });
        ws.on('error', reject);
      });
    });

    await test('7.1 WebSocket rejects untrusted browser origins and oversized messages', async () => {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsBaseUrl, { headers: { Origin: 'https://attacker.example' } });
        ws.on('open', () => reject(new Error('Untrusted Origin unexpectedly opened a WebSocket connection.')));
        ws.on('close', (code) => code === 4403 ? resolve() : reject(new Error(`Expected origin rejection 4403, got ${code}`)));
        ws.on('error', (error) => {
          // A handshake-level rejection is also a valid fail-closed outcome.
          if (String(error).includes('Unexpected server response') || String(error).includes('socket hang up') || String(error).includes('ECONNRESET')) resolve();
          else reject(error);
        });
      });

      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(wsBaseUrl);
        ws.on('open', () => ws.send('x'.repeat(20 * 1024)));
        ws.on('close', (code) => code === 1009 ? resolve() : reject(new Error(`Expected oversized payload close 1009, got ${code}`)));
        ws.on('error', (error) => {
          if (String(error).includes('Max payload size')) resolve();
          else reject(error);
        });
      });
    });

    // 8. Honest OTP behavior & Demo switch-user disabled by default
    await test('8. OTP endpoint never returns fake 123456 & switch-user is disabled when demoMode is false', async () => {
      const otpRes = await fetch(`${baseUrl}/api/auth/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '9876543210' }),
      });
      const otpBody = await otpRes.text();
      assert(!otpBody.includes('123456'), 'Security defect: OTP response contained hardcoded demo OTP 123456!');
      if (!config.otp.isConfigured) {
        assert(otpRes.status === 503, `Expected honest 503 setup-pending when OTP unconfigured, got ${otpRes.status}`);
      }

      if (!config.enableDemoMode) {
        const switchRes = await fetch(`${baseUrl}/api/auth/switch-user`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: 'usr_admin_1' }),
        });
        assert(switchRes.status === 403, `Expected 403 on /api/auth/switch-user when ENABLE_DEMO_MODE=false, got ${switchRes.status}`);
      }
    });

    // 9. Sensitive endpoints enforce rate limits (429)
    await test('9. Sensitive authentication endpoints enforce HTTP 429 rate limits', async () => {
      // authMaxRequests is configured to 4 for this test server, and test #8 used 1-2 requests already.
      // Send enough requests to definitely exceed limit of 4 within 60s.
      let hit429 = false;
      for (let i = 0; i < 6; i++) {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'test@example.com', password: 'wrongpassword123' }),
        });
        if (res.status === 429) {
          hit429 = true;
          break;
        }
      }
      assert(hit429, 'Expected sensitive auth endpoint to return HTTP 429 Too Many Requests.');
    });

    // 10. Data survives server restarts (without relying on shared in-memory array)
    await test('10. Written records persist across fresh server instance startup', async () => {
      const uniqueNote = `Restart persistence verification ${Date.now()}`;
      const logRes = await fetch(`${baseUrl}/api/diary/log`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${worker1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          workDate: '2026-11-12',
          employerName: 'Persistence Check Infra Ltd',
          agreedDailyWage: 800,
          hoursWorked: 8,
          overtimeHours: 0,
          paymentReceived: 300,
          notes: uniqueNote,
        }),
      });
      assert(logRes.status === 200, `Expected 200 logging work diary entry, got ${logRes.status}`);
      const created = (await logRes.json()) as any;
      const createdId = created.entry.id;

      // Spin up a separate fresh server instance to simulate process restart reading persistent storage
      const freshInstance = createKaamSaathiServer();
      await new Promise<void>((resolve) => {
        freshInstance.server.listen(0, '127.0.0.1', () => resolve());
      });
      const freshPort = (freshInstance.server.address() as { port: number }).port;
      try {
        const verifyRes = await fetch(`http://127.0.0.1:${freshPort}/api/diary/${createdId}`, {
          headers: { Authorization: `Bearer ${worker1Token}` },
        });
        assert(verifyRes.status === 200, `Expected persisted diary entry ${createdId} on fresh instance, got ${verifyRes.status}`);
        const verifyJson = (await verifyRes.json()) as any;
        assert(verifyJson.entry?.notes === uniqueNote, 'Persisted entry payload mismatch after fresh instance!');
      } finally {
        await freshInstance.close();
        if (db.isUsingDevDiskStore()) {
          db.mutateDevStoreSync((ds) => {
            ds.workDiaryEntries = ds.workDiaryEntries.filter((e) => e.id !== createdId);
          });
        }
      }
    });

    // 11. Multi-instance consistency across two concurrent server instances
    await test('11. Multi-instance writes (job post, application, hire) are immediately visible on sibling instance', async () => {
      const serverB = createKaamSaathiServer({ rateLimitOverrides: { globalMaxRequests: 1000, authMaxRequests: 100, authWindowMs: 60_000 } });
      await new Promise<void>((resolve) => {
        serverB.server.listen(0, '127.0.0.1', () => resolve());
      });
      const portB = (serverB.server.address() as { port: number }).port;
      const baseUrlB = `http://127.0.0.1:${portB}`;

      let createdJobId = '';
      let createdAppId = '';
      const uniqueJobTitle = `MultiInstance Plumbing Job ${Date.now()}`;

      try {
        const postRes = await fetch(`${baseUrl}/api/jobs`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${employer1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: uniqueJobTitle,
            occupation: 'Plumber',
            wageAmount: 850,
            wageType: 'daily',
            vacancies: 2,
            location: { area: 'Whitefield', city: 'Bengaluru', state: 'Karnataka', pincode: '560066', lat: 12.9716, lng: 77.7505 },
            description: 'Multi-instance consistency smoke job posting.',
          }),
        });
        assert(postRes.status === 200, `Expected 200 creating job on serverA, got ${postRes.status}`);
        createdJobId = ((await postRes.json()) as any).job.id;

        // Read on serverB immediately
        const listResB = await fetch(`${baseUrlB}/api/jobs?search=${encodeURIComponent(uniqueJobTitle)}`);
        assert(listResB.status === 200, `Expected 200 fetching jobs on serverB, got ${listResB.status}`);
        const jobsB = (await listResB.json()) as any;
        assert(
          jobsB.jobs.some((j: any) => j.id === createdJobId),
          'Job created on serverA was not immediately visible on serverB!'
        );

        // Apply on serverA
        const applyRes = await fetch(`${baseUrl}/api/jobs/${createdJobId}/apply`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ dailyWageBid: 850, note: 'Available immediately' }),
        });
        assert(applyRes.status === 200, `Expected 200 applying on serverA, got ${applyRes.status}`);
        createdAppId = ((await applyRes.json()) as any).application.id;

        // Employer hires on serverB
        const appsResB = await fetch(`${baseUrlB}/api/applications`, {
          headers: { Authorization: `Bearer ${employer1Token}` },
        });
        assert(appsResB.status === 200, `Expected 200 listing applications on serverB`);
        const appsJsonB = (await appsResB.json()) as any;
        assert(
          appsJsonB.applications.some((a: any) => a.id === createdAppId),
          'Application created on serverA was not immediately visible on serverB!'
        );

        const hireResB = await fetch(`${baseUrlB}/api/applications/${createdAppId}/status`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${employer1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ status: 'hired' }),
        });
        assert(hireResB.status === 200, `Expected 200 hiring applicant on serverB, got ${hireResB.status}`);

        // Worker sees hired status immediately on serverA
        const appCheckA = await fetch(`${baseUrl}/api/applications/${createdAppId}`, {
          headers: { Authorization: `Bearer ${worker1Token}` },
        });
        assert(appCheckA.status === 200, `Expected 200 reading application on serverA`);
        const appCheckJson = (await appCheckA.json()) as any;
        assert(appCheckJson.application?.status === 'hired', 'Hired status updated on serverB did not appear on serverA!');
      } finally {
        await serverB.close();
        if (db.isUsingDevDiskStore()) {
          db.mutateDevStoreSync((ds) => {
            if (createdAppId) ds.jobApplications = ds.jobApplications.filter((a) => a.id !== createdAppId);
            if (createdJobId) ds.jobPostings = ds.jobPostings.filter((j) => j.id !== createdJobId);
          });
        }
      }
    });

    // 12. Financial validation, overpayment rejection, idempotency replay & employer confirmation RBAC
    await test('12. Financial ledger validates positive wages, rejects overpayments, enforces payment idempotency (409), and scopes employer confirmation', async () => {
      const badWageRes = await fetch(`${baseUrl}/api/diary/log`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${worker1Token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workDate: '2026-11-12',
          employerName: 'Financial Guard Co',
          agreedDailyWage: 0,
          hoursWorked: 8,
        }),
      });
      assert(badWageRes.status === 400, `Expected 400 for zero agreedDailyWage, got ${badWageRes.status}`);

      const overInitRes = await fetch(`${baseUrl}/api/diary/log`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${worker1Token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workDate: '2026-11-12',
          employerName: 'Financial Guard Co',
          agreedDailyWage: 700,
          hoursWorked: 8,
          paymentReceived: 1500,
        }),
      });
      assert(overInitRes.status === 400, `Expected 400 when initial paymentReceived exceeds totalEarned, got ${overInitRes.status}`);

      // Create valid entry assigned to usr_emp_1
      const okRes = await fetch(`${baseUrl}/api/diary/log`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${worker1Token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workDate: '2026-11-12',
          employerId: 'usr_emp_1',
          employerName: 'Ramesh Site Builders',
          agreedDailyWage: 800,
          hoursWorked: 8,
          paymentReceived: 200,
        }),
      });
      assert(okRes.status === 200, `Expected 200 creating valid diary entry, got ${okRes.status}`);
      const diaryId = ((await okRes.json()) as any).entry.id;

      try {
        // Overpayment rejected
        const overPayRes = await fetch(`${baseUrl}/api/diary/${diaryId}/payment`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${worker1Token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentAmount: 700, idempotencyKey: `over_${Date.now()}` }),
        });
        assert(overPayRes.status === 400, `Expected 400 rejecting overpayment above balancePending, got ${overPayRes.status}`);

        // Valid idempotent payment
        const idemKey = `idem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const payOkRes = await fetch(`${baseUrl}/api/diary/${diaryId}/payment`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${worker1Token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentAmount: 200, note: 'UPI Tx 1', idempotencyKey: idemKey }),
        });
        assert(payOkRes.status === 200, `Expected 200 recording payment, got ${payOkRes.status}`);
        const payOkJson = (await payOkRes.json()) as any;
        assert(payOkJson.entry.balancePending === 400, `Expected balancePending 400, got ${payOkJson.entry.balancePending}`);
        assert(payOkJson.entry.status === 'recorded', 'Worker-logged diary entry must stay recorded until employer confirmation');
        if (db.isUsingDevDiskStore()) {
          const rec = (db.readDevStoreSync().paymentRecords || []).find((p) => p.idempotencyKey === idemKey);
          assert(rec?.confirmationStatus === 'worker_reported', 'Worker payment record must start as worker_reported');
        }

        // Replay rejected with 409
        const replayRes = await fetch(`${baseUrl}/api/diary/${diaryId}/payment`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${worker1Token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentAmount: 200, idempotencyKey: idemKey }),
        });
        assert(replayRes.status === 409, `Expected 409 DUPLICATE_PAYMENT on idempotency replay, got ${replayRes.status}`);

        // Worker cannot self-confirm diary entry
        const workerConfirmRes = await fetch(`${baseUrl}/api/diary/${diaryId}/confirm`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${worker1Token}` },
        });
        assert(workerConfirmRes.status === 403, `Expected 403 blocking worker self-confirmation, got ${workerConfirmRes.status}`);

        // Foreign employer cannot confirm another employer's diary entry
        const wrongEmpConfirmRes = await fetch(`${baseUrl}/api/diary/${diaryId}/confirm`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${employer2Token}` },
        });
        assert(wrongEmpConfirmRes.status === 403, `Expected 403 blocking foreign employer confirmation, got ${wrongEmpConfirmRes.status}`);

        // Assigned employer confirms diary entry
        const empConfirmRes = await fetch(`${baseUrl}/api/diary/${diaryId}/confirm`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${employer1Token}` },
        });
        assert(empConfirmRes.status === 200, `Expected 200 for assigned employer confirming diary, got ${empConfirmRes.status}`);
        const confirmJson = (await empConfirmRes.json()) as any;
        assert(confirmJson.entry.status === 'employer_confirmed', 'Confirmed entry status must become employer_confirmed');
      } finally {
        if (db.isUsingDevDiskStore()) {
          db.mutateDevStoreSync((ds) => {
            ds.paymentRecords = (ds.paymentRecords || []).filter((p) => p.diaryId !== diaryId);
            ds.workDiaryEntries = ds.workDiaryEntries.filter((e) => e.id !== diaryId);
          });
        }
      }
    });

    // 13. Government RSS feed honesty & XML parsing validation
    await test('13. Official RSS feed engine rejects disabled fabrication, validates domains, and preserves original publication dates', async () => {
      const syncResult = await GovernmentContentEngine.syncOfficialNewsFeeds();
      if (!config.feeds.enableLiveFetch) {
        assert(
          syncResult.status === 'integration_pending' && syncResult.insertedCount === 0,
          `Expected integration_pending with 0 fabricated items, got ${syncResult.status} (${syncResult.insertedCount})`
        );
      }

      const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0">
          <channel>
            <item>
              <title>EPFO &amp; ESIC Portal Unified Grievance Update</title>
              <link>https://pib.gov.in/PressReleasePage.aspx?PRID=2026001</link>
              <description>Official press note preserving historical date.</description>
              <pubDate>Mon, 12 Jan 2026 09:30:00 +0530</pubDate>
            </item>
            <item>
              <title>Fake Untrusted Domain Link</title>
              <link>https://untrusted-scam-site.example.com/fake-job</link>
              <description>Should be dropped by domain allowlist.</description>
              <pubDate>Mon, 12 Jan 2026 09:30:00 +0530</pubDate>
            </item>
          </channel>
        </rss>`;

      const parsed = GovernmentContentEngine.parseOfficialFeedXml(sampleRss, {
        key: 'pib_labour_test',
        name: 'PIB Labour Test',
        url: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1',
        state: 'All India',
        category: 'labour_laws',
        isOfficialPib: true,
      });

      assert(parsed.articles.length === 1, `Expected 1 valid .gov.in article, got ${parsed.articles.length}`);
      assert(parsed.rejectedCount === 1, `Expected 1 untrusted domain rejection, got ${parsed.rejectedCount}`);
      assert(parsed.articles[0].verificationStatus === 'pending_admin_review', 'Parsed feed item must default to pending_admin_review');
      assert(parsed.articles[0].publishedAt.startsWith('2026-01-12'), `Expected original pubDate preserved, got ${parsed.articles[0].publishedAt}`);
    });

    // 14. Cron webhook authentication & distributed execution history
    await test('14. Cron webhook rejects missing/invalid secrets (401) and non-admin tokens (403), accepts valid x-cron-secret (200)', async () => {
      const prevCronSecret = config.cronSecret;
      config.cronSecret = 'kaamsaathi_test_cron_webhook_secret_32ch';

      try {
        const unauthRes = await fetch(`${baseUrl}/api/cron/run/job_match_evaluator`, { method: 'POST' });
        assert(unauthRes.status === 401, `Expected 401 for missing cron secret, got ${unauthRes.status}`);

        const badSecretRes = await fetch(`${baseUrl}/api/cron/run/job_match_evaluator`, {
          method: 'POST',
          headers: { 'x-cron-secret': 'wrong_secret' },
        });
        assert(badSecretRes.status === 401, `Expected 401 for wrong cron secret, got ${badSecretRes.status}`);

        const workerRes = await fetch(`${baseUrl}/api/cron/run/job_match_evaluator`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${worker1Token}` },
        });
        assert(workerRes.status === 403, `Expected 403 for worker calling cron webhook, got ${workerRes.status}`);

        const validRes = await fetch(`${baseUrl}/api/cron/run/job_match_evaluator`, {
          method: 'POST',
          headers: {
            'x-cron-secret': config.cronSecret,
            'x-idempotency-key': `cron_test_${Date.now()}`,
          },
        });
        assert(validRes.status === 200, `Expected 200 for valid x-cron-secret, got ${validRes.status}`);
        const validJson = (await validRes.json()) as any;
        assert(validJson.success === true, 'Cron job response did not report success=true');

        const executions = await DbOperations.listJobExecutions('job_match_evaluator', 5);
        assert(executions.length > 0, 'Expected cron execution to be recorded in persistent history');
      } finally {
        config.cronSecret = prevCronSecret;
      }
    });

    // 15. Offline sync deduplication (clientSyncId) & timestamp conflict check (409 SYNC_CONFLICT)
    await test('15. Offline sync deduplicates clientSyncId and enforces timestamp conflict check on diary edits', async () => {
      const clientSyncId = `sync_offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let entryId = '';

      try {
        const firstRes = await fetch(`${baseUrl}/api/diary/log`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            workDate: '2026-11-15',
            employerName: 'Basement Site Offline Test',
            agreedDailyWage: 800,
            hoursWorked: 8,
            overtimeHours: 0,
            paymentReceived: 0,
            clientSyncId,
            clientTimestamp: new Date().toISOString(),
          }),
        });
        assert(firstRes.status === 200, `Expected 200 for initial offline sync log, got ${firstRes.status}`);
        const firstJson = (await firstRes.json()) as any;
        entryId = firstJson.entry.id;
        const initialUpdatedAt = firstJson.entry.updatedAt || firstJson.entry.createdAt;
        assert(!firstJson.deduplicated, 'First sync submission should not be marked deduplicated');

        // Retry with same clientSyncId (simulating BackgroundSync retry after timeout)
        const retryRes = await fetch(`${baseUrl}/api/diary/log`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            workDate: '2026-11-15',
            employerName: 'Basement Site Offline Test',
            agreedDailyWage: 800,
            hoursWorked: 8,
            overtimeHours: 0,
            paymentReceived: 0,
            clientSyncId,
          }),
        });
        assert(retryRes.status === 200, `Expected 200 for idempotent clientSyncId replay, got ${retryRes.status}`);
        const retryJson = (await retryRes.json()) as any;
        assert(retryJson.deduplicated === true, 'Replay with same clientSyncId must return deduplicated=true');
        assert(retryJson.entry.id === entryId, 'Deduplicated retry returned a different entry id');

        // Edit self-reported entry using current updatedAt
        const patchRes = await fetch(`${baseUrl}/api/diary/${entryId}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            hoursWorked: 9,
            agreedDailyWage: 900,
            expectedUpdatedAt: initialUpdatedAt,
            notes: 'Updated hours after site check',
          }),
        });
        assert(patchRes.status === 200, `Expected 200 updating self-reported diary entry, got ${patchRes.status}`);
        const patchJson = (await patchRes.json()) as any;
        assert(patchJson.entry.hoursWorked === 9 && patchJson.entry.agreedDailyWage === 900, 'Edited diary fields mismatch');

        // Stale timestamp must return 409 SYNC_CONFLICT
        const staleRes = await fetch(`${baseUrl}/api/diary/${entryId}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            hoursWorked: 7,
            expectedUpdatedAt: initialUpdatedAt,
          }),
        });
        assert(staleRes.status === 409, `Expected 409 SYNC_CONFLICT on stale expectedUpdatedAt, got ${staleRes.status}`);
        const staleJson = (await staleRes.json()) as any;
        assert(staleJson.code === 'SYNC_CONFLICT', `Expected code=SYNC_CONFLICT, got ${staleJson.code}`);
      } finally {
        if (entryId && db.isUsingDevDiskStore()) {
          db.mutateDevStoreSync((ds) => {
            ds.workDiaryEntries = ds.workDiaryEntries.filter((e) => e.id !== entryId);
          });
        }
      }
    });

    // 16. Two-way SHA-256 dispute workflow & RLS protection
    await test('16. Two-way SHA-256 dispute workflow locks direct edits and blocks foreign actors (403)', async () => {
      const logRes = await fetch(`${baseUrl}/api/diary/log`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${worker1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          workDate: '2026-11-15',
          employerId: 'usr_emp_1',
          employerName: 'Ramesh Site Builders',
          agreedDailyWage: 850,
          hoursWorked: 8,
          paymentReceived: 0,
        }),
      });
      assert(logRes.status === 200, `Expected 200 creating diary entry for dispute test, got ${logRes.status}`);
      const entryId = ((await logRes.json()) as any).entry.id;

      try {
        const foreignWorkerDispute = await fetch(`${baseUrl}/api/diary/${entryId}/dispute`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker2Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason: 'Foreign worker tampering test' }),
        });
        assert(foreignWorkerDispute.status === 403, `Expected 403 for Worker 2 disputing Worker 1 diary, got ${foreignWorkerDispute.status}`);

        const foreignEmpAudit = await fetch(`${baseUrl}/api/diary/${entryId}/audit`, {
          headers: { Authorization: `Bearer ${employer2Token}` },
        });
        assert(foreignEmpAudit.status === 403, `Expected 403 for Employer 2 reading foreign audit trail, got ${foreignEmpAudit.status}`);

        const disputeRes = await fetch(`${baseUrl}/api/diary/${entryId}/dispute`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            reason: 'Agreed overtime pay for 2 hours missing from settlement',
            claimedAmount: 1050,
          }),
        });
        assert(disputeRes.status === 200, `Expected 200 flagging discrepancy, got ${disputeRes.status}`);
        const disputeJson = (await disputeRes.json()) as any;
        assert(/^[a-f0-9]{64}$/i.test(disputeJson.evidenceHash || ''), 'Expected 64-char SHA-256 evidenceHash');
        assert(disputeJson.entry.status === 'disputed', `Expected status=disputed, got ${disputeJson.entry.status}`);

        // Direct edit must be locked once disputed
        const lockedEditRes = await fetch(`${baseUrl}/api/diary/${entryId}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ hoursWorked: 10 }),
        });
        assert(lockedEditRes.status === 409, `Expected 409 ENTRY_LOCKED editing disputed entry, got ${lockedEditRes.status}`);

        const auditRes = await fetch(`${baseUrl}/api/diary/${entryId}/audit`, {
          headers: { Authorization: `Bearer ${worker1Token}` },
        });
        assert(auditRes.status === 200, `Expected 200 reading own diary audit trail, got ${auditRes.status}`);
        const auditJson = (await auditRes.json()) as any;
        assert(
          (auditJson.auditLogs || []).some((l: any) => l.action === 'WORK_DIARY_DISPUTE_FLAGGED'),
          'Audit trail missing WORK_DIARY_DISPUTE_FLAGGED event'
        );
      } finally {
        if (db.isUsingDevDiskStore()) {
          db.mutateDevStoreSync((ds) => {
            ds.workDiaryEntries = ds.workDiaryEntries.filter((e) => e.id !== entryId);
          });
        }
      }
    });

    // 17. Employer formal dispute response & AI Dost Hinglish confirmation safety
    await test('17. Assigned employer resolves disputed entry cleanly and AI Dost requires confirmation before saving', async () => {
      const logRes = await fetch(`${baseUrl}/api/diary/log`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${worker1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          workDate: '2026-11-15',
          employerId: 'usr_emp_1',
          employerName: 'Ramesh Site Builders',
          agreedDailyWage: 800,
          hoursWorked: 8,
          paymentReceived: 0,
        }),
      });
      assert(logRes.status === 200, `Expected 200 creating diary entry, got ${logRes.status}`);
      const entryId = ((await logRes.json()) as any).entry.id;

      try {
        const flagRes = await fetch(`${baseUrl}/api/diary/${entryId}/dispute`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ reason: 'Shortage in daily rate entry' }),
        });
        assert(flagRes.status === 200, `Expected 200 disputing entry, got ${flagRes.status}`);

        const workerResolveRes = await fetch(`${baseUrl}/api/diary/${entryId}/dispute-response`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ responseNote: 'Worker attempting self-resolution', resolutionAction: 'accept_and_confirm' }),
        });
        assert(workerResolveRes.status === 403, `Expected 403 blocking worker self-resolution, got ${workerResolveRes.status}`);

        const foreignEmpResolve = await fetch(`${baseUrl}/api/diary/${entryId}/dispute-response`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${employer2Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ responseNote: 'Unrelated employer attempt', resolutionAction: 'accept_and_confirm' }),
        });
        assert(foreignEmpResolve.status === 403, `Expected 403 blocking foreign employer resolution, got ${foreignEmpResolve.status}`);

        const empResolveRes = await fetch(`${baseUrl}/api/diary/${entryId}/dispute-response`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${employer1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            responseNote: 'Muster roll verified; accepted and confirmed settlement.',
            resolutionAction: 'accept_and_confirm',
          }),
        });
        assert(empResolveRes.status === 200, `Expected 200 for assigned employer dispute response, got ${empResolveRes.status}`);
        const empResolveJson = (await empResolveRes.json()) as any;
        assert(/^[a-f0-9]{64}$/i.test(empResolveJson.evidenceHash || ''), 'Expected 64-char SHA-256 counter-signature hash');
        assert(
          empResolveJson.entry.status === 'employer_confirmed',
          `Expected resolved entry status=employer_confirmed, got ${empResolveJson.entry.status}`
        );

        const auditRes = await fetch(`${baseUrl}/api/diary/${entryId}/audit`, {
          headers: { Authorization: `Bearer ${employer1Token}` },
        });
        assert(auditRes.status === 200, `Expected 200 loading audit trail for assigned employer, got ${auditRes.status}`);
        const auditJson = (await auditRes.json()) as any;
        assert(
          (auditJson.auditLogs || []).some((l: any) => l.action === 'WORK_DIARY_DISPUTE_RESOLVED'),
          'Audit trail missing WORK_DIARY_DISPUTE_RESOLVED event'
        );

        // AI Dost Hinglish intent should require pendingConfirmation without auto-writing diary entries
        const beforeDiaryRes = await fetch(`${baseUrl}/api/diary`, {
          headers: { Authorization: `Bearer ${worker1Token}` },
        });
        const beforeCount = ((await beforeDiaryRes.json()) as any).entries.length;

        const dostRes = await fetch(`${baseUrl}/api/ai/dost`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${worker1Token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: 'aaj ki haziri 850 rupay record karo',
            language: 'hi',
          }),
        });
        assert(dostRes.status === 200, `Expected 200 from /api/ai/dost, got ${dostRes.status}`);
        const dostJson = (await dostRes.json()) as any;
        assert(
          dostJson.pendingConfirmation?.type === 'log_diary',
          `Expected pendingConfirmation.type=log_diary for Hinglish attendance query, got ${dostJson.pendingConfirmation?.type}`
        );

        const afterDiaryRes = await fetch(`${baseUrl}/api/diary`, {
          headers: { Authorization: `Bearer ${worker1Token}` },
        });
        const afterCount = ((await afterDiaryRes.json()) as any).entries.length;
        assert(beforeCount === afterCount, 'AI Dost mutated diary entries without explicit user confirmation!');
      } finally {
        if (db.isUsingDevDiskStore()) {
          db.mutateDevStoreSync((ds) => {
            ds.workDiaryEntries = ds.workDiaryEntries.filter((e) => e.id !== entryId);
          });
        }
      }
    });
  } finally {
    await instance.close();
  }

  console.log(`\nSecurity API Test Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal security test suite failure:', err);
  process.exit(1);
});
