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
    <section className="w-full pt-3 sm:pt-5 pb-28 md:pb-12">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 lg:gap-6 items-stretch">
        {/* Loaded Track Visual Banner, Original Artwork & Song Data */}
        <div className="xl:col-span-4 relative overflow-hidden rounded-2xl border border-[#FFFDF6]/15 bg-[#08080A] shadow-xl shadow-black/60 flex flex-col justify-between">
          <img
            src={bannerBackdropSrc}
            alt={`${track.title} banner backdrop`}
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none ${
              hasOriginalArt ? 'scale-110 blur-xl opacity-55 saturate-125' : 'opacity-75'
            }`}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/72 to-black/35 sm:bg-gradient-to-r xl:bg-gradient-to-t sm:from-black/92 sm:via-black/70 sm:to-black/40 xl:from-black/95 xl:via-black/78 xl:to-black/40 pointer-events-none"
          />

          <div className="relative z-10 p-4 sm:p-6 flex-1 flex flex-col justify-between gap-5">
            <div className="flex flex-col sm:flex-row xl:flex-col sm:items-center xl:items-stretch justify-between gap-4">
              <div className="flex items-center xl:flex-col xl:items-start gap-3.5 sm:gap-5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={toggleTrackPreview}
                  aria-label={isPreviewingTrack ? 'Pause song preview' : 'Play loaded song'}
                  className={`relative w-22 h-22 sm:w-28 sm:h-28 xl:w-36 xl:h-36 rounded-2xl overflow-hidden shrink-0 cursor-pointer group bg-gradient-to-br from-[#08CB00]/20 via-black to-[#97D7FF]/20 shadow-xl shadow-black/80 active:scale-95 transition-all border ${
                    isPreviewingTrack
                      ? 'border-[#08CB00] shadow-[#08CB00]/20'
                      : 'border-[#FFFDF6]/20 hover:border-[#08CB00]/70'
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
                      selected={isPreviewingTrack}
                      isPlaying={isPreviewingTrack}
                      progress={previewProgress}
                    />
                  </span>
                </button>

                <div className="min-w-0 flex-1 w-full space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[#97D7FF]">
                    <span className="inline-flex items-center gap-1.5">
                      <Music2 className="w-3.5 h-3.5 text-[#08CB00] shrink-0" />
                      <span>{sourceLabel}</span>
                    </span>
                    {meta?.genre && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#9ED3DC] truncate">{meta.genre}</span>
                      </>
                    )}
                  </div>

                  <MarqueeText
                    text={track.title}
                    speedSec={14}
                    className="text-base sm:text-xl xl:text-2xl font-bold tracking-tight text-[#FFFDF6]"
                  />

                  {creditParts.length > 0 && (
                    <p className="text-xs sm:text-sm font-medium text-[#FFB996] truncate">
                      {creditParts.join(' · ')}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9ED3DC] pt-0.5">
                    <span className="font-mono tabular-nums font-semibold text-[#08CB00]">
                      {formatClock(track.durationSec)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{channelLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[#97D7FF]">
                      {sampleRateKHz} kHz
                    </span>
                    {meta?.codec && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#FFFDF6]/80">
                          {meta.codec}
                          {meta.bitrateKbps ? ` ${meta.bitrateKbps} kbps` : ''}
                        </span>
                      </>
                    )}
                    {fileSizeMb && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#FFFDF6]/65">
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
                  className={`relative overflow-hidden min-h-[44px] flex-1 sm:flex-none xl:flex-1 inline-flex items-center justify-center gap-2 pl-2.5 pr-5 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                    isPreviewingTrack
                      ? 'bg-[#0B120B] text-[#08CB00] border border-[#08CB00] shadow-md shadow-[#08CB00]/20'
                      : 'bg-[#08CB00] text-black hover:brightness-110 shadow-md shadow-[#08CB00]/20'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                      isPreviewingTrack ? 'bg-[#08CB00] text-black' : 'bg-black/15 text-black'
                    }`}
                  >
                    {isPreviewingTrack ? (
                      <Pause className="w-3 h-3 fill-current" />
                    ) : (
                      <Play className="w-3 h-3 fill-current ml-0.5" />
                    )}
                  </span>
                  <span>{isPreviewingTrack ? 'Pause' : 'Preview'}</span>
                  {isPreviewingTrack && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 h-[2.5px] bg-[#08CB00]"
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
                  className="min-h-[44px] flex-1 sm:flex-none xl:flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-[#FFFDF6]/20 bg-black/75 text-xs font-semibold text-[#FFFDF6] hover:border-[#97D7FF] transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0 text-[#9ED3DC]" />
                  <span>Change Song</span>
                </button>
              </div>
            </div>

            {/* Acoustic Waveform Data Strip (unboxed over hairline divider) */}
            <div
              aria-hidden="true"
              className="h-10 pt-3 border-t border-[#FFFDF6]/12 flex items-end gap-[3px]"
            >
              {miniBars.map((amp, idx) => {
                const barPos = (idx + 0.5) / miniBars.length;
                const isPassed = isPreviewingTrack && barPos <= previewProgress;
                const isHotPeak = amp > 0.78;
                const barColor = isPassed
                  ? 'bg-[#08CB00]'
                  : isHotPeak
                    ? 'bg-[#FFA239]/85'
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
        <div className="xl:col-span-8 flex flex-col justify-between gap-5">
          {/* Header Row */}
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--st-ink)]">
              Select Mood
            </h1>

            <button
              type="button"
              onClick={onSelectAllMoods}
              disabled={isAnalyzing}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs font-semibold text-[var(--st-ink)] hover:border-[#08CB00]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
            >
              {allSelected ? 'All 7 Selected' : 'Select All'}
            </button>
          </div>

          {/* Mood Mix Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 flex-1">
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
                  className={`${spanLastItem} min-h-[108px] text-left rounded-2xl border p-4 transition-all bg-gradient-to-br ${surface.bg} cursor-pointer active:scale-[0.98] flex flex-col justify-between gap-2 ${
                    isSelected
                      ? 'border-[#08CB00] ring-1 ring-[#08CB00]/50'
                      : 'border-[var(--st-border)] hover:border-[var(--st-border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span
                      className={`text-sm sm:text-base font-bold leading-snug ${
                        isSelected ? 'text-[var(--st-green-ink)]' : 'text-[var(--st-ink)]'
                      }`}
                    >
                      {mood.label}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 transition-colors ${
                        isSelected
                          ? 'border-[#08CB00] bg-[#08CB00] text-black'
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 border-t border-[var(--st-border)] pt-5">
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
              className="min-h-[50px] w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-full bg-[#08CB00] text-black text-sm font-bold leading-snug whitespace-nowrap shrink-0 hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer active:scale-[0.98] shadow-lg shadow-[#08CB00]/20"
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
