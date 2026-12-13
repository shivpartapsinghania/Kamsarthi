import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';
import {
  fetchWorkDiary,
  fetchJobs,
  fetchApplications,
  fetchGovernmentInfoItems,
  fetchLearningResources,
} from '../../services/api.ts';
import { JobApplication, JobPosting, GovernmentInfoItem, LearningResource, WorkDiaryEntry } from '../../types/index.ts';
import { SkeletonBlock, AnimatedCounter } from '../ui/MotionPrimitives.tsx';
import { SkillBridgePanel } from '../career/SkillBridgePanel.tsx';
import {
  MapPin,
  Mic,
  GraduationCap,
  ShieldAlert,
  ShieldCheck,
  Clock,
  ArrowRight,
  CalendarCheck,
  QrCode,
  Play,
  Award,
  FolderKanban,
  TrendingUp,
  Plus,
  Trash2,
} from 'lucide-react';

interface WorkerDashboardViewProps {
  onNavigateToTab: (tab: string) => void;
  onOpenVoiceAssistant: () => void;
  onOpenAuthModal: () => void;
  onOpenLearningCategory?: (category: string) => void;
}

export const WorkerDashboardView: React.FC<WorkerDashboardViewProps> = ({
  onNavigateToTab,
  onOpenVoiceAssistant,
  onOpenAuthModal,
  onOpenLearningCategory,
}) => {
  const { user, workerProfile } = useAuth();
  const { language } = useLanguage();
  const { unreadCount, setIsDrawerOpen } = useNotifications();

  const [loading, setLoading] = useState(true);
  const [diarySummary, setDiarySummary] = useState({
    totalDaysWorked: 0,
    totalEarned: 0,
    totalReceived: 0,
    totalPending: 0,
    employerConfirmedCount: 0,
    workerReportedCount: 0,
  });
  const [recentEntries, setRecentEntries] = useState<WorkDiaryEntry[]>([]);
  const [nearbyJobs, setNearbyJobs] = useState<JobPosting[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [schemes, setSchemes] = useState<GovernmentInfoItem[]>([]);
  const [learning, setLearning] = useState<LearningResource[]>([]);

  const savedJobIds = useMemo<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('kaamsaathi_saved_jobs') || '[]');
    } catch {
      return [];
    }
  }, []);

  const [portfolioItems, setPortfolioItems] = useState<Array<{ id: string; title: string; role: string; note: string }>>([]);
  const [newPortTitle, setNewPortTitle] = useState('');
  const [newPortRole, setNewPortRole] = useState('');
  const [newPortNote, setNewPortNote] = useState('');

  useEffect(() => {
    if (!user?.id) return;
    try {
      const saved = JSON.parse(localStorage.getItem(`kaamsaathi_portfolio_${user.id}`) || '[]');
      if (Array.isArray(saved)) setPortfolioItems(saved);
    } catch {
      setPortfolioItems([]);
    }
  }, [user?.id]);

  const handleAddPortfolio = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !newPortTitle.trim()) return;
    const next = [
      {
        id: `pf_${Date.now()}`,
        title: newPortTitle.trim().slice(0, 80),
        role: newPortRole.trim().slice(0, 60) || workerProfile?.occupation || 'Trade Work',
        note: newPortNote.trim().slice(0, 180) || 'Completed task highlight.',
      },
      ...portfolioItems,
    ].slice(0, 6);
    setPortfolioItems(next);
    localStorage.setItem(`kaamsaathi_portfolio_${user.id}`, JSON.stringify(next));
    setNewPortTitle('');
    setNewPortRole('');
    setNewPortNote('');
  };

  const handleDeletePortfolio = (id: string) => {
    if (!user?.id) return;
    const next = portfolioItems.filter((item) => item.id !== id);
    setPortfolioItems(next);
    localStorage.setItem(`kaamsaathi_portfolio_${user.id}`, JSON.stringify(next));
  };

  const completedLearningCount = useMemo(() => {
    if (!user?.id) return 0;
    try {
      const saved = JSON.parse(localStorage.getItem(`kaamsaathi_learning_progress_${user.id}`) || '{}');
      return Array.isArray(saved.completedIds) ? saved.completedIds.length : 0;
    } catch {
      return 0;
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    Promise.all([
      fetchWorkDiary().catch(() => ({
        entries: [],
        summary: {
          totalDaysWorked: 0,
          totalEarned: 0,
          totalReceived: 0,
          totalPending: 0,
          employerConfirmedCount: 0,
          workerReportedCount: 0,
        },
      })),
      fetchJobs({ radius: 25, workerId: user.id }).catch(() => ({ jobs: [] })),
      fetchApplications().catch(() => ({ applications: [] })),
      fetchGovernmentInfoItems({ state: user.state || undefined }).catch(() => ({ items: [] })),
      fetchLearningResources().catch(() => ({ resources: [] })),
    ])
      .then(([diaryData, jobsData, appsData, schemesData, learnData]) => {
        if (cancelled) return;
        setDiarySummary({
          totalDaysWorked: diaryData.summary.totalDaysWorked,
          totalEarned: diaryData.summary.totalEarned,
          totalReceived: diaryData.summary.totalReceived,
          totalPending: diaryData.summary.totalPending,
          employerConfirmedCount: diaryData.summary.employerConfirmedCount || 0,
          workerReportedCount: diaryData.summary.workerReportedCount || 0,
        });
        setRecentEntries((diaryData.entries || []).slice(0, 3));
        setNearbyJobs((jobsData.jobs || []).slice(0, 4));
        setApplications((appsData.applications || []).slice(0, 4));
        setSchemes((schemesData.items || []).slice(0, 3));
        setLearning((learnData.resources || []).slice(0, 3));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.state]);

  // Real profile completion calculation based on actual stored fields
  const profileChecks = [
    { label: 'Account setup', done: Boolean(user?.name && user?.city) },
    { label: 'Primary trade selected', done: Boolean(workerProfile?.occupation) },
    { label: 'Expected wage configured', done: Boolean(workerProfile?.expectedDailyWage) },
    { label: 'Skills added', done: Boolean(workerProfile?.skills && workerProfile.skills.length > 0) },
    { label: 'KYC verification', done: user?.kycStatus === 'verified' },
  ];
  const completionPct = Math.round((profileChecks.filter((c) => c.done).length / profileChecks.length) * 100);

  // Authentic milestones strictly derived from real stored progress
  const realMilestones = useMemo(() => {
    const items: string[] = [];
    if (user?.kycStatus === 'verified') items.push('KYC Verified');
    if ((diarySummary.employerConfirmedCount || 0) > 0) {
      items.push(`${diarySummary.employerConfirmedCount} Employer-Confirmed Workday(s)`);
    }
    if (completedLearningCount > 0) {
      items.push(`${completedLearningCount} Learning Module(s) Completed`);
    }
    if (diarySummary.totalDaysWorked > 0) {
      items.push(`${diarySummary.totalDaysWorked} Work Diary Log(s)`);
    }
    return items;
  }, [user?.kycStatus, diarySummary.employerConfirmedCount, diarySummary.totalDaysWorked, completedLearningCount]);

  if (!user) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-[#E7EBE5] text-center space-y-4">
        <h2 className="text-2xl font-extrabold text-[#202B28] font-display">
          KaamSaathi Identity &amp; Career Hub
        </h2>
        <p className="text-sm text-[#53615C] max-w-md mx-auto">
          Sign in to access your KaamSaathi Identity, Work Diary ledger, real job applications, Skill-to-Opportunity Bridge, and learning progress.
        </p>
        <button
          type="button"
          onClick={onOpenAuthModal}
          className="px-6 py-2.5 bg-[#124C3B] hover:bg-[#0C362A] text-white text-xs font-semibold rounded-xl cursor-pointer"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  const isKycVerified = user.kycStatus === 'verified';

  return (
    <div className="space-y-6 ks-animate-fade-up">
      {/* 1. KAAMSAATHI IDENTITY & QUICK ACTIONS HEADER */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border border-[#E7EBE5] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="text-xs text-[#53615C] flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#124C3B]">KaamSaathi Identity</span>
              <span aria-hidden="true">·</span>
              <span>{workerProfile?.occupation || 'Trade Profile Pending'}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#0D9488]" />
                {user.city}, {user.state}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#202B28] font-display tracking-tight">
                {language === 'hi'
                  ? `नमस्ते ${user.name}`
                  : language === 'kn'
                  ? `ನಮಸ್ಕಾರ ${user.name}`
                  : `Welcome, ${user.name}`}
              </h1>
              {isKycVerified ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#124C3B] bg-[#E9F2EE] border border-[#0D9488]/30 px-2.5 py-0.5 rounded-lg">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" />
                  KYC Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8A5A00] bg-[#FEF6E6] border border-[#F2B544]/40 px-2.5 py-0.5 rounded-lg">
                  <Clock className="w-3.5 h-3.5 text-[#B57A12]" />
                  Self-Reported · KYC {user.kycStatus || 'Pending'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 pt-1">
              <div className="w-48 bg-[#EFF0E8] h-2 rounded-full overflow-hidden">
                <div className="bg-[#0D9488] h-full rounded-full transition-all duration-500" style={{ width: `${completionPct}%` }} />
              </div>
              <span className="text-xs text-[#53615C] tabular-nums">
                Identity {completionPct}% complete
              </span>
            </div>
          </div>

          {/* Large Accessible Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateToTab('diary')}
              className="px-4 py-2.5 bg-[#124C3B] hover:bg-[#0C362A] text-white rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <CalendarCheck className="w-4 h-4 text-[#F2B544]" />
              <span>Record Attendance / UPI QR</span>
            </button>

            <button
              type="button"
              onClick={onOpenVoiceAssistant}
              className="px-4 py-2.5 bg-[#E9F2EE] hover:bg-[#DCEBE4] text-[#124C3B] rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Mic className="w-4 h-4 text-[#0D9488]" />
              <span>Ask KaamSaathi Dost</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToTab('guide')}
              className="px-4 py-2.5 bg-white hover:bg-[#F8F8F2] border border-[#E7EBE5] text-[#202B28] rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <GraduationCap className="w-4 h-4 text-[#124C3B]" />
              <span>AI Guide</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateToTab('safety')}
              className="px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>SOS · 14434</span>
            </button>
          </div>
        </div>

        {/* Structured KaamSaathi Identity Snapshot Strip */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-4 border-t border-[#E7EBE5] text-xs">
          <div className="bg-[#F8F8F2] rounded-xl p-3.5 border border-[#E7EBE5]">
            <span className="text-[11px] text-[#53615C] block">Listed Skills (Self-Reported)</span>
            <p className="font-semibold text-[#202B28] mt-1">
              {workerProfile?.skills && workerProfile.skills.length > 0
                ? workerProfile.skills.join(', ')
                : 'No specific skills added yet'}
            </p>
          </div>

          <div className="bg-[#F8F8F2] rounded-xl p-3.5 border border-[#E7EBE5]">
            <span className="text-[11px] text-[#53615C] block">Experience &amp; Availability</span>
            <p className="font-semibold text-[#202B28] mt-1 tabular-nums">
              {workerProfile?.experienceYears ?? 0} yrs · {workerProfile?.availability || 'Flexible'}
            </p>
          </div>

          <div className="bg-[#F8F8F2] rounded-xl p-3.5 border border-[#E7EBE5]">
            <span className="text-[11px] text-[#53615C] block">Work &amp; Trust History</span>
            <p className="font-semibold text-[#202B28] mt-1 tabular-nums">
              {diarySummary.employerConfirmedCount || 0} employer-confirmed · {diarySummary.workerReportedCount || 0} worker-reported
            </p>
          </div>

          <div className="bg-[#F8F8F2] rounded-xl p-3.5 border border-[#E7EBE5]">
            <span className="text-[11px] text-[#53615C] block">Verified &amp; Real Milestones</span>
            {realMilestones.length > 0 ? (
              <p className="font-semibold text-[#124C3B] mt-1 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
                <span className="truncate">{realMilestones[0]}</span>
              </p>
            ) : (
              <p className="text-[#53615C] mt-1">
                Complete lessons or log workdays to build real milestones
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 2. Authentic Financial & Activity KPI Strip (Real Backend Records Only) */}
      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SkeletonBlock className="h-28 rounded-2xl" />
          <SkeletonBlock className="h-28 rounded-2xl" />
          <SkeletonBlock className="h-28 rounded-2xl" />
          <SkeletonBlock className="h-28 rounded-2xl" />
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl p-5 border border-[#E7EBE5]">
            <span className="text-xs text-[#53615C] block">Total Recorded Earnings</span>
            <div className="text-2xl font-extrabold text-[#202B28] font-mono tabular-nums mt-1">
              ₹<AnimatedCounter target={diarySummary.totalEarned} />
            </div>
            <span className="text-xs text-[#0D9488] block mt-1 tabular-nums">
              {diarySummary.totalDaysWorked} work days logged
            </span>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-[#E7EBE5]">
            <span className="text-xs text-[#53615C] block">Pending Balance</span>
            <div className="text-2xl font-extrabold text-[#B57A12] font-mono tabular-nums mt-1">
              ₹<AnimatedCounter target={diarySummary.totalPending} />
            </div>
            <button
              type="button"
              onClick={() => onNavigateToTab('diary')}
              className="text-xs font-semibold text-[#124C3B] hover:underline mt-1 cursor-pointer flex items-center gap-1"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Collect via UPI QR</span>
            </button>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-[#E7EBE5]">
            <span className="text-xs text-[#53615C] block">Applications &amp; Saved Jobs</span>
            <div className="text-2xl font-extrabold text-[#202B28] font-mono tabular-nums mt-1">
              {applications.length} / {savedJobIds.length}
            </div>
            <button
              type="button"
              onClick={() => onNavigateToTab('jobs')}
              className="text-xs font-semibold text-[#0D9488] hover:underline mt-1 cursor-pointer"
            >
              Explore {nearbyJobs.length} nearby openings
            </button>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-[#E7EBE5]">
            <span className="text-xs text-[#53615C] block">Alerts &amp; Lessons Completed</span>
            <div className="text-2xl font-extrabold text-[#124C3B] font-mono tabular-nums mt-1">
              {unreadCount} alerts · {completedLearningCount}
            </div>
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              className="text-xs font-semibold text-[#124C3B] hover:underline mt-1 cursor-pointer"
            >
              Open notifications drawer
            </button>
          </div>
        </div>
      )}

      {/* 3. SKILL-TO-OPPORTUNITY BRIDGE & AI CAREER COMPANION */}
      <SkillBridgePanel
        onNavigateToTab={onNavigateToTab}
        onOpenLearningCategory={onOpenLearningCategory}
      />

      {/* 4. Main Two-Column Action Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Recommended Nearby Jobs + Job Applications */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base text-[#202B28] font-display">Recommended &amp; Nearby Jobs</h2>
                <p className="text-xs text-[#53615C]">Matched to your city, trade, and expected wage</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToTab('jobs')}
                className="text-xs font-semibold text-[#124C3B] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {nearbyJobs.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#53615C]">
                No jobs loaded yet. Open Find Jobs to search with your PIN code or location.
              </div>
            ) : (
              <div className="divide-y divide-[#E7EBE5]">
                {nearbyJobs.map((job) => (
                  <div key={job.id} className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#53615C] flex items-center gap-2">
                        <span className="font-semibold text-[#124C3B]">{job.occupation}</span>
                        <span>·</span>
                        <span className="truncate">{job.location.area}, {job.location.city}</span>
                        {job.isSampleListing && <span>· Sample Listing</span>}
                      </div>
                      <h3 className="font-bold text-sm text-[#202B28] truncate mt-0.5">{job.title}</h3>
                      <p className="text-xs text-[#53615C] truncate">{job.employerName}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono font-bold text-sm text-[#124C3B] tabular-nums">
                        ₹{job.wageAmount}/day
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateToTab('jobs')}
                        className="text-xs font-semibold text-[#0D9488] hover:underline cursor-pointer mt-0.5"
                      >
                        Inspect &amp; Apply
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base text-[#202B28] font-display">Recent Applications &amp; Work History</h2>
              <button
                type="button"
                onClick={() => onNavigateToTab('diary')}
                className="text-xs font-semibold text-[#124C3B] hover:underline cursor-pointer"
              >
                Full Work Diary →
              </button>
            </div>

            {applications.length === 0 && recentEntries.length === 0 ? (
              <p className="text-xs text-[#53615C] py-4">
                No recent applications or diary entries yet. Log your first workday or apply to an open job above.
              </p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {applications.map((app) => (
                  <div key={app.id} className="p-3 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#202B28] block">{app.jobTitle}</span>
                      <span className="text-[#53615C]">{app.employerName} · Applied {new Date(app.appliedAt).toLocaleDateString('en-IN')}</span>
                    </div>
                    <span className="font-mono font-bold uppercase text-[#124C3B]">{app.status}</span>
                  </div>
                ))}
                {recentEntries.map((entry) => (
                  <div key={entry.id} className="p-3 rounded-xl bg-white border border-[#E7EBE5] flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#202B28] block">{entry.employerName}</span>
                      <span className="text-[#53615C]">
                        {entry.workDate} · {entry.hoursWorked} hrs ·{' '}
                        {entry.status === 'employer_confirmed'
                          ? 'Employer-Confirmed'
                          : entry.status === 'disputed'
                          ? 'Disputed'
                          : 'Worker-Reported'}
                      </span>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <span className="font-bold text-[#202B28] block">₹{entry.totalEarned}</span>
                      <span className={entry.balancePending > 0 ? 'text-[#B57A12]' : 'text-[#0D9488]'}>
                        {entry.balancePending > 0 ? `Due ₹${entry.balancePending}` : 'Acknowledged'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Learning Progress & Government Schemes */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base text-[#202B28] font-display">KaamSaathi Learning Universe</h2>
              <button
                type="button"
                onClick={() => onNavigateToTab('learn')}
                className="text-xs font-semibold text-[#124C3B] hover:underline cursor-pointer"
              >
                Open Universe →
              </button>
            </div>
            <div className="space-y-2.5">
              {learning.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigateToTab('learn')}
                  className="w-full text-left p-3 rounded-xl bg-[#F8F8F2] hover:bg-[#EFF0E8] border border-[#E7EBE5] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] text-[#0D9488] font-semibold uppercase">{mod.category.replace('_', ' ')} · {mod.durationMinutes}m</span>
                    <p className="font-bold text-xs text-[#202B28] truncate mt-0.5">{mod.title}</p>
                  </div>
                  <Play className="w-4 h-4 text-[#124C3B] shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base text-[#202B28] font-display">Relevant Welfare Schemes</h2>
              <button
                type="button"
                onClick={() => onNavigateToTab('schemes')}
                className="text-xs font-semibold text-[#124C3B] hover:underline cursor-pointer"
              >
                View all →
              </button>
            </div>
            <div className="space-y-2.5">
              {schemes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateToTab('schemes')}
                  className="w-full text-left p-3 rounded-xl bg-white hover:bg-[#F8F8F2] border border-[#E7EBE5] space-y-1 cursor-pointer transition-colors"
                >
                  <div className="text-[11px] text-[#53615C]">{item.sourceDomain} · {item.state}</div>
                  <p className="font-bold text-xs text-[#202B28] line-clamp-1">{item.title}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 5. PORTFOLIO HIGHLIGHTS & GROWTH JOURNEY TIMELINE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Portfolio & Work Samples (Self-Reported) */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E7EBE5] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base text-[#202B28] font-display flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-[#0D9488]" />
                <span>Portfolio &amp; Work Highlights</span>
              </h2>
              <p className="text-xs text-[#53615C]">
                Add factual examples of past work (clearly labeled self-reported)
              </p>
            </div>
            <span className="text-[11px] text-[#8A5A00] font-semibold">Self-Reported</span>
          </div>

          <form onSubmit={handleAddPortfolio} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <input
              type="text"
              value={newPortTitle}
              onChange={(e) => setNewPortTitle(e.target.value)}
              placeholder="Project or task (e.g., 3-Phase DB Wiring)"
              className="px-3 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
              required
            />
            <input
              type="text"
              value={newPortRole}
              onChange={(e) => setNewPortRole(e.target.value)}
              placeholder="Role / Trade (optional)"
              className="px-3 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
            <input
              type="text"
              value={newPortNote}
              onChange={(e) => setNewPortNote(e.target.value)}
              placeholder="Brief factual outcome or tools used..."
              className="sm:col-span-2 px-3 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
            />
            <button
              type="submit"
              className="sm:col-span-2 py-2 px-4 rounded-xl bg-[#124C3B] hover:bg-[#0C362A] text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#F2B544]" />
              <span>Add Work Highlight</span>
            </button>
          </form>

          {portfolioItems.length === 0 ? (
            <p className="text-xs text-[#53615C] py-2">
              No highlights saved yet. Add a project above to showcase hands-on trade experience alongside your Work Diary.
            </p>
          ) : (
            <div className="space-y-2">
              {portfolioItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-bold text-[#202B28]">{item.title}</span>
                    <span className="text-[#0D9488] font-medium ml-2">{item.role}</span>
                    <p className="text-[#53615C] mt-0.5">{item.note}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeletePortfolio(item.id)}
                    aria-label="Remove portfolio item"
                    className="text-[#53615C] hover:text-rose-700 p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Growth Journey Timeline (Real Account & Activity Milestones) */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E7EBE5] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base text-[#202B28] font-display flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0D9488]" />
                <span>Growth Journey Timeline</span>
              </h2>
              <p className="text-xs text-[#53615C]">
                Chronological view derived strictly from your stored records
              </p>
            </div>
            <span className="text-[11px] font-mono text-[#124C3B] font-semibold">
              {completionPct}% Identity
            </span>
          </div>

          <div className="space-y-3 text-xs">
            {[
              {
                stage: 'Stage 1 · Profile & Identity',
                status: completionPct >= 80 ? 'Active' : 'In Progress',
                detail: `${workerProfile?.occupation || 'Select primary trade'} · ${user.city}, ${user.state} (${isKycVerified ? 'KYC Verified' : 'KYC Pending'})`,
              },
              {
                stage: 'Stage 2 · Work Diary & Trust Record',
                status: diarySummary.totalDaysWorked > 0 ? 'Logged' : 'Pending',
                detail:
                  diarySummary.totalDaysWorked > 0
                    ? `${diarySummary.totalDaysWorked} workdays recorded · ${diarySummary.employerConfirmedCount || 0} employer-confirmed`
                    : 'No attendance entries recorded yet — start logging shifts in Work Diary',
              },
              {
                stage: 'Stage 3 · Learning & Upskilling',
                status: completedLearningCount > 0 ? 'Progressing' : 'Not Started',
                detail:
                  completedLearningCount > 0
                    ? `${completedLearningCount} Learning Universe module(s) marked complete`
                    : 'Explore safety, trade mastery, and digital literacy tracks in Learning Universe',
              },
              {
                stage: 'Stage 4 · Applications & Next Role',
                status: applications.length > 0 ? `${applications.length} Applied` : 'Ready',
                detail: 'Use Career Bridge above to align your current skills with open roles.',
              },
            ].map((step, idx) => (
              <div
                key={step.stage}
                className="flex items-start gap-3 p-3 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5]"
              >
                <span className="w-6 h-6 rounded-full bg-[#124C3B] text-[#F2B544] font-mono font-bold text-[11px] flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#202B28]">{step.stage}</span>
                    <span className="text-[11px] font-semibold text-[#0D9488] shrink-0">{step.status}</span>
                  </div>
                  <p className="text-[#53615C] mt-0.5 leading-relaxed">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
