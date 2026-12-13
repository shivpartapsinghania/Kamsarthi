import React, { useState, useEffect, useMemo } from 'react';
import { NewsArticle, LearningResource, LearningScriptDraft, LanguageCode } from '../../types/index.ts';
import {
  fetchNews,
  fetchLearningResources,
  produceLearningScript,
  publishLearningModule,
} from '../../services/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useLanguage } from '../../context/LanguageContext.tsx';
import { LEARNING_CATEGORIES, enrichLearningResources } from '../learning/learningCatalog.ts';
import { SafeImage, SkeletonBlock } from '../ui/MotionPrimitives.tsx';
import {
  Newspaper,
  Play,
  Video,
  ExternalLink,
  BookOpen,
  Award,
  CheckCircle2,
  X,
  Search,
  Bookmark,
  Clock,
  Sparkles,
  FileText,
  ChevronRight,
  GraduationCap,
} from 'lucide-react';

interface LearningProgressState {
  completedIds: string[];
  bookmarkedIds: string[];
  recentIds: string[];
}

interface LearningNewsViewProps {
  initialCategory?: string | null;
}

export const LearningNewsView: React.FC<LearningNewsViewProps> = ({ initialCategory }) => {
  const { user, workerProfile } = useAuth();
  const { language: appLanguage } = useLanguage();
  const storageKey = `kaamsaathi_learning_progress_${user?.id || 'guest'}`;

  const [activeSubTab, setActiveSubTab] = useState<'learning' | 'news'>('learning');
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [rawLearning, setRawLearning] = useState<LearningResource[]>([]);
  const [feedStatus, setFeedStatus] = useState<'synced' | 'integration_pending' | 'failed'>('integration_pending');
  const [lastSuccessfulSyncAt, setLastSuccessfulSyncAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Learning Studio Filters & Library State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory || 'all');
  const [languageFilter, setLanguageFilter] = useState<'all' | LanguageCode>('all');
  const [libraryView, setLibraryView] = useState<'all' | 'recommended' | 'continue' | 'recent' | 'saved'>('all');
  const [progress, setProgress] = useState<LearningProgressState>({
    completedIds: [],
    bookmarkedIds: [],
    recentIds: [],
  });

  useEffect(() => {
    if (initialCategory) {
      setSelectedCategory(initialCategory);
      setActiveSubTab('learning');
    }
  }, [initialCategory]);

  // Video Lesson Modal State
  const [selectedVideo, setSelectedVideo] = useState<LearningResource | null>(null);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [showTranscript, setShowTranscript] = useState(false);
  const [quizChoice, setQuizChoice] = useState<number | null>(null);

  // Admin AI Content Production Studio State
  const [producerOpen, setProducerOpen] = useState(false);
  const [prodTopic, setProdTopic] = useState('Scaffolding Fall Protection & Daily Harness Inspection');
  const [prodCategory, setProdCategory] = useState('construction_safety');
  const [prodLanguage, setProdLanguage] = useState<LanguageCode>('hi');
  const [prodVisualStyle, setProdVisualStyle] = useState('2D Animation');
  const [prodLevel, setProdLevel] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Beginner');
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [draft, setDraft] = useState<LearningScriptDraft | null>(null);
  const [humanReviewedConfirm, setHumanReviewedConfirm] = useState(false);
  const [publishVideoUrl, setPublishVideoUrl] = useState('');
  const [publishBusy, setPublishBusy] = useState(false);
  const [studioNotice, setStudioNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setProgress(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }
  }, [storageKey]);

  const persistProgress = (next: LearningProgressState) => {
    setProgress(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const loadContent = async () => {
    setLoading(true);
    try {
      const [newsData, learningData] = await Promise.all([
        fetchNews(),
        fetchLearningResources(),
      ]);
      setNews(newsData.articles || []);
      setFeedStatus(newsData.feedStatus || 'integration_pending');
      setLastSuccessfulSyncAt(newsData.lastSuccessfulSyncAt || null);
      setRawLearning(learningData.resources || []);
    } catch (err) {
      console.error('Failed to load news/learning:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContent();
  }, []);

  const learningCatalog = useMemo(() => enrichLearningResources(rawLearning), [rawLearning]);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const occLower = (workerProfile?.occupation || '').toLowerCase();

    return learningCatalog.filter((item) => {
      // Never present an unlinked draft/sample as a playable or verified lesson.
      if (!item.videoUrl || !item.videoUrl.trim()) return false;
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (languageFilter !== 'all' && item.language && item.language !== languageFilter) return false;

      if (q) {
        const hay = `${item.title} ${item.hindiTitle || ''} ${item.kannadaTitle || ''} ${item.description} ${item.category} ${item.channelName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (libraryView === 'saved') return progress.bookmarkedIds.includes(item.id);
      if (libraryView === 'recent') return progress.recentIds.includes(item.id);
      if (libraryView === 'continue') {
        return progress.recentIds.includes(item.id) && !progress.completedIds.includes(item.id);
      }
      if (libraryView === 'recommended') {
        if (!occLower) return item.category === 'construction_safety' || item.category === 'financial_literacy';
        return (
          item.category.includes(occLower) ||
          item.title.toLowerCase().includes(occLower) ||
          item.category === 'construction_safety' ||
          item.category === 'government_schemes'
        );
      }
      return true;
    });
  }, [learningCatalog, selectedCategory, languageFilter, searchQuery, libraryView, progress, workerProfile?.occupation]);

  const handleOpenModule = (mod: LearningResource) => {
    setSelectedVideo(mod);
    setActiveChapterIdx(0);
    setShowTranscript(false);
    setQuizChoice(null);
    const updatedRecent = [mod.id, ...progress.recentIds.filter((id) => id !== mod.id)].slice(0, 12);
    persistProgress({ ...progress, recentIds: updatedRecent });
  };

  const toggleBookmark = (id: string) => {
    const exists = progress.bookmarkedIds.includes(id);
    const bookmarkedIds = exists
      ? progress.bookmarkedIds.filter((x) => x !== id)
      : [...progress.bookmarkedIds, id];
    persistProgress({ ...progress, bookmarkedIds });
  };

  const toggleCompleted = (id: string) => {
    const exists = progress.completedIds.includes(id);
    const completedIds = exists
      ? progress.completedIds.filter((x) => x !== id)
      : [...progress.completedIds, id];
    persistProgress({ ...progress, completedIds });
  };

  const handleGenerateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingDraft(true);
    setStudioNotice(null);
    setDraft(null);
    setHumanReviewedConfirm(false);
    try {
      const res = await produceLearningScript({
        topic: prodTopic,
        category: prodCategory,
        targetLanguage: prodLanguage,
        visualStyle: prodVisualStyle,
        level: prodLevel,
      });
      setDraft(res.draft);
    } catch (err: any) {
      setStudioNotice({ type: 'error', text: err?.message || 'Failed to generate lesson script' });
    } finally {
      setGeneratingDraft(false);
    }
  };

  const handlePublishReviewedModule = async () => {
    if (!draft || !humanReviewedConfirm) return;
    setPublishBusy(true);
    setStudioNotice(null);
    try {
      const firstScene = draft.storyboardScenes?.[0];
      await publishLearningModule({
        title: draft.title,
        hindiTitle: firstScene?.narrationHi?.slice(0, 80),
        kannadaTitle: firstScene?.narrationKn?.slice(0, 80),
        category: draft.category,
        channelName: 'KaamSaathi Learning Studio (Verified)',
        durationMinutes: Math.max(
          5,
          Math.ceil(
            (draft.storyboardScenes || []).reduce((acc, s) => acc + (s.durationSeconds || 45), 0) / 60
          )
        ),
        videoUrl: publishVideoUrl.trim(),
        description:
          draft.learningObjectives?.join(' · ') ||
          draft.productionInstructions ||
          'Human-reviewed vocational training curriculum module.',
        level: prodLevel,
        humanReviewed: true,
      });
      setStudioNotice({
        type: 'success',
        text: `Published "${draft.title}" to the live Learning Studio catalog.`,
      });
      setDraft(null);
      await loadContent();
    } catch (err: any) {
      setStudioNotice({ type: 'error', text: err?.message || 'Publish failed' });
    } finally {
      setPublishBusy(false);
    }
  };

  const completedPct =
    learningCatalog.length > 0
      ? Math.round((progress.completedIds.length / learningCatalog.length) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Studio & PIB Header */}
      <div className="bg-white rounded-2xl p-5 border border-[#E7EBE5] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0D9488]">
            Skill Development & Verified Circulars
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#124C3B] tracking-tight font-display mt-0.5">
            KaamSaathi Learning Studio & Official News
          </h2>
          <p className="text-xs text-[#52605B] mt-0.5">
            15 trade, safety, financial literacy, and future-skills tracks plus Press Information Bureau (PIB) announcements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('learning');
                setProducerOpen(!producerOpen);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#F2B544] hover:bg-[#e5a836] text-[#124C3B] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{producerOpen ? 'Hide AI Script Studio' : 'Admin AI Script Studio'}</span>
            </button>
          )}

          <div className="flex items-center bg-[#F8F8F2] rounded-xl p-1 border border-[#E7EBE5]">
            <button
              type="button"
              onClick={() => setActiveSubTab('learning')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeSubTab === 'learning'
                  ? 'bg-[#124C3B] text-white'
                  : 'text-[#52605B] hover:text-[#124C3B]'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Learning Studio ({learningCatalog.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('news')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                activeSubTab === 'news'
                  ? 'bg-[#124C3B] text-white'
                  : 'text-[#52605B] hover:text-[#124C3B]'
              }`}
            >
              <Newspaper className="w-3.5 h-3.5" />
              <span>Official News & PIB ({news.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* LEARNING STUDIO TAB */}
      {activeSubTab === 'learning' && (
        <div className="space-y-5">
          {/* Admin AI Content Production Studio */}
          {user?.role === 'admin' && producerOpen && (
            <div className="bg-white rounded-2xl border border-[#E7EBE5] p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E7EBE5]">
                <div>
                  <h3 className="font-bold text-base text-[#124C3B] font-display flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#0D9488]" />
                    <span>Admin AI Lesson Script & Storyboard Generator</span>
                  </h3>
                  <p className="text-xs text-[#52605B] mt-0.5">
                    Drafts structured multilingual training scripts, illustration prompts, and quizzes. Human review is required before publishing, and scripts are never labeled as rendered video.
                  </p>
                </div>
                <span className="text-[11px] font-mono bg-[#FEF6E6] text-[#124C3B] border border-[#F2B544]/50 px-2.5 py-1 rounded-lg font-semibold shrink-0">
                  Draft Workflow · Human Review Required
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
                {[
                  '1. Topic & Goal',
                  '2. Storyboard Draft',
                  '3. Script (EN/HI/KN)',
                  '4. Authorized Media',
                  '5. Human Review',
                  '6. Publish Module',
                ].map((stage) => (
                  <div
                    key={stage}
                    className="px-2.5 py-1.5 rounded-lg bg-[#F8F8F2] border border-[#E7EBE5] text-[#124C3B] font-semibold text-center"
                  >
                    {stage}
                  </div>
                ))}
              </div>

              {studioNotice && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
                    studioNotice.type === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-[#E9F2EE] border-[#0D9488]/30 text-[#124C3B]'
                  }`}
                >
                  <span>{studioNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setStudioNotice(null)}
                    className="font-bold cursor-pointer ml-2"
                  >
                    ×
                  </button>
                </div>
              )}

              <form onSubmit={handleGenerateDraft} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-5">
                  <label className="text-xs font-semibold text-[#124C3B] block mb-1">Lesson Topic</label>
                  <input
                    type="text"
                    value={prodTopic}
                    onChange={(e) => setProdTopic(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="text-xs font-semibold text-[#124C3B] block mb-1">Category</label>
                  <select
                    value={prodCategory}
                    onChange={(e) => setProdCategory(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] text-xs"
                  >
                    {LEARNING_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="text-xs font-semibold text-[#124C3B] block mb-1">Visual Style</label>
                  <select
                    value={prodVisualStyle}
                    onChange={(e) => setProdVisualStyle(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] text-xs"
                  >
                    <option value="2D Animation">2D Animation</option>
                    <option value="3D Explainer">3D Explainer</option>
                    <option value="Illustrated Storytelling">Illustrated Storytelling</option>
                    <option value="Motion Infographics">Motion Infographics</option>
                    <option value="Real-World Footage">Real-World Footage</option>
                  </select>
                </div>
                <div className="md:col-span-1">
                  <label className="text-xs font-semibold text-[#124C3B] block mb-1">Lang</label>
                  <select
                    value={prodLanguage}
                    onChange={(e) => setProdLanguage(e.target.value as LanguageCode)}
                    className="w-full px-2 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] text-xs"
                  >
                    <option value="hi">HI</option>
                    <option value="kn">KN</option>
                    <option value="en">EN</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={generatingDraft}
                    className="w-full py-2 px-3 rounded-xl bg-[#124C3B] hover:bg-[#0e3c2f] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                  >
                    {generatingDraft ? 'Generating Draft...' : 'Generate Script'}
                  </button>
                </div>
              </form>

              {draft && (
                <div className="p-4 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-sm text-[#124C3B]">{draft.title}</h4>
                      <p className="text-[11px] text-[#52605B] mt-0.5">{draft.notice}</p>
                    </div>
                    <span className="text-[11px] font-mono bg-amber-100 text-amber-900 px-2.5 py-1 rounded-lg font-semibold">
                      videoRendered: false · Script & Storyboard Draft
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {(draft.storyboardScenes || []).map((scene) => (
                      <div key={scene.sceneNumber} className="bg-white p-3 rounded-xl border border-[#E7EBE5] text-xs space-y-1.5">
                        <div className="font-bold text-[#124C3B] flex items-center justify-between">
                          <span>Scene {scene.sceneNumber}</span>
                          <span className="font-mono text-[11px] text-[#0D9488]">{scene.durationSeconds}s</span>
                        </div>
                        <p className="text-[#52605B]">{scene.visualDescription}</p>
                        <p className="text-[11px] text-[#202B28] bg-[#F8F8F2] p-2 rounded-lg">
                          <strong>HI:</strong> {scene.narrationHi}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-[#E7EBE5] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-2 flex-1">
                      <input
                        type="url"
                        value={publishVideoUrl}
                        onChange={(e) => setPublishVideoUrl(e.target.value)}
                        placeholder="Direct HTTPS learning resource URL (official / authorized source)"
                        className="w-full max-w-md px-3 py-1.5 rounded-lg border border-[#E7EBE5] bg-white text-xs"
                      />
                      <label className="flex items-center gap-2 cursor-pointer font-medium text-[#124C3B]">
                        <input
                          type="checkbox"
                          checked={humanReviewedConfirm}
                          onChange={(e) => setHumanReviewedConfirm(e.target.checked)}
                          className="rounded text-[#124C3B]"
                        />
                        <span>I have reviewed the technical accuracy, safety accuracy, and multilingual text for worker publication.</span>
                      </label>
                    </div>
                    <button
                      type="button"
                      disabled={!humanReviewedConfirm || publishBusy}
                      onClick={handlePublishReviewedModule}
                      className="px-4 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0b7e74] disabled:opacity-40 text-white font-semibold cursor-pointer shrink-0"
                    >
                      {publishBusy ? 'Publishing...' : 'Publish Verified Module'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Filters & Progress Row */}
          <div className="bg-white rounded-2xl border border-[#E7EBE5] p-4 sm:p-5 shadow-xs space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
              {/* Search */}
              <div className="lg:col-span-5 relative">
                <Search className="w-4 h-4 text-[#52605B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search trade skills, PPE safety, UPI literacy, schemes..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E7EBE5] bg-[#F8F8F2] focus:bg-white text-xs sm:text-sm text-[#202B28] focus:outline-none focus:ring-2 focus:ring-[#0D9488]"
                />
              </div>

              {/* Language Selector */}
              <div className="lg:col-span-3 flex items-center gap-1.5 text-xs">
                <span className="text-[#52605B] font-medium shrink-0">Language:</span>
                {(['all', 'en', 'hi', 'kn'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguageFilter(lang)}
                    className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                      languageFilter === lang
                        ? 'bg-[#124C3B] text-white'
                        : 'bg-[#F8F8F2] text-[#52605B] hover:text-[#124C3B]'
                    }`}
                  >
                    {lang === 'all' ? 'All' : lang.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Progress Summary */}
              <div className="lg:col-span-4 flex items-center justify-end gap-3 text-xs">
                <div className="flex-1 max-w-[180px]">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#52605B] mb-1">
                    <span>Learning Progress</span>
                    <span className="font-mono text-[#124C3B] font-bold">
                      {progress.completedIds.length}/{learningCatalog.length} ({completedPct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-[#F8F8F2] rounded-full overflow-hidden border border-[#E7EBE5]">
                    <div className="h-full bg-[#0D9488]" style={{ width: `${completedPct}%` }} />
                  </div>
                </div>
              </div>
            </div>

            {/* Library Views Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E7EBE5]">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {[
                  { id: 'all', label: 'All Lessons' },
                  { id: 'recommended', label: 'Recommended for You' },
                  { id: 'continue', label: 'Continue Learning' },
                  { id: 'recent', label: `Recently Watched (${progress.recentIds.length})` },
                  { id: 'saved', label: `Bookmarked (${progress.bookmarkedIds.length})` },
                ].map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => setLibraryView(view.id as any)}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-colors ${
                      libraryView === view.id
                        ? 'bg-[#0D9488] text-white'
                        : 'bg-[#F8F8F2] text-[#52605B] hover:text-[#124C3B]'
                    }`}
                  >
                    {view.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 15 Category Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {LEARNING_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    selectedCategory === cat.id
                      ? 'bg-[#124C3B] text-white border-[#124C3B]'
                      : 'bg-white text-[#52605B] border-[#E7EBE5] hover:border-[#124C3B]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Learning Module Grid */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, idx) => (
                <SkeletonBlock key={idx} className="h-72 rounded-2xl" />
              ))}
            </div>
          ) : filteredModules.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E7EBE5] p-8 text-center space-y-2">
              <p className="font-bold text-sm text-[#124C3B]">No training modules match this filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                  setLanguageFilter('all');
                  setLibraryView('all');
                }}
                className="px-4 py-2 rounded-xl bg-[#124C3B] text-white text-xs font-semibold cursor-pointer"
              >
                Reset Learning Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {filteredModules.map((resource) => {
                const isDone = progress.completedIds.includes(resource.id);
                const isSaved = progress.bookmarkedIds.includes(resource.id);
                const localizedSubtitle =
                  appLanguage === 'kn' && resource.kannadaTitle
                    ? resource.kannadaTitle
                    : resource.hindiTitle;

                return (
                  <div
                    key={resource.id}
                    className="bg-white rounded-2xl overflow-hidden border border-[#E7EBE5] hover:border-[#0D9488] hover:shadow-md transition-all flex flex-col justify-between group"
                  >
                    <div>
                      <div
                        className="relative aspect-video bg-[#124C3B] overflow-hidden cursor-pointer"
                        onClick={() => handleOpenModule(resource)}
                      >
                        <SafeImage
                          src={resource.thumbnailUrl}
                          alt={resource.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-[#124C3B]/25 group-hover:bg-[#124C3B]/10 transition-colors flex items-center justify-center">
                          <div className="w-11 h-11 rounded-full bg-white text-[#124C3B] flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                            <Play className="w-5 h-5 ml-0.5 fill-[#124C3B]" />
                          </div>
                        </div>
                        <span className="absolute bottom-2 right-2 bg-[#124C3B]/90 text-white font-mono text-[10px] px-2 py-0.5 rounded font-medium">
                          {resource.durationMinutes} min
                        </span>
                        {isDone && (
                          <span className="absolute top-2 left-2 bg-[#0D9488] text-white text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Completed
                          </span>
                        )}
                      </div>

                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-[#52605B]">
                          <span className="uppercase font-mono font-semibold text-[#0D9488]">
                            {resource.category.replace('_', ' ')}
                          </span>
                          <span className="font-medium">{resource.level}</span>
                        </div>

                        <h4 className="font-bold text-sm text-[#124C3B] line-clamp-2 leading-snug">
                          {resource.title}
                        </h4>

                        {localizedSubtitle && (
                          <p className="text-xs text-[#52605B] line-clamp-1">{localizedSubtitle}</p>
                        )}

                        <p className="text-xs text-[#52605B] line-clamp-2 leading-relaxed">
                          {resource.description}
                        </p>
                      </div>
                    </div>

                    <div className="p-4 pt-0">
                      <div className="pt-2.5 border-t border-[#E7EBE5] flex items-center justify-between gap-2 text-xs text-[#52605B]">
                        <button
                          type="button"
                          onClick={() => toggleBookmark(resource.id)}
                          className={`flex items-center gap-1 cursor-pointer ${
                            isSaved ? 'text-[#124C3B] font-semibold' : 'hover:text-[#124C3B]'
                          }`}
                          title="Save lesson"
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-[#F2B544] text-[#F2B544]' : ''}`} />
                          <span>{isSaved ? 'Saved' : 'Save'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenModule(resource)}
                          className="text-[#0D9488] font-bold hover:text-[#124C3B] cursor-pointer text-xs flex items-center gap-1"
                        >
                          <span>Open Lesson</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* NEWS & PIB RSS TAB (Preserved intact with updated styling) */}
      {activeSubTab === 'news' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-bold text-base text-[#124C3B] font-display">
              Government Announcements & Notices ({news.length})
            </h3>
            <div className="flex items-center gap-2 flex-wrap">
              {feedStatus === 'synced' && lastSuccessfulSyncAt ? (
                <span className="text-[11px] font-mono bg-[#E9F2EE] text-[#124C3B] border border-[#0D9488]/30 px-2.5 py-1 rounded-lg">
                  Last Synced: {new Date(lastSuccessfulSyncAt).toLocaleString('en-IN')}
                </span>
              ) : feedStatus === 'failed' ? (
                <span className="text-[11px] font-mono bg-rose-50 text-rose-800 border border-rose-200 px-2.5 py-1 rounded-lg">
                  Feed Sync Failed{lastSuccessfulSyncAt ? ` · Last OK: ${new Date(lastSuccessfulSyncAt).toLocaleDateString('en-IN')}` : ''}
                </span>
              ) : (
                <span className="text-[11px] font-mono bg-[#FEF6E6] text-[#124C3B] border border-[#F2B544]/50 px-2.5 py-1 rounded-lg">
                  Live RSS integration pending · Archive items show individual review status
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {news.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-5 border border-[#E7EBE5] hover:border-[#0D9488] hover:shadow-md transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#52605B] mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] text-[#124C3B] bg-[#E9F2EE] px-2 py-0.5 rounded font-semibold uppercase">
                        {item.category.replace('_', ' ')}
                      </span>
                      {item.isOfficialPib && item.verificationStatus === 'verified' && (
                        <span className="text-[10px] text-[#124C3B] bg-[#FEF6E6] border border-[#F2B544]/50 px-1.5 py-0.5 rounded font-bold">
                          PIB Official
                        </span>
                      )}
                      {item.verificationStatus === 'pending_admin_review' ? (
                        <span className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-bold">
                          Pending Admin Review
                        </span>
                      ) : item.verificationStatus === 'verified' ? (
                        <span className="text-[10px] text-[#0D9488] bg-[#E9F2EE] px-1.5 py-0.5 rounded font-bold">
                          Verified Source
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-bold">
                          Awaiting Verification
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px]">
                      {new Date(item.publishedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>

                  <h4 className="font-bold text-base text-[#124C3B] tracking-tight font-display mb-2 leading-snug">
                    {item.headline}
                  </h4>

                  <p className="text-xs text-[#52605B] leading-relaxed mb-4">
                    {item.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#E7EBE5] flex items-center justify-between text-xs">
                  <span className="text-[#52605B] text-[11px] truncate max-w-[200px]">
                    Source: {item.source}
                  </span>
                  {item.verificationStatus === 'verified' ? (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-[#0D9488] font-semibold hover:text-[#124C3B]"
                    >
                      <span>Read Release</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-amber-800 font-medium">Source review pending</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rich Lesson Player Modal */}
      {selectedVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#124C3B]/55 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-[#E7EBE5] space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E7EBE5]">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-[#0D9488] uppercase font-semibold">
                  <span>{selectedVideo.category.replace('_', ' ')}</span>
                  <span>·</span>
                  <span>{selectedVideo.visualStyle || 'Practical Guide'}</span>
                  <span>·</span>
                  <span>{selectedVideo.durationMinutes} min</span>
                </div>
                <h3 className="font-extrabold text-lg text-[#124C3B] font-display mt-0.5">
                  {selectedVideo.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVideo(null)}
                className="text-[#52605B] hover:text-[#124C3B] cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="aspect-video rounded-xl bg-[#124C3B] overflow-hidden relative flex items-center justify-center">
              <SafeImage
                src={selectedVideo.thumbnailUrl}
                alt={selectedVideo.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-[#124C3B]/65 flex flex-col items-center justify-center text-white p-5 text-center">
                <Play className="w-12 h-12 text-[#F2B544] mb-2 fill-[#F2B544]" />
                <p className="font-bold text-sm">External Learning Resource</p>
                <p className="text-xs text-[#F8F8F2]/85 mt-1 max-w-md">
                  {selectedVideo.channelName} · {selectedVideo.level}
                </p>
                <a
                  href={selectedVideo.videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 px-4 py-2 bg-[#F2B544] hover:bg-[#e5a836] text-[#124C3B] font-bold rounded-xl text-xs transition-colors flex items-center gap-1.5"
                >
                  <span>Open Learning Resource</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleBookmark(selectedVideo.id)}
                  className="px-3 py-1.5 rounded-lg border border-[#E7EBE5] hover:border-[#124C3B] text-[#124C3B] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${
                      progress.bookmarkedIds.includes(selectedVideo.id)
                        ? 'fill-[#F2B544] text-[#F2B544]'
                        : ''
                    }`}
                  />
                  <span>{progress.bookmarkedIds.includes(selectedVideo.id) ? 'Saved' : 'Save Lesson'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowTranscript(!showTranscript)}
                  className="px-3 py-1.5 rounded-lg border border-[#E7EBE5] hover:border-[#124C3B] text-[#124C3B] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{showTranscript ? 'Hide Transcript' : 'Show Transcript'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => toggleCompleted(selectedVideo.id)}
                className={`px-3.5 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer ${
                  progress.completedIds.includes(selectedVideo.id)
                    ? 'bg-[#0D9488] text-white'
                    : 'bg-[#124C3B] text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {progress.completedIds.includes(selectedVideo.id) ? 'Completed' : 'Mark Lesson Complete'}
                </span>
              </button>
            </div>

            {/* Learning Objectives & Chapters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] space-y-2">
                <p className="font-bold text-[#124C3B] uppercase tracking-wider text-[11px]">
                  Learning Objectives
                </p>
                <ul className="space-y-1.5 text-[#202B28]">
                  {(selectedVideo.learningObjectives || []).map((obj, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488] shrink-0 mt-0.5" />
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-[#F8F8F2] border border-[#E7EBE5] space-y-2">
                <p className="font-bold text-[#124C3B] uppercase tracking-wider text-[11px]">
                  Lesson Chapters
                </p>
                <div className="space-y-1.5">
                  {(selectedVideo.chapters || []).map((ch, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveChapterIdx(idx)}
                      className={`w-full text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                        activeChapterIdx === idx
                          ? 'bg-white border-[#0D9488] text-[#124C3B]'
                          : 'border-transparent hover:bg-white text-[#52605B]'
                      }`}
                    >
                      <div className="font-semibold flex items-center justify-between">
                        <span>{ch.title}</span>
                        <span className="font-mono text-[10px] text-[#0D9488]">{ch.timestamp}</span>
                      </div>
                      <p className="text-[11px] text-[#52605B] mt-0.5">{ch.summary}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {showTranscript && selectedVideo.subtitlesTranscript && (
              <div className="p-3.5 rounded-xl bg-[#FEF6E6] border border-[#F2B544]/40 text-xs text-[#202B28] leading-relaxed">
                <strong className="text-[#124C3B] block mb-1">Lesson Subtitles & Summary Script:</strong>
                {selectedVideo.subtitlesTranscript}
              </div>
            )}

            {/* Quick Lesson Quiz */}
            {selectedVideo.quiz && selectedVideo.quiz.length > 0 && (
              <div className="p-4 rounded-xl border border-[#E7EBE5] bg-white space-y-2.5 text-xs">
                <div className="font-bold text-[#124C3B] flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[#0D9488]" />
                  <span>Quick Practice Check</span>
                </div>
                <p className="font-semibold text-[#202B28]">{selectedVideo.quiz[0].question}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedVideo.quiz[0].options.map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setQuizChoice(idx);
                        if (
                          idx === selectedVideo.quiz![0].correctIndex &&
                          !progress.completedIds.includes(selectedVideo.id)
                        ) {
                          toggleCompleted(selectedVideo.id);
                        }
                      }}
                      className={`text-left px-3 py-2 rounded-lg border font-medium cursor-pointer ${
                        quizChoice === idx
                          ? idx === selectedVideo.quiz![0].correctIndex
                            ? 'bg-[#0D9488] text-white border-[#0D9488]'
                            : 'bg-rose-50 text-rose-900 border-rose-300'
                          : 'bg-[#F8F8F2] border-[#E7EBE5] text-[#202B28]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                {quizChoice !== null && (
                  <p className="text-[#0D9488] font-medium">{selectedVideo.quiz[0].explanation}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
