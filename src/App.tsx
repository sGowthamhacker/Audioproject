import React, { useEffect, useState } from 'react';
import { Trash2, ArrowLeft } from 'lucide-react';
import {
  MOOD_CATEGORIES,
  MoodId,
  SavedRingtoneItem,
  SongAnalysisResult,
} from './types/ringtone';
import { prepareAnalysisPayload, formatTimecode } from './utils/audioEngine';
import { LoadedTrack, SourceIngestionPanel } from './components/SourceIngestionPanel';
import { MoodSelectionPanel } from './components/MoodSelectionPanel';
import { StudioWorkspacePanel } from './components/StudioWorkspacePanel';

type StudioStep = 'source' | 'mood' | 'studio' | 'history';

const STORAGE_KEY = 'ringtone_studio_exports_v1';

function moodLabel(id: MoodId): string {
  return MOOD_CATEGORIES.find((m) => m.id === id)?.label || id;
}

export default function App() {
  const [step, setStep] = useState<StudioStep>('source');
  const [track, setTrack] = useState<LoadedTrack | null>(null);
  const [selectedMoods, setSelectedMoods] = useState<MoodId[]>(['motivational']);
  const [analysis, setAnalysis] = useState<SongAnalysisResult | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState('');
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [savedClips, setSavedClips] = useState<SavedRingtoneItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedRingtoneItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedClips));
    } catch {
      // ignore storage quota errors
    }
  }, [savedClips]);

  const handleTrackLoaded = (loaded: LoadedTrack) => {
    setTrack(loaded);
    setAnalysis(null);
    setAnalysisError(null);
    setStep('mood');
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

    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisStage('Preparing audio stream...');

    try {
      const { base64, mimeType } = await prepareAnalysisPayload(
        track.audioBuffer,
        track.originalBlob
      );

      setAnalysisStage('Analyzing lyrics, beats & song sections...');
      const res = await fetch('/api/analyze-song', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          trackTitle: track.title,
          durationSec: track.durationSec,
          selectedMoods,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze song with AI.');
      }

      setAnalysis(data as SongAnalysisResult);
      setStep('studio');
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Song analysis failed. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
      setAnalysisStage('');
    }
  };

  const handleResetStudio = () => {
    setTrack(null);
    setAnalysis(null);
    setAnalysisError(null);
    setStep('source');
  };

  const handleClipExported = (item: SavedRingtoneItem) => {
    setSavedClips((prev) => [item, ...prev].slice(0, 25));
  };

  const activeStudioStep: StudioStep =
    step === 'history' ? 'history' : step;

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-white/8 bg-[#0B0E14]/95 sticky top-0 z-30 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => setStep(track ? (analysis ? 'studio' : 'mood') : 'source')}
            className="text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ringtone Studio
          </button>

          {/* Zone 2: Clean single-line nav links */}
          <nav
            aria-label="Studio workflow steps"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            <button
              type="button"
              onClick={() => setStep('source')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeStudioStep === 'source'
                  ? 'text-[#E5A93C] underline underline-offset-8'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              1. Song Source
            </button>

            <button
              type="button"
              disabled={!track}
              onClick={() => track && setStep('mood')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                !track
                  ? 'text-slate-600 cursor-not-allowed'
                  : activeStudioStep === 'mood'
                    ? 'text-[#E5A93C] underline underline-offset-8 cursor-pointer'
                    : 'text-slate-400 hover:text-slate-100 cursor-pointer'
              }`}
            >
              2. Mood Select
            </button>

            <button
              type="button"
              disabled={!analysis}
              onClick={() => analysis && setStep('studio')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                !analysis
                  ? 'text-slate-600 cursor-not-allowed'
                  : activeStudioStep === 'studio'
                    ? 'text-[#E5A93C] underline underline-offset-8 cursor-pointer'
                    : 'text-slate-400 hover:text-slate-100 cursor-pointer'
              }`}
            >
              3. Studio &amp; Export
            </button>

            <button
              type="button"
              onClick={() => setStep('history')}
              className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeStudioStep === 'history'
                  ? 'text-[#E5A93C] underline underline-offset-8'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Saved Clips ({savedClips.length})
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleResetStudio}
              className="px-4 py-2 rounded-lg bg-[#E5A93C] text-[#0B0E14] text-xs font-semibold hover:bg-[#eab44f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Song
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Canvas */}
      <main className="flex-1 px-6">
        {step === 'source' && <SourceIngestionPanel onTrackLoaded={handleTrackLoaded} />}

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
          />
        )}

        {step === 'studio' && track && analysis && (
          <StudioWorkspacePanel
            track={track}
            selectedMoods={selectedMoods}
            analysis={analysis}
            onChangeMoods={() => setStep('mood')}
            onClipExported={handleClipExported}
          />
        )}

        {step === 'history' && (
          <section className="max-w-4xl mx-auto pt-8 pb-16 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold text-slate-100">Exported Ringtones</h1>
                <p className="text-sm text-slate-400 mt-1">
                  Recent 30-second ringtones mastered in this browser session.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(analysis ? 'studio' : track ? 'mood' : 'source')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/12 bg-[#131720] text-xs font-medium text-slate-200 hover:border-white/25 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Studio
                </button>
                {savedClips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSavedClips([])}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/10 text-xs font-medium text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear History
                  </button>
                )}
              </div>
            </div>

            {savedClips.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#131720] px-6 py-14 text-center space-y-3">
                <p className="text-sm text-slate-300">No exported ringtones yet.</p>
                <p className="text-xs text-slate-400">
                  Load a song, select your moods, and download any AI-selected 30-second clip to see
                  it listed here.
                </p>
                <button
                  type="button"
                  onClick={() => setStep(track ? 'mood' : 'source')}
                  className="mt-2 px-4 py-2 rounded-lg bg-[#E5A93C] text-[#0B0E14] text-xs font-semibold hover:bg-[#eab44f] transition-colors cursor-pointer"
                >
                  {track ? 'Continue Mastering' : 'Load a Song'}
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-[#131720] divide-y divide-white/8">
                {savedClips.map((item) => (
                  <div
                    key={item.id}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">
                        {item.trackTitle} — {item.clipTitle}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>{item.moods.map(moodLabel).join(', ')}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatTimecode(item.startSec)}–{formatTimecode(item.endSec)} ({item.durationSec}s)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase">{item.format}</span>
                      </div>
                    </div>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
