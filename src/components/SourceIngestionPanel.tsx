import React, { useEffect, useRef, useState } from 'react';
import {
  FileAudio,
  Link2,
  Youtube,
  Upload,
  AlertCircle,
  Loader2,
  Play,
  Disc3,
  Check,
  X,
} from 'lucide-react';
import { decodeAudioBlob } from '../utils/audioEngine';
import { parseJsonResponseSafe } from '../utils/http';
import { TrackMetadata } from '../types/ringtone';
import { MarqueeText } from './MarqueeText';
import { SecurityCaptcha } from './SecurityCaptcha';
import studioBannerImg from '../assets/images/ringtone_studio_banner_1797870724751.jpg';
import songCoverVinylImg from '../assets/images/song_cover_vinyl_1797870724454.jpg';

export type SourceTab = 'file' | 'url' | 'youtube';

export interface LoadedTrack {
  title: string;
  sourceType: SourceTab;
  audioBuffer: AudioBuffer;
  originalBlob: Blob;
  durationSec: number;
  metadata?: TrackMetadata;
}

interface SourceIngestionPanelProps {
  onTrackLoaded: (track: LoadedTrack) => void;
}

export const SourceIngestionPanel: React.FC<SourceIngestionPanelProps> = ({
  onTrackLoaded,
}) => {
  const [activeTab, setActiveTab] = useState<SourceTab>('file');
  const [urlInput, setUrlInput] = useState('');
  const [ownsAudioRights, setOwnsAudioRights] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('');
  const [loadingStage, setLoadingStage] = useState<'connect' | 'decode' | 'metadata' | 'done'>('connect');
  const [readyTrackTitle, setReadyTrackTitle] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedVideoInfo, setBlockedVideoInfo] = useState<{
    title: string;
    author?: string | null;
  } | null>(null);
  const [humanStatus, setHumanStatus] = useState<'idle' | 'verified'>('idle');
  const [humanToken, setHumanToken] = useState<string | null>(null);
  const [humanTokenExpiresAt, setHumanTokenExpiresAt] = useState<number>(0);
  const [verifyPrompt, setVerifyPrompt] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const pendingTrackRef = useRef<LoadedTrack | null>(null);

  useEffect(() => {
    if (!isLoading) {
      setElapsedSec(0);
      return;
    }
    if (loadingStage === 'done') {
      return;
    }
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [isLoading, loadingStage]);

  useEffect(() => {
    return () => {
      fetchAbortRef.current?.abort();
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  const formatElapsed = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${String(rem).padStart(2, '0')}`;
  };

  const getSourceHostLabel = (rawUrl: string): string => {
    try {
      const parsed = new URL(rawUrl.trim());
      return parsed.hostname.replace(/^www\./i, '');
    } catch {
      return activeTab === 'youtube' ? 'YouTube stream' : 'Remote audio';
    }
  };

  const finalizePendingTrack = () => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    const track = pendingTrackRef.current;
    pendingTrackRef.current = null;
    setIsLoading(false);
    setLoadingLabel('');
    setReadyTrackTitle(null);
    setLoadingStage('connect');
    if (track) {
      onTrackLoaded(track);
    }
  };

  const handleCancelLoad = () => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    pendingTrackRef.current = null;
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    setIsLoading(false);
    setLoadingLabel('');
    setReadyTrackTitle(null);
    setLoadingStage('connect');
    setErrorMsg(null);
  };

  const ensureOwnershipConfirmed = (): boolean => {
    if (ownsAudioRights) return true;
    setErrorMsg('Please tick the confirmation box confirming you own this audio or have permission to use it.');
    return false;
  };

  const ensureHumanVerified = (): boolean => {
    if (humanStatus === 'verified' && humanToken && Date.now() < humanTokenExpiresAt) {
      return true;
    }
    if (humanStatus === 'verified' && Date.now() >= humanTokenExpiresAt) {
      setHumanToken(null);
      setHumanTokenExpiresAt(0);
      setHumanStatus('idle');
    }
    setVerifyPrompt(true);
    setErrorMsg('Please complete the security check before loading audio.');
    return false;
  };

  const processAudioFile = async (file: File) => {
    if (!ensureOwnershipConfirmed()) return;
    if (!ensureHumanVerified()) return;
    setErrorMsg(null);
    setBlockedVideoInfo(null);
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|m4a|ogg|flac|aac|webm)$/i.test(file.name)) {
      setErrorMsg('Please choose a valid audio file (MP3, WAV, M4A, OGG, FLAC, or AAC).');
      return;
    }

    if (file.size > 60 * 1024 * 1024) {
      setErrorMsg('Audio file exceeds 60 MB. Please upload a smaller track.');
      return;
    }

    setIsLoading(true);
    setLoadingLabel('Decoding audio & track info...');
    try {
      const metaPromise = (async (): Promise<TrackMetadata> => {
        try {
          const uploadSlice =
            file.size <= 25 * 1024 * 1024 ? file : file.slice(0, 25 * 1024 * 1024);
          const metaRes = await fetch('/api/extract-metadata', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name),
              'X-File-Mime': file.type || 'audio/mpeg',
              'X-File-Size': String(file.size),
              ...(humanToken ? { 'X-Human-Token': humanToken } : {}),
            },
            body: uploadSlice,
          });
          if (!metaRes.ok) return { fileSizeBytes: file.size };
          const parsed = await parseJsonResponseSafe<TrackMetadata>(metaRes);
          return { fileSizeBytes: file.size, ...parsed };
        } catch {
          return { fileSizeBytes: file.size };
        }
      })();

      const [buffer, metadata] = await Promise.all([decodeAudioBlob(file), metaPromise]);
      const fallbackTitle =
        file.name.replace(/\.[a-z0-9]{2,5}$/i, '').trim() || 'Uploaded Audio';
      onTrackLoaded({
        title: metadata.title || fallbackTitle,
        sourceType: 'file',
        audioBuffer: buffer,
        originalBlob: file,
        durationSec: buffer.duration,
        metadata,
      });
    } catch {
      setErrorMsg(
        'Could not decode this audio file. Try converting it to MP3 or WAV and uploading again.'
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel('');
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureOwnershipConfirmed()) return;
    if (!ensureHumanVerified()) return;
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setErrorMsg(
        activeTab === 'youtube'
          ? 'Paste a YouTube or YouTube Music link.'
          : 'Paste a direct audio file URL.'
      );
      return;
    }

    setErrorMsg(null);
    setBlockedVideoInfo(null);
    setIsLoading(true);
    setLoadingStage('connect');
    setLoadingLabel(
      activeTab === 'youtube' ? 'Extracting YouTube audio stream' : 'Connecting to audio stream'
    );

    fetchAbortRef.current?.abort();
    const abortController = new AbortController();
    fetchAbortRef.current = abortController;

    try {
      const res = await fetch('/api/fetch-audio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(humanToken ? { 'X-Human-Token': humanToken } : {}),
        },
        body: JSON.stringify({ url: trimmed }),
        signal: abortController.signal,
      });

      if (!res.ok) {
        const data = await parseJsonResponseSafe<{
          videoTitle?: string;
          authorName?: string;
          error?: string;
        }>(res);
        if (res.status === 403) {
          setHumanToken(null);
          setHumanTokenExpiresAt(0);
          setHumanStatus('idle');
          setVerifyPrompt(true);
        }
        if (data.videoTitle) {
          setBlockedVideoInfo({
            title: data.videoTitle,
            author: data.authorName || null,
          });
        }
        throw new Error(data.error || 'Failed to load audio from that link.');
      }

      const rawTitle = res.headers.get('X-Track-Title');
      const metaId = res.headers.get('X-Track-Meta-Id');
      const trackTitle = rawTitle ? decodeURIComponent(rawTitle) : 'Fetched Audio';
      setLoadingStage('decode');
      setLoadingLabel('Decoding waveform in studio');

      const blob = await res.blob();
      if (abortController.signal.aborted) return;

      const metaPromise = (async (): Promise<TrackMetadata> => {
        if (!metaId) return { fileSizeBytes: blob.size };
        try {
          const metaRes = await fetch(`/api/track-meta/${encodeURIComponent(metaId)}`, {
            signal: abortController.signal,
          });
          if (!metaRes.ok) return { fileSizeBytes: blob.size };
          const parsed = await parseJsonResponseSafe<TrackMetadata>(metaRes);
          return { fileSizeBytes: blob.size, ...parsed };
        } catch {
          return { fileSizeBytes: blob.size };
        }
      })();

      const buffer = await decodeAudioBlob(blob);
      if (abortController.signal.aborted) return;

      setLoadingStage('metadata');
      setLoadingLabel('Reading track details');
      const metadata = await metaPromise;
      if (abortController.signal.aborted) return;

      const resolvedTrack: LoadedTrack = {
        title: metadata.title || trackTitle,
        sourceType: activeTab,
        audioBuffer: buffer,
        originalBlob: blob,
        durationSec: buffer.duration,
        metadata,
      };

      fetchAbortRef.current = null;
      pendingTrackRef.current = resolvedTrack;
      setReadyTrackTitle(resolvedTrack.title);
      setLoadingStage('done');
      setLoadingLabel('Ready — opening Mood tab');

      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      transitionTimerRef.current = window.setTimeout(() => {
        finalizePendingTrack();
      }, 1000);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to fetch audio from that URL.'
      );
      if (fetchAbortRef.current === abortController) {
        fetchAbortRef.current = null;
        setIsLoading(false);
        setLoadingLabel('');
        setReadyTrackTitle(null);
        setLoadingStage('connect');
      }
    }
  };

  return (
    <section id="studio-tool" className="w-full pt-5 sm:pt-7 pb-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
        className="hidden"
        disabled={!ownsAudioRights || isLoading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) processAudioFile(file);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
        {/* Studio Visual Banner */}
        <div className="lg:col-span-5 relative overflow-hidden rounded-2xl border border-[#FFFDF6]/14 bg-black p-5 sm:p-7 flex flex-col justify-between gap-6">
          <img
            src={studioBannerImg}
            alt="Mastering studio console backdrop"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55 pointer-events-none select-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-black/95 via-black/82 to-black/50 pointer-events-none"
          />

          <div className="relative z-10 flex items-center lg:flex-col lg:items-start gap-4 sm:gap-5">
            <div className="relative w-16 h-16 sm:w-20 sm:h-20 lg:w-24 lg:h-24 rounded-2xl overflow-hidden bg-black border border-[#08CB00]/45 shadow-lg shadow-black/60 shrink-0 flex items-center justify-center">
              <img
                src={songCoverVinylImg}
                alt="Ringtone Studio vinyl artwork"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <span className="sr-only">
                <Disc3 className="w-6 h-6 text-[#08CB00]" />
              </span>
            </div>

            <div className="min-w-0 flex-1 w-full space-y-2">
              <h2 className="text-xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#FFFDF6]">
                Load Your Song
              </h2>
              <MarqueeText
                alwaysScroll
                speedSec={18}
                text="MP3 · WAV · M4A · M4R iPhone · YouTube & Audio URL · Vocal & BGM Isolator · 30s Auto Master"
                className="text-xs sm:text-sm font-medium text-[#9ED3DC]"
              />
            </div>
          </div>

          <div className="relative z-10 hidden lg:block space-y-3 border-t border-[#FFFDF6]/14 pt-5 text-xs text-[#FFFDF6]/80">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#9ED3DC] font-medium">01. Source Input</span>
              <span className="font-mono tabular-nums text-[#FFFDF6]/70">File · URL · YouTube</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#9ED3DC] font-medium">02. Mood Analysis</span>
              <span className="font-mono tabular-nums text-[#FFFDF6]/70">Lyrics · Beats · Peaks</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#9ED3DC] font-medium">03. Studio Master</span>
              <span className="font-mono tabular-nums text-[#08CB00]">EQ · Stems · MP3 / M4R / WAV</span>
            </div>
          </div>
        </div>

        {/* Unified Source Console */}
        <div className="lg:col-span-7 rounded-2xl border border-[var(--st-border)] bg-[var(--st-card)] p-4 sm:p-7 flex flex-col justify-center transition-colors duration-200">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div
              role="tablist"
              aria-label="Audio input source"
              className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-[var(--st-well)] border border-[var(--st-border)] w-full sm:w-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'file'}
                onClick={() => {
                  setActiveTab('file');
                  setErrorMsg(null);
                  setBlockedVideoInfo(null);
                }}
                className={`min-h-[44px] min-w-0 inline-flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                  activeTab === 'file'
                    ? 'bg-[var(--st-active)] text-[var(--st-ink)] border border-[#08CB00]/55 shadow-xs'
                    : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                }`}
              >
                <FileAudio className="w-4 h-4 text-[var(--st-green-ink)] shrink-0" />
                <span>File</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'url'}
                onClick={() => {
                  setActiveTab('url');
                  setErrorMsg(null);
                  setBlockedVideoInfo(null);
                }}
                className={`min-h-[44px] min-w-0 inline-flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                  activeTab === 'url'
                    ? 'bg-[var(--st-active)] text-[var(--st-ink)] border border-[#97D7FF]/60 shadow-xs'
                    : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                }`}
              >
                <Link2 className="w-4 h-4 text-[var(--st-sky-ink)] shrink-0" />
                <span>URL</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'youtube'}
                onClick={() => {
                  setActiveTab('youtube');
                  setErrorMsg(null);
                  setBlockedVideoInfo(null);
                }}
                className={`min-h-[44px] min-w-0 inline-flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] ${
                  activeTab === 'youtube'
                    ? 'bg-[var(--st-active)] text-[var(--st-ink)] border border-[#FFA239]/60 shadow-xs'
                    : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                }`}
              >
                <Youtube className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0" />
                <span>YouTube</span>
              </button>
            </div>

            <p className="text-xs font-medium text-[var(--st-ink-muted)]">
              Only use audio you own or have permission to use.
            </p>
          </div>

          {activeTab === 'file' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (ownsAudioRights && !isLoading) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!ensureOwnershipConfirmed()) return;
                if (!ensureHumanVerified()) return;
                const file = e.dataTransfer.files?.[0];
                if (file) processAudioFile(file);
              }}
              onClick={() => {
                if (isLoading) return;
                if (!ensureOwnershipConfirmed()) return;
                if (!ensureHumanVerified()) return;
                fileInputRef.current?.click();
              }}
              aria-disabled={!ownsAudioRights || isLoading}
              className={`rounded-2xl border border-dashed transition-colors px-4 py-10 sm:py-14 text-center ${
                !ownsAudioRights
                  ? 'border-[var(--st-border)] bg-[var(--st-well-soft)] opacity-60 cursor-not-allowed'
                  : isDragging
                    ? 'border-[#08CB00] bg-[#08CB00]/12 cursor-pointer'
                    : 'border-[var(--st-border-strong)] bg-[var(--st-well-soft)] hover:border-[#08CB00]/70 cursor-pointer active:scale-[0.99]'
              }`}
            >
              {isLoading ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="w-8 h-8 text-[var(--st-green-ink)] animate-spin" />
                  <p className="text-sm font-medium text-[var(--st-ink)]">{loadingLabel}</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <div
                    className={`w-16 h-16 rounded-full flex items-center justify-center shadow-lg ${
                      ownsAudioRights
                        ? 'bg-[#08CB00] text-black shadow-[#08CB00]/20'
                        : 'bg-[var(--st-well)] text-[var(--st-ink-muted)] border border-[var(--st-border-strong)]'
                    }`}
                  >
                    <Upload className="w-7 h-7 stroke-[2.25]" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-base sm:text-lg font-bold text-[var(--st-ink)]">
                      Drop audio file or browse
                    </p>
                    <p className="text-xs font-mono tabular-nums text-[var(--st-aqua-ink)]">
                      MP3 · WAV · M4A · OGG · FLAC · AAC · Max 60 MB
                    </p>
                    {!ownsAudioRights && (
                      <p className="text-xs text-[var(--st-amber-ink)] pt-1">
                        Confirm audio ownership below to enable upload processing.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleUrlSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="song-url-input"
                  className="block text-sm font-semibold text-[var(--st-ink)] mb-2"
                >
                  {activeTab === 'youtube' ? 'YouTube URL' : 'Audio URL'}
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    id="song-url-input"
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    disabled={isLoading}
                    placeholder={
                      activeTab === 'youtube'
                        ? 'https://www.youtube.com/watch?v=...'
                        : 'https://example.com/tracks/anthem.mp3'
                    }
                    className="min-h-[48px] flex-1 px-4 py-2.5 rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-well)] text-base sm:text-sm text-[var(--st-ink)] placeholder:text-[var(--st-ink-faint)] focus:outline-none focus:border-[#08CB00]"
                  />
                  <button
                    type={isLoading ? 'button' : 'submit'}
                    disabled={!isLoading && !ownsAudioRights}
                    onClick={
                      isLoading
                        ? loadingStage === 'done'
                          ? finalizePendingTrack
                          : handleCancelLoad
                        : undefined
                    }
                    className={`min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
                      isLoading
                        ? loadingStage === 'done'
                          ? 'bg-[#08CB00] text-black hover:brightness-110 cursor-pointer'
                          : 'bg-[var(--st-well)] text-[var(--st-ink)] border border-[var(--st-border-strong)] hover:border-[#FFA239] hover:text-[var(--st-amber-ink)] cursor-pointer'
                        : ownsAudioRights
                          ? 'bg-[#08CB00] text-black hover:brightness-110 cursor-pointer active:scale-[0.98]'
                          : 'bg-[var(--st-well)] text-[var(--st-ink-disabled)] border border-[var(--st-border)] cursor-not-allowed'
                    }`}
                  >
                    {isLoading ? (
                      loadingStage === 'done' ? (
                        <>
                          <Check className="w-4 h-4 stroke-[2.75]" />
                          <span>Ready</span>
                        </>
                      ) : (
                        <>
                          <X className="w-4 h-4" />
                          <span>Cancel</span>
                        </>
                      )
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Load Song</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {isLoading && (
                <div
                  aria-live="polite"
                  className={`relative overflow-hidden rounded-xl border p-4 sm:p-5 space-y-4 transition-colors duration-200 ${
                    loadingStage === 'done'
                      ? 'border-[#08CB00]/65 bg-[#08CB00]/8'
                      : 'border-[var(--st-border-strong)] bg-[var(--st-well)]'
                  }`}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[var(--st-divider)] overflow-hidden"
                  >
                    {loadingStage === 'done' ? (
                      <div className="h-full w-full bg-[#08CB00]" />
                    ) : (
                      <div className="studio-sweep-beam h-full w-2/5 bg-gradient-to-r from-transparent via-[#08CB00] to-transparent" />
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {loadingStage === 'done' ? (
                        <div className="w-9 h-9 rounded-full bg-[#08CB00] text-black flex items-center justify-center shrink-0 shadow-sm shadow-[#08CB00]/30">
                          <Check className="w-5 h-5 stroke-[3]" />
                        </div>
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex items-end gap-[3px] h-9 w-16 shrink-0"
                        >
                          {[
                            { h: '48%', dur: '0.95s', delay: '0s', c: 'bg-[var(--st-aqua-ink)]' },
                            { h: '76%', dur: '1.15s', delay: '-0.25s', c: 'bg-[var(--st-sky-ink)]' },
                            { h: '100%', dur: '0.82s', delay: '-0.5s', c: 'bg-[var(--st-green-ink)]' },
                            { h: '68%', dur: '1.25s', delay: '-0.12s', c: 'bg-[var(--st-green-ink)]' },
                            { h: '92%', dur: '0.9s', delay: '-0.68s', c: 'bg-[var(--st-aqua-ink)]' },
                            { h: '58%', dur: '1.1s', delay: '-0.38s', c: 'bg-[var(--st-sky-ink)]' },
                            { h: '84%', dur: '1.02s', delay: '-0.78s', c: 'bg-[var(--st-green-ink)]' },
                            { h: '42%', dur: '0.88s', delay: '-0.2s', c: 'bg-[var(--st-aqua-ink)]' },
                          ].map((bar, idx) => (
                            <span
                              key={idx}
                              className={`studio-eq-bar flex-1 rounded-full ${bar.c}`}
                              style={
                                {
                                  height: bar.h,
                                  '--eq-dur': bar.dur,
                                  '--eq-delay': bar.delay,
                                } as React.CSSProperties
                              }
                            />
                          ))}
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--st-ink)] truncate">
                          {loadingStage === 'done'
                            ? readyTrackTitle || 'Song loaded'
                            : loadingLabel}
                        </p>
                        <p
                          className={`text-xs truncate mt-0.5 ${
                            loadingStage === 'done'
                              ? 'text-[var(--st-green-ink)] font-medium'
                              : 'text-[var(--st-ink-muted)]'
                          }`}
                        >
                          {loadingStage === 'done'
                            ? 'All 3 stages complete · Opening Mood tab...'
                            : getSourceHostLabel(urlInput)}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`font-mono tabular-nums text-xs font-medium shrink-0 ${
                        loadingStage === 'done'
                          ? 'text-[var(--st-green-ink)]'
                          : 'text-[var(--st-ink-muted)]'
                      }`}
                    >
                      {formatElapsed(elapsedSec)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[var(--st-divider)]">
                    {(
                      [
                        { id: 'connect', step: '01', label: 'Connect' },
                        { id: 'decode', step: '02', label: 'Decode' },
                        { id: 'metadata', step: '03', label: 'Track Info' },
                      ] as const
                    ).map((item, idx) => {
                      const order = { connect: 0, decode: 1, metadata: 2, done: 3 };
                      const currentIdx = order[loadingStage];
                      const isDone = idx < currentIdx;
                      const isCurrent = idx === currentIdx;

                      return (
                        <div key={item.id} className="min-w-0 space-y-1.5">
                          <div className="relative h-1 w-full rounded-full bg-[var(--st-divider)] overflow-hidden">
                            {isDone ? (
                              <div className="h-full w-full bg-[#08CB00]" />
                            ) : isCurrent ? (
                              <div className="studio-sweep-beam h-full w-1/2 rounded-full bg-gradient-to-r from-[#97D7FF] via-[#08CB00] to-[#9ED3DC]" />
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isDone ? (
                              <Check className="w-3.5 h-3.5 text-[var(--st-green-ink)] shrink-0 stroke-[2.75]" />
                            ) : (
                              <span
                                className={`font-mono tabular-nums text-[11px] shrink-0 ${
                                  isCurrent
                                    ? 'text-[var(--st-green-ink)] font-semibold'
                                    : 'text-[var(--st-ink-faint)]'
                                }`}
                              >
                                {item.step}
                              </span>
                            )}
                            <span
                              className={`text-xs truncate ${
                                isDone || isCurrent
                                  ? 'text-[var(--st-ink)] font-medium'
                                  : 'text-[var(--st-ink-faint)]'
                              }`}
                            >
                              {item.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>
          )}

          {/* Mandatory Rights Confirmation Checkbox */}
          <label
            htmlFor="audio-rights-confirmation"
            className={`mt-4 flex items-start gap-3 rounded-xl border px-3.5 py-3 text-xs sm:text-sm transition-colors cursor-pointer select-none ${
              ownsAudioRights
                ? 'border-[#08CB00]/55 bg-[#08CB00]/8 text-[var(--st-ink)]'
                : 'border-[var(--st-border-strong)] bg-[var(--st-well)] text-[var(--st-ink-muted)] hover:border-[var(--st-ink-muted)]'
            }`}
          >
            <input
              id="audio-rights-confirmation"
              type="checkbox"
              checked={ownsAudioRights}
              disabled={isLoading}
              onChange={(e) => {
                setOwnsAudioRights(e.target.checked);
                if (e.target.checked) setErrorMsg(null);
              }}
              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#08CB00] cursor-pointer"
            />
            <span className="font-medium leading-snug">
              I confirm I own this audio or have the rights to use it.
            </span>
          </label>

          {/* Interactive Security CAPTCHA Gate */}
          <div className="mt-4">
            <SecurityCaptcha
              scope="load"
              highlighted={verifyPrompt}
              disabled={isLoading}
              onVerified={(grant) => {
                setHumanToken(grant.token);
                setHumanTokenExpiresAt(grant.expiresAt);
                setHumanStatus('verified');
                setVerifyPrompt(false);
                setErrorMsg(null);
              }}
              onExpired={() => {
                setHumanToken(null);
                setHumanTokenExpiresAt(0);
                setHumanStatus('idle');
              }}
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-3 rounded-xl border border-[#FFA239]/40 bg-[#FFA239]/12 px-4 py-3.5 text-sm text-[var(--st-peach-ink)]"
            >
              <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0 mt-0.5" />
              <div className="space-y-2.5 flex-1 min-w-0">
                {blockedVideoInfo && (
                  <p className="text-xs font-semibold text-[var(--st-ink)] truncate">
                    {blockedVideoInfo.title}
                    {blockedVideoInfo.author ? ` · ${blockedVideoInfo.author}` : ''}
                  </p>
                )}
                <p className="text-xs sm:text-sm leading-relaxed">{errorMsg}</p>
                {activeTab !== 'file' && (
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    <button
                      type="button"
                      disabled={!ownsAudioRights}
                      onClick={() => {
                        if (!ensureOwnershipConfirmed()) return;
                        if (!ensureHumanVerified()) return;
                        fileInputRef.current?.click();
                      }}
                      className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                        ownsAudioRights
                          ? 'bg-[#08CB00] text-black hover:brightness-110 cursor-pointer'
                          : 'bg-[var(--st-well)] text-[var(--st-ink-disabled)] border border-[var(--st-border)] cursor-not-allowed'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Audio File</span>
                    </button>
                    {activeTab === 'youtube' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('url');
                          setErrorMsg(null);
                          setBlockedVideoInfo(null);
                        }}
                        className="min-h-[44px] text-xs font-medium text-[var(--st-sky-ink)] hover:text-[var(--st-ink)] underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Try Direct URL
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
