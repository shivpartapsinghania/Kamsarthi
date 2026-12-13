import React, { useState, useEffect } from 'react';
import { AuditLog, WorkDiaryEntry } from '../../types/index.ts';
import {
  fetchWorkDiary,
  logWorkDiary,
  recordDiaryPayment,
  updateWorkDiary,
  flagDiaryDispute,
  fetchDiaryAuditTrail,
  getAuthHeaders,
} from '../../services/api.ts';
import {
  enqueueDiaryMutation,
  listQueuedMutations,
  loadCachedDiaryState,
  OfflineSyncQueueItem,
  registerBackgroundDiarySync,
  removeQueuedMutation,
  saveCachedDiaryState,
  flushDiarySyncQueue,
} from '../../lib/offlineSyncDb.ts';
import { exportMonthlyEarningCsv, exportMonthlyEarningPdf } from '../../lib/wageStatementExport.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { UpiQrPaymentPanel } from './UpiQrPaymentPanel.tsx';
import {
  Plus,
  CheckCircle2,
  AlertCircle,
  Download,
  CreditCard,
  Check,
  X,
  FileSpreadsheet,
  FileText,
  QrCode,
  WifiOff,
  Flag,
  Pencil,
  ShieldCheck,
  History,
  UserCheck,
  RefreshCw,
} from 'lucide-react';

export const WorkDiaryView: React.FC<{ onOpenAuthModal?: () => void }> = ({ onOpenAuthModal }) => {
  const { user } = useAuth();

  const [entries, setEntries] = useState<WorkDiaryEntry[]>([]);
  const [summary, setSummary] = useState<{
    totalDaysWorked: number;
    totalEarned: number;
    totalReceived: number;
    totalPending: number;
    employerConfirmedCount?: number;
    workerReportedCount?: number;
  }>({
    totalDaysWorked: 0,
    totalEarned: 0,
    totalReceived: 0,
    totalPending: 0,
    employerConfirmedCount: 0,
    workerReportedCount: 0,
  });
  const [loading, setLoading] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineSyncQueueItem[]>([]);
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [showLogModal, setShowLogModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState<WorkDiaryEntry | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState<WorkDiaryEntry | null>(null);
  const [paymentModalTab, setPaymentModalTab] = useState<'qr' | 'manual'>('qr');
  const [showSummaryQrModal, setShowSummaryQrModal] = useState(false);
  const [disputeModalEntry, setDisputeModalEntry] = useState<WorkDiaryEntry | null>(null);
  const [auditModalEntry, setAuditModalEntry] = useState<WorkDiaryEntry | null>(null);

  // New Log Form
  const [formDate, setFormDate] = useState(new Date().toISOString().split('T')[0]);
  const [formEmployer, setFormEmployer] = useState('');
  const [formWage, setFormWage] = useState<number | ''>('');
  const [formHours, setFormHours] = useState<number | ''>('');
  const [formOvertime, setFormOvertime] = useState<number>(0);
  const [formPaymentReceived, setFormPaymentReceived] = useState<number>(0);
  const [formNotes, setFormNotes] = useState('');
  const [logSubmitting, setLogSubmitting] = useState(false);

  // Edit Form
  const [editHours, setEditHours] = useState<number>(8);
  const [editWage, setEditWage] = useState<number>(750);
  const [editOvertime, setEditOvertime] = useState<number>(0);
  const [editNotes, setEditNotes] = useState<string>('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Payment update form
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentNote, setPaymentNote] = useState('');
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState('');
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);

  // Two-Way Dispute form & audit drawer
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeClaimedAmount, setDisputeClaimedAmount] = useState<string>('');
  const [disputeNote, setDisputeNote] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditPayments, setAuditPayments] = useState<any[]>([]);

  const computeMergedEntries = (serverEntries: WorkDiaryEntry[], queue: OfflineSyncQueueItem[]): WorkDiaryEntry[] => {
    const pendingLogs = queue
      .filter((q) => q.operation === 'log_diary')
      .map((q): WorkDiaryEntry => {
        const hrs = Number(q.payload.hoursWorked) || 8;
        const wage = Number(q.payload.agreedDailyWage) || 700;
        const ot = Number(q.payload.overtimeHours) || 0;
        const otWage = Math.round(ot * (wage / hrs) * 1.5);
        const total = Math.round(wage + otWage);
        const rec = Number(q.payload.paymentReceived) || 0;
        return {
          id: q.clientSyncId,
          workerId: q.userId,
          employerName: q.payload.employerName || 'Direct Site Contractor',
          jobTitle: q.payload.jobTitle || 'Offline Attendance Entry',
          workDate: q.payload.workDate,
          hoursWorked: hrs,
          agreedDailyWage: wage,
          overtimeHours: ot,
          overtimeWage: otWage,
          totalEarned: total,
          paymentReceived: rec,
          balancePending: Math.max(0, total - rec),
          status: 'recorded',
          notes: q.payload.notes,
          clientSyncId: q.clientSyncId,
          offlinePending: true,
          createdAt: q.clientTimestamp,
        };
      });
    return [...pendingLogs, ...serverEntries];
  };

  const loadDiary = async () => {
    if (!user?.id) {
      setEntries([]);
      setOfflineQueue([]);
      setSummary({
        totalDaysWorked: 0,
        totalEarned: 0,
        totalReceived: 0,
        totalPending: 0,
        employerConfirmedCount: 0,
        workerReportedCount: 0,
      });
      setLoading(false);
      return;
    }

    setLoading(true);
    const queue = await listQueuedMutations(user.id).catch(() => []);
    setOfflineQueue(queue);

    try {
      if (!navigator.onLine) {
        throw new Error('OFFLINE_MODE');
      }
      const data = await fetchWorkDiary();
      const merged = computeMergedEntries(data.entries, queue);
      setEntries(merged);
      setSummary(data.summary);
      setIsOfflineMode(false);
      await saveCachedDiaryState({
        userId: user.id,
        entries: data.entries,
        summary: data.summary,
        cachedAt: new Date().toISOString(),
      }).catch(() => {});
    } catch (err: any) {
      const cached = await loadCachedDiaryState(user.id).catch(() => null);
      if (cached) {
        const merged = computeMergedEntries(cached.entries, queue);
        setEntries(merged);
        setSummary({
          ...cached.summary,
          totalDaysWorked: cached.summary.totalDaysWorked ?? merged.length,
        });
        setIsOfflineMode(true);
      } else {
        const merged = computeMergedEntries([], queue);
        setEntries(merged);
        if (err?.message !== 'OFFLINE_MODE') {
          setFeedback({ type: 'error', text: err?.message || 'Failed to load work diary' });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDiary();
    const onSynced = () => void loadDiary();
    const onOnline = () => {
      setIsOfflineMode(false);
      void loadDiary();
    };
    const onOffline = () => setIsOfflineMode(true);
    window.addEventListener('ks-diary-synced', onSynced);
    window.addEventListener('ks-offline-queue-changed', onSynced);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('ks-diary-synced', onSynced);
      window.removeEventListener('ks-offline-queue-changed', onSynced);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [user?.id]);

  const queueLogOffline = async (payload: Record<string, any>) => {
    if (!user?.id) return;
    const clientSyncId = `sync_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const headers = await getAuthHeaders();
    await enqueueDiaryMutation({
      clientSyncId,
      userId: user.id,
      operation: 'log_diary',
      endpoint: '/api/diary/log',
      method: 'POST',
      payload,
      authHeader: headers.Authorization,
      clientTimestamp: new Date().toISOString(),
      status: 'pending',
      retryCount: 0,
    });
    await registerBackgroundDiarySync();
  };

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (logSubmitting) return;
    if (formWage === '' || Number(formWage) <= 0 || formHours === '' || Number(formHours) <= 0) {
      setFeedback({ type: 'error', text: 'Please enter the actual agreed daily wage and actual hours worked before saving.' });
      return;
    }
    setLogSubmitting(true);
    setFeedback(null);

    const payload = {
      workDate: formDate,
      employerName: formEmployer.trim(),
      agreedDailyWage: Number(formWage),
      hoursWorked: Number(formHours),
      overtimeHours: Number(formOvertime),
      paymentReceived: Number(formPaymentReceived),
      notes: formNotes,
      clientSyncId: `sync_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      clientTimestamp: new Date().toISOString(),
    };

    try {
      if (!navigator.onLine) {
        await queueLogOffline(payload);
        setShowLogModal(false);
        setFormEmployer('');
        setFormWage('');
        setFormHours('');
        setFormOvertime(0);
        setFormPaymentReceived(0);
        setFormNotes('');
        setFeedback({
          type: 'success',
          text: 'Offline site log saved to IndexedDB. Background Sync will upload it automatically when reconnected.',
        });
        await loadDiary();
        return;
      }

      await logWorkDiary(payload);
      setShowLogModal(false);
      setFormEmployer('');
      setFormWage('');
      setFormHours('');
      setFormOvertime(0);
      setFormPaymentReceived(0);
      setFormNotes('');
      setFeedback({ type: 'success', text: 'Work diary entry saved (worker self-reported until employer confirmation).' });
      await loadDiary();
    } catch (err: any) {
      if (err instanceof TypeError || /network|failed to fetch/i.test(String(err?.message))) {
        await queueLogOffline(payload);
        setShowLogModal(false);
        setFeedback({
          type: 'success',
          text: 'Connection lost mid-submit. Entry safely queued offline for Background Sync.',
        });
        await loadDiary();
      } else {
        setFeedback({ type: 'error', text: err.message || 'Failed to record entry' });
      }
    } finally {
      setLogSubmitting(false);
    }
  };

  const openEditModal = (entry: WorkDiaryEntry) => {
    setShowEditModal(entry);
    setEditHours(entry.hoursWorked);
    setEditWage(entry.agreedDailyWage);
    setEditOvertime(entry.overtimeHours);
    setEditNotes(entry.notes || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showEditModal || editSubmitting) return;
    setEditSubmitting(true);
    setFeedback(null);

    const updates = {
      hoursWorked: Number(editHours),
      agreedDailyWage: Number(editWage),
      overtimeHours: Number(editOvertime),
      notes: editNotes.trim(),
      expectedUpdatedAt: showEditModal.updatedAt || showEditModal.createdAt,
    };

    try {
      if (!navigator.onLine && user?.id) {
        const headers = await getAuthHeaders();
        await enqueueDiaryMutation({
          clientSyncId: `sync_edit_${showEditModal.id}_${Date.now()}`,
          userId: user.id,
          operation: 'edit_diary',
          endpoint: `/api/diary/${showEditModal.id}`,
          method: 'PATCH',
          payload: updates,
          authHeader: headers.Authorization,
          clientTimestamp: updates.expectedUpdatedAt,
          status: 'pending',
          retryCount: 0,
        });
        await registerBackgroundDiarySync();
        setShowEditModal(null);
        setFeedback({
          type: 'success',
          text: 'Edit queued in IndexedDB with timestamp conflict protection.',
        });
        await loadDiary();
        return;
      }

      await updateWorkDiary(showEditModal.id, updates);
      setShowEditModal(null);
      setFeedback({ type: 'success', text: 'Self-reported diary entry updated cleanly.' });
      await loadDiary();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to update entry' });
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showPaymentModal || paymentSubmitting) return;
    setPaymentSubmitting(true);
    setFeedback(null);

    try {
      await recordDiaryPayment(
        showPaymentModal.id,
        Number(paymentAmount),
        paymentNote,
        paymentIdempotencyKey
      );
      setShowPaymentModal(null);
      setPaymentIdempotencyKey('');
      setFeedback({ type: 'success', text: 'Payment recorded on work diary ledger (worker-reported).' });
      await loadDiary();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update payment' });
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleRecordUpiQrPayment = async (amount: number, upiId: string, txRef: string) => {
    if (!showPaymentModal || paymentSubmitting) return;
    setPaymentSubmitting(true);
    setFeedback(null);
    try {
      await recordDiaryPayment(
        showPaymentModal.id,
        Number(amount),
        `UPI QR (${upiId}) · Ref: ${txRef}`,
        paymentIdempotencyKey
      );
      setShowPaymentModal(null);
      setPaymentIdempotencyKey('');
      setFeedback({
        type: 'success',
        text: `₹${amount.toLocaleString('en-IN')} UPI QR payment recorded on work diary ledger (worker-reported).`,
      });
      await loadDiary();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to record UPI payment' });
      throw err;
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const openEntryPaymentModal = (entry: WorkDiaryEntry, initialTab: 'qr' | 'manual') => {
    setShowPaymentModal(entry);
    setPaymentModalTab(initialTab);
    setPaymentAmount(entry.balancePending);
    setPaymentNote('');
    setPaymentIdempotencyKey(
      `pay_${entry.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    );
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeModalEntry || disputeSubmitting) return;
    setDisputeSubmitting(true);
    setFeedback(null);
    try {
      const res = await flagDiaryDispute(disputeModalEntry.id, {
        reason: disputeReason.trim(),
        claimedAmount: disputeClaimedAmount ? Number(disputeClaimedAmount) : undefined,
        note: disputeNote.trim() || undefined,
      });
      setDisputeModalEntry(null);
      setDisputeReason('');
      setDisputeClaimedAmount('');
      setDisputeNote('');
      setFeedback({
        type: 'success',
        text: `Two-way dispute locked with SHA-256 evidence snapshot (${res.evidenceHash.slice(0, 12)}…). Employer notified for formal counter-response.`,
      });
      await loadDiary();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to flag discrepancy' });
    } finally {
      setDisputeSubmitting(false);
    }
  };

  const openAuditDrawer = async (entry: WorkDiaryEntry) => {
    setAuditModalEntry(entry);
    setAuditLoading(true);
    setAuditLogs([]);
    setAuditPayments([]);
    try {
      const res = await fetchDiaryAuditTrail(entry.id);
      setAuditLogs(res.auditLogs || []);
      setAuditPayments(res.paymentRecords || []);
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  };

  const handleRetrySync = async () => {
    if (!user?.id || !navigator.onLine) return;
    const headers = await getAuthHeaders();
    await flushDiarySyncQueue(user.id, headers.Authorization);
    await loadDiary();
  };

  const handleResolveConflictDiscard = async (clientSyncId: string) => {
    await removeQueuedMutation(clientSyncId);
    setFeedback({ type: 'success', text: 'Kept verified server record and cleared conflicting offline edit.' });
    await loadDiary();
  };

  const handleExportTxt = () => {
    let text = `=====================================================\n`;
    text += `KAAMSAATHI AI - DIGITAL WORK DIARY & WAGE STATEMENT\n`;
    text += `Date: ${new Date().toLocaleDateString()}\n`;
    text += `=====================================================\n`;
    text += `SUMMARY:\n`;
    text += `Total Days Worked: ${summary.totalDaysWorked} Days\n`;
    text += `Total Expected Earnings: ₹${summary.totalEarned.toLocaleString('en-IN')}\n`;
    text += `Total Payment Received: ₹${summary.totalReceived.toLocaleString('en-IN')}\n`;
    text += `Balance Outstanding Pending: ₹${summary.totalPending.toLocaleString('en-IN')}\n\n`;
    text += `DETAILED DAILY ENTRIES:\n`;
    entries.forEach((e, idx) => {
      text += `${idx + 1}. [${e.workDate}] ${e.employerName} | ${e.hoursWorked} hrs @ ₹${e.agreedDailyWage}/day | Total: ₹${e.totalEarned} | Paid: ₹${e.paymentReceived} | Due: ₹${e.balancePending} (${e.status})${
        e.disputeEvidenceHash ? ` [SHA256:${e.disputeEvidenceHash}]` : ''
      }\n`;
    });

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KaamSaathi_Wage_Statement_${new Date().toISOString().split('T')[0]}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-[#E7EBE5] shadow-xs text-center space-y-4">
        <h2 className="text-xl font-extrabold text-[#124C3B] font-display">
          Digital Work Diary &amp; Earnings Ledger
        </h2>
        <p className="text-xs text-[#52605B] max-w-md mx-auto leading-relaxed">
          Your daily attendance, wage calculations, offline queue, and payment records are strictly protected by Row Level Security. Sign in to open your work diary.
        </p>
        {onOpenAuthModal && (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="px-5 py-2.5 bg-[#124C3B] hover:bg-[#0C362A] text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
          >
            Sign In / Register to Open Diary
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Summary Cards */}
      <div className="bg-white rounded-2xl p-5 border border-[#E7EBE5] shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#E7EBE5]">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xl font-extrabold text-[#124C3B] tracking-tight font-display">
                Digital Work Diary &amp; Reconciliation Ledger
              </h2>
              {isOfflineMode && (
                <span className="px-2 py-0.5 rounded bg-[#202B28] text-[#F2B544] text-[10px] font-mono font-bold inline-flex items-center gap-1">
                  <WifiOff className="w-3 h-3" /> Cached Offline View
                </span>
              )}
            </div>
            <p className="text-xs text-[#52605B] font-sans mt-0.5">
              Offline-resilient attendance tracking with explicit Employer-Confirmed vs Worker Self-Reported distinction &amp; SHA-256 dispute protection.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {summary.totalPending > 0 && (
              <button
                type="button"
                onClick={() => setShowSummaryQrModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#124C3B] bg-[#E9F2EE] hover:bg-[#DCEBE4] border border-[#0D9488]/30 rounded-xl transition-colors cursor-pointer"
                title="Generate instant UPI QR code for total pending balance"
              >
                <QrCode className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>Receive UPI QR</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                exportMonthlyEarningPdf({
                  workerName: user.name,
                  entries,
                  summary,
                })
              }
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#124C3B] bg-[#F8F8F2] hover:bg-[#EFF0E8] border border-[#E7EBE5] rounded-xl transition-colors cursor-pointer"
              title="Download certified PDF Monthly Earning Sheet"
            >
              <FileText className="w-3.5 h-3.5 text-rose-700" />
              <span>PDF Sheet</span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportMonthlyEarningCsv({
                  workerName: user.name,
                  entries,
                  summary,
                })
              }
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#124C3B] bg-[#F8F8F2] hover:bg-[#EFF0E8] border border-[#E7EBE5] rounded-xl transition-colors cursor-pointer"
              title="Download CSV spreadsheet for Excel / WhatsApp sharing"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>CSV Sheet</span>
            </button>

            <button
              type="button"
              onClick={handleExportTxt}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#52605B] bg-[#F8F8F2] hover:bg-[#EFF0E8] border border-[#E7EBE5] rounded-xl transition-colors cursor-pointer"
              title="Download plain text statement"
            >
              <Download className="w-3.5 h-3.5" />
              <span>TXT</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLogModal(true)}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#124C3B] hover:bg-[#0C362A] rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#F2B544]" />
              <span>Log Today&apos;s Work</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-slate-500 hover:text-slate-800 cursor-pointer ml-2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Offline BackgroundSync Queue Status Box */}
        {offlineQueue.length > 0 && (
          <div className="p-3.5 rounded-xl bg-[#FEF6E6] border border-[#F2B544]/60 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-[#124C3B] flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-[#B57A12]" />
                <span>Offline IndexedDB Sync Queue ({offlineQueue.length})</span>
              </span>
              {!isOfflineMode && (
                <button
                  type="button"
                  onClick={() => void handleRetrySync()}
                  className="px-3 py-1 rounded-lg bg-[#124C3B] text-white font-semibold hover:bg-[#0C362A] cursor-pointer"
                >
                  Sync All Now
                </button>
              )}
            </div>
            <div className="space-y-1.5">
              {offlineQueue.map((item) => (
                <div
                  key={item.clientSyncId}
                  className="bg-white rounded-lg border border-[#E7EBE5] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="text-[11px]">
                    <span className="font-bold text-[#124C3B] uppercase">{item.operation.replace('_', ' ')}</span>
                    <span className="text-[#52605B] ml-2">
                      {item.payload.workDate || ''} · {item.status.toUpperCase()}
                    </span>
                    {item.lastError && <p className="text-rose-700 mt-0.5">{item.lastError}</p>}
                  </div>
                  {item.status === 'conflict' && (
                    <button
                      type="button"
                      onClick={() => void handleResolveConflictDiscard(item.clientSyncId)}
                      className="px-2.5 py-1 rounded bg-rose-50 text-rose-800 border border-rose-200 font-semibold text-[11px] cursor-pointer shrink-0"
                    >
                      Keep Server Copy
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Concrete 4-Box Math Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-[#F8F8F2] p-4 rounded-xl border border-[#E7EBE5]">
            <span className="text-xs text-[#52605B] font-medium block">Total Days Logged</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              {summary.totalDaysWorked} <span className="text-xs font-normal text-[#52605B]">Days</span>
            </div>
            <span className="text-[11px] text-[#52605B] block mt-0.5">Recorded attendance entries</span>
          </div>

          <div className="bg-[#F8F8F2] p-4 rounded-xl border border-[#E7EBE5]">
            <span className="text-xs text-[#52605B] font-medium block">Total Expected Earnings</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              ₹{summary.totalEarned.toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-[#52605B] block mt-0.5 font-mono">
              {summary.totalDaysWorked} logged work {summary.totalDaysWorked === 1 ? 'entry' : 'entries'}
            </span>
          </div>

          <div className="bg-[#E9F2EE] p-4 rounded-xl border border-[#0D9488]/25">
            <span className="text-xs text-[#124C3B] font-medium block">Payments Acknowledged</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              ₹{summary.totalReceived.toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-[#0D9488] block mt-0.5 font-semibold">
              {summary.employerConfirmedCount || 0} employer-verified · {summary.workerReportedCount || 0} self-reported
            </span>
          </div>

          <div className="bg-[#FEF6E6] p-4 rounded-xl border border-[#F2B544]/50">
            <span className="text-xs text-[#B57A12] font-medium block">Pending Balance Due</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              ₹{summary.totalPending.toLocaleString('en-IN')}
            </div>
            <span className="text-[11px] text-[#B57A12] block mt-0.5 font-semibold">
              Actionable outstanding amount
            </span>
          </div>
        </div>

        {/* Real-time Trust Legend Banner */}
        <div className="p-3 bg-[#E9F2EE]/70 border border-[#0D9488]/25 rounded-xl text-xs text-[#124C3B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0D9488] shrink-0" />
            <span>
              <strong>Trust Distinction:</strong>{' '}
              <span className="font-semibold text-emerald-800">Employer-Confirmed</span> entries carry dual sign-off;{' '}
              <span className="font-semibold text-amber-800">Self-Reported</span> entries are worker logs pending employer check;{' '}
              <span className="font-semibold text-rose-800">Disputed</span> entries lock a SHA-256 cryptographic snapshot.
            </span>
          </div>
          {loading && <span className="text-[11px] font-mono text-[#0D9488] shrink-0">Refreshing...</span>}
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white rounded-2xl border border-[#E7EBE5] overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-[#E7EBE5] flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-sm text-[#124C3B] font-display">
            Daily Work Records &amp; Attendance Entries ({entries.length})
          </h3>
          <span className="text-xs text-[#52605B]">
            Use UPI QR for instant settlement, Edit self-reported logs, or Flag Discrepancy with SHA-256 proof.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8F8F2] border-b border-[#E7EBE5] text-[#52605B] font-semibold">
                <th className="py-3 px-4">Work Date</th>
                <th className="py-3 px-4">Employer / Site</th>
                <th className="py-3 px-4 text-right">Hours</th>
                <th className="py-3 px-4 text-right">Agreed Rate</th>
                <th className="py-3 px-4 text-right">Total Earned</th>
                <th className="py-3 px-4 text-right">Received</th>
                <th className="py-3 px-4 text-right">Pending</th>
                <th className="py-3 px-4 text-center">Verification Status</th>
                <th className="py-3 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EBE5]">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-[#F8F8F2]/80 transition-colors">
                  <td className="py-3 px-4 font-mono font-medium text-[#124C3B] whitespace-nowrap">
                    {entry.workDate}
                  </td>
                  <td className="py-3 px-4 text-[#202B28]">
                    <div className="font-semibold">{entry.employerName}</div>
                    <div className="text-[11px] text-[#52605B]">{entry.jobTitle || 'Skilled Site Work'}</div>
                    {entry.disputeEvidenceHash && (
                      <div className="text-[10px] font-mono text-rose-700 mt-0.5">
                        SHA-256: {entry.disputeEvidenceHash.slice(0, 14)}…
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#202B28]">
                    {entry.hoursWorked}h {entry.overtimeHours > 0 ? `(+${entry.overtimeHours}h OT)` : ''}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#202B28]">
                    ₹{entry.agreedDailyWage}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#124C3B]">
                    ₹{entry.totalEarned}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                    ₹{entry.paymentReceived}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                    <span
                      className={
                        entry.balancePending > 0 ? 'text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded' : 'text-slate-400'
                      }
                    >
                      ₹{entry.balancePending}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center whitespace-nowrap">
                    {entry.offlinePending ? (
                      <span className="text-[11px] text-amber-900 bg-[#FEF6E6] border border-[#F2B544] px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                        <WifiOff className="w-3 h-3" /> Queued Offline
                      </span>
                    ) : entry.status === 'employer_confirmed' ? (
                      <span className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-600" /> Employer-Confirmed
                      </span>
                    ) : entry.status === 'disputed' ? (
                      <span className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 text-rose-600" /> Disputed (Frozen)
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-amber-700" /> Self-Reported
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-center whitespace-nowrap">
                    {entry.offlinePending ? (
                      <span className="text-[11px] font-mono text-[#52605B]">Awaiting Sync</span>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        {entry.balancePending > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEntryPaymentModal(entry, 'qr')}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer"
                              title="Show UPI QR Code"
                            >
                              <QrCode className="w-3 h-3" />
                              <span>UPI QR</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEntryPaymentModal(entry, 'manual')}
                              className="px-2 py-1 text-[11px] font-semibold text-[#124C3B] bg-[#E9F2EE] hover:bg-[#DCEBE4] border border-[#0D9488]/25 rounded-md cursor-pointer"
                            >
                              Pay Log
                            </button>
                          </>
                        )}

                        {entry.status === 'recorded' && (
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            className="p-1.5 text-[#52605B] hover:text-[#124C3B] bg-[#F8F8F2] hover:bg-[#EFF0E8] border border-[#E7EBE5] rounded-md cursor-pointer"
                            title="Edit self-reported hours or daily wage"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}

                        {entry.status !== 'disputed' && (
                          <button
                            type="button"
                            onClick={() => {
                              setDisputeModalEntry(entry);
                              setDisputeClaimedAmount(String(entry.balancePending || entry.totalEarned));
                            }}
                            className="p-1.5 text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md cursor-pointer"
                            title="Flag wage or hour discrepancy (SHA-256 snapshot)"
                          >
                            <Flag className="w-3 h-3" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void openAuditDrawer(entry)}
                          className="p-1.5 text-[#124C3B] bg-[#F8F8F2] hover:bg-[#E9F2EE] border border-[#E7EBE5] rounded-md cursor-pointer"
                          title="Inspect Two-Way Audit & SHA-256 Trail"
                        >
                          <History className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Work Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E7EBE5] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display">
                  Record Daily Work Attendance
                </h3>
                <p className="text-xs text-[#52605B]">
                  {isOfflineMode
                    ? 'Saves offline in IndexedDB & syncs on reconnect'
                    : 'Saved as Worker Self-Reported until employer confirmation'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateLog} className="space-y-3.5">
              <div>
                <label className="text-xs font-medium text-[#202B28] block mb-1">Work Date</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-medium text-[#202B28] block mb-1">Contractor / Employer Name</label>
                <input
                  type="text"
                  value={formEmployer}
                  onChange={(e) => setFormEmployer(e.target.value)}
                  placeholder="e.g. Site Contractor / Company Name"
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Agreed Wage (₹/day)</label>
                  <input
                    type="number"
                    min={1}
                    value={formWage}
                    onChange={(e) => setFormWage(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Hours Worked</label>
                  <input
                    type="number"
                    min={0.5}
                    max={24}
                    step="0.5"
                    value={formHours}
                    onChange={(e) => setFormHours(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Overtime (hours)</label>
                  <input
                    type="number"
                    min={0}
                    max={16}
                    step="0.5"
                    value={formOvertime}
                    onChange={(e) => setFormOvertime(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Advance Received Today (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={formPaymentReceived}
                    onChange={(e) => setFormPaymentReceived(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-[#202B28] block mb-1">Work Description / Site Notes</label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="e.g. Ground floor plumbing completed."
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLogModal(false)}
                  className="px-4 py-2 text-xs font-medium text-[#52605B] hover:text-[#202B28] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={logSubmitting}
                  className="px-5 py-2 bg-[#124C3B] hover:bg-[#0C362A] disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
                >
                  {logSubmitting ? 'Saving...' : isOfflineMode ? 'Save Offline' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Self-Reported Entry Modal */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E7EBE5] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display">Edit Self-Reported Entry</h3>
                <p className="text-xs text-[#52605B]">
                  {showEditModal.workDate} · {showEditModal.employerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Daily Wage (₹)</label>
                  <input
                    type="number"
                    min={1}
                    value={editWage}
                    onChange={(e) => setEditWage(Number(e.target.value))}
                    className="w-full px-2.5 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Hours</label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    step="0.5"
                    value={editHours}
                    onChange={(e) => setEditHours(Number(e.target.value))}
                    className="w-full px-2.5 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Overtime (h)</label>
                  <input
                    type="number"
                    min={0}
                    max={16}
                    step="0.5"
                    value={editOvertime}
                    onChange={(e) => setEditOvertime(Number(e.target.value))}
                    className="w-full px-2.5 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-[#202B28] block mb-1">Site Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(null)}
                  className="px-4 py-2 text-xs text-[#52605B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="px-5 py-2 bg-[#124C3B] hover:bg-[#0C362A] disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {editSubmitting ? 'Saving...' : 'Update Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Two-Way SHA-256 Dispute Flagging Modal */}
      {disputeModalEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-rose-900 font-display flex items-center gap-1.5">
                  <Flag className="w-4 h-4 text-rose-700" />
                  <span>Flag Wage / Hour Discrepancy</span>
                </h3>
                <p className="text-xs text-[#52605B]">
                  {disputeModalEntry.workDate} · {disputeModalEntry.employerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDisputeModalEntry(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 leading-relaxed">
              Submitting freezes this entry with a tamper-evident <strong>SHA-256 snapshot hash</strong> across hours, agreed rate, paid amount, and pending balance, and notifies the employer for a formal counter-response.
            </div>

            <form onSubmit={handleSubmitDispute} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-[#202B28] block mb-1">Discrepancy Reason</label>
                <input
                  type="text"
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder="e.g. Short payment received vs agreed daily rate / unpaid overtime"
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm"
                  minLength={5}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#202B28] block mb-1">Claimed Pending Balance (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={disputeClaimedAmount}
                  onChange={(e) => setDisputeClaimedAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#202B28] block mb-1">Additional Details / Evidence Reference</label>
                <textarea
                  rows={2}
                  value={disputeNote}
                  onChange={(e) => setDisputeNote(e.target.value)}
                  placeholder="Optional site supervisor witness or UPI reference..."
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDisputeModalEntry(null)}
                  className="px-4 py-2 text-xs text-[#52605B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={disputeSubmitting}
                  className="px-5 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {disputeSubmitting ? 'Locking Hash...' : 'Lock SHA-256 Dispute'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Two-Way Audit Trail & Hash Drawer Modal */}
      {auditModalEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E7EBE5] space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#0D9488]" />
                  <span>Two-Way Cryptographic Audit Trail</span>
                </h3>
                <p className="text-xs text-[#52605B]">
                  Entry {auditModalEntry.workDate} · {auditModalEntry.employerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuditModalEntry(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {auditModalEntry.disputeEvidenceHash && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1">
                <div className="font-bold text-rose-900">SHA-256 Dispute Evidence Snapshot</div>
                <div className="font-mono text-[10px] break-all text-rose-800">
                  {auditModalEntry.disputeEvidenceHash}
                </div>
                {auditModalEntry.disputeReason && (
                  <p className="text-rose-900 pt-1">{auditModalEntry.disputeReason}</p>
                )}
              </div>
            )}

            {auditLoading ? (
              <p className="text-xs text-[#52605B] py-4 text-center">Loading audit records...</p>
            ) : (
              <div className="space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-[#124C3B] mb-1.5">Immutable Ledger Events ({auditLogs.length})</h4>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-[#52605B]">No detailed audit events recorded for this item yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {auditLogs.map((log) => (
                        <div key={log.id} className="p-2.5 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] text-[11px]">
                          <div className="flex items-center justify-between font-mono text-[#124C3B] font-bold">
                            <span>{log.action}</span>
                            <span>{new Date(log.timestamp).toLocaleString('en-IN')}</span>
                          </div>
                          <p className="text-[#202B28] mt-1 break-words">{log.details}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {auditPayments.length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-[#124C3B] mb-1.5">Payment Acknowledgement Log</h4>
                    <div className="space-y-1.5">
                      {auditPayments.map((p: any) => (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-xl bg-[#E9F2EE]/60 border border-[#0D9488]/20 text-[11px] flex items-center justify-between"
                        >
                          <span>
                            ₹{Number(p.amount).toLocaleString('en-IN')} · {p.confirmationStatus}
                          </span>
                          <span className="font-mono text-[#52605B]">
                            {new Date(p.recordedAt).toLocaleDateString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Entry Payment & UPI QR Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E7EBE5] space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display">
                  {paymentModalTab === 'qr' ? 'Receive Instant UPI Payment' : 'Record Payment Received'}
                </h3>
                <p className="text-xs text-[#52605B]">
                  {showPaymentModal.workDate} · {showPaymentModal.employerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPaymentModal(null);
                  setPaymentIdempotencyKey('');
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-[#F8F8F2] p-1 rounded-xl border border-[#E7EBE5]">
              <button
                type="button"
                onClick={() => setPaymentModalTab('qr')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  paymentModalTab === 'qr'
                    ? 'bg-white text-[#124C3B] shadow-xs'
                    : 'text-[#52605B] hover:text-[#124C3B]'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>UPI QR Code</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentModalTab('manual')}
                className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  paymentModalTab === 'manual'
                    ? 'bg-white text-[#124C3B] shadow-xs'
                    : 'text-[#52605B] hover:text-[#124C3B]'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Log Cash / UPI Entry</span>
              </button>
            </div>

            {paymentModalTab === 'qr' ? (
              <UpiQrPaymentPanel
                userId={user.id}
                defaultPayeeName={user.name}
                defaultAmount={showPaymentModal.balancePending}
                maxAmount={showPaymentModal.balancePending}
                defaultNote={`Wage ${showPaymentModal.workDate} ${showPaymentModal.employerName}`}
                onConfirmReceived={handleRecordUpiQrPayment}
                confirmSubmitting={paymentSubmitting}
              />
            ) : (
              <form onSubmit={handleRecordPayment} className="space-y-3.5">
                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">
                    Payment Amount Received (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={showPaymentModal.balancePending}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono font-bold text-[#124C3B]"
                    required
                  />
                  <span className="text-[11px] text-[#52605B] mt-1 block">
                    Current pending balance: ₹{showPaymentModal.balancePending}
                  </span>
                </div>

                <div>
                  <label className="text-xs font-medium text-[#202B28] block mb-1">Payment Method / Reference</label>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="e.g. UPI transfer or Cash payment on site"
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPaymentModal(null);
                      setPaymentIdempotencyKey('');
                    }}
                    className="px-4 py-2 text-xs font-medium text-[#52605B] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={paymentSubmitting}
                    className="px-5 py-2 bg-[#124C3B] hover:bg-[#0C362A] disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
                  >
                    {paymentSubmitting ? 'Recording...' : 'Confirm Payment'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Aggregate Pending Balance UPI QR Modal */}
      {showSummaryQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E7EBE5] space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display">
                  Collect Pending Balance via UPI QR
                </h3>
                <p className="text-xs text-[#52605B]">
                  Total Pending Across Work Diary: ₹{summary.totalPending.toLocaleString('en-IN')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSummaryQrModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <UpiQrPaymentPanel
              userId={user.id}
              defaultPayeeName={user.name}
              defaultAmount={summary.totalPending}
              maxAmount={summary.totalPending}
              defaultNote={`KaamSaathi Pending Wages (${summary.totalDaysWorked} days)`}
              subtitle="After your employer pays via this QR, record payments against the corresponding day entries in your Work Diary table."
            />
          </div>
        </div>
      )}
    </div>
  );
};
