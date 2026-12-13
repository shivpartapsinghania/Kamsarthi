import { runBackendTestSuite } from './backendTests.ts';

const report = await runBackendTestSuite();
console.log(JSON.stringify(report, null, 2));
if (report.failedCount > 0) process.exitCode = 1;
