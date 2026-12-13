import React, { useState } from 'react';
import {
  Users,
  Sparkles,
  Compass,
  CalendarCheck,
  QrCode,
  GraduationCap,
  TrendingUp,
  ArrowRight,
} from 'lucide-react';

interface EcosystemVisualizerProps {
  onNavigateToTab: (tab: string) => void;
}

interface EcosystemStage {
  id: string;
  order: string;
  title: string;
  subtitle: string;
  description: string;
  connections: string;
  targetTab: string;
  cta: string;
  icon: React.ReactNode;
}

const ECOSYSTEM_STAGES: EcosystemStage[] = [
  {
    id: 'people',
    order: '01',
    title: 'People',
    subtitle: 'Workers, Trades & Businesses',
    description:
      'Every participant creates a KaamSaathi identity reflecting verified status honestly alongside self-reported trade backgrounds and location preferences.',
    connections: 'Feeds verified availability & trade skills into Opportunities',
    targetTab: 'dashboard',
    cta: 'View KaamSaathi Identity',
    icon: <Users className="w-4 h-4" />,
  },
  {
    id: 'skills',
    order: '02',
    title: 'Skills',
    subtitle: 'Skill-to-Opportunity Bridge',
    description:
      'Compare existing trade competencies against desired roles and open local demand to spot practical upskilling gaps without empty promises.',
    connections: 'Connects People to Learning tracks and higher-tier roles',
    targetTab: 'dashboard',
    cta: 'Open Skill Bridge',
    icon: <Sparkles className="w-4 h-4" />,
  },
  {
    id: 'opportunities',
    order: '03',
    title: 'Opportunities',
    subtitle: '2–50 km PostGIS Radar',
    description:
      'Discover openings filtered by city, PIN code, wage expectations, experience, and shift type with sample demonstration listings clearly separated.',
    connections: 'Links verified Employers directly to nearby skilled talent',
    targetTab: 'jobs',
    cta: 'Explore Nearby Jobs',
    icon: <Compass className="w-4 h-4" />,
  },
  {
    id: 'work',
    order: '04',
    title: 'Work',
    subtitle: 'Workforce Command & Attendance',
    description:
      'Coordinate active site deployments, daily attendance entries, and mutual confirmations so both workers and employers stay aligned.',
    connections: 'Turns daily attendance into clear Work History & Earnings',
    targetTab: 'employer',
    cta: 'Open Workforce Console',
    icon: <CalendarCheck className="w-4 h-4" />,
  },
  {
    id: 'earnings',
    order: '05',
    title: 'Earnings',
    subtitle: 'Work Diary & UPI QR Collection',
    description:
      'Log agreed rates, overtime, and cash or UPI payments while keeping worker-reported logs clearly separate from employer confirmations.',
    connections: 'Provides exportable wage records & transparent payment tracking',
    targetTab: 'diary',
    cta: 'Open Work Diary & UPI QR',
    icon: <QrCode className="w-4 h-4" />,
  },
  {
    id: 'learning',
    order: '06',
    title: 'Learning',
    subtitle: 'Safety & Trade Masterclasses',
    description:
      'Build real-world competence through structured trade lessons, PPE safety explainers, and government scheme awareness in English, Hindi, and Kannada.',
    connections: 'Unlocks higher-precision capabilities across Opportunities',
    targetTab: 'learn',
    cta: 'Enter Learning Universe',
    icon: <GraduationCap className="w-4 h-4" />,
  },
  {
    id: 'growth',
    order: '07',
    title: 'Growth',
    subtitle: 'Long-Term Career Resilience',
    description:
      'Combine completed training, reliable attendance records, welfare protection, and AI coaching into steady career progression over time.',
    connections: 'Strengthens your KaamSaathi Identity for future projects',
    targetTab: 'guide',
    cta: 'Meet AI Career Guide',
    icon: <TrendingUp className="w-4 h-4" />,
  },
];

export const EcosystemVisualizer: React.FC<EcosystemVisualizerProps> = ({ onNavigateToTab }) => {
  const [selectedId, setSelectedId] = useState<string>('people');
  const activeStage = ECOSYSTEM_STAGES.find((s) => s.id === selectedId) || ECOSYSTEM_STAGES[0];
  const activeIndex = ECOSYSTEM_STAGES.findIndex((s) => s.id === activeStage.id);

  return (
    <div className="bg-[#0F241E] text-[#F8F8F2] rounded-3xl border border-[#1E3F35] p-6 sm:p-10 space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold text-[#F2B544] tracking-wide">
            The Connected Ecosystem
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-white">
            People → Skills → Opportunities → Work → Earnings → Learning → Growth
          </h2>
          <p className="text-xs sm:text-sm text-[#C3D8D0] leading-relaxed">
            Select any stage in the loop to inspect how each part of KaamSaathi strengthens the next—and jump directly into the live tool.
          </p>
        </div>

        <span className="text-[11px] font-mono text-[#9FC0B4] shrink-0">
          Interactive 7-Stage Flow
        </span>
      </div>

      {/* Connected Node Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {ECOSYSTEM_STAGES.map((stage, idx) => {
          const isSelected = stage.id === activeStage.id;
          const isNeighbor = Math.abs(idx - activeIndex) === 1;
          return (
            <button
              key={stage.id}
              type="button"
              onClick={() => setSelectedId(stage.id)}
              className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'bg-[#0D9488] border-[#4FD1C5]/50 text-white'
                  : isNeighbor
                  ? 'bg-[#17362D] border-[#2C6152] text-[#E6F1ED]'
                  : 'bg-[#132C25] border-[#21463B] text-[#C6DAD3] hover:border-[#0D9488]/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold opacity-85">{stage.order}</span>
                <span className={isSelected ? 'text-[#F2B544]' : 'text-[#0D9488]'}>{stage.icon}</span>
              </div>
              <div>
                <div className="font-display font-bold text-sm leading-tight">{stage.title}</div>
                <div className="text-[11px] opacity-80 line-clamp-1 mt-0.5">{stage.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Stage Detail Card */}
      <div className="bg-[#132C25] border border-[#234A3F] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-bold text-[#F2B544]">STAGE {activeStage.order}</span>
            <span aria-hidden="true" className="text-[#6F8F84]">·</span>
            <span className="font-semibold text-white">{activeStage.title}</span>
            <span aria-hidden="true" className="text-[#6F8F84]">·</span>
            <span className="text-[#9FC0B4]">{activeStage.subtitle}</span>
          </div>
          <p className="text-sm text-[#E4EFEA] leading-relaxed">{activeStage.description}</p>
          <p className="text-xs text-[#F2B544]/90 font-medium">{activeStage.connections}</p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateToTab(activeStage.targetTab)}
          className="px-5 py-2.5 bg-[#F2B544] hover:bg-[#E0A332] text-[#17211E] font-bold text-xs rounded-xl flex items-center gap-2 transition-colors cursor-pointer shrink-0 self-start lg:self-center whitespace-nowrap"
        >
          <span>{activeStage.cta}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
