import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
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
  Lock,
  Settings,
  Check,
  X,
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
import { ADMIN_LIGHT_THEMES, ADMIN_THEME_LIST, AdminLightThemeId } from './components/admin/adminThemes';
import { PWAInstallButton, useIsInsideInstalledApp } from './components/PWAInstallButton';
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
const THEME_STORAGE_KEY = 'ringtone_studio_theme_v2';
const GLASS_THEME_STORAGE_KEY = 'ringtone_studio_glass_theme_v1';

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
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [glassTheme, setGlassTheme] = useState<AdminLightThemeId>(() => {
    try {
      const saved = localStorage.getItem(GLASS_THEME_STORAGE_KEY) as AdminLightThemeId | null;
      return saved && saved in ADMIN_LIGHT_THEMES ? saved : 'alabaster';
    } catch {
      return 'alabaster';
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
  const mobileSettingsRef = useRef<HTMLDivElement | null>(null);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const isInsideApp = useIsInsideInstalledApp();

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
    if (!mobileSettingsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        mobileSettingsRef.current &&
        !mobileSettingsRef.current.contains(e.target as Node)
      ) {
        setMobileSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileSettingsOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileSettingsOpen]);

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
    root.setAttribute('data-glass-theme', glassTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const darkCanvasByTheme: Record<AdminLightThemeId, string> = {
        alabaster: '#06070A',
        porcelain: '#0B0907',
        glacier: '#040912',
        mint: '#040A08',
        lavender: '#07060F',
      };
      metaTheme.setAttribute(
        'content',
        theme === 'light' ? ADMIN_LIGHT_THEMES[glassTheme].canvasBg : darkCanvasByTheme[glassTheme]
      );
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
      localStorage.setItem(GLASS_THEME_STORAGE_KEY, glassTheme);
    } catch {
      // ignore storage errors
    }
  }, [theme, glassTheme]);

  useEffect(() => {
    if (isAdminRoute || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      const panes = gsap.utils.toArray<HTMLElement>('[data-glass-pane]');
      if (panes.length === 0) return;
      gsap.fromTo(
        panes,
        { opacity: 0, y: 12, scale: 0.994 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.42,
          stagger: 0.04,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        }
      );
    });
    return () => ctx.revert();
  }, [pathname, step, isAdminRoute]);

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

  const navigateTo = useCallback(
    (nextPath: string, nextStep?: StudioStep) => {
      if (nextStep === 'mood' && !track) return;
      if (nextStep === 'studio' && (!track || !analysis)) return;

      setMobileSettingsOpen(false);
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
    },
    [track, analysis]
  );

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
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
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
    setMobileSettingsOpen(false);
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

  const handleSelectGlassTheme = (id: AdminLightThemeId) => {
    setGlassTheme(id);
  };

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
    <div className="relative min-h-screen bg-[var(--st-page)] text-[var(--st-ink)] flex flex-col overflow-x-clip transition-colors duration-200">
      {/* Subtle Ambient Orbs Behind Frosted Glass Surfaces */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute -top-36 -left-24 w-[460px] h-[460px] rounded-full blur-3xl transition-colors duration-500"
          style={{ background: 'var(--st-orb-a)' }}
        />
        <div
          className="absolute top-1/3 -right-28 w-[520px] h-[520px] rounded-full blur-3xl transition-colors duration-500"
          style={{ background: 'var(--st-orb-b)' }}
        />
        <div
          className="absolute -bottom-32 left-1/4 w-[440px] h-[440px] rounded-full blur-3xl transition-colors duration-500"
          style={{ background: 'var(--st-orb-c)' }}
        />
      </div>

      {/* Top Bar: Frosted 3-Zone Apple-Minimal Header */}
      <header className="relative md:sticky md:top-0 z-30 border-b border-[var(--st-border)] studio-glass-chrome transition-colors duration-200">
        <div className="w-full px-3 sm:px-6 lg:px-8 xl:px-10 h-14 sm:h-16 flex items-center justify-between gap-2 md:gap-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/', 'source');
            }}
            className="inline-flex items-center gap-2 sm:gap-2.5 text-[15px] sm:text-lg font-bold tracking-tight text-[var(--st-ink)] min-w-0 shrink cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--st-accent)] rounded-lg"
          >
            <BrandLogo className="w-7 h-7 sm:w-8 sm:h-8 shrink-0 transition-transform duration-150 group-hover:scale-105" />
            <span className="truncate">Ringtone Studio</span>
          </a>

          <nav
            aria-label="Primary site and studio navigation"
            className="hidden md:flex items-center gap-1 lg:gap-2 text-xs lg:text-sm font-medium shrink-0"
          >
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/', 'source');
              }}
              className={`relative min-h-[40px] inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                isHomeRoute && activeStudioStep === 'source'
                  ? 'text-[var(--st-accent-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
              }`}
            >
              <Disc3 className="w-3.5 h-3.5" />
              <span>Studio</span>
              {isHomeRoute && activeStudioStep === 'source' && (
                <span aria-hidden="true" className="absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full bg-[var(--st-accent)]" />
              )}
            </a>

            {track && (
              <button
                type="button"
                onClick={() => navigateTo('/', 'mood')}
                className={`relative min-h-[40px] inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isHomeRoute && activeStudioStep === 'mood'
                    ? 'text-[var(--st-accent-ink)] font-semibold'
                    : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Mood</span>
                {isHomeRoute && activeStudioStep === 'mood' && (
                  <span aria-hidden="true" className="absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full bg-[var(--st-accent)]" />
                )}
              </button>
            )}

            {analysis && (
              <button
                type="button"
                onClick={() => navigateTo('/', 'studio')}
                className={`relative min-h-[40px] inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isHomeRoute && activeStudioStep === 'studio'
                    ? 'text-[var(--st-accent-ink)] font-semibold'
                    : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
                }`}
              >
                <Play
                  className={`w-3.5 h-3.5 ${
                    isHomeRoute && activeStudioStep === 'studio'
                      ? 'fill-[var(--st-accent-ink)]'
                      : 'fill-current'
                  }`}
                />
                <span>Editor</span>
                {isHomeRoute && activeStudioStep === 'studio' && (
                  <span aria-hidden="true" className="absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full bg-[var(--st-accent)]" />
                )}
              </button>
            )}

            <a
              href="/guides"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/guides');
              }}
              className={`relative min-h-[40px] inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/guides' || pathname.startsWith('/guides/')
                  ? 'text-[var(--st-accent-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Guides</span>
              {(pathname === '/guides' || pathname.startsWith('/guides/')) && (
                <span aria-hidden="true" className="absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full bg-[var(--st-accent)]" />
              )}
            </a>

            <a
              href="/about"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/about');
              }}
              className={`relative min-h-[40px] inline-flex items-center px-2.5 lg:px-3 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/about'
                  ? 'text-[var(--st-accent-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
              }`}
            >
              <span>About</span>
              {pathname === '/about' && (
                <span aria-hidden="true" className="absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full bg-[var(--st-accent)]" />
              )}
            </a>

            <a
              href="/contact"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/contact');
              }}
              className={`relative min-h-[40px] inline-flex items-center px-2.5 lg:px-3 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                pathname === '/contact'
                  ? 'text-[var(--st-accent-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
              }`}
            >
              <span>Contact</span>
              {pathname === '/contact' && (
                <span aria-hidden="true" className="absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full bg-[var(--st-accent)]" />
              )}
            </a>

            <button
              type="button"
              onClick={() => navigateTo('/', 'history')}
              className={`relative min-h-[40px] inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isHomeRoute && activeStudioStep === 'history'
                  ? 'text-[var(--st-accent-ink)] font-semibold'
                  : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span className="tabular-nums">Saved ({savedClips.length})</span>
              {isHomeRoute && activeStudioStep === 'history' && (
                <span aria-hidden="true" className="absolute bottom-0.5 left-2.5 right-2.5 h-[2px] rounded-full bg-[var(--st-accent)]" />
              )}
            </button>
          </nav>

          {/* Desktop / Tablet Right Controls */}
          <div className="hidden md:flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              role="group"
              aria-label="Glass theme presets"
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full studio-glass-well border border-[var(--st-border-strong)]"
            >
              {ADMIN_THEME_LIST.map((preset) => {
                const selected = glassTheme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={`${preset.label} glass theme`}
                    aria-label={`${preset.label} glass theme`}
                    aria-pressed={selected}
                    onClick={() => handleSelectGlassTheme(preset.id)}
                    className={`w-5 h-5 rounded-full border transition-all cursor-pointer ${
                      selected
                        ? 'ring-2 ring-[var(--st-accent)] ring-offset-1 ring-offset-[var(--st-page)] scale-110 border-white/80 dark:border-white/90'
                        : 'border-slate-900/25 dark:border-white/35 hover:scale-105'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${preset.swatch} 15%, ${preset.accent} 92%)`,
                    }}
                  />
                );
              })}
            </div>

            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-pressed={isLight}
              title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
              className="studio-btn-secondary min-h-[40px] min-w-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              {isLight ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-[var(--st-ink)] shrink-0" />
                  <span>Dark</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FFA239] shrink-0" />
                  <span>Light</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetStudio}
              className="studio-btn-primary min-h-[40px] px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              New Audio
            </button>
          </div>

          {/* Mobile Right Controls: New Audio (left) + Gear Icon Menu (top right) */}
          <div ref={mobileSettingsRef} className="flex md:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetStudio}
              className="studio-btn-primary h-8 px-3 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              New Audio
            </button>

            <button
              type="button"
              onClick={() => setMobileSettingsOpen((prev) => !prev)}
              aria-label="Theme and display settings"
              aria-expanded={mobileSettingsOpen}
              aria-haspopup="dialog"
              className={`w-8 h-8 rounded-full inline-flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                mobileSettingsOpen ? 'studio-btn-active' : 'studio-btn-secondary'
              }`}
            >
              <Settings
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  mobileSettingsOpen ? 'rotate-45 text-[var(--st-accent-ink)]' : 'text-[var(--st-ink)]'
                }`}
              />
            </button>

            {mobileSettingsOpen && (
              <div
                role="dialog"
                aria-label="Appearance and theme settings"
                className="absolute right-3 top-[calc(100%+6px)] w-[min(232px,calc(100vw-24px))] rounded-xl bg-[var(--st-card-solid)] border border-[var(--st-border-strong)] shadow-[0_18px_42px_-10px_rgba(0,0,0,0.28)] dark:shadow-[0_22px_48px_-10px_rgba(0,0,0,0.82)] p-3 space-y-2.5 z-50"
              >
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--st-divider)]">
                  <span className="text-[11px] font-bold tracking-tight text-[var(--st-ink)]">
                    Theme &amp; Display
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileSettingsOpen(false)}
                    aria-label="Close settings menu"
                    className="w-6 h-6 rounded-full bg-[var(--st-well)] hover:bg-[var(--st-active)] border border-[var(--st-border)] inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-3 h-3 text-[var(--st-ink-muted)]" />
                  </button>
                </div>

                {/* Light / Dark Toggle Mode */}
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--st-ink-faint)] block">
                    Mode
                  </span>
                  <div
                    role="group"
                    aria-label="App color mode"
                    className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--st-well)] border border-[var(--st-border)]"
                  >
                    <button
                      type="button"
                      onClick={() => setTheme('light')}
                      aria-pressed={isLight}
                      className={`h-7 rounded-md inline-flex items-center justify-center gap-1 text-[11px] font-semibold transition-all cursor-pointer ${
                        isLight
                          ? 'bg-[var(--st-active)] text-[var(--st-ink)] border border-[var(--st-accent-border)] shadow-xs'
                          : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                      }`}
                    >
                      <Sun className={`w-3 h-3 ${isLight ? 'text-[#D97706]' : ''}`} />
                      <span>Light</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme('dark')}
                      aria-pressed={!isLight}
                      className={`h-7 rounded-md inline-flex items-center justify-center gap-1 text-[11px] font-semibold transition-all cursor-pointer ${
                        !isLight
                          ? 'bg-[var(--st-active)] text-[var(--st-ink)] border border-[var(--st-accent-border)] shadow-xs'
                          : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                      }`}
                    >
                      <Moon className={`w-3 h-3 ${!isLight ? 'text-[var(--st-accent-ink)]' : ''}`} />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>

                {/* All 5 Glass Themes */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold uppercase tracking-wide text-[var(--st-ink-faint)]">
                      Themes
                    </span>
                    <span className="font-semibold text-[var(--st-accent-ink)]">
                      {ADMIN_LIGHT_THEMES[glassTheme].label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="App glass themes">
                    {ADMIN_THEME_LIST.map((preset, idx) => {
                      const selected = glassTheme === preset.id;
                      const isLastOdd = idx === ADMIN_THEME_LIST.length - 1;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => handleSelectGlassTheme(preset.id)}
                          className={`h-7 px-2 rounded-lg border inline-flex items-center justify-between gap-1.5 text-[11px] font-semibold transition-all cursor-pointer active:scale-[0.98] ${
                            isLastOdd ? 'col-span-2' : ''
                          } ${
                            selected
                              ? 'studio-btn-active'
                              : 'bg-[var(--st-well)] border-[var(--st-border)] text-[var(--st-ink)] hover:border-[var(--st-border-strong)]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-full border border-slate-900/25 dark:border-white/40 shrink-0"
                              style={{
                                background: `linear-gradient(135deg, ${preset.swatch} 15%, ${preset.accent} 92%)`,
                              }}
                            />
                            <span className="truncate">{preset.label}</span>
                          </span>
                          {selected && (
                            <Check className="w-3 h-3 text-[var(--st-accent-ink)] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* App APK Download (hidden automatically inside APK / installed PWA) */}
                {!isInsideApp && (
                  <div className="pt-2 border-t border-[var(--st-divider)]">
                    <a
                      href="/api/download-app"
                      download="RingtoneStudio.apk"
                      onClick={() => setMobileSettingsOpen(false)}
                      className="h-8 w-full inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg studio-btn-secondary text-[11px] font-semibold cursor-pointer active:scale-[0.98]"
                    >
                      <Download className="w-3 h-3 text-[var(--st-accent-ink)] shrink-0" />
                      <span>Install App (.apk)</span>
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Router */}
      <main className="relative z-10 flex-1 min-w-0 w-full px-3.5 sm:px-6 lg:px-8 xl:px-10">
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
                  theme={theme}
                  glassTheme={glassTheme}
                  onSelectGlassTheme={handleSelectGlassTheme}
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
                <div
                  data-glass-pane
                  className="studio-glass-pane rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5"
                >
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold text-[var(--st-ink)]">
                      Saved Ringtones
                    </h1>
                    <p className="text-xs text-[var(--st-ink-muted)] mt-0.5">
                      Stored locally in your browser for instant offline replay and download.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setStep(analysis ? 'studio' : track ? 'mood' : 'source')}
                      className="studio-btn-secondary min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-[var(--st-accent-ink)]" />
                      <span>Studio</span>
                    </button>
                    {savedClips.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleClearSaved()}
                        className="studio-btn-secondary min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-[var(--st-peach-ink)] hover:border-[#FFA239] whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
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
                    className="flex items-center gap-2.5 rounded-2xl border border-[#FFA239]/40 bg-[#FFA239]/12 px-4 py-3 text-xs text-[var(--st-peach-ink)]"
                  >
                    <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0" />
                    <span>{savedNotice}</span>
                  </div>
                )}

                {savedClips.length === 0 ? (
                  <div
                    data-glass-pane
                    className="rounded-3xl studio-glass-pane px-5 sm:px-6 py-12 sm:py-14 text-center space-y-4"
                  >
                    <p className="text-sm text-[var(--st-ink-muted)]">No saved ringtones yet.</p>
                    <button
                      type="button"
                      onClick={() => setStep(track ? 'mood' : 'source')}
                      className="studio-btn-primary min-h-[46px] px-6 py-2.5 rounded-full text-xs font-semibold cursor-pointer active:scale-[0.98]"
                    >
                      {track ? 'Open Studio' : 'Load Audio'}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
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
                          data-glass-pane
                          className={`group relative overflow-hidden rounded-3xl studio-glass-pane px-4 sm:px-5 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-all duration-200 ${
                            isPlayingThis
                              ? 'border-[var(--st-accent)] ring-2 ring-[var(--st-accent-soft)]'
                              : 'hover:border-[var(--st-border-strong)] hover:-translate-y-0.5'
                          }`}
                        >
                          {isLight ? (
                            <>
                              <img
                                src={backdropSrc}
                                alt=""
                                aria-hidden="true"
                                referrerPolicy="no-referrer"
                                className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none transition-all duration-300 motion-reduce:transform-none ${
                                  originalArt
                                    ? 'scale-115 blur-xl opacity-34 saturate-135'
                                    : 'scale-110 blur-xl opacity-24'
                                }`}
                              />
                              <div
                                aria-hidden="true"
                                className="absolute inset-0 bg-gradient-to-r from-white/86 via-white/74 to-white/66 pointer-events-none"
                              />
                            </>
                          ) : (
                            <>
                              <img
                                src={backdropSrc}
                                alt=""
                                aria-hidden="true"
                                referrerPolicy="no-referrer"
                                className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none transition-all duration-300 motion-reduce:transform-none ${
                                  originalArt
                                    ? 'scale-110 blur-xl opacity-30 saturate-125'
                                    : 'scale-110 blur-lg opacity-25'
                                }`}
                              />
                              <div
                                aria-hidden="true"
                                className="absolute inset-0 bg-gradient-to-r from-black/84 via-black/68 to-black/52 pointer-events-none"
                              />
                            </>
                          )}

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
                                className={`relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border shadow-md shrink-0 cursor-pointer group/art active:scale-95 transition-all ${
                                  isPlayingThis
                                    ? 'border-[var(--st-accent)]'
                                    : 'border-[var(--st-border-strong)] hover:border-[var(--st-accent-border)]'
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
                                    artworkSrc={coverSrc}
                                    selected={isPlayingThis}
                                    isPlaying={isPlayingThis}
                                    progress={isPlayingThis ? savedPlayProgress : 0}
                                  />
                                </span>
                              </button>
                            ) : (
                              <span
                                aria-hidden="true"
                                className="w-14 h-14 rounded-2xl overflow-hidden bg-[var(--st-well)] border border-[var(--st-border)] shadow-sm shrink-0 flex items-center justify-center"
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
                              <div className="text-sm sm:text-base font-bold text-[var(--st-ink)] min-w-0">
                                <MarqueeText
                                  text={`${item.trackTitle} — ${item.clipTitle}`}
                                  speedSec={14}
                                />
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--st-aqua-ink)]">
                                <span className="font-medium text-[var(--st-ink-muted)]">
                                  {item.moods.map(moodLabel).join(', ')}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-[var(--st-sky-ink)] font-semibold">
                                  {formatTimecode(item.startSec)}–{formatTimecode(item.endSec)} (
                                  {item.durationSec}s)
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="uppercase font-bold text-[var(--st-amber-ink)]">
                                  {item.format}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-[var(--st-ink-faint)]">
                                  {new Date(item.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="relative z-10 grid grid-cols-[1fr_auto_auto] sm:flex items-center justify-end gap-2 shrink-0 w-full sm:w-auto">
                            {hasStoredAudio ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadSaved(item)}
                                  className="studio-btn-secondary min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-full text-xs font-semibold hover:text-[var(--st-accent-ink)] whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
                                >
                                  <Download className="w-3.5 h-3.5 shrink-0 text-[var(--st-accent-ink)]" />
                                  <span>Download {item.format.toUpperCase()}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleShareSaved(item)}
                                  aria-label={`Share ${item.clipTitle}`}
                                  title={`Share ${item.clipTitle}`}
                                  className="studio-btn-secondary min-h-[44px] min-w-[44px] px-3 sm:px-3.5 py-2 inline-flex items-center justify-center gap-1.5 rounded-full text-xs font-semibold text-[var(--st-sky-ink)] hover:text-[var(--st-ink)] whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
                                >
                                  <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                                  <span className="hidden sm:inline">Share</span>
                                </button>
                              </>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteSaved(item.id)}
                              aria-label={`Remove ${item.clipTitle}`}
                              className="studio-btn-secondary min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full text-[var(--st-ink-muted)] hover:text-[var(--st-amber-ink)] hover:border-[#FFA239]/70 cursor-pointer shrink-0 active:scale-[0.98]"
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

      {/* Full-Width Responsive Frosted Footer on Every Page (No Public Admin Link) */}
      <footer className="relative z-10 border-t border-[var(--st-border)] studio-glass-chrome transition-colors duration-200 mt-auto pb-20 md:pb-0">
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-10 py-8 sm:py-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-7 sm:gap-8 items-start">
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
                  className="font-mono text-[var(--st-green-ink)] hover:underline inline-block py-1"
                >
                  {CONTACT_EMAIL}
                </a>
              </p>
            </div>

            {/* Guides Links */}
            <div className="md:col-span-5 space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--st-ink)]">
                <a
                  href="/guides"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo('/guides');
                  }}
                  className="hover:text-[var(--st-green-ink)] transition-colors inline-block py-1"
                >
                  Ringtone Guides
                </a>
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
                {GUIDE_PAGES.map((g) => (
                  <li key={g.slug}>
                    <a
                      href={g.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo(g.path);
                      }}
                      className="min-h-[36px] sm:min-h-0 py-1.5 sm:py-1 flex items-center text-[var(--st-ink-muted)] hover:text-[var(--st-green-ink)] transition-colors"
                    >
                      {g.category} · {g.slug.replace(/-/g, ' ')}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Legal & Site Info Links */}
            <div className="md:col-span-3 space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--st-ink)] py-1">Company &amp; Policies</h3>
              <ul className="grid grid-cols-2 sm:grid-cols-1 gap-x-3 gap-y-1 text-xs">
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
                      className="min-h-[36px] sm:min-h-0 py-1.5 sm:py-1 flex items-center text-[var(--st-ink-muted)] hover:text-[var(--st-green-ink)] transition-colors"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-7 pt-5 border-t border-[var(--st-divider)] flex flex-col sm:flex-row flex-wrap items-center justify-between gap-3 sm:gap-4 text-xs text-[var(--st-ink-faint)] text-center sm:text-left">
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

      {/* Mobile Fixed Bottom Navigation Bar: Studio, Mood (protected), Editor (protected), Saved */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 studio-glass-chrome border-t border-[var(--st-border)] pb-[env(safe-area-inset-bottom)] transition-colors duration-200"
      >
        <div className="grid grid-cols-4 items-center h-16 px-1.5">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/', 'source');
            }}
            className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
              isHomeRoute && activeStudioStep === 'source'
                ? 'text-[var(--st-accent-ink)]'
                : 'text-[var(--st-ink-muted)]'
            }`}
          >
            {isHomeRoute && activeStudioStep === 'source' && (
              <span aria-hidden="true" className="absolute top-1 w-7 h-[2.5px] rounded-full bg-[var(--st-accent)]" />
            )}
            <Disc3 className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight leading-none">Studio</span>
          </a>

          {(() => {
            const moodLocked = !track;
            const moodActive = isHomeRoute && activeStudioStep === 'mood';
            return (
              <button
                type="button"
                disabled={moodLocked}
                aria-disabled={moodLocked}
                aria-label={moodLocked ? 'Mood (Upload a song first)' : 'Mood'}
                onClick={() => navigateTo('/', 'mood')}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                  moodLocked
                    ? 'text-[var(--st-ink-disabled)] opacity-60 cursor-not-allowed'
                    : moodActive
                      ? 'text-[var(--st-accent-ink)] cursor-pointer'
                      : 'text-[var(--st-ink-muted)] cursor-pointer'
                }`}
              >
                {moodActive && (
                  <span aria-hidden="true" className="absolute top-1 w-7 h-[2.5px] rounded-full bg-[var(--st-accent)]" />
                )}
                <span className="relative inline-flex items-center justify-center">
                  <SlidersHorizontal className="w-5 h-5" />
                  {moodLocked && (
                    <Lock
                      aria-hidden="true"
                      className="w-2.5 h-2.5 absolute -top-1 -right-2 text-[var(--st-ink-faint)]"
                    />
                  )}
                </span>
                <span className="text-[10px] font-semibold tracking-tight leading-none">Mood</span>
              </button>
            );
          })()}

          {(() => {
            const editorLocked = !track || !analysis;
            const editorActive = isHomeRoute && activeStudioStep === 'studio';
            return (
              <button
                type="button"
                disabled={editorLocked}
                aria-disabled={editorLocked}
                aria-label={editorLocked ? 'Editor (Analyze mood first)' : 'Editor'}
                onClick={() => navigateTo('/', 'studio')}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                  editorLocked
                    ? 'text-[var(--st-ink-disabled)] opacity-60 cursor-not-allowed'
                    : editorActive
                      ? 'text-[var(--st-accent-ink)] cursor-pointer'
                      : 'text-[var(--st-ink-muted)] cursor-pointer'
                }`}
              >
                {editorActive && (
                  <span aria-hidden="true" className="absolute top-1 w-7 h-[2.5px] rounded-full bg-[var(--st-accent)]" />
                )}
                <span className="relative inline-flex items-center justify-center">
                  <Play className={`w-5 h-5 ${editorActive ? 'fill-[var(--st-accent-ink)]' : ''}`} />
                  {editorLocked && (
                    <Lock
                      aria-hidden="true"
                      className="w-2.5 h-2.5 absolute -top-1 -right-2 text-[var(--st-ink-faint)]"
                    />
                  )}
                </span>
                <span className="text-[10px] font-semibold tracking-tight leading-none">Editor</span>
              </button>
            );
          })()}

          <button
            type="button"
            onClick={() => navigateTo('/', 'history')}
            className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors cursor-pointer ${
              isHomeRoute && activeStudioStep === 'history'
                ? 'text-[var(--st-accent-ink)]'
                : 'text-[var(--st-ink-muted)]'
            }`}
          >
            {isHomeRoute && activeStudioStep === 'history' && (
              <span aria-hidden="true" className="absolute top-1 w-7 h-[2.5px] rounded-full bg-[var(--st-accent)]" />
            )}
            <ListMusic className="w-5 h-5" />
            <span className="text-[10px] font-semibold tracking-tight leading-none tabular-nums">
              Saved ({savedClips.length})
            </span>
          </button>
        </div>
      </nav>
      <OfflineIndicator />
    </div>
  );
}
