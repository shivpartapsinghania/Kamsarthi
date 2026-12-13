import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import { NotificationProvider } from './context/NotificationContext.tsx';
import { Navbar } from './components/layout/Navbar.tsx';
import { OfflineIndicator } from './components/layout/OfflineIndicator.tsx';
import { CinematicIntro } from './components/landing/CinematicIntro.tsx';
import { LandingHero } from './components/landing/LandingHero.tsx';
import { WorkerDashboardView } from './components/worker/WorkerDashboardView.tsx';
import { NearbyJobsView } from './components/worker/NearbyJobsView.tsx';
import { WorkDiaryView } from './components/worker/WorkDiaryView.tsx';
import { GovernmentSchemesView } from './components/worker/GovernmentSchemesView.tsx';
import { LearningNewsView } from './components/worker/LearningNewsView.tsx';
import { SafetySosView } from './components/worker/SafetySosView.tsx';
import { KaamSaathiAiGuide } from './components/guide/KaamSaathiAiGuide.tsx';
import { EmployerPortalView } from './components/employer/EmployerPortalView.tsx';
import { AdminInvestigationView } from './components/admin/AdminInvestigationView.tsx';
import { NotificationDrawer } from './components/worker/NotificationDrawer.tsx';
import { KaamSaathiDost } from './components/voice/KaamSaathiDost.tsx';
import { AuthModal } from './components/auth/AuthModal.tsx';
import { AppealModal } from './components/safety/AppealModal.tsx';
import { KaamSaathiLogo } from './components/brand/KaamSaathiLogo.tsx';
import { Mic, AlertTriangle, Scale } from 'lucide-react';

const INTRO_SEEN_KEY = 'kaamsaathi_intro_seen_v1';

const MainAppContent: React.FC = () => {
  const { user } = useAuth();

  const [currentTab, setCurrentTab] = useState<string>('home');
  const [selectedLearningCategory, setSelectedLearningCategory] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(INTRO_SEEN_KEY);
    } catch {
      return false;
    }
  });
  const [isReplayIntro, setIsReplayIntro] = useState(false);
  const [voiceAssistantOpen, setVoiceAssistantOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [appealModalOpen, setAppealModalOpen] = useState(false);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const handleCompleteIntro = () => {
    try {
      localStorage.setItem(INTRO_SEEN_KEY, '1');
    } catch {
      // ignore storage errors
    }
    setShowIntro(false);
    setIsReplayIntro(false);
  };

  const handleReplayIntro = () => {
    setIsReplayIntro(true);
    setShowIntro(true);
  };

  const isSuspended = user?.status === 'suspended';
  const isAppealPending = user?.status === 'appeal_pending';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F8F2] text-[#202B28] font-sans">
      {showIntro && <CinematicIntro onComplete={handleCompleteIntro} isReplay={isReplayIntro} />}
      {/* Google Maps Platform Quota Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-[#FEF6E6] border-b border-[#F2B544]/40 text-[#124C3B] px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-xs">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-[#124C3B]"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Navigation Bar */}
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        openAuthModal={() => setAuthModalOpen(true)}
        openVoiceAssistant={() => setVoiceAssistantOpen(true)}
      />

      <OfflineIndicator />

      {/* Account Suspension / Appeal Status Banner */}
      {(isSuspended || isAppealPending) && (
        <div className="bg-[#FEF6E6] border-b border-[#F2B544]/50 px-4 py-3">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start sm:items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#F2B544] shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <div className="font-bold text-[#124C3B] font-display">
                  {isAppealPending
                    ? 'Account Appeal Under Administrative Review'
                    : 'Account Under Temporary Administrative Inquiry'}
                </div>
                <p className="text-[#52605B] text-[11px] mt-0.5">
                  {user?.suspensionReason ||
                    'In accordance with KaamSaathi Trust & Safety guidelines, automated AI bans are strictly prohibited. Every action requires human review.'}
                </p>
              </div>
            </div>

            <div className="shrink-0 flex items-center gap-2">
              {isAppealPending ? (
                <span className="px-3 py-1 bg-white text-[#124C3B] border border-[#E7EBE5] rounded-lg font-bold font-mono text-[11px] flex items-center gap-1">
                  <Scale className="w-3.5 h-3.5 text-[#0D9488]" />
                  <span>Appeal Inquest Active</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setAppealModalOpen(true)}
                  className="px-3.5 py-1.5 bg-[#124C3B] hover:bg-[#0e3c2f] text-white rounded-lg font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-1.5"
                >
                  <Scale className="w-3.5 h-3.5 text-[#F2B544]" />
                  <span>Submit Formal Appeal</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {currentTab === 'home' && (
          <LandingHero
            onNavigateToTab={setCurrentTab}
            onOpenVoiceAssistant={() => setVoiceAssistantOpen(true)}
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onReplayIntro={handleReplayIntro}
          />
        )}

        {currentTab === 'dashboard' && (
          <WorkerDashboardView
            onNavigateToTab={setCurrentTab}
            onOpenVoiceAssistant={() => setVoiceAssistantOpen(true)}
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onOpenLearningCategory={(cat) => {
              setSelectedLearningCategory(cat);
              setCurrentTab('learn');
            }}
          />
        )}

        {currentTab === 'jobs' && (
          <NearbyJobsView onOpenVoiceAssistant={() => setVoiceAssistantOpen(true)} />
        )}

        {currentTab === 'diary' && <WorkDiaryView onOpenAuthModal={() => setAuthModalOpen(true)} />}

        {currentTab === 'schemes' && <GovernmentSchemesView />}

        {currentTab === 'learn' && <LearningNewsView initialCategory={selectedLearningCategory} />}

        {currentTab === 'guide' && (
          <KaamSaathiAiGuide
            onNavigateToTab={setCurrentTab}
            onOpenVoiceAssistant={() => setVoiceAssistantOpen(true)}
          />
        )}

        {currentTab === 'safety' && <SafetySosView onOpenAuthModal={() => setAuthModalOpen(true)} />}

        {currentTab === 'employer' && <EmployerPortalView onOpenAuthModal={() => setAuthModalOpen(true)} />}

        {currentTab === 'admin' && <AdminInvestigationView />}
      </main>

      {/* Clean Floating KaamSaathi Dost Trigger */}
      <button
        type="button"
        onClick={() => setVoiceAssistantOpen(true)}
        className="fixed bottom-5 right-5 z-40 bg-[#124C3B] hover:bg-[#0e3c2f] text-[#F8F8F2] p-3.5 sm:px-5 sm:py-3.5 rounded-full shadow-xl border border-[#F2B544]/35 flex items-center gap-2.5 transition-transform hover:scale-105 cursor-pointer"
        title="KaamSaathi Dost (Voice Assistant)"
      >
        <div className="w-7 h-7 rounded-full bg-[#F2B544] flex items-center justify-center">
          <Mic className="w-3.5 h-3.5 text-[#124C3B]" />
        </div>
        <span className="hidden sm:inline font-bold text-xs tracking-wide">
          Ask Dost (EN / HI / KN)
        </span>
      </button>

      {/* Voice Assistant Modal */}
      <KaamSaathiDost
        isOpen={voiceAssistantOpen}
        onClose={() => setVoiceAssistantOpen(false)}
        onNavigateToTab={setCurrentTab}
      />

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      {/* Statutory Account Appeal Modal */}
      <AppealModal
        isOpen={appealModalOpen}
        onClose={() => setAppealModalOpen(false)}
        onAppealSubmitted={() => {
          setAppealModalOpen(false);
        }}
      />

      {/* Real-Time Job Notifications Drawer */}
      <NotificationDrawer
        onNavigateToJob={() => {
          setCurrentTab('jobs');
        }}
      />

      {/* Editorial Footer */}
      <footer className="bg-white border-t border-[#E7EBE5] mt-12 py-8 text-xs text-[#52605B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2.5">
              <KaamSaathiLogo variant="horizontal" theme="light" size="sm" />
              <span aria-hidden="true">·</span>
              <span>Every Skill. Every Opportunity. One Ecosystem.</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs">
              <button type="button" onClick={handleReplayIntro} className="hover:text-[#124C3B] cursor-pointer">
                Replay Intro
              </button>
              <button type="button" onClick={() => setCurrentTab('guide')} className="hover:text-[#124C3B] cursor-pointer">
                AI Guide
              </button>
              <button type="button" onClick={() => setCurrentTab('schemes')} className="hover:text-[#124C3B] cursor-pointer">
                Government Schemes
              </button>
              <button type="button" onClick={() => setCurrentTab('learn')} className="hover:text-[#124C3B] cursor-pointer">
                Learning Universe
              </button>
              <button type="button" onClick={() => setCurrentTab('safety')} className="hover:text-[#124C3B] cursor-pointer">
                Helpline: 14434
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="hover:text-[#124C3B] cursor-pointer text-[#0D9488] font-semibold"
              >
                {user ? 'Account' : 'Sign In'}
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E7EBE5] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#52605B]">
            <p>
              KaamSaathi AI Platform · Privacy-first worker ledger & verification compliant with India's DPDP Act (2023).
            </p>
            <p className="font-mono">
              Bengaluru · Mysuru · All India
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <NotificationProvider>
          <MainAppContent />
        </NotificationProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
