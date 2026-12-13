export type UserRole = 'worker' | 'employer' | 'admin';

export type LanguageCode = 'en' | 'hi' | 'kn';

export interface VerificationBadges {
  mobile: boolean;
  identity: boolean;
  business: boolean;
  skills: boolean;
}

export interface User {
  id: string;
  authUserId?: string; // Mapped to Supabase auth.users(id)
  name: string;
  phone: string; // Masked when displayed publicly
  phoneHash?: string; // Salted HMAC-SHA256 for privacy-preserving duplicate detection
  role: UserRole;
  email?: string;
  avatarUrl?: string;
  preferredLanguage: LanguageCode;
  city: string;
  state: string;
  verifiedBadges: VerificationBadges;
  kycStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
  status?: 'active' | 'under_review' | 'suspended' | 'appeal_pending';
  suspensionReason?: string;
  kycDetails?: {
    docType: 'Aadhaar (DigiLocker Reference)' | 'Voter ID' | 'e-Shram UAN' | 'Labour Card';
    maskedRef: string;
    docHash?: string; // Salted privacy-preserving hash
    verifiedAt?: string;
    remarks?: string;
  };
  createdAt: string;
}

export type RiskTier = 'low' | 'medium' | 'high' | 'critical';

export interface RiskFactor {
  factor: string;
  points: number;
  details: string;
  severity: 'low' | 'medium' | 'high';
}

export interface RiskAssessment {
  entityId: string;
  entityType: 'user' | 'employer' | 'job_posting';
  score: number; // 0-100
  tier: RiskTier;
  reasons: RiskFactor[];
  aiAnalysis?: {
    flagged: boolean;
    confidence: number;
    explanation: string;
    detectedPatterns: string[];
  };
  evaluatedAt: string;
}

export interface EvidenceItem {
  id: string;
  complaintId: string;
  uploaderId: string;
  uploaderName: string;
  title: string;
  documentType: string;
  storageRef: string;
  sha256Checksum: string;
  notes?: string;
  verifiedByOfficer?: boolean;
  uploadedAt: string;
}

export interface AccountAppeal {
  id: string;
  appealId: string; // KS-APL-2026-XXXX
  userId: string;
  userName: string;
  userRole: UserRole;
  reason: string;
  statement: string;
  evidenceNotes?: string;
  status: 'submitted' | 'under_review' | 'appeal_approved' | 'appeal_rejected';
  adminRemarks?: string;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}


export interface WorkerProfile {
  userId: string;
  occupation: string;
  skills: string[];
  experienceYears: number;
  expectedDailyWage: number;
  expectedMonthlyWage?: number;
  availability: 'immediate' | 'within_a_week' | 'employed';
  rating: number;
  completedJobsCount: number;
  currentLocation: {
    lat: number;
    lng: number;
    city: string;
    area: string;
    state: string;
    pincode: string;
  };
  bio?: string;
  emergencyContacts: {
    name: string;
    relationship: string;
    phone: string;
  }[];
}

export interface EmployerProfile {
  userId: string;
  companyName: string;
  businessType: 'Contractor' | 'Construction Co' | 'Builder' | 'Small Enterprise' | 'Individual Service';
  gstin?: string;
  businessAddress: string;
  verifiedAt?: string;
  rating: number;
  totalHires: number;
}

export interface JobPosting {
  id: string;
  employerId: string;
  employerName: string;
  employerVerified: boolean;
  title: string;
  occupation: string;
  requiredSkills: string[];
  wageAmount: number;
  wageType: 'daily' | 'monthly' | 'piece_rate';
  location: {
    lat: number;
    lng: number;
    city: string;
    area: string;
    state: string;
    pincode: string;
    landmark?: string;
  };
  vacancies: number;
  filledCount: number;
  workingHours: string;
  duration: string;
  perks: {
    accommodation: boolean;
    food: boolean;
    transport: boolean;
    safetyGear: boolean;
  };
  description: string;
  status: 'open' | 'closed' | 'paused';
  postedAt: string;
  distanceKm?: number;
  isSampleListing?: boolean;
  requiredExperienceYears?: number;
  matchScore?: number;
  matchReasons?: string[];
}

export interface JobApplication {
  id: string;
  jobId: string;
  jobTitle: string;
  employerId: string;
  employerName: string;
  workerId: string;
  workerName: string;
  workerPhoneMasked: string;
  workerOccupation: string;
  workerExperience: number;
  workerSkills: string[];
  appliedAt: string;
  status: 'applied' | 'shortlisted' | 'hired' | 'rejected';
  dailyWageBid?: number;
  note?: string;
}

export interface WorkDiaryEntry {
  id: string;
  workerId: string;
  employerId?: string;
  employerName: string;
  jobTitle?: string;
  workDate: string;
  hoursWorked: number;
  agreedDailyWage: number;
  overtimeHours: number;
  overtimeWage: number;
  totalEarned: number;
  paymentReceived: number;
  balancePending: number;
  status: 'recorded' | 'employer_confirmed' | 'disputed';
  confirmedByEmployerId?: string;
  confirmedAt?: string;
  notes?: string;
  disputeReason?: string;
  disputeEvidenceHash?: string;
  employerDisputeResponse?: string;
  disputeResolvedAt?: string;
  clientSyncId?: string;
  updatedAt?: string;
  offlinePending?: boolean;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  diaryId: string;
  workerId: string;
  employerId?: string;
  amount: number;
  paymentMode: string;
  confirmationStatus: 'worker_reported' | 'employer_confirmed' | 'provider_verified' | 'disputed';
  idempotencyKey?: string;
  note?: string;
  recordedBy: string;
  confirmedBy?: string;
  confirmedAt?: string;
  recordedAt: string;
}

export type GovernmentCategory =
  | 'central_scheme'
  | 'karnataka_scheme'
  | 'labour_announcement'
  | 'welfare_programme'
  | 'employment_opportunity'
  | 'skill_development'
  | 'construction_bocw'
  | 'migrant_support'
  | 'training_video'
  | 'worker_safety';

export interface GovernmentInfoItem {
  id: string;
  category: GovernmentCategory;
  title: string;
  titleHindi?: string;
  titleKannada?: string;
  department: string;
  description: string;
  descriptionHindi?: string;
  descriptionKannada?: string;
  targetOccupations: string[];
  state: string;
  languages: ('en' | 'hi' | 'kn')[];
  eligibilityCriteria: string[];
  benefits: string[];
  requiredDocuments: string[];
  officialSourceUrl: string;
  sourceDomain: string;
  isVerifiedGovtSource: boolean;
  publishedDate: string;
  lastVerifiedAt: string;
  isStale: boolean;
  stalenessDays?: number;
  duplicateChecksum: string;
  applicationSteps?: string[];
  helplineNumber?: string;
  videoMetadata?: {
    videoId: string;
    youtubeUrl: string;
    channelTitle: string;
    duration: string;
    thumbnailUrl: string;
    safetyModule?: string;
  };
  verifiedByAdminId?: string;
  adminCorrectionNotes?: string;
  status: 'active' | 'archived' | 'correction_needed';
}

export interface GovernmentScheme {
  id: string;
  name: string;
  hindiName?: string;
  kannadaName?: string;
  category: 'employment' | 'pension' | 'health' | 'insurance' | 'housing' | 'skill_development' | 'social_security' | 'financial_assistance';
  targetBeneficiaries: string;
  description: string;
  eligibility: string[];
  benefits: string[];
  requiredDocuments: string[];
  officialUrl: string;
  sourceName: string;
  lastVerified: string;
  stateCoverage: string[];
}

export interface NewsArticle {
  id: string;
  headline: string;
  summary: string;
  category: 'welfare' | 'labour_laws' | 'employment' | 'skill_india' | 'announcements';
  source: string;
  sourceUrl: string;
  publishedAt: string;
  state: string;
  isOfficialPib: boolean;
  duplicateChecksum?: string;
  verificationStatus?: 'verified' | 'pending_admin_review' | 'rejected';
  verifiedByAdminId?: string;
  verifiedAt?: string;
}

export interface FeedSyncRun {
  id: string;
  feedKey: string;
  feedName: string;
  feedUrl?: string;
  status: 'synced' | 'integration_pending' | 'failed';
  itemsFetched: number;
  itemsInserted: number;
  duplicatesSkipped: number;
  errorMessage?: string;
  syncedAt: string;
}

export interface LearningQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LearningChapter {
  timestamp: string;
  title: string;
  summary: string;
}

export interface LearningResource {
  id: string;
  title: string;
  hindiTitle?: string;
  kannadaTitle?: string;
  category:
    | 'electrician'
    | 'plumbing'
    | 'safety'
    | 'carpentry'
    | 'digital_literacy'
    | 'welding'
    | 'painting'
    | 'construction_safety'
    | 'mechanical'
    | 'financial_literacy'
    | 'government_schemes'
    | 'communication'
    | 'professional_development'
    | 'entrepreneurship'
    | 'self_employment'
    | 'future_skills';
  channelName: string;
  durationMinutes: number;
  videoUrl: string;
  thumbnailUrl: string;
  description: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced';
  language?: LanguageCode;
  visualStyle?: '2D Animation' | '3D Explainer' | 'Real-World Footage' | 'Illustrated Storytelling' | 'Motion Infographics';
  learningObjectives?: string[];
  chapters?: LearningChapter[];
  subtitlesTranscript?: string;
  quiz?: LearningQuizQuestion[];
  humanReviewed?: boolean;
}

export interface LearningScriptDraft {
  title: string;
  category: string;
  targetLanguage: LanguageCode;
  visualStyle: string;
  status: 'draft_pending_human_review';
  videoRendered: false;
  notice: string;
  learningObjectives: string[];
  storyboardScenes: {
    sceneNumber: number;
    durationSeconds: number;
    visualDescription: string;
    illustrationPrompt: string;
    narrationEn: string;
    narrationHi: string;
    narrationKn: string;
  }[];
  quizQuestions: LearningQuizQuestion[];
  productionInstructions: string;
}

export interface Complaint {
  id: string;
  complaintId: string; // e.g. KS-CMP-2026-1049
  reporterId: string;
  reporterRole: UserRole;
  targetType: 'employer' | 'worker' | 'job_listing';
  targetId: string;
  targetName: string;
  reason: 'payment_fraud' | 'fake_job' | 'unsafe_conditions' | 'harassment' | 'wage_deduction' | 'absconding';
  description: string;
  evidenceNotes?: string;
  status: 'submitted' | 'under_review' | 'action_taken' | 'dismissed';
  adminNotes?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: string;
  action: string;
  details: string;
  ipAddress?: string;
}

export interface WorkerJobAlertPreferences {
  userId: string;
  enabled: boolean;
  preferredTrades: string[];
  maxRadiusKm: number;
  minDailyWage: number;
  alertSound: boolean;
}

export interface JobNotification {
  id: string;
  workerId: string;
  jobId: string;
  jobTitle: string;
  occupation: string;
  employerName: string;
  wageAmount: number;
  locationArea: string;
  distanceKm: number;
  matchReasons: string[];
  matchScorePercent: number;
  read: boolean;
  createdAt: string;
}

export interface AiDostResponse {
  message: string;
  audioText?: string;
  language: LanguageCode;
  actionTaken?: {
    type: 'attendance_logged' | 'calculation_explained' | 'schemes_found' | 'jobs_filtered';
    payload?: any;
  };
  pendingConfirmation?: {
    type: 'log_diary' | 'edit_diary' | 'navigate_tab' | 'apply_job' | 'wage_inquiry';
    title: string;
    summary: string;
    payload: any;
  };
  suggestedPrompts: string[];
}
