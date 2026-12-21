import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Square,
  Download,
  Loader2,
  SlidersHorizontal,
  CheckCircle2,
  AlertCircle,
  Volume2,
} from 'lucide-react';
import {
  EnergyLevel,
  ExportFormat,
  MOOD_CATEGORIES,
  MoodId,
  RingtoneCandidate,
  SavedRingtoneItem,
  SongAnalysisResult,
  SongSectionItem,
} from '../types/ringtone';
import {
  extractWaveformPeaks,
  formatClock,
  formatTimecode,
  renderMasteredRingtoneBuffer,
  renderMasteredRingtoneWavBlob,
} from '../utils/audioEngine';
import { LoadedTrack } from './SourceIngestionPanel';
import { WaveformStudioCanvas } from './WaveformStudioCanvas';

interface StudioWorkspacePanelProps {
  track: LoadedTrack;
  selectedMoods: MoodId[];
  analysis: SongAnalysisResult;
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

  // Filters for full analyzed song section list
  const [moodFilter, setMoodFilter] = useState<'all' | MoodId>('all');
  const [energyFilter, setEnergyFilter] = useState<'all' | EnergyLevel>('all');

  // Playback state
  const [playbackMode, setPlaybackMode] = useState<'idle' | 'ringtone' | 'full'>('idle');
  const [playheadSec, setPlayheadSec] = useState<number | null>(
    initialCandidate?.startSec ?? 0
  );
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const playMetaRef = useRef<{
    startedAtCtxTime: number;
    originSec: number;
    stopAtSec: number;
  } | null>(null);

  // Export state
  const [exportFormat, setExportFormat] = useState<ExportFormat>('mp3');
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const peaks = useMemo(
    () => extractWaveformPeaks(track.audioBuffer, 340),
    [track.audioBuffer]
  );

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      sourceNodeRef.current?.stop();
    } catch {
      // already stopped
    }
    sourceNodeRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    playMetaRef.current = null;
    setPlaybackMode('idle');
  }, []);

  useEffect(() => {
    return () => stopPlayback();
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
        stopPlayback();
        return;
      }
      setPlayheadSec(current);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopPlayback]);

  const playMasteredPreview = useCallback(
    async (startSec = clipStartSec, endSec = clipEndSec) => {
      stopPlayback();
      try {
        const mastered = await renderMasteredRingtoneBuffer(
          track.audioBuffer,
          startSec,
          endSec
        );
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        const src = ctx.createBufferSource();
        src.buffer = mastered;
        src.connect(ctx.destination);

        playMetaRef.current = {
          startedAtCtxTime: ctx.currentTime,
          originSec: startSec,
          stopAtSec: endSec,
        };
        audioCtxRef.current = ctx;
        sourceNodeRef.current = src;

        src.onended = () => {
          stopPlayback();
        };
        src.start(0);
        setPlaybackMode('ringtone');
        setPlayheadSec(startSec);
        startPlaybackLoop();
      } catch (err) {
        setExportError(
          err instanceof Error ? err.message : 'Unable to preview audio clip.'
        );
      }
    },
    [clipStartSec, clipEndSec, startPlaybackLoop, stopPlayback, track.audioBuffer]
  );

  const playFullSongFrom = useCallback(
    (originSec: number) => {
      stopPlayback();
      const safeOrigin = Math.max(0, Math.min(track.durationSec - 0.2, originSec));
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
        stopPlayback();
      };
      src.start(0, safeOrigin);
      setPlaybackMode('full');
      setPlayheadSec(safeOrigin);
      startPlaybackLoop();
    },
    [startPlaybackLoop, stopPlayback, track.audioBuffer, track.durationSec]
  );

  const selectCandidate = (candidate: RingtoneCandidate) => {
    setActiveSelectionId(candidate.id);
    setActiveClipTitle(candidate.title);
    setClipStartSec(candidate.startSec);
    setClipEndSec(candidate.endSec);
    setPlayheadSec(candidate.startSec);
    setExportNotice(null);
    void playMasteredPreview(candidate.startSec, candidate.endSec);
  };

  const selectSongSection = (section: SongSectionItem) => {
    setActiveSelectionId(section.id);
    setActiveClipTitle(`${section.sectionName} (${moodLabel(section.primaryMood)})`);
    setClipStartSec(section.ringtoneStartSec);
    setClipEndSec(section.ringtoneEndSec);
    setPlayheadSec(section.ringtoneStartSec);
    setExportNotice(null);
    void playMasteredPreview(section.ringtoneStartSec, section.ringtoneEndSec);
  };

  const handleRangeChange = (nextStart: number, nextEnd: number) => {
    setClipStartSec(nextStart);
    setClipEndSec(nextEnd);
    setActiveSelectionId('custom');
    setExportNotice(null);
    if (playbackMode === 'ringtone') {
      stopPlayback();
    }
  };

  const handleDownloadRingtone = async () => {
    setExportError(null);
    setExportNotice(null);
    setIsExporting(true);

    try {
      const masteredWavBlob = await renderMasteredRingtoneWavBlob(
        track.audioBuffer,
        clipStartSec,
        clipEndSec
      );

      let finalBlob: Blob = masteredWavBlob;
      if (exportFormat !== 'wav') {
        const res = await fetch(`/api/transcode-ringtone?format=${exportFormat}`, {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body: masteredWavBlob,
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(errJson.error || `Failed to encode ${exportFormat.toUpperCase()} ringtone.`);
        }
        finalBlob = await res.blob();
      }

      const safeBaseName = (track.title || 'ringtone')
        .replace(/[^a-z0-9-_ ]+/gi, '')
        .trim()
        .replace(/\s+/g, '_')
        .slice(0, 48);
      const fileName = `${safeBaseName}_ringtone_${Math.round(clipEndSec - clipStartSec)}s.${exportFormat}`;

      const objectUrl = URL.createObjectURL(finalBlob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      onClipExported({
        id: `${Date.now()}`,
        trackTitle: track.title,
        clipTitle: activeClipTitle,
        moods: selectedMoods,
        startSec: clipStartSec,
        endSec: clipEndSec,
        durationSec: Number((clipEndSec - clipStartSec).toFixed(1)),
        format: exportFormat,
        createdAt: new Date().toISOString(),
      });

      setExportNotice(`Downloaded ${fileName} (normalized with auto fade-in & fade-out).`);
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

  return (
    <div className="max-w-6xl mx-auto pt-4 pb-16 space-y-10">
      {/* Track Summary & Mood Context Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/8 pb-6">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="text-[#E5A93C] font-medium">AI Analysis Complete</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatClock(track.durationSec)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{analysis.estimatedBpm} BPM</span>
            <span aria-hidden="true">·</span>
            <span>{analysis.musicalKeyFeel}</span>
            <span aria-hidden="true">·</span>
            <span>{analysis.detectedLanguage}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100">
            {track.title}
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">{analysis.overallSummary}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              stopPlayback();
              onChangeMoods();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/12 bg-[#131720] text-xs font-medium text-slate-200 hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#E5A93C]" />
            Change Moods ({selectedMoods.map(moodLabel).join(', ')})
          </button>
        </div>
      </div>

      {/* Primary Focal Anchor: Waveform Studio & Mastering Console */}
      <section aria-label="Waveform mastering studio" className="rounded-xl border border-white/10 bg-[#131720] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-400">Active Ringtone Selection</p>
            <h2 className="text-lg font-semibold text-slate-100">{activeClipTitle}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (playbackMode === 'ringtone') {
                  stopPlayback();
                } else {
                  void playMasteredPreview();
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E5A93C]/50 bg-[#E5A93C]/12 text-xs font-semibold text-amber-200 hover:bg-[#E5A93C]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {playbackMode === 'ringtone' ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-amber-200" />
                  Stop Ringtone Preview
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-amber-200" />
                  Play Ringtone Preview ({(clipEndSec - clipStartSec).toFixed(0)}s)
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (playbackMode === 'full') {
                  stopPlayback();
                } else {
                  playFullSongFrom(playheadSec ?? 0);
                }
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/12 bg-[#0B0E14] text-xs font-medium text-slate-300 hover:text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {playbackMode === 'full' ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  Stop Full Song
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  Play Full Song
                </>
              )}
            </button>
          </div>
        </div>

        <WaveformStudioCanvas
          peaks={peaks}
          durationSec={track.durationSec}
          clipStartSec={clipStartSec}
          clipEndSec={clipEndSec}
          playheadSec={playheadSec}
          isPlaying={playbackMode !== 'idle'}
          sections={analysis.allSections}
          onRangeChange={handleRangeChange}
          onSeek={(sec) => {
            setPlayheadSec(sec);
            if (playbackMode === 'full') {
              playFullSongFrom(sec);
            }
          }}
        />

        {/* Export & Format Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/8 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400 mr-1">Export format:</span>
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/8">
              {(
                [
                  { id: 'mp3', label: 'MP3 (320k)' },
                  { id: 'm4r', label: 'M4R (iPhone)' },
                  { id: 'wav', label: 'WAV (Lossless)' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setExportFormat(fmt.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    exportFormat === fmt.id
                      ? 'bg-[#1E2433] text-slate-100 border border-white/10'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleDownloadRingtone}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#0B0E14] text-sm font-semibold hover:bg-[#eab44f] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Mastering Ringtone...
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                Download {exportFormat.toUpperCase()} Ringtone
              </>
            )}
          </button>
        </div>

        {exportNotice && (
          <div className="flex items-center gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{exportNotice}</span>
          </div>
        )}

        {exportError && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{exportError}</span>
          </div>
        )}
      </section>

      {/* Top 3 Mood-Matched Candidate Clips */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              Top 3 Mood-Matched Clips
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Compare the strongest 30-second selections for {selectedMoods.map(moodLabel).join(' & ')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {analysis.topCandidates.map((candidate, index) => {
            const isSelected = activeSelectionId === candidate.id;
            return (
              <button
                key={candidate.id}
                type="button"
                onClick={() => selectCandidate(candidate)}
                className={`text-left rounded-xl border p-5 transition-colors flex flex-col justify-between gap-4 cursor-pointer ${
                  isSelected
                    ? 'border-[#E5A93C] bg-[#E5A93C]/8'
                    : 'border-white/10 bg-[#131720] hover:border-white/25'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#E5A93C]">
                      Option {index + 1} · {candidate.sectionType}
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatTimecode(candidate.startSec)} – {formatTimecode(candidate.endSec)}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-slate-100">{candidate.title}</h3>

                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                    <span>{candidate.energyLevel} Energy</span>
                    <span aria-hidden="true">·</span>
                    <span>{candidate.matchedMoods.map(moodLabel).join(' / ')}</span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {candidate.reason}
                  </p>
                </div>

                {candidate.lyricSnippet && (
                  <p className="text-xs italic text-slate-400 border-t border-white/8 pt-3 line-clamp-2">
                    &ldquo;{candidate.lyricSnippet}&rdquo;
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Full Analyzed Song Section List Across All Categories & Levels */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              Complete Song Breakdown
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Every detected section across all mood categories and energy levels—click any row to load its 30s ringtone window
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mood Filter */}
            <select
              aria-label="Filter sections by mood"
              value={moodFilter}
              onChange={(e) => setMoodFilter(e.target.value as 'all' | MoodId)}
              className="px-3 py-1.5 rounded-lg border border-white/12 bg-[#131720] text-xs text-slate-200 focus:outline-none focus:border-[#E5A93C]"
            >
              <option value="all">All Mood Categories</option>
              {availableMoodFilters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>

            {/* Energy Level Filter */}
            <select
              aria-label="Filter sections by intensity level"
              value={energyFilter}
              onChange={(e) => setEnergyFilter(e.target.value as 'all' | EnergyLevel)}
              className="px-3 py-1.5 rounded-lg border border-white/12 bg-[#131720] text-xs text-slate-200 focus:outline-none focus:border-[#E5A93C]"
            >
              <option value="all">All Intensity Levels</option>
              <option value="Peak">Peak Level</option>
              <option value="High">High Level</option>
              <option value="Medium">Medium Level</option>
              <option value="Low">Low Level</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#131720] overflow-hidden">
          {filteredSections.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-400">
              No sections match that mood and level filter. Reset the filters to view the full song map.
            </div>
          ) : (
            <div className="divide-y divide-white/8">
              {filteredSections.map((sec) => {
                const isSelected = activeSelectionId === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => selectSongSection(sec)}
                    className={`w-full text-left px-5 py-3.5 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#E5A93C]/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-sm font-semibold text-slate-100">
                          {sec.sectionName}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#E5A93C] font-medium">
                          {moodLabel(sec.primaryMood)}
                        </span>
                        {sec.moods.length > 1 && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-slate-400">
                              Also fits {sec.moods.filter((m) => m !== sec.primaryMood).map(moodLabel).join(', ')}
                            </span>
                          </>
                        )}
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-300">{sec.energyLevel} Level</span>
                      </div>

                      <p className="text-xs text-slate-400 truncate">
                        {sec.musicalCue}
                        {sec.lyricSnippet ? ` — "${sec.lyricSnippet}"` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-xs font-mono tabular-nums">
                      <span className="text-slate-400">
                        Section {formatTimecode(sec.sectionStartSec)}–{formatTimecode(sec.sectionEndSec)}
                      </span>
                      <span className="text-slate-100 font-medium">
                        30s Cut {formatTimecode(sec.ringtoneStartSec)}–{formatTimecode(sec.ringtoneEndSec)}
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
