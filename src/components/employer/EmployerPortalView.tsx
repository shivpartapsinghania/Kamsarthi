import React, { useState, useEffect, useMemo } from 'react';
import { AuditLog, JobPosting, JobApplication, WorkDiaryEntry } from '../../types/index.ts';
import {
  fetchJobs,
  postJob,
  fetchApplications,
  updateApplicationStatus,
  fetchEmployerWorkers,
  fetchWorkDiary,
  confirmWorkDiary,
  respondToDiaryDispute,
  fetchDiaryAuditTrail,
} from '../../services/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  Building2,
  Plus,
  Users,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Check,
  X,
  Search,
  BarChart3,
  Wallet,
  AlertCircle,
  History,
  UserCheck,
  Scale,
} from 'lucide-react';

export const EmployerPortalView: React.FC<{ onOpenAuthModal?: () => void }> = ({ onOpenAuthModal }) => {
  const { user, employerProfile } = useAuth();

  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [diaryEntries, setDiaryEntries] = useState<WorkDiaryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [showPostJobModal, setShowPostJobModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'applicants' | 'workers' | 'wages' | 'jobs' | 'analytics'>('applicants');
  const [applicantFilter, setApplicantFilter] = useState<'all' | 'applied' | 'shortlisted' | 'hired'>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Two-way dispute response & audit trail
  const [disputeModalEntry, setDisputeModalEntry] = useState<WorkDiaryEntry | null>(null);
  const [disputeResponseNote, setDisputeResponseNote] = useState('');
  const [disputeAction, setDisputeAction] = useState<'counter_note' | 'accept_and_confirm'>('counter_note');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);
  const [auditModalEntry, setAuditModalEntry] = useState<WorkDiaryEntry | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // Worker Discovery Filters
  const [workerTradeFilter, setWorkerTradeFilter] = useState('all');
  const [workerCityFilter, setWorkerCityFilter] = useState('');
  const [workerAvailFilter, setWorkerAvailFilter] = useState('all');

  // Job Posting Form
  const [title, setTitle] = useState('');
  const [occupation, setOccupation] = useState('Plumber');
  const [wageAmount, setWageAmount] = useState(850);
  const [wageType, setWageType] = useState<'daily' | 'monthly' | 'piece_rate'>('daily');
  const [requiredExperienceYears, setRequiredExperienceYears] = useState(2);
  const [vacancies, setVacancies] = useState(3);
  const [area, setArea] = useState('Whitefield');
  const [city, setCity] = useState('Bengaluru');
  const [pincode, setPincode] = useState('560066');
  const [landmark, setLandmark] = useState('Near Hope Farm Junction');
  const [workingHours, setWorkingHours] = useState('8:30 AM - 5:30 PM');
  const [duration, setDuration] = useState('15 Days');
  const [accommodation, setAccommodation] = useState(false);
  const [food, setFood] = useState(true);
  const [transport, setTransport] = useState(false);
  const [safetyGear, setSafetyGear] = useState(true);
  const [description, setDescription] = useState('');

  const LOCALITY_DATA: Record<string, { lat: number; lng: number; pincode: string; defaultLandmark: string }> = {
    Whitefield: { lat: 12.9716, lng: 77.7505, pincode: '560066', defaultLandmark: 'Near Hope Farm Junction' },
    'Electronic City': { lat: 12.8452, lng: 77.6601, pincode: '560100', defaultLandmark: 'Phase 1 Tech Park Gate' },
    'HSR Layout': { lat: 12.9116, lng: 77.6389, pincode: '560102', defaultLandmark: 'Sector 2, 27th Main' },
    'Peenya Industrial Area': { lat: 13.0285, lng: 77.5197, pincode: '560058', defaultLandmark: 'Near Peenya Metro Depot' },
    Koramangala: { lat: 12.9345, lng: 77.6265, pincode: '560034', defaultLandmark: 'Near BDA Complex' },
    Indiranagar: { lat: 12.9784, lng: 77.6408, pincode: '560038', defaultLandmark: '100ft Road Junction' },
    Malleshwaram: { lat: 12.9982, lng: 77.5703, pincode: '560003', defaultLandmark: 'Near 8th Cross Circle' },
    'JP Nagar': { lat: 12.8997, lng: 77.5991, pincode: '560078', defaultLandmark: 'Near Vega City Mall' },
    Yelahanka: { lat: 13.1007, lng: 77.5963, pincode: '560064', defaultLandmark: 'Satellite Town Bus Stand' },
  };

  const handleSelectLocality = (locName: string) => {
    setArea(locName);
    const data = LOCALITY_DATA[locName];
    if (data) {
      setPincode(data.pincode);
      setLandmark(data.defaultLandmark);
    }
  };

  const loadData = async () => {
    if (!user || (user.role !== 'employer' && user.role !== 'admin')) {
      setJobs([]);
      setApplications([]);
      setWorkers([]);
      setDiaryEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [jobsData, appsData, workersData, diaryData] = await Promise.all([
        fetchJobs({}),
        fetchApplications(),
        fetchEmployerWorkers({
          trade: workerTradeFilter,
          city: workerCityFilter,
          availability: workerAvailFilter,
        }).catch(() => ({ workers: [] })),
        fetchWorkDiary().catch(() => ({ entries: [] })),
      ]);
      setJobs(jobsData.jobs.filter((j) => user.role === 'admin' || j.employerId === user.id));
      setApplications(appsData.applications || []);
      setWorkers(workersData.workers || []);
      setDiaryEntries(diaryData.entries || []);
    } catch (err) {
      console.error('Failed to load employer data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id, user?.role]);

  const handleFilterWorkers = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetchEmployerWorkers({
        trade: workerTradeFilter,
        city: workerCityFilter,
        availability: workerAvailFilter,
      });
      setWorkers(res.workers || []);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to filter workers' });
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const locMatch = LOCALITY_DATA[area] || { lat: 12.9716, lng: 77.5946 };

      await postJob({
        title,
        occupation,
        wageAmount: Number(wageAmount),
        wageType,
        requiredExperienceYears: Number(requiredExperienceYears),
        vacancies: Number(vacancies),
        workingHours,
        duration,
        location: {
          area,
          city,
          state: 'Karnataka',
          pincode: pincode.trim() || '560066',
          landmark: landmark.trim(),
          lat: locMatch.lat,
          lng: locMatch.lng,
        },
        perks: {
          accommodation,
          food,
          transport,
          safetyGear,
        },
        description,
      });

      setShowPostJobModal(false);
      setTitle('');
      setDescription('');
      setFeedback({ type: 'success', text: 'Job listing published cleanly to job discovery.' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to post job' });
    }
  };

  const handleUpdateApplicantStatus = async (appId: string, status: 'shortlisted' | 'hired' | 'rejected') => {
    try {
      await updateApplicationStatus(appId, status);
      setFeedback({ type: 'success', text: `Applicant status updated to ${status}.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Failed to update applicant' });
    }
  };

  const handleConfirmWorkerDiary = async (entryId: string) => {
    try {
      await confirmWorkDiary(entryId);
      setFeedback({ type: 'success', text: 'Attendance & wage entry upgraded to Employer-Confirmed status.' });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to confirm entry' });
    }
  };

  const handleSubmitDisputeResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeModalEntry || disputeSubmitting) return;
    setDisputeSubmitting(true);
    try {
      const res = await respondToDiaryDispute(disputeModalEntry.id, {
        responseNote: disputeResponseNote.trim(),
        resolutionAction: disputeAction,
      });
      setDisputeModalEntry(null);
      setDisputeResponseNote('');
      setFeedback({
        type: 'success',
        text: `Two-way dispute response recorded cleanly (Counter-Proof SHA-256: ${res.evidenceHash.slice(0, 12)}…).`,
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to submit dispute response' });
    } finally {
      setDisputeSubmitting(false);
    }
  };

  const openEmployerAuditDrawer = async (entry: WorkDiaryEntry) => {
    setAuditModalEntry(entry);
    setAuditLoading(true);
    try {
      const res = await fetchDiaryAuditTrail(entry.id);
      setAuditLogs(res.auditLogs || []);
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  };

  const filteredApplicants = useMemo(() => {
    if (applicantFilter === 'all') return applications;
    return applications.filter((a) => a.status === applicantFilter);
  }, [applications, applicantFilter]);

  const analytics = useMemo(() => {
    const hired = applications.filter((a) => a.status === 'hired').length;
    const shortlisted = applications.filter((a) => a.status === 'shortlisted').length;
    const openVacancies = jobs.reduce((acc, j) => acc + Math.max(0, j.vacancies - j.filledCount), 0);
    const totalWagePayroll = diaryEntries.reduce((acc, d) => acc + d.totalEarned, 0);
    const confirmedPayrollCount = diaryEntries.filter((d) => d.status === 'employer_confirmed').length;
    return { hired, shortlisted, openVacancies, totalWagePayroll, confirmedPayrollCount };
  }, [applications, jobs, diaryEntries]);

  if (!user || (user.role !== 'employer' && user.role !== 'admin')) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-[#E7EBE5] shadow-xs text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#E9F2EE] text-[#124C3B] flex items-center justify-center mx-auto">
          <Building2 className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-extrabold text-[#124C3B] font-display">
          Employer Workforce & Contractor Console
        </h2>
        <p className="text-xs sm:text-sm text-[#52605B] max-w-md mx-auto leading-relaxed">
          Sign in with an Employer account to post verified worksite listings, discover privacy-protected skilled trades, manage applicants, and confirm wage attendance.
        </p>
        {onOpenAuthModal && (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="px-5 py-2.5 bg-[#124C3B] hover:bg-[#0e3c2f] text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
          >
            Sign In / Register as Employer
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Employer KPI Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E7EBE5] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E7EBE5]">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#E9F2EE] border border-[#0D9488]/25 flex items-center justify-center text-[#124C3B]">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-extrabold text-[#124C3B] tracking-tight font-display">
                  {employerProfile?.companyName || user?.name || 'Workforce Command Centre'}
                </h2>
                {employerProfile?.gstin ? (
                  <span className="text-[10px] font-mono bg-[#E9F2EE] text-[#124C3B] border border-[#0D9488]/30 px-2 py-0.5 rounded font-bold flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-[#0D9488]" /> GSTIN Verified
                  </span>
                ) : (
                  <span className="text-[10px] font-mono bg-[#F8F8F2] text-[#52605B] border border-[#E7EBE5] px-2 py-0.5 rounded font-semibold">
                    Unverified · GSTIN Pending
                  </span>
                )}
              </div>
              <p className="text-xs text-[#52605B] mt-0.5">
                Workforce Command Centre · {employerProfile?.businessAddress || `${user.city}, ${user.state}`} ·{' '}
                {employerProfile?.rating ? `Trust Rating: ${employerProfile.rating.toFixed(1)} ★` : 'Standard Account'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPostJobModal(true)}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-[#124C3B] hover:bg-[#0e3c2f] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-xs self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 text-[#F2B544]" />
            <span>Post a New Job</span>
          </button>
        </div>

        {feedback && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-[#E9F2EE] border-[#0D9488]/30 text-[#124C3B]'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[#52605B] hover:text-[#124C3B] cursor-pointer ml-2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 4 Clean KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#F8F8F2] p-4 rounded-xl border border-[#E7EBE5]">
            <span className="text-xs text-[#52605B] block font-medium">Total Hired Workers</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              {employerProfile?.totalHires ?? analytics.hired}
            </div>
            <span className="text-[11px] text-[#52605B] block mt-0.5">
              {analytics.hired} active application hires
            </span>
          </div>

          <div className="bg-[#F8F8F2] p-4 rounded-xl border border-[#E7EBE5]">
            <span className="text-xs text-[#52605B] block font-medium">Open Postings</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              {jobs.length}
            </div>
            <span className="text-[11px] text-[#0D9488] block mt-0.5 font-medium">
              {analytics.openVacancies} vacancies open
            </span>
          </div>

          <div className="bg-[#F8F8F2] p-4 rounded-xl border border-[#E7EBE5]">
            <span className="text-xs text-[#52605B] block font-medium">Applicants Pipeline</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              {applications.length}
            </div>
            <span className="text-[11px] text-[#52605B] block mt-0.5">
              {analytics.shortlisted} shortlisted
            </span>
          </div>

          <div className="bg-[#E9F2EE] p-4 rounded-xl border border-[#0D9488]/25">
            <span className="text-xs text-[#124C3B] block font-medium">Skilled Directory</span>
            <div className="text-2xl font-black text-[#124C3B] font-mono tabular-nums mt-1">
              {workers.length}
            </div>
            <span className="text-[11px] text-[#0D9488] block mt-0.5 font-semibold">
              Privacy-protected profiles
            </span>
          </div>
        </div>
      </div>

      {/* Workforce Command Centre Workspace Tabs */}
      <div className="bg-white rounded-2xl border border-[#E7EBE5] overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-[#E7EBE5] flex flex-wrap items-center justify-between gap-2 bg-[#F8F8F2]/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'applicants', label: `Applications & Shortlisting (${applications.length})` },
              { id: 'workers', label: `Candidate Discovery (${workers.length})` },
              { id: 'wages', label: `Attendance & Work Records (${diaryEntries.length})` },
              { id: 'jobs', label: `Job Creation & Postings (${jobs.length})` },
              { id: 'analytics', label: 'Analytics' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#124C3B] text-white'
                    : 'bg-white text-[#52605B] border border-[#E7EBE5] hover:text-[#124C3B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab 1: Applicant Pipeline */}
        {activeTab === 'applicants' && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(['all', 'applied', 'shortlisted', 'hired'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setApplicantFilter(status)}
                  className={`px-3 py-1 rounded-lg font-semibold capitalize cursor-pointer ${
                    applicantFilter === status
                      ? 'bg-[#0D9488] text-white'
                      : 'bg-[#F8F8F2] text-[#52605B] hover:text-[#124C3B]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            {filteredApplicants.length === 0 ? (
              <div className="text-center py-8 text-[#52605B] text-xs">
                No applicants in this stage yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredApplicants.map((app) => (
                  <div
                    key={app.id}
                    className="bg-[#F8F8F2] rounded-xl p-4 border border-[#E7EBE5] flex flex-col justify-between space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#52605B] mb-1.5">
                        <span className="font-semibold text-[#124C3B]">{app.jobTitle}</span>
                        <span className="font-mono text-[11px]">
                          {new Date(app.appliedAt).toLocaleDateString('en-IN')}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-base text-[#124C3B] font-display">
                          {app.workerName}
                        </h4>
                        <span className="text-[10px] font-mono text-[#0D9488] bg-[#E9F2EE] px-1.5 py-0.5 rounded font-semibold">
                          Verified Profile
                        </span>
                      </div>

                      <p className="text-xs text-[#52605B] mt-1">
                        {app.workerOccupation} · {app.workerExperience} yrs exp · Contact: {app.workerPhoneMasked}
                      </p>

                      {app.note && (
                        <p className="text-xs text-[#202B28] bg-white p-2.5 rounded-lg border border-[#E7EBE5] mt-2 italic">
                          "{app.note}"
                        </p>
                      )}

                      <div className="mt-2 text-xs font-mono">
                        <span className="text-[#52605B]">Proposed Wage Bid: </span>
                        <strong className="text-[#124C3B] font-bold">
                          {app.dailyWageBid ? `₹${app.dailyWageBid}/day` : 'As posted'}
                        </strong>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[#E7EBE5] flex items-center justify-between">
                      <span className="text-xs font-semibold capitalize font-mono text-[#52605B]">
                        Status: <span className="text-[#0D9488] font-bold">{app.status}</span>
                      </span>

                      <div className="flex items-center gap-2">
                        {app.status === 'applied' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateApplicantStatus(app.id, 'shortlisted')}
                              className="px-3 py-1 bg-white hover:bg-[#F8F8F2] border border-[#E7EBE5] rounded-lg text-xs font-semibold text-[#124C3B] cursor-pointer"
                            >
                              Shortlist
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateApplicantStatus(app.id, 'hired')}
                              className="px-3 py-1 bg-[#124C3B] hover:bg-[#0e3c2f] text-white rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              Hire Worker
                            </button>
                          </>
                        )}
                        {app.status === 'shortlisted' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateApplicantStatus(app.id, 'hired')}
                            className="px-3.5 py-1 bg-[#124C3B] hover:bg-[#0e3c2f] text-white rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Confirm Hire
                          </button>
                        )}
                        {app.status === 'hired' && (
                          <span className="text-xs font-bold text-[#0D9488] bg-[#E9F2EE] px-2.5 py-0.5 rounded flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Hired
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Privacy-Safe Worker Discovery */}
        {activeTab === 'workers' && (
          <div className="p-5 space-y-4">
            <form onSubmit={handleFilterWorkers} className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-[#F8F8F2] p-3.5 rounded-xl border border-[#E7EBE5]">
              <select
                value={workerTradeFilter}
                onChange={(e) => setWorkerTradeFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#E7EBE5] bg-white text-xs font-medium"
              >
                <option value="all">All Trades</option>
                <option value="Plumber">Plumber</option>
                <option value="Electrician">Electrician</option>
                <option value="Carpenter">Carpenter</option>
                <option value="Mason">Mason</option>
                <option value="Painter">Painter</option>
                <option value="Welder">Welder</option>
              </select>
              <input
                type="text"
                value={workerCityFilter}
                onChange={(e) => setWorkerCityFilter(e.target.value)}
                placeholder="City (e.g. Bengaluru)"
                className="px-3 py-2 rounded-lg border border-[#E7EBE5] bg-white text-xs"
              />
              <select
                value={workerAvailFilter}
                onChange={(e) => setWorkerAvailFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#E7EBE5] bg-white text-xs font-medium"
              >
                <option value="all">Any Availability</option>
                <option value="available">Available Now</option>
              </select>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#124C3B] hover:bg-[#0e3c2f] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search Workers</span>
              </button>
            </form>

            {workers.length === 0 ? (
              <p className="text-center py-8 text-xs text-[#52605B]">
                No verified worker profiles matched those filters.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {workers.map((w) => (
                  <div key={w.id} className="bg-[#F8F8F2] p-4 rounded-xl border border-[#E7EBE5] space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-sm text-[#124C3B]">{w.name}</h4>
                        <p className="text-xs text-[#0D9488] font-semibold">
                          {w.occupation} · {w.experienceYears} yrs exp
                        </p>
                      </div>
                      <span className="text-[10px] font-mono bg-white border border-[#E7EBE5] text-[#124C3B] px-2 py-0.5 rounded capitalize">
                        {w.availabilityStatus || 'available'}
                      </span>
                    </div>
                    <p className="text-xs text-[#52605B]">
                      {w.city}, {w.state} · Expected ₹{w.expectedDailyWage}/day · Rating {Number(w.rating || 4.5).toFixed(1)} ★
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(w.skills || []).slice(0, 4).map((skill: string) => (
                        <span
                          key={skill}
                          className="text-[11px] bg-white border border-[#E7EBE5] text-[#202B28] px-2 py-0.5 rounded"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#52605B] pt-1 border-t border-[#E7EBE5]">
                      Identity verified via privacy-preserving credentials. Post a job or invite applicants safely.
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Wage & Attendance Confirmations (Separated Trust Groups) */}
        {activeTab === 'wages' && (
          <div className="p-5 space-y-5">
            {diaryEntries.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#52605B]">
                No employer-linked worker attendance logs yet. Entries linked to your contractor account appear here for confirmation.
              </div>
            ) : (
              <>
                {/* Disputed Entries */}
                {diaryEntries.some((d) => d.status === 'disputed') && (
                  <div className="space-y-2.5">
                    <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5 uppercase tracking-wide">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-700" />
                      <span>Disputed Entries · SHA-256 Frozen ({diaryEntries.filter((d) => d.status === 'disputed').length})</span>
                    </div>
                    {diaryEntries
                      .filter((d) => d.status === 'disputed')
                      .map((entry) => (
                        <div
                          key={entry.id}
                          className="bg-rose-50/70 p-4 rounded-xl border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs text-rose-900 flex-wrap">
                              <span className="font-mono font-bold">{entry.workDate}</span>
                              <span>·</span>
                              <span>{entry.jobTitle || entry.employerName}</span>
                              <span className="text-[10px] font-mono bg-white border border-rose-200 px-1.5 py-0.5 rounded">
                                SHA-256: {entry.disputeEvidenceHash ? `${entry.disputeEvidenceHash.slice(0, 12)}…` : 'Locked'}
                              </span>
                            </div>
                            <div className="text-sm font-bold text-[#124C3B]">
                              Earned ₹{entry.totalEarned.toLocaleString('en-IN')} · Paid ₹{entry.paymentReceived.toLocaleString('en-IN')} · Pending ₹{entry.balancePending.toLocaleString('en-IN')}
                            </div>
                            {entry.disputeReason && (
                              <p className="text-xs text-rose-900 font-medium">{entry.disputeReason}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void openEmployerAuditDrawer(entry)}
                              className="px-3 py-1.5 rounded-lg bg-white border border-[#E7EBE5] text-[#124C3B] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" /> Audit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDisputeModalEntry(entry);
                                setDisputeResponseNote('');
                                setDisputeAction('counter_note');
                              }}
                              className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Scale className="w-3.5 h-3.5" /> Respond to Dispute
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}

                {/* Worker Self-Reported Entries */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-[#B57A12] flex items-center gap-1.5 uppercase tracking-wide">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Worker Self-Reported · Pending Employer Sign-Off ({diaryEntries.filter((d) => d.status === 'recorded').length})</span>
                  </div>
                  {diaryEntries.filter((d) => d.status === 'recorded').length === 0 ? (
                    <p className="text-xs text-[#52605B] bg-[#F8F8F2] p-3 rounded-xl border border-[#E7EBE5]">
                      All linked self-reported logs have been reviewed.
                    </p>
                  ) : (
                    diaryEntries
                      .filter((d) => d.status === 'recorded')
                      .map((entry) => (
                        <div
                          key={entry.id}
                          className="bg-[#FEF6E6]/60 p-4 rounded-xl border border-[#F2B544]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2 text-xs text-[#52605B] flex-wrap">
                              <span className="font-mono font-semibold text-[#124C3B]">{entry.workDate}</span>
                              <span>·</span>
                              <span>{entry.jobTitle || entry.employerName}</span>
                              <span>·</span>
                              <span>{entry.hoursWorked} hrs</span>
                              <span className="text-[10px] font-semibold bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded">
                                Self-Reported
                              </span>
                            </div>
                            <div className="text-sm font-bold text-[#124C3B] mt-1">
                              Earned ₹{entry.totalEarned.toLocaleString('en-IN')} · Paid ₹{entry.paymentReceived.toLocaleString('en-IN')} · Pending ₹{entry.balancePending.toLocaleString('en-IN')}
                            </div>
                            {entry.notes && <p className="text-xs text-[#52605B] mt-0.5">{entry.notes}</p>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void openEmployerAuditDrawer(entry)}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E7EBE5] text-[#124C3B] text-xs font-semibold cursor-pointer"
                              title="View Audit Log"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleConfirmWorkerDiary(entry.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#124C3B] hover:bg-[#0e3c2f] text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm Attendance
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>

                {/* Employer-Confirmed Verified Entries */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-[#0D9488] flex items-center gap-1.5 uppercase tracking-wide">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Employer-Confirmed · Dual-Verified Ledger ({diaryEntries.filter((d) => d.status === 'employer_confirmed').length})</span>
                  </div>
                  {diaryEntries
                    .filter((d) => d.status === 'employer_confirmed')
                    .map((entry) => (
                      <div
                        key={entry.id}
                        className="bg-[#E9F2EE]/55 p-4 rounded-xl border border-[#0D9488]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-xs text-[#52605B] flex-wrap">
                            <span className="font-mono font-semibold text-[#124C3B]">{entry.workDate}</span>
                            <span>·</span>
                            <span>{entry.jobTitle || entry.employerName}</span>
                            <span>·</span>
                            <span>{entry.hoursWorked} hrs</span>
                          </div>
                          <div className="text-sm font-bold text-[#124C3B] mt-1">
                            Earned ₹{entry.totalEarned.toLocaleString('en-IN')} · Paid ₹{entry.paymentReceived.toLocaleString('en-IN')} · Pending ₹{entry.balancePending.toLocaleString('en-IN')}
                          </div>
                          {entry.notes && <p className="text-xs text-[#52605B] mt-0.5">{entry.notes}</p>}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void openEmployerAuditDrawer(entry)}
                            className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E7EBE5] text-[#124C3B] text-xs font-semibold cursor-pointer"
                            title="View Audit Log"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-3 py-1.5 rounded-lg bg-white border border-[#0D9488]/30 text-[#0D9488] text-xs font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Employer-Confirmed
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 4: My Jobs */}
        {activeTab === 'jobs' && (
          <div className="p-5 space-y-3">
            {jobs.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#52605B]">
                No job listings posted yet. Click "Post a New Job" above to publish your first requirement.
              </div>
            ) : (
              jobs.map((job) => (
                <div
                  key={job.id}
                  className="bg-[#F8F8F2] p-4 rounded-xl border border-[#E7EBE5] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-[#52605B] mb-1">
                      <span className="font-semibold text-[#124C3B]">{job.occupation}</span>
                      <span>·</span>
                      <span>
                        {job.location.area}, {job.location.city}
                      </span>
                      <span>·</span>
                      <span>{job.vacancies} Vacancies</span>
                    </div>
                    <h4 className="font-bold text-base text-[#124C3B] font-display">{job.title}</h4>
                    <p className="text-xs text-[#52605B] mt-1">{job.description}</p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-lg font-black font-mono text-[#124C3B]">
                      ₹{job.wageAmount}
                      <span className="text-xs font-normal text-[#52605B]">/day</span>
                    </div>
                    <span className="text-[11px] font-mono text-[#0D9488] bg-[#E9F2EE] px-2 py-0.5 rounded inline-block mt-1">
                      {job.status.toUpperCase()}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 5: Workforce Analytics */}
        {activeTab === 'analytics' && (
          <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] space-y-1">
              <div className="flex items-center justify-between text-xs text-[#52605B]">
                <span>Conversion to Hire</span>
                <BarChart3 className="w-4 h-4 text-[#0D9488]" />
              </div>
              <div className="text-2xl font-black font-mono text-[#124C3B]">
                {applications.length > 0 ? Math.round((analytics.hired / applications.length) * 100) : 0}%
              </div>
              <p className="text-xs text-[#52605B]">
                {analytics.hired} hired out of {applications.length} applicants
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] space-y-1">
              <div className="flex items-center justify-between text-xs text-[#52605B]">
                <span>Tracked Linked Payroll</span>
                <Wallet className="w-4 h-4 text-[#0D9488]" />
              </div>
              <div className="text-2xl font-black font-mono text-[#124C3B]">
                ₹{analytics.totalWagePayroll.toLocaleString('en-IN')}
              </div>
              <p className="text-xs text-[#52605B]">
                {analytics.confirmedPayrollCount} employer-confirmed attendance shifts
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] space-y-1">
              <div className="flex items-center justify-between text-xs text-[#52605B]">
                <span>Remaining Open Roles</span>
                <Users className="w-4 h-4 text-[#0D9488]" />
              </div>
              <div className="text-2xl font-black font-mono text-[#124C3B]">
                {analytics.openVacancies}
              </div>
              <p className="text-xs text-[#52605B]">Across {jobs.length} published listings</p>
            </div>
          </div>
        )}
      </div>

      {/* Post Job Modal (Preserved exact geospatial & perks inputs) */}
      {showPostJobModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#124C3B]/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E7EBE5] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display">
                  Post a Job Listing
                </h3>
                <p className="text-xs text-[#52605B]">
                  Instant matching with skilled workers within chosen radius
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPostJobModal(false)}
                className="text-[#52605B] hover:text-[#124C3B] cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateJob} className="space-y-3.5">
              <div>
                <label className="text-xs font-medium text-[#124C3B] block mb-1">Job Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Residential Villa Sanitary & Pipe Fitting"
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#124C3B] block mb-1">Trade Category</label>
                  <select
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-xs font-medium focus:ring-2 focus:ring-[#0D9488]"
                  >
                    <option value="Plumber">Plumber</option>
                    <option value="Electrician">Electrician</option>
                    <option value="Mason">Mason</option>
                    <option value="Welder">Welder</option>
                    <option value="Carpenter">Carpenter</option>
                    <option value="Painter">Painter</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-[#124C3B] block mb-1">Payment Structure</label>
                  <select
                    value={wageType}
                    onChange={(e) => setWageType(e.target.value as any)}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-xs font-medium focus:ring-2 focus:ring-[#0D9488]"
                  >
                    <option value="daily">Daily Wage</option>
                    <option value="monthly">Monthly Contract</option>
                    <option value="piece_rate">Piece Rate</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-[#124C3B] block mb-1">
                    Wage (₹) {wageType === 'daily' ? '/ day' : wageType === 'monthly' ? '/ mo' : '/ unit'}
                  </label>
                  <input
                    type="number"
                    value={wageAmount}
                    onChange={(e) => setWageAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#0D9488] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#124C3B] block mb-1">Experience Required</label>
                  <select
                    value={requiredExperienceYears}
                    onChange={(e) => setRequiredExperienceYears(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-xs font-medium"
                  >
                    <option value={1}>1 Year (Assistant)</option>
                    <option value={2}>2 Years (Skilled)</option>
                    <option value={3}>3 Years (Experienced)</option>
                    <option value={5}>5+ Years (Supervisor)</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-medium text-[#124C3B] block mb-1">Vacancies Needed</label>
                  <input
                    type="number"
                    value={vacancies}
                    onChange={(e) => setVacancies(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-sm font-mono"
                    required
                  />
                </div>
              </div>

              <div className="p-3.5 bg-[#F8F8F2] rounded-xl border border-[#E7EBE5] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#124C3B] flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#0D9488]" />
                    Accurate Work Location (PostGIS Enabled)
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[#52605B]">Hubs:</span>
                  {Object.keys(LOCALITY_DATA).map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => handleSelectLocality(loc)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                        area === loc
                          ? 'bg-[#124C3B] text-white border-[#124C3B]'
                          : 'bg-white text-[#52605B] border-[#E7EBE5]'
                      }`}
                    >
                      {loc}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] font-medium text-[#52605B] block mb-0.5">Area</label>
                    <input
                      type="text"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-[#E7EBE5] rounded-lg text-xs bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#52605B] block mb-0.5">PIN Code</label>
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-[#E7EBE5] rounded-lg text-xs font-mono bg-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-[#52605B] block mb-0.5">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-[#E7EBE5] rounded-lg text-xs bg-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-[#52605B] block mb-0.5">Landmark</label>
                  <input
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E7EBE5] rounded-lg text-xs bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-[#124C3B] block mb-1">Site Perks</label>
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#202B28]">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={food} onChange={(e) => setFood(e.target.checked)} className="rounded text-[#124C3B]" />
                    <span>Food / Chai</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={accommodation} onChange={(e) => setAccommodation(e.target.checked)} className="rounded text-[#124C3B]" />
                    <span>On-Site Stay</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={transport} onChange={(e) => setTransport(e.target.checked)} className="rounded text-[#124C3B]" />
                    <span>Site Transport</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={safetyGear} onChange={(e) => setSafetyGear(e.target.checked)} className="rounded text-[#124C3B]" />
                    <span>Safety PPE</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-[#124C3B] block mb-1">Details & Requirements</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mention safety requirements and payment schedule."
                  className="w-full p-2.5 border border-[#E7EBE5] rounded-xl text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPostJobModal(false)}
                  className="px-4 py-2 text-xs font-medium text-[#52605B] hover:text-[#124C3B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#124C3B] hover:bg-[#0e3c2f] text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs"
                >
                  Publish Job
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Two-Way Dispute Counter-Response Modal */}
      {disputeModalEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#124C3B]/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-rose-700" />
                  <span>Submit Formal Dispute Response</span>
                </h3>
                <p className="text-xs text-[#52605B]">
                  {disputeModalEntry.workDate} · Earned ₹{disputeModalEntry.totalEarned}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDisputeModalEntry(null)}
                className="text-[#52605B] hover:text-[#124C3B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {disputeModalEntry.disputeReason && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                <strong>Worker Claim:</strong> {disputeModalEntry.disputeReason}
              </div>
            )}

            <form onSubmit={handleSubmitDisputeResponse} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-[#124C3B] block mb-1">Resolution Path</label>
                <select
                  value={disputeAction}
                  onChange={(e) => setDisputeAction(e.target.value as any)}
                  className="w-full px-3 py-2 border border-[#E7EBE5] rounded-xl text-xs font-medium bg-white"
                >
                  <option value="counter_note">Record Counter-Note (Keep Frozen for Welfare Review)</option>
                  <option value="accept_and_confirm">Accept Claim &amp; Upgrade to Employer-Confirmed</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-[#124C3B] block mb-1">
                  Official Counter-Statement (Hashed via SHA-256)
                </label>
                <textarea
                  rows={3}
                  minLength={4}
                  value={disputeResponseNote}
                  onChange={(e) => setDisputeResponseNote(e.target.value)}
                  placeholder="Provide muster roll note, UPI UTR reference, or settlement approval..."
                  className="w-full p-2.5 border border-[#E7EBE5] rounded-xl text-xs"
                  required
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
                  className="px-5 py-2 bg-[#124C3B] hover:bg-[#0C362A] disabled:opacity-50 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  {disputeSubmitting ? 'Signing SHA-256...' : 'Sign & Record Response'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Audit Trail Modal */}
      {auditModalEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#124C3B]/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#E7EBE5] space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#E7EBE5]">
              <div>
                <h3 className="font-bold text-base text-[#124C3B] font-display flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#0D9488]" />
                  <span>Diary Audit &amp; SHA-256 History</span>
                </h3>
                <p className="text-xs text-[#52605B]">{auditModalEntry.workDate}</p>
              </div>
              <button
                type="button"
                onClick={() => setAuditModalEntry(null)}
                className="text-[#52605B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {auditLoading ? (
              <p className="text-xs text-[#52605B] py-4 text-center">Loading audit events...</p>
            ) : auditLogs.length === 0 ? (
              <p className="text-xs text-[#52605B] py-4 text-center">No detailed events logged yet.</p>
            ) : (
              <div className="space-y-2">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] text-[11px]">
                    <div className="flex justify-between font-mono font-bold text-[#124C3B]">
                      <span>{log.action}</span>
                      <span>{new Date(log.timestamp).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="text-[#202B28] mt-1 break-words">{log.details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
