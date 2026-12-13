import React, { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { MEDIA_ASSETS } from '../../lib/mediaAssets.ts';
import { EcosystemVisualizer } from './EcosystemVisualizer.tsx';
import { KaamSaathiLogo } from '../brand/KaamSaathiLogo.tsx';
import {
  RevealBlock,
  SafeImage,
  VoiceOrbIllustration,
} from '../ui/MotionPrimitives.tsx';
import {
  Compass,
  Building2,
  CheckCircle2,
  ArrowRight,
  Mic,
  Play,
  QrCode,
  Scale,
  GraduationCap,
  Users,
  Sparkles,
  ShieldCheck,
  Clock,
  AlertCircle,
  CalendarCheck,
  Briefcase,
} from 'lucide-react';

interface LandingHeroProps {
  onNavigateToTab: (tab: string) => void;
  onOpenVoiceAssistant: () => void;
  onOpenAuthModal: () => void;
  onReplayIntro?: () => void;
}

type JourneyRole = 'workers' | 'employers' | 'organizations';

const JOURNEY_STEPS: Record<
  JourneyRole,
  {
    headline: string;
    subtitle: string;
    ctaLabel: string;
    ctaTab: string;
    steps: Array<{ num: string; title: string; detail: string }>;
  }
> = {
  workers: {
    headline: 'For Daily-Wage Workers, Skilled Trades & Service Professionals',
    subtitle:
      'Find nearby opportunities, maintain your own attendance & payment ledger, and build skills at your own pace.',
    ctaLabel: 'Open Worker Hub & Job Radar',
    ctaTab: 'jobs',
    steps: [
      {
        num: '01',
        title: 'Create Your KaamSaathi Identity',
        detail:
          'Add your trade, experience, availability, and city/PIN code. Verification status stays clearly marked at every stage.',
      },
      {
        num: '02',
        title: 'Discover Local Jobs & Apply Directly',
        detail:
          'Filter openings within 2–50 km by occupation, daily or monthly rate, shift type, and clear sample-listing labels.',
      },
      {
        num: '03',
        title: 'Track Work, Collect via UPI QR & Upskill',
        detail:
          'Record daily attendance, generate instant UPI QR collection codes, and bridge skill gaps with Learning Universe courses.',
      },
    ],
  },
  employers: {
    headline: 'For Contractors, Site Managers & Local Employers',
    subtitle:
      'Post accurate site requirements, discover skilled talent by trade and city, and confirm attendance cleanly.',
    ctaLabel: 'Open Workforce Command Centre',
    ctaTab: 'employer',
    steps: [
      {
        num: '01',
        title: 'Publish Clear Worksite Listings',
        detail:
          'Specify exact area, PIN code, wage terms, required trade skills, and openings on the interactive job map.',
      },
      {
        num: '02',
        title: 'Shortlist & Coordinate Teams',
        detail:
          'Review applicants, search privacy-protected skilled profiles, and keep hiring pipelines structured.',
      },
      {
        num: '03',
        title: 'Confirm Attendance & Acknowledge Wages',
        detail:
          'Mark site attendance logs as employer-confirmed so workers and contractors share one transparent work record.',
      },
    ],
  },
  organizations: {
    headline: 'For Growing Businesses, Fleet Operators & Enterprises',
    subtitle:
      'Build dependable multi-trade teams across projects with structured safety education and transparent compliance.',
    ctaLabel: 'Explore Workforce Command Centre',
    ctaTab: 'employer',
    steps: [
      {
        num: '01',
        title: 'Discover Multi-Trade Capacity',
        detail:
          'Find electricians, plumbers, technicians, carpenters, painters, drivers, and site teams across regions.',
      },
      {
        num: '02',
        title: 'Standardize Safety & Onboarding',
        detail:
          'Align site teams with structured PPE, electrical hazard, and workplace communication modules in EN, HI, and KN.',
      },
      {
        num: '03',
        title: 'Maintain Auditable Trust Records',
        detail:
          'Keep attendance confirmations, workplace grievance channels, and compliance checks transparent and human-reviewed.',
      },
    ],
  },
};

export const LandingHero: React.FC<LandingHeroProps> = ({
  onNavigateToTab,
  onOpenVoiceAssistant,
  onOpenAuthModal,
  onReplayIntro,
}) => {
  const { language, t } = useLanguage();
  const { user, role } = useAuth();
  const [journeyRole, setJourneyRole] = useState<JourneyRole>('workers');

  const activeJourney = JOURNEY_STEPS[journeyRole];

  return (
    <div className="space-y-16 sm:space-y-20 pb-8">
      {/* A. HERO SECTION */}
      <section className="ks-animate-fade-up bg-white rounded-3xl border border-[#E7EBE5] overflow-hidden shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Column */}
          <div className="lg:col-span-6 p-6 sm:p-10 lg:p-12 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#53615C]">
                <div className="flex items-center gap-2">
                  <KaamSaathiLogo variant="icon" theme="light" size="sm" />
                  <span className="font-semibold text-[#124C3B]">
                    Every Skill. Every Opportunity. One Ecosystem.
                  </span>
                </div>
                <span>EN · हिंदी · ಕನ್ನಡ</span>
              </div>

              <h1 className="text-[clamp(2rem,3.6vw,3.35rem)] font-extrabold tracking-tight text-[#202B28] font-display leading-[1.1] text-balance">
                Work Has No Boundaries.{' '}
                <span className="text-[#124C3B]">Opportunity Shouldn&apos;t Either.</span>
              </h1>

              <p className="text-sm sm:text-base text-[#53615C] max-w-xl leading-relaxed">
                Discover opportunities, connect with the right people, manage work and build skills — all in one connected ecosystem.
              </p>

              <p className="text-sm font-semibold text-[#124C3B] leading-snug">
                {language === 'kn'
                  ? 'ಪ್ರತಿ ಕೌಶಲ್ಯಕ್ಕೂ ಗೌರವ, ಪ್ರತಿ ಉದ್ಯೋಗಕ್ಕೂ ಪಾರದರ್ಶಕ ಮಾರ್ಗ.'
                  : language === 'hi'
                  ? t.hindiIdentity
                  : 'Connecting people, work and possibilities across trades, services, contractors, and enterprises.'}
              </p>
            </div>

            {/* Clear Primary & Secondary CTAs */}
            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateToTab('jobs')}
                  className="px-6 py-3 bg-[#124C3B] hover:bg-[#0C362A] text-white font-semibold rounded-xl text-sm transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Compass className="w-4 h-4 text-[#F2B544]" />
                  <span>Explore KaamSaathi</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="px-5 py-3 bg-[#F2B544] hover:bg-[#E0A332] text-[#202B28] font-bold rounded-xl text-sm transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-4 h-4" />
                  <span>{user ? 'My Ecosystem Account' : 'Join the Ecosystem'}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenVoiceAssistant}
                  className="px-4 py-3 bg-[#E9F2EE] hover:bg-[#DCEBE4] text-[#124C3B] font-semibold rounded-xl text-sm transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap border border-[#124C3B]/15"
                >
                  <Mic className="w-4 h-4 text-[#0D9488]" />
                  <span>Ask Dost AI</span>
                </button>
              </div>

              <div className="pt-3 border-t border-[#E7EBE5] flex flex-wrap items-center justify-between gap-2 text-xs text-[#53615C]">
                <div>
                  {user ? (
                    <span>
                      Signed in as <strong className="text-[#202B28]">{user.name}</strong> ({role})
                    </span>
                  ) : (
                    <span>For workers, skilled trades, drivers, contractors &amp; businesses</span>
                  )}
                </div>
                <div className="flex items-center gap-4">
                  {user && (
                    <button
                      type="button"
                      onClick={() => onNavigateToTab(role === 'employer' ? 'employer' : 'dashboard')}
                      className="text-[#124C3B] font-semibold hover:underline cursor-pointer"
                    >
                      Open Workspace →
                    </button>
                  )}
                  {onReplayIntro && (
                    <button
                      type="button"
                      onClick={onReplayIntro}
                      className="text-[#0D9488] font-semibold hover:underline cursor-pointer"
                    >
                      Watch Brand Intro
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Multi-Trade & Employer Visual Collage */}
          <div className="lg:col-span-6 relative min-h-[360px] lg:min-h-full bg-[#124C3B]">
            <SafeImage
              src={MEDIA_ASSETS.heroWorksiteTeam}
              alt="Skilled tradespeople, engineers, and site managers collaborating together"
              loading="eager"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0C261E]/95 via-[#0C261E]/25 to-transparent" />

            <div className="absolute bottom-4 left-4 right-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateToTab('jobs')}
                className="text-left bg-white/95 backdrop-blur-sm p-3 rounded-xl border border-[#E7EBE5] hover:border-[#0D9488] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-[11px] text-[#53615C]">
                  <span className="font-semibold text-[#124C3B]">Location-Accurate Discovery</span>
                  <Compass className="w-3.5 h-3.5 text-[#0D9488]" />
                </div>
                <p className="text-xs font-bold text-[#202B28] mt-1">
                  2 km – 50 km Job Radar &amp; PIN Search
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigateToTab('employer')}
                className="text-left bg-white/95 backdrop-blur-sm p-3 rounded-xl border border-[#E7EBE5] hover:border-[#0D9488] transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-[11px] text-[#53615C]">
                  <span className="font-semibold text-[#124C3B]">Employers &amp; Organizations</span>
                  <Building2 className="w-3.5 h-3.5 text-[#B57A12]" />
                </div>
                <p className="text-xs font-bold text-[#202B28] mt-1">
                  Workforce Command Centre
                </p>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* MULTI-PROFESSION WORKFORCE GALLERY — BEYOND SINGLE-TRADE STEREOTYPES */}
      <RevealBlock>
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#0D9488]">Every Profession. Equal Dignity.</p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#202B28] font-display">
                Built for workers, specialists, entrepreneurs &amp; growing organizations
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateToTab('jobs')}
              className="text-xs font-semibold text-[#124C3B] hover:underline flex items-center gap-1 cursor-pointer self-start sm:self-auto"
            >
              <span>Browse open roles across categories</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                img: MEDIA_ASSETS.professionHealthcareOffice,
                title: 'Healthcare & Operations',
                subtitle: 'Clinic staff, logistics coordinators, facility specialists',
              },
              {
                img: MEDIA_ASSETS.entrepreneurSmallBusiness,
                title: 'Small Businesses & Studios',
                subtitle: 'Workshop owners, service founders & independent teams',
              },
              {
                img: MEDIA_ASSETS.tradeElectricianPlumbing,
                title: 'Technicians & Skilled Trades',
                subtitle: 'Electricians, plumbers, mechanics & field engineers',
              },
              {
                img: MEDIA_ASSETS.sceneDiverseIndiaMorning,
                title: 'Enterprises & City Corridors',
                subtitle: 'Multi-location hiring across Bengaluru, Mysuru & India',
              },
            ].map((card) => (
              <div
                key={card.title}
                className="bg-white rounded-2xl border border-[#E7EBE5] overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[#EFF0E8] overflow-hidden">
                  <SafeImage
                    src={card.img}
                    alt={card.title}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 space-y-1">
                  <h3 className="font-bold text-sm text-[#202B28] font-display">{card.title}</h3>
                  <p className="text-xs text-[#53615C] leading-relaxed">{card.subtitle}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </RevealBlock>

      {/* B. THE PROBLEM */}
      <RevealBlock>
        <section className="space-y-6">
          <div className="max-w-3xl space-y-2">
            <p className="text-xs font-semibold text-[#0D9488] tracking-wide">Why KaamSaathi Exists</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#202B28] font-display tracking-tight">
              Talent Is Everywhere. Opportunities Are Not Always Connected.
            </h2>
            <p className="text-sm text-[#53615C] leading-relaxed">
              Across offices, workshops, clinics, delivery routes, construction projects, and growing enterprises, capable people and serious employers lose time and trust to disconnected systems.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                num: '01.',
                title: 'Fragmented Job Discovery',
                desc: 'Skilled professionals rely on word of mouth or scattered middlemen instead of transparent local matching.',
              },
              {
                num: '02.',
                title: 'Unclear Worksite Expectations',
                desc: 'Listings often omit exact work locations, shift terms, or whether a listing is verified.',
              },
              {
                num: '03.',
                title: 'Missing Work & Payment Records',
                desc: 'Verbal attendance and informal cash settlements make it hard to track agreed wages and pending dues.',
              },
              {
                num: '04.',
                title: 'Hiring & Roster Friction',
                desc: 'Contractors and businesses struggle to verify availability, manage attendance, and coordinate multi-trade teams.',
              },
              {
                num: '05.',
                title: 'Inaccessible Career Learning',
                desc: 'Practical safety training, tool mastery, and welfare awareness rarely reach users in everyday Hindi, Kannada, or English.',
              },
              {
                num: '06.',
                title: 'Skills-to-Opportunity Gap',
                desc: 'Workers rarely see which specific practical skills bridge their current trade experience to better roles.',
              },
            ].map((item) => (
              <div
                key={item.num}
                className="bg-white rounded-2xl p-5 border border-[#E7EBE5] space-y-2"
              >
                <span className="font-mono text-xs font-bold text-[#0D9488]">{item.num}</span>
                <h3 className="font-bold text-base text-[#202B28] font-display">{item.title}</h3>
                <p className="text-xs text-[#53615C] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </RevealBlock>

      {/* C. THE SOLUTION — SIX PILLARS */}
      <RevealBlock>
        <section className="bg-white rounded-3xl border border-[#E7EBE5] p-6 sm:p-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#0D9488]">One Platform. A Stronger Workforce.</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#202B28] font-display">
                Six connected pillars built for daily reliability
              </h2>
            </div>
            <span className="text-xs text-[#53615C]">
              Every pillar links to a working module below
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                num: '01.',
                title: 'Discover Opportunities',
                desc: 'Search verified openings by city, locality, PIN code, or 2–50 km GPS radius with transparent sample markers.',
                icon: <Compass className="w-5 h-5 text-[#0D9488]" />,
                tab: 'jobs',
                cta: 'Open Job Radar',
              },
              {
                num: '02.',
                title: 'Hire Talent',
                desc: 'Publish structured roles, discover skilled professionals by trade and availability, and manage applicants cleanly.',
                icon: <Briefcase className="w-5 h-5 text-[#124C3B]" />,
                tab: 'employer',
                cta: 'Open Workforce Console',
              },
              {
                num: '03.',
                title: 'Manage Work',
                desc: 'Record daily attendance, overtime hours, and employer-confirmed site entries without paper notebooks.',
                icon: <CalendarCheck className="w-5 h-5 text-[#0D9488]" />,
                tab: 'diary',
                cta: 'Open Work Diary',
              },
              {
                num: '04.',
                title: 'Track Earnings',
                desc: 'Maintain clear daily rate calculations, generate NPCI UPI QR collection codes, and export wage statements.',
                icon: <QrCode className="w-5 h-5 text-[#B57A12]" />,
                tab: 'diary',
                cta: 'Track Wages & UPI QR',
              },
              {
                num: '05.',
                title: 'Learn & Grow',
                desc: 'Watch trade & safety masterclasses, follow step-by-step AI Guide tutorials, and close skill gaps.',
                icon: <GraduationCap className="w-5 h-5 text-[#124C3B]" />,
                tab: 'learn',
                cta: 'Open Learning Universe',
              },
              {
                num: '06.',
                title: 'Build Your Future',
                desc: 'Use the AI Career Companion, browse official welfare schemes, and access 14434 safety support.',
                icon: <Sparkles className="w-5 h-5 text-[#0D9488]" />,
                tab: 'dashboard',
                cta: 'Open Career Bridge',
              },
            ].map((pillar) => (
              <div
                key={pillar.num}
                className="rounded-2xl p-5 bg-[#F8F8F2] border border-[#E7EBE5] flex flex-col justify-between space-y-4 hover:border-[#0D9488] transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-xl bg-white border border-[#E7EBE5] flex items-center justify-center">
                      {pillar.icon}
                    </div>
                    <span className="font-mono text-xs font-bold text-[#124C3B]">{pillar.num}</span>
                  </div>
                  <h3 className="font-bold text-base text-[#202B28] font-display">{pillar.title}</h3>
                  <p className="text-xs text-[#53615C] leading-relaxed">{pillar.desc}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigateToTab(pillar.tab)}
                  className="text-xs font-semibold text-[#124C3B] hover:text-[#0D9488] flex items-center gap-1 cursor-pointer self-start"
                >
                  <span>{pillar.cta}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </RevealBlock>

      {/* D. HOW IT WORKS — INTERACTIVE 3-JOURNEY STEPPER */}
      <RevealBlock>
        <section className="space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#0D9488]">How It Works</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#202B28] font-display mt-1">
                Built around your role in the workforce
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-[#E7EBE5]">
              {(
                [
                  { id: 'workers', label: 'Workers & Professionals' },
                  { id: 'employers', label: 'Employers & Contractors' },
                  { id: 'organizations', label: 'Businesses & Organizations' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setJourneyRole(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    journeyRole === tab.id
                      ? 'bg-[#124C3B] text-white'
                      : 'text-[#53615C] hover:text-[#202B28]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-[#E7EBE5] p-6 sm:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#E7EBE5]">
              <div>
                <h3 className="text-lg sm:text-xl font-extrabold text-[#202B28] font-display">
                  {activeJourney.headline}
                </h3>
                <p className="text-xs sm:text-sm text-[#53615C] mt-1">{activeJourney.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToTab(activeJourney.ctaTab)}
                className="px-5 py-2.5 bg-[#124C3B] hover:bg-[#0C362A] text-white text-xs font-semibold rounded-xl flex items-center gap-2 cursor-pointer shrink-0 self-start md:self-center"
              >
                <span>{activeJourney.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {activeJourney.steps.map((step) => (
                <div
                  key={step.num}
                  className="bg-[#F8F8F2] rounded-2xl p-5 border border-[#E7EBE5] space-y-2"
                >
                  <span className="font-mono text-sm font-bold text-[#0D9488]">{step.num}</span>
                  <h4 className="font-bold text-base text-[#202B28] font-display">{step.title}</h4>
                  <p className="text-xs text-[#53615C] leading-relaxed">{step.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </RevealBlock>

      {/* E. THE CONNECTED ECOSYSTEM */}
      <RevealBlock>
        <EcosystemVisualizer onNavigateToTab={onNavigateToTab} />
      </RevealBlock>

      {/* F. TRUST AND TRANSPARENCY — HONEST STATUS DISTINCTION */}
      <RevealBlock>
        <section className="bg-white rounded-3xl border border-[#E7EBE5] p-6 sm:p-10 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0D9488]">
                <Scale className="w-4 h-4" />
                <span>Trust &amp; Transparency Architecture</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#202B28] font-display">
                Every status on KaamSaathi says exactly what it is
              </h2>
              <p className="text-xs sm:text-sm text-[#53615C] leading-relaxed">
                We never present self-reported records as independently verified, and payment acknowledgements never replace bank settlement proof.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigateToTab('safety')}
              className="px-4 py-2.5 bg-[#E9F2EE] hover:bg-[#DCEBE4] text-[#124C3B] text-xs font-semibold rounded-xl cursor-pointer self-start lg:self-auto"
            >
              Open Safety &amp; Grievance Desk
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl p-4 bg-[#E9F2EE]/55 border border-[#0D9488]/25 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#124C3B]">
                <ShieldCheck className="w-4 h-4 text-[#0D9488]" />
                <span>Verified vs KYC Pending</span>
              </div>
              <p className="text-xs text-[#53615C] leading-relaxed">
                Verification badges appear only after completed KYC or employer GSTIN checks. New accounts stay clearly labeled KYC Pending / Unverified.
              </p>
            </div>

            <div className="rounded-2xl p-4 bg-[#F8F8F2] border border-[#E7EBE5] space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#202B28]">
                <Clock className="w-4 h-4 text-[#53615C]" />
                <span>Worker-Reported</span>
              </div>
              <p className="text-xs text-[#53615C] leading-relaxed">
                Attendance hours and cash or UPI payments logged by a worker are timestamped clearly as Worker-Reported until confirmed by the employer.
              </p>
            </div>

            <div className="rounded-2xl p-4 bg-[#E9F2EE]/40 border border-[#E7EBE5] space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#124C3B]">
                <CheckCircle2 className="w-4 h-4 text-[#0D9488]" />
                <span>Employer-Confirmed</span>
              </div>
              <p className="text-xs text-[#53615C] leading-relaxed">
                Indicates an authenticated employer reviewed and confirmed the logged shift. Payment acknowledgement logs are never proof of a bank transfer.
              </p>
            </div>

            <div className="rounded-2xl p-4 bg-[#FEF6E6]/60 border border-[#F2B544]/40 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#8A5A00]">
                <AlertCircle className="w-4 h-4 text-[#B57A12]" />
                <span>Disputed / Under Review</span>
              </div>
              <p className="text-xs text-[#53615C] leading-relaxed">
                Wage or site disputes lock into audit-logged review with SHA-256 evidence records and mandatory human oversight before any account action.
              </p>
            </div>
          </div>
        </section>
      </RevealBlock>

      {/* G. LEARNING AND GROWTH + VOICE AI */}
      <RevealBlock>
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-white rounded-3xl border border-[#E7EBE5] p-6 sm:p-8 space-y-5 flex flex-col justify-between">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#0D9488]">KaamSaathi Learning Universe</p>
              <h2 className="text-2xl font-extrabold text-[#202B28] font-display">
                Skill &amp; Safety Masterclasses in Hindi, Kannada &amp; English
              </h2>
              <p className="text-xs sm:text-sm text-[#53615C] leading-relaxed">
                Structured video tracks, 3D-style PPE safety explainers, interactive chapters, and short quizzes linked directly to your Career Bridge goals.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {[
                {
                  img: MEDIA_ASSETS.learningSafetyIllustration,
                  title: 'Site PPE & Hazard Safety',
                  meta: 'Safety · Visual Chapters',
                },
                {
                  img: MEDIA_ASSETS.skillTrainingWorkshop,
                  title: 'Electrical & Plumbing Mastery',
                  meta: 'Trade Workshop · HI/KN/EN',
                },
                {
                  img: MEDIA_ASSETS.tradeCarpentryPainting,
                  title: 'Joinery, Finishing & Estimating',
                  meta: 'Craft · Quiz Checkpoints',
                },
              ].map((card) => (
                <button
                  key={card.title}
                  type="button"
                  onClick={() => onNavigateToTab('learn')}
                  className="text-left group rounded-2xl border border-[#E7EBE5] overflow-hidden bg-[#F8F8F2] hover:border-[#0D9488] transition-colors cursor-pointer"
                >
                  <div className="aspect-video relative bg-[#124C3B]">
                    <SafeImage src={card.img} alt={card.title} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center">
                      <div className="w-8 h-8 rounded-full bg-white/95 text-[#124C3B] flex items-center justify-center">
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </div>
                    </div>
                  </div>
                  <div className="p-3 space-y-1">
                    <span className="text-[11px] text-[#53615C] block">{card.meta}</span>
                    <span className="font-bold text-xs text-[#202B28] block leading-snug">
                      {card.title}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateToTab('learn')}
                className="px-5 py-2.5 bg-[#124C3B] hover:bg-[#0C362A] text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center gap-2"
              >
                <span>Open Learning Universe</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateToTab('guide')}
                className="px-4 py-2.5 bg-[#EFF0E8] hover:bg-[#E2E4D9] text-[#202B28] text-xs font-semibold rounded-xl cursor-pointer"
              >
                Explore AI Digital Guide
              </button>
            </div>
          </div>

          {/* Voice Companion Card */}
          <div className="lg:col-span-5 bg-[#124C3B] text-[#F8F8F2] rounded-3xl p-6 sm:p-8 flex flex-col justify-between space-y-5">
            <div className="flex items-start gap-4">
              <VoiceOrbIllustration state="listening" size="md" />
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#F2B544]">Multilingual Voice Assistant</p>
                <h3 className="text-xl font-extrabold font-display text-white">
                  KaamSaathi Dost
                </h3>
                <p className="text-xs text-[#D4E4DE] leading-relaxed">
                  Speak naturally in Hindi, Kannada, or English to search jobs, check pending wages, learn schemes, or prepare attendance entries—with explicit confirmation before saving.
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              {[
                '“मेरा कितना पैसा बकाया है?”',
                '“ನನ್ನ ಹತ್ತಿರದ ಎಲೆಕ್ಟ್ರಿಷಿಯನ್ ಕೆಲಸ ತೋರಿಸಿ”',
                '“Suggest a safety course for electrical panel work”',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={onOpenVoiceAssistant}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[#F8F8F2] transition-colors cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenVoiceAssistant}
              className="w-full py-2.5 bg-[#F2B544] hover:bg-[#E0A332] text-[#202B28] font-bold rounded-xl text-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <Mic className="w-4 h-4" />
              <span>Start Voice Session (HI / KN / EN)</span>
            </button>
          </div>
        </section>
      </RevealBlock>

      {/* H. OUR MISSION */}
      <RevealBlock>
        <section className="bg-[#124C3B] text-white rounded-3xl p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <p className="text-xs font-semibold text-[#F2B544]">Our Mission</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-balance">
              Building a Future Where Every Skill Has an Opportunity.
            </h2>
            <p className="text-xs sm:text-sm text-[#D9E6E1] leading-relaxed">
              Connecting people, work and possibilities across workers, skilled trades, contractors, and enterprises with dignity, privacy, and everyday clarity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-6 py-3 bg-[#F2B544] hover:bg-[#E0A332] text-[#202B28] font-bold rounded-xl text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              {user ? 'Open Profile & Identity' : 'Join the Ecosystem'}
            </button>
            {onReplayIntro && (
              <button
                type="button"
                onClick={onReplayIntro}
                className="px-5 py-3 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold rounded-xl text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Replay Intro Film
              </button>
            )}
          </div>
        </section>
      </RevealBlock>
    </div>
  );
};
