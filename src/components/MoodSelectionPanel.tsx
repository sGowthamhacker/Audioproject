import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Check,
  Sparkles,
  Loader2,
  AlertCircle,
  RotateCcw,
  Music2,
} from 'lucide-react';
import { MOOD_CATEGORIES, MoodId } from '../types/ringtone';
import { formatClock } from '../utils/audioEngine';
import { LoadedTrack } from './SourceIngestionPanel';
import { MarqueeText } from './MarqueeText';
import { CircularPlayButton } from './CircularPlayButton';
import studioBannerImg from '../assets/images/ringtone_studio_banner_1797870724751.jpg';
import songCoverVinylImg from '../assets/images/song_cover_vinyl_1797870724454.jpg';

interface MoodSelectionPanelProps {
  track: LoadedTrack;
  selectedMoods: MoodId[];
  onToggleMood: (mood: MoodId) => void;
  onSelectAllMoods: () => void;
  onAnalyze: () => void;
  onChangeSong: () => void;
  isAnalyzing: boolean;
  analysisStage: string;
  errorMsg: string | null;
  theme?: 'dark' | 'light';
}

const MOOD_SURFACE_CLASSES_DARK: Record<MoodId, { bg: string; accent: string }> = {
  motivational: {
    bg: 'from-[#08CB00]/16 via-[#0E0E11] to-[#08080A]',
    accent: 'text-[#08CB00]',
  },
  mass: {
    bg: 'from-[#FFA239]/18 via-[#0E0E11] to-[#08080A]',
    accent: 'text-[#FFA239]',
  },
  energetic: {
    bg: 'from-[#97D7FF]/18 via-[#0E0E11] to-[#08080A]',
    accent: 'text-[#97D7FF]',
  },
  romantic: {
    bg: 'from-[#FFB996]/18 via-[#0E0E11] to-[#08080A]',
    accent: 'text-[#FFB996]',
  },
  happy: {
    bg: 'from-[#FFA239]/15 via-[#100E0C] to-[#08080A]',
    accent: 'text-[#FFB996]',
  },
  sad: {
    bg: 'from-[#9ED3DC]/16 via-[#0E0E11] to-[#08080A]',
    accent: 'text-[#9ED3DC]',
  },
  peaceful: {
    bg: 'from-[#9ED3DC]/18 via-[#0E0E11] to-[#08080A]',
    accent: 'text-[#97D7FF]',
  },
};

const MOOD_SURFACE_CLASSES_LIGHT: Record<MoodId, { bg: string; accent: string }> = {
  motivational: {
    bg: 'from-[#08CB00]/14 via-white to-[#F2FBF0]',
    accent: 'text-[#068A00]',
  },
  mass: {
    bg: 'from-[#FFA239]/16 via-white to-[#FFF7EE]',
    accent: 'text-[#B85D00]',
  },
  energetic: {
    bg: 'from-[#97D7FF]/22 via-white to-[#F1F9FF]',
    accent: 'text-[#0B6B9E]',
  },
  romantic: {
    bg: 'from-[#FFB996]/22 via-white to-[#FFF5F0]',
    accent: 'text-[#A84A24]',
  },
  happy: {
    bg: 'from-[#FFA239]/16 via-white to-[#FFF9EF]',
    accent: 'text-[#B85D00]',
  },
  sad: {
    bg: 'from-[#9ED3DC]/22 via-white to-[#F2FAFB]',
    accent: 'text-[#1D6B77]',
  },
  peaceful: {
    bg: 'from-[#9ED3DC]/20 via-white to-[#F0F8FA]',
    accent: 'text-[#0B6B9E]',
  },
};

function computeSongPreviewBars(audioBuffer: AudioBuffer, barCount = 48): number[] {
  const channel = audioBuffer.getChannelData(0);
  const totalSamples = channel.length;
  if (totalSamples === 0) return new Array(barCount).fill(0.25);

  const step = Math.max(1, Math.floor(totalSamples / barCount));
  const subStep = Math.max(1, Math.floor(step / 40));
  const rawBars: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i++) {
    const start = i * step;
    const end = Math.min(totalSamples, start + step);
    let peak = 0;
    for (let s = start; s < end; s += subStep) {
      const abs = Math.abs(channel[s]);
      if (abs > peak) peak = abs;
    }
    rawBars.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return rawBars.map((v) => Math.max(0.16, Math.min(1, v / maxPeak)));
}

export const MoodSelectionPanel: React.FC<MoodSelectionPanelProps> = ({
  track,
  selectedMoods,
  onToggleMood,
  onSelectAllMoods,
  onAnalyze,
  onChangeSong,
  isAnalyzing,
  analysisStage,
  errorMsg,
  theme = 'dark',
}) => {
  const isLight = theme === 'light';
  const [isPreviewingTrack, setIsPreviewingTrack] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const startedAtRef = useRef<number>(0);
  const pausedOffsetRef = useRef<number>(0);

  const miniBars = useMemo(() => computeSongPreviewBars(track.audioBuffer, 48), [track.audioBuffer]);

  const stopPreview = (resetOffset = true) => {
    if (sourceRef.current) {
      sourceRef.current.onended = null;
      try {
        sourceRef.current.stop();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    if (ctxRef.current) {
      if (!resetOffset) {
        const elapsed = ctxRef.current.currentTime - startedAtRef.current;
        pausedOffsetRef.current = Math.min(
          track.durationSec,
          pausedOffsetRef.current + Math.max(0, elapsed)
        );
      }
      ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    if (resetOffset) {
      pausedOffsetRef.current = 0;
      setPreviewProgress(0);
    }
    setIsPreviewingTrack(false);
  };

  useEffect(() => {
    return () => stopPreview(true);
  }, []);

  useEffect(() => {
    if (!isPreviewingTrack) return;
    let rafId = 0;
    const tick = () => {
      if (ctxRef.current && track.durationSec > 0) {
        const pos = pausedOffsetRef.current + (ctxRef.current.currentTime - startedAtRef.current);
        setPreviewProgress(Math.max(0, Math.min(1, pos / track.durationSec)));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPreviewingTrack, track.durationSec]);

  const toggleTrackPreview = () => {
    if (isPreviewingTrack) {
      stopPreview(false);
      return;
    }
    const startOffset =
      pausedOffsetRef.current >= track.durationSec - 0.25 ? 0 : pausedOffsetRef.current;
    pausedOffsetRef.current = startOffset;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createBufferSource();
    src.buffer = track.audioBuffer;
    src.connect(ctx.destination);
    src.onended = () => {
      pausedOffsetRef.current = 0;
      setPreviewProgress(0);
      setIsPreviewingTrack(false);
    };
    startedAtRef.current = ctx.currentTime;
    src.start(0, startOffset);
    ctxRef.current = ctx;
    sourceRef.current = src;
    setIsPreviewingTrack(true);
  };

  const allSelected = selectedMoods.length === MOOD_CATEGORIES.length;
  const meta = track.metadata;
  const hasOriginalArt = Boolean(meta?.artworkDataUrl);
  const artworkSrc = meta?.artworkDataUrl || songCoverVinylImg;
  const bannerBackdropSrc = meta?.artworkDataUrl || studioBannerImg;
  const sourceLabel =
    track.sourceType === 'youtube'
      ? 'YouTube Audio'
      : track.sourceType === 'url'
        ? 'Direct Audio URL'
        : 'Audio File';
  const channelLabel = track.audioBuffer.numberOfChannels >= 2 ? 'Stereo' : 'Mono';
  const sampleRateKHz = (track.audioBuffer.sampleRate / 1000).toFixed(1).replace(/\.0$/, '');
  const fileSizeMb =
    meta?.fileSizeBytes && meta.fileSizeBytes > 0
      ? `${(meta.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB`
      : null;
  const creditParts = [meta?.artist, meta?.album, meta?.year].filter(
    (part): part is string => Boolean(part && part.trim())
  );

  return (
    <section className="w-full pt-3 sm:pt-5 pb-24 md:pb-12">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 lg:gap-6 items-stretch">
        {/* Loaded Track Frosted Glass Card, Original Artwork & Song Data */}
        <div
          data-glass-pane
          className="xl:col-span-4 relative overflow-hidden rounded-2xl sm:rounded-3xl studio-glass-pane flex flex-col justify-between"
        >
          {isLight ? (
            <>
              <img
                src={bannerBackdropSrc}
                alt={`${track.title} banner backdrop`}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none ${
                  hasOriginalArt ? 'scale-115 blur-2xl opacity-35 saturate-135' : 'scale-110 opacity-28 blur-xl'
                }`}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-white/86 via-white/72 to-white/64 pointer-events-none"
              />
            </>
          ) : (
            <>
              <img
                src={bannerBackdropSrc}
                alt={`${track.title} banner backdrop`}
                referrerPolicy="no-referrer"
                className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none ${
                  hasOriginalArt ? 'scale-110 blur-2xl opacity-35 saturate-125' : 'opacity-30 blur-lg'
                }`}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/70 to-black/50 pointer-events-none"
              />
            </>
          )}

          <div className="relative z-10 p-3.5 sm:p-6 flex-1 flex flex-col justify-between gap-3.5 sm:gap-5">
            <div className="flex flex-col sm:flex-row xl:flex-col sm:items-center xl:items-stretch justify-between gap-3 sm:gap-4">
              <div className="flex items-center xl:flex-col xl:items-start gap-3 sm:gap-5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={toggleTrackPreview}
                  aria-label={isPreviewingTrack ? 'Pause song preview' : 'Play loaded song'}
                  className={`relative w-16 h-16 sm:w-28 sm:h-28 xl:w-36 xl:h-36 rounded-2xl overflow-hidden shrink-0 cursor-pointer group bg-[var(--st-well)] shadow-lg active:scale-95 transition-all border ${
                    isPreviewingTrack
                      ? 'border-[var(--st-accent)] ring-2 ring-[var(--st-accent-soft)]'
                      : 'border-[var(--st-border-strong)] hover:border-[var(--st-accent-border)]'
                  }`}
                >
                  <img
                    src={artworkSrc}
                    alt={`${track.title} cover art`}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover object-center transition-transform duration-300 ${
                      isPreviewingTrack ? 'scale-105 brightness-75' : 'group-hover:scale-105 group-hover:brightness-75'
                    }`}
                  />
                  <span
                    className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
                      isPreviewingTrack || previewProgress > 0
                        ? 'opacity-100 bg-black/25'
                        : 'opacity-85 sm:opacity-0 sm:group-hover:opacity-100 bg-black/25'
                    }`}
                  >
                    <CircularPlayButton
                      asSpan
                      size="md"
                      variant="primary"
                      artworkSrc={artworkSrc}
                      selected={isPreviewingTrack}
                      isPlaying={isPreviewingTrack}
                      progress={previewProgress}
                    />
                  </span>
                </button>

                <div className="min-w-0 flex-1 w-full space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[var(--st-sky-ink)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Music2 className="w-3.5 h-3.5 text-[var(--st-green-ink)] shrink-0" />
                      <span>{sourceLabel}</span>
                    </span>
                    {meta?.genre && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[var(--st-aqua-ink)] truncate">{meta.genre}</span>
                      </>
                    )}
                  </div>

                  <MarqueeText
                    text={track.title}
                    speedSec={14}
                    className="text-base sm:text-xl xl:text-2xl font-bold tracking-tight text-[var(--st-ink)]"
                  />

                  {creditParts.length > 0 && (
                    <p className="text-xs sm:text-sm font-medium text-[var(--st-amber-ink)] truncate">
                      {creditParts.join(' · ')}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--st-aqua-ink)] pt-0.5">
                    <span className="font-mono tabular-nums font-semibold text-[var(--st-green-ink)]">
                      {formatClock(track.durationSec)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{channelLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[var(--st-sky-ink)]">
                      {sampleRateKHz} kHz
                    </span>
                    {meta?.codec && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[var(--st-ink-muted)]">
                          {meta.codec}
                          {meta.bitrateKbps ? ` ${meta.bitrateKbps} kbps` : ''}
                        </span>
                      </>
                    )}
                    {fileSizeMb && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[var(--st-ink-faint)]">
                          {fileSizeMb}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 w-full sm:w-auto xl:w-full">
                <button
                  type="button"
                  onClick={toggleTrackPreview}
                  className={`group relative overflow-hidden min-h-[44px] flex-1 sm:flex-none xl:flex-1 inline-flex items-center justify-center gap-2 pl-2.5 pr-5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] text-white border transition-all shadow-sm ${
                    isPreviewingTrack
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
                      isPreviewingTrack
                        ? 'bg-black/48'
                        : 'bg-black/56 group-hover:bg-black/44'
                    }`}
                  />
                  <span
                    className={`relative z-10 w-6 h-6 rounded-full overflow-hidden flex items-center justify-center shrink-0 border ${
                      isPreviewingTrack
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
                      {isPreviewingTrack ? (
                        <Pause className="w-3 h-3 fill-current drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                      ) : (
                        <Play className="w-3 h-3 fill-current ml-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                      )}
                    </span>
                  </span>
                  <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                    {isPreviewingTrack ? 'Pause' : 'Preview'}
                  </span>
                  {isPreviewingTrack && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 z-10 h-[2.5px] bg-[var(--st-accent)]"
                      style={{ width: `${Math.round(previewProgress * 100)}%` }}
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopPreview();
                    onChangeSong();
                  }}
                  disabled={isAnalyzing}
                  className="studio-btn-secondary min-h-[44px] flex-1 sm:flex-none xl:flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0 text-[var(--st-accent-ink)]" />
                  <span>Change Song</span>
                </button>
              </div>
            </div>

            {/* Acoustic Waveform Data Strip (unboxed over hairline divider) */}
            <div
              aria-hidden="true"
              className="h-8 sm:h-10 pt-2.5 sm:pt-3 border-t border-[var(--st-divider)] flex items-end gap-[3px]"
            >
              {miniBars.map((amp, idx) => {
                const barPos = (idx + 0.5) / miniBars.length;
                const isPassed = isPreviewingTrack && barPos <= previewProgress;
                const isHotPeak = amp > 0.78;
                const barColor = isPassed
                  ? 'bg-[var(--st-accent)]'
                  : isHotPeak
                    ? isLight
                      ? 'bg-[#D97706]/65'
                      : 'bg-[#FFA239]/85'
                    : isLight
                      ? 'bg-[#0369A1]/40'
                      : 'bg-[#97D7FF]/60';
                return (
                  <span
                    key={idx}
                    className={`flex-1 rounded-full transition-colors duration-150 ${barColor}`}
                    style={{ height: `${Math.round(amp * 100)}%` }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Workspace: Mood Cards & AI Analysis Trigger */}
        <div
          data-glass-pane
          className="xl:col-span-8 studio-glass-pane rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5"
        >
          {/* Header Row */}
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[var(--st-ink)]">
              Select Mood
            </h1>

            <button
              type="button"
              onClick={onSelectAllMoods}
              disabled={isAnalyzing}
              className="studio-btn-secondary min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              {allSelected ? 'All 7 Selected' : 'Select All'}
            </button>
          </div>

          {/* Mood Mix Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 flex-1">
            {MOOD_CATEGORIES.map((mood, idx) => {
              const isSelected = selectedMoods.includes(mood.id);
              const surface = isLight
                ? MOOD_SURFACE_CLASSES_LIGHT[mood.id]
                : MOOD_SURFACE_CLASSES_DARK[mood.id];
              const spanLastItem =
                idx === MOOD_CATEGORIES.length - 1 ? 'col-span-2 lg:col-span-2' : '';
              return (
                <button
                  key={mood.id}
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => onToggleMood(mood.id)}
                  aria-pressed={isSelected}
                  className={`${spanLastItem} min-h-[96px] sm:min-h-[108px] text-left rounded-2xl border p-3 sm:p-4 transition-all bg-gradient-to-br backdrop-blur-md ${surface.bg} cursor-pointer active:scale-[0.98] flex flex-col justify-between gap-1.5 sm:gap-2 shadow-xs ${
                    isSelected
                      ? 'border-[var(--st-accent)] ring-2 ring-[var(--st-accent-soft)]'
                      : 'border-[var(--st-border)] hover:border-[var(--st-border-strong)] hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span
                      className={`text-sm sm:text-base font-bold leading-snug ${
                        isSelected ? 'text-[var(--st-accent-ink)]' : 'text-[var(--st-ink)]'
                      }`}
                    >
                      {mood.label}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                        isSelected
                          ? 'border-[var(--st-accent)] bg-[var(--st-accent)] text-white'
                          : 'border-[var(--st-border-strong)] bg-[var(--st-well)]'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-[var(--st-ink-muted)] leading-snug line-clamp-2">
                    {mood.descriptor}
                  </p>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-[#FFA239]/40 bg-[#FFA239]/12 px-4 py-3 text-sm text-[var(--st-peach-ink)]"
            >
              <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0 mt-0.5" />
              <p>{errorMsg}</p>
            </div>
          )}

          {/* Primary Thumb-Zone Action Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[var(--st-border)] pt-4 sm:pt-5">
            <div className="text-xs text-[var(--st-aqua-ink)] font-medium">
              {selectedMoods.length === 0 ? (
                <span>Select at least one mood</span>
              ) : (
                <span>
                  <strong className="text-[var(--st-ink)] font-mono tabular-nums">
                    {selectedMoods.length}
                  </strong>{' '}
                  selected
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={selectedMoods.length === 0 || isAnalyzing}
              onClick={() => {
                stopPreview();
                onAnalyze();
              }}
              className="studio-btn-primary min-h-[52px] w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-full text-sm font-semibold leading-snug whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer active:scale-[0.98]"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span className="truncate">{analysisStage || 'Analyzing...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>Analyze Song</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
