import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MEDIA_ASSETS } from '../../lib/mediaAssets.ts';
import { generateTtsAudio } from '../../services/api.ts';
import { KaamSaathiLogo } from '../brand/KaamSaathiLogo.tsx';
import { SafeImage } from '../ui/MotionPrimitives.tsx';
import { LanguageCode } from '../../types/index.ts';
import {
  ArrowRight,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
  Gauge,
  Captions,
} from 'lucide-react';

interface CinematicIntroProps {
  onComplete: () => void;
  isReplay?: boolean;
}

const CITY_NODES = [
  { id: 'delhi', name: 'Delhi NCR', x: 205, y: 122 },
  { id: 'jaipur', name: 'Jaipur', x: 168, y: 158 },
  { id: 'ahmedabad', name: 'Ahmedabad', x: 132, y: 208 },
  { id: 'mumbai', name: 'Mumbai', x: 145, y: 272 },
  { id: 'pune', name: 'Pune', x: 164, y: 288 },
  { id: 'hyderabad', name: 'Hyderabad', x: 215, y: 285 },
  { id: 'bengaluru', name: 'Bengaluru', x: 196, y: 344 },
  { id: 'mysuru', name: 'Mysuru', x: 184, y: 360 },
  { id: 'chennai', name: 'Chennai', x: 234, y: 348 },
  { id: 'kolkata', name: 'Kolkata', x: 306, y: 208 },
];

const CITY_LINKS: Array<[string, string]> = [
  ['delhi', 'jaipur'],
  ['jaipur', 'ahmedabad'],
  ['ahmedabad', 'mumbai'],
  ['mumbai', 'pune'],
  ['pune', 'hyderabad'],
  ['hyderabad', 'bengaluru'],
  ['bengaluru', 'mysuru'],
  ['bengaluru', 'chennai'],
  ['delhi', 'kolkata'],
  ['kolkata', 'hyderabad'],
];

interface IntroSceneSpec {
  id: string;
  label: string;
  durationMs: number;
  vo: Record<LanguageCode, string>;
}

const SCENES: IntroSceneSpec[] = [
  {
    id: 'world-moves',
    label: 'The World Moves',
    durationMs: 4800,
    vo: {
      hi: 'Har subah, laakhon log ek naye sapne aur ek naye mauke ki talaash mein nikalte hain.',
      en: 'Every morning, millions step forward with a skill, a goal, and a search for the right opportunity.',
      kn: 'ಪ್ರತಿ ದಿನ ಬೆಳಿಗ್ಗೆ ಲಕ್ಷಾಂತರ ಜನರು ಹೊಸ ಕನಸು ಮತ್ತು ಅವಕಾಶದ ಹುಡುಕಾಟದಲ್ಲಿ ಮುನ್ನಡೆಯುತ್ತಾರೆ.',
    },
  },
  {
    id: 'every-skill',
    label: 'Every Skill Has a Story',
    durationMs: 5000,
    vo: {
      hi: 'Har insaan ke paas ek hunar hai... ek sapna hai... aur aage badhne ki ek wajah hai.',
      en: 'From technicians, healthcare staff, and builders to entrepreneurs and teams — every skill carries equal dignity.',
      kn: 'ಪ್ರತಿಯೊಬ್ಬರಲ್ಲೂ ಒಂದು ಕೌಶಲ್ಯವಿದೆ... ಒಂದು ಕನಸಿದೆ... ಮತ್ತು ಮುಂದೆ ಸಾಗಲು ಒಂದು ಕಾರಣವಿದೆ.',
    },
  },
  {
    id: 'challenge',
    label: 'The Challenge',
    durationMs: 4200,
    vo: {
      hi: 'Lekin sahi mauka, bharosemand log aur seekhne ke resources... har kisi tak aasani se nahi pahunchte.',
      en: 'Yet fair opportunities, trusted connections, clear work records, and practical learning do not reach everyone easily.',
      kn: 'ಆದರೆ ಸರಿಯಾದ ಅವಕಾಶ, ನಂಬಿಕಸ್ತ ಸಂಪರ್ಕಗಳು ಮತ್ತು ಕಲಿಕೆಯ ಸಂಪನ್ಮೂಲಗಳು ಎಲ್ಲರಿಗೂ ಸುಲಭವಾಗಿ ಸಿಗುವುದಿಲ್ಲ.',
    },
  },
  {
    id: 'connects',
    label: 'Everything Connects',
    durationMs: 4600,
    vo: {
      hi: 'Isi gap ko kam karne ke liye aaya hai KaamSaathi AI — jahan opportunities, professionals, businesses aur skills ek saath judte hain.',
      en: 'KaamSaathi AI bridges that gap — connecting people, jobs, employers, transparent earnings, and learning in one ecosystem.',
      kn: 'ಈ ಅಂತರವನ್ನು ಕಡಿಮೆ ಮಾಡಲು ಕಾಮ್‌ಸಾಥಿ ಎಐ ಬಂದಿದೆ — ಇಲ್ಲಿ ಉದ್ಯೋಗ, ಕೌಶಲ್ಯ ಮತ್ತು ಉದ್ಯಮಗಳು ಒಂದಾಗುತ್ತವೆ.',
    },
  },
  {
    id: 'brand-reveal',
    label: 'Brand Reveal',
    durationMs: 4600,
    vo: {
      hi: 'KaamSaathi AI. Apne hunar ko mauke se jodiye. Aur apne future ko nayi direction dijiye.',
      en: 'KaamSaathi AI. Every Skill. Every Opportunity. One Ecosystem.',
      kn: 'ಕಾಮ್‌ಸಾಥಿ ಎಐ. ನಿಮ್ಮ ಕೌಶಲ್ಯವನ್ನು ಅವಕಾಶಕ್ಕೆ ಜೋಡಿಸಿ, ಭವಿಷ್ಯಕ್ಕೆ ಹೊಸ ದಿಕ್ಕು ನೀಡಿ.',
    },
  },
];

export const CinematicIntro: React.FC<CinematicIntroProps> = ({ onComplete, isReplay = false }) => {
  const [scene, setScene] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [voLang, setVoLang] = useState<LanguageCode>('hi');
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(false);
  const [voiceSourceNote, setVoiceSourceNote] = useState<string>('Captions active · Sound muted by default');
  const [lowBandwidth, setLowBandwidth] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeSceneSpec = SCENES[scene] || SCENES[0];
  const captionText = activeSceneSpec.vo[voLang] || activeSceneSpec.vo.hi;

  const stopAnyVoice = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const handleFinish = useCallback(() => {
    stopAnyVoice();
    onComplete();
  }, [onComplete, stopAnyVoice]);

  useEffect(() => {
    const mq =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (mq?.matches) {
      setReducedMotion(true);
      setIsPaused(true);
      setScene(SCENES.length - 1);
    }
  }, []);

  // Scene progression timer
  useEffect(() => {
    if (isPaused || reducedMotion) return;

    const currentDuration = activeSceneSpec.durationMs;
    const timeoutId = window.setTimeout(() => {
      if (scene < SCENES.length - 1) {
        setScene((prev) => prev + 1);
      } else {
        handleFinish();
      }
    }, currentDuration);

    return () => window.clearTimeout(timeoutId);
  }, [scene, isPaused, reducedMotion, activeSceneSpec.durationMs, handleFinish]);

  // Play voiceover ONLY after explicit user interaction turns voiceEnabled ON
  useEffect(() => {
    if (!voiceEnabled) {
      stopAnyVoice();
      return;
    }

    let cancelled = false;

    const playSceneNarration = async () => {
      stopAnyVoice();
      const text = activeSceneSpec.vo[voLang] || activeSceneSpec.vo.hi;

      const tts = await generateTtsAudio({ text, language: voLang });
      if (cancelled) return;

      if (tts.available && tts.audioGenerated && tts.audioBase64) {
        try {
          const mime = tts.mimeType || 'audio/wav';
          const audio = new Audio(`data:${mime};base64,${tts.audioBase64}`);
          audioRef.current = audio;
          setVoiceSourceNote(`Gemini AI voice (${voLang.toUpperCase()})`);
          await audio.play();
          return;
        } catch {
          // Fall through cleanly to browser speech synthesis if blocked
        }
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        setVoiceSourceNote(
          tts.reason?.includes('not configured')
            ? `Browser voice fallback · Gemini TTS unconfigured (${voLang.toUpperCase()})`
            : `Browser voice fallback (${voLang.toUpperCase()})`
        );
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = voLang === 'hi' ? 'hi-IN' : voLang === 'kn' ? 'kn-IN' : 'en-IN';
        utter.rate = 0.96;
        window.speechSynthesis.speak(utter);
      } else {
        setVoiceSourceNote('Captions only (audio playback unavailable in this browser)');
      }
    };

    void playSceneNarration();
    return () => {
      cancelled = true;
    };
  }, [voiceEnabled, scene, voLang, activeSceneSpec, stopAnyVoice]);

  // Cleanup audio on unmount
  useEffect(() => () => stopAnyVoice(), [stopAnyVoice]);

  // Keyboard navigation (Escape = Skip, Space = Play/Pause, Arrows = Next/Prev)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleFinish();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((prev) => !prev);
      } else if (e.key === 'ArrowRight') {
        setScene((prev) => Math.min(SCENES.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setScene((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFinish]);

  const cityById = useMemo(() => Object.fromEntries(CITY_NODES.map((c) => [c.id, c])), []);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1713] text-[#F8F8F2] flex flex-col justify-between overflow-y-auto select-none"
      role="dialog"
      aria-modal="true"
      aria-label="KaamSaathi AI Brand Film Introduction"
    >
      {/* Ambient Radial Lighting */}
      <div
        className="pointer-events-none fixed inset-0 opacity-65"
        style={{
          background:
            'radial-gradient(circle at 20% 20%, rgba(13, 148, 136, 0.26), transparent 45%), radial-gradient(circle at 82% 78%, rgba(242, 181, 68, 0.14), transparent 45%)',
        }}
      />

      {/* Top Bar: Brand Identity, Opt-in Voice, Low-Bandwidth, Skip */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-8 pt-4 sm:pt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <KaamSaathiLogo variant="horizontal" theme="dark" size="sm" />
          <span className="hidden md:inline text-[11px] text-[#9FB8AF] border-l border-white/15 pl-3">
            {isReplay ? 'Brand Story Replay' : 'A World That Works Because of People'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Language Switcher for Captions & VO */}
          <div className="flex items-center bg-white/10 rounded-xl p-0.5 border border-white/15 text-[11px] font-semibold">
            {(['hi', 'en', 'kn'] as LanguageCode[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setVoLang(lang)}
                className={`px-2 py-1 rounded-lg cursor-pointer transition-colors ${
                  voLang === lang ? 'bg-[#F2B544] text-[#124C3B]' : 'text-white/80 hover:text-white'
                }`}
              >
                {lang.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Explicit Opt-in Voice Narration Toggle */}
          <button
            type="button"
            onClick={() => setVoiceEnabled((prev) => !prev)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              voiceEnabled
                ? 'bg-[#0D9488] border-[#2DD4BF]/50 text-white'
                : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
            }`}
          >
            {voiceEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#F2B544]" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{voiceEnabled ? 'Narration On' : 'Enable Voice Narration'}</span>
          </button>

          {/* Low-Bandwidth / Lite Toggle */}
          <button
            type="button"
            onClick={() => setLowBandwidth((prev) => !prev)}
            title="Switch between full visuals and low-bandwidth lightweight view"
            className={`hidden sm:flex px-2.5 py-1.5 rounded-xl border text-xs font-medium items-center gap-1.5 cursor-pointer transition-colors ${
              lowBandwidth
                ? 'bg-[#F2B544]/20 border-[#F2B544]/40 text-[#F2B544]'
                : 'bg-white/5 hover:bg-white/15 border-white/15 text-[#D4E4DE]'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>{lowBandwidth ? 'Lite View' : 'Lite'}</span>
          </button>

          <button
            type="button"
            onClick={handleFinish}
            className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Skip Intro</span>
            <SkipForward className="w-3.5 h-3.5 text-[#F2B544]" />
          </button>
        </div>
      </header>

      {/* Main 5-Scene Stage */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 flex items-center justify-center py-5">
        {/* SCENE 1 (0–5s): EVERY DAY, THE WORLD MOVES */}
        {scene === 0 && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-7 items-center ks-animate-fade-up">
            <div className="lg:col-span-6 space-y-4">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#2DD4BF]">
                01 · Every Day, The World Moves
              </p>
              <h1 className="text-3xl sm:text-5xl font-extrabold font-display tracking-tight text-white leading-[1.1]">
                Every morning, millions step forward with skill and purpose.
              </h1>
              <p className="text-sm sm:text-base text-[#C4D6CF] leading-relaxed max-w-lg">
                Across towns, business hubs, clinics, workshops, delivery corridors, and enterprise sites—people keep India moving.
              </p>
              {!lowBandwidth && (
                <div className="rounded-2xl overflow-hidden border border-[#1E3A32] aspect-[16/9] max-w-md bg-[#10211C]">
                  <SafeImage
                    src={MEDIA_ASSETS.sceneDiverseIndiaMorning}
                    alt="Modern Indian city skyline and busy commercial avenue at sunrise"
                    loading="eager"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            <div className="lg:col-span-6 flex items-center justify-center">
              <div className="relative w-full max-w-md aspect-[4/4.1] bg-[#10211C] rounded-3xl border border-[#1E3A32] p-4 flex items-center justify-center">
                <svg viewBox="60 40 310 380" className="w-full h-full" aria-label="Illuminated map of India with workforce corridor connections">
                  <path
                    d="M198 64 L228 84 L222 118 L254 142 L292 152 L322 146 L342 164 L322 188 L314 216 L284 246 L262 288 L244 336 L220 378 L198 402 L180 374 L162 330 L144 278 L122 232 L106 206 L128 184 L138 156 L166 122 L176 88 Z"
                    fill="#142C25"
                    stroke="#235144"
                    strokeWidth="2"
                  />
                  {CITY_LINKS.map(([fromId, toId], idx) => {
                    const from = cityById[fromId];
                    const to = cityById[toId];
                    if (!from || !to) return null;
                    return (
                      <line
                        key={`${fromId}-${toId}`}
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke={idx % 2 === 0 ? '#2DD4BF' : '#F2B544'}
                        strokeOpacity="0.6"
                        strokeWidth="1.6"
                        strokeDasharray="4 4"
                      />
                    );
                  })}
                  {CITY_NODES.map((city) => (
                    <g key={city.id}>
                      <circle cx={city.x} cy={city.y} r="7" fill="#0D9488" fillOpacity="0.24" />
                      <circle cx={city.x} cy={city.y} r="3.4" fill="#F2B544" />
                      <text x={city.x + 7} y={city.y + 3} fill="#D5E3DD" fontSize="9" fontFamily="monospace">
                        {city.name}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          </div>
        )}

        {/* SCENE 2 (5–10s): EVERY SKILL HAS A STORY */}
        {scene === 1 && (
          <div className="w-full space-y-6 ks-animate-fade-up">
            <div className="max-w-3xl space-y-2">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#F2B544]">
                02 · Every Skill Has a Story
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-white">
                Every profession builds progress. Every role deserves dignity.
              </h2>
              <p className="text-sm text-[#C4D6CF]">
                Healthcare specialists, logistics leads, small business owners, electricians, carpenters, service staff, and contractors—united on one respectful platform.
              </p>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  img: MEDIA_ASSETS.professionHealthcareOffice,
                  role: 'Healthcare & Operations',
                  caption: 'Clinic specialists, logistics & office coordinators',
                },
                {
                  img: MEDIA_ASSETS.entrepreneurSmallBusiness,
                  role: 'Entrepreneurs & Studios',
                  caption: 'Small business leads & growing service teams',
                },
                {
                  img: MEDIA_ASSETS.tradeElectricianPlumbing,
                  role: 'Skilled Trades & Techs',
                  caption: 'Certified electricians, plumbers & maintenance pros',
                },
                {
                  img: MEDIA_ASSETS.heroWorksiteTeam,
                  role: 'Contractors & Site Teams',
                  caption: 'Project managers, builders & multi-trade rosters',
                },
              ].map((item) => (
                <div
                  key={item.role}
                  className="bg-[#11241E] border border-[#204037] rounded-2xl overflow-hidden flex flex-col"
                >
                  {!lowBandwidth && (
                    <div className="aspect-[4/3] relative overflow-hidden">
                      <SafeImage
                        src={item.img}
                        alt={item.role}
                        loading="eager"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0B1713]/85 via-transparent to-transparent" />
                    </div>
                  )}
                  <div className="p-3.5 space-y-0.5">
                    <h3 className="text-sm font-bold text-white font-display">{item.role}</h3>
                    <p className="text-[11px] text-[#B7CBC3]">{item.caption}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SCENE 3 (10–14s): THE CHALLENGE */}
        {scene === 2 && (
          <div className="w-full max-w-4xl mx-auto space-y-7 ks-animate-fade-up">
            <div className="text-center space-y-3">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#F2B544]">
                03 · The Challenge
              </p>
              <h2 className="text-3xl sm:text-5xl font-extrabold font-display tracking-tight text-white">
                Talent is everywhere. Access &amp; trust are fragmented.
              </h2>
              <p className="text-sm sm:text-base text-[#C4D6CF] max-w-2xl mx-auto">
                Without a unified system, both people seeking work and businesses hiring talent lose time, visibility, and confidence.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { num: '01', title: 'Scattered Discovery', text: 'Real openings hidden behind informal middlemen and unclear locations.' },
                { num: '02', title: 'Unverified Claims', text: 'Hard to distinguish confirmed work records from unverified promises.' },
                { num: '03', title: 'Missing Records', text: 'Daily hours, overtime, and pending wages lost in paper notebooks.' },
                { num: '04', title: 'Learning Barriers', text: 'Practical safety and upskilling guides rarely tailored in local languages.' },
              ].map((card) => (
                <div
                  key={card.num}
                  className="bg-[#11241E] border border-[#2C4F44] rounded-2xl p-5 space-y-2"
                >
                  <span className="font-mono text-xs font-bold text-[#F2B544]">{card.num}</span>
                  <h3 className="font-bold text-sm text-white font-display">{card.title}</h3>
                  <p className="text-xs text-[#B7CBC3] leading-relaxed">{card.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SCENE 4 (14–19s): EVERYTHING CONNECTS */}
        {scene === 3 && (
          <div className="w-full max-w-4xl mx-auto text-center space-y-7 ks-animate-fade-up">
            <div className="space-y-3">
              <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#2DD4BF]">
                04 · Everything Connects
              </p>
              <h2 className="text-3xl sm:text-5xl font-extrabold font-display tracking-tight text-white">
                People. Opportunities. Employers. Skills. AI.
              </h2>
              <p className="text-sm sm:text-base text-[#C4D6CF] max-w-2xl mx-auto">
                One connected system uniting local jobs, workforce coordination, honest wage records, UPI QR collection, skill growth, and KaamSaathi Dost.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 text-left">
              {[
                { num: '01', name: 'People & Identity', detail: 'Honest profiles with clear KYC & self-reported status' },
                { num: '02', name: 'Local Opportunities', detail: '2–50 km job matching with sample & live distinction' },
                { num: '03', name: 'Businesses & Teams', detail: 'Employers posting roles and confirming attendance' },
                { num: '04', name: 'Work & UPI Records', detail: 'Digital diary with instant NPCI UPI QR collection' },
                { num: '05', name: 'Skill & Welfare Hub', detail: 'Multilingual training + verified .gov.in portals' },
                { num: '06', name: 'Voice AI Companion', detail: 'HI / KN / EN guidance requiring explicit confirmation' },
              ].map((node) => (
                <div
                  key={node.num}
                  className="bg-[#11241E] border border-[#244A3F] rounded-2xl p-4 space-y-1"
                >
                  <span className="font-mono text-xs font-bold text-[#F2B544]">{node.num}</span>
                  <h3 className="text-sm sm:text-base font-bold text-white font-display">{node.name}</h3>
                  <p className="text-xs text-[#B7CBC3]">{node.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SCENE 5 (19–25s): BRAND REVEAL */}
        {scene === 4 && (
          <div className="w-full max-w-3xl mx-auto text-center space-y-6 ks-animate-fade-up">
            <div className="flex justify-center">
              <KaamSaathiLogo variant="icon" theme="dark" size="xl" />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-mono uppercase tracking-[0.22em] text-[#2DD4BF]">
                Connecting People, Work and Possibilities
              </p>
              <h1 className="text-4xl sm:text-6xl font-extrabold font-display tracking-tight text-white leading-[1.08]">
                KaamSaathi <span className="text-[#F2B544]">AI</span>
              </h1>
              <p className="text-lg sm:text-2xl font-bold text-[#D9ECE5] font-display">
                EVERY SKILL. EVERY OPPORTUNITY. ONE ECOSYSTEM.
              </p>
            </div>

            <p className="text-sm text-[#B7CBC3] max-w-xl mx-auto leading-relaxed">
              {reducedMotion
                ? 'Reduced-motion mode is active. Enter whenever you are ready.'
                : 'Built with transparency, respect for every profession, and everyday Indian practicality.'}
            </p>

            <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleFinish}
                className="px-7 py-3 bg-[#F2B544] hover:bg-[#E0A332] text-[#17211E] font-bold rounded-xl text-sm flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span>Enter KaamSaathi AI</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Synchronized Captions, Playback Controls & Honest Preview Notice */}
      <footer className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-8 pb-5 space-y-3">
        {/* Live Synchronized Caption Strip */}
        <div className="bg-[#08120E]/90 border border-[#1E3A32] rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#F8F8F2]">
            <Captions className="w-4 h-4 text-[#F2B544] shrink-0 mt-0.5" />
            <p className="leading-snug font-medium">&ldquo;{captionText}&rdquo;</p>
          </div>
          <span className="text-[11px] font-mono text-[#9FB8AF] shrink-0">
            {voiceEnabled ? voiceSourceNote : `Interactive motion preview · ${voLang.toUpperCase()} captions`}
          </span>
        </div>

        {/* Scene Stepper + Play/Pause Controls */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPaused((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {isPaused ? <Play className="w-3.5 h-3.5 text-[#F2B544]" /> : <Pause className="w-3.5 h-3.5 text-[#F2B544]" />}
              <span>{isPaused ? 'Play' : 'Pause'}</span>
            </button>

            {SCENES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScene(idx)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  scene === idx
                    ? 'bg-[#0D9488] text-white font-semibold'
                    : 'bg-white/5 text-[#9FB8AF] hover:bg-white/15'
                }`}
              >
                {idx + 1}. {s.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-mono text-[#9FB8AF] tabular-nums">
            Scene {scene + 1} / {SCENES.length} · ~23s Story · Space: Pause · Esc: Skip
          </span>
        </div>
      </footer>
    </div>
  );
};
