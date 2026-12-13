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
  AuditLog,
  AiDostResponse,
  LanguageCode,
  JobNotification,
  WorkerJobAlertPreferences,
  GovernmentInfoItem,
  GovernmentCategory,
} from '../types/index.ts';
import { supabase } from '../lib/supabaseClient.ts';

const TOKEN_STORAGE_KEY = 'kaamsaathi_access_token';

export function setAuthToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export async function getAuthToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  const stored = window.localStorage.getItem(TOKEN_STORAGE_KEY);
  if (stored) return stored;

  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        return data.session.access_token;
      }
    } catch {
      // ignore session lookup failure
    }
  }

  return null;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = await getAuthToken();
  const headers = new Headers(options.headers || {});

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return fetch(url, {
    ...options,
    headers,
  });
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    return data?.error || data?.message || fallback;
  } catch {
    return fallback;
  }
}

export interface AuthStatusResponse {
  supabaseConfigured: boolean;
  otpConfigured: boolean;
  otpProvider: string;
  demoModeEnabled: boolean;
  databaseBackend: string;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status');
  if (!res.ok) {
    return {
      supabaseConfigured: false,
      otpConfigured: false,
      otpProvider: 'none',
      demoModeEnabled: false,
      databaseBackend: 'unknown',
    };
  }
  return res.json();
}

export async function fetchCurrentUser(): Promise<{
  user: User;
  workerProfile: WorkerProfile | null;
  employerProfile: EmployerProfile | null;
}> {
  const res = await apiFetch('/api/auth/me');
  if (!res.ok) {
    const msg = await parseErrorMessage(res, 'Failed to fetch session');
    throw new Error(msg);
  }
  return res.json();
}

export async function loginWithPassword(email: string, password: string): Promise<any> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Sign-in failed');
  }
  if (data.accessToken) {
    setAuthToken(data.accessToken);
  }
  return data;
}

export async function signupWithPassword(payload: {
  email: string;
  password: string;
  name: string;
  role: 'worker' | 'employer';
  phone?: string;
  city?: string;
  state?: string;
}): Promise<any> {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Signup failed');
  }
  if (data.accessToken) {
    setAuthToken(data.accessToken);
  }
  return data;
}

export async function fetchDemoPersonas(): Promise<{ personas: any[] }> {
  const res = await fetch('/api/auth/demo-personas');
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Demo personas disabled'));
  }
  return res.json();
}

export async function switchUser(userId: string): Promise<any> {
  const res = await fetch('/api/auth/switch-user', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to switch user');
  }
  if (data.accessToken) {
    setAuthToken(data.accessToken);
  }
  return data;
}

export async function requestOtp(phone: string): Promise<any> {
  const res = await fetch('/api/auth/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || 'Failed to send OTP');
    err.statusCode = res.status;
    err.statusKey = data.status;
    throw err;
  }
  return data;
}

export async function verifyOtpCode(phone: string, otp: string): Promise<any> {
  const res = await fetch('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, otp }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'OTP verification failed');
  }
  if (data.accessToken) {
    setAuthToken(data.accessToken);
  }
  return data;
}

export async function registerWorker(data: any): Promise<any> {
  const res = await apiFetch('/api/auth/register-worker', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Worker registration failed'));
  return res.json();
}

export async function registerEmployer(data: any): Promise<any> {
  const res = await apiFetch('/api/auth/register-employer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Employer registration failed'));
  return res.json();
}

export async function fetchJobs(params: {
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
  workerId?: string;
}): Promise<{ total: number; jobs: JobPosting[]; userLocation: any }> {
  const query = new URLSearchParams();
  if (params.search) query.set('search', params.search);
  if (params.occupation) query.set('occupation', params.occupation);
  if (params.city) query.set('city', params.city);
  if (params.locality) query.set('locality', params.locality);
  if (params.pincode) query.set('pincode', params.pincode);
  if (params.wageType) query.set('wageType', params.wageType);
  if (params.experience !== undefined) query.set('experience', String(params.experience));
  if (params.radius) query.set('radius', String(params.radius));
  if (params.userLat) query.set('userLat', String(params.userLat));
  if (params.userLng) query.set('userLng', String(params.userLng));
  if (params.minWage) query.set('minWage', String(params.minWage));

  const res = await apiFetch(`/api/jobs?${query.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch jobs');
  return res.json();
}

export async function fetchMapsConfig(): Promise<{ apiKey: string }> {
  try {
    const res = await fetch('/api/maps/config');
    if (!res.ok) return { apiKey: '' };
    return res.json();
  } catch {
    return { apiKey: '' };
  }
}

export async function postJob(jobData: any): Promise<{ success: boolean; job: JobPosting }> {
  const res = await apiFetch('/api/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(jobData),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to post job'));
  return res.json();
}

export async function applyForJob(jobId: string, payload: { dailyWageBid?: number; note?: string }): Promise<any> {
  const res = await apiFetch(`/api/jobs/${jobId}/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to submit application'));
  }
  return res.json();
}

export async function fetchApplications(): Promise<{ applications: JobApplication[] }> {
  const res = await apiFetch('/api/applications');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to load applications'));
  return res.json();
}

export async function updateApplicationStatus(id: string, status: string): Promise<any> {
  const res = await apiFetch(`/api/applications/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to update application status'));
  return res.json();
}

export async function fetchWorkDiary(): Promise<{
  entries: WorkDiaryEntry[];
  summary: {
    totalDaysWorked: number;
    totalEarned: number;
    totalReceived: number;
    totalPending: number;
    employerConfirmedCount?: number;
    workerReportedCount?: number;
  };
}> {
  const res = await apiFetch('/api/diary');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch diary'));
  return res.json();
}

export async function logWorkDiary(entry: any): Promise<any> {
  const res = await apiFetch('/api/diary/log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to log work diary entry'));
  return res.json();
}

export async function recordDiaryPayment(
  entryId: string,
  paymentAmount: number,
  note?: string,
  idempotencyKey?: string
): Promise<any> {
  const res = await apiFetch(`/api/diary/${entryId}/payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentAmount,
      note,
      idempotencyKey:
        idempotencyKey || `pay_${entryId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to record payment'));
  return res.json();
}

export async function confirmWorkDiary(entryId: string): Promise<any> {
  const res = await apiFetch(`/api/diary/${entryId}/confirm`, {
    method: 'PATCH',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to confirm work diary entry'));
  return res.json();
}

export async function updateWorkDiary(
  entryId: string,
  updates: {
    hoursWorked?: number;
    agreedDailyWage?: number;
    overtimeHours?: number;
    notes?: string;
    expectedUpdatedAt?: string;
  }
): Promise<{ success: boolean; entry: WorkDiaryEntry }> {
  const res = await apiFetch(`/api/diary/${entryId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to update work diary entry'));
  return res.json();
}

export async function flagDiaryDispute(
  entryId: string,
  payload: {
    reason: string;
    claimedAmount?: number;
    note?: string;
  }
): Promise<{ success: boolean; entry: WorkDiaryEntry; evidenceHash: string }> {
  const res = await apiFetch(`/api/diary/${entryId}/dispute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to submit diary dispute'));
  return res.json();
}

export async function respondToDiaryDispute(
  entryId: string,
  payload: {
    responseNote: string;
    resolutionAction: 'counter_note' | 'accept_and_confirm';
  }
): Promise<{ success: boolean; entry: WorkDiaryEntry; evidenceHash: string }> {
  const res = await apiFetch(`/api/diary/${entryId}/dispute-response`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to record dispute response'));
  return res.json();
}

export async function fetchDiaryAuditTrail(entryId: string): Promise<{
  entryId: string;
  auditLogs: AuditLog[];
  paymentRecords: any[];
}> {
  const res = await apiFetch(`/api/diary/${entryId}/audit`);
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to load diary audit trail'));
  return res.json();
}

export async function fetchSchemes(category?: string, search?: string, state?: string): Promise<{ total: number; schemes: GovernmentScheme[] }> {
  const query = new URLSearchParams();
  if (category) query.set('category', category);
  if (search) query.set('search', search);
  if (state) query.set('state', state);

  const res = await fetch(`/api/schemes?${query.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch government schemes');
  return res.json();
}

export async function fetchNews(): Promise<{
  total: number;
  articles: NewsArticle[];
  lastRefreshedAt: string | null;
  lastSuccessfulSyncAt?: string | null;
  feedStatus?: 'synced' | 'integration_pending' | 'failed';
  syncRuns?: any[];
}> {
  const res = await apiFetch('/api/news');
  if (!res.ok) throw new Error('Failed to fetch news');
  return res.json();
}

export async function verifyNewsArticle(
  articleId: string,
  status: 'verified' | 'rejected'
): Promise<{ success: boolean; article: NewsArticle }> {
  const res = await apiFetch(`/api/news/${articleId}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to verify news article'));
  return res.json();
}

export async function fetchLearningResources(category?: string): Promise<{ total: number; resources: LearningResource[] }> {
  const url = category ? `/api/learning?category=${category}` : '/api/learning';
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch learning resources');
  return res.json();
}

export async function fetchComplaints(): Promise<{ complaints: Complaint[] }> {
  const res = await apiFetch('/api/complaints');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch complaints'));
  return res.json();
}

export async function submitComplaint(data: any): Promise<{ success: boolean; complaint: Complaint }> {
  const res = await apiFetch('/api/complaints', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to submit grievance'));
  }
  return res.json();
}

export async function updateComplaintStatus(id: string, status: string, adminNotes?: string): Promise<any> {
  const res = await apiFetch(`/api/complaints/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, adminNotes }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to update complaint'));
  return res.json();
}

export async function fetchAdminStats(): Promise<any> {
  const res = await apiFetch('/api/admin/stats');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch admin stats'));
  return res.json();
}

export async function fetchAuditLogs(): Promise<{ logs: AuditLog[] }> {
  const res = await apiFetch('/api/admin/audit-logs');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch audit logs'));
  return res.json();
}

export async function talkToKaamSaathiDost(message: string, language: LanguageCode): Promise<AiDostResponse> {
  const res = await apiFetch('/api/ai/dost', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, language, voiceQuery: true }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Assistant communication error'));
  return res.json();
}

export async function fetchNotifications(): Promise<{
  total: number;
  unreadCount: number;
  notifications: JobNotification[];
}> {
  const res = await apiFetch('/api/notifications');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to load notifications'));
  return res.json();
}

export async function markNotificationRead(id: string): Promise<any> {
  const res = await apiFetch(`/api/notifications/${id}/read`, {
    method: 'PATCH',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to mark notification read'));
  return res.json();
}

export async function markAllNotificationsRead(): Promise<any> {
  const res = await apiFetch('/api/notifications/mark-all-read', {
    method: 'POST',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to mark all read'));
  return res.json();
}

export async function fetchWorkerPreferences(): Promise<{
  preferences: WorkerJobAlertPreferences;
}> {
  const res = await apiFetch('/api/worker/preferences');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch alert preferences'));
  return res.json();
}

export async function updateWorkerPreferences(
  data: Partial<WorkerJobAlertPreferences>
): Promise<{ success: boolean; preferences: WorkerJobAlertPreferences }> {
  const res = await apiFetch('/api/worker/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to update alert preferences'));
  return res.json();
}

export async function simulateMatchingJobPost(payload?: {
  trade?: string;
  wage?: number;
  area?: string;
}): Promise<any> {
  const res = await apiFetch('/api/jobs/simulate-match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to trigger simulation'));
  return res.json();
}

export async function runBackendTests(): Promise<any> {
  const res = await apiFetch('/api/admin/run-tests', {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to run automated test suite'));
  }
  return res.json();
}

export async function fetchBackups(): Promise<{ backups: any[] }> {
  const res = await apiFetch('/api/backup/list');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch backup snapshots'));
  return res.json();
}

export async function createBackupSnapshot(): Promise<any> {
  const res = await apiFetch('/api/backup/create', {
    method: 'POST',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to create backup snapshot'));
  return res.json();
}

export async function restoreBackupSnapshot(id: string): Promise<any> {
  const res = await apiFetch(`/api/backup/${id}/restore`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to restore backup snapshot'));
  }
  return res.json();
}

export async function fetchSystemLogs(): Promise<{ logs: any[] }> {
  const res = await apiFetch('/api/admin/system-logs');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch system logs'));
  return res.json();
}

export async function fetchBackgroundJobs(): Promise<{ jobs: any[] }> {
  const res = await apiFetch('/api/admin/background-jobs');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch background jobs'));
  return res.json();
}

export async function runBackgroundJob(id: string): Promise<any> {
  const res = await apiFetch(`/api/admin/background-jobs/${id}/run`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, `Failed to run background job ${id}`));
  return res.json();
}

export async function uploadDocument(formData: FormData): Promise<any> {
  const res = await apiFetch('/api/documents/upload', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to upload document'));
  }
  return res.json();
}

export async function fetchDocuments(): Promise<{ documents: any[] }> {
  const res = await apiFetch('/api/documents');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to load documents'));
  return res.json();
}

export async function fetchRiskScoreboard(): Promise<{ userRisks: any[]; jobRisks: any[]; evaluatedAt: string }> {
  const res = await apiFetch('/api/safety/risk-scoreboard');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch risk scoreboard'));
  return res.json();
}

export async function fetchUserRisk(userId: string): Promise<{ assessment: any }> {
  const res = await apiFetch(`/api/safety/risk-assessment/user/${userId}`);
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch user risk assessment'));
  return res.json();
}

export async function fetchJobRisk(jobId: string): Promise<{ assessment: any }> {
  const res = await apiFetch(`/api/safety/risk-assessment/job/${jobId}`);
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch job risk assessment'));
  return res.json();
}

export async function analyzeJobAi(payload: { title: string; description: string; wage?: number; occupation?: string }): Promise<any> {
  const res = await apiFetch('/api/safety/analyze-job-ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'AI analysis failed'));
  return res.json();
}

export async function fetchComplaintEvidence(complaintId: string): Promise<{ evidence: any[] }> {
  const res = await apiFetch(`/api/complaints/${complaintId}/evidence`);
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch grievance evidence'));
  return res.json();
}

export async function submitComplaintEvidence(complaintId: string, data: any): Promise<any> {
  const res = await apiFetch(`/api/complaints/${complaintId}/evidence`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to submit evidence'));
  }
  return res.json();
}

export async function suspendUserAccount(userId: string, reason: string): Promise<any> {
  const res = await apiFetch(`/api/admin/users/${userId}/suspend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to suspend account'));
  }
  return res.json();
}

export async function reinstateUserAccount(userId: string): Promise<any> {
  const res = await apiFetch(`/api/admin/users/${userId}/reinstate`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to reinstate account'));
  }
  return res.json();
}

export async function freezeJobPosting(jobId: string): Promise<any> {
  const res = await apiFetch(`/api/admin/jobs/${jobId}/freeze`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to freeze job'));
  return res.json();
}

export async function fetchAppeals(): Promise<{ appeals: any[] }> {
  const res = await apiFetch('/api/safety/appeals');
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to fetch appeals'));
  return res.json();
}

export async function submitAccountAppeal(data: { reason: string; statement: string; evidenceNotes?: string }): Promise<any> {
  const res = await apiFetch('/api/safety/appeals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to submit appeal'));
  }
  return res.json();
}

export async function reviewAccountAppeal(appealId: string, status: string, adminRemarks: string): Promise<any> {
  const res = await apiFetch(`/api/safety/appeals/${appealId}/review`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, adminRemarks }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to review appeal'));
  }
  return res.json();
}

export async function checkRegistrationSafety(phone: string): Promise<any> {
  const res = await fetch('/api/safety/check-registration', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to check phone safety'));
  return res.json();
}

// --- GOVERNMENT INFORMATION CENTRE API CLIENT ---

export async function fetchGovernmentInfoItems(params: {
  category?: GovernmentCategory | string;
  state?: string;
  occupation?: string;
  language?: 'en' | 'hi' | 'kn';
  search?: string;
  staleOnly?: boolean;
}): Promise<{ total: number; items: GovernmentInfoItem[]; lastSyncAt: string }> {
  const query = new URLSearchParams();
  if (params.category && params.category !== 'all') query.set('category', params.category);
  if (params.state && params.state !== 'all') query.set('state', params.state);
  if (params.occupation && params.occupation !== 'All') query.set('occupation', params.occupation);
  if (params.language) query.set('language', params.language);
  if (params.search && params.search.trim()) query.set('search', params.search.trim());
  if (params.staleOnly) query.set('staleOnly', 'true');

  const res = await fetch(`/api/government-centre/items?${query.toString()}`);
  if (!res.ok) throw new Error('Failed to fetch government information');
  return res.json();
}

export async function fetchGovernmentInfoItemById(id: string): Promise<{ item: GovernmentInfoItem }> {
  const res = await fetch(`/api/government-centre/items/${id}`);
  if (!res.ok) throw new Error('Failed to fetch government circular');
  return res.json();
}

export async function triggerGovernmentSync(): Promise<{
  syncedAt: string;
  totalRecords: number;
  staleCount: number;
  verifiedGovtSourceCount: number;
  syncSummary: string;
}> {
  const res = await apiFetch('/api/government-centre/sync', {
    method: 'POST',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to run government feed sync'));
  return res.json();
}

export async function verifyGovernmentItem(id: string): Promise<any> {
  const res = await apiFetch(`/api/government-centre/items/${id}/verify`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to verify government item'));
  }
  return res.json();
}

export async function correctGovernmentItem(id: string, updates: Partial<GovernmentInfoItem> & { adminCorrectionNotes?: string }): Promise<any> {
  const res = await apiFetch(`/api/government-centre/items/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to update government item'));
  }
  return res.json();
}

export async function createGovernmentItem(data: any): Promise<any> {
  const res = await apiFetch('/api/government-centre/items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to publish government item'));
  }
  return res.json();
}

export async function askAiGuide(payload: {
  topic: string;
  question: string;
  language: LanguageCode;
}): Promise<{ available: boolean; answer?: string; audioText?: string; error?: string }> {
  const res = await apiFetch('/api/ai/guide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      available: false,
      error: data?.error || 'AI Guide temporarily unavailable.',
    };
  }
  return data;
}

export async function produceLearningScript(payload: {
  topic: string;
  category: string;
  targetLanguage: LanguageCode;
  visualStyle: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
}): Promise<{ draft: any }> {
  const res = await apiFetch('/api/learning/produce', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to generate lesson script'));
  }
  return res.json();
}

export async function publishLearningModule(payload: {
  title: string;
  hindiTitle?: string;
  kannadaTitle?: string;
  category: string;
  channelName: string;
  durationMinutes: number;
  videoUrl: string;
  thumbnailUrl?: string;
  description: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  humanReviewed: boolean;
}): Promise<{ success: boolean; resource: LearningResource }> {
  const res = await apiFetch('/api/learning', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to publish learning module'));
  }
  return res.json();
}

export async function fetchEmployerWorkers(params?: {
  trade?: string;
  city?: string;
  availability?: string;
}): Promise<{ total: number; workers: any[] }> {
  const query = new URLSearchParams();
  if (params?.trade && params.trade !== 'all') query.set('trade', params.trade);
  if (params?.city && params.city.trim()) query.set('city', params.city.trim());
  if (params?.availability && params.availability !== 'all') query.set('availability', params.availability);

  const res = await apiFetch(`/api/employer/workers?${query.toString()}`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load worker directory'));
  }
  return res.json();
}

export type CareerBridgeMode = 'bridge' | 'interview_prep' | 'explain_requirements' | 'profile_coach';

export interface CareerBridgeResponse {
  aiPowered: boolean;
  mode: CareerBridgeMode;
  desiredRole: string;
  summary: string;
  currentStrengths: string[];
  requiredSkills: string[];
  learningGaps: string[];
  suggestedCourses: LearningResource[];
  matchingJobs: JobPosting[];
  coachingTips: string[];
  disclaimer: string;
}

export async function fetchCareerBridge(payload: {
  mode: CareerBridgeMode;
  desiredRole: string;
  currentSkills: string[];
  question?: string;
  language: LanguageCode;
}): Promise<CareerBridgeResponse> {
  const res = await apiFetch('/api/ai/career-bridge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Unable to load Career Bridge analysis'));
  }
  return res.json();
}

export interface TtsAudioResponse {
  available: boolean;
  audioGenerated: boolean;
  language?: LanguageCode;
  voiceName?: string;
  mimeType?: string;
  audioBase64?: string;
  reason?: string;
}

export async function generateTtsAudio(payload: {
  text: string;
  language: LanguageCode;
  voiceName?: string;
}): Promise<TtsAudioResponse> {
  const res = await apiFetch('/api/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({
    available: false,
    audioGenerated: false,
    reason: 'Unable to reach speech service',
  }));
  return data;
}


