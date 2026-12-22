import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Trash2,
  ArrowLeft,
  Disc3,
  SlidersHorizontal,
  Play,
  Download,
  Share2,
  ListMusic,
  AlertCircle,
  Sun,
  Moon,
  BookOpen,
  Info,
  Mail,
} from 'lucide-react';
import {
  MOOD_CATEGORIES,
  MoodId,
  SavedRingtoneItem,
  SongAnalysisResult,
} from './types/ringtone';
import {
  extractAcousticTimeline,
  prepareAnalysisPayload,
  formatTimecode,
} from './utils/audioEngine';
import { parseJsonResponseSafe } from './utils/http';
import { APP_VERSION_LABEL } from './config/version';
import {
  CANONICAL_SITE_ORIGIN,
  CONTACT_EMAIL,
  CREATOR_PORTFOLIO_URL,
  GUIDE_PAGES,
  normalizePathname,
  resolvePageMeta,
} from './data/pagesMeta';
import {
  clearAllClipBlobs,
  deleteClipBlob,
  getClipBlob,
  listSavedClipArtworks,
  listSavedClipIds,
  saveClipArtwork,
} from './utils/savedClipsDb';
import { LoadedTrack, SourceIngestionPanel } from './components/SourceIngestionPanel';
import { MoodSelectionPanel } from './components/MoodSelectionPanel';
import { StudioWorkspacePanel } from './components/StudioWorkspacePanel';
import { CircularPlayButton } from './components/CircularPlayButton';
import { MarqueeText } from './components/MarqueeText';
import { BrandLogo } from './components/BrandLogo';
import { AdminManagerPage } from './components/AdminManagerPage';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { HomeHeroBanner, HomeLandingContent } from './components/HomeLandingSections';
import {
  AboutPage,
  ContactPage,
  DmcaPage,
  GuideArticlePage,
  GuidesIndexPage,
  NotFoundPage,
  PrivacyPage,
  TermsPage,
} from './components/LegalAndInfoPages';
import studioBannerImg from './assets/images/ringtone_studio_banner_1797870724751.jpg';
import songCoverVinylImg from './assets/images/song_cover_vinyl_1797870724454.jpg';

type StudioStep = 'source' | 'mood' | 'studio' | 'history';
export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'ringtone_studio_exports_v1';
const THEME_STORAGE_KEY = 'ringtone_studio_theme_v1';

function moodLabel(id: MoodId): string {
  return MOOD_CATEGORIES.find((m) => m.id === id)?.label || id;
}

interface StartAnalysisResponse {
  jobId?: string;
  status?: string;
  stage?: string;
  error?: string;
}

interface PollAnalysisResponse {
  jobId?: string;
  status?: 'processing' | 'completed' | 'failed';
  stage?: string;
  result?: SongAnalysisResult;
  error?: string;
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizePathname(window.location.pathname) : '/'
  );
  // Always land on homepage landing view first when loading "/"
  const [step, setStep] = useState<StudioStep>('source');
  const [track, setTrack] = useState<LoadedTrack | null>(null);
  const [selectedMoods, setSelectedMoods] = useState<MoodId[]>(['motivational']);
  const [analysis, setAnalysis] = useState<SongAnalysisResult | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState('');
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const analysisRunIdRef = useRef(0);

  const [savedClips, setSavedClips] = useState<SavedRingtoneItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedRingtoneItem[]) : [];
    } catch {
      return [];
    }
  });
  const [availableClipIds, setAvailableClipIds] = useState<Set<string>>(new Set());
  const [savedArtworks, setSavedArtworks] = useState<Record<string, string>>({});
  const [playingSavedId, setPlayingSavedId] = useState<string | null>(null);
  const [savedPlayProgress, setSavedPlayProgress] = useState<number>(0);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const savedAudioRef = useRef<HTMLAudioElement | null>(null);
  const savedAudioUrlRef = useRef<string | null>(null);
  const attemptedArtworkIdsRef = useRef<Set<string>>(new Set());

  const routeInfo = resolvePageMeta(pathname);
  const isHomeRoute = pathname === '/';
  const isAdminRoute = routeInfo.isAdmin;

  const stopSavedPlayback = useCallback(() => {
    if (savedAudioRef.current) {
      savedAudioRef.current.pause();
      savedAudioRef.current.ontimeupdate = null;
      savedAudioRef.current.onended = null;
      savedAudioRef.current.onerror = null;
      savedAudioRef.current = null;
    }
    if (savedAudioUrlRef.current) {
      URL.revokeObjectURL(savedAudioUrlRef.current);
      savedAudioUrlRef.current = null;
    }
    setPlayingSavedId(null);
    setSavedPlayProgress(0);
  }, []);

  const refreshSavedClipIds = useCallback(() => {
    void listSavedClipIds().then((ids) => setAvailableClipIds(ids));
    void listSavedClipArtworks().then((arts) => setSavedArtworks(arts));
  }, []);

  useEffect(() => {
    refreshSavedClipIds();
  }, [refreshSavedClipIds]);

  useEffect(() => {
    if (step !== 'history') {
      stopSavedPlayback();
    } else {
      refreshSavedClipIds();
    }
  }, [step, stopSavedPlayback, refreshSavedClipIds]);

  useEffect(() => {
    if (step !== 'history' || savedClips.length === 0) return;
    let cancelled = false;
    const missing = savedClips.filter(
      (item) =>
        !savedArtworks[item.id] &&
        !attemptedArtworkIdsRef.current.has(item.id) &&
        Boolean(item.trackTitle?.trim())
    );
    if (missing.length === 0) return;

    missing.forEach((item) => attemptedArtworkIdsRef.current.add(item.id));

    void Promise.all(
      missing.slice(0, 12).map(async (item) => {
        try {
          const res = await fetch(
            `/api/artwork?title=${encodeURIComponent(item.trackTitle.trim())}`
          );
          if (!res.ok) return;
          const data = await parseJsonResponseSafe<{ artworkDataUrl?: string | null }>(res);
          if (!data.artworkDataUrl || !data.artworkDataUrl.startsWith('data:image/')) return;
          await saveClipArtwork(item.id, data.artworkDataUrl);
          if (!cancelled) {
            setSavedArtworks((prev) => ({
              ...prev,
              [item.id]: data.artworkDataUrl!,
            }));
          }
        } catch {
          // keep fallback artwork silently
        }
      })
    );

    return () => {
      cancelled = true;
    };
  }, [step, savedClips, savedArtworks]);

  useEffect(() => {
    return () => {
      analysisRunIdRef.current += 1;
      stopSavedPlayback();
    };
  }, [stopSavedPlayback]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedClips));
    } catch {
      // ignore storage quota errors
    }
  }, [savedClips]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#F6F5EF' : '#000000');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const { meta, isKnownRoute, isAdmin } = resolvePageMeta(pathname);

    document.title = meta.title;

    const updateMetaTag = (selector: string, attr: 'name' | 'property', key: string, value: string) => {
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.content = value;
    };

    updateMetaTag('meta[name="description"]', 'name', 'description', meta.description);
    updateMetaTag('meta[property="og:title"]', 'property', 'og:title', meta.title);
    updateMetaTag('meta[property="og:description"]', 'property', 'og:description', meta.description);

    const robotsContent =
      isAdmin || !isKnownRoute
        ? 'noindex, nofollow, noarchive, nosnippet'
        : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';
    updateMetaTag('meta[name="robots"]', 'name', 'robots', robotsContent);

    const canonicalUrl = `${CANONICAL_SITE_ORIGIN}${meta.path === '/' ? '/' : meta.path}`;
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;
  }, [pathname]);

  const navigateTo = useCallback((nextPath: string, nextStep?: StudioStep) => {
    const normalized = normalizePathname(nextPath);
    if (typeof window !== 'undefined' && normalizePathname(window.location.pathname) !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPathname(normalized);
    if (nextStep) {
      setStep(nextStep);
    } else if (normalized === '/') {
      setStep('source');
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const navigateToStudioTool = useCallback(() => {
    if (pathname !== '/') {
      if (typeof window !== 'undefined') {
        window.history.pushState({}, '', '/');
      }
      setPathname('/');
      setStep('source');
      setTimeout(() => {
        document.getElementById('studio-tool')?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
      return;
    }
    setStep('source');
    document.getElementById('studio-tool')?.scrollIntoView({ behavior: 'smooth' });
  }, [pathname]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleTrackLoaded = (loaded: LoadedTrack) => {
    setTrack(loaded);
    setAnalysis(null);
    setAnalysisError(null);
    setStep('mood');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleToggleMood = (mood: MoodId) => {
    setSelectedMoods((prev) =>
      prev.includes(mood) ? prev.filter((m) => m !== mood) : [...prev, mood]
    );
  };

  const handleSelectAllMoods = () => {
    if (selectedMoods.length === MOOD_CATEGORIES.length) {
      setSelectedMoods(['motivational']);
    } else {
      setSelectedMoods(MOOD_CATEGORIES.map((m) => m.id));
    }
  };

  const handleAnalyzeSong = async () => {
    if (!track || selectedMoods.length === 0) return;

    const runId = ++analysisRunIdRef.current;
    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisStage('Preparing audio...');

    try {
      const { base64, mimeType } = await prepareAnalysisPayload(
        track.audioBuffer,
        track.originalBlob
      );
      if (analysisRunIdRef.current !== runId) return;

      const acousticTimeline = extractAcousticTimeline(track.audioBuffer);

      setAnalysisStage('Analyzing song...');
      const startRes = await fetch('/api/analyze-song/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          trackTitle: track.title,
          durationSec: track.durationSec,
          selectedMoods,
          acousticTimeline,
        }),
      });

      const startData = await parseJsonResponseSafe<StartAnalysisResponse>(startRes);
      if (!startRes.ok || !startData.jobId) {
        throw new Error(startData.error || 'Failed to start song analysis.');
      }

      if (startData.stage) {
        setAnalysisStage(startData.stage);
      }

      const deadline = Date.now() + 180_000;
      while (Date.now() < deadline) {
        if (analysisRunIdRef.current !== runId) return;
        await new Promise((r) => setTimeout(r, 1200));
        if (analysisRunIdRef.current !== runId) return;

        const pollRes = await fetch(
          `/api/analyze-song/status/${encodeURIComponent(startData.jobId)}`
        );
        const pollData = await parseJsonResponseSafe<PollAnalysisResponse>(pollRes);

        if (pollData.stage) {
          setAnalysisStage(pollData.stage);
        }

        if (pollData.status === 'completed' && pollData.result) {
          setAnalysis(pollData.result);
          setStep('studio');
          return;
        }

        if (pollData.status === 'failed' || !pollRes.ok) {
          throw new Error(pollData.error || 'Song analysis failed. Please try again.');
        }
      }

      throw new Error('Song analysis timed out. Please try again.');
    } catch (err) {
      if (analysisRunIdRef.current !== runId) return;
      setAnalysisError(
        err instanceof Error ? err.message : 'Song analysis failed. Please try again.'
      );
    } finally {
      if (analysisRunIdRef.current === runId) {
        setIsAnalyzing(false);
        setAnalysisStage('');
      }
    }
  };

  const handleResetStudio = () => {
    analysisRunIdRef.current += 1;
    setIsAnalyzing(false);
    setAnalysisStage('');
    setTrack(null);
    setAnalysis(null);
    setAnalysisError(null);
    navigateToStudioTool();
  };

  const handleClipExported = (item: SavedRingtoneItem) => {
    setSavedClips((prev) => [item, ...prev].slice(0, 25));
    if (track?.metadata?.artworkDataUrl) {
      setSavedArtworks((prev) => ({
        ...prev,
        [item.id]: track.metadata!.artworkDataUrl!,
      }));
    }
    refreshSavedClipIds();
  };

  const handleTogglePlaySaved = async (item: SavedRingtoneItem) => {
    setSavedNotice(null);
    if (playingSavedId === item.id) {
      stopSavedPlayback();
      return;
    }

    stopSavedPlayback();
    const blob = await getClipBlob(item.id);
    if (!blob) {
      setSavedNotice('Audio preview is unavailable for this older clip.');
      refreshSavedClipIds();
      return;
    }

    const playableBlob =
      item.format === 'm4r' || blob.type === 'audio/x-m4r'
        ? new Blob([blob], { type: 'audio/mp4' })
        : blob;

    const url = URL.createObjectURL(playableBlob);
    const audio = new Audio(url);
    savedAudioRef.current = audio;
    savedAudioUrlRef.current = url;
    setPlayingSavedId(item.id);
    setSavedPlayProgress(0);

    audio.ontimeupdate = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : item.durationSec;
      if (dur > 0) {
        setSavedPlayProgress(Math.max(0, Math.min(1, audio.currentTime / dur)));
      }
    };
    audio.onended = () => {
      stopSavedPlayback();
    };
    audio.onerror = () => {
      stopSavedPlayback();
      setSavedNotice('Unable to play this saved clip in the browser.');
    };

    try {
      await audio.play();
    } catch {
      stopSavedPlayback();
      setSavedNotice('Playback was blocked by browser autoplay rules. Tap Play again.');
    }
  };

  const handleDownloadSaved = async (item: SavedRingtoneItem) => {
    setSavedNotice(null);
    const blob = await getClipBlob(item.id);
    if (!blob) {
      setSavedNotice('Stored audio is no longer available for this clip.');
      refreshSavedClipIds();
      return;
    }

    const fallbackName = `${(item.trackTitle || 'ringtone')
      .replace(/[^a-z0-9-_ ]+/gi, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 48)}_ringtone_${Math.round(item.durationSec)}s.${item.format}`;

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.style.display = 'none';
    anchor.rel = 'noopener';
    anchor.href = url;
    anchor.download = item.fileName || fallbackName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const handleShareSaved = async (item: SavedRingtoneItem) => {
    setSavedNotice(null);
    const blob = await getClipBlob(item.id);
    if (!blob) {
      setSavedNotice('Stored audio is no longer available for sharing.');
      refreshSavedClipIds();
      return;
    }

    const fallbackName = `${(item.trackTitle || 'ringtone')
      .replace(/[^a-z0-9-_ ]+/gi, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 48)}_ringtone_${Math.round(item.durationSec)}s.${item.format}`;
    const fileName = item.fileName || fallbackName;
    const mimeType =
      blob.type ||
      (item.format === 'mp3'
        ? 'audio/mpeg'
        : item.format === 'wav'
          ? 'audio/wav'
          : 'audio/mp4');
    const file = new File([blob], fileName, { type: mimeType });

    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      setSavedNotice('Direct sharing is not supported in this browser. Tap Download to share manually.');
      return;
    }

    try {
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: item.trackTitle,
          text: `${item.trackTitle} — ${item.clipTitle} (${item.durationSec}s ringtone)`,
          files: [file],
        });
      } else {
        setSavedNotice('Direct audio file sharing is not supported on this device. Tap Download to share in messaging apps.');
      }
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'AbortError') {
        setSavedNotice('Could not open the share sheet. Try downloading the ringtone instead.');
      }
    }
  };

  const handleDeleteSaved = async (id: string) => {
    if (playingSavedId === id) {
      stopSavedPlayback();
    }
    setSavedClips((prev) => prev.filter((item) => item.id !== id));
    setSavedArtworks((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    await deleteClipBlob(id);
    refreshSavedClipIds();
  };

  const handleClearSaved = async () => {
    stopSavedPlayback();
    setSavedClips([]);
    setSavedArtworks({});
    setSavedNotice(null);
    await clearAllClipBlobs();
    setAvailableClipIds(new Set());
  };

  const activeStudioStep: StudioStep = step === 'history' ? 'history' : step;
  const isLight = theme === 'light';

  if (isAdminRoute) {
    return (
      <AdminManagerPage
        theme={theme}
        onToggleTheme={toggleTheme}
        onBackToStudio={() => navigateTo('/')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[var(--st-page)] text-[var(--st-ink)] flex flex-col overflow-x-clip transition-colors duration-200">
      {/* Top Bar: full-width 3-zone header */}
      <header className="border-b border-[var(--st-border)] bg-[var(--st-chrome)] md:sticky md:top-0 z-30 md:backdrop-blur-md transition-colors duration-200">
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 h-14 sm:h-16 flex items-center justify-between gap-2.5 md:gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/', 'source');
            }}
            className="inline-flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-[var(--st-ink)] whitespace-nowrap shrink-0 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#08CB00] rounded-lg"
          >
            <BrandLogo className="w-8 h-8 transition-transform duration-150 group-hover:scale-105" />
            <span>Ringtone Studio</span>
          </a>

          <nav
            aria-label="Primary site and studio navigation"
            className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium"
          >
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/', 'source');
              }}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                isHomeRoute && activeStudioStep === 'source'
                  ? 'text-[var(--st-green-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
              }`}
            >
              <Disc3 className="w-4 h-4" />
              <span>Studio</span>
            </a>

            {track && (
              <button
                type="button"
                onClick={() => navigateTo('/', 'mood')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isHomeRoute && activeStudioStep === 'mood'
                    ? 'text-[var(--st-green-ink)] font-semibold'
                    : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Mood</span>
              </button>
            )}

            {analysis && (
              <button
                type="button"
                onClick={() => navigateTo('/', 'studio')}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isHomeRoute && activeStudioStep === 'studio'
                    ? 'text-[var(--st-green-ink)] font-semibold'
                    : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                }`}
              >
                <Play
                  className={`w-3.5 h-3.5 ${
                    isHomeRoute && activeStudioStep === 'studio'
                      ? 'fill-[var(--st-green-ink)]'
                      : 'fill-current'
                  }`}
                />
                <span>Editor</span>
              </button>
            )}

            <a
              href="/guides"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/guides');
              }}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/guides' || pathname.startsWith('/guides/')
                  ? 'text-[var(--st-green-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>Guides</span>
            </a>

            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/about');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/about'
                  ? 'text-[var(--st-green-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
              }`}
            >
              About
            </a>

            <a
              href="/contact"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/contact');
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/contact'
                  ? 'text-[var(--st-green-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
              }`}
            >
              Contact
            </a>

            <button
              type="button"
              onClick={() => navigateTo('/', 'history')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isHomeRoute && activeStudioStep === 'history'
                  ? 'text-[var(--st-green-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
              }`}
            >
              <ListMusic className="w-4 h-4" />
              <span>Saved ({savedClips.length})</span>
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-pressed={isLight}
              title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs font-semibold text-[var(--st-ink)] hover:border-[#08CB00] transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              {isLight ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-[var(--st-ink)] shrink-0" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FFA239] shrink-0" />
                  <span className="hidden sm:inline">Light</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetStudio}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#08CB00] text-black text-xs font-bold hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              New Audio
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Router */}
      <main className="flex-1 min-w-0 w-full px-4 sm:px-6 lg:px-8 xl:px-10">
        {pathname === '/about' ? (
          <AboutPage onNavigate={(p) => navigateTo(p)} />
        ) : pathname === '/contact' ? (
          <ContactPage onNavigate={(p) => navigateTo(p)} />
        ) : pathname === '/privacy' ? (
          <PrivacyPage onNavigate={(p) => navigateTo(p)} />
        ) : pathname === '/terms' ? (
          <TermsPage onNavigate={(p) => navigateTo(p)} />
        ) : pathname === '/dmca' ? (
          <DmcaPage onNavigate={(p) => navigateTo(p)} />
        ) : pathname === '/guides' ? (
          <GuidesIndexPage onNavigate={(p) => navigateTo(p)} />
        ) : routeInfo.guide ? (
          <GuideArticlePage guide={routeInfo.guide} onNavigate={(p) => navigateTo(p)} />
        ) : !routeInfo.isKnownRoute ? (
          <NotFoundPage attemptedPath={pathname} onNavigate={(p) => navigateTo(p)} />
        ) : (
          <>
            {step === 'source' && (
              <>
                <HomeHeroBanner
                  onStartTool={navigateToStudioTool}
                  onNavigate={(p) => navigateTo(p)}
                />
                <SourceIngestionPanel onTrackLoaded={handleTrackLoaded} />
                <HomeLandingContent
                  onNavigate={(p) => navigateTo(p)}
                  onJumpToTool={navigateToStudioTool}
                />
              </>
            )}

            {step === 'mood' && track && (
              <MoodSelectionPanel
                track={track}
                selectedMoods={selectedMoods}
                onToggleMood={handleToggleMood}
                onSelectAllMoods={handleSelectAllMoods}
                onAnalyze={handleAnalyzeSong}
                onChangeSong={() => setStep('source')}
                isAnalyzing={isAnalyzing}
                analysisStage={analysisStage}
                errorMsg={analysisError}
                theme={theme}
              />
            )}

            {step === 'studio' && track && analysis && (
              <StudioWorkspacePanel
                track={track}
                selectedMoods={selectedMoods}
                analysis={analysis}
                onChangeMoods={() => setStep('mood')}
                onClipExported={handleClipExported}
                theme={theme}
              />
            )}

            {step === 'history' && (
              <section className="w-full pt-4 sm:pt-6 pb-28 md:pb-12 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                  <h1 className="text-xl sm:text-2xl font-bold text-[var(--st-ink)]">
                    Saved Ringtones
                  </h1>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setStep(analysis ? 'studio' : track ? 'mood' : 'source')}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs font-semibold text-[var(--st-ink)] hover:border-[#08CB00]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-[var(--st-sky-ink)]" />
                      <span>Studio</span>
                    </button>
                    {savedClips.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleClearSaved()}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--st-border)] bg-[var(--st-card)] text-xs font-semibold text-[var(--st-peach-ink)] hover:border-[#FFA239] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear All</span>
                      </button>
                    )}
                  </div>
                </div>

                {savedNotice && (
                  <div
                    role="alert"
                    className="flex items-center gap-2.5 rounded-xl border border-[#FFA239]/40 bg-[#FFA239]/12 px-4 py-3 text-xs text-[var(--st-peach-ink)]"
                  >
                    <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0" />
                    <span>{savedNotice}</span>
                  </div>
                )}

                {savedClips.length === 0 ? (
                  <div className="rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] px-5 sm:px-6 py-12 sm:py-14 text-center space-y-4">
                    <p className="text-sm text-[var(--st-ink-muted)]">No saved ringtones yet.</p>
                    <button
                      type="button"
                      onClick={() => setStep(track ? 'mood' : 'source')}
                      className="min-h-[46px] px-6 py-2.5 rounded-full bg-[#08CB00] text-black text-xs font-bold hover:brightness-110 transition-all cursor-pointer active:scale-[0.98]"
                    >
                      {track ? 'Open Studio' : 'Load Audio'}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
                    {savedClips.map((item) => {
                      const hasStoredAudio = availableClipIds.has(item.id);
                      const isPlayingThis = playingSavedId === item.id;
                      const activeTrackArt =
                        track &&
                        track.metadata?.artworkDataUrl &&
                        track.title.trim().toLowerCase() === item.trackTitle.trim().toLowerCase()
                          ? track.metadata.artworkDataUrl
                          : undefined;
                      const originalArt = savedArtworks[item.id] || activeTrackArt;
                      const coverSrc = originalArt || songCoverVinylImg;
                      const backdropSrc = originalArt || studioBannerImg;
                      return (
                        <div
                          key={item.id}
                          className={`group relative overflow-hidden rounded-2xl border bg-[#08080A] px-4 sm:px-5 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-lg shadow-black/30 transition-all duration-200 ${
                            isPlayingThis
                              ? 'border-[#08CB00] shadow-[#08CB00]/20'
                              : 'border-[#FFFDF6]/20 hover:border-[#FFFDF6]/40'
                          }`}
                        >
                          <img
                            src={backdropSrc}
                            alt=""
                            aria-hidden="true"
                            referrerPolicy="no-referrer"
                            className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none transition-all duration-300 motion-reduce:transform-none ${
                              originalArt
                                ? 'scale-110 blur-[6px] opacity-85 saturate-[1.35] group-hover:scale-115 group-hover:opacity-95'
                                : 'scale-110 blur-[4px] opacity-55 group-hover:scale-115'
                            }`}
                          />
                          <div
                            aria-hidden="true"
                            className={`absolute inset-0 pointer-events-none ${
                              isPlayingThis
                                ? 'bg-gradient-to-r from-black/84 via-[#071906]/52 to-black/42'
                                : 'bg-gradient-to-r from-black/84 via-black/52 to-black/38'
                            }`}
                          />

                          <div className="relative z-10 flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                            {hasStoredAudio ? (
                              <button
                                type="button"
                                onClick={() => void handleTogglePlaySaved(item)}
                                aria-label={
                                  isPlayingThis
                                    ? `Pause ${item.clipTitle}`
                                    : `Play ${item.clipTitle}`
                                }
                                className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border shadow-xl shadow-black/70 shrink-0 cursor-pointer group/art active:scale-95 transition-all ${
                                  isPlayingThis
                                    ? 'border-[#08CB00]'
                                    : 'border-[#FFFDF6]/35 hover:border-[#08CB00]/80'
                                }`}
                              >
                                <img
                                  src={coverSrc}
                                  alt={`${item.trackTitle} cover art`}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover object-center group-hover/art:scale-105 transition-transform duration-200"
                                />
                                <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                                  <CircularPlayButton
                                    asSpan
                                    size="sm"
                                    variant="primary"
                                    selected={isPlayingThis}
                                    isPlaying={isPlayingThis}
                                    progress={isPlayingThis ? savedPlayProgress : 0}
                                  />
                                </span>
                              </button>
                            ) : (
                              <span
                                aria-hidden="true"
                                className="w-14 h-14 rounded-xl overflow-hidden bg-black/60 border border-[#FFFDF6]/25 shadow-lg shadow-black/60 shrink-0 flex items-center justify-center"
                              >
                                <img
                                  src={coverSrc}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover object-center opacity-85"
                                />
                              </span>
                            )}

                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="text-sm sm:text-base font-bold text-[#FFFDF6] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] min-w-0">
                                <MarqueeText
                                  text={`${item.trackTitle} — ${item.clipTitle}`}
                                  speedSec={14}
                                />
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#E4F6F9] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                                <span className="font-medium">{item.moods.map(moodLabel).join(', ')}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-[#B6E4FF] font-medium">
                                  {formatTimecode(item.startSec)}–{formatTimecode(item.endSec)} (
                                  {item.durationSec}s)
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="uppercase font-bold text-[#FFB45C]">
                                  {item.format}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-[#FFFDF6]/80">
                                  {new Date(item.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="relative z-10 flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
                            {hasStoredAudio && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadSaved(item)}
                                  className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border border-[#FFFDF6]/30 bg-black/55 backdrop-blur-md text-xs font-semibold text-[#FFFDF6] hover:border-[#08CB00] hover:text-[#08CB00] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5 shrink-0" />
                                  <span>Download {item.format.toUpperCase()}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleShareSaved(item)}
                                  aria-label={`Share ${item.clipTitle}`}
                                  title={`Share ${item.clipTitle}`}
                                  className="min-h-[44px] px-3.5 py-2 inline-flex items-center justify-center gap-1.5 rounded-full border border-[#FFFDF6]/30 bg-black/55 backdrop-blur-md text-xs font-semibold text-[#B6E4FF] hover:border-[#97D7FF] hover:text-[#FFFDF6] transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
                                >
                                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                                  <span className="hidden sm:inline">Share</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteSaved(item.id)}
                              aria-label={`Remove ${item.clipTitle}`}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full border border-[#FFFDF6]/25 bg-black/50 backdrop-blur-md text-[#FFFDF6]/85 hover:text-[#FFA239] hover:border-[#FFA239]/70 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>

      {/* Full-Width Responsive Footer on Every Page (No Public Admin Link) */}
      <footer className="border-t border-[var(--st-border)] bg-[var(--st-card)] transition-colors duration-200 mt-auto pb-20 md:pb-0">
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            {/* Brand Column */}
            <div className="md:col-span-4 space-y-3">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo('/', 'source');
                }}
                className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-[var(--st-ink)] cursor-pointer group"
              >
                <BrandLogo className="w-8 h-8 transition-transform duration-150 group-hover:scale-105" />
                <span>Ringtone Studio</span>
              </a>
              <p className="text-xs leading-relaxed text-[var(--st-ink-muted)] max-w-sm">
                Upload audio files, paste a YouTube link, or add a direct audio URL for audio you
                have rights to use, detect mood-matched highlights, and export 30-second MP3, M4R,
                and WAV ringtones.
              </p>
              <p className="text-xs">
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-mono text-[var(--st-green-ink)] hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>
              </p>
            </div>

            {/* Guides Links */}
            <div className="md:col-span-5 space-y-3">
              <h3 className="text-xs font-semibold text-[var(--st-ink)]">
                <a
                  href="/guides"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo('/guides');
                  }}
                  className="hover:text-[var(--st-green-ink)] transition-colors"
                >
                  Ringtone Guides
                </a>
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                {GUIDE_PAGES.map((g) => (
                  <li key={g.slug}>
                    <a
                      href={g.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo(g.path);
                      }}
                      className="text-[var(--st-ink-muted)] hover:text-[var(--st-green-ink)] transition-colors"
                    >
                      {g.category} · {g.slug.replace(/-/g, ' ')}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Legal & Site Info Links */}
            <div className="md:col-span-3 space-y-3">
              <h3 className="text-xs font-semibold text-[var(--st-ink)]">Company &amp; Policies</h3>
              <ul className="grid grid-cols-2 sm:grid-cols-1 gap-2 text-xs">
                {[
                  { label: 'About', path: '/about' },
                  { label: 'Contact', path: '/contact' },
                  { label: 'Privacy Policy', path: '/privacy' },
                  { label: 'Terms of Service', path: '/terms' },
                  { label: 'Copyright / DMCA', path: '/dmca' },
                ].map((item) => (
                  <li key={item.path}>
                    <a
                      href={item.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo(item.path);
                      }}
                      className="text-[var(--st-ink-muted)] hover:text-[var(--st-green-ink)] transition-colors"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-[var(--st-divider)] flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--st-ink-faint)]">
            <p>© {new Date().getFullYear()} Ringtone Studio. All rights reserved.</p>
            <p className="text-[var(--st-ink-muted)]">
              Created by{' '}
              <a
                href={CREATOR_PORTFOLIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[var(--st-green-ink)] hover:underline transition-colors"
              >
                Gowtham
              </a>
            </p>
            <div className="flex items-center gap-2.5 font-mono tabular-nums">
              <span className="version-gold-badge">
                <span className="version-gold-text">Version: {APP_VERSION_LABEL}</span>
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--st-chrome)] backdrop-blur-md border-t border-[var(--st-border)] pb-[env(safe-area-inset-bottom)] transition-colors duration-200"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/', 'source');
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
              isHomeRoute && activeStudioStep === 'source'
                ? 'text-[var(--st-green-ink)]'
                : 'text-[var(--st-ink-muted)]'
            }`}
          >
            <Disc3 className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight">Studio</span>
          </a>

          <a
            href="/guides"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/guides');
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
              pathname === '/guides' || pathname.startsWith('/guides/')
                ? 'text-[var(--st-green-ink)]'
                : 'text-[var(--st-ink-muted)]'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight">Guides</span>
          </a>

          <button
            type="button"
            onClick={() => navigateTo('/', 'history')}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              isHomeRoute && activeStudioStep === 'history'
                ? 'text-[var(--st-green-ink)]'
                : 'text-[var(--st-ink-muted)]'
            }`}
          >
            <ListMusic className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight">
              Saved ({savedClips.length})
            </span>
          </button>

          <a
            href="/about"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/about');
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
              pathname === '/about'
                ? 'text-[var(--st-green-ink)]'
                : 'text-[var(--st-ink-muted)]'
            }`}
          >
            <Info className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight">About</span>
          </a>

          <a
            href="/contact"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/contact');
            }}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
              pathname === '/contact'
                ? 'text-[var(--st-green-ink)]'
                : 'text-[var(--st-ink-muted)]'
            }`}
          >
            <Mail className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight">Contact</span>
          </a>
        </div>
      </nav>
      <OfflineIndicator />
    </div>
  );
}
