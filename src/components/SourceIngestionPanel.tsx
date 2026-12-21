import React, { useRef, useState } from 'react';
import { FileAudio, Link2, Youtube, Upload, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { decodeAudioBlob } from '../utils/audioEngine';

export type SourceTab = 'file' | 'url' | 'youtube';

export interface LoadedTrack {
  title: string;
  sourceType: SourceTab;
  audioBuffer: AudioBuffer;
  originalBlob: Blob;
  durationSec: number;
}

interface SourceIngestionPanelProps {
  onTrackLoaded: (track: LoadedTrack) => void;
}

export const SourceIngestionPanel: React.FC<SourceIngestionPanelProps> = ({
  onTrackLoaded,
}) => {
  const [activeTab, setActiveTab] = useState<SourceTab>('file');
  const [urlInput, setUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blockedVideoInfo, setBlockedVideoInfo] = useState<{
    title: string;
    author?: string | null;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const processAudioFile = async (file: File) => {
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
    setLoadingLabel('Decoding audio waveform...');
    try {
      const buffer = await decodeAudioBlob(file);
      const cleanTitle = file.name.replace(/\.[a-z0-9]{2,5}$/i, '').trim() || 'Uploaded Song';
      onTrackLoaded({
        title: cleanTitle,
        sourceType: 'file',
        audioBuffer: buffer,
        originalBlob: file,
        durationSec: buffer.duration,
      });
    } catch {
      setErrorMsg(
        'Could not decode this audio file in the browser. Try converting it to MP3 or WAV and uploading again.'
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel('');
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setErrorMsg(
        activeTab === 'youtube'
          ? 'Please paste a YouTube or YouTube Music link.'
          : 'Please paste a direct audio file URL.'
      );
      return;
    }

    setErrorMsg(null);
    setBlockedVideoInfo(null);
    setIsLoading(true);
    setLoadingLabel(
      activeTab === 'youtube'
        ? 'Extracting audio stream from YouTube...'
        : 'Fetching remote audio file...'
    );

    try {
      const res = await fetch('/api/fetch-audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.videoTitle) {
          setBlockedVideoInfo({
            title: data.videoTitle,
            author: data.authorName || null,
          });
        }
        throw new Error(data.error || 'Failed to load audio from that link.');
      }

      const rawTitle = res.headers.get('X-Track-Title');
      const trackTitle = rawTitle ? decodeURIComponent(rawTitle) : 'Fetched Song';
      setLoadingLabel('Decoding audio waveform...');

      const blob = await res.blob();
      const buffer = await decodeAudioBlob(blob);

      onTrackLoaded({
        title: trackTitle,
        sourceType: activeTab,
        audioBuffer: buffer,
        originalBlob: blob,
        durationSec: buffer.duration,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to fetch audio from that URL.'
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel('');
    }
  };

  return (
    <section className="max-w-3xl mx-auto pt-8 pb-16">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) processAudioFile(file);
          e.target.value = '';
        }}
      />

      <div className="mb-8">
        <p className="text-xs font-medium text-[#E5A93C] tracking-wide mb-2">
          Step 1 of 3 · Song Input
        </p>
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-100 mb-3">
          Load your song to begin mastering
        </h1>
        <p className="text-base text-slate-400 leading-relaxed max-w-2xl">
          Upload an audio file or paste a direct audio or YouTube link. Next, you will choose the
          mood you want and let the AI isolate the strongest 30-second ringtone moments.
        </p>
      </div>

      {/* Unified Studio Console Card */}
      <div className="rounded-xl border border-white/10 bg-[#131720] p-6 sm:p-8">
        {/* Source Type Segmented Switch */}
        <div
          role="tablist"
          aria-label="Audio input source"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-white/8 mb-6"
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
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'file'
                ? 'bg-[#1E2433] text-slate-100 border border-white/10'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileAudio className="w-3.5 h-3.5 text-[#E5A93C]" />
            Audio File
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
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'url'
                ? 'bg-[#1E2433] text-slate-100 border border-white/10'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 text-[#E5A93C]" />
            Audio URL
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
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'youtube'
                ? 'bg-[#1E2433] text-slate-100 border border-white/10'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Youtube className="w-3.5 h-3.5 text-[#E5A93C]" />
            YouTube Link
          </button>
        </div>

        {activeTab === 'file' ? (
          <div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) processAudioFile(file);
              }}
              onClick={() => !isLoading && fileInputRef.current?.click()}
              className={`rounded-lg border border-dashed transition-colors px-6 py-14 text-center cursor-pointer ${
                isDragging
                  ? 'border-[#E5A93C] bg-[#E5A93C]/5'
                  : 'border-white/15 bg-[#0B0E14]/60 hover:border-white/30'
              }`}
            >
              {isLoading ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="w-7 h-7 text-[#E5A93C] animate-spin" />
                  <p className="text-sm font-medium text-slate-200">{loadingLabel}</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-11 h-11 rounded-lg border border-white/10 bg-[#181D29] flex items-center justify-center">
                    <Upload className="w-5 h-5 text-[#E5A93C]" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-100">
                      Drop your song here, or click to browse
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      MP3, WAV, M4A, OGG, FLAC, or AAC · Up to 60 MB
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleUrlSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="song-url-input"
                className="block text-sm font-medium text-slate-200 mb-2"
              >
                {activeTab === 'youtube' ? 'YouTube or YouTube Music URL' : 'Direct Audio File URL'}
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
                  className="flex-1 px-4 py-2.5 rounded-lg border border-white/12 bg-[#0B0E14] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#E5A93C]"
                />
                <button
                  type="submit"
                  disabled={isLoading}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#E5A93C] text-[#0B0E14] text-sm font-semibold hover:bg-[#eab44f] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading
                    </>
                  ) : (
                    <>
                      Load Song
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-2">
                {activeTab === 'youtube'
                  ? 'Extracts the audio track server-side. If YouTube blocks automated cloud streaming for a specific video, you can upload the audio file directly.'
                  : 'Supports public direct links to MP3, WAV, M4A, OGG, or AAC files.'}
              </p>
            </div>

            {isLoading && (
              <div className="flex items-center gap-2.5 text-xs text-slate-300 pt-1">
                <Loader2 className="w-4 h-4 text-[#E5A93C] animate-spin" />
                <span>{loadingLabel}</span>
              </div>
            )}
          </form>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3.5 text-sm text-red-200"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-2.5 flex-1">
              {blockedVideoInfo && (
                <p className="text-xs font-semibold text-amber-200">
                  Detected track: {blockedVideoInfo.title}
                  {blockedVideoInfo.author ? ` · ${blockedVideoInfo.author}` : ''}
                </p>
              )}
              <p className="text-xs sm:text-sm leading-relaxed">{errorMsg}</p>
              {activeTab !== 'file' && (
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E5A93C] text-[#0B0E14] text-xs font-semibold hover:bg-[#eab44f] transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Choose Local Audio File
                  </button>
                  {activeTab === 'youtube' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('url');
                        setErrorMsg(null);
                        setBlockedVideoInfo(null);
                      }}
                      className="text-xs font-medium text-slate-200 hover:text-[#E5A93C] underline cursor-pointer"
                    >
                      Paste Direct Audio URL
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Pre-defaulted Studio Pipeline Note */}
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400 px-1">
        <span>30s standard ringtone length</span>
        <span aria-hidden="true">·</span>
        <span>Automatic 1.5s fade-in &amp; 2.0s fade-out</span>
        <span aria-hidden="true">·</span>
        <span>Automatic loudness normalization</span>
      </div>
    </section>
  );
};
