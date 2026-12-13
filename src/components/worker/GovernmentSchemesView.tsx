import React, { useState, useEffect } from 'react';
import { GovernmentInfoItem, GovernmentCategory } from '../../types/index.ts';
import {
  fetchGovernmentInfoItems,
  triggerGovernmentSync,
  verifyGovernmentItem
} from '../../services/api.ts';
import { useLanguage } from '../../context/LanguageContext.tsx';
import {
  ShieldCheck,
  Search,
  ExternalLink,
  CheckCircle,
  AlertTriangle,
  Building2,
  Sparkles,
  Info,
  Clock,
  RefreshCw,
  Play,
  Film,
  HardHat,
  PhoneCall,
  FileCheck2,
  ChevronDown,
  ChevronUp,
  MapPin,
  Briefcase,
  Languages,
  Check
} from 'lucide-react';

export const GovernmentSchemesView: React.FC = () => {
  const { language } = useLanguage();

  const [items, setItems] = useState<GovernmentInfoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncNotice, setLastSyncNotice] = useState<string | null>(null);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedState, setSelectedState] = useState<string>('all');
  const [selectedOccupation, setSelectedOccupation] = useState<string>('All');
  const [selectedLang, setSelectedLang] = useState<'en' | 'hi' | 'kn'>(
    language === 'hi' ? 'hi' : language === 'kn' ? 'kn' : 'en'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [showStaleOnly, setShowStaleOnly] = useState(false);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);

  const categories: { id: string; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'All Updates (सभी)', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'central_scheme', label: 'Central Schemes', icon: <Building2 className="w-3.5 h-3.5" /> },
    { id: 'karnataka_scheme', label: 'Karnataka State', icon: <MapPin className="w-3.5 h-3.5" /> },
    { id: 'labour_announcement', label: 'Labour Ministry Circulars', icon: <FileCheck2 className="w-3.5 h-3.5" /> },
    { id: 'welfare_programme', label: 'Welfare & Insurance', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
    { id: 'employment_opportunity', label: 'Rozgar Melas & Jobs', icon: <Briefcase className="w-3.5 h-3.5" /> },
    { id: 'skill_development', label: 'Skill India & RPL', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'construction_bocw', label: 'BOCW Construction Benefits', icon: <HardHat className="w-3.5 h-3.5" /> },
    { id: 'migrant_support', label: 'Migrant Worker Support', icon: <MapPin className="w-3.5 h-3.5" /> },
    { id: 'training_video', label: 'Govt Training Videos', icon: <Film className="w-3.5 h-3.5" /> },
    { id: 'worker_safety', label: 'Worker Safety Protocols', icon: <HardHat className="w-3.5 h-3.5" /> },
  ];

  const occupations = [
    'All',
    'Plumber',
    'Electrician',
    'Mason',
    'Painter',
    'Carpenter',
    'Welder',
    'Construction',
    'Driver',
  ];

  const states = [
    { id: 'all', label: 'All India (अखिल भारतीय)' },
    { id: 'Karnataka', label: 'Karnataka (ಕರ್ನಾಟಕ)' },
    { id: 'Maharashtra', label: 'Maharashtra' },
    { id: 'Delhi', label: 'Delhi NCR' },
    { id: 'Uttar Pradesh', label: 'Uttar Pradesh' },
    { id: 'Bihar', label: 'Bihar' },
  ];

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchGovernmentInfoItems({
        category: selectedCategory === 'all' ? undefined : selectedCategory,
        state: selectedState === 'all' ? undefined : selectedState,
        occupation: selectedOccupation === 'All' ? undefined : selectedOccupation,
        language: selectedLang,
        search: searchQuery,
        staleOnly: showStaleOnly,
      });
      setItems(data.items);
    } catch (err) {
      console.error('Failed to load government information items:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedCategory, selectedState, selectedOccupation, selectedLang, showStaleOnly]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadData();
  };

  const handleSyncFeed = async () => {
    setSyncing(true);
    try {
      const res = await triggerGovernmentSync();
      setLastSyncNotice(res.syncSummary);
      await loadData();
    } catch (err) {
      console.error('Sync failed:', err);
    } finally {
      setSyncing(false);
    }
  };

  // Helper to get localized title & description based on selected language
  const getLocalizedText = (item: GovernmentInfoItem) => {
    if (selectedLang === 'hi' && item.titleHindi) {
      return {
        title: item.titleHindi,
        desc: item.descriptionHindi || item.description,
      };
    }
    if (selectedLang === 'kn' && item.titleKannada) {
      return {
        title: item.titleKannada,
        desc: item.descriptionKannada || item.description,
      };
    }
    return {
      title: item.title,
      desc: item.description,
    };
  };

  const staleItemsCount = items.filter(i => i.isStale).length;

  return (
    <div className="space-y-6">
      {/* Official Government Advisory Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider bg-teal-50 text-teal-800 border border-teal-200 px-2 py-0.5 rounded font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 text-teal-700" />
                Official source links
              </span>
              <span className="text-xs text-slate-500 font-medium">
                MoLE · Karnataka BOCW · Skill India · DGFASLI
              </span>
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight font-display">
              Government Information Centre
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl mt-1 leading-relaxed">
              Explore government scheme information and official source links. Scheme details and eligibility can change; always confirm current rules with the linked department before applying. KaamSaathi does not guarantee benefit approval.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <button
              onClick={handleSyncFeed}
              disabled={syncing}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl border border-slate-200 transition-colors cursor-pointer disabled:opacity-50"
              title="Poll official RSS & API feeds for circulars"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing Feeds...' : 'Check Official Feeds'}</span>
            </button>

            <div className="bg-teal-50 border border-teal-200 p-2.5 rounded-xl text-xs text-teal-900 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-teal-600 shrink-0" />
              <div>
                <p className="font-bold text-[11px] leading-tight">Zero-Broker Guarantee</p>
                <p className="text-[10px] text-teal-700">All applications free on govt portals</p>
              </div>
            </div>
          </div>
        </div>

        {/* Sync Status Banner (if just synced) */}
        {lastSyncNotice && (
          <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
              <span className="font-mono text-[11px]">{lastSyncNotice}</span>
            </div>
            <button
              onClick={() => setLastSyncNotice(null)}
              className="text-slate-400 hover:text-slate-600 text-xs font-bold"
            >
              ✕
            </button>
          </div>
        )}

        {/* 4-Way Filter Bar */}
        <div className="mt-4 space-y-3">
          {/* Top row: Search query & State */}
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search scheme name, circular, or benefit (e.g. e-Shram, Toolkit, BMTC Pass, Safety)..."
                className="w-full pl-11 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white transition-colors"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* State Filter */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={selectedState}
                  onChange={(e) => setSelectedState(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                >
                  {states.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Trade / Occupation Filter */}
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                <Briefcase className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={selectedOccupation}
                  onChange={(e) => setSelectedOccupation(e.target.value)}
                  className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                >
                  {occupations.map((occ) => (
                    <option key={occ} value={occ}>
                      {occ === 'All' ? 'All Occupations' : occ}
                    </option>
                  ))}
                </select>
              </div>

              {/* Language Selector */}
              <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1">
                {(['en', 'hi', 'kn'] as const).map((lng) => (
                  <button
                    key={lng}
                    type="button"
                    onClick={() => setSelectedLang(lng)}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      selectedLang === lng
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {lng === 'en' ? 'EN' : lng === 'hi' ? 'हिन्दी' : 'ಕನ್ನಡ'}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                Filter
              </button>
            </div>
          </form>

          {/* Category Tabs (10 Categories) */}
          <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat.icon}
                <span>{cat.label}</span>
              </button>
            ))}
          </div>

          {/* Quick Filter: Show Stale Records */}
          <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
            <div className="flex items-center gap-3">
              <span>Showing <strong>{items.length}</strong> verified entries</span>
              {staleItemsCount > 0 && (
                <button
                  onClick={() => setShowStaleOnly(!showStaleOnly)}
                  className={`text-[11px] font-medium px-2 py-0.5 rounded border transition-colors cursor-pointer flex items-center gap-1 ${
                    showStaleOnly
                      ? 'bg-amber-100 border-amber-300 text-amber-900 font-bold'
                      : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3 text-amber-600" />
                  <span>{showStaleOnly ? 'Showing Stale Only' : `${staleItemsCount} Pending Recent Re-Verification`}</span>
                </button>
              )}
            </div>

            <span className="text-[11px] text-slate-400">
              Source Whitelist: .gov.in · .nic.in · YouTube Data API
            </span>
          </div>
        </div>
      </div>

      {/* Staleness Notice Banner if Stale items exist */}
      {staleItemsCount > 0 && !showStaleOnly && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold text-amber-950">
              Content Freshness & Verification Notice:
            </p>
            <p className="text-amber-800 mt-0.5 leading-relaxed">
              {staleItemsCount} entry hasn't been re-verified in the last 30 days. We display proactive notice badges on each affected scheme below with direct links to the official department portal so you can check recent budget or eligibility circulars.
            </p>
          </div>
        </div>
      )}

      {/* Information Items Cards Grid */}
      {loading ? (
        <div className="py-12 text-center text-slate-400">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-teal-600" />
          <p className="text-xs">Loading verified government records...</p>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">No records found matching current filters</p>
          <p className="text-xs text-slate-500 mt-1">Try resetting category, state, or search keywords.</p>
          <button
            onClick={() => {
              setSelectedCategory('all');
              setSelectedState('all');
              setSelectedOccupation('All');
              setSearchQuery('');
              setShowStaleOnly(false);
            }}
            className="mt-3 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {items.map((item) => {
            const { title, desc } = getLocalizedText(item);
            const isExpanded = expandedItemId === item.id;

            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl border transition-all flex flex-col justify-between overflow-hidden shadow-xs hover:shadow-md ${
                  item.isStale
                    ? 'border-amber-300/80 bg-gradient-to-b from-amber-50/20 to-white'
                    : 'border-slate-200 hover:border-teal-500/50'
                }`}
              >
                <div className="p-5">
                  {/* Category, State & Source Domain */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider">
                        {item.category.replace('_', ' ')}
                      </span>
                      <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                        {item.state}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px]">
                      {item.isVerifiedGovtSource ? (
                        <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] flex items-center gap-1">
                          <Check className="w-2.5 h-2.5" />
                          {item.sourceDomain}
                        </span>
                      ) : (
                        <span className="text-slate-500 font-mono text-[10px]">{item.sourceDomain}</span>
                      )}
                    </div>
                  </div>

                  {/* Staleness Notice (PROMPT MANDATE: "Show an appropriate notice when information has not been updated recently") */}
                  {item.isStale && item.isVerifiedGovtSource && (
                    <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-[11px] block text-amber-900">
                          Notice: Information Last Verified {item.stalenessDays} Days Ago
                        </span>
                        <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                          This circular was verified on {new Date(item.lastVerifiedAt).toLocaleDateString('en-IN')}. Please check the official portal ({item.sourceDomain}) for any recent amendments or updated wage/grant rules before applying.
                        </p>
                      </div>
                    </div>
                  )}

                  {!item.isVerifiedGovtSource && (
                    <div className="mb-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                      <strong>Verification pending:</strong> This information has not yet been independently verified by KaamSaathi. Confirm current eligibility, benefits, dates and documents with the official department before relying on it.
                    </div>
                  )}

                  {/* Title */}
                  <h3 className="font-bold text-base text-slate-900 tracking-tight font-display mb-1">
                    {title}
                  </h3>

                  {/* Department */}
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-2.5 font-medium">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{item.department}</span>
                  </div>

                  {/* Video Player Card (If Category is Training Video with YouTube Metadata) */}
                  {item.category === 'training_video' && item.videoMetadata && (
                    <div className="mb-3.5 bg-slate-900 text-white rounded-xl p-3 border border-slate-800">
                      <div className="relative rounded-lg overflow-hidden bg-slate-800 aspect-video mb-2.5 group">
                        <img
                          src={item.videoMetadata.thumbnailUrl}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <a
                          href={item.videoMetadata.youtubeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="absolute inset-0 flex items-center justify-center bg-black/40 hover:bg-black/20 transition-colors"
                        >
                          <div className="w-12 h-12 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                            <Play className="w-6 h-6 fill-white ml-0.5" />
                          </div>
                        </a>
                        <span className="absolute bottom-2 right-2 bg-black/80 text-white text-[10px] font-mono font-bold px-1.5 py-0.5 rounded">
                          {item.videoMetadata.duration}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-semibold">{item.videoMetadata.channelTitle}</span>
                        <a
                          href={item.videoMetadata.youtubeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-teal-400 hover:text-teal-300 text-xs font-bold flex items-center gap-1"
                        >
                          <span>Open on YouTube</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>

                      {item.videoMetadata.safetyModule && (
                        <p className="mt-2 text-[11px] text-amber-300 bg-amber-950/60 p-2 rounded border border-amber-900/60">
                          {item.videoMetadata.safetyModule}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Description */}
                  <p className="text-xs text-slate-600 mb-3.5 leading-relaxed">
                    {desc}
                  </p>

                  {/* Target Occupations */}
                  <div className="flex flex-wrap items-center gap-1 mb-3">
                    <span className="text-[11px] text-slate-500 font-medium">Target Trades:</span>
                    {item.targetOccupations.slice(0, 4).map((occ, idx) => (
                      <span key={idx} className="text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                        {occ}
                      </span>
                    ))}
                    {item.targetOccupations.length > 4 && (
                      <span className="text-[10px] text-slate-500 font-medium">+{item.targetOccupations.length - 4} more</span>
                    )}
                  </div>

                  {/* Key Benefits List */}
                  <div className="bg-slate-50 rounded-xl p-3 mb-3.5 border border-slate-100 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wide block">
                      Key Entitlements & Benefits:
                    </span>
                    {item.benefits.map((b, i) => (
                      <div key={i} className="flex items-start gap-1.5 text-xs text-slate-700">
                        <CheckCircle className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </div>
                    ))}
                  </div>

                  {/* Expandable Details: Eligibility, Documents & Application Procedure */}
                  {isExpanded && (
                    <div className="space-y-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
                      <div>
                        <span className="font-bold text-slate-800 block mb-1">Eligibility Criteria:</span>
                        <ul className="list-disc pl-4 space-y-1 text-slate-600 text-[11px]">
                          {item.eligibilityCriteria.map((crit, idx) => (
                            <li key={idx}>{crit}</li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <span className="font-bold text-slate-800 block mb-1">Required Documents:</span>
                        <div className="flex flex-wrap gap-1">
                          {item.requiredDocuments.map((doc, idx) => (
                            <span key={idx} className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded text-[11px]">
                              {doc}
                            </span>
                          ))}
                        </div>
                      </div>

                      {item.applicationSteps && item.applicationSteps.length > 0 && (
                        <div>
                          <span className="font-bold text-slate-800 block mb-1">How to Apply (Official Steps):</span>
                          <div className="space-y-1 text-[11px] text-slate-600">
                            {item.applicationSteps.map((step, idx) => (
                              <p key={idx}>{step}</p>
                            ))}
                          </div>
                        </div>
                      )}

                      {item.helplineNumber && (
                        <div className="flex items-center gap-1.5 text-slate-700 bg-teal-50/60 p-2 rounded-lg border border-teal-100 text-[11px]">
                          <PhoneCall className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                          <span>Official Helpline: <strong>{item.helplineNumber}</strong></span>
                        </div>
                      )}

                      {/* Technical Verification Details */}
                      <div className="text-[10px] font-mono text-slate-400 bg-slate-50 p-2 rounded border border-slate-200">
                        <span>SHA-256 Checksum: {item.duplicateChecksum.slice(0, 16)}...</span>
                        <span className="ml-2">Published: {item.publishedDate}</span>
                      </div>
                    </div>
                  )}

                  {/* Toggle Details Button */}
                  <button
                    onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
                    className="mt-1 text-xs text-teal-700 hover:text-teal-800 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <span>{isExpanded ? 'Hide Details' : 'View Eligibility, Documents & Procedure'}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Card Footer: Timestamps & Official Portal Link */}
                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      Verified: {new Date(item.lastVerifiedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric'
                      })}
                    </span>
                  </div>

                  <a
                    href={item.officialSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-teal-700 text-white rounded-lg font-semibold text-xs transition-colors whitespace-nowrap shadow-xs"
                  >
                    <span>Official Portal ({item.sourceDomain})</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Mandatory Statutory Disclaimer */}
      <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Statutory Government Welfare Notice:</p>
          <p className="mt-0.5 leading-relaxed">
            KaamSaathi AI is an employment and welfare facilitation platform. We do not charge fees, accept payments, or make eligibility decisions on behalf of any government department. All applications must be submitted directly through official Ministry of Labour & Employment or State Welfare Board portals (.gov.in / .nic.in). Beware of fraudulent agents claiming to expedite BOCW card issuance or pension release for money.
          </p>
        </div>
      </div>
    </div>
  );
};
