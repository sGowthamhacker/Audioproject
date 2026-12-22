import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import net from 'net';
import dns from 'dns/promises';
import crypto from 'crypto';
import ffmpegStaticPath from 'ffmpeg-static';
import { Mp3Encoder } from '@breezystack/lamejs';
import { Ytdl, chooseFormat, parseVideoId, Quality } from '@distube/ytdl-core';
import { GoogleGenAI } from '@google/genai';
import type {
  EnergyLevel,
  MoodId,
  RingtoneCandidate,
  SongAnalysisResult,
  SongSectionItem,
  TrackMetadata,
} from './src/types/ringtone.ts';
import {
  claimFirstRunAdminPassword,
  clearAllAnalyticsEvents,
  countActiveAdminSessions,
  createAdminDbSession,
  deleteAnalyticsEvent,
  flushAnalyticsBatch,
  getAdminAnalyticsSummary,
  getAdminAuthStatus,
  recordAnalyticsEvent,
  recordProviderQuotaSnapshot,
  recordProviderUsage,
  resetMonthCycleUsage,
  revokeAdminDbSession,
  startAnalyticsFlusher,
  updateAdminPassword,
  validateAdminDbSession,
  verifyAdminCredentials,
  type AnalyticsEventStatus,
  type AnalyticsEventType,
  type LimitCategory,
} from './src/server/analyticsStore.ts';
import {
  buildAdsTxt,
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildPublicMetaPayload,
  buildRobotsTxt,
  buildSitemapXml,
  buildWebManifest,
  injectSeoHeadTags,
  resolvePublicBaseUrl,
} from './src/server/siteMetadata.ts';
import { resolvePageMeta } from './src/data/pagesMeta.ts';
import {
  confirmSecurityChallenge,
  consumeBoundHumanToken,
  getIpBlockStatus,
  issueSecurityChallenge,
  recordAdminAuthFailure,
  verifyBoundHumanToken,
  type HumanVerifyScope,
} from './src/server/humanCaptcha.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_AUDIO_DOWNLOAD_BYTES = 45 * 1024 * 1024; // 45 MB limit
const VALID_MOODS = new Set<MoodId>([
  'sad',
  'happy',
  'motivational',
  'romantic',
  'mass',
  'energetic',
  'peaceful',
]);
const VALID_ENERGY = new Set<EnergyLevel>(['Low', 'Medium', 'High', 'Peak']);

const ytdl = new Ytdl();

function getFfmpegCandidates(): string[] {
  const candidates: string[] = [];
  const pushUnique = (bin?: string | null) => {
    const trimmed = typeof bin === 'string' ? bin.trim() : '';
    if (trimmed && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  const envBin = process.env.FFMPEG_PATH?.trim();
  if (envBin && fs.existsSync(envBin)) {
    pushUnique(envBin);
  }
  if (typeof ffmpegStaticPath === 'string' && fs.existsSync(ffmpegStaticPath)) {
    pushUnique(ffmpegStaticPath);
  }
  const bundledLocal = path.join(__dirname, 'node_modules', 'ffmpeg-static', 'ffmpeg');
  if (fs.existsSync(bundledLocal)) {
    pushUnique(bundledLocal);
  }
  const cwdLocal = path.resolve(process.cwd(), 'node_modules', 'ffmpeg-static', 'ffmpeg');
  if (fs.existsSync(cwdLocal)) {
    pushUnique(cwdLocal);
  }
  for (const sysPath of ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    if (fs.existsSync(sysPath)) {
      pushUnique(sysPath);
    }
  }
  pushUnique('ffmpeg');
  return candidates;
}

async function runFfmpegCommand(args: string[], timeoutMs = 30000): Promise<void> {
  const candidates = getFfmpegCandidates();
  let lastError: Error | null = null;

  for (const bin of candidates) {
    if (bin !== 'ffmpeg') {
      try {
        fs.chmodSync(bin, 0o755);
      } catch {
        // Ignore chmod errors on read-only mounts
      }
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn(bin, args);
        let stderr = '';
        const timer = setTimeout(() => {
          proc.kill('SIGKILL');
          reject(new Error('Audio processing timed out.'));
        }, timeoutMs);

        proc.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });
        proc.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
        proc.on('close', (code) => {
          clearTimeout(timer);
          if (code === 0) {
            resolve();
          } else {
            reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-240)}`));
          }
        });
      });
      return;
    } catch (err) {
      const nodeErr = err as NodeJS.ErrnoException;
      lastError = err instanceof Error ? err : new Error(String(err));
      if (nodeErr?.code === 'ENOENT' || nodeErr?.code === 'EACCES') {
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('Audio encoder binary is unavailable on this server.');
}

function encodeWavBufferToMp3Buffer(wavBuffer: Buffer, kbps = 320): Buffer {
  if (wavBuffer.length < 44 || wavBuffer.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Invalid WAV header for MP3 encoding.');
  }

  let offset = 12;
  let channels = 2;
  let sampleRate = 44100;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataLength = 0;

  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const chunkBodyStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkBodyStart + 16 <= wavBuffer.length) {
      channels = Math.max(1, Math.min(2, wavBuffer.readUInt16LE(chunkBodyStart + 2)));
      sampleRate = wavBuffer.readUInt32LE(chunkBodyStart + 4) || 44100;
      bitsPerSample = wavBuffer.readUInt16LE(chunkBodyStart + 14) || 16;
    } else if (chunkId === 'data') {
      dataOffset = chunkBodyStart;
      dataLength = Math.min(chunkSize, Math.max(0, wavBuffer.length - chunkBodyStart));
      break;
    }

    offset = chunkBodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataLength <= 0 || bitsPerSample !== 16) {
    throw new Error('Unsupported WAV sample layout for pure-JS MP3 fallback.');
  }

  const totalFrames = Math.floor(dataLength / (2 * channels));
  const left = new Int16Array(totalFrames);
  const right = channels > 1 ? new Int16Array(totalFrames) : undefined;

  let pos = dataOffset;
  for (let i = 0; i < totalFrames; i++) {
    left[i] = wavBuffer.readInt16LE(pos);
    pos += 2;
    if (right) {
      right[i] = wavBuffer.readInt16LE(pos);
      pos += 2;
    }
  }

  const encoder = new Mp3Encoder(channels, sampleRate, kbps);
  const chunks: Uint8Array[] = [];
  const blockSize = 1152;

  for (let i = 0; i < totalFrames; i += blockSize) {
    const end = Math.min(totalFrames, i + blockSize);
    const lChunk = left.subarray(i, end);
    const mp3buf = right
      ? encoder.encodeBuffer(lChunk, right.subarray(i, end))
      : encoder.encodeBuffer(lChunk);
    if (mp3buf.length > 0) {
      chunks.push(mp3buf);
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(flushed);
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
}

async function fetchYoutubeOembed(
  youtubeUrl: string
): Promise<{ title: string; author?: string; thumbnailUrl?: string } | null> {
  const startedAt = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeUrl)}&format=json`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) {
      recordProviderUsage({
        category: 'utility_api',
        itemKey: 'youtube_oembed',
        isFallback: true,
        success: false,
        latencyMs: Date.now() - startedAt,
      });
      return null;
    }
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    if (!data.title) {
      recordProviderUsage({
        category: 'utility_api',
        itemKey: 'youtube_oembed',
        isFallback: true,
        success: false,
        latencyMs: Date.now() - startedAt,
      });
      return null;
    }
    recordProviderUsage({
      category: 'utility_api',
      itemKey: 'youtube_oembed',
      isFallback: true,
      success: true,
      latencyMs: Date.now() - startedAt,
    });
    return {
      title: data.title,
      author: data.author_name,
      thumbnailUrl: data.thumbnail_url,
    };
  } catch {
    recordProviderUsage({
      category: 'utility_api',
      itemKey: 'youtube_oembed',
      isFallback: true,
      success: false,
      latencyMs: Date.now() - startedAt,
    });
    return null;
  }
}

async function tryInvidiousAudioFallback(
  videoId: string
): Promise<{
  buffer: Buffer;
  mimeType: string;
  title: string;
  author?: string;
  thumbnailUrl?: string;
} | null> {
  try {
    const listCtrl = new AbortController();
    const listTimer = setTimeout(() => listCtrl.abort(), 3500);
    const listRes = await fetch('https://api.invidious.io/instances.json', {
      signal: listCtrl.signal,
    });
    clearTimeout(listTimer);
    if (!listRes.ok) return null;

    const instances = (await listRes.json()) as Array<
      [string, { type?: string; api?: boolean; uri?: string }]
    >;
    const uris = instances
      .filter(([, meta]) => meta?.type === 'https' && meta?.uri)
      .map(([, meta]) => meta.uri as string)
      .slice(0, 4);

    for (const baseUri of uris) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4500);
        const vr = await fetch(`${baseUri}/api/v1/videos/${videoId}`, {
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!vr.ok) continue;

        const payload = (await vr.json()) as {
          title?: string;
          author?: string;
          videoThumbnails?: Array<{ url?: string; width?: number }>;
          adaptiveFormats?: Array<{ url?: string; type?: string; bitrate?: string }>;
        };
        const audioStreams = (payload.adaptiveFormats || [])
          .filter((f) => f.url && f.type?.startsWith('audio/'))
          .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));

        const chosen = audioStreams[0];
        if (!chosen?.url) continue;

        const audioCtrl = new AbortController();
        const audioTimer = setTimeout(() => audioCtrl.abort(), 20000);
        const audioRes = await fetch(chosen.url, { signal: audioCtrl.signal });
        clearTimeout(audioTimer);
        if (!audioRes.ok) continue;

        const arr = await audioRes.arrayBuffer();
        if (arr.byteLength === 0 || arr.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
          continue;
        }
        const bestThumb = (payload.videoThumbnails || [])
          .filter((t) => t.url)
          .sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url;

        return {
          buffer: Buffer.from(arr),
          mimeType: chosen.type?.split(';')[0] || 'audio/mp4',
          title: payload.title || 'YouTube Audio',
          author: payload.author,
          thumbnailUrl: bestThumb,
        };
      } catch {
        continue;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function parseNumericHeader(headers: Headers, names: string[]): number | null {
  for (const name of names) {
    const raw = headers.get(name);
    if (!raw) continue;
    const val = Number(raw.trim());
    if (Number.isFinite(val) && val >= 0) return val;
  }
  return null;
}

function captureRateLimitHeaders(
  category: LimitCategory,
  itemKey: string,
  headers: Headers
): void {
  const limit = parseNumericHeader(headers, [
    'x-ratelimit-requests-limit',
    'x-ratelimit-limit-requests',
    'x-ratelimit-limit',
    'ratelimit-limit',
  ]);
  if (limit === null || limit <= 0) return;

  const remaining = parseNumericHeader(headers, [
    'x-ratelimit-requests-remaining',
    'x-ratelimit-remaining-requests',
    'x-ratelimit-remaining',
    'ratelimit-remaining',
  ]);
  const resetSeconds = parseNumericHeader(headers, [
    'x-ratelimit-requests-reset',
    'x-ratelimit-reset-requests',
    'x-ratelimit-reset',
    'ratelimit-reset',
  ]);

  recordProviderQuotaSnapshot({
    category,
    itemKey,
    limit,
    remaining,
    resetSeconds,
  });
}

async function tryRapidApiYoutubeAudio(
  videoId: string
): Promise<{ buffer: Buffer; mimeType: string; title: string } | null> {
  const apiKey = process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) return null;

  const host = process.env.RAPIDAPI_HOST?.trim() || 'youtube-mp36.p.rapidapi.com';
  const endpoint = `https://${host}/dl?id=${encodeURIComponent(videoId)}`;

  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(endpoint, {
        method: 'GET',
        signal: ctrl.signal,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host,
        },
      });
      clearTimeout(timer);
      captureRateLimitHeaders('audio_api', 'rapidapi_primary', res.headers);

      if (!res.ok) {
        console.warn(`RapidAPI YouTube MP3 returned HTTP ${res.status}`);
        return null;
      }

      const data = (await res.json()) as {
        status?: string;
        link?: string;
        download_url?: string;
        mp3_url?: string;
        title?: string;
        msg?: string;
      };

      const status = (data.status || '').toLowerCase();
      const mp3Url = data.link || data.download_url || data.mp3_url;

      if ((status === 'processing' || status === 'converting') && !mp3Url) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }

      if (!mp3Url) {
        console.warn('RapidAPI YouTube MP3 did not return a download link:', data.msg || status);
        return null;
      }

      const audioCtrl = new AbortController();
      const audioTimer = setTimeout(() => audioCtrl.abort(), 25000);
      const audioRes = await fetch(mp3Url, { signal: audioCtrl.signal });
      clearTimeout(audioTimer);

      if (!audioRes.ok) return null;
      const arr = await audioRes.arrayBuffer();
      if (arr.byteLength === 0 || arr.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
        return null;
      }

      return {
        buffer: Buffer.from(arr),
        mimeType: audioRes.headers.get('content-type')?.split(';')[0] || 'audio/mpeg',
        title: data.title || 'YouTube Audio',
      };
    } catch (err) {
      console.warn('RapidAPI YouTube MP3 fetch error:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  return null;
}

async function tryRapidApiInfoDownloadFallback(
  youtubeUrl: string
): Promise<{ buffer: Buffer; mimeType: string; title: string } | null> {
  const apiKey =
    process.env.RAPIDAPI_FALLBACK1_KEY?.trim() || process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) return null;

  const host =
    process.env.RAPIDAPI_FALLBACK1_HOST?.trim() ||
    'youtube-info-download-api.p.rapidapi.com';
  try {
    const startCtrl = new AbortController();
    const startTimer = setTimeout(() => startCtrl.abort(), 12000);
    const startRes = await fetch(
      `https://${host}/ajax/download.php?format=mp3&url=${encodeURIComponent(youtubeUrl)}`,
      {
        method: 'GET',
        signal: startCtrl.signal,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host,
        },
      }
    );
    clearTimeout(startTimer);
    captureRateLimitHeaders('audio_api', 'rapidapi_fb1', startRes.headers);

    if (!startRes.ok) {
      console.warn(`RapidAPI Info-Download start returned HTTP ${startRes.status}`);
      return null;
    }

    const startData = (await startRes.json()) as {
      success?: boolean | number;
      id?: string;
      title?: string;
      info?: { title?: string };
      progress_url?: string;
      download_url?: string;
    };

    const title = startData.title || startData.info?.title || 'YouTube Audio';
    let downloadUrl = startData.download_url;

    if (!downloadUrl) {
      if (!startData.id && !startData.progress_url) return null;
      const pollUrl =
        startData.progress_url ||
        `https://${host}/ajax/progress.php?id=${encodeURIComponent(startData.id || '')}`;

      const isRapidPoll = pollUrl.includes(host);

      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise((r) => setTimeout(r, 1500));
        const pollCtrl = new AbortController();
        const pollTimer = setTimeout(() => pollCtrl.abort(), 10000);
        const pollRes = await fetch(pollUrl, {
          method: 'GET',
          signal: pollCtrl.signal,
          headers: isRapidPoll
            ? {
                'x-rapidapi-key': apiKey,
                'x-rapidapi-host': host,
              }
            : undefined,
        });
        clearTimeout(pollTimer);

        if (!pollRes.ok) continue;
        const pollData = (await pollRes.json()) as {
          success?: boolean | number;
          progress?: number;
          download_url?: string;
          text?: string;
        };

        if (pollData.download_url) {
          downloadUrl = pollData.download_url;
          break;
        }
        if (pollData.success === 0 || pollData.success === false) {
          return null;
        }
      }
    }

    if (!downloadUrl) return null;

    const audioCtrl = new AbortController();
    const audioTimer = setTimeout(() => audioCtrl.abort(), 25000);
    const audioRes = await fetch(downloadUrl, { signal: audioCtrl.signal });
    clearTimeout(audioTimer);

    if (!audioRes.ok) return null;
    const arr = await audioRes.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
      return null;
    }

    return {
      buffer: Buffer.from(arr),
      mimeType: audioRes.headers.get('content-type')?.split(';')[0] || 'audio/mpeg',
      title,
    };
  } catch (err) {
    console.warn(
      'RapidAPI Info-Download fallback error:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

async function tryRapidApiMp3Fallback2(
  youtubeUrl: string
): Promise<{ buffer: Buffer; mimeType: string; title: string } | null> {
  const apiKey =
    process.env.RAPIDAPI_FALLBACK2_KEY?.trim() || process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) return null;

  const host =
    process.env.RAPIDAPI_FALLBACK2_HOST?.trim() || 'youtube-mp310.p.rapidapi.com';

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(
      `https://${host}/download/mp3?url=${encodeURIComponent(youtubeUrl)}`,
      {
        method: 'GET',
        signal: ctrl.signal,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host,
        },
      }
    );
    clearTimeout(timer);
    captureRateLimitHeaders('audio_api', 'rapidapi_fb2', res.headers);

    if (!res.ok) {
      console.warn(`RapidAPI Fallback 2 returned HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      downloadUrl?: string;
      download_url?: string;
      link?: string;
      url?: string;
      title?: string;
    };

    const mp3Url = data.downloadUrl || data.download_url || data.link || data.url;
    if (!mp3Url) return null;

    const audioCtrl = new AbortController();
    const audioTimer = setTimeout(() => audioCtrl.abort(), 25000);
    const audioRes = await fetch(mp3Url, { signal: audioCtrl.signal });
    clearTimeout(audioTimer);

    if (!audioRes.ok) return null;
    const arr = await audioRes.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
      return null;
    }

    return {
      buffer: Buffer.from(arr),
      mimeType: audioRes.headers.get('content-type')?.split(';')[0] || 'audio/mpeg',
      title: data.title || 'YouTube Audio',
    };
  } catch (err) {
    console.warn(
      'RapidAPI Fallback 2 error:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

async function tryRapidApiMp3Fallback3(
  youtubeUrl: string
): Promise<{ buffer: Buffer; mimeType: string; title: string } | null> {
  const apiKey =
    process.env.RAPIDAPI_FALLBACK3_KEY?.trim() || process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) return null;

  const host =
    process.env.RAPIDAPI_FALLBACK3_HOST?.trim() || 'youtube-to-mp3-api.p.rapidapi.com';

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(
      `https://${host}/mp3?url=${encodeURIComponent(youtubeUrl)}`,
      {
        method: 'GET',
        signal: ctrl.signal,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host,
        },
      }
    );
    clearTimeout(timer);
    captureRateLimitHeaders('audio_api', 'rapidapi_fb3', res.headers);

    if (!res.ok) {
      console.warn(`RapidAPI Fallback 3 returned HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      link?: string;
      downloadUrl?: string;
      download_url?: string;
      mp3_url?: string;
      url?: string;
      title?: string;
    };

    const mp3Url =
      data.link || data.downloadUrl || data.download_url || data.mp3_url || data.url;
    if (!mp3Url) return null;

    const audioCtrl = new AbortController();
    const audioTimer = setTimeout(() => audioCtrl.abort(), 25000);
    const audioRes = await fetch(mp3Url, { signal: audioCtrl.signal });
    clearTimeout(audioTimer);

    if (!audioRes.ok) return null;
    const arr = await audioRes.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
      return null;
    }

    return {
      buffer: Buffer.from(arr),
      mimeType: audioRes.headers.get('content-type')?.split(';')[0] || 'audio/mpeg',
      title: data.title || 'YouTube Audio',
    };
  } catch (err) {
    console.warn(
      'RapidAPI Fallback 3 error:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

async function tryRapidApiMediaDownloaderFallback4(
  videoId: string
): Promise<{ buffer: Buffer; mimeType: string; title: string } | null> {
  const apiKey =
    process.env.RAPIDAPI_FALLBACK4_KEY?.trim() || process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) return null;

  const host =
    process.env.RAPIDAPI_FALLBACK4_HOST?.trim() ||
    'youtube-media-downloader.p.rapidapi.com';

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(
      `https://${host}/v2/video/details?videoId=${encodeURIComponent(videoId)}&urlAccess=normal&videos=auto&audios=auto`,
      {
        method: 'GET',
        signal: ctrl.signal,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host,
        },
      }
    );
    clearTimeout(timer);
    captureRateLimitHeaders('audio_api', 'rapidapi_fb4', res.headers);

    if (!res.ok) {
      console.warn(`RapidAPI Fallback 4 returned HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      title?: string;
      link?: string;
      downloadUrl?: string;
      download_url?: string;
      audios?: {
        items?: Array<{
          url?: string;
          mimeType?: string;
          extension?: string;
          size?: number;
        }>;
      };
    };

    const audioItems = (data.audios?.items || []).filter(
      (item) => item.url && (!item.size || item.size <= MAX_AUDIO_DOWNLOAD_BYTES)
    );
    const preferredAudio =
      audioItems.find(
        (item) =>
          item.extension === 'm4a' ||
          item.extension === 'mp4' ||
          item.mimeType?.includes('mp4')
      ) || audioItems[0];

    const audioUrl =
      preferredAudio?.url || data.link || data.downloadUrl || data.download_url;
    if (!audioUrl) return null;

    const audioCtrl = new AbortController();
    const audioTimer = setTimeout(() => audioCtrl.abort(), 25000);
    const audioRes = await fetch(audioUrl, { signal: audioCtrl.signal });
    clearTimeout(audioTimer);

    if (!audioRes.ok) return null;
    const arr = await audioRes.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
      return null;
    }

    return {
      buffer: Buffer.from(arr),
      mimeType:
        audioRes.headers.get('content-type')?.split(';')[0] ||
        preferredAudio?.mimeType?.split(';')[0] ||
        'audio/mp4',
      title: data.title || 'YouTube Audio',
    };
  } catch (err) {
    console.warn(
      'RapidAPI Fallback 4 error:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

async function tryRapidApiYtApiFallback5(
  videoId: string
): Promise<{ buffer: Buffer; mimeType: string; title: string } | null> {
  const apiKey =
    process.env.RAPIDAPI_FALLBACK5_KEY?.trim() || process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) return null;

  const host =
    process.env.RAPIDAPI_FALLBACK5_HOST?.trim() || 'yt-api.p.rapidapi.com';

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(
      `https://${host}/dl?id=${encodeURIComponent(videoId)}`,
      {
        method: 'GET',
        signal: ctrl.signal,
        headers: {
          'x-rapidapi-key': apiKey,
          'x-rapidapi-host': host,
        },
      }
    );
    clearTimeout(timer);
    captureRateLimitHeaders('audio_api', 'rapidapi_fb5', res.headers);

    if (!res.ok) {
      console.warn(`RapidAPI Fallback 5 returned HTTP ${res.status}`);
      return null;
    }

    const data = (await res.json()) as {
      title?: string;
      link?: string;
      downloadUrl?: string;
      download_url?: string;
      url?: string;
      adaptiveFormats?: Array<{
        url?: string;
        mimeType?: string;
        bitrate?: number;
        contentLength?: string | number;
      }>;
    };

    const audioFormats = (data.adaptiveFormats || [])
      .filter((f) => {
        if (!f.url || !f.mimeType?.startsWith('audio/')) return false;
        const len = Number(f.contentLength || 0);
        return !len || len <= MAX_AUDIO_DOWNLOAD_BYTES;
      })
      .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));

    const preferredAudio =
      audioFormats.find((f) => f.mimeType?.includes('audio/mp4')) || audioFormats[0];

    const audioUrl =
      preferredAudio?.url || data.link || data.downloadUrl || data.download_url || data.url;
    if (!audioUrl) return null;

    const audioCtrl = new AbortController();
    const audioTimer = setTimeout(() => audioCtrl.abort(), 25000);
    const audioRes = await fetch(audioUrl, { signal: audioCtrl.signal });
    clearTimeout(audioTimer);

    if (!audioRes.ok) return null;
    const arr = await audioRes.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
      return null;
    }

    return {
      buffer: Buffer.from(arr),
      mimeType:
        audioRes.headers.get('content-type')?.split(';')[0] ||
        preferredAudio?.mimeType?.split(';')[0] ||
        'audio/mp4',
      title: data.title || 'YouTube Audio',
    };
  } catch (err) {
    console.warn(
      'RapidAPI Fallback 5 error:',
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const analysisCache = new Map<string, SongAnalysisResult>();
const geminiDailyCooldownUntil = new Map<string, number>();
let openRouterAudioCooldownUntil = 0;

interface AnalysisJobState {
  id: string;
  status: 'processing' | 'completed' | 'failed';
  stage: string;
  createdAt: number;
  result?: SongAnalysisResult;
  error?: string;
  httpStatus?: number;
}

const analysisJobs = new Map<string, AnalysisJobState>();

function pruneOldAnalysisJobs() {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [id, job] of analysisJobs.entries()) {
    if (job.createdAt < cutoff) {
      analysisJobs.delete(id);
    }
  }
}

interface AcousticWindow {
  t0: number;
  t1: number;
  energy: number;
  beatPunch: number;
  brightness: number;
}

function sanitizeAcousticTimeline(raw: unknown): AcousticWindow[] {
  if (!Array.isArray(raw)) return [];
  const clean: AcousticWindow[] = [];
  for (const item of raw.slice(0, 64)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const t0 = Number(obj.t0);
    const t1 = Number(obj.t1);
    const energy = Number(obj.energy);
    const beatPunch = Number(obj.beatPunch);
    const brightness = Number(obj.brightness);
    if (
      Number.isFinite(t0) &&
      Number.isFinite(t1) &&
      t1 > t0 &&
      Number.isFinite(energy) &&
      Number.isFinite(beatPunch) &&
      Number.isFinite(brightness)
    ) {
      clean.push({
        t0: Number(t0.toFixed(1)),
        t1: Number(t1.toFixed(1)),
        energy: Math.max(0, Math.min(100, Math.round(energy))),
        beatPunch: Math.max(0, Math.min(100, Math.round(beatPunch))),
        brightness: Math.max(0, Math.min(100, Math.round(brightness))),
      });
    }
  }
  return clean;
}

function mapAnalysisError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : 'Failed to analyze song.';
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    console.warn('Analyze song auth error:', msg);
    return {
      status: 403,
      message: 'Audio analysis API authentication failed. Please check your configured API key.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|rate limit|quota/i.test(msg)) {
    console.warn('Analyze song rate limit:', msg);
    return {
      status: 429,
      message: 'Analysis capacity limit reached. Please wait a moment and try again.',
    };
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
    console.warn('Analyze song high demand:', msg);
    return {
      status: 503,
      message: 'Audio analysis service is busy right now. Please try again in a few seconds.',
    };
  }
  console.error('Analyze song error:', msg);
  return { status: 500, message: 'Failed to analyze song. Please try again.' };
}

function parseJsonFromLlmText(rawText: string): Partial<SongAnalysisResult> {
  const trimmed = rawText.trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const firstBrace = stripped.indexOf('{');
  const lastBrace = stripped.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? stripped.slice(firstBrace, lastBrace + 1)
      : stripped;
  return JSON.parse(jsonSlice) as Partial<SongAnalysisResult>;
}

async function ensureOpenRouterAudioPayload(
  audioBase64: string,
  mimeType: string
): Promise<{ data: string; format: 'wav' | 'mp3' }> {
  const lower = mimeType.toLowerCase();
  if (lower.includes('wav')) {
    return { data: audioBase64, format: 'wav' };
  }
  if (lower.includes('mpeg') || lower.includes('mp3')) {
    return { data: audioBase64, format: 'mp3' };
  }

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'or-audio-'));
  const ext = lower.includes('ogg')
    ? 'ogg'
    : lower.includes('webm')
      ? 'webm'
      : lower.includes('mp4') || lower.includes('m4a')
        ? 'm4a'
        : lower.includes('wav')
          ? 'wav'
          : 'audio';
  const inputPath = path.join(tmpDir, `input.${ext}`);
  const outputPath = path.join(tmpDir, 'output.mp3');

  try {
    const rawBuf = Buffer.from(audioBase64, 'base64');
    if (ext === 'wav') {
      try {
        const mp3Buf = encodeWavBufferToMp3Buffer(rawBuf, 64);
        return { data: mp3Buf.toString('base64'), format: 'mp3' };
      } catch {
        // Fall through to ffmpeg if WAV is non-PCM
      }
    }
    await fs.promises.writeFile(inputPath, rawBuf);
    await runFfmpegCommand([
      '-y',
      '-i',
      inputPath,
      '-ar',
      '16000',
      '-ac',
      '1',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '64k',
      outputPath,
    ]);
    const mp3Buf = await fs.promises.readFile(outputPath);
    return { data: mp3Buf.toString('base64'), format: 'mp3' };
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

const OPENROUTER_SCHEMA_INSTRUCTIONS = `
Return strictly a single valid JSON object (no markdown fences, no commentary outside JSON) matching this exact structure:
{
  "songTitleGuess": string,
  "detectedLanguage": string,
  "estimatedBpm": number,
  "musicalKeyFeel": string,
  "overallSummary": string,
  "topCandidates": [
    {
      "id": string,
      "title": string,
      "sectionType": string,
      "startSec": number,
      "endSec": number,
      "matchedMoods": ["sad" | "happy" | "motivational" | "romantic" | "mass" | "energetic" | "peaceful"],
      "energyLevel": "Low" | "Medium" | "High" | "Peak",
      "lyricSnippet": string,
      "reason": string
    }
  ],
  "allSections": [
    {
      "id": string,
      "sectionName": string,
      "sectionStartSec": number,
      "sectionEndSec": number,
      "ringtoneStartSec": number,
      "ringtoneEndSec": number,
      "primaryMood": "sad" | "happy" | "motivational" | "romantic" | "mass" | "energetic" | "peaceful",
      "moods": ["sad" | "happy" | "motivational" | "romantic" | "mass" | "energetic" | "peaceful"],
      "energyLevel": "Low" | "Medium" | "High" | "Peak",
      "musicalCue": string,
      "lyricSnippet": string
    }
  ]
}`.trim();

const DEFAULT_OPENROUTER_FREE_MODELS = [
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-lightning:free',
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'openrouter/free',
] as const;

function hasUsableAnalysisStructure(parsed: Partial<SongAnalysisResult> | null): parsed is Partial<SongAnalysisResult> {
  if (!parsed || typeof parsed !== 'object') return false;
  const hasCandidates = Array.isArray(parsed.topCandidates) && parsed.topCandidates.length > 0;
  const hasSections = Array.isArray(parsed.allSections) && parsed.allSections.length > 0;
  return hasCandidates || hasSections;
}

function extractOpenRouterMessageText(payload: {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
}): string {
  const rawContent = payload.choices?.[0]?.message?.content;
  if (Array.isArray(rawContent)) {
    return rawContent
      .map((part) => (part?.type === 'text' ? part.text || '' : ''))
      .join('');
  }
  return typeof rawContent === 'string' ? rawContent : '';
}

async function tryOpenRouterMoodAnalysisFallback1(params: {
  audioBase64: string;
  mimeType: string;
  prompt: string;
}): Promise<{ parsed: Partial<SongAnalysisResult> | null; creditGate402?: boolean }> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return { parsed: null };

  const model =
    process.env.OPENROUTER_FALLBACK1_MODEL?.trim() ||
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free';

  const audioPayload = await ensureOpenRouterAudioPayload(
    params.audioBase64,
    params.mimeType
  );

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 75000);
  const startedAt = Date.now();
  try {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'https://ringtone-studio.app',
        'X-Title': 'Ringtone Studio',
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are an expert music producer, lyric analyst, and ringtone mastering engineer. Always ground timestamps strictly within the actual audio duration provided and output only valid JSON.',
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: `${params.prompt}\n\n${OPENROUTER_SCHEMA_INSTRUCTIONS}`,
              },
              {
                type: 'input_audio',
                input_audio: {
                  data: audioPayload.data,
                  format: audioPayload.format,
                },
              },
            ],
          },
        ],
      }),
    });
    clearTimeout(timer);
    captureRateLimitHeaders('ai_model', 'openrouter_audio', res.headers);

    if (!res.ok) {
      recordProviderUsage({
        category: 'ai_model',
        itemKey: 'openrouter_audio',
        displayLabel: 'OpenRouter Audio (Omni 30B)',
        isFallback: true,
        success: false,
        latencyMs: Date.now() - startedAt,
      });
      if (res.status === 402) {
        openRouterAudioCooldownUntil = Date.now() + 10 * 60_000;
        console.log(
          'OpenRouter audio skipped: $0.50+ balance required for raw audio; using text-capable :free fallback'
        );
        return { parsed: null, creditGate402: true };
      }
      const errBody = await res.text().catch(() => '');
      console.log(`OpenRouter Fallback 1 skipped (HTTP ${res.status}): ${errBody.slice(0, 180)}`);
      return { parsed: null };
    }

    const payload = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
        };
      }>;
    };

    const text = extractOpenRouterMessageText(payload);
    if (!text.trim()) {
      recordProviderUsage({
        category: 'ai_model',
        itemKey: 'openrouter_audio',
        displayLabel: 'OpenRouter Audio (Omni 30B)',
        isFallback: true,
        success: false,
        latencyMs: Date.now() - startedAt,
      });
      console.log('OpenRouter Fallback 1 returned empty content; trying next model.');
      return { parsed: null };
    }

    const parsed = parseJsonFromLlmText(text);
    const usable = hasUsableAnalysisStructure(parsed);
    recordProviderUsage({
      category: 'ai_model',
      itemKey: 'openrouter_audio',
      displayLabel: 'OpenRouter Audio (Omni 30B)',
      isFallback: true,
      success: usable,
      latencyMs: Date.now() - startedAt,
    });
    return { parsed: usable ? parsed : null };
  } catch (err) {
    recordProviderUsage({
      category: 'ai_model',
      itemKey: 'openrouter_audio',
      displayLabel: 'OpenRouter Audio (Omni 30B)',
      isFallback: true,
      success: false,
      latencyMs: Date.now() - startedAt,
    });
    console.log(
      'OpenRouter Fallback 1 skipped:',
      err instanceof Error ? err.message : err
    );
    return { parsed: null };
  } finally {
    clearTimeout(timer);
  }
}

async function tryOpenRouterAcousticFallback(params: {
  trackTitle: string;
  durationSec: number;
  selectedMoods: MoodId[];
  acousticTimeline: AcousticWindow[];
  onStage?: (stage: string) => void;
}): Promise<Partial<SongAnalysisResult> | null> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey || params.acousticTimeline.length === 0) return null;

  const configuredModels = process.env.OPENROUTER_FREE_MODELS
    ? process.env.OPENROUTER_FREE_MODELS.split(',')
        .map((m) => m.trim())
        .filter(Boolean)
    : [];
  const freeModels =
    configuredModels.length > 0 ? configuredModels : [...DEFAULT_OPENROUTER_FREE_MODELS];

  const targetWindow = Math.min(30, params.durationSec);
  const timelineRows = params.acousticTimeline
    .map(
      (w) =>
        `${w.t0.toFixed(1)}s-${w.t1.toFixed(1)}s | energy:${w.energy}/100 | beatPunch:${w.beatPunch}/100 | brightness:${w.brightness}/100`
    )
    .join('\n');

  const acousticPrompt = `
Analyze the measured acoustic profile of "${params.trackTitle}" (exact duration: ${params.durationSec.toFixed(1)}s).
Target mood(s) requested by user: ${params.selectedMoods.join(', ')}.

Below is the real measured DSP timeline extracted from the decoded audio waveform (0-100 scale):
- energy: normalized RMS loudness (low = quiet/calm/intimate, high/peak = chorus/drop/climax)
- beatPunch: percussive onset / transient intensity (high = strong rhythm/mass/energetic beat)
- brightness: spectral high-frequency/vocal presence vs warm sub-bass

Measured Acoustic Timeline:
${timelineRows}

Tasks:
- Interpret how energy, beatPunch, and brightness rise, peak, and drop across the track to identify distinct musical sections (Intro, Verse, Pre-Chorus, Chorus/Drop, Bridge, Climax, Outro).
- Select the TOP 3 non-overlapping ${targetWindow.toFixed(1)}-second ringtone windows (0 <= startSec < endSec <= ${params.durationSec.toFixed(1)}) that best match the user's selected mood(s): ${params.selectedMoods.join(', ')}.
  - For "mass", "energetic", or "motivational", favor strong beatPunch/energy surges and memorable peak hooks.
  - For "sad" or "peaceful", favor gentler energy, warm lower brightness, or emotional lyrical/melodic build sections.
  - For "happy" or "romantic", favor bright, balanced rhythmic grooves and uplifting chorus peaks.
- Map ALL structural sections across 0.0s to ${params.durationSec.toFixed(1)}s in "allSections" with accurate primaryMood, moods, energyLevel, musicalCue referencing the real dynamics, and a concise lyricSnippet / melodic description (note clearly when describing instrumental dynamics).

${OPENROUTER_SCHEMA_INSTRUCTIONS}
`.trim();

  for (let i = 0; i < freeModels.length; i++) {
    const model = freeModels[i];
    params.onStage?.('Analyzing track dynamics...');

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    const modelStart = Date.now();
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'https://ringtone-studio.app',
          'X-Title': 'Ringtone Studio',
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          messages: [
            {
              role: 'system',
              content:
                'You are an expert music producer and ringtone mastering engineer. Ground every timestamp strictly inside the measured acoustic timeline and output only valid JSON.',
            },
            {
              role: 'user',
              content: acousticPrompt,
            },
          ],
        }),
      });
      clearTimeout(timer);
      captureRateLimitHeaders('ai_model', 'openrouter_text', res.headers);

      if (!res.ok) {
        recordProviderUsage({
          category: 'ai_model',
          itemKey: 'openrouter_text',
          displayLabel: 'OpenRouter Acoustic (:free)',
          isFallback: true,
          success: false,
          latencyMs: Date.now() - modelStart,
        });
        const errBody = await res.text().catch(() => '');
        console.log(
          `OpenRouter free model ${model} skipped (HTTP ${res.status}): ${errBody.slice(0, 140)}`
        );
        continue;
      }

      const payload = (await res.json()) as {
        choices?: Array<{
          message?: {
            content?: string | Array<{ type?: string; text?: string }>;
          };
        }>;
      };

      const text = extractOpenRouterMessageText(payload);
      if (!text.trim()) {
        recordProviderUsage({
          category: 'ai_model',
          itemKey: 'openrouter_text',
          displayLabel: 'OpenRouter Acoustic (:free)',
          isFallback: true,
          success: false,
          latencyMs: Date.now() - modelStart,
        });
        console.log(`OpenRouter free model ${model} returned empty content; trying next.`);
        continue;
      }

      const parsed = parseJsonFromLlmText(text);
      if (hasUsableAnalysisStructure(parsed)) {
        const elapsed = Date.now() - modelStart;
        recordProviderUsage({
          category: 'ai_model',
          itemKey: 'openrouter_text',
          displayLabel: 'OpenRouter Acoustic (:free)',
          isFallback: true,
          success: true,
          latencyMs: elapsed,
        });
        recordProviderUsage({
          category: 'ai_model',
          itemKey: model,
          displayLabel: `OpenRouter · ${model.split('/').pop() || model}`,
          isFallback: true,
          success: true,
          latencyMs: elapsed,
        });
        return parsed;
      }
      recordProviderUsage({
        category: 'ai_model',
        itemKey: 'openrouter_text',
        displayLabel: 'OpenRouter Acoustic (:free)',
        isFallback: true,
        success: false,
        latencyMs: Date.now() - modelStart,
      });
      console.log(`OpenRouter free model ${model} returned incomplete JSON; trying next.`);
    } catch (err) {
      recordProviderUsage({
        category: 'ai_model',
        itemKey: 'openrouter_text',
        displayLabel: 'OpenRouter Acoustic (:free)',
        isFallback: true,
        success: false,
        latencyMs: Date.now() - modelStart,
      });
      console.log(
        `OpenRouter free model ${model} skipped:`,
        err instanceof Error ? err.message : err
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    return (
      normalized === '::1' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe80')
    );
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid http or https URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are supported.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.local')) {
    throw new Error('Local network addresses are not permitted.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Private IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length || records.some((r) => isPrivateIp(r.address))) {
    throw new Error('URL resolves to a restricted network address.');
  }

  return parsed;
}

function isYoutubeUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'youtu.be' ||
      host.endsWith('.youtu.be') ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com')
    );
  } catch {
    return false;
  }
}

function inferTitleFromUrl(parsed: URL): string {
  const segment = parsed.pathname.split('/').filter(Boolean).pop() || 'Audio Track';
  const cleaned = decodeURIComponent(segment).replace(/\.[a-z0-9]{2,5}$/i, '');
  return cleaned.replace(/[-_]+/g, ' ').trim() || 'Audio Track';
}

function normalizeWindow(
  startRaw: number,
  endRaw: number,
  trackDuration: number,
  targetWindow = 30
): { startSec: number; endSec: number } {
  const safeDuration = Math.max(1, trackDuration);
  const effectiveSpan = Math.min(targetWindow, safeDuration);

  let start = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
  let end = Number.isFinite(endRaw) ? endRaw : start + effectiveSpan;

  if (end <= start || Math.abs(end - start - effectiveSpan) > 0.5) {
    end = start + effectiveSpan;
  }

  if (end > safeDuration) {
    end = safeDuration;
    start = Math.max(0, safeDuration - effectiveSpan);
  }

  return {
    startSec: Number(start.toFixed(1)),
    endSec: Number(end.toFixed(1)),
  };
}

function sanitizeMoods(list: unknown, fallback: MoodId[] = ['motivational']): MoodId[] {
  if (!Array.isArray(list)) return fallback;
  const filtered = list
    .map((m) => String(m).toLowerCase().trim() as MoodId)
    .filter((m) => VALID_MOODS.has(m));
  return filtered.length > 0 ? Array.from(new Set(filtered)) : fallback;
}

function sanitizeEnergy(value: unknown): EnergyLevel {
  const raw = String(value || '').trim();
  for (const level of VALID_ENERGY) {
    if (level.toLowerCase() === raw.toLowerCase()) {
      return level;
    }
  }
  return 'Medium';
}

const trackMetadataCache = new Map<
  string,
  { metadata: TrackMetadata; createdAt: number }
>();

function storeTrackMetadata(metadata: TrackMetadata): string {
  const cutoff = Date.now() - 20 * 60_000;
  for (const [key, entry] of trackMetadataCache.entries()) {
    if (entry.createdAt < cutoff) {
      trackMetadataCache.delete(key);
    }
  }
  const id = crypto.randomUUID();
  trackMetadataCache.set(id, { metadata, createdAt: Date.now() });
  return id;
}

function pickTagValue(
  tags: Record<string, string> | undefined,
  keys: string[]
): string | undefined {
  if (!tags) return undefined;
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(tags)) {
    if (typeof v === 'string' && v.trim()) {
      lowerMap.set(k.toLowerCase(), v.trim());
    }
  }
  for (const key of keys) {
    const found = lowerMap.get(key.toLowerCase());
    if (found) return found;
  }
  return undefined;
}

function extFromAudioHint(mimeType?: string, fileName?: string): string {
  if (fileName) {
    const match = fileName.match(/\.([a-z0-9]{2,5})$/i);
    if (match) return match[1].toLowerCase();
  }
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('flac')) return 'flac';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('webm')) return 'webm';
  return 'audio';
}

function normalizeTrackSearchQuery(rawTitle: string, artist?: string): string {
  const cleanedTitle = rawTitle
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:official|lyrics?|audio|video|hd|4k|320kbps|128kbps|full\s*song)[^)]*\)/gi, ' ')
    .replace(/\b(?:masstamilan|isaimini|starmusiq|pagalworld|songs?pk|mp3|320kbps|128kbps)\b/gi, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanedTitle) return '';
  return artist ? `${cleanedTitle} ${artist}`.trim() : cleanedTitle;
}

async function fetchImageAsDataUrl(imageUrl: string): Promise<string | undefined> {
  if (!imageUrl) return undefined;
  try {
    const parsed = await assertSafeExternalUrl(imageUrl);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(parsed.toString(), {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'RingtoneStudio/1.0' },
    });
    clearTimeout(timer);
    if (!res.ok) return undefined;

    const ctype = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!ctype.startsWith('image/')) return undefined;
    const arr = await res.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > 3 * 1024 * 1024) return undefined;
    return `data:${ctype};base64,${Buffer.from(arr).toString('base64')}`;
  } catch {
    return undefined;
  }
}

async function lookupItunesTrackMetadata(
  rawTitle: string,
  artist?: string
): Promise<Partial<TrackMetadata> | null> {
  const query = normalizeTrackSearchQuery(rawTitle, artist);
  if (!query || query.length < 2) return null;
  const startedAt = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3200);
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=1`,
      {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'RingtoneStudio/1.0' },
      }
    );
    clearTimeout(timer);
    if (!res.ok) {
      recordProviderUsage({
        category: 'utility_api',
        itemKey: 'itunes_artwork',
        isFallback: false,
        success: false,
        latencyMs: Date.now() - startedAt,
      });
      return null;
    }

    const data = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        primaryGenreName?: string;
        releaseDate?: string;
        artworkUrl100?: string;
      }>;
    };
    const hit = data.results?.[0];
    recordProviderUsage({
      category: 'utility_api',
      itemKey: 'itunes_artwork',
      isFallback: false,
      success: Boolean(hit),
      latencyMs: Date.now() - startedAt,
    });
    if (!hit) return null;

    const hiResUrl = hit.artworkUrl100
      ? hit.artworkUrl100.replace(/\/100x100bb\.(jpg|png|webp)$/i, '/600x600bb.$1')
      : undefined;
    const artworkDataUrl = hiResUrl ? await fetchImageAsDataUrl(hiResUrl) : undefined;

    return {
      title: hit.trackName?.trim() || undefined,
      artist: hit.artistName?.trim() || undefined,
      album: hit.collectionName?.trim() || undefined,
      genre: hit.primaryGenreName?.trim() || undefined,
      year: hit.releaseDate ? hit.releaseDate.slice(0, 4) : undefined,
      artworkDataUrl,
    };
  } catch {
    recordProviderUsage({
      category: 'utility_api',
      itemKey: 'itunes_artwork',
      isFallback: false,
      success: false,
      latencyMs: Date.now() - startedAt,
    });
    return null;
  }
}

async function extractEmbeddedAudioInfo(
  buffer: Buffer,
  ext: string
): Promise<TrackMetadata> {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'meta-'));
  const inputPath = path.join(tmpDir, `input.${ext}`);
  const coverPath = path.join(tmpDir, 'cover.jpg');

  try {
    await fs.promises.writeFile(inputPath, buffer);

    const probeJson = await new Promise<string>((resolve) => {
      const proc = spawn('ffprobe', [
        '-v',
        'quiet',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        inputPath,
      ]);
      const timer = setTimeout(() => proc.kill('SIGKILL'), 5000);
      let out = '';
      proc.stdout.on('data', (chunk) => {
        out += chunk.toString();
      });
      proc.on('error', () => {
        clearTimeout(timer);
        resolve('');
      });
      proc.on('close', () => {
        clearTimeout(timer);
        resolve(out);
      });
    });

    const parsed = probeJson
      ? (JSON.parse(probeJson) as {
          format?: {
            bit_rate?: string;
            format_name?: string;
            tags?: Record<string, string>;
          };
          streams?: Array<{
            codec_type?: string;
            codec_name?: string;
            bit_rate?: string;
            tags?: Record<string, string>;
          }>;
        })
      : {};

    const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
    const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
    const mergedTags: Record<string, string> = {
      ...(audioStream?.tags || {}),
      ...(parsed.format?.tags || {}),
    };

    const rawYear = pickTagValue(mergedTags, ['date', 'year', 'tdrc', 'tyer']);
    const yearMatch = rawYear?.match(/\b(19|20)\d{2}\b/);
    const bitRateRaw = Number(audioStream?.bit_rate || parsed.format?.bit_rate || 0);

    let artworkDataUrl: string | undefined;
    if (videoStream) {
      let extractedOk = false;
      try {
        await runFfmpegCommand(
          [
            '-y',
            '-i',
            inputPath,
            '-map',
            '0:v:0',
            '-frames:v',
            '1',
            '-c:v',
            'mjpeg',
            '-q:v',
            '3',
            coverPath,
          ],
          5000
        );
        extractedOk = true;
      } catch {
        extractedOk = false;
      }

      if (extractedOk) {
        const imgBuf = await fs.promises.readFile(coverPath).catch(() => null);
        if (imgBuf && imgBuf.length > 0 && imgBuf.length <= 3 * 1024 * 1024) {
          artworkDataUrl = `data:image/jpeg;base64,${imgBuf.toString('base64')}`;
        }
      }
    }

    const codecRaw = audioStream?.codec_name?.toUpperCase();
    const codec =
      codecRaw?.startsWith('PCM_')
        ? 'WAV'
        : codecRaw === 'MP3'
          ? 'MP3'
          : codecRaw === 'AAC'
            ? 'AAC'
            : codecRaw;

    return {
      title: pickTagValue(mergedTags, ['title', 'tit2']),
      artist: pickTagValue(mergedTags, ['artist', 'album_artist', 'tpe1', 'composer', 'author']),
      album: pickTagValue(mergedTags, ['album', 'talb']),
      year: yearMatch ? yearMatch[0] : rawYear,
      genre: pickTagValue(mergedTags, ['genre', 'tcon']),
      codec,
      bitrateKbps:
        Number.isFinite(bitRateRaw) && bitRateRaw > 0
          ? Math.round(bitRateRaw / 1000)
          : undefined,
      artworkDataUrl,
    };
  } catch {
    return {};
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function extractRichAudioMetadata(params: {
  buffer?: Buffer;
  mimeType?: string;
  fileName?: string;
  fileSizeBytes?: number;
  fallbackTitle: string;
  youtubeUrl?: string;
  youtubeVideoId?: string;
  knownArtist?: string;
  knownArtworkUrl?: string;
}): Promise<TrackMetadata> {
  const ext = extFromAudioHint(params.mimeType, params.fileName);
  const embedded = params.buffer
    ? await extractEmbeddedAudioInfo(params.buffer, ext)
    : {};

  let artworkDataUrl = embedded.artworkDataUrl;
  let artist = embedded.artist || params.knownArtist;
  let album = embedded.album;
  let year = embedded.year;
  let genre = embedded.genre;
  let title = embedded.title || params.fallbackTitle;

  if (!artworkDataUrl && params.knownArtworkUrl) {
    artworkDataUrl = await fetchImageAsDataUrl(params.knownArtworkUrl);
  }

  if (params.youtubeUrl && (!artworkDataUrl || !artist)) {
    const oembed = await fetchYoutubeOembed(params.youtubeUrl);
    if (oembed) {
      if (!artist && oembed.author) artist = oembed.author;
      if (!embedded.title && oembed.title) title = oembed.title;
      if (!artworkDataUrl && oembed.thumbnailUrl) {
        artworkDataUrl = await fetchImageAsDataUrl(oembed.thumbnailUrl);
      }
    }
    if (!artworkDataUrl && params.youtubeVideoId) {
      artworkDataUrl =
        (await fetchImageAsDataUrl(
          `https://i.ytimg.com/vi/${encodeURIComponent(params.youtubeVideoId)}/hqdefault.jpg`
        )) || undefined;
    }
    if (!album) album = 'YouTube';
  }

  if (!artworkDataUrl || !artist || !album) {
    const catalog = await lookupItunesTrackMetadata(title, artist);
    if (catalog) {
      if (!embedded.title && catalog.title) title = catalog.title;
      if (!artist && catalog.artist) artist = catalog.artist;
      if (!album && catalog.album) album = catalog.album;
      if (!year && catalog.year) year = catalog.year;
      if (!genre && catalog.genre) genre = catalog.genre;
      if (!artworkDataUrl && catalog.artworkDataUrl) {
        artworkDataUrl = catalog.artworkDataUrl;
      }
    }
  }

  return {
    title,
    artist,
    album,
    year,
    genre,
    codec: embedded.codec,
    bitrateKbps: embedded.bitrateKbps,
    fileSizeBytes: params.fileSizeBytes ?? params.buffer?.length,
    artworkDataUrl,
  };
}

const rateLimitBuckets = new Map<string, number[]>();

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(
  bucketName: string,
  ip: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = `${bucketName}:${ip}`;
  const existing = rateLimitBuckets.get(key) || [];
  const fresh = existing.filter((ts) => now - ts < windowMs);
  if (fresh.length >= maxRequests) {
    const oldest = fresh[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateLimitBuckets.set(key, fresh);
    return { allowed: false, retryAfterSec };
  }
  fresh.push(now);
  rateLimitBuckets.set(key, fresh);

  if (rateLimitBuckets.size > 2000) {
    for (const [k, list] of rateLimitBuckets.entries()) {
      const pruned = list.filter((ts) => now - ts < 5 * 60_000);
      if (pruned.length === 0) {
        rateLimitBuckets.delete(k);
      } else {
        rateLimitBuckets.set(k, pruned);
      }
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function getVerifyContext(req: express.Request) {
  return {
    ip: getClientIp(req),
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown',
  };
}

function verifyHumanTokenHeader(
  req: express.Request,
  expectedScope: HumanVerifyScope
): boolean {
  const rawToken =
    typeof req.headers['x-human-token'] === 'string'
      ? req.headers['x-human-token'].trim()
      : '';
  return verifyBoundHumanToken(rawToken, expectedScope, getVerifyContext(req));
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '28mb' }));

  // SXO / SEO / Crawl-hygiene & security response headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    const p = req.path || '';
    if (/^\/admin(?:\/|$)/i.test(p)) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    } else if (/^\/api(?:\/|$)/i.test(p) && p !== '/api/meta') {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // Backend SEO, GEO, AEO & AIO discovery endpoints (single source of truth)
  app.get('/ads.txt', (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildAdsTxt());
  });

  app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(baseUrl));
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildSitemapXml(baseUrl));
  });

  app.get('/llms.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildLlmsTxt(baseUrl));
  });

  app.get('/llms-full.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildLlmsFullTxt(baseUrl));
  });

  app.get('/manifest.webmanifest', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(buildWebManifest(baseUrl));
  });

  app.get('/api/meta', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(buildPublicMetaPayload(baseUrl));
  });

  app.get(['/api/download-app', '/RingtoneStudio.apk', '/app-release.apk'], (_req, res) => {
    const candidates = [
      path.resolve(__dirname, 'app-release.apk'),
      path.resolve(__dirname, 'public', 'app-release.apk'),
    ];
    const apkPath = candidates.find((p) => fs.existsSync(p));
    if (!apkPath) {
      res.status(404).json({ error: 'Android APK package not found on server.' });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.download(apkPath, 'RingtoneStudio.apk');
  });

  app.post('/api/human-verify/challenge', (req, res) => {
    const ctx = getVerifyContext(req);
    const limit = checkRateLimit('verify-challenge', ctx.ip, 12, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Too many security check requests. Please wait ${limit.retryAfterSec}s.`,
      });
      return;
    }

    const rawScope = req.body?.scope;
    const scope: HumanVerifyScope =
      rawScope === 'export' ? 'export' : rawScope === 'admin' ? 'admin' : 'load';
    const preferredMode =
      scope === 'admin' || req.body?.preferredMode === 'code' ? 'code' : 'slide';
    const result = issueSecurityChallenge(ctx, scope, preferredMode);
    if (!result.ok) {
      if (result.retryAfterSec) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
      }
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(result.payload);
  });

  app.post('/api/human-verify/confirm', (req, res) => {
    const ctx = getVerifyContext(req);
    const limit = checkRateLimit('verify-confirm', ctx.ip, 10, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Too many verification attempts. Please wait ${limit.retryAfterSec}s.`,
      });
      return;
    }

    const rawScope = req.body?.scope;
    const requestedScope: HumanVerifyScope =
      rawScope === 'export' ? 'export' : rawScope === 'admin' ? 'admin' : 'load';
    const result = confirmSecurityChallenge(ctx, {
      challenge: typeof req.body?.challenge === 'string' ? req.body.challenge : '',
      scope: requestedScope,
      powNonce: typeof req.body?.powNonce === 'string' ? req.body.powNonce : '',
      honeypot: typeof req.body?.website === 'string' ? req.body.website : '',
      codeAnswer: typeof req.body?.codeAnswer === 'string' ? req.body.codeAnswer : '',
      telemetry:
        req.body?.telemetry && typeof req.body.telemetry === 'object'
          ? {
              durationMs: Number(req.body.telemetry.durationMs),
              samples: Number(req.body.telemetry.samples),
              sliderPct: Number(req.body.telemetry.sliderPct),
              variance: Number(req.body.telemetry.variance),
            }
          : undefined,
    });

    if (!result.ok) {
      if (result.retryAfterSec) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
      }
      recordAnalyticsEvent({
        eventType: 'human_verify',
        status: 'failed',
        ip: ctx.ip,
        trackTitle: `Blocked (${requestedScope})`,
        errorMessage: result.error,
      });
      res.status(result.status).json({
        error: result.error,
        requireStepUp: Boolean(result.requireStepUp),
        retryAfterSec: result.retryAfterSec,
      });
      return;
    }

    recordAnalyticsEvent({
      eventType: 'human_verify',
      status: 'success',
      ip: ctx.ip,
      trackTitle: `Verified (${requestedScope})`,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      token: result.token,
      expiresAt: result.expiresAt,
      scope: result.scope,
      solveMs: result.solveMs,
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Lightweight analytics beacon for client-side ringtone exports (WAV / client MP3)
  app.post('/api/track-event', (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit('track-event', ip, 25, 60_000);
    if (!limit.allowed) {
      res.status(429).json({ ok: false });
      return;
    }

    const rawFormat = req.body?.exportFormat;
    const exportFormat =
      rawFormat === 'mp3' || rawFormat === 'm4r' || rawFormat === 'wav'
        ? rawFormat
        : null;
    if (!exportFormat) {
      res.status(400).json({ error: 'Invalid export format.' });
      return;
    }

    const trackTitle =
      typeof req.body?.trackTitle === 'string' ? req.body.trackTitle.slice(0, 140) : null;
    const moods = Array.isArray(req.body?.moods)
      ? req.body.moods.filter((m: unknown): m is string => typeof m === 'string').slice(0, 7)
      : [];
    const durationSec = Number(req.body?.durationSec || 0);

    recordAnalyticsEvent({
      eventType: 'ringtone_export',
      status: 'success',
      ip,
      exportFormat,
      trackTitle,
      moods,
      durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null,
    });

    res.json({ ok: true });
  });

  // --- Protected Admin Manager API Routes ---
  const ADMIN_COOKIE_NAME = 'rs_admin_session';
  const ADMIN_COOKIE_MAX_AGE_SEC = 12 * 60 * 60;

  const parseCookieValue = (req: express.Request, name: string): string | null => {
    const rawHeader = req.headers.cookie;
    if (!rawHeader) return null;
    for (const part of rawHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const key = part.slice(0, idx).trim();
      if (key === name) {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return part.slice(idx + 1).trim();
        }
      }
    }
    return null;
  };

  const setAdminSessionCookie = (res: express.Response, token: string): void => {
    res.append(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${ADMIN_COOKIE_MAX_AGE_SEC}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  };

  const clearAdminSessionCookie = (res: express.Response): void => {
    res.append(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  };

  const isAdminSessionAuthenticated = async (
    req: express.Request
  ): Promise<{ ok: boolean; cookieToken: string | null }> => {
    const cookieVal = parseCookieValue(req, ADMIN_COOKIE_NAME);
    if (cookieVal && (await validateAdminDbSession(cookieVal))) {
      return { ok: true, cookieToken: cookieVal };
    }
    return { ok: false, cookieToken: null };
  };

  const verifySameOriginCsrf = (req: express.Request): boolean => {
    if (req.get('x-requested-with') === 'RingtoneStudio') {
      return true;
    }
    const origin = req.get('origin');
    if (!origin) return false;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost = (req.get('x-forwarded-host') || '').split(',')[0].trim().toLowerCase();
      const reqHost = (req.get('host') || '').toLowerCase();
      return (
        (Boolean(forwardedHost) && originHost === forwardedHost) ||
        (Boolean(reqHost) && originHost === reqHost)
      );
    } catch {
      return false;
    }
  };

  const requireAdminAuth = async (
    req: express.Request,
    res: express.Response
  ): Promise<boolean> => {
    const auth = await isAdminSessionAuthenticated(req);
    if (!auth.ok) {
      clearAdminSessionCookie(res);
      res.status(401).json({ error: 'Admin session expired or signed out. Please sign in again.' });
      return false;
    }
    const isMutation =
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE';
    if (isMutation && !verifySameOriginCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return false;
    }
    return true;
  };

  app.get('/api/admin/auth-status', async (req, res) => {
    try {
      const status = await getAdminAuthStatus();
      const auth = await isAdminSessionAuthenticated(req);
      const sessionInfo = auth.ok
        ? await countActiveAdminSessions()
        : { count: 0, sessionStorageMode: status.supabaseConfigured ? 'supabase' : 'memory', sessionDbError: null };
      if (!auth.ok && parseCookieValue(req, ADMIN_COOKIE_NAME)) {
        clearAdminSessionCookie(res);
      }
      res.json({
        ...status,
        authenticated: auth.ok,
        activeSessions: sessionInfo.count,
        sessionStorageMode: sessionInfo.sessionStorageMode,
        sessionDbError: sessionInfo.sessionDbError,
      });
    } catch {
      res.status(500).json({ error: 'Failed to check admin status.' });
    }
  });

  app.post('/api/admin/setup', async (req, res) => {
    const ctx = getVerifyContext(req);
    const block = getIpBlockStatus(ctx.ip);
    if (block.blocked) {
      res.setHeader('Retry-After', String(block.retryAfterSec));
      res.status(429).json({
        error: `Too many attempts. Try again in ${block.retryAfterSec}s.`,
      });
      return;
    }
    const limit = checkRateLimit('admin-setup', ctx.ip, 5, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({ error: `Too many attempts. Wait ${limit.retryAfterSec}s.` });
      return;
    }
    const rawHumanToken =
      typeof req.headers['x-human-token'] === 'string'
        ? req.headers['x-human-token'].trim()
        : '';
    if (!consumeBoundHumanToken(rawHumanToken, 'admin', ctx)) {
      recordAdminAuthFailure(ctx.ip);
      res.status(403).json({
        error: 'Security check required or expired. Please verify again.',
      });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const claimed = await claimFirstRunAdminPassword(password);
    if (!claimed.ok) {
      res.status(400).json({ error: claimed.error || 'Could not claim admin password.' });
      return;
    }
    const session = await createAdminDbSession(req.get('user-agent'));
    setAdminSessionCookie(res, session.token);
    res.json({
      authenticated: true,
      expiresAt: session.expiresAt,
      sessionStoredInDb: session.storedInDb,
    });
  });

  app.post('/api/admin/login', async (req, res) => {
    const ctx = getVerifyContext(req);
    const block = getIpBlockStatus(ctx.ip);
    if (block.blocked) {
      res.setHeader('Retry-After', String(block.retryAfterSec));
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${block.retryAfterSec}s.`,
      });
      return;
    }
    const limit = checkRateLimit('admin-login', ctx.ip, 5, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({ error: `Too many login attempts. Wait ${limit.retryAfterSec}s.` });
      return;
    }
    const rawHumanToken =
      typeof req.headers['x-human-token'] === 'string'
        ? req.headers['x-human-token'].trim()
        : '';
    if (!consumeBoundHumanToken(rawHumanToken, 'admin', ctx)) {
      const pen = recordAdminAuthFailure(ctx.ip);
      if (pen.blockedSec > 0) {
        res.setHeader('Retry-After', String(pen.blockedSec));
      }
      recordAnalyticsEvent({
        eventType: 'human_verify',
        status: 'failed',
        ip: ctx.ip,
        trackTitle: 'Admin login blocked (captcha)',
        errorMessage: 'Missing or invalid admin security token',
      });
      res.status(pen.blockedSec > 0 ? 429 : 403).json({
        error:
          pen.blockedSec > 0
            ? `Too many failed attempts. Try again in ${pen.blockedSec}s.`
            : 'Security check required or expired. Please verify again.',
      });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const ok = await verifyAdminCredentials(password);
    if (!ok) {
      const pen = recordAdminAuthFailure(ctx.ip);
      if (pen.blockedSec > 0) {
        res.setHeader('Retry-After', String(pen.blockedSec));
      }
      recordAnalyticsEvent({
        eventType: 'human_verify',
        status: 'failed',
        ip: ctx.ip,
        trackTitle: 'Admin login failed',
        errorMessage: 'Incorrect password',
      });
      res.status(pen.blockedSec > 0 ? 429 : 401).json({
        error:
          pen.blockedSec > 0
            ? `Incorrect password. Locked for ${pen.blockedSec}s.`
            : 'Incorrect admin password.',
      });
      return;
    }
    const session = await createAdminDbSession(req.get('user-agent'));
    setAdminSessionCookie(res, session.token);
    res.json({
      authenticated: true,
      expiresAt: session.expiresAt,
      sessionStoredInDb: session.storedInDb,
    });
  });

  app.post('/api/admin/logout', async (req, res) => {
    if (!verifySameOriginCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const cookieVal = parseCookieValue(req, ADMIN_COOKIE_NAME);
    if (cookieVal) {
      await revokeAdminDbSession(cookieVal);
    }
    clearAdminSessionCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/admin/password', async (req, res) => {
    if (!(await requireAdminAuth(req, res))) return;
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    const updated = await updateAdminPassword(newPassword);
    if (!updated.ok) {
      res.status(400).json({ error: updated.error || 'Could not update password.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/summary', async (req, res) => {
    if (!(await requireAdminAuth(req, res))) return;
    const rangeDays = Number(req.query.rangeDays ?? 30);
    const monthKey =
      typeof req.query.monthKey === 'string' && /^\d{4}-\d{2}$/.test(req.query.monthKey)
        ? req.query.monthKey
        : undefined;
    const rawType = typeof req.query.eventType === 'string' ? req.query.eventType : 'all';
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 120) : '';
    const limit = Number(req.query.limit ?? 200);

    const allowedTypes = new Set(['all', 'source_load', 'song_analyze', 'ringtone_export', 'human_verify']);
    const allowedStatuses = new Set(['all', 'success', 'failed']);

    try {
      const [summary, sessionInfo] = await Promise.all([
        getAdminAnalyticsSummary({
          rangeDays: Number.isFinite(rangeDays) ? rangeDays : 30,
          monthKey,
          eventType: (allowedTypes.has(rawType) ? rawType : 'all') as 'all' | AnalyticsEventType,
          status: (allowedStatuses.has(rawStatus) ? rawStatus : 'all') as 'all' | AnalyticsEventStatus,
          search,
          limit: Number.isFinite(limit) ? limit : 200,
        }),
        countActiveAdminSessions(),
      ]);
      res.json({
        ...summary,
        activeSessions: sessionInfo.count,
        sessionStorageMode: sessionInfo.sessionStorageMode,
        sessionDbError: sessionInfo.sessionDbError,
      });
    } catch {
      res.status(500).json({ error: 'Failed to load analytics summary.' });
    }
  });

  app.post('/api/admin/reset-month', async (req, res) => {
    if (!(await requireAdminAuth(req, res))) return;
    const monthKey = typeof req.body?.monthKey === 'string' ? req.body.monthKey.trim() : '';
    if (!/^\d{4}-\d{2}$/.test(monthKey)) {
      res.status(400).json({ error: 'Invalid month key. Expected YYYY-MM.' });
      return;
    }
    const result = await resetMonthCycleUsage(monthKey);
    if (!result.ok) {
      res.status(500).json({ error: result.error || 'Failed to reset monthly counters.' });
      return;
    }
    res.json({ ok: true, monthKey });
  });

  app.delete('/api/admin/events/:id', async (req, res) => {
    if (!(await requireAdminAuth(req, res))) return;
    const result = await deleteAnalyticsEvent(req.params.id);
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Failed to delete event.' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/events', async (req, res) => {
    if (!(await requireAdminAuth(req, res))) return;
    const result = await clearAllAnalyticsEvents();
    if (!result.ok) {
      res.status(500).json({ error: result.error || 'Failed to clear analytics logs.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/track-meta/:id', (req, res) => {
    const entry = trackMetadataCache.get(req.params.id);
    if (!entry) {
      res.status(404).json({ error: 'Track metadata not found.' });
      return;
    }
    res.json(entry.metadata);
  });

  const artworkLookupCache = new Map<string, { artworkDataUrl: string | null; at: number }>();

  app.get('/api/artwork', async (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit('artwork-lookup', ip, 30, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }

    const rawTitle = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const rawArtist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
    if (rawTitle.length < 2 || rawTitle.length > 140) {
      res.status(400).json({ error: 'Invalid track title.' });
      return;
    }

    const cacheKey = `${rawTitle.toLowerCase()}::${rawArtist.toLowerCase()}`;
    const cached = artworkLookupCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 6 * 60 * 60_000) {
      res.json({ artworkDataUrl: cached.artworkDataUrl });
      return;
    }

    try {
      const hit = await lookupItunesTrackMetadata(rawTitle, rawArtist || undefined);
      const artworkDataUrl = hit?.artworkDataUrl || null;
      if (artworkLookupCache.size > 500) {
        const oldestKey = artworkLookupCache.keys().next().value;
        if (oldestKey) artworkLookupCache.delete(oldestKey);
      }
      artworkLookupCache.set(cacheKey, { artworkDataUrl, at: Date.now() });
      res.json({ artworkDataUrl });
    } catch {
      res.json({ artworkDataUrl: null });
    }
  });

  app.post(
    '/api/extract-metadata',
    express.raw({ type: 'application/octet-stream', limit: '26mb' }),
    async (req, res) => {
      const ip = getClientIp(req);
      const limit = checkRateLimit('extract-meta', ip, 30, 60_000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        res.status(429).json({
          error: `Too many requests. Please wait ${limit.retryAfterSec}s.`,
        });
        return;
      }
      if (!verifyHumanTokenHeader(req, 'load')) {
        res.status(403).json({
          error: 'Security verification required. Please complete the security check first.',
        });
        return;
      }

      const startedAt = Date.now();
      try {
        const rawName =
          typeof req.headers['x-file-name'] === 'string'
            ? decodeURIComponent(req.headers['x-file-name'])
            : 'Uploaded Song';
        const rawMime =
          typeof req.headers['x-file-mime'] === 'string'
            ? req.headers['x-file-mime']
            : undefined;
        const totalSizeHeader = Number(req.headers['x-file-size'] || 0);
        const fallbackTitle =
          rawName.replace(/\.[a-z0-9]{2,5}$/i, '').trim() || 'Uploaded Song';
        const buffer = Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body : undefined;

        const metadata = await extractRichAudioMetadata({
          buffer,
          mimeType: rawMime,
          fileName: rawName,
          fileSizeBytes: totalSizeHeader > 0 ? totalSizeHeader : buffer?.length,
          fallbackTitle,
        });

        recordAnalyticsEvent({
          eventType: 'source_load',
          status: 'success',
          ip,
          sourceType: 'file',
          trackTitle: metadata.title || fallbackTitle,
          latencyMs: Date.now() - startedAt,
        });

        res.json(metadata);
      } catch {
        recordAnalyticsEvent({
          eventType: 'source_load',
          status: 'failed',
          ip,
          sourceType: 'file',
          latencyMs: Date.now() - startedAt,
          errorMessage: 'Metadata extraction failed',
        });
        res.json({});
      }
    }
  );

  app.post('/api/fetch-audio', async (req, res) => {
    const ip = getClientIp(req);
    const limit = checkRateLimit('fetch-audio', ip, 10, 60_000);
    if (!limit.allowed) {
      res.setHeader('Retry-After', String(limit.retryAfterSec));
      res.status(429).json({
        error: `Rate limit reached. Please wait ${limit.retryAfterSec}s before loading another link.`,
      });
      return;
    }
    if (!verifyHumanTokenHeader(req, 'load')) {
      res.status(403).json({
        error: 'Security verification expired or missing. Please complete the security check first.',
      });
      return;
    }

    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Please provide a YouTube link or audio URL.' });
      return;
    }

    const fetchStartedAt = Date.now();
    const isYoutubeHint = /(?:youtube\.com|youtu\.be)/i.test(rawUrl);
    let usedProvider: string | null = isYoutubeHint ? null : 'direct_url';
    let usedFallback = false;

    const runTrackedAudioProvider = async <T,>(
      itemKey: string,
      isFallback: boolean,
      isConfigured: boolean,
      fn: () => Promise<T | null>
    ): Promise<T | null> => {
      if (!isConfigured) return null;
      const t0 = Date.now();
      const out = await fn();
      recordProviderUsage({
        category: 'audio_api',
        itemKey,
        isFallback,
        success: Boolean(out),
        latencyMs: Date.now() - t0,
      });
      if (out) {
        usedProvider = itemKey;
        usedFallback = isFallback;
      }
      return out;
    };

    res.on('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        recordAnalyticsEvent({
          eventType: 'source_load',
          status: 'failed',
          ip,
          sourceType: isYoutubeHint ? 'youtube' : 'url',
          trackTitle: rawUrl.slice(0, 100),
          latencyMs: Date.now() - fetchStartedAt,
          errorMessage: `HTTP ${res.statusCode}`,
          provider: usedProvider,
          isFallback: usedFallback,
        });
      } else {
        const srcHeader = String(res.getHeader('X-Source-Type') || '');
        const rawTrackHeader = String(res.getHeader('X-Track-Title') || '');
        let decodedTitle = '';
        try {
          decodedTitle = rawTrackHeader ? decodeURIComponent(rawTrackHeader) : '';
        } catch {
          decodedTitle = rawTrackHeader;
        }
        recordAnalyticsEvent({
          eventType: 'source_load',
          status: 'success',
          ip,
          sourceType: srcHeader === 'youtube' ? 'youtube' : 'url',
          trackTitle: decodedTitle || rawUrl.slice(0, 100),
          latencyMs: Date.now() - fetchStartedAt,
          provider: usedProvider,
          isFallback: usedFallback,
        });
      }
    });

    let parsedUrl: URL;
    try {
      parsedUrl = await assertSafeExternalUrl(rawUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid URL provided.',
      });
      return;
    }

    if (isYoutubeUrl(parsedUrl.toString())) {
      let videoId = '';
      try {
        videoId = parseVideoId(parsedUrl.toString()) || '';
      } catch {
        videoId = '';
      }
      if (!videoId) {
        res.status(400).json({
          error: 'That YouTube link could not be recognized as a playable video.',
        });
        return;
      }

      // Use RapidAPI YouTube-to-MP3 (primary + fallbacks 1-5) when RAPIDAPI_KEY is configured
      const hasBaseRapid = Boolean(process.env.RAPIDAPI_KEY?.trim());
      const rapidResult =
        (await runTrackedAudioProvider('rapidapi_primary', false, hasBaseRapid, () =>
          tryRapidApiYoutubeAudio(videoId)
        )) ||
        (await runTrackedAudioProvider(
          'rapidapi_fb1',
          true,
          Boolean(process.env.RAPIDAPI_FALLBACK1_KEY?.trim() || hasBaseRapid),
          () => tryRapidApiInfoDownloadFallback(parsedUrl.toString())
        )) ||
        (await runTrackedAudioProvider(
          'rapidapi_fb2',
          true,
          Boolean(process.env.RAPIDAPI_FALLBACK2_KEY?.trim() || hasBaseRapid),
          () => tryRapidApiMp3Fallback2(parsedUrl.toString())
        )) ||
        (await runTrackedAudioProvider(
          'rapidapi_fb3',
          true,
          Boolean(process.env.RAPIDAPI_FALLBACK3_KEY?.trim() || hasBaseRapid),
          () => tryRapidApiMp3Fallback3(parsedUrl.toString())
        )) ||
        (await runTrackedAudioProvider(
          'rapidapi_fb4',
          true,
          Boolean(process.env.RAPIDAPI_FALLBACK4_KEY?.trim() || hasBaseRapid),
          () => tryRapidApiMediaDownloaderFallback4(videoId)
        )) ||
        (await runTrackedAudioProvider(
          'rapidapi_fb5',
          true,
          Boolean(process.env.RAPIDAPI_FALLBACK5_KEY?.trim() || hasBaseRapid),
          () => tryRapidApiYtApiFallback5(videoId)
        ));
      if (rapidResult) {
        const meta = await extractRichAudioMetadata({
          buffer: rapidResult.buffer,
          mimeType: rapidResult.mimeType,
          fallbackTitle: rapidResult.title,
          youtubeUrl: parsedUrl.toString(),
          youtubeVideoId: videoId,
        });
        const metaId = storeTrackMetadata(meta);
        res.setHeader('Content-Type', rapidResult.mimeType);
        res.setHeader('X-Track-Title', encodeURIComponent(meta.title || rapidResult.title));
        res.setHeader('X-Track-Meta-Id', metaId);
        res.setHeader('X-Source-Type', 'youtube');
        res.send(rapidResult.buffer);
        return;
      }

      const ytdlStartedAt = Date.now();
      try {
        const info = await ytdl.getInfo(parsedUrl.toString());
        const audioFormat = chooseFormat(info.formats, {
          quality: Quality.HighestAudio,
          filter: [
            { hasAudio: true, hasVideo: false },
            { hasAudio: true },
          ],
        });

        const stream = ytdl.download(info, {
          format: audioFormat,
        });

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        await new Promise<void>((resolve, reject) => {
          stream.on('data', (chunk: Buffer) => {
            totalBytes += chunk.length;
            if (totalBytes > MAX_AUDIO_DOWNLOAD_BYTES) {
              stream.destroy(new Error('Audio track exceeds the 45 MB studio limit.'));
              return;
            }
            chunks.push(chunk);
          });
          stream.on('end', () => resolve());
          stream.on('error', (err: unknown) => reject(err));
        });

        const buffer = Buffer.concat(chunks);
        recordProviderUsage({
          category: 'audio_api',
          itemKey: 'ytdl_direct',
          isFallback: true,
          success: true,
          latencyMs: Date.now() - ytdlStartedAt,
        });
        usedProvider = 'ytdl_direct';
        usedFallback = true;

        const title = info.videoDetails?.title || 'YouTube Audio';
        const mimeType = audioFormat.mimeType?.split(';')[0] || 'audio/webm';
        const bestThumb = (info.videoDetails?.thumbnails || [])
          .filter((t) => t.url)
          .sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url;

        const meta = await extractRichAudioMetadata({
          buffer,
          mimeType,
          fallbackTitle: title,
          youtubeUrl: parsedUrl.toString(),
          youtubeVideoId: videoId,
          knownArtist: info.videoDetails?.author?.name,
          knownArtworkUrl: bestThumb,
        });
        const metaId = storeTrackMetadata(meta);

        res.setHeader('Content-Type', mimeType);
        res.setHeader('X-Track-Title', encodeURIComponent(meta.title || title));
        res.setHeader('X-Track-Meta-Id', metaId);
        res.setHeader('X-Source-Type', 'youtube');
        res.send(buffer);
        return;
      } catch (err) {
        recordProviderUsage({
          category: 'audio_api',
          itemKey: 'ytdl_direct',
          isFallback: true,
          success: false,
          latencyMs: Date.now() - ytdlStartedAt,
        });

        const relayResult = await runTrackedAudioProvider('invidious_relay', true, true, () =>
          tryInvidiousAudioFallback(videoId)
        );
        if (relayResult) {
          const meta = await extractRichAudioMetadata({
            buffer: relayResult.buffer,
            mimeType: relayResult.mimeType,
            fallbackTitle: relayResult.title,
            youtubeUrl: parsedUrl.toString(),
            youtubeVideoId: videoId,
            knownArtist: relayResult.author,
            knownArtworkUrl: relayResult.thumbnailUrl,
          });
          const metaId = storeTrackMetadata(meta);
          res.setHeader('Content-Type', relayResult.mimeType);
          res.setHeader('X-Track-Title', encodeURIComponent(meta.title || relayResult.title));
          res.setHeader('X-Track-Meta-Id', metaId);
          res.setHeader('X-Source-Type', 'youtube');
          res.send(relayResult.buffer);
          return;
        }

        const oembed = await fetchYoutubeOembed(parsedUrl.toString());
        const message = err instanceof Error ? err.message : 'YouTube extraction failed';
        res.status(422).json({
          code: 'YOUTUBE_EXTRACTION_BLOCKED',
          videoTitle: oembed?.title || null,
          authorName: oembed?.author || null,
          error:
            `YouTube blocked automated audio streaming from this cloud server (${message}). ` +
            'Upload the MP3/WAV/M4A file directly or paste a direct audio URL to continue.',
        });
        return;
      }
    }



    // Direct Audio URL fetch
    const directUrlStartedAt = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const upstream = await fetch(parsedUrl.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'RingtoneStudio/1.0',
          Accept: 'audio/*, */*;q=0.8',
        },
      });
      clearTimeout(timer);

      if (!upstream.ok) {
        recordProviderUsage({
          category: 'audio_api',
          itemKey: 'direct_url',
          isFallback: false,
          success: false,
          latencyMs: Date.now() - directUrlStartedAt,
        });
        res.status(422).json({
          error: `Audio URL returned HTTP ${upstream.status}. Verify the link is public and points directly to an audio file.`,
        });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
        recordProviderUsage({
          category: 'audio_api',
          itemKey: 'direct_url',
          isFallback: false,
          success: false,
          latencyMs: Date.now() - directUrlStartedAt,
        });
        res.status(422).json({
          error:
            'That URL points to a web page instead of a direct audio file. Please paste a direct .mp3, .wav, .m4a, or .ogg link, or upload a file.',
        });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0) {
        recordProviderUsage({
          category: 'audio_api',
          itemKey: 'direct_url',
          isFallback: false,
          success: false,
          latencyMs: Date.now() - directUrlStartedAt,
        });
        res.status(422).json({ error: 'The audio URL returned an empty file.' });
        return;
      }
      if (arrayBuf.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
        recordProviderUsage({
          category: 'audio_api',
          itemKey: 'direct_url',
          isFallback: false,
          success: false,
          latencyMs: Date.now() - directUrlStartedAt,
        });
        res.status(413).json({
          error: 'Remote audio file exceeds the 45 MB limit.',
        });
        return;
      }

      recordProviderUsage({
        category: 'audio_api',
        itemKey: 'direct_url',
        isFallback: false,
        success: true,
        latencyMs: Date.now() - directUrlStartedAt,
      });

      const buffer = Buffer.from(arrayBuf);
      const urlTitle = inferTitleFromUrl(parsedUrl);
      const meta = await extractRichAudioMetadata({
        buffer,
        mimeType: contentType || 'audio/mpeg',
        fileName: parsedUrl.pathname.split('/').pop() || undefined,
        fallbackTitle: urlTitle,
      });
      const metaId = storeTrackMetadata(meta);

      res.setHeader('Content-Type', contentType || 'audio/mpeg');
      res.setHeader('X-Track-Title', encodeURIComponent(meta.title || urlTitle));
      res.setHeader('X-Track-Meta-Id', metaId);
      res.setHeader('X-Source-Type', 'url');
      res.send(buffer);
    } catch (err) {
      recordProviderUsage({
        category: 'audio_api',
        itemKey: 'direct_url',
        isFallback: false,
        success: false,
        latencyMs: Date.now() - directUrlStartedAt,
      });
      res.status(422).json({
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'Timed out while downloading the audio URL.'
            : 'Failed to fetch audio from that URL. Please check the link or upload the file directly.',
      });
    }
  });

  async function runSongAnalysisPipeline(params: {
    audioBase64: string;
    mimeType: string;
    trackTitle: string;
    durationSec: number;
    selectedMoods: MoodId[];
    acousticTimeline?: AcousticWindow[];
    onStage?: (stage: string) => void;
    onModelResolved?: (meta: { modelUsed: string; isFallback: boolean }) => void;
  }): Promise<SongAnalysisResult> {
    const {
      audioBase64,
      mimeType,
      trackTitle,
      durationSec,
      selectedMoods,
      acousticTimeline = [],
      onStage,
      onModelResolved,
    } = params;

    const cacheKey = crypto
      .createHash('sha256')
      .update(`${selectedMoods.slice().sort().join(',')}:${audioBase64}`)
      .digest('hex');
    const cachedResult = analysisCache.get(cacheKey);
    if (cachedResult) {
      recordProviderUsage({
        category: 'ai_model',
        itemKey: 'analysis_cache',
        displayLabel: 'Analysis Cache Hit',
        isFallback: false,
        success: true,
        latencyMs: 1,
      });
      onModelResolved?.({ modelUsed: 'analysis_cache', isFallback: false });
      return cachedResult;
    }

    const targetWindow = Math.min(30, durationSec);
    const prompt = `
Analyze the entire uploaded audio track ("${trackTitle}", total duration: ${durationSec.toFixed(1)} seconds).

The user requested ringtones matching these selected mood(s): ${selectedMoods.join(', ')}.

Listen carefully to the full song from start (0.0s) to end (${durationSec.toFixed(1)}s), examining:
1. Lyrics and vocal delivery/emotion (or melodic themes if instrumental)
2. Beat intensity, percussion drops, basslines, tempo, and dynamics
3. Song structure (Intro, Verse, Pre-Chorus, Chorus, Drop, Bridge, Solo, Outro)

Tasks:
- Provide an accurate musical summary (estimated BPM, key/harmonic feel, detected language or Instrumental, overall arc).
- Identify the TOP 3 distinct ringtone candidates ranked by how well they satisfy the user's selected mood(s): ${selectedMoods.join(', ')}.
  - Every candidate MUST define a ${targetWindow.toFixed(1)}-second window (startSec to endSec, where endSec - startSec = ${targetWindow.toFixed(1)} and 0 <= startSec < endSec <= ${durationSec.toFixed(1)}) starting cleanly on a musical phrase, vocal hook, or beat drop.
  - Ensure the 3 candidates cover distinct moments of the song (not overlapping duplicates).
- Also map ALL structural sections across the entire song from 0s to ${durationSec.toFixed(1)}s in "allSections", tagging every section with its primary mood and applicable moods from: sad, happy, motivational, romantic, mass, energetic, peaceful, plus its energyLevel (Low, Medium, High, Peak) and a pre-framed ${targetWindow.toFixed(1)}-second ringtone window (ringtoneStartSec to ringtoneEndSec) so the user can choose any section or mood level across all categories.

Allowed mood IDs strictly: "sad", "happy", "motivational", "romantic", "mass", "energetic", "peaceful".
Allowed energyLevel strictly: "Low", "Medium", "High", "Peak".
`.trim();

    const analysisModels = [
      'gemini-helium',
      'gemini-3.5-flash-lite',
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
      'gemini-4-hydrogen',
    ] as const;
    const modelsWithoutThinkingLevel = new Set<string>([
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
    ]);
    const isRetryableModelError = (err: unknown): boolean => {
      const text = err instanceof Error ? err.message : String(err ?? '');
      return /429|RESOURCE_EXHAUSTED|rate limit|quota|503|UNAVAILABLE|high demand|overloaded|temporarily|NOT_FOUND|404/i.test(
        text
      );
    };

    const callAnalyzeWithModel = (model: string) =>
      ai.interactions.create({
        model,
        store: false,
        ...(!modelsWithoutThinkingLevel.has(model)
          ? { generation_config: { thinking_level: 'low' as const } }
          : {}),
        system_instruction:
          'You are an expert music producer, lyric analyst, and ringtone mastering engineer. Always ground timestamps strictly within the actual audio duration provided and never invent timestamps beyond the end of the track.',
        input: [
          {
            type: 'audio',
            mime_type: mimeType,
            data: audioBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              songTitleGuess: { type: 'string' },
              detectedLanguage: { type: 'string' },
              estimatedBpm: { type: 'number' },
              musicalKeyFeel: { type: 'string' },
              overallSummary: { type: 'string' },
              topCandidates: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                    sectionType: { type: 'string' },
                    startSec: { type: 'number' },
                    endSec: { type: 'number' },
                    matchedMoods: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    energyLevel: { type: 'string' },
                    lyricSnippet: { type: 'string' },
                    reason: { type: 'string' },
                  },
                  required: [
                    'id',
                    'title',
                    'sectionType',
                    'startSec',
                    'endSec',
                    'matchedMoods',
                    'energyLevel',
                    'lyricSnippet',
                    'reason',
                  ],
                },
              },
              allSections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    sectionName: { type: 'string' },
                    sectionStartSec: { type: 'number' },
                    sectionEndSec: { type: 'number' },
                    ringtoneStartSec: { type: 'number' },
                    ringtoneEndSec: { type: 'number' },
                    primaryMood: { type: 'string' },
                    moods: {
                      type: 'array',
                      items: { type: 'string' },
                    },
                    energyLevel: { type: 'string' },
                    musicalCue: { type: 'string' },
                    lyricSnippet: { type: 'string' },
                  },
                  required: [
                    'id',
                    'sectionName',
                    'sectionStartSec',
                    'sectionEndSec',
                    'ringtoneStartSec',
                    'ringtoneEndSec',
                    'primaryMood',
                    'moods',
                    'energyLevel',
                    'musicalCue',
                    'lyricSnippet',
                  ],
                },
              },
            },
            required: [
              'songTitleGuess',
              'detectedLanguage',
              'estimatedBpm',
              'musicalKeyFeel',
              'overallSummary',
              'topCandidates',
              'allSections',
            ],
          },
        },
      });

    let interaction: Awaited<ReturnType<typeof callAnalyzeWithModel>> | null = null;
    let lastModelErr: unknown = null;
    let resolvedModelName = '';
    let resolvedIsFallback = false;

    if (process.env.GEMINI_API_KEY) {
      const now = Date.now();
      const activeGeminiModels = analysisModels.filter((model) => {
        const blockedUntil = geminiDailyCooldownUntil.get(model) || 0;
        return blockedUntil <= now;
      });

      for (let i = 0; i < activeGeminiModels.length; i++) {
        const model = activeGeminiModels[i];
        const isFallbackModel = model !== 'gemini-helium';
        onStage?.('Analyzing lyrics, beats & sections...');
        const maxAttempts = 2;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const attemptStart = Date.now();
          try {
            interaction = await callAnalyzeWithModel(model);
            recordProviderUsage({
              category: 'ai_model',
              itemKey: model,
              isFallback: isFallbackModel,
              success: true,
              latencyMs: Date.now() - attemptStart,
            });
            resolvedModelName = model;
            resolvedIsFallback = isFallbackModel;
            break;
          } catch (modelErr) {
            lastModelErr = modelErr;
            recordProviderUsage({
              category: 'ai_model',
              itemKey: model,
              isFallback: isFallbackModel,
              success: false,
              latencyMs: Date.now() - attemptStart,
            });
            const errMsg =
              modelErr instanceof Error ? modelErr.message : String(modelErr ?? '');
            const isDailyCap = /requests per day|\d+h\d+m/i.test(errMsg);
            const isRateLimit = /429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(errMsg);

            if (isDailyCap) {
              geminiDailyCooldownUntil.set(model, Date.now() + 60 * 60_000);
              console.log(
                `Gemini model ${model} hit daily Free Tier quota; cooling down and trying next fallback.`
              );
              break;
            }

            console.log(
              `Gemini model ${model} attempt ${attempt + 1} skipped: ${errMsg.slice(0, 180)}`
            );

            if (!isRetryableModelError(modelErr)) {
              break;
            }
            if (!isRateLimit && attempt + 1 < maxAttempts) {
              await new Promise((r) => setTimeout(r, 1200));
              continue;
            }
            if (isRateLimit && attempt + 1 < maxAttempts) {
              const shortWaitMatch = errMsg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
              const waitSec = shortWaitMatch ? Number(shortWaitMatch[1]) : 0;
              if (waitSec > 0 && waitSec <= 4) {
                await new Promise((r) => setTimeout(r, Math.ceil(waitSec * 1000) + 250));
                continue;
              }
            }
            break;
          }
        }
        if (interaction) break;
      }

      if (!interaction && activeGeminiModels.length === 0) {
        lastModelErr = new Error('Primary analysis capacity exhausted; switching to fallback.');
      }
    }

    let parsed: Partial<SongAnalysisResult> | null = null;
    if (interaction) {
      const rawText = interaction.output_text?.trim();
      if (rawText) {
        try {
          const candidateParsed = parseJsonFromLlmText(rawText);
          if (hasUsableAnalysisStructure(candidateParsed)) {
            parsed = candidateParsed;
          }
        } catch (parseErr) {
          console.log(
            'Gemini response JSON parse failed; falling back:',
            parseErr instanceof Error ? parseErr.message : parseErr
          );
        }
      }
    }

    if (!parsed && process.env.OPENROUTER_API_KEY?.trim()) {
      if (Date.now() > openRouterAudioCooldownUntil) {
        onStage?.('Analyzing audio structure...');
        const audioFallback = await tryOpenRouterMoodAnalysisFallback1({
          audioBase64,
          mimeType,
          prompt,
        });
        if (audioFallback.parsed) {
          parsed = audioFallback.parsed;
          resolvedModelName = 'openrouter_audio';
          resolvedIsFallback = true;
        }
      }

      if (!parsed && acousticTimeline.length > 0) {
        parsed = await tryOpenRouterAcousticFallback({
          trackTitle,
          durationSec,
          selectedMoods,
          acousticTimeline,
          onStage,
        });
        if (parsed) {
          resolvedModelName = 'openrouter_text';
          resolvedIsFallback = true;
        }
      }
    }

    if (!parsed) {
      throw lastModelErr ?? new Error('Unable to complete song analysis right now.');
    }

    if (resolvedModelName) {
      onModelResolved?.({ modelUsed: resolvedModelName, isFallback: resolvedIsFallback });
    }

    onStage?.('Finalizing ringtone clips...');

    const topCandidates: RingtoneCandidate[] = (parsed.topCandidates || [])
      .slice(0, 3)
      .map((c, idx) => {
        const { startSec, endSec } = normalizeWindow(
          Number(c.startSec),
          Number(c.endSec),
          durationSec,
          30
        );
        return {
          id: c.id || `candidate-${idx + 1}`,
          title: c.title || `Candidate Clip ${idx + 1}`,
          sectionType: c.sectionType || 'Highlight',
          startSec,
          endSec,
          matchedMoods: sanitizeMoods(c.matchedMoods, selectedMoods),
          energyLevel: sanitizeEnergy(c.energyLevel),
          lyricSnippet: c.lyricSnippet || 'Instrumental highlight',
          reason: c.reason || 'Strong alignment with your selected ringtone mood.',
        };
      });

    const allSections: SongSectionItem[] = (parsed.allSections || []).map((s, idx) => {
      const secStart = Math.max(
        0,
        Math.min(durationSec, Number(s.sectionStartSec) || 0)
      );
      const secEnd = Math.max(
        secStart + 1,
        Math.min(durationSec, Number(s.sectionEndSec) || durationSec)
      );
      const { startSec, endSec } = normalizeWindow(
        Number(s.ringtoneStartSec ?? secStart),
        Number(s.ringtoneEndSec ?? secStart + 30),
        durationSec,
        30
      );
      const moods = sanitizeMoods(s.moods, selectedMoods);
      const primary = VALID_MOODS.has(
        String(s.primaryMood).toLowerCase().trim() as MoodId
      )
        ? (String(s.primaryMood).toLowerCase().trim() as MoodId)
        : moods[0];

      return {
        id: s.id || `section-${idx + 1}`,
        sectionName: s.sectionName || `Section ${idx + 1}`,
        sectionStartSec: Number(secStart.toFixed(1)),
        sectionEndSec: Number(secEnd.toFixed(1)),
        ringtoneStartSec: startSec,
        ringtoneEndSec: endSec,
        primaryMood: primary,
        moods,
        energyLevel: sanitizeEnergy(s.energyLevel),
        musicalCue: s.musicalCue || 'Dynamic section transition',
        lyricSnippet: s.lyricSnippet || '',
      };
    });

    const result: SongAnalysisResult = {
      songTitleGuess: parsed.songTitleGuess || trackTitle,
      detectedLanguage: parsed.detectedLanguage || 'Unknown',
      estimatedBpm: Math.max(40, Math.min(240, Math.round(Number(parsed.estimatedBpm) || 110))),
      musicalKeyFeel: parsed.musicalKeyFeel || 'Balanced stereo mix',
      overallSummary:
        parsed.overallSummary ||
        'Full song analyzed across vocals, instrumentation, dynamics, and structural transitions.',
      topCandidates,
      allSections,
    };

    if (analysisCache.size >= 40) {
      const oldestKey = analysisCache.keys().next().value;
      if (oldestKey) analysisCache.delete(oldestKey);
    }
    analysisCache.set(cacheKey, result);
    return result;
  }

  app.post('/api/analyze-song/start', (req, res) => {
    pruneOldAnalysisJobs();
    if (!process.env.GEMINI_API_KEY && !process.env.OPENROUTER_API_KEY) {
      res.status(500).json({
        error:
          'AI API key is not configured. Please add GEMINI_API_KEY or OPENROUTER_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const audioBase64 =
      typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/wav';
    const trackTitle =
      typeof req.body?.trackTitle === 'string' ? req.body.trackTitle : 'Uploaded Song';
    const durationSec = Number(req.body?.durationSec || 0);
    const selectedMoods = sanitizeMoods(req.body?.selectedMoods, ['motivational']);
    const acousticTimeline = sanitizeAcousticTimeline(req.body?.acousticTimeline);

    if (!audioBase64 || durationSec <= 0) {
      res.status(400).json({
        error: 'Valid audio data and track duration are required for analysis.',
      });
      return;
    }

    const jobId = crypto.randomUUID();
    const job: AnalysisJobState = {
      id: jobId,
      status: 'processing',
      stage: 'Analyzing song...',
      createdAt: Date.now(),
    };
    analysisJobs.set(jobId, job);

    const analyzeIp = getClientIp(req);
    const analyzeStartedAt = Date.now();
    let analyzeModelUsed = '';
    let analyzeIsFallback = false;
    void runSongAnalysisPipeline({
      audioBase64,
      mimeType,
      trackTitle,
      durationSec,
      selectedMoods,
      acousticTimeline,
      onStage: (stage) => {
        job.stage = stage;
      },
      onModelResolved: (meta) => {
        analyzeModelUsed = meta.modelUsed;
        analyzeIsFallback = meta.isFallback;
      },
    })
      .then((result) => {
        job.status = 'completed';
        job.stage = 'Analysis ready';
        job.result = result;
        recordAnalyticsEvent({
          eventType: 'song_analyze',
          status: 'success',
          ip: analyzeIp,
          trackTitle: result.songTitleGuess || trackTitle,
          moods: selectedMoods,
          durationSec,
          latencyMs: Date.now() - analyzeStartedAt,
          provider: analyzeModelUsed || null,
          modelUsed: analyzeModelUsed || null,
          isFallback: analyzeIsFallback,
        });
      })
      .catch((err) => {
        const mapped = mapAnalysisError(err);
        job.status = 'failed';
        job.error = mapped.message;
        job.httpStatus = mapped.status;
        recordAnalyticsEvent({
          eventType: 'song_analyze',
          status: 'failed',
          ip: analyzeIp,
          trackTitle,
          moods: selectedMoods,
          durationSec,
          latencyMs: Date.now() - analyzeStartedAt,
          errorMessage: mapped.message,
          provider: analyzeModelUsed || null,
          modelUsed: analyzeModelUsed || null,
          isFallback: analyzeIsFallback,
        });
      });

    res.status(202).json({
      jobId,
      status: job.status,
      stage: job.stage,
    });
  });

  app.get('/api/analyze-song/status/:jobId', (req, res) => {
    const jobId = req.params.jobId;
    const job = analysisJobs.get(jobId);
    if (!job) {
      res.status(404).json({
        status: 'failed',
        error: 'Analysis job expired or was interrupted by a server reload. Please click Analyze Song again.',
      });
      return;
    }

    res.json({
      jobId: job.id,
      status: job.status,
      stage: job.stage,
      result: job.status === 'completed' ? job.result : undefined,
      error: job.status === 'failed' ? job.error : undefined,
      httpStatus: job.httpStatus,
    });
  });

  app.post('/api/analyze-song', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY && !process.env.OPENROUTER_API_KEY) {
        res.status(500).json({
          error:
            'AI API key is not configured. Please add GEMINI_API_KEY or OPENROUTER_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const audioBase64 =
        typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
      const mimeType =
        typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/wav';
      const trackTitle =
        typeof req.body?.trackTitle === 'string' ? req.body.trackTitle : 'Uploaded Song';
      const durationSec = Number(req.body?.durationSec || 0);
      const selectedMoods = sanitizeMoods(req.body?.selectedMoods, ['motivational']);
      const acousticTimeline = sanitizeAcousticTimeline(req.body?.acousticTimeline);

      if (!audioBase64 || durationSec <= 0) {
        res.status(400).json({
          error: 'Valid audio data and track duration are required for analysis.',
        });
        return;
      }

      const result = await runSongAnalysisPipeline({
        audioBase64,
        mimeType,
        trackTitle,
        durationSec,
        selectedMoods,
        acousticTimeline,
      });

      res.json(result);
    } catch (err: unknown) {
      const mapped = mapAnalysisError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post(
    '/api/transcode-ringtone',
    express.raw({ type: 'audio/wav', limit: '50mb' }),
    async (req, res) => {
      const ip = getClientIp(req);
      const limit = checkRateLimit('transcode-ringtone', ip, 12, 60_000);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        res.status(429).json({
          error: `Export rate limit reached. Please wait ${limit.retryAfterSec}s before exporting again.`,
        });
        return;
      }
      if (!verifyHumanTokenHeader(req, 'export')) {
        res.status(403).json({
          error: 'Security verification expired or missing. Please complete the security check first.',
        });
        return;
      }

      const format = req.query.format === 'm4r' ? 'm4r' : 'mp3';
      const wavBuffer = req.body;
      if (!Buffer.isBuffer(wavBuffer) || wavBuffer.length < 44) {
        res.status(400).json({ error: 'Valid WAV audio payload is required.' });
        return;
      }

      const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ringtone-'));
      const inputPath = path.join(tmpDir, 'input.wav');
      const outputExt = format === 'm4r' ? 'm4a' : 'mp3';
      const outputPath = path.join(tmpDir, `output.${outputExt}`);

      try {
        await fs.promises.writeFile(inputPath, wavBuffer);

        const ffmpegArgs =
          format === 'm4r'
            ? ['-y', '-i', inputPath, '-c:a', 'aac', '-b:a', '256k', '-f', 'ipod', outputPath]
            : ['-y', '-i', inputPath, '-c:a', 'libmp3lame', '-b:a', '320k', outputPath];

        let encoded: Buffer;
        const transcodeStartedAt = Date.now();
        try {
          await runFfmpegCommand(ffmpegArgs, 45000);
          encoded = await fs.promises.readFile(outputPath);
          recordProviderUsage({
            category: 'utility_api',
            itemKey: format === 'm4r' ? 'ffmpeg_m4r' : 'ffmpeg_mp3',
            isFallback: false,
            success: true,
            latencyMs: Date.now() - transcodeStartedAt,
          });
        } catch (ffmpegErr) {
          recordProviderUsage({
            category: 'utility_api',
            itemKey: format === 'm4r' ? 'ffmpeg_m4r' : 'ffmpeg_mp3',
            isFallback: false,
            success: false,
            latencyMs: Date.now() - transcodeStartedAt,
          });
          if (format === 'mp3') {
            const jsStart = Date.now();
            encoded = encodeWavBufferToMp3Buffer(wavBuffer, 320);
            recordProviderUsage({
              category: 'utility_api',
              itemKey: 'js_mp3_fallback',
              isFallback: true,
              success: true,
              latencyMs: Date.now() - jsStart,
            });
          } else {
            const nodeErr = ffmpegErr as NodeJS.ErrnoException;
            if (nodeErr?.code === 'ENOENT' || String(ffmpegErr).includes('ENOENT')) {
              res.status(503).json({
                error:
                  'iPhone M4R encoder is unavailable on this host. Switch Format to MP3 or WAV to download immediately.',
              });
              return;
            }
            throw ffmpegErr;
          }
        }

        res.setHeader(
          'Content-Type',
          format === 'm4r' ? 'audio/x-m4r' : 'audio/mpeg'
        );
        res.send(encoded);
      } catch (err) {
        console.error('Transcode error:', err);
        recordAnalyticsEvent({
          eventType: 'ringtone_export',
          status: 'failed',
          ip,
          exportFormat: format,
          errorMessage: err instanceof Error ? err.message : 'Transcode failed',
        });
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to transcode ringtone audio.',
        });
      } finally {
        await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  );

  const isPageNavigationPath = (rawPath: string): boolean => {
    const p = rawPath || '/';
    if (
      p.startsWith('/api/') ||
      p.startsWith('/@') ||
      p.startsWith('/src/') ||
      p.startsWith('/node_modules/') ||
      p.startsWith('/assets/') ||
      p.startsWith('/.well-known/')
    ) {
      return false;
    }
    if (p === '/sw.js' || p === '/dev-sw.js' || p.startsWith('/workbox-')) {
      return false;
    }
    if (/\.[a-z0-9]{1,8}$/i.test(p)) {
      return false;
    }
    return true;
  };

  if (process.env.NODE_ENV !== 'production') {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // When HMR is disabled behind reverse proxies, serve a WebSocket-free /@vite/client stub
    // so CSS modules (updateStyle/removeStyle) still work without triggering WebSocket errors.
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`
const sheetsMap = new Map();
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || !queryToInject) return url;
  const hashIndex = url.indexOf('#');
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex);
  const urlWithoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const sep = urlWithoutHash.includes('?') ? '&' : '?';
  return urlWithoutHash + sep + queryToInject + hash;
}
`);
      });
    }

    // Serve real HTML pages with route-specific SEO tags (200) and real 404 status for unknown routes
    app.get('*', async (req, res, next) => {
      const reqPath = req.path || '/';
      if (!isPageNavigationPath(reqPath)) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const template = await fs.promises.readFile(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const baseUrl = resolvePublicBaseUrl(req);
        const { isKnownRoute } = resolvePageMeta(reqPath);
        const html = injectSeoHeadTags(transformed, baseUrl, reqPath);
        res
          .status(isKnownRoute ? 200 : 404)
          .setHeader('Content-Type', 'text/html; charset=utf-8')
          .send(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distIndexPath = path.join(distPath, 'index.html');
    const cachedDistIndexHtml = await fs.promises
      .readFile(distIndexPath, 'utf-8')
      .catch(() => null);

    app.use(
      express.static(distPath, {
        index: false,
        maxAge: '1d',
      })
    );

    app.get('*', (req, res) => {
      const reqPath = req.path || '/';
      if (!isPageNavigationPath(reqPath)) {
        res.status(404).type('text/plain').send('Not Found');
        return;
      }
      const { isKnownRoute } = resolvePageMeta(reqPath);
      const statusCode = isKnownRoute ? 200 : 404;
      if (cachedDistIndexHtml) {
        const baseUrl = resolvePublicBaseUrl(req);
        const html = injectSeoHeadTags(cachedDistIndexHtml, baseUrl, reqPath);
        res.status(statusCode).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
        return;
      }
      res.status(statusCode).sendFile(distIndexPath);
    });
  }

  startAnalyticsFlusher();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ringtone Studio server running on http://0.0.0.0:${PORT}`);
  });

  const handleShutdown = () => {
    void flushAnalyticsBatch().finally(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 2500).unref();
    });
  };
  process.once('SIGTERM', handleShutdown);
  process.once('SIGINT', handleShutdown);
}

createServer();
