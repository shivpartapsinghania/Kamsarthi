import type { WorkDiaryEntry } from '../types/index.ts';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(val: string | number | undefined): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportMonthlyEarningCsv(params: {
  workerName: string;
  entries: WorkDiaryEntry[];
  summary: {
    totalDaysWorked: number;
    totalEarned: number;
    totalReceived: number;
    totalPending: number;
  };
}): void {
  const headers = [
    'Entry ID',
    'Work Date',
    'Employer / Contractor',
    'Role / Trade',
    'Hours Worked',
    'Overtime Hours',
    'Daily Rate (INR)',
    'Total Earned (INR)',
    'Payment Received (INR)',
    'Pending Balance (INR)',
    'Verification Status',
    'Evidence SHA-256 Hash',
    'Notes',
  ];

  const rows = params.entries.map((e) => [
    e.id,
    e.workDate,
    e.employerName,
    e.jobTitle || 'Skilled Trade',
    e.hoursWorked,
    e.overtimeHours,
    e.agreedDailyWage,
    e.totalEarned,
    e.paymentReceived,
    e.balancePending,
    e.status,
    e.disputeEvidenceHash || '',
    e.notes || '',
  ]);

  const summaryRows = [
    [],
    ['KAAMSAATHI AI CERTIFIED WAGE STATEMENT SUMMARY'],
    ['Worker', params.workerName],
    ['Generated At', new Date().toISOString()],
    ['Total Days Worked', params.summary.totalDaysWorked],
    ['Total Earned (INR)', params.summary.totalEarned],
    ['Payments Acknowledged (INR)', params.summary.totalReceived],
    ['Balance Pending (INR)', params.summary.totalPending],
  ];

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ...summaryRows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  // Prepend UTF-8 BOM for clean Hindi/Kannada/INR rendering in Excel
  const blob = new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8;' });
  const dateStamp = new Date().toISOString().split('T')[0];
  triggerDownload(blob, `KaamSaathi_Earning_Sheet_${dateStamp}.csv`);
}

function pdfAsciiSafe(str: string): string {
  // Type1 standard Helvetica accepts WinAnsi/ASCII; replace ₹ with Rs. and strip unsupported non-Latin glyphs cleanly
  return str
    .replace(/₹/g, 'Rs.')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pdfEscapeText(str: string): string {
  return pdfAsciiSafe(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function exportMonthlyEarningPdf(params: {
  workerName: string;
  entries: WorkDiaryEntry[];
  summary: {
    totalDaysWorked: number;
    totalEarned: number;
    totalReceived: number;
    totalPending: number;
    employerConfirmedCount?: number;
    workerReportedCount?: number;
  };
}): void {
  const dateStr = new Date().toISOString().split('T')[0];
  const rowsPerPage = 24;
  const pageChunks: WorkDiaryEntry[][] = [];
  for (let i = 0; i < Math.max(1, params.entries.length); i += rowsPerPage) {
    pageChunks.push(params.entries.slice(i, i + rowsPerPage));
  }

  const contentStreams: string[] = pageChunks.map((chunk, pageIndex) => {
    const ops: string[] = [];
    // Dark forest header band
    ops.push('0.071 0.298 0.231 rg');
    ops.push('36 744 523 58 re f');
    ops.push('1 1 1 rg');
    ops.push('BT /F2 15 Tf 48 778 Td (KAAMSAATHI AI - MONTHLY EARNING & LEDGER STATEMENT) Tj ET');
    ops.push(
      `BT /F1 9.5 Tf 48 758 Td (Worker: ${pdfEscapeText(params.workerName)}  |  Generated: ${dateStr}  |  Page ${
        pageIndex + 1
      } of ${pageChunks.length}) Tj ET`
    );

    // Summary Box
    ops.push('0.96 0.96 0.94 rg');
    ops.push('36 686 523 48 re f');
    ops.push('0.125 0.169 0.157 rg');
    ops.push(
      `BT /F2 10 Tf 48 716 Td (Days Logged: ${params.summary.totalDaysWorked}    Total Earned: Rs.${params.summary.totalEarned.toLocaleString(
        'en-IN'
      )}    Received: Rs.${params.summary.totalReceived.toLocaleString(
        'en-IN'
      )}    Pending: Rs.${params.summary.totalPending.toLocaleString('en-IN')}) Tj ET`
    );
    ops.push(
      `BT /F1 8.5 Tf 48 698 Td (Employer-Confirmed: ${
        params.summary.employerConfirmedCount || 0
      }  |  Worker Self-Reported: ${
        params.summary.workerReportedCount || 0
      }  |  Ledger entries are immutable once confirmed or SHA-256 disputed.) Tj ET`
    );

    // Table Header
    ops.push('0.91 0.95 0.93 rg');
    ops.push('36 654 523 22 re f');
    ops.push('0.071 0.298 0.231 rg');
    ops.push(
      'BT /F2 8.5 Tf 44 662 Td (DATE) Tj 116 662 Td (EMPLOYER / SITE) Tj 282 662 Td (HRS) Tj 324 662 Td (EARNED) Tj 386 662 Td (PAID) Tj 444 662 Td (DUE) Tj 492 662 Td (STATUS) Tj ET'
    );

    let y = 636;
    if (chunk.length === 0) {
      ops.push('0.35 0.38 0.36 rg');
      ops.push('BT /F1 10 Tf 44 630 Td (No diary records logged for this period.) Tj ET');
    } else {
      for (const e of chunk) {
        const emp = pdfEscapeText((e.employerName || 'Contractor').slice(0, 28));
        const st =
          e.status === 'employer_confirmed'
            ? 'VERIFIED'
            : e.status === 'disputed'
            ? 'DISPUTED'
            : 'SELF-LOG';

        ops.push('0.125 0.169 0.157 rg');
        ops.push(`BT /F1 8.5 Tf 44 ${y} Td (${pdfEscapeText(e.workDate)}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 116 ${y} Td (${emp}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 282 ${y} Td (${e.hoursWorked}h) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 324 ${y} Td (Rs.${e.totalEarned}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 386 ${y} Td (Rs.${e.paymentReceived}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 444 ${y} Td (Rs.${e.balancePending}) Tj ET`);
        ops.push(`BT /F2 8 Tf 492 ${y} Td (${st}) Tj ET`);

        // Divider rule
        ops.push('0.90 0.92 0.90 RG 0.5 w 36 ' + (y - 6) + ' m 559 ' + (y - 6) + ' l S');
        y -= 21;
      }
    }

    // Footer disclaimer
    ops.push('0.40 0.45 0.43 rg');
    ops.push(
      'BT /F1 8 Tf 36 42 Td (KaamSaathi AI Digital Work Diary Export - Distinguishes Employer-Confirmed vs Worker Self-Reported records.) Tj ET'
    );
    return ops.join('\n');
  });

  // Construct valid PDF 1.4 objects
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Helvetica Regular, 4: Helvetica Bold
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');

  const firstPageObjId = 5;
  const pageObjIds: number[] = [];
  for (let i = 0; i < contentStreams.length; i++) {
    pageObjIds.push(firstPageObjId + i * 2);
  }
  objects.push(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  for (let i = 0; i < contentStreams.length; i++) {
    const contentId = firstPageObjId + i * 2 + 1;
    const stream = contentStreams[i];
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  triggerDownload(blob, `KaamSaathi_Earning_Sheet_${dateStr}.pdf`);
}
