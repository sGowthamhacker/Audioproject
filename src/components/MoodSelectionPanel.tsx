import React, { useEffect, useRef, useState } from 'react';
import { Play, Square, Check, Sparkles, Loader2, AlertCircle, RotateCcw } from 'lucide-react';
import { MOOD_CATEGORIES, MoodId } from '../types/ringtone';
import { formatClock } from '../utils/audioEngine';
import { LoadedTrack } from './SourceIngestionPanel';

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
}) => {
  const [isPreviewingTrack, setIsPreviewingTrack] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);

  const stopPreview = () => {
    try {
      sourceRef.current?.stop();
    } catch {
      // ignore
    }
    sourceRef.current = null;
    if (ctxRef.current) {
      ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
    setIsPreviewingTrack(false);
  };

  useEffect(() => {
    return () => stopPreview();
  }, []);

  const toggleTrackPreview = () => {
    if (isPreviewingTrack) {
      stopPreview();
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const src = ctx.createBufferSource();
    src.buffer = track.audioBuffer;
    src.connect(ctx.destination);
    src.onended = () => setIsPreviewingTrack(false);
    src.start(0);
    ctxRef.current = ctx;
    sourceRef.current = src;
    setIsPreviewingTrack(true);
  };

  const allSelected = selectedMoods.length === MOOD_CATEGORIES.length;

  return (
    <section className="max-w-4xl mx-auto pt-6 pb-16">
      {/* Loaded Track Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#131720] px-5 py-4 mb-8">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 text-xs text-slate-400 mb-1">
            <span>Audio Loaded</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatClock(track.durationSec)}</span>
            <span aria-hidden="true">·</span>
            <span>{track.audioBuffer.sampleRate} Hz</span>
          </div>
          <h2 className="text-base font-semibold text-slate-100 truncate">{track.title}</h2>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTrackPreview}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/12 bg-[#0B0E14] text-xs font-medium text-slate-200 hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPreviewingTrack ? (
              <>
                <Square className="w-3.5 h-3.5 text-[#E5A93C] fill-[#E5A93C]" />
                Stop Song
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-[#E5A93C] fill-[#E5A93C]" />
                Listen to Song
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              stopPreview();
              onChangeSong();
            }}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Change Song
          </button>
        </div>
      </div>

      {/* Mood Prompt */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium text-[#E5A93C] tracking-wide mb-2">
            Step 2 of 3 · Ringtone Mood
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">
            What type of ringtone do you want from this track?
          </h1>
          <p className="text-sm text-slate-400 mt-1.5">
            Select one or multiple moods. The AI will analyze the entire song—lyrics, beats, and
            musical sections—and frame 30-second ringtones with auto fade-in and fade-out.
          </p>
        </div>

        <button
          type="button"
          onClick={onSelectAllMoods}
          disabled={isAnalyzing}
          className="px-3.5 py-1.5 rounded-lg border border-white/12 bg-[#131720] text-xs font-medium text-slate-300 hover:text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {allSelected ? 'All 7 Moods Selected' : 'Select All Moods'}
        </button>
      </div>

      {/* 7 Mood Multi-Select Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 mb-8">
        {MOOD_CATEGORIES.map((mood) => {
          const isSelected = selectedMoods.includes(mood.id);
          return (
            <button
              key={mood.id}
              type="button"
              disabled={isAnalyzing}
              onClick={() => onToggleMood(mood.id)}
              aria-pressed={isSelected}
              className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#E5A93C] bg-[#E5A93C]/10'
                  : 'border-white/10 bg-[#131720] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-sm font-semibold text-slate-100">{mood.label}</span>
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border ${
                    isSelected
                      ? 'border-[#E5A93C] bg-[#E5A93C] text-[#0B0E14]'
                      : 'border-white/20 bg-transparent'
                  }`}
                >
                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{mood.descriptor}</p>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <p>{errorMsg}</p>
        </div>
      )}

      {/* Primary Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/8 pt-6">
        <div className="text-xs text-slate-400">
          {selectedMoods.length === 0 ? (
            <span>Pick at least one mood to continue</span>
          ) : (
            <span>
              Selected: <strong className="text-slate-200">{selectedMoods.length}</strong> mood
              {selectedMoods.length > 1 ? 's' : ''} · 30s default · Auto fade-in &amp; fade-out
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
          className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-[#E5A93C] text-[#0B0E14] text-sm font-semibold hover:bg-[#eab44f] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {analysisStage || 'Analyzing full song...'}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Analyze Song &amp; Find Ringtone Clips
            </>
          )}
        </button>
      </div>
    </section>
  );
};
