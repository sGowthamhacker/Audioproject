import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import net from 'net';
import dns from 'dns/promises';
import { Ytdl, chooseFormat, parseVideoId, Quality } from '@distube/ytdl-core';
import { GoogleGenAI } from '@google/genai';
import type {
  EnergyLevel,
  MoodId,
  RingtoneCandidate,
  SongAnalysisResult,
  SongSectionItem,
} from './src/types/ringtone.ts';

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

const ytdl = new Ytdl(
  process.env.YOUTUBE_COOKIE ? { cookie: process.env.YOUTUBE_COOKIE } : undefined
);

async function fetchYoutubeOembed(
  youtubeUrl: string
): Promise<{ title: string; author?: string } | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeUrl)}&format=json`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    if (!data.title) return null;
    return { title: data.title, author: data.author_name };
  } catch {
    return null;
  }
}

async function tryInvidiousAudioFallback(
  videoId: string
): Promise<{ buffer: Buffer; mimeType: string; title: string } | null> {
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
        return {
          buffer: Buffer.from(arr),
          mimeType: chosen.type?.split(';')[0] || 'audio/mp4',
          title: payload.title || 'YouTube Audio',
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

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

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

async function createServer() {
  const app = express();

  app.use(express.json({ limit: '28mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/fetch-audio', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Please provide an audio URL or YouTube link.' });
      return;
    }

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
        const title = info.videoDetails?.title || 'YouTube Audio';
        const mimeType = audioFormat.mimeType?.split(';')[0] || 'audio/webm';

        res.setHeader('Content-Type', mimeType);
        res.setHeader('X-Track-Title', encodeURIComponent(title));
        res.setHeader('X-Source-Type', 'youtube');
        res.send(buffer);
        return;
      } catch (err) {
        // Attempt public Invidious relay fallback before reporting block
        const relayResult = await tryInvidiousAudioFallback(videoId);
        if (relayResult) {
          res.setHeader('Content-Type', relayResult.mimeType);
          res.setHeader('X-Track-Title', encodeURIComponent(relayResult.title));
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
        res.status(422).json({
          error: `Audio URL returned HTTP ${upstream.status}. Verify the link is public and points directly to an audio file.`,
        });
        return;
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
        res.status(422).json({
          error:
            'That URL points to a web page instead of a direct audio file. Please paste a direct .mp3, .wav, .m4a, or .ogg link, or upload a file.',
        });
        return;
      }

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength === 0) {
        res.status(422).json({ error: 'The audio URL returned an empty file.' });
        return;
      }
      if (arrayBuf.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
        res.status(413).json({
          error: 'Remote audio file exceeds the 45 MB limit.',
        });
        return;
      }

      const trackTitle = inferTitleFromUrl(parsedUrl);
      res.setHeader('Content-Type', contentType || 'audio/mpeg');
      res.setHeader('X-Track-Title', encodeURIComponent(trackTitle));
      res.setHeader('X-Source-Type', 'url');
      res.send(Buffer.from(arrayBuf));
    } catch (err) {
      res.status(422).json({
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'Timed out while downloading the audio URL.'
            : 'Failed to fetch audio from that URL. Please check the link or upload the file directly.',
      });
    }
  });

  app.post('/api/analyze-song', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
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

      if (!audioBase64 || durationSec <= 0) {
        res.status(400).json({
          error: 'Valid audio data and track duration are required for analysis.',
        });
        return;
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

      const analysisModels = ['gemini-4-hydrogen', 'gemini-helium', 'gemini-3.5-flash-lite'] as const;
      const isTransientOverload = (err: unknown): boolean => {
        const text = err instanceof Error ? err.message : String(err ?? '');
        return /503|UNAVAILABLE|high demand|overloaded|temporarily/i.test(text);
      };

      const callAnalyzeWithModel = (model: string) =>
        ai.interactions.create({
          model,
          store: false,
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

      for (let i = 0; i < analysisModels.length; i++) {
        const model = analysisModels[i];
        try {
          interaction = await callAnalyzeWithModel(model);
          break;
        } catch (modelErr) {
          lastModelErr = modelErr;
          if (!isTransientOverload(modelErr)) {
            throw modelErr;
          }
          // Brief backoff before falling back to next available model
          await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
        }
      }

      if (!interaction) {
        throw lastModelErr ?? new Error('All analysis models are temporarily busy (503).');
      }

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('Gemini returned an empty analysis response.');
      }

      const parsed = JSON.parse(rawText) as Partial<SongAnalysisResult>;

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

      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze song.';
      console.error('Analyze song error:', msg);
      if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error:
            'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error:
            'Gemini API rate limit reached. Please wait a moment and try analyzing again.',
        });
        return;
      }
      if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
        res.status(503).json({
          error:
            'AI analysis models are temporarily experiencing high demand. Please wait a few seconds and click Analyze Song again.',
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  app.post(
    '/api/transcode-ringtone',
    express.raw({ type: 'audio/wav', limit: '20mb' }),
    async (req, res) => {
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

        await new Promise<void>((resolve, reject) => {
          const proc = spawn('ffmpeg', ffmpegArgs);
          let stderr = '';
          proc.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
          });
          proc.on('error', (err) => reject(err));
          proc.on('close', (code) => {
            if (code === 0) {
              resolve();
            } else {
              reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-240)}`));
            }
          });
        });

        const encoded = await fs.promises.readFile(outputPath);
        res.setHeader(
          'Content-Type',
          format === 'm4r' ? 'audio/x-m4r' : 'audio/mpeg'
        );
        res.send(encoded);
      } catch (err) {
        console.error('Transcode error:', err);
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ringtone Studio server running on http://0.0.0.0:${PORT}`);
  });
}

createServer();
