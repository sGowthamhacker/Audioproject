import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Download,
  Loader2,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  Disc3,
  RotateCcw,
} from 'lucide-react';
import {
  EQ_ENHANCEMENT_TOGGLES,
  EnergyLevel,
  EqEnhancements,
  ExportFormat,
  MOOD_CATEGORIES,
  MoodId,
  RingtoneCandidate,
  STEM_ISOLATION_MODES,
  SavedRingtoneItem,
  SongAnalysisResult,
  SongSectionItem,
} from '../types/ringtone';
import {
  extractWaveformPeaks,
  formatClock,
  formatTimecode,
  renderMasteredRingtoneBuffer,
  renderMasteredRingtoneMp3Blob,
  renderMasteredRingtoneWavBlob,
} from '../utils/audioEngine';
import { parseJsonResponseSafe } from '../utils/http';
import { saveClipArtwork, saveClipBlob } from '../utils/savedClipsDb';
import { LoadedTrack } from './SourceIngestionPanel';
import { WaveformStudioCanvas } from './WaveformStudioCanvas';
import { CircularPlayButton } from './CircularPlayButton';
import { MarqueeText } from './MarqueeText';
import { SecurityCaptcha } from './SecurityCaptcha';
import studioBannerImg from '../assets/images/ringtone_studio_banner_1797870724751.jpg';
import songCoverVinylImg from '../assets/images/song_cover_vinyl_1797870724454.jpg';

interface StudioWorkspacePanelProps {
  track: LoadedTrack;
  selectedMoods: MoodId[];
  analysis: SongAnalysisResult;
  theme?: 'dark' | 'light';
  onChangeMoods: () => void;
  onClipExported: (item: SavedRingtoneItem) => void;
}

function moodLabel(id: MoodId): string {
  return MOOD_CATEGORIES.find((m) => m.id === id)?.label || id;
}

export const StudioWorkspacePanel: React.FC<StudioWorkspacePanelProps> = ({
  track,
  selectedMoods,
  analysis,
  theme = 'dark',
  onChangeMoods,
  onClipExported,
}) => {
  const initialCandidate = analysis.topCandidates[0];
  const [activeSelectionId, setActiveSelectionId] = useState<string>(
    initialCandidate?.id || 'custom'
  );
  const [activeClipTitle, setActiveClipTitle] = useState<string>(
    initialCandidate?.title || 'AI Selected Highlight'
  );
  const [clipStartSec, setClipStartSec] = useState<number>(
    initialCandidate?.startSec ?? 0
  );
  const [clipEndSec, setClipEndSec] = useState<number>(
    initialCandidate?.endSec ?? Math.min(30, track.durationSec)
  );

  const [moodFilter, setMoodFilter] = useState<'all' | MoodId>('all');
  const [energyFilter, setEnergyFilter] = useState<'all' | EnergyLevel>('all');
  const [eqEnhancements, setEqEnhancements] = useState<EqEnhancements>({
    bassBoost: false,
    vocalClarity: false,
    trebleLift: false,
  });
  const [stemBalance, setStemBalance] = useState<number>(0);

  const [playbackMode, setPlaybackMode] = useState<'idle' | 'ringtone' | 'full'>('idle');
  const [playheadSec, setPlayheadSec] = useState<number | null>(
    initialCandidate?.startSec ?? 0
  );
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const previewReqIdRef = useRef<number>(0);
  const sliderDebounceRef = useRef<number | null>(null);
  const playMetaRef = useRef<{
    startedAtCtxTime: number;
    originSec: number;
    stopAtSec: number;
  } | null>(null);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('mp3');
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportHumanStatus, setExportHumanStatus] = useState<'idle' | 'verified'>('idle');
  const [exportHumanToken, setExportHumanToken] = useState<string | null>(null);
  const [exportTokenExpiresAt, setExportTokenExpiresAt] = useState<number>(0);
  const [exportVerifyPrompt, setExportVerifyPrompt] = useState(false);
  const [exportCooldownSec, setExportCooldownSec] = useState(0);
  const exportCooldownIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exportCooldownIntervalRef.current !== null) {
        window.clearInterval(exportCooldownIntervalRef.current);
      }
    };
  }, []);

  const startExportCooldown = (seconds = 5) => {
    if (exportCooldownIntervalRef.current !== null) {
      window.clearInterval(exportCooldownIntervalRef.current);
    }
    setExportCooldownSec(seconds);
    exportCooldownIntervalRef.current = window.setInterval(() => {
      setExportCooldownSec((prev) => {
        if (prev <= 1) {
          if (exportCooldownIntervalRef.current !== null) {
            window.clearInterval(exportCooldownIntervalRef.current);
            exportCooldownIntervalRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const peaks = useMemo(
    () => extractWaveformPeaks(track.audioBuffer, 340),
    [track.audioBuffer]
  );

  const stopPlayback = useCallback((preserveCursor = false) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.onended = null;
      try {
        sourceNodeRef.current.stop();
      } catch {
        // already stopped
      }
      sourceNodeRef.current = null;
    }
    if (audioCtxRef.current && playMetaRef.current && preserveCursor) {
      const elapsed = audioCtxRef.current.currentTime - playMetaRef.current.startedAtCtxTime;
      const pausedAt = Math.min(
        playMetaRef.current.stopAtSec,
        playMetaRef.current.originSec + Math.max(0, elapsed)
      );
      setPlayheadSec(pausedAt);
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    playMetaRef.current = null;
    setPlaybackMode('idle');
  }, []);

  useEffect(() => {
    return () => {
      if (sliderDebounceRef.current !== null) {
        window.clearTimeout(sliderDebounceRef.current);
      }
      stopPlayback(false);
    };
  }, [stopPlayback]);

  const startPlaybackLoop = useCallback(() => {
    const tick = () => {
      const ctx = audioCtxRef.current;
      const meta = playMetaRef.current;
      if (!ctx || !meta) return;
      const elapsed = ctx.currentTime - meta.startedAtCtxTime;
      const current = meta.originSec + elapsed;
      if (current >= meta.stopAtSec) {
        setPlayheadSec(meta.stopAtSec);
        stopPlayback(false);
        return;
      }
      setPlayheadSec(current);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopPlayback]);

  const playMasteredPreview = useCallback(
    async (
      startSec = clipStartSec,
      endSec = clipEndSec,
      resumeFromSec?: number,
      eqOverride?: EqEnhancements,
      stemBalanceOverride?: number
    ) => {
      const reqId = ++previewReqIdRef.current;
      stopPlayback(false);
      try {
        const activeEq = eqOverride ?? eqEnhancements;
        const activeBalance = stemBalanceOverride ?? stemBalance;
        const mastered = await renderMasteredRingtoneBuffer(
          track.audioBuffer,
          startSec,
          endSec,
          activeEq,
          activeBalance
        );
        if (previewReqIdRef.current !== reqId) return;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        if (previewReqIdRef.current !== reqId) {
          ctx.close().catch(() => {});
          return;
        }
        const src = ctx.createBufferSource();
        src.buffer = mastered;
        src.connect(ctx.destination);

        const validResume =
          resumeFromSec !== undefined &&
          resumeFromSec > startSec + 0.05 &&
          resumeFromSec < endSec - 0.2
            ? resumeFromSec
            : startSec;
        const offsetInsideClip = Math.max(0, validResume - startSec);

        playMetaRef.current = {
          startedAtCtxTime: ctx.currentTime,
          originSec: validResume,
          stopAtSec: endSec,
        };
        audioCtxRef.current = ctx;
        sourceNodeRef.current = src;

        src.onended = () => {
          setPlayheadSec(startSec);
          stopPlayback(false);
        };
        src.start(0, offsetInsideClip);
        setPlaybackMode('ringtone');
        setPlayheadSec(validResume);
        startPlaybackLoop();
      } catch (err) {
        if (previewReqIdRef.current === reqId) {
          setExportError(
            err instanceof Error ? err.message : 'Unable to preview audio clip.'
          );
        }
      }
    },
    [
      clipStartSec,
      clipEndSec,
      eqEnhancements,
      stemBalance,
      startPlaybackLoop,
      stopPlayback,
      track.audioBuffer,
    ]
  );

  const playFullSongFrom = useCallback(
    (originSec: number) => {
      stopPlayback(false);
      const safeOrigin =
        originSec >= track.durationSec - 0.3
          ? 0
          : Math.max(0, Math.min(track.durationSec - 0.2, originSec));
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createBufferSource();
      src.buffer = track.audioBuffer;
      src.connect(ctx.destination);

      playMetaRef.current = {
        startedAtCtxTime: ctx.currentTime,
        originSec: safeOrigin,
        stopAtSec: track.durationSec,
      };
      audioCtxRef.current = ctx;
      sourceNodeRef.current = src;

      src.onended = () => {
        stopPlayback(false);
      };
      src.start(0, safeOrigin);
      setPlaybackMode('full');
      setPlayheadSec(safeOrigin);
      startPlaybackLoop();
    },
    [startPlaybackLoop, stopPlayback, track.audioBuffer, track.durationSec]
  );

  const selectCandidate = (candidate: RingtoneCandidate) => {
    if (activeSelectionId === candidate.id) {
      if (playbackMode === 'ringtone') {
        stopPlayback(true);
      } else {
        void playMasteredPreview(
          clipStartSec,
          clipEndSec,
          playheadSec ?? candidate.startSec
        );
      }
      return;
    }
    setActiveSelectionId(candidate.id);
    setActiveClipTitle(candidate.title);
    setClipStartSec(candidate.startSec);
    setClipEndSec(candidate.endSec);
    setPlayheadSec(candidate.startSec);
    setExportNotice(null);
    void playMasteredPreview(candidate.startSec, candidate.endSec, candidate.startSec);
  };

  const selectSongSection = (section: SongSectionItem) => {
    if (activeSelectionId === section.id) {
      if (playbackMode === 'ringtone') {
        stopPlayback(true);
      } else {
        void playMasteredPreview(
          clipStartSec,
          clipEndSec,
          playheadSec ?? section.ringtoneStartSec
        );
      }
      return;
    }
    setActiveSelectionId(section.id);
    setActiveClipTitle(`${section.sectionName} (${moodLabel(section.primaryMood)})`);
    setClipStartSec(section.ringtoneStartSec);
    setClipEndSec(section.ringtoneEndSec);
    setPlayheadSec(section.ringtoneStartSec);
    setExportNotice(null);
    void playMasteredPreview(
      section.ringtoneStartSec,
      section.ringtoneEndSec,
      section.ringtoneStartSec
    );
  };

  const handleRangeChange = (nextStart: number, nextEnd: number) => {
    setClipStartSec(nextStart);
    setClipEndSec(nextEnd);
    setActiveSelectionId('custom');
    setExportNotice(null);
    if (playbackMode === 'ringtone') {
      stopPlayback(false);
    }
  };

  const handleToggleEqEnhancement = (key: keyof EqEnhancements) => {
    const nextEq: EqEnhancements = {
      ...eqEnhancements,
      [key]: !eqEnhancements[key],
    };
    setEqEnhancements(nextEq);
    setExportNotice(null);
    if (playbackMode === 'ringtone') {
      void playMasteredPreview(
        clipStartSec,
        clipEndSec,
        playheadSec ?? clipStartSec,
        nextEq,
        stemBalance
      );
    }
  };

  const handleResetEq = () => {
    const flatEq: EqEnhancements = {
      bassBoost: false,
      vocalClarity: false,
      trebleLift: false,
    };
    setEqEnhancements(flatEq);
    setExportNotice(null);
    if (playbackMode === 'ringtone') {
      void playMasteredPreview(
        clipStartSec,
        clipEndSec,
        playheadSec ?? clipStartSec,
        flatEq,
        stemBalance
      );
    }
  };

  const applyStemBalanceChange = (nextBalance: number, immediate = false) => {
    const clamped = Math.max(-100, Math.min(100, Math.round(nextBalance)));
    setStemBalance(clamped);
    setExportNotice(null);
    if (playbackMode !== 'ringtone') return;

    if (sliderDebounceRef.current !== null) {
      window.clearTimeout(sliderDebounceRef.current);
      sliderDebounceRef.current = null;
    }

    if (immediate) {
      void playMasteredPreview(
        clipStartSec,
        clipEndSec,
        playheadSec ?? clipStartSec,
        eqEnhancements,
        clamped
      );
    } else {
      sliderDebounceRef.current = window.setTimeout(() => {
        sliderDebounceRef.current = null;
        void playMasteredPreview(
          clipStartSec,
          clipEndSec,
          playheadSec ?? clipStartSec,
          eqEnhancements,
          clamped
        );
      }, 150);
    }
  };

  const vocalLevelPct =
    stemBalance < 0
      ? Math.max(4, Math.round(100 + stemBalance * 0.96))
      : Math.round(100 + stemBalance * 0.16);
  const bgmLevelPct =
    stemBalance > 0
      ? Math.max(3, Math.round(100 - stemBalance * 0.97))
      : Math.round(100 + Math.abs(stemBalance) * 0.25);
  const stemSummaryLabel =
    stemBalance === 0
      ? 'Original Mix'
      : stemBalance <= -85
        ? 'Vocal Remover (BGM Boost)'
        : stemBalance < 0
          ? `Vocal Cut (${Math.abs(stemBalance)}%)`
          : stemBalance >= 85
            ? 'Clean A Cappella'
            : `Vocal Focus (+${stemBalance}%)`;

  const handleDownloadRingtone = async () => {
    if (exportCooldownSec > 0) {
      setExportError(`Please wait ${exportCooldownSec}s before exporting again.`);
      return;
    }
    if (
      exportHumanStatus !== 'verified' ||
      !exportHumanToken ||
      Date.now() >= exportTokenExpiresAt
    ) {
      if (exportHumanStatus === 'verified' && Date.now() >= exportTokenExpiresAt) {
        setExportHumanToken(null);
        setExportTokenExpiresAt(0);
        setExportHumanStatus('idle');
      }
      setExportVerifyPrompt(true);
      setExportNotice(null);
      setExportError('Please complete the security check before exporting.');
      return;
    }
    setExportVerifyPrompt(false);
    setExportError(null);
    setExportNotice(null);
    setIsExporting(true);

    try {
      let finalBlob: Blob;

      if (exportFormat === 'wav') {
        finalBlob = await renderMasteredRingtoneWavBlob(
          track.audioBuffer,
          clipStartSec,
          clipEndSec,
          eqEnhancements,
          stemBalance
        );
      } else if (exportFormat === 'mp3') {
        try {
          finalBlob = await renderMasteredRingtoneMp3Blob(
            track.audioBuffer,
            clipStartSec,
            clipEndSec,
            eqEnhancements,
            stemBalance,
            320
          );
        } catch {
          const masteredWavBlob = await renderMasteredRingtoneWavBlob(
            track.audioBuffer,
            clipStartSec,
            clipEndSec,
            eqEnhancements,
            stemBalance
          );
          const res = await fetch('/api/transcode-ringtone?format=mp3', {
            method: 'POST',
            headers: {
              'Content-Type': 'audio/wav',
              'X-Human-Token': exportHumanToken,
            },
            body: masteredWavBlob,
          });
          if (!res.ok) {
            if (res.status === 403) {
              setExportHumanToken(null);
              setExportTokenExpiresAt(0);
              setExportHumanStatus('idle');
              setExportVerifyPrompt(true);
            }
            const errJson = await parseJsonResponseSafe<{ error?: string }>(res);
            throw new Error(errJson.error || 'Failed to encode MP3 ringtone.');
          }
          finalBlob = await res.blob();
        }
      } else {
        const masteredWavBlob = await renderMasteredRingtoneWavBlob(
          track.audioBuffer,
          clipStartSec,
          clipEndSec,
          eqEnhancements,
          stemBalance
        );
        const res = await fetch(`/api/transcode-ringtone?format=${exportFormat}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'audio/wav',
            'X-Human-Token': exportHumanToken,
          },
          body: masteredWavBlob,
        });
        if (!res.ok) {
          if (res.status === 403) {
            setExportHumanToken(null);
            setExportTokenExpiresAt(0);
            setExportHumanStatus('idle');
            setExportVerifyPrompt(true);
          }
          const errJson = await parseJsonResponseSafe<{ error?: string }>(res);
          throw new Error(
            errJson.error || `Failed to encode ${exportFormat.toUpperCase()} ringtone.`
          );
        }
        finalBlob = await res.blob();
      }

      const safeBaseName = (track.title || 'ringtone')
        .replace(/[^a-z0-9-_ ]+/gi, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 48);
      const stemSuffix =
        stemBalance < 0
          ? '_instrumental'
          : stemBalance > 0
            ? '_acapella'
            : '';
      const fileName = `${safeBaseName}${stemSuffix}_ringtone_${Math.round(
        clipEndSec - clipStartSec
      )}s.${exportFormat}`;

      const objectUrl = URL.createObjectURL(finalBlob);
      const anchor = document.createElement('a');
      anchor.style.display = 'none';
      anchor.rel = 'noopener';
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);

      const clipId = `${Date.now()}`;
      await saveClipBlob(clipId, finalBlob);
      if (track.metadata?.artworkDataUrl) {
        await saveClipArtwork(clipId, track.metadata.artworkDataUrl);
      }

      const stemLabel = stemBalance === 0 ? '' : ` · ${stemSummaryLabel}`;

      onClipExported({
        id: clipId,
        trackTitle: track.title,
        clipTitle: `${activeClipTitle}${stemLabel}`,
        fileName,
        moods: selectedMoods,
        startSec: clipStartSec,
        endSec: clipEndSec,
        durationSec: Number((clipEndSec - clipStartSec).toFixed(3)),
        format: exportFormat,
        createdAt: new Date().toISOString(),
      });

      void fetch('/api/track-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exportFormat,
          trackTitle: track.title,
          moods: selectedMoods,
          durationSec: Number((clipEndSec - clipStartSec).toFixed(2)),
        }),
      }).catch(() => {
        // Non-blocking analytics beacon
      });

      setExportNotice(`Exported ${fileName}`);
      startExportCooldown(5);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Could not export ringtone file.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const availableMoodFilters = useMemo(() => {
    const present = new Set<MoodId>();
    analysis.allSections.forEach((s) => {
      present.add(s.primaryMood);
      s.moods.forEach((m) => present.add(m));
    });
    return MOOD_CATEGORIES.filter((m) => present.has(m.id));
  }, [analysis.allSections]);

  const filteredSections = useMemo(() => {
    return analysis.allSections.filter((s) => {
      const moodMatch =
        moodFilter === 'all' || s.primaryMood === moodFilter || s.moods.includes(moodFilter);
      const energyMatch = energyFilter === 'all' || s.energyLevel === energyFilter;
      return moodMatch && energyMatch;
    });
  }, [analysis.allSections, moodFilter, energyFilter]);

  const meta = track.metadata;
  const hasOriginalArt = Boolean(meta?.artworkDataUrl);
  const artworkSrc = meta?.artworkDataUrl || songCoverVinylImg;
  const bannerBackdropSrc = meta?.artworkDataUrl || studioBannerImg;
  const creditParts = [meta?.artist, meta?.album, meta?.year].filter(
    (part): part is string => Boolean(part && part.trim())
  );
  const clipSpan = Math.max(0.1, clipEndSec - clipStartSec);
  const clipProgress =
    playheadSec !== null && playheadSec >= clipStartSec && playheadSec <= clipEndSec
      ? Math.max(0, Math.min(1, (playheadSec - clipStartSec) / clipSpan))
      : 0;
  const remainingClipSec =
    playbackMode === 'ringtone'
      ? Math.max(0, clipEndSec - (playheadSec ?? clipStartSec))
      : clipSpan;
  const fullSongProgress =
    playbackMode === 'full' && playheadSec !== null && track.durationSec > 0
      ? Math.max(0, Math.min(1, playheadSec / track.durationSec))
      : 0;

  return (
    <div className="w-full pt-2.5 sm:pt-5 pb-24 md:pb-12 space-y-5 sm:space-y-8">
      {/* Track Frosted Glass Header with Original Cover Art & Song Data */}
      <div
        data-glass-pane
        className="relative overflow-hidden rounded-2xl sm:rounded-3xl studio-glass-pane p-4 sm:p-7"
      >
        {theme === 'light' ? (
          <>
            <img
              src={bannerBackdropSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none ${
                hasOriginalArt ? 'scale-115 blur-2xl opacity-35 saturate-135' : 'scale-110 opacity-28 blur-xl'
              }`}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-white/84 via-white/70 to-white/64 pointer-events-none"
            />
          </>
        ) : (
          <>
            <img
              src={bannerBackdropSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover pointer-events-none select-none ${
                hasOriginalArt ? 'scale-110 blur-2xl opacity-35 saturate-125' : 'opacity-35 blur-lg'
              }`}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-black/88 via-black/70 to-black/48 pointer-events-none"
            />
          </>
        )}

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-5 min-w-0">
            <div className="relative w-16 h-16 sm:w-22 sm:h-22 rounded-xl sm:rounded-2xl overflow-hidden bg-[var(--st-well)] border border-[var(--st-accent-border)] shadow-md shrink-0 flex items-center justify-center">
              <img
                src={artworkSrc}
                alt={`${track.title} cover art`}
                referrerPolicy="no-referrer"
                className={`w-full h-full object-cover ${
                  !hasOriginalArt && playbackMode !== 'idle' ? 'animate-spin' : ''
                }`}
                style={{ animationDuration: '8s' }}
              />
              <span className="sr-only">
                <Disc3 className="w-7 h-7 text-[var(--st-accent)]" />
              </span>
            </div>

            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-[var(--st-aqua-ink)]">
                <span className="font-mono tabular-nums font-semibold text-[var(--st-sky-ink)]">
                  {formatClock(track.durationSec)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{analysis.estimatedBpm} BPM</span>
                <span aria-hidden="true">·</span>
                <span>{analysis.musicalKeyFeel}</span>
                <span aria-hidden="true">·</span>
                <span>{analysis.detectedLanguage}</span>
                {meta?.codec && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[var(--st-ink-muted)]">
                      {meta.codec}
                      {meta.bitrateKbps ? ` ${meta.bitrateKbps} kbps` : ''}
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-lg sm:text-3xl font-bold tracking-tight text-[var(--st-ink)] min-w-0">
                <MarqueeText text={track.title} speedSec={15} />
              </h1>
              {creditParts.length > 0 && (
                <p className="text-xs sm:text-sm font-medium text-[var(--st-amber-ink)] truncate">
                  {creditParts.join(' · ')}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onChangeMoods();
            }}
            className="studio-btn-secondary min-h-[44px] w-full sm:w-auto lg:self-center inline-flex items-center justify-center sm:justify-start gap-2 px-4 py-2 rounded-full text-xs font-semibold cursor-pointer shrink-0 active:scale-[0.98]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--st-accent-ink)] shrink-0" />
            <span className="truncate max-w-[260px]">
              {selectedMoods.map(moodLabel).join(', ')}
            </span>
          </button>
        </div>
      </div>

      {/* Primary Waveform & Mastering Console */}
      <section
        data-glass-pane
        aria-label="Waveform mastering studio"
        className="rounded-2xl sm:rounded-3xl studio-glass-pane p-3.5 sm:p-6 space-y-4 sm:space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <CircularPlayButton
              size="lg"
              variant="primary"
              artworkSrc={artworkSrc}
              isPlaying={playbackMode === 'ringtone'}
              progress={clipProgress}
              ariaLabel={
                playbackMode === 'ringtone' ? 'Pause ringtone preview' : 'Play ringtone preview'
              }
              onClick={() => {
                if (playbackMode === 'ringtone') {
                  stopPlayback(true);
                } else {
                  void playMasteredPreview(
                    clipStartSec,
                    clipEndSec,
                    playheadSec ?? clipStartSec
                  );
                }
              }}
            />

            <div className="min-w-0 flex-1">
              <p className="text-xs font-mono tabular-nums text-[var(--st-sky-ink)] flex flex-wrap items-center gap-x-1.5">
                <span>Clip · {Number(clipSpan.toFixed(3))}s</span>
                {playbackMode === 'ringtone' && (
                  <span className="text-[var(--st-green-ink)] font-semibold">
                    · {remainingClipSec.toFixed(1)}s left
                  </span>
                )}
              </p>
              <h2 className="text-base sm:text-lg font-bold text-[var(--st-ink)] min-w-0">
                <MarqueeText text={activeClipTitle} speedSec={13} />
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (playbackMode === 'full') {
                stopPlayback(true);
              } else {
                playFullSongFrom(playheadSec ?? 0);
              }
            }}
            className={`group relative overflow-hidden min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2.5 pl-2.5 pr-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] text-white border transition-all shadow-sm ${
              playbackMode === 'full'
                ? 'border-[var(--st-accent)] ring-2 ring-[var(--st-accent-soft)]'
                : 'border-white/25 hover:border-[var(--st-accent)]'
            }`}
          >
            <img
              src={artworkSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-center scale-125 blur-[6px] saturate-135 pointer-events-none select-none transition-transform duration-300 group-hover:scale-135"
            />
            <span
              aria-hidden="true"
              className={`absolute inset-0 transition-colors duration-200 ${
                playbackMode === 'full'
                  ? 'bg-black/50'
                  : 'bg-black/58 group-hover:bg-black/46'
              }`}
            />
            <span
              className={`relative z-10 w-6 h-6 rounded-full overflow-hidden flex items-center justify-center shrink-0 border transition-colors ${
                playbackMode === 'full'
                  ? 'border-[var(--st-accent)]'
                  : 'border-white/35'
              }`}
            >
              <img
                src={artworkSrc}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
              />
              <span aria-hidden="true" className="absolute inset-0 bg-black/40" />
              <span className="relative z-10 flex items-center justify-center text-white">
                {playbackMode === 'full' ? (
                  <Pause className="w-3 h-3 fill-current drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                ) : (
                  <Play className="w-3 h-3 fill-current ml-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                )}
              </span>
            </span>
            <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
              {playbackMode === 'full' ? 'Pause Full Song' : 'Play Full Song'}
            </span>
            {playbackMode === 'full' && (
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 z-10 h-[2.5px] bg-[var(--st-accent)] transition-[width] duration-150"
                style={{ width: `${Math.round(fullSongProgress * 100)}%` }}
              />
            )}
          </button>
        </div>

        <WaveformStudioCanvas
          peaks={peaks}
          audioBuffer={track.audioBuffer}
          durationSec={track.durationSec}
          clipStartSec={clipStartSec}
          clipEndSec={clipEndSec}
          playheadSec={playheadSec}
          isPlaying={playbackMode !== 'idle'}
          sections={analysis.allSections}
          theme={theme}
          onRangeChange={handleRangeChange}
          onSeek={(sec) => {
            setPlayheadSec(sec);
            if (playbackMode === 'full') {
              playFullSongFrom(sec);
            } else if (playbackMode === 'ringtone' && sec >= clipStartSec && sec <= clipEndSec) {
              void playMasteredPreview(clipStartSec, clipEndSec, sec);
            }
          }}
        />

        {/* Audio Equalizer & Stem Isolator Controls */}
        <div className="border-t border-[var(--st-divider)] pt-5 grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
          {/* Preset Audio Equalizer Panel */}
          {(() => {
            const activeEqLabels = EQ_ENHANCEMENT_TOGGLES.filter(
              (t) => eqEnhancements[t.key]
            ).map((t) => t.label);
            const hasAnyEq = activeEqLabels.length > 0;
            const getEqAccentText = (key: keyof EqEnhancements, darkHex: string) => {
              if (theme !== 'light') return darkHex;
              if (key === 'bassBoost') return 'var(--st-amber-ink)';
              if (key === 'vocalClarity') return 'var(--st-sky-ink)';
              return 'var(--st-green-ink)';
            };
            return (
              <div className="flex flex-col justify-between space-y-3.5 rounded-xl border border-[var(--st-border)] bg-[var(--st-well-soft)] p-3.5 sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <span className="text-xs font-semibold text-[var(--st-ink)] block">
                      Audio Equalizer
                    </span>
                    <p className="text-[11px] leading-snug text-[var(--st-aqua-ink)] truncate">
                      {hasAnyEq ? activeEqLabels.join(' · ') : 'Flat · Original Studio Mix'}
                    </p>
                  </div>

                  {hasAnyEq && (
                    <button
                      type="button"
                      onClick={handleResetEq}
                      className="studio-btn-secondary min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer shrink-0 active:scale-[0.98]"
                    >
                      <RotateCcw className="w-3 h-3 text-[var(--st-accent-ink)]" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                {/* Independent Bass Boost, Vocal Clarity & Treble Enhancement Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {EQ_ENHANCEMENT_TOGGLES.map((item) => {
                    const enabled = eqEnhancements[item.key];
                    const accentText = getEqAccentText(item.key, item.accentHex);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => handleToggleEqEnhancement(item.key)}
                        className={`min-h-[60px] sm:min-h-[68px] min-w-0 text-left px-3.5 py-2.5 rounded-xl border transition-all cursor-pointer active:scale-[0.98] flex flex-col justify-between gap-1.5 ${
                          enabled
                            ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                            : 'border-[var(--st-border)] bg-[var(--st-card)] hover:border-[var(--st-border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span
                            className={`text-xs font-bold leading-snug truncate ${
                              enabled ? 'text-[var(--st-accent-ink)]' : 'text-[var(--st-ink)]'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`relative inline-flex items-center w-9 h-5 rounded-full transition-colors shrink-0 ${
                              enabled ? 'bg-[var(--st-accent)]' : 'bg-[var(--st-chip-bg)]'
                            }`}
                          >
                            <span
                              className={`inline-block w-3.5 h-3.5 rounded-full transition-transform ${
                                enabled
                                  ? 'bg-white shadow-xs translate-x-[18px]'
                                  : 'bg-[var(--st-ink-muted)] translate-x-[3px]'
                              }`}
                            />
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[var(--st-ink-muted)] truncate">{item.detail}</span>
                          <span
                            className="font-mono tabular-nums font-semibold shrink-0"
                            style={{ color: enabled ? accentText : 'var(--st-ink-faint)' }}
                          >
                            {item.bandFreq} · {enabled ? item.boostDb : '0 dB'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Live 3-Band EQ Response Strip */}
                <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-[var(--st-divider)]">
                  {EQ_ENHANCEMENT_TOGGLES.map((item) => {
                    const enabled = eqEnhancements[item.key];
                    const accentText = getEqAccentText(item.key, item.accentHex);
                    const fillPct = enabled ? 88 : 24;
                    return (
                      <div key={item.key} className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                          <span className="text-[var(--st-ink-muted)]">{item.bandFreq}</span>
                          <span style={{ color: enabled ? accentText : 'var(--st-ink-faint)' }}>
                            {enabled ? item.boostDb : '0.0 dB'}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--st-chip-bg)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-200"
                            style={{
                              width: `${fillPct}%`,
                              backgroundColor: enabled ? item.accentHex : 'var(--st-ink-disabled)',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="flex flex-col justify-between space-y-3 rounded-xl border border-[var(--st-border)] bg-[var(--st-well-soft)] p-3.5 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0 flex-1">
                <span className="text-xs font-semibold text-[var(--st-ink)] block">
                  Vocal &amp; BGM Isolator
                </span>
                <p className="text-[11px] leading-snug flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="text-[var(--st-ink-muted)] font-medium">{stemSummaryLabel}</span>
                  <span className="text-[var(--st-ink-disabled)]">·</span>
                  <span className="font-mono tabular-nums text-[var(--st-peach-ink)]">
                    Vocals {vocalLevelPct}%
                  </span>
                  <span className="text-[var(--st-ink-disabled)]">·</span>
                  <span className="font-mono tabular-nums text-[var(--st-sky-ink)]">
                    BGM {bgmLevelPct}%
                  </span>
                </p>
              </div>

              {stemBalance !== 0 && (
                <button
                  type="button"
                  onClick={() => applyStemBalanceChange(0, true)}
                  className="studio-btn-secondary min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer shrink-0 active:scale-[0.98]"
                >
                  <RotateCcw className="w-3 h-3 text-[var(--st-accent-ink)]" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="space-y-1">
              <input
                type="range"
                min={-100}
                max={100}
                step={5}
                value={stemBalance}
                aria-label="Vocal and background music isolation slider"
                onChange={(e) => applyStemBalanceChange(Number(e.target.value), false)}
                className="studio-slider w-full cursor-pointer"
              />
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[11px]">
                <span className="leading-tight text-[var(--st-sky-ink)]">
                  <span className="sm:hidden">−100% BGM</span>
                  <span className="hidden sm:inline">−100% Vocal Remover (BGM Boost)</span>
                </span>
                <span className="font-mono tabular-nums text-[var(--st-green-ink)] font-bold text-center">
                  {stemBalance > 0 ? `+${stemBalance}%` : `${stemBalance}%`}
                </span>
                <span className="text-right leading-tight text-[var(--st-peach-ink)]">
                  <span className="sm:hidden">+100% Vocals</span>
                  <span className="hidden sm:inline">+100% BGM Remover (A Cappella)</span>
                </span>
              </div>
            </div>

            <div
              role="radiogroup"
              aria-label="Vocal and BGM isolation preset"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1"
            >
              {STEM_ISOLATION_MODES.map((mode) => {
                const active =
                  mode.balance === 0
                    ? stemBalance === 0
                    : mode.balance < 0
                      ? stemBalance <= -85
                      : stemBalance >= 85;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => applyStemBalanceChange(mode.balance, true)}
                    className={`min-h-[54px] min-w-0 text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer active:scale-[0.98] ${
                      active
                        ? 'border-[var(--st-accent)] bg-[var(--st-accent-soft)]'
                        : 'border-[var(--st-border)] bg-[var(--st-card)] hover:border-[var(--st-border-strong)]'
                    }`}
                  >
                    <span
                      className={`block text-xs font-bold leading-snug ${
                        active ? 'text-[var(--st-accent-ink)]' : 'text-[var(--st-ink)]'
                      }`}
                    >
                      {mode.label}
                    </span>
                    <p className="text-[11px] text-[var(--st-ink-muted)] mt-0.5 leading-snug">
                      {mode.detail}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Format & Export Console */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 border-t border-[var(--st-divider)] pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
            <span className="text-xs font-medium text-[var(--st-aqua-ink)] sm:mr-1">Format</span>
            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--st-well)] border border-[var(--st-border)] w-full sm:w-auto">
              {(
                [
                  { id: 'mp3', label: 'MP3 (320k)', short: 'MP3' },
                  { id: 'm4r', label: 'M4R (iPhone)', short: 'M4R' },
                  { id: 'wav', label: 'WAV (Lossless)', short: 'WAV' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setExportFormat(fmt.id)}
                  className={`min-h-[44px] sm:min-h-[40px] min-w-0 px-2 sm:px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    exportFormat === fmt.id
                      ? 'bg-[var(--st-active)] text-[var(--st-ink)] border border-[var(--st-accent-border)] shadow-xs'
                      : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                  }`}
                >
                  <span className="sm:hidden">{fmt.short}</span>
                  <span className="hidden sm:inline">{fmt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full xl:w-auto">
            {/* Interactive Security CAPTCHA Gate to Prevent Automated/Rate-Limited Exports */}
            <div className="w-full sm:w-auto sm:min-w-[260px]">
              <SecurityCaptcha
                scope="export"
                compact
                highlighted={exportVerifyPrompt}
                disabled={isExporting || exportCooldownSec > 0}
                onVerified={(grant) => {
                  setExportHumanToken(grant.token);
                  setExportTokenExpiresAt(grant.expiresAt);
                  setExportHumanStatus('verified');
                  setExportVerifyPrompt(false);
                  setExportError(null);
                }}
                onExpired={() => {
                  setExportHumanToken(null);
                  setExportTokenExpiresAt(0);
                  setExportHumanStatus('idle');
                }}
              />
            </div>

            <button
              type="button"
              disabled={isExporting || exportCooldownSec > 0}
              onClick={handleDownloadRingtone}
              className="studio-btn-primary min-h-[52px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer active:scale-[0.98]"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Exporting...</span>
                </>
              ) : exportCooldownSec > 0 ? (
                <span>Wait {exportCooldownSec}s</span>
              ) : (
                <>
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Export {exportFormat.toUpperCase()}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {exportNotice && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[var(--st-accent-border)] bg-[var(--st-accent-soft)] px-4 py-3 text-xs font-medium text-[var(--st-ink)]">
            <CheckCircle2 className="w-4 h-4 text-[var(--st-accent-ink)] shrink-0" />
            <span className="truncate">{exportNotice}</span>
          </div>
        )}

        {exportError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-xl border border-[#FFA239]/45 bg-[#FFA239]/12 px-4 py-3 text-xs text-[var(--st-peach-ink)]"
          >
            <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0" />
            <span>{exportError}</span>
          </div>
        )}
      </section>

      {/* Top Clips */}
      <section className="space-y-3.5">
        <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">Top Clips</h2>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
          {analysis.topCandidates.map((candidate, index) => {
            const isSelected = activeSelectionId === candidate.id;
            const focalCropClass = ['object-left', 'object-center', 'object-right'][index % 3];
            return (
              <button
                key={candidate.id}
                type="button"
                data-glass-pane
                onClick={() => selectCandidate(candidate)}
                className={`group relative overflow-hidden text-left rounded-2xl sm:rounded-3xl studio-glass-pane p-4 sm:p-5 transition-all flex flex-col justify-between gap-3.5 cursor-pointer active:scale-[0.99] hover:-translate-y-0.5 ${
                  isSelected
                    ? 'border-[var(--st-accent)] ring-2 ring-[var(--st-accent-soft)]'
                    : 'hover:border-[var(--st-border-strong)]'
                }`}
              >
                {theme === 'light' ? (
                  <>
                    <img
                      src={bannerBackdropSrc}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className={`absolute inset-0 w-full h-full object-cover ${focalCropClass} pointer-events-none select-none scale-125 blur-xl saturate-135 transition-all duration-300 group-hover:scale-135 motion-reduce:transform-none ${
                        isSelected
                          ? 'opacity-45'
                          : hasOriginalArt
                            ? 'opacity-35 group-hover:opacity-50'
                            : 'opacity-28 group-hover:opacity-40'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${
                        isSelected
                          ? 'bg-gradient-to-br from-white/78 via-white/62 to-[var(--st-accent-soft)]'
                          : 'bg-gradient-to-br from-white/82 via-white/68 to-white/76'
                      }`}
                    />
                  </>
                ) : (
                  <>
                    <img
                      src={bannerBackdropSrc}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className={`absolute inset-0 w-full h-full object-cover ${focalCropClass} pointer-events-none select-none scale-125 blur-xl saturate-125 transition-all duration-300 group-hover:scale-135 motion-reduce:transform-none ${
                        isSelected
                          ? 'opacity-45'
                          : hasOriginalArt
                            ? 'opacity-30 group-hover:opacity-45'
                            : 'opacity-28 group-hover:opacity-40'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${
                        isSelected
                          ? 'bg-gradient-to-br from-black/82 via-[var(--st-accent-soft)] to-black/92'
                          : 'bg-gradient-to-br from-black/84 via-black/70 to-black/92'
                      }`}
                    />
                  </>
                )}

                <div className="relative z-10 space-y-2.5 w-full">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--st-accent-ink)] truncate">
                      Pick {index + 1} · {candidate.sectionType}
                    </span>
                    <CircularPlayButton
                      asSpan
                      size="md"
                      variant="card"
                      artworkSrc={artworkSrc}
                      selected={isSelected}
                      isPlaying={isSelected && playbackMode === 'ringtone'}
                      progress={isSelected ? clipProgress : 0}
                    />
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-[var(--st-ink)]">{candidate.title}</h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--st-aqua-ink)] mt-1">
                      <span className="font-mono tabular-nums font-semibold text-[var(--st-sky-ink)]">
                        {formatTimecode(candidate.startSec)} – {formatTimecode(candidate.endSec)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--st-amber-ink)] font-medium">{candidate.energyLevel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{candidate.matchedMoods.map(moodLabel).join(' / ')}</span>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--st-ink-muted)] leading-relaxed">{candidate.reason}</p>
                </div>

                {candidate.lyricSnippet && (
                  <p className="relative z-10 text-xs italic text-[var(--st-peach-ink)] border-t border-[var(--st-divider)] pt-2.5 line-clamp-2 w-full">
                    &ldquo;{candidate.lyricSnippet}&rdquo;
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Song Sections */}
      <section className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-[var(--st-ink)]">Song Sections</h2>

          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <select
              aria-label="Filter sections by mood"
              value={moodFilter}
              onChange={(e) => setMoodFilter(e.target.value as 'all' | MoodId)}
              className="min-h-[44px] px-3 py-1.5 rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm sm:text-xs font-medium text-[var(--st-ink)] focus:outline-none focus:border-[var(--st-accent)]"
            >
              <option value="all">All Moods</option>
              {availableMoodFilters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter sections by intensity level"
              value={energyFilter}
              onChange={(e) => setEnergyFilter(e.target.value as 'all' | EnergyLevel)}
              className="min-h-[44px] px-3 py-1.5 rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm sm:text-xs font-medium text-[var(--st-ink)] focus:outline-none focus:border-[var(--st-accent)]"
            >
              <option value="all">All Levels</option>
              <option value="Peak">Peak Level</option>
              <option value="High">High Level</option>
              <option value="Medium">Medium Level</option>
              <option value="Low">Low Level</option>
            </select>
          </div>
        </div>

        <div
          data-glass-pane
          className="rounded-2xl sm:rounded-3xl studio-glass-pane overflow-hidden"
        >
          {filteredSections.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[var(--st-aqua-ink)]">
              No matching sections.
            </div>
          ) : (
            <div className="divide-y divide-[var(--st-divider)]">
              {filteredSections.map((sec, idx) => {
                const isSelected = activeSelectionId === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => selectSongSection(sec)}
                    className={`group w-full min-h-[68px] text-left px-3.5 sm:px-5 py-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 cursor-pointer ${
                      isSelected ? 'bg-[var(--st-accent-soft)]' : 'hover:bg-[var(--st-hover-bg)]'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0 flex-1 w-full">
                      <span className="mt-0.5 sm:mt-0 shrink-0">
                        <CircularPlayButton
                          asSpan
                          size="md"
                          variant="row"
                          artworkSrc={artworkSrc}
                          selected={isSelected}
                          isPlaying={isSelected && playbackMode === 'ringtone'}
                          progress={isSelected ? clipProgress : 0}
                        />
                      </span>

                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="text-sm font-bold text-[var(--st-ink)]">
                            {idx + 1}. {sec.sectionName}
                          </span>
                          <span className="text-[var(--st-ink-disabled)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[var(--st-green-ink)] font-semibold">
                            {moodLabel(sec.primaryMood)}
                          </span>
                          <span className="text-[var(--st-ink-disabled)]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[var(--st-amber-ink)] font-medium">{sec.energyLevel}</span>
                        </div>

                        <p className="text-xs text-[var(--st-ink-muted)] line-clamp-2 sm:truncate leading-relaxed">
                          {sec.musicalCue}
                          {sec.lyricSnippet ? ` — "${sec.lyricSnippet}"` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-3 pl-0 pt-1 sm:pt-0 shrink-0 text-xs font-mono tabular-nums">
                      <span className="text-[var(--st-ink-faint)]">
                        {formatTimecode(sec.sectionStartSec)}–{formatTimecode(sec.sectionEndSec)}
                      </span>
                      <span className="text-[var(--st-sky-ink)] font-semibold">
                        {formatTimecode(sec.ringtoneStartSec)}–{formatTimecode(sec.ringtoneEndSec)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
