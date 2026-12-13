import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { useNotifications } from '../../context/NotificationContext.tsx';
import { LanguageCode } from '../../types/index.ts';
import { KaamSaathiLogo } from '../brand/KaamSaathiLogo.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import {
  ShieldCheck,
  UserCheck,
  Building2,
  HardHat,
  Mic,
  ChevronDown,
  Globe,
  Bell,
  Menu,
  X,
  LayoutDashboard,
} from 'lucide-react';

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  openAuthModal: () => void;
  openVoiceAssistant: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  openAuthModal,
  openVoiceAssistant,
}) => {
  const { user, role } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { unreadCount, setIsDrawerOpen } = useNotifications();
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryLinks = [
    { id: 'jobs', label: t.nearbyJobs },
    { id: 'employer', label: t.forEmployers },
    { id: 'diary', label: t.workDiary },
    { id: 'guide', label: t.aiGuide },
    { id: 'schemes', label: t.govSchemes },
    { id: 'learn', label: t.learning },
    { id: 'safety', label: t.safetyComplaints },
  ];

  const handleNav = (id: string) => {
    setCurrentTab(id);
    setMobileMenuOpen(false);
  };

  const handleLangChange = (code: LanguageCode) => {
    setLanguage(code);
    setLangMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F8F8F2]/95 backdrop-blur-md border-b border-[#E7EBE5]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 lg:gap-8 h-16">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            onClick={() => handleNav('home')}
            className="flex items-center text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#124C3B] rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <KaamSaathiLogo variant="horizontal" theme="light" size="md" />
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-5 text-[13px] font-medium text-[#53615C] overflow-x-auto no-scrollbar"
          >
            {user && role === 'worker' && (
              <button
                onClick={() => handleNav('dashboard')}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1 ${
                  currentTab === 'dashboard'
                    ? 'text-[#124C3B] font-semibold border-[#124C3B]'
                    : 'border-transparent hover:text-[#202B28] hover:border-[#E7EBE5]'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>{t.workerDashboard}</span>
              </button>
            )}

            {primaryLinks.map((link) => (
              <button
                key={link.id}
                onClick={() => handleNav(link.id)}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer ${
                  currentTab === link.id
                    ? 'text-[#124C3B] font-semibold border-[#124C3B]'
                    : 'border-transparent hover:text-[#202B28] hover:border-[#E7EBE5]'
                }`}
              >
                {link.label}
              </button>
            ))}

            {role === 'admin' && (
              <button
                onClick={() => handleNav('admin')}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1 ${
                  currentTab === 'admin'
                    ? 'text-[#124C3B] font-semibold border-[#124C3B]'
                    : 'border-transparent hover:text-[#202B28] hover:border-[#E7EBE5]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#124C3B]" />
                <span>{t.adminPortal}</span>
              </button>
            )}
          </nav>

          {/* Zone 3: Language Selector, PWA Install, Notifications, Dost Voice & Primary Auth Action */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {/* Language Switcher */}
            <div className="relative">
              <button
                onClick={() => setLangMenuOpen(!langMenuOpen)}
                aria-label="Select language"
                className="flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#202B28] bg-white hover:bg-[#EFF0E8] border border-[#E7EBE5] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-[#124C3B]" />
                <span className="uppercase font-mono">{language}</span>
                <ChevronDown className="w-3 h-3 text-[#53615C]" />
              </button>

              {langMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-36 bg-white rounded-xl shadow-lg border border-[#E7EBE5] py-1 text-xs z-50">
                  {[
                    { code: 'hi' as const, label: 'हिन्दी (Hindi)' },
                    { code: 'kn' as const, label: 'ಕನ್ನಡ (Kannada)' },
                    { code: 'en' as const, label: 'English' },
                  ].map((item) => (
                    <button
                      key={item.code}
                      onClick={() => handleLangChange(item.code)}
                      className={`w-full text-left px-3 py-2 hover:bg-[#F8F8F2] flex items-center justify-between cursor-pointer ${
                        language === item.code ? 'font-bold text-[#124C3B] bg-[#E9F2EE]/60' : 'text-[#202B28]'
                      }`}
                    >
                      <span>{item.label}</span>
                      {language === item.code && <span className="text-[#0D9488]">✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Job Match Alerts Bell */}
            <button
              onClick={() => setIsDrawerOpen(true)}
              aria-label="Open job alerts"
              className="relative p-2 text-[#202B28] bg-white hover:bg-[#EFF0E8] border border-[#E7EBE5] rounded-lg transition-colors cursor-pointer shrink-0"
              title="Real-Time Job Match Alerts"
            >
              <Bell className="w-4 h-4 text-[#124C3B]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-[#124C3B] text-[10px] font-mono font-bold text-[#F2B544] tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* Voice AI Trigger */}
            <button
              onClick={openVoiceAssistant}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#124C3B] bg-[#E9F2EE] hover:bg-[#DCEBE4] border border-[#124C3B]/20 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Open KaamSaathi Dost Voice AI"
            >
              <Mic className="w-3.5 h-3.5 text-[#0D9488]" />
              <span>Dost AI</span>
            </button>

            {/* Primary Auth / Profile Action */}
            <button
              onClick={openAuthModal}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                user
                  ? 'bg-white hover:bg-[#EFF0E8] text-[#202B28] border border-[#E7EBE5]'
                  : 'bg-[#124C3B] hover:bg-[#0C362A] text-white'
              }`}
            >
              {user ? (
                role === 'worker' ? (
                  <HardHat className="w-3.5 h-3.5 text-[#B57A12]" />
                ) : role === 'employer' ? (
                  <Building2 className="w-3.5 h-3.5 text-[#0D9488]" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#124C3B]" />
                )
              ) : (
                <UserCheck className="w-3.5 h-3.5 text-[#F2B544]" />
              )}
              <span className="max-w-[110px] truncate">
                {user ? user.name : `${t.signIn} · ${t.getStarted}`}
              </span>
            </button>

            {/* Mobile Hamburger Menu */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 text-[#202B28] bg-white border border-[#E7EBE5] rounded-lg cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Clean Mobile Slide-down Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-[#E7EBE5] px-4 py-3 space-y-1">
          {user && role === 'worker' && (
            <button
              onClick={() => handleNav('dashboard')}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 cursor-pointer ${
                currentTab === 'dashboard' ? 'bg-[#E9F2EE] text-[#124C3B]' : 'text-[#202B28]'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>{t.workerDashboard}</span>
            </button>
          )}
          {primaryLinks.map((link) => (
            <button
              key={link.id}
              onClick={() => handleNav(link.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                currentTab === link.id ? 'bg-[#E9F2EE] text-[#124C3B] font-semibold' : 'text-[#202B28]'
              }`}
            >
              {link.label}
            </button>
          ))}
          {role === 'admin' && (
            <button
              onClick={() => handleNav('admin')}
              className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${
                currentTab === 'admin' ? 'bg-[#E9F2EE] text-[#124C3B]' : 'text-[#124C3B]'
              }`}
            >
              {t.adminPortal}
            </button>
          )}
        </div>
      )}
    </header>
  );
};
