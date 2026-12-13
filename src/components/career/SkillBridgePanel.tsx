import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import {
  CareerBridgeMode,
  CareerBridgeResponse,
  fetchCareerBridge,
} from '../../services/api.ts';
import {
  Sparkles,
  ArrowRight,
  CheckCircle2,
  BookOpen,
  Briefcase,
  MessageSquare,
  Plus,
  X,
  Info,
  Compass,
} from 'lucide-react';

interface SkillBridgePanelProps {
  onNavigateToTab: (tab: string) => void;
  onOpenLearningCategory?: (category: string) => void;
}

const TARGET_ROLES = [
  'Industrial Electrician & Panel Wiring',
  'Commercial Plumber & Pipe Fitter',
  'Site Foreman & Masonry Lead',
  'Interior Finish & Waterproofing Painter',
  'Modular Carpenter & Joinery Specialist',
  'Commercial Delivery & Fleet Driver',
  'Construction Safety Supervisor',
];

const COMPANION_MODES: Array<{ id: CareerBridgeMode; label: string; helper: string }> = [
  { id: 'bridge', label: 'Skill-to-Opportunity Bridge', helper: 'Compare skills, gaps, courses & jobs' },
  { id: 'explain_requirements', label: 'Job Requirement Explainer', helper: 'Plain breakdown of site expectations' },
  { id: 'interview_prep', label: 'Interview Prep', helper: 'Practical contractor questions & answers' },
  { id: 'profile_coach', label: 'Profile Improver', helper: 'Factual steps to strengthen visibility' },
];

export const SkillBridgePanel: React.FC<SkillBridgePanelProps> = ({
  onNavigateToTab,
  onOpenLearningCategory,
}) => {
  const { workerProfile } = useAuth();
  const { language } = useLanguage();

  const [mode, setMode] = useState<CareerBridgeMode>('bridge');
  const [desiredRole, setDesiredRole] = useState<string>(TARGET_ROLES[0]);
  const [skills, setSkills] = useState<string[]>(() => {
    const initial = [
      ...(workerProfile?.skills || []),
      ...(workerProfile?.occupation ? [workerProfile.occupation] : []),
    ].filter(Boolean);
    return initial.length > 0 ? Array.from(new Set(initial)) : ['Basic Hand Tools', 'Site Safety'];
  });
  const [skillInput, setSkillInput] = useState('');
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CareerBridgeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (workerProfile?.skills?.length || workerProfile?.occupation) {
      const merged = Array.from(
        new Set([
          ...(workerProfile.skills || []),
          ...(workerProfile.occupation ? [workerProfile.occupation] : []),
        ])
      );
      if (merged.length > 0) setSkills(merged);
    }
  }, [workerProfile?.occupation, workerProfile?.skills]);

  const runAnalysis = async (nextMode: CareerBridgeMode = mode) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCareerBridge({
        mode: nextMode,
        desiredRole,
        currentSkills: skills,
        question: question.trim() || undefined,
        language,
      });
      setResult(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to generate career analysis right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runAnalysis('bridge');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addSkill = () => {
    const clean = skillInput.trim();
    if (!clean) return;
    if (!skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkills((prev) => [...prev, clean].slice(0, 12));
    }
    setSkillInput('');
  };

  const removeSkill = (target: string) => {
    setSkills((prev) => prev.filter((s) => s !== target));
  };

  return (
    <section className="bg-white rounded-3xl border border-[#E7EBE5] p-5 sm:p-7 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E7EBE5]">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0D9488]">
            <Sparkles className="w-4 h-4" />
            <span>Personal AI Career Companion &amp; Skill-to-Opportunity Bridge</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#202B28] font-display">
            Connect Your Current Skills to Next Opportunities
          </h2>
          <p className="text-xs text-[#53615C]">
            Inspect what a target role expects, identify practical learning gaps, jump to matching lessons, and practice contractor discussions.
          </p>
        </div>

        <button
          type="button"
          onClick={() => runAnalysis(mode)}
          disabled={loading}
          className="px-5 py-2.5 bg-[#124C3B] hover:bg-[#0C362A] disabled:opacity-60 text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors shrink-0 self-start lg:self-center"
        >
          {loading ? 'Analyzing...' : 'Refresh Career Plan'}
        </button>
      </div>

      {/* Companion Mode Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {COMPANION_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setMode(m.id);
              runAnalysis(m.id);
            }}
            className={`text-left p-3 rounded-2xl border transition-colors cursor-pointer ${
              mode === m.id
                ? 'bg-[#E9F2EE] border-[#0D9488] text-[#124C3B]'
                : 'bg-[#F8F8F2] border-[#E7EBE5] text-[#202B28] hover:border-[#124C3B]/35'
            }`}
          >
            <div className="text-xs font-bold font-display">{m.label}</div>
            <div className="text-[11px] text-[#53615C] mt-0.5">{m.helper}</div>
          </button>
        ))}
      </div>

      {/* Inputs Row: Current Skills + Target Role + Custom Question */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-[#F8F8F2] rounded-2xl p-4 border border-[#E7EBE5]">
        <div className="lg:col-span-5 space-y-2">
          <label className="text-xs font-bold text-[#202B28] block">
            Target Role or Next Career Step
          </label>
          <select
            value={desiredRole}
            onChange={(e) => setDesiredRole(e.target.value)}
            className="w-full px-3 py-2 bg-white border border-[#E7EBE5] rounded-xl text-xs text-[#202B28] focus:outline-none focus:border-[#0D9488]"
          >
            {TARGET_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Optional question (e.g., How do I prepare for MCB board work?)"
            className="w-full px-3 py-2 bg-white border border-[#E7EBE5] rounded-xl text-xs text-[#202B28] focus:outline-none focus:border-[#0D9488]"
          />
        </div>

        <div className="lg:col-span-7 space-y-2">
          <label className="text-xs font-bold text-[#202B28] block">
            Your Current Skills (Edit to Match Your Experience)
          </label>
          <div className="flex flex-wrap gap-1.5 min-h-[36px]">
            {skills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#E7EBE5] rounded-lg text-xs text-[#202B28] font-medium"
              >
                <span>{skill}</span>
                <button
                  type="button"
                  onClick={() => removeSkill(skill)}
                  className="text-[#53615C] hover:text-rose-600 cursor-pointer"
                  aria-label={`Remove ${skill}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSkill();
                }
              }}
              placeholder="Add skill (e.g., Conduit Wiring, Scaffolding, Two-Wheeler Delivery)"
              className="flex-1 px-3 py-2 bg-white border border-[#E7EBE5] rounded-xl text-xs text-[#202B28] focus:outline-none focus:border-[#0D9488]"
            />
            <button
              type="button"
              onClick={addSkill}
              className="px-3.5 py-2 bg-white hover:bg-[#EFF0E8] border border-[#E7EBE5] text-xs font-semibold text-[#124C3B] rounded-xl flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Results Grid */}
      {result && (
        <div className="space-y-5">
          {/* Summary Banner */}
          <div className="p-4 rounded-2xl bg-[#E9F2EE]/70 border border-[#0D9488]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-mono text-[#124C3B] font-semibold">
                {result.aiPowered ? 'AI Career Companion (Gemini)' : 'Structured Offline Skill Matching'} · {result.desiredRole}
              </div>
              <p className="text-xs sm:text-sm text-[#202B28] leading-relaxed">{result.summary}</p>
            </div>
          </div>

          {/* 3-Column Skill Comparison */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[#E7EBE5] p-4 space-y-2.5 bg-[#F8F8F2]/50">
              <div className="text-xs font-bold text-[#124C3B]">01 · Current Strengths</div>
              <ul className="space-y-1.5 text-xs text-[#202B28]">
                {result.currentStrengths.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-[#E7EBE5] p-4 space-y-2.5 bg-[#F8F8F2]/50">
              <div className="text-xs font-bold text-[#202B28]">02 · Target Role Requirements</div>
              <ul className="space-y-1.5 text-xs text-[#53615C]">
                {result.requiredSkills.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Compass className="w-3.5 h-3.5 text-[#124C3B] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-[#F2B544]/45 p-4 space-y-2.5 bg-[#FEF6E6]/45">
              <div className="text-xs font-bold text-[#8A5A00]">03 · Recommended Focus / Gaps</div>
              {result.learningGaps.length === 0 ? (
                <p className="text-xs text-[#53615C]">
                  Your listed skills align well with baseline requirements. Consider safety refreshers below.
                </p>
              ) : (
                <ul className="space-y-1.5 text-xs text-[#202B28]">
                  {result.learningGaps.map((gap) => (
                    <li key={gap} className="flex items-start gap-2">
                      <ArrowRight className="w-3.5 h-3.5 text-[#B57A12] shrink-0 mt-0.5" />
                      <span>{gap}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Coaching Tips */}
          {result.coachingTips.length > 0 && (
            <div className="rounded-2xl border border-[#E7EBE5] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#124C3B]">
                <MessageSquare className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>Actionable Guidance ({COMPANION_MODES.find((m) => m.id === result.mode)?.label})</span>
              </div>
              <ul className="space-y-1.5 text-xs text-[#53615C] list-disc pl-5">
                {result.coachingTips.map((tip, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Linked Courses + Linked Open Jobs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#E7EBE5] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[#202B28]">
                  <BookOpen className="w-4 h-4 text-[#0D9488]" />
                  <span>Linked Learning Universe Tracks</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateToTab('learn')}
                  className="text-[11px] font-semibold text-[#124C3B] hover:underline cursor-pointer"
                >
                  Open Studio →
                </button>
              </div>
              <div className="space-y-2">
                {result.suggestedCourses.map((course) => (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => {
                      if (onOpenLearningCategory) {
                        onOpenLearningCategory(course.category);
                      } else {
                        onNavigateToTab('learn');
                      }
                    }}
                    className="w-full text-left p-3 rounded-xl bg-[#F8F8F2] hover:bg-[#EFF0E8] border border-[#E7EBE5] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] text-[#0D9488] font-semibold">
                        {course.level} · {course.durationMinutes} min
                      </span>
                      <p className="text-xs font-bold text-[#202B28] truncate mt-0.5">{course.title}</p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[#124C3B] shrink-0" />
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#E7EBE5] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[#202B28]">
                  <Briefcase className="w-4 h-4 text-[#124C3B]" />
                  <span>Relevant Open Opportunities</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateToTab('jobs')}
                  className="text-[11px] font-semibold text-[#124C3B] hover:underline cursor-pointer"
                >
                  Open Job Radar →
                </button>
              </div>
              {result.matchingJobs.length === 0 ? (
                <p className="text-xs text-[#53615C] py-3">
                  No matching jobs loaded right now. Open Find Jobs to search by city or PIN code.
                </p>
              ) : (
                <div className="space-y-2">
                  {result.matchingJobs.map((job) => (
                    <button
                      key={job.id}
                      type="button"
                      onClick={() => onNavigateToTab('jobs')}
                      className="w-full text-left p-3 rounded-xl bg-[#F8F8F2] hover:bg-[#EFF0E8] border border-[#E7EBE5] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <span className="text-[11px] text-[#53615C]">
                          {job.location.area}, {job.location.city}
                          {job.isSampleListing ? ' · Sample Listing' : ''}
                        </span>
                        <p className="text-xs font-bold text-[#202B28] truncate mt-0.5">{job.title}</p>
                      </div>
                      <span className="font-mono font-bold text-xs text-[#124C3B] tabular-nums shrink-0">
                        ₹{job.wageAmount}/{job.wageType === 'monthly' ? 'mo' : 'day'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Mandatory Non-Guarantee Transparency Note */}
          <div className="flex items-start gap-2 text-[11px] text-[#53615C] pt-1">
            <Info className="w-3.5 h-3.5 text-[#0D9488] shrink-0 mt-0.5" />
            <span>{result.disclaimer}</span>
          </div>
        </div>
      )}
    </section>
  );
};
