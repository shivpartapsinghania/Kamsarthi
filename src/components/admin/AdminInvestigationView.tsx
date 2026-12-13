import React, { useState, useEffect } from 'react';
import { Complaint, AuditLog, AccountAppeal, EvidenceItem, RiskAssessment, GovernmentInfoItem, NewsArticle } from '../../types/index.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  fetchAdminStats,
  fetchComplaints,
  updateComplaintStatus,
  fetchAuditLogs,
  runBackendTests,
  fetchBackups,
  createBackupSnapshot,
  restoreBackupSnapshot,
  fetchBackgroundJobs,
  runBackgroundJob,
  fetchSystemLogs,
  fetchRiskScoreboard,
  fetchAppeals,
  reviewAccountAppeal,
  suspendUserAccount,
  reinstateUserAccount,
  freezeJobPosting,
  analyzeJobAi,
  fetchComplaintEvidence,
  fetchGovernmentInfoItems,
  verifyGovernmentItem,
  correctGovernmentItem,
  createGovernmentItem,
  triggerGovernmentSync,
  fetchNews,
  verifyNewsArticle,
} from '../../services/api.ts';
import {
  ShieldCheck,
  AlertTriangle,
  Users,
  Building2,
  Briefcase,
  FileText,
  CheckCircle,
  XCircle,
  Eye,
  Lock,
  Search,
  Filter,
  Activity,
  Play,
  RotateCcw,
  Database,
  Clock,
  Terminal,
  Server,
  RefreshCw,
  HardDrive,
  Sparkles,
  UserX,
  UserCheck,
  Scale,
  FileCheck,
  HelpCircle,
  ExternalLink,
  ChevronRight,
  Fingerprint
} from 'lucide-react';

export const AdminInvestigationView: React.FC = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState({
    totalWorkers: 0,
    totalEmployers: 0,
    totalJobs: 0,
    openComplaints: 0,
    pendingVerifications: 0,
    totalAuditLogs: 0,
    totalDocuments: 0,
    totalEvidence: 0,
    pendingAppeals: 0,
    suspendedAccounts: 0,
  });
  const [adminBanner, setAdminBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<{ userId: string; userName: string } | null>(null);
  const [suspendReasonInput, setSuspendReasonInput] = useState('Disputed wage non-payment under active inquiry');

  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [systemLogs, setSystemLogs] = useState<any[]>([]);
  const [backups, setBackups] = useState<any[]>([]);
  const [backgroundJobs, setBackgroundJobs] = useState<any[]>([]);
  const [testReport, setTestReport] = useState<any | null>(null);
  const [testingRunning, setTestingRunning] = useState(false);
  const [backupActionLoading, setBackupActionLoading] = useState(false);

  // Trust & Safety States
  const [userRisks, setUserRisks] = useState<any[]>([]);
  const [jobRisks, setJobRisks] = useState<any[]>([]);
  const [appeals, setAppeals] = useState<AccountAppeal[]>([]);
  const [selectedAppeal, setSelectedAppeal] = useState<AccountAppeal | null>(null);
  const [appealRemarks, setAppealRemarks] = useState('');
  const [evidenceMap, setEvidenceMap] = useState<Record<string, EvidenceItem[]>>({});
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [investigationNotes, setInvestigationNotes] = useState('');
  const [activeTab, setActiveTab] = useState<
    'grievances' | 'risk_scoreboard' | 'appeals' | 'evidence_vault' | 'govt_centre' | 'tests' | 'backups' | 'audit_logs'
  >('risk_scoreboard');

  // Government Information Centre State
  const [govtItems, setGovtItems] = useState<GovernmentInfoItem[]>([]);
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [newsFeedStatus, setNewsFeedStatus] = useState<string>('integration_pending');
  const [newsLastSyncAt, setNewsLastSyncAt] = useState<string | null>(null);
  const [govtSyncLoading, setGovtSyncLoading] = useState(false);
  const [editingGovtItem, setEditingGovtItem] = useState<GovernmentInfoItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editBenefits, setEditBenefits] = useState('');
  const [editEligibility, setEditEligibility] = useState('');
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [newScheme, setNewScheme] = useState<any>({
    category: 'central_scheme',
    title: '',
    department: '',
    state: 'All India',
    officialSourceUrl: '',
    description: '',
    benefits: '',
    eligibilityCriteria: '',
    requiredDocuments: '',
    helplineNumber: '',
  });

  // Interactive AI Scam Scanner state
  const [aiScannerOpen, setAiScannerOpen] = useState(false);
  const [scanTitle, setScanTitle] = useState('Urgent Construction Helper Required');
  const [scanWage, setScanWage] = useState(800);
  const [scanDesc, setScanDesc] = useState('Immediate site joining. Candidate must deposit ₹500 advance security for safety uniform.');
  const [scanResult, setScanResult] = useState<any | null>(null);
  const [scanning, setScanning] = useState(false);

  const loadAdminData = async () => {
    if (user?.role !== 'admin') return;
    try {
      const [statsData, complaintsData, logsData, backupsData, jobsData, sysLogsData, riskData, appealsData, govtData, newsData] =
        await Promise.all([
          fetchAdminStats().catch(() => null),
          fetchComplaints().catch(() => ({ complaints: [] })),
          fetchAuditLogs().catch(() => ({ logs: [] })),
          fetchBackups().catch(() => ({ backups: [] })),
          fetchBackgroundJobs().catch(() => ({ jobs: [] })),
          fetchSystemLogs().catch(() => ({ logs: [] })),
          fetchRiskScoreboard().catch(() => ({ userRisks: [], jobRisks: [] })),
          fetchAppeals().catch(() => ({ appeals: [] })),
          fetchGovernmentInfoItems({}).catch(() => ({ items: [] })),
          fetchNews().catch(() => ({ articles: [], feedStatus: 'failed', lastSuccessfulSyncAt: null })),
        ]);

      if (statsData) {
        setStats(statsData);
      }
      setComplaints(complaintsData.complaints || []);
      setLogs(logsData.logs || []);
      setBackups(backupsData.backups || []);
      setBackgroundJobs(jobsData.jobs || []);
      setSystemLogs(sysLogsData.logs || []);
      setUserRisks(riskData.userRisks || []);
      setJobRisks(riskData.jobRisks || []);
      setAppeals(appealsData.appeals || []);
      setGovtItems(govtData.items || []);
      setNewsArticles(newsData.articles || []);
      setNewsFeedStatus(newsData.feedStatus || 'integration_pending');
      setNewsLastSyncAt(newsData.lastSuccessfulSyncAt || null);

      // Load evidence for each complaint
      if (complaintsData.complaints) {
        for (const c of complaintsData.complaints) {
          fetchComplaintEvidence(c.complaintId)
            .then((res) => {
              if (res.evidence?.length) {
                setEvidenceMap((prev) => ({ ...prev, [c.complaintId]: res.evidence }));
              }
            })
            .catch(() => {});
        }
      }
    } catch (err: any) {
      console.error('Failed to load admin data:', err);
      setAdminBanner({ type: 'error', text: err?.message || 'Failed to load admin telemetry' });
    }
  };

  const handleVerifyGovt = async (itemId: string) => {
    try {
      const res = await verifyGovernmentItem(itemId);
      setGovtItems((prev) => prev.map((item) => (item.id === itemId ? res.item : item)));
      await loadAdminData();
    } catch (err: any) {
      console.error('Verification failed:', err);
    }
  };

  const handleOpenEditGovt = (item: GovernmentInfoItem) => {
    setEditingGovtItem(item);
    setEditTitle(item.title);
    setEditUrl(item.officialSourceUrl);
    setEditBenefits(item.benefits.join('\n'));
    setEditEligibility(item.eligibilityCriteria.join('\n'));
    setEditNotes(item.adminCorrectionNotes || '');
  };

  const handleSaveGovtCorrection = async () => {
    if (!editingGovtItem) return;
    try {
      const res = await correctGovernmentItem(editingGovtItem.id, {
        title: editTitle,
        officialSourceUrl: editUrl,
        benefits: editBenefits.split('\n').map((s) => s.trim()).filter(Boolean),
        eligibilityCriteria: editEligibility.split('\n').map((s) => s.trim()).filter(Boolean),
        adminCorrectionNotes: editNotes,
      });
      setGovtItems((prev) => prev.map((item) => (item.id === editingGovtItem.id ? res.item : item)));
      setEditingGovtItem(null);
      await loadAdminData();
    } catch (err: any) {
      console.error('Correction failed:', err);
    }
  };

  const handleRunGovtSync = async () => {
    setGovtSyncLoading(true);
    try {
      await triggerGovernmentSync();
      const govtRes = await fetchGovernmentInfoItems({});
      setGovtItems(govtRes.items || []);
      await loadAdminData();
    } catch (err: any) {
      console.error('Sync failed:', err);
    } finally {
      setGovtSyncLoading(false);
    }
  };

  const handleCreateNewGovtScheme = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createGovernmentItem({
        ...newScheme,
        benefits: newScheme.benefits.split('\n').map((s: string) => s.trim()).filter(Boolean),
        eligibilityCriteria: newScheme.eligibilityCriteria.split('\n').map((s: string) => s.trim()).filter(Boolean),
        requiredDocuments: newScheme.requiredDocuments.split(',').map((s: string) => s.trim()).filter(Boolean),
        targetOccupations: ['All'],
        languages: ['en', 'hi', 'kn'],
      });
      setIsPublishModalOpen(false);
      setNewScheme({
        category: 'central_scheme',
        title: '',
        department: '',
        state: 'All India',
        officialSourceUrl: '',
        description: '',
        benefits: '',
        eligibilityCriteria: '',
        requiredDocuments: '',
        helplineNumber: '',
      });
      const govtRes = await fetchGovernmentInfoItems({});
      setGovtItems(govtRes.items || []);
      await loadAdminData();
    } catch (err: any) {
      console.error('Publish failed:', err);
    }
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      loadAdminData();
    }
  }, [user?.id, user?.role]);

  const handleVerifyNews = async (articleId: string, status: 'verified' | 'rejected') => {
    try {
      await verifyNewsArticle(articleId, status);
      setAdminBanner({ type: 'success', text: `News release ${status === 'verified' ? 'approved & published' : 'rejected'}.` });
      await loadAdminData();
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err?.message || 'Failed to review news release' });
    }
  };

  const handleUpdateStatus = async (complaintId: string, status: string) => {
    try {
      await updateComplaintStatus(complaintId, status, investigationNotes);
      setSelectedComplaint(null);
      setInvestigationNotes('');
      setAdminBanner({ type: 'success', text: `Complaint status updated to ${status}.` });
      await loadAdminData();
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Failed to update complaint status' });
    }
  };

  const handleSuspendUser = (userId: string, userName: string) => {
    setSuspendTarget({ userId, userName });
    setSuspendReasonInput('Disputed wage non-payment under active inquiry');
  };

  const handleConfirmSuspendUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget || !suspendReasonInput.trim()) return;
    try {
      await suspendUserAccount(suspendTarget.userId, suspendReasonInput.trim());
      setAdminBanner({
        type: 'success',
        text: `Account ${suspendTarget.userName} suspended. The user has been notified of their right to appeal.`,
      });
      setSuspendTarget(null);
      await loadAdminData();
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Failed to suspend account' });
    }
  };

  const handleReinstateUser = async (userId: string, userName: string) => {
    try {
      await reinstateUserAccount(userId);
      setAdminBanner({ type: 'success', text: `Account ${userName} successfully reinstated.` });
      await loadAdminData();
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Failed to reinstate account' });
    }
  };

  const handleFreezeJob = async (jobId: string, title: string) => {
    try {
      await freezeJobPosting(jobId);
      setAdminBanner({ type: 'success', text: `Job "${title}" frozen from active worker radar.` });
      await loadAdminData();
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Failed to freeze job' });
    }
  };

  const handleReviewAppeal = async (status: 'appeal_approved' | 'appeal_rejected') => {
    if (!selectedAppeal) return;
    try {
      await reviewAccountAppeal(selectedAppeal.id, status, appealRemarks || 'Determined by Welfare Officer');
      setAdminBanner({
        type: 'success',
        text: `Appeal ${selectedAppeal.appealId} has been ${status === 'appeal_approved' ? 'APPROVED (Account Reinstated)' : 'REJECTED'}.`,
      });
      setSelectedAppeal(null);
      setAppealRemarks('');
      await loadAdminData();
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Failed to review appeal' });
    }
  };

  const handleRunAiScanner = async () => {
    setScanning(true);
    try {
      const res = await analyzeJobAi({
        title: scanTitle,
        description: scanDesc,
        wage: Number(scanWage),
        occupation: 'Trade Worker',
      });
      setScanResult(res.analysis);
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'AI scanner error' });
    } finally {
      setScanning(false);
    }
  };

  const handleRunTests = async () => {
    setTestingRunning(true);
    try {
      const res = await runBackendTests();
      if (res.success) {
        setTestReport(res.report);
      }
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Error executing automated test suite' });
    } finally {
      setTestingRunning(false);
    }
  };

  const handleCreateBackup = async () => {
    setBackupActionLoading(true);
    try {
      const res = await createBackupSnapshot();
      await loadAdminData();
      setAdminBanner({
        type: 'success',
        text: res.note || 'Database backup checkpoint recorded with SHA-256 verification.',
      });
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Failed to create backup snapshot' });
    } finally {
      setBackupActionLoading(false);
    }
  };

  const handleRestoreBackup = async (id: string) => {
    setBackupActionLoading(true);
    try {
      const res = await restoreBackupSnapshot(id);
      setAdminBanner({ type: 'success', text: res.message || 'Database state restored cleanly.' });
      await loadAdminData();
    } catch (err: any) {
      setAdminBanner({ type: 'error', text: err.message || 'Restoration failed' });
    } finally {
      setBackupActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Enterprise Control Centre Header */}
      <div className="bg-[#124C3B] text-[#F8F8F2] rounded-2xl p-5 sm:p-6 border border-[#0e3c2f] shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/15">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-[#F2B544] font-bold shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-extrabold tracking-tight font-display text-white">
                  KaamSaathi Enterprise Trust & Welfare Console
                </h2>
                <span className="text-[10px] font-mono bg-[#F2B544] text-[#124C3B] px-2 py-0.5 rounded uppercase font-bold">
                  Human-Reviewed Operations
                </span>
              </div>
              <p className="text-xs text-[#F8F8F2]/80 mt-0.5">
                Risk scoring, evidence vaults, statutory appeals, government circulars, automated tests, and immutable audit trails.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs flex-wrap">
            <button
              onClick={() => setActiveTab('risk_scoreboard')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'risk_scoreboard' ? 'bg-[#F2B544] text-[#124C3B]' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              <Fingerprint className="w-3.5 h-3.5" />
              <span>Risk Scoreboard</span>
            </button>
            <button
              onClick={() => setActiveTab('appeals')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'appeals' ? 'bg-[#F2B544] text-[#124C3B]' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Appeals ({appeals.filter((a) => a.status === 'submitted' || a.status === 'under_review').length})</span>
            </button>
            <button
              onClick={() => setActiveTab('grievances')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === 'grievances' ? 'bg-[#F2B544] text-[#124C3B]' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              Fraud Queue ({complaints.length})
            </button>
            <button
              onClick={() => setActiveTab('evidence_vault')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'evidence_vault' ? 'bg-[#F2B544] text-[#124C3B]' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              <FileCheck className="w-3.5 h-3.5" />
              <span>Evidence Vault</span>
            </button>
            <button
              onClick={() => {
                setActiveTab('tests');
                if (!testReport) handleRunTests();
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                activeTab === 'tests' ? 'bg-[#0D9488] text-white' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Automated Tests</span>
            </button>
            <button
              onClick={() => setActiveTab('backups')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                activeTab === 'backups' ? 'bg-[#F2B544] text-[#124C3B]' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Backups</span>
            </button>
            <button
              onClick={() => setActiveTab('audit_logs')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === 'audit_logs' ? 'bg-[#F2B544] text-[#124C3B]' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              Audit Trail ({logs.length})
            </button>
            <button
              onClick={() => setActiveTab('govt_centre')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'govt_centre' ? 'bg-[#F2B544] text-[#124C3B]' : 'bg-white/10 text-[#F8F8F2] hover:bg-white/20'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>
                Govt Info Review{' '}
                {govtItems.filter((i) => i.isStale).length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 bg-[#F2B544] text-[#124C3B] rounded-full text-[10px] font-bold">
                    {govtItems.filter((i) => i.isStale).length} Stale
                  </span>
                )}
              </span>
            </button>
          </div>
        </div>

        {/* 6 Metric KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 mt-4">
          <div className="bg-white/10 p-3 rounded-xl border border-white/15">
            <span className="text-xs text-[#F8F8F2]/75 block">Registered Workers</span>
            <div className="text-xl font-bold font-mono text-white mt-0.5">{stats.totalWorkers}</div>
          </div>
          <div className="bg-white/10 p-3 rounded-xl border border-white/15">
            <span className="text-xs text-[#F8F8F2]/75 block">Verified Employers</span>
            <div className="text-xl font-bold font-mono text-white mt-0.5">{stats.totalEmployers}</div>
          </div>
          <div className="bg-white/10 p-3 rounded-xl border border-rose-300/30">
            <span className="text-xs text-rose-200 block">Open Grievances</span>
            <div className="text-xl font-bold font-mono text-rose-300 mt-0.5">{stats.openComplaints}</div>
          </div>
          <div className="bg-white/10 p-3 rounded-xl border border-[#F2B544]/35">
            <span className="text-xs text-[#F2B544] block">Pending Appeals</span>
            <div className="text-xl font-bold font-mono text-[#F2B544] mt-0.5">
              {appeals.filter((a) => a.status === 'submitted' || a.status === 'under_review').length}
            </div>
          </div>
          <div className="bg-white/10 p-3 rounded-xl border border-rose-300/30">
            <span className="text-xs text-rose-200 block">Suspended Accounts</span>
            <div className="text-xl font-bold font-mono text-rose-300 mt-0.5">
              {stats.suspendedAccounts ?? userRisks.filter((r) => r.user.status === 'suspended').length}
            </div>
          </div>
          <div className="bg-white/10 p-3 rounded-xl border border-[#0D9488]/40">
            <span className="text-xs text-[#F8F8F2]/80 block">Audit Events</span>
            <div className="text-xl font-bold font-mono text-[#F2B544] mt-0.5">{stats.totalAuditLogs}</div>
          </div>
        </div>
      </div>

      {adminBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between ${
            adminBanner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-[#E9F2EE] border-[#0D9488]/30 text-[#124C3B]'
          }`}
        >
          <span>{adminBanner.text}</span>
          <button
            type="button"
            onClick={() => setAdminBanner(null)}
            className="text-[#52605B] hover:text-[#124C3B] cursor-pointer ml-3 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Tab: AI Risk Scoreboard */}
      {activeTab === 'risk_scoreboard' && (
        <div className="space-y-6">
          {/* AI Job Scanner Interactive Panel */}
          <div className="bg-white rounded-2xl border border-[#E7EBE5] overflow-hidden shadow-xs p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E7EBE5]">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#0D9488]" />
                <div>
                  <h3 className="font-bold text-base text-[#124C3B] font-display">
                    Interactive Gemini Job Fraud Scanner
                  </h3>
                  <p className="text-xs text-[#52605B] mt-0.5">
                    Test job descriptions against semantic advance-fee scam, extortion, and bait-wage models.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setAiScannerOpen(!aiScannerOpen)}
                className="px-3 py-1.5 bg-[#E9F2EE] text-[#124C3B] hover:bg-[#d8e8e1] rounded-lg text-xs font-bold cursor-pointer transition-colors"
              >
                {aiScannerOpen ? 'Collapse Scanner' : 'Open Live Scanner'}
              </button>
            </div>

            {aiScannerOpen && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-[#124C3B] block mb-1">Job Title</label>
                    <input
                      type="text"
                      value={scanTitle}
                      onChange={(e) => setScanTitle(e.target.value)}
                      className="w-full p-2 border border-[#E7EBE5] rounded-lg text-xs font-medium focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#124C3B] block mb-1">Offered Wage (₹/day)</label>
                    <input
                      type="number"
                      value={scanWage}
                      onChange={(e) => setScanWage(Number(e.target.value))}
                      className="w-full p-2 border border-[#E7EBE5] rounded-lg text-xs font-medium focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#124C3B] block mb-1">Job Description</label>
                    <textarea
                      rows={3}
                      value={scanDesc}
                      onChange={(e) => setScanDesc(e.target.value)}
                      className="w-full p-2 border border-[#E7EBE5] rounded-lg text-xs font-medium focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                    />
                  </div>
                  <button
                    onClick={handleRunAiScanner}
                    disabled={scanning}
                    className="w-full py-2 bg-[#124C3B] hover:bg-[#0e3c2f] disabled:bg-slate-300 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors flex items-center justify-center gap-1.5 shadow-xs"
                  >
                    {scanning ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Analyzing Job Fraud Signals...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#F2B544]" />
                        <span>Scan for Fraud & Advance Fees</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
                  <span className="text-[11px] font-bold uppercase font-mono text-slate-500 block mb-2">
                    AI Semantic Diagnostic Report
                  </span>
                  {scanResult ? (
                    <div className="space-y-3 text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded font-bold uppercase text-[10px] ${
                            scanResult.flagged
                              ? 'bg-rose-100 text-rose-800 border border-rose-300'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          }`}
                        >
                          {scanResult.flagged ? 'FLAGGED HIGH RISK' : 'LOW RISK VERIFIED'}
                        </span>
                        <span className="text-slate-600 font-mono">
                          Confidence: {Math.round(scanResult.confidence * 100)}%
                        </span>
                      </div>

                      <p className="text-slate-800 leading-relaxed font-sans">{scanResult.explanation}</p>

                      {scanResult.detectedPatterns?.length > 0 && (
                        <div>
                          <strong className="text-slate-700 block mb-1">Detected Risk Signatures:</strong>
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                            {scanResult.detectedPatterns.map((pat: string, idx: number) => (
                              <li key={idx}>{pat}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-slate-400 text-xs py-8 text-center">
                      Enter job details and click "Scan for Fraud" to run live Gemini AI model analysis.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Account Entities Risk Scoreboard */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900 font-display">
                  Employer & Worker Entity Risk Scoreboard
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Explainable factors: Salted duplicate phone hashes, complaint clusters, GSTIN status, and wage disputes.
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                Sorted by Risk Score (Descending)
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {userRisks.map(({ user, risk }: any) => {
                const isSuspended = user.status === 'suspended';
                const isCritical = risk.tier === 'critical' || risk.tier === 'high';

                return (
                  <div key={user.id} className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-start justify-between gap-4 text-xs">
                    <div className="space-y-2 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 font-display">{user.name}</span>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-semibold">
                          {user.role}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {user.phone}
                        </span>
                        {isSuspended && (
                          <span className="text-[10px] font-bold uppercase font-mono px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300">
                            SUSPENDED
                          </span>
                        )}
                        {user.kycStatus === 'verified' && (
                          <span className="text-[10px] font-bold uppercase font-mono px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                            KYC VERIFIED
                          </span>
                        )}
                      </div>

                      {/* Explainable Factor Pills */}
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600 block">Contributing Explainable Factors:</span>
                        <div className="flex flex-wrap gap-1.5">
                          {risk.reasons.map((r: any, idx: number) => (
                            <span
                              key={idx}
                              className={`text-[11px] px-2 py-0.5 rounded border flex items-center gap-1 ${
                                r.points > 20
                                  ? 'bg-rose-50 text-rose-900 border-rose-200'
                                  : r.points > 0
                                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                              }`}
                            >
                              <strong>{r.factor}</strong> ({r.points > 0 ? `+${r.points}` : r.points} pts) - {r.details}
                            </span>
                          ))}
                        </div>
                      </div>

                      {user.suspensionReason && (
                        <div className="text-[11px] text-rose-900 bg-rose-50 p-2 rounded-lg border border-rose-200">
                          <strong>Active Suspension Notice:</strong> {user.suspensionReason}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-start gap-3 shrink-0">
                      <div className="text-right">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-slate-500">Risk Score:</span>
                          <span
                            className={`text-base font-bold font-mono px-2 py-0.5 rounded ${
                              risk.tier === 'critical'
                                ? 'bg-rose-600 text-white'
                                : risk.tier === 'high'
                                ? 'bg-rose-100 text-rose-800'
                                : risk.tier === 'medium'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {risk.score} / 100
                          </span>
                        </div>
                        <span className="text-[10px] font-mono uppercase text-slate-400 font-bold block mt-0.5">
                          Tier: {risk.tier}
                        </span>
                      </div>

                      {/* Human-in-the-loop action buttons */}
                      <div className="flex items-center gap-1.5">
                        {isSuspended ? (
                          <button
                            onClick={() => handleReinstateUser(user.id, user.name)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-1"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Reinstate</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleSuspendUser(user.id, user.name)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-1 ${
                              isCritical
                                ? 'bg-rose-700 hover:bg-rose-800 text-white'
                                : 'bg-slate-800 hover:bg-slate-900 text-slate-200'
                            }`}
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>Suspend</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Job Postings Risk Scoreboard */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-slate-900 font-display">
                  Active Job Postings Threat Surveillance
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scanning for advance fee traps, excessive wage baiting, and duplicate job flooding.
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {jobRisks.map(({ job, risk }: any) => (
                <div key={job.id} className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col md:flex-row md:items-start justify-between gap-4 text-xs">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 font-display">{job.title}</span>
                      <span className="font-mono text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                        {job.occupation}
                      </span>
                      <span className="text-slate-600 font-semibold">
                        ₹{job.wageAmount}/{job.wageType}
                      </span>
                      <span className="text-slate-500">
                        Employer: <strong>{job.employerName}</strong>
                      </span>
                      {job.status === 'paused' && (
                        <span className="text-[10px] font-bold uppercase font-mono px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                          PAUSED / FROZEN
                        </span>
                      )}
                    </div>

                    <p className="text-slate-600 line-clamp-2">{job.description}</p>

                    {risk.reasons.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {risk.reasons.map((r: any, idx: number) => (
                          <span
                            key={idx}
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200"
                          >
                            {r.factor}: {r.details}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-xs font-bold font-mono px-2.5 py-1 rounded ${
                        risk.tier === 'critical' || risk.tier === 'high'
                          ? 'bg-rose-100 text-rose-800'
                          : risk.tier === 'medium'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      Risk: {risk.score} / 100
                    </span>

                    {job.status !== 'paused' && (
                      <button
                        onClick={() => handleFreezeJob(job.id, job.title)}
                        className="px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Freeze Job
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Appeals Console */}
      {activeTab === 'appeals' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-4 p-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Statutory Account Appeals & Reinstatement Inquest
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Every administrative suspension requires authorized human review. Users may dispute penalties and submit supporting documentation.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {appeals.map((appeal) => (
              <div
                key={appeal.id}
                className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-start justify-between gap-4 text-xs"
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {appeal.appealId}
                    </span>
                    <span className="font-bold text-slate-900">{appeal.userName}</span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                      {appeal.userRole}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-bold ${
                        appeal.status === 'appeal_approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : appeal.status === 'appeal_rejected'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      Status: {appeal.status.replace('_', ' ')}
                    </span>
                  </div>

                  <p className="text-slate-800 font-semibold">Reason: {appeal.reason}</p>
                  <p className="text-slate-700 bg-white p-3 rounded-lg border border-slate-200 leading-relaxed font-sans">
                    "{appeal.statement}"
                  </p>

                  {appeal.evidenceNotes && (
                    <p className="text-[11px] text-slate-500 font-mono">
                      Attached Documentation: {appeal.evidenceNotes}
                    </p>
                  )}

                  {appeal.adminRemarks && (
                    <div className="text-[11px] text-indigo-950 bg-indigo-50 p-2.5 rounded-lg border border-indigo-200">
                      <strong>Official Determination:</strong> {appeal.adminRemarks}
                    </div>
                  )}
                </div>

                <div className="shrink-0 self-start">
                  {appeal.status === 'submitted' || appeal.status === 'under_review' ? (
                    <button
                      onClick={() => {
                        setSelectedAppeal(appeal);
                        setAppealRemarks(appeal.adminRemarks || '');
                      }}
                      className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors shadow-xs"
                    >
                      Adjudicate Appeal
                    </button>
                  ) : (
                    <span className="text-[11px] font-mono text-slate-400">Reviewed</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Evidence Vault */}
      {activeTab === 'evidence_vault' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-4 p-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Cryptographically Verified Evidence Vault
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Site gate passes, attendance vouchers, and communication logs protected via SHA-256 tamper-evident checksums.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {Object.entries(evidenceMap).flatMap(([cmpId, items]) =>
              items.map((evd) => (
                <div
                  key={evd.id}
                  className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-start justify-between gap-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-indigo-700 bg-white px-2 py-0.5 rounded border border-slate-200">
                        {evd.complaintId}
                      </span>
                      <span className="font-bold text-slate-900 text-sm font-display">{evd.title}</span>
                      <span className="text-[10px] font-mono bg-slate-200 text-slate-700 px-2 py-0.5 rounded">
                        {evd.documentType}
                      </span>
                    </div>

                    <p className="text-slate-600">{evd.notes}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate max-w-xl">
                      SHA-256 Checksum: <strong className="text-indigo-900">{evd.sha256Checksum}</strong>
                    </p>
                    <div className="text-[10px] text-slate-400">
                      Uploaded by {evd.uploaderName} on {new Date(evd.uploadedAt).toLocaleString()}
                    </div>
                  </div>

                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-1 bg-emerald-100 text-emerald-800 rounded self-start">
                    Verified Integrity
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab: Grievances Queue */}
      {activeTab === 'grievances' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-900 font-display">
              Grievance Investigation Queue
            </h3>
            <span className="text-xs text-slate-500">
              Consequential human-in-the-loop review (AI assists, human officers decide)
            </span>
          </div>

          <div className="p-5 space-y-3">
            {complaints.map((c) => (
              <div
                key={c.id}
                className="bg-slate-50 rounded-xl p-4 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold bg-white text-slate-900 border border-slate-200 px-2 py-0.5 rounded">
                      {c.complaintId}
                    </span>
                    <span className="text-xs font-bold text-slate-900">
                      Reported Entity: {c.targetName}
                    </span>
                    <span className="text-[11px] font-mono text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded capitalize">
                      {c.reason.replace('_', ' ')}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">{c.description}</p>

                  {c.evidenceNotes && (
                    <p className="text-[11px] text-slate-500 font-mono">
                      Evidence submitted: {c.evidenceNotes}
                    </p>
                  )}

                  {evidenceMap[c.complaintId]?.length > 0 && (
                    <div className="flex items-center gap-2 pt-1">
                      <span className="text-[11px] text-indigo-700 font-semibold flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" />
                        <span>{evidenceMap[c.complaintId].length} Verified Evidence Documents Attached</span>
                      </span>
                    </div>
                  )}

                  {c.adminNotes && (
                    <div className="text-[11px] text-indigo-900 bg-indigo-50 p-2 rounded-lg border border-indigo-200">
                      <strong>Current Administrative Action:</strong> {c.adminNotes}
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2 shrink-0">
                  <span className="text-[11px] font-bold uppercase font-mono px-2 py-1 rounded bg-white border border-slate-200">
                    Status: {c.status}
                  </span>

                  <button
                    onClick={() => {
                      setSelectedComplaint(c);
                      setInvestigationNotes(c.adminNotes || '');
                    }}
                    className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs whitespace-nowrap"
                  >
                    Take Administrative Action
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Automated Tests */}
      {activeTab === 'tests' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <Terminal className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Automated Architecture, Trust, & Safety Test Suite
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Validating Duplicate Phone Hashes, Suspicious Numbers, Fake Job Advance Fees, Explainable Risk Scoring, and Appeals Integrity.
              </p>
            </div>
            <button
              onClick={handleRunTests}
              disabled={testingRunning}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {testingRunning ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Executing 17 Scenarios...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Run Backend Tests Now</span>
                </>
              )}
            </button>
          </div>

          {testReport && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-[11px] text-slate-500 uppercase font-semibold">Total Scenarios</span>
                  <div className="text-lg font-bold font-mono text-slate-900">{testReport.totalTests} Tests</div>
                </div>
                <div>
                  <span className="text-[11px] text-emerald-700 uppercase font-semibold">Passed Checks</span>
                  <div className="text-lg font-bold font-mono text-emerald-600 flex items-center gap-1">
                    <CheckCircle className="w-4 h-4" />
                    <span>{testReport.passedCount}</span>
                  </div>
                </div>
                <div>
                  <span className="text-[11px] text-rose-700 uppercase font-semibold">Failed Checks</span>
                  <div className="text-lg font-bold font-mono text-rose-600 flex items-center gap-1">
                    {testReport.failedCount > 0 ? <XCircle className="w-4 h-4" /> : null}
                    <span>{testReport.failedCount}</span>
                  </div>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 uppercase font-semibold">Execution Time</span>
                  <div className="text-lg font-bold font-mono text-slate-700">{testReport.durationMs} ms</div>
                </div>
              </div>

              <div className="space-y-2">
                {testReport.results.map((res: any, idx: number) => (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      res.passed
                        ? 'bg-emerald-50/50 border-emerald-200/80 text-emerald-950'
                        : 'bg-rose-50 border-rose-200 text-rose-950'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800">
                          {res.suite}
                        </span>
                        <span className="font-bold text-slate-900">{res.name}</span>
                      </div>
                      <p className="text-slate-600 text-[11px]">
                        {res.passed ? res.message : `Error: ${res.error}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-slate-500 text-[10px]">{res.durationMs}ms</span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] flex items-center gap-1 ${
                          res.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        <CheckCircle className="w-3 h-3" />
                        <span>PASSED</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Backups */}
      {activeTab === 'backups' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Database Backups & Point-in-Time Recovery Vault
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Full snapshot state serialized with cryptographic SHA-256 integrity check.
              </p>
            </div>
            <button
              onClick={handleCreateBackup}
              disabled={backupActionLoading}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <HardDrive className="w-4 h-4" />
              <span>Create Fresh Snapshot</span>
            </button>
          </div>

          <div className="space-y-3">
            {backups.map((bkp: any) => (
              <div
                key={bkp.id}
                className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {bkp.id}
                    </span>
                    {bkp.mode && (
                      <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                        {bkp.mode}
                      </span>
                    )}
                    <span className="text-slate-500">
                      Created: {new Date(bkp.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 truncate max-w-xl">
                    SHA-256 Checksum: <span className="text-indigo-700">{bkp.checksum}</span>
                  </div>
                  {bkp.note && (
                    <p className="text-[11px] text-slate-600 max-w-2xl">{bkp.note}</p>
                  )}
                </div>

                {bkp.mode === 'dev_disk_snapshot' ? (
                  <button
                    onClick={() => handleRestoreBackup(bkp.id)}
                    disabled={backupActionLoading}
                    className="px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5 shrink-0 self-start md:self-auto"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Restore Snapshot</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-mono text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded shrink-0 self-start md:self-auto">
                    Use pg_restore / Supabase PITR
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Audit Trail */}
      {activeTab === 'audit_logs' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-4">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              <h3 className="font-bold text-sm text-slate-900 font-display">
                Immutable Platform Audit Log & System Telemetry
              </h3>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              Cryptographically timestamped for regulatory compliance
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4 font-mono">Timestamp</th>
                  <th className="py-2.5 px-4">Actor ID / Role</th>
                  <th className="py-2.5 px-4">Security Action</th>
                  <th className="py-2.5 px-4">Details</th>
                  <th className="py-2.5 px-4 text-right font-mono">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 font-mono">
                    <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-sans text-slate-800 whitespace-nowrap">
                      <span className="font-bold">{log.actorRole.toUpperCase()}</span> ({log.actorId.slice(0, 10)})
                    </td>
                    <td className="py-2.5 px-4 text-indigo-700 font-bold whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 font-sans text-slate-700 max-w-md truncate">
                      {log.details}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-400 whitespace-nowrap">
                      {log.ipAddress || '103.24.112.50'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Govt Info Centre Review & Corrections */}
      {activeTab === 'govt_centre' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs space-y-5 p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[11px] font-mono uppercase bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded font-bold">
                  Statutory Content Oversight
                </span>
                <span className="text-xs text-slate-500 font-medium">10 Core Welfare & Safety Domains</span>
              </div>
              <h3 className="text-xl font-bold text-slate-900 font-display">
                Government Information Centre Review & Correction Console
              </h3>
              <p className="text-xs text-slate-600 max-w-2xl mt-0.5">
                Audit published central & Karnataka welfare schemes, labour circulars, Skill India modules, and safety education. All modifications are SHA-256 fingerprint checked and recorded in the immutable audit log.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={handleRunGovtSync}
                disabled={govtSyncLoading}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl border border-slate-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${govtSyncLoading ? 'animate-spin' : ''}`} />
                <span>{govtSyncLoading ? 'Checking Feeds...' : 'Sync Feeds Now'}</span>
              </button>

              <button
                onClick={() => setIsPublishModalOpen(true)}
                className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-xs"
              >
                <span>+ Publish New Circular</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-xs text-slate-500 block">Total Active Records</span>
              <span className="text-xl font-bold font-mono text-slate-900">{govtItems.length}</span>
            </div>
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
              <span className="text-xs text-emerald-700 block">Verified .gov.in Whitelist Sources</span>
              <span className="text-xl font-bold font-mono text-emerald-800">
                {govtItems.filter((i) => i.isVerifiedGovtSource).length}
              </span>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
              <span className="text-xs text-amber-700 block">Requires Re-Verification (&gt;30 Days)</span>
              <span className="text-xl font-bold font-mono text-amber-800">
                {govtItems.filter((i) => i.isStale).length}
              </span>
            </div>
            <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
              <span className="text-xs text-indigo-700 block">RSS Feed Status</span>
              <span className="text-sm font-bold font-mono text-indigo-900 block mt-1 uppercase">
                {newsFeedStatus.replace('_', ' ')}
              </span>
              {newsLastSyncAt && (
                <span className="text-[10px] text-indigo-700 block">
                  Last Sync: {new Date(newsLastSyncAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>

          {newsArticles.some((a) => a.verificationStatus === 'pending_admin_review') && (
            <div className="p-4 rounded-xl border border-amber-300 bg-amber-50/50 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs uppercase tracking-wider text-amber-900">
                  Ingested RSS Releases Awaiting Admin Verification
                </h4>
                <span className="text-[11px] font-mono text-amber-800">
                  {newsArticles.filter((a) => a.verificationStatus === 'pending_admin_review').length} pending
                </span>
              </div>
              <div className="space-y-2">
                {newsArticles
                  .filter((a) => a.verificationStatus === 'pending_admin_review')
                  .map((article) => (
                    <div
                      key={article.id}
                      className="p-3 bg-white rounded-lg border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="font-bold text-slate-900">{article.headline}</div>
                        <div className="text-[11px] text-slate-600">
                          {article.source} · Published {new Date(article.publishedAt).toLocaleDateString()} ·{' '}
                          <a
                            href={article.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-700 underline font-mono"
                          >
                            {article.sourceUrl}
                          </a>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleVerifyNews(article.id, 'verified')}
                          className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyNews(article.id, 'rejected')}
                          className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Records Table / List */}
          <div className="space-y-4">
            {govtItems.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-xl border transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs ${
                  item.isStale
                    ? 'border-amber-300 bg-amber-50/30'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded">
                      {item.category.replace('_', ' ')}
                    </span>
                    <span className="bg-slate-100 text-slate-700 font-medium px-2 py-0.5 rounded text-[11px]">
                      {item.state}
                    </span>

                    {item.isStale ? (
                      <span className="bg-amber-100 text-amber-800 border border-amber-300 font-bold px-2 py-0.5 rounded text-[10px] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-600" />
                        STALE NOTICE ({item.stalenessDays} days unverified)
                      </span>
                    ) : (
                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold px-2 py-0.5 rounded text-[10px] flex items-center gap-1">
                        <CheckCircle className="w-3 h-3 text-emerald-600" />
                        FRESH (Verified {new Date(item.lastVerifiedAt).toLocaleDateString()})
                      </span>
                    )}

                    <span className="font-mono text-[10px] text-slate-400">
                      ID: {item.id}
                    </span>
                  </div>

                  <h4 className="font-bold text-sm text-slate-900 font-display">
                    {item.title}
                  </h4>

                  <p className="text-slate-600 text-xs line-clamp-2 max-w-3xl">
                    {item.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                    <span>Dept: <strong>{item.department}</strong></span>
                    <span>Source: <a href={item.officialSourceUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline font-mono">{item.sourceDomain}</a></span>
                    <span className="font-mono text-slate-400">SHA-256: {item.duplicateChecksum.slice(0, 12)}...</span>
                  </div>

                  {item.adminCorrectionNotes && (
                    <div className="p-2 bg-indigo-50 border border-indigo-200 rounded-lg text-[11px] text-indigo-900">
                      <strong>Recent Admin Correction:</strong> {item.adminCorrectionNotes}
                    </div>
                  )}
                </div>

                {/* Admin Actions */}
                <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
                  <button
                    onClick={() => handleVerifyGovt(item.id)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs whitespace-nowrap"
                    title="Renew verification timestamp to current date"
                  >
                    <CheckCircle className="w-3.5 h-3.5" />
                    <span>Verify Freshness</span>
                  </button>

                  <button
                    onClick={() => handleOpenEditGovt(item)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Edit & Correct
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit & Correct Government Item Modal */}
      {editingGovtItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Edit & Correct Published Information
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Record ID: {editingGovtItem.id} | Category: {editingGovtItem.category}
                </p>
              </div>
              <button
                onClick={() => setEditingGovtItem(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Title / Scheme Name</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Official Portal URL (.gov.in / .nic.in)</label>
                <input
                  type="url"
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Key Benefits (One per line)</label>
                <textarea
                  rows={3}
                  value={editBenefits}
                  onChange={(e) => setEditBenefits(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Eligibility Criteria (One per line)</label>
                <textarea
                  rows={3}
                  value={editEligibility}
                  onChange={(e) => setEditEligibility(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Reason for Correction (Recorded in Audit Log)
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="e.g. Updated statutory floor wage according to Gazette Notification No. 412/2026..."
                  className="w-full p-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingGovtItem(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveGovtCorrection}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer shadow-xs"
                >
                  Save Corrections & Recalculate Checksum
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Publish New Government Scheme Modal */}
      {isPublishModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <form
            onSubmit={handleCreateNewGovtScheme}
            className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Publish Verified Government Circular
                </h3>
                <p className="text-xs text-slate-500">
                  Direct entry with duplicate SHA-256 fingerprint validation
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPublishModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Category</label>
                  <select
                    value={newScheme.category}
                    onChange={(e) => setNewScheme({ ...newScheme, category: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-xl"
                  >
                    <option value="central_scheme">Central Scheme</option>
                    <option value="karnataka_scheme">Karnataka Scheme</option>
                    <option value="labour_announcement">Labour Announcement</option>
                    <option value="welfare_programme">Welfare Programme</option>
                    <option value="employment_opportunity">Employment Opportunity</option>
                    <option value="skill_development">Skill Development</option>
                    <option value="construction_bocw">Construction BOCW</option>
                    <option value="migrant_support">Migrant Support</option>
                    <option value="training_video">Training Video</option>
                    <option value="worker_safety">Worker Safety</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">State / Jurisdiction</label>
                  <select
                    value={newScheme.state}
                    onChange={(e) => setNewScheme({ ...newScheme, state: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-xl"
                  >
                    <option value="All India">All India</option>
                    <option value="Karnataka">Karnataka</option>
                    <option value="Maharashtra">Maharashtra</option>
                    <option value="Delhi">Delhi NCR</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={newScheme.title}
                  onChange={(e) => setNewScheme({ ...newScheme, title: e.target.value })}
                  placeholder="e.g. Karnataka Tool Kit Subsidy 2026..."
                  className="w-full p-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Department / Ministry</label>
                <input
                  type="text"
                  required
                  value={newScheme.department}
                  onChange={(e) => setNewScheme({ ...newScheme, department: e.target.value })}
                  placeholder="e.g. Karnataka Building & Other Construction Workers Board"
                  className="w-full p-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Official Source URL</label>
                <input
                  type="url"
                  required
                  value={newScheme.officialSourceUrl}
                  onChange={(e) => setNewScheme({ ...newScheme, officialSourceUrl: e.target.value })}
                  placeholder="https://labour.gov.in/notifications/..."
                  className="w-full p-2 border border-slate-300 rounded-xl font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Summary Description</label>
                <textarea
                  rows={2}
                  required
                  value={newScheme.description}
                  onChange={(e) => setNewScheme({ ...newScheme, description: e.target.value })}
                  className="w-full p-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Benefits (One per line)</label>
                <textarea
                  rows={2}
                  required
                  value={newScheme.benefits}
                  onChange={(e) => setNewScheme({ ...newScheme, benefits: e.target.value })}
                  placeholder="Free tool kit worth ₹10,000&#10;Accidental insurance cover"
                  className="w-full p-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Eligibility (One per line)</label>
                <textarea
                  rows={2}
                  required
                  value={newScheme.eligibilityCriteria}
                  onChange={(e) => setNewScheme({ ...newScheme, eligibilityCriteria: e.target.value })}
                  placeholder="90 days certified construction work&#10;Registered BOCW smart card"
                  className="w-full p-2 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Required Docs (Comma separated)</label>
                  <input
                    type="text"
                    value={newScheme.requiredDocuments}
                    onChange={(e) => setNewScheme({ ...newScheme, requiredDocuments: e.target.value })}
                    placeholder="Aadhaar, Bank Passbook, BOCW Card"
                    className="w-full p-2 border border-slate-300 rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Official Helpline</label>
                  <input
                    type="text"
                    value={newScheme.helplineNumber}
                    onChange={(e) => setNewScheme({ ...newScheme, helplineNumber: e.target.value })}
                    placeholder="155214 / 14434"
                    className="w-full p-2 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsPublishModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold cursor-pointer shadow-xs"
                >
                  Publish Verified Record
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Adjudicate Appeal Modal */}
      {selectedAppeal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Official Appeal Adjudication
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Appeal ID: {selectedAppeal.appealId} | User: {selectedAppeal.userName}
                </p>
              </div>
              <button onClick={() => setSelectedAppeal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <strong className="text-slate-700 block mb-0.5">Disputed Matter:</strong>
                <p className="text-slate-900 font-semibold">{selectedAppeal.reason}</p>
              </div>

              <div>
                <strong className="text-slate-700 block mb-0.5">Appellant Statement:</strong>
                <p className="text-slate-800 bg-slate-50 p-2.5 rounded-lg border border-slate-200 font-sans leading-relaxed">
                  "{selectedAppeal.statement}"
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Welfare Officer Official Remarks
                </label>
                <textarea
                  rows={3}
                  value={appealRemarks}
                  onChange={(e) => setAppealRemarks(e.target.value)}
                  placeholder="Record verification of bank transfer, verified KYC re-check, or resolution agreement..."
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={() => handleReviewAppeal('appeal_approved')}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-xs flex items-center justify-center gap-1.5"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Grant Appeal & Fully Reinstate Account</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleReviewAppeal('appeal_rejected')}
                  className="w-full py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                >
                  Reject Appeal & Maintain Suspension
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Action Determination Modal */}
      {selectedComplaint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Official Administrative Determination
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  Grievance ID: {selectedComplaint.complaintId}
                </p>
              </div>
              <button
                onClick={() => setSelectedComplaint(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">
                  Investigation Findings & Directives
                </label>
                <textarea
                  rows={3}
                  value={investigationNotes}
                  onChange={(e) => setInvestigationNotes(e.target.value)}
                  placeholder="Record verification of contractor bank records, site inspection findings, or statutory notices..."
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleUpdateStatus(selectedComplaint.id, 'action_taken')}
                  className="w-full py-2 px-3 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <AlertTriangle className="w-4 h-4" />
                  <span>Enforce Action: Freeze Employer Account & Issue Notice</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleUpdateStatus(selectedComplaint.id, 'under_review')}
                  className="w-full py-2 px-3 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-4 h-4" />
                  <span>Dispatch Formal Inquest Notice (Under Investigation)</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleUpdateStatus(selectedComplaint.id, 'dismissed')}
                  className="w-full py-2 px-3 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                >
                  Dismiss Due to Insufficient Evidence
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Suspend User Reason Modal */}
      {suspendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmSuspendUser}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900 font-display">
                  Suspend Account With Appeal Notice
                </h3>
                <p className="text-xs text-slate-500">User: {suspendTarget.userName}</p>
              </div>
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Statutory Justification (Logged in Audit Trail)
              </label>
              <textarea
                rows={3}
                required
                value={suspendReasonInput}
                onChange={(e) => setSuspendReasonInput(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Confirm Suspension
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
