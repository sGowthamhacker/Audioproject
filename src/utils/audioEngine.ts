import {
  DEFAULT_FADE_IN_SEC,
  DEFAULT_FADE_OUT_SEC,
  DEFAULT_TARGET_PEAK_LINEAR,
} from '../types/ringtone';

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export function extractWaveformPeaks(buffer: AudioBuffer, bucketCount = 320): number[] {
  const channels = buffer.numberOfChannels;
  const length = buffer.length;
  if (length === 0) return new Array(bucketCount).fill(0.05);

  const step = Math.max(1, Math.floor(length / bucketCount));
  const peaks: number[] = new Array(bucketCount).fill(0);

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(buffer.getChannelData(c));
  }

  let globalMax = 0.0001;
  for (let i = 0; i < bucketCount; i++) {
    const start = i * step;
    const end = Math.min(length, start + step);
    let maxAmp = 0;
    // Stride samples inside large buckets for instant extraction
    const innerStride = Math.max(1, Math.floor((end - start) / 48));
    for (let j = start; j < end; j += innerStride) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        sum += Math.abs(channelData[c][j]);
      }
      const avg = sum / channels;
      if (avg > maxAmp) maxAmp = avg;
    }
    peaks[i] = maxAmp;
    if (maxAmp > globalMax) globalMax = maxAmp;
  }

  return peaks.map((p) => Math.max(0.04, Math.min(1, p / globalMax)));
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const totalSize = 44 + dataSize;

  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return arrayBuffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function prepareAnalysisPayload(
  decodedBuffer: AudioBuffer,
  originalBlob?: Blob | null
): Promise<{ base64: string; mimeType: string }> {
  const compressedTypes = new Set([
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/m4a',
    'audio/aac',
    'audio/ogg',
    'audio/webm',
  ]);

  if (
    originalBlob &&
    originalBlob.size <= 10 * 1024 * 1024 &&
    compressedTypes.has(originalBlob.type.toLowerCase())
  ) {
    const buf = await originalBlob.arrayBuffer();
    return {
      base64: arrayBufferToBase64(buf),
      mimeType: originalBlob.type.toLowerCase() === 'audio/mp3' ? 'audio/mpeg' : originalBlob.type.toLowerCase(),
    };
  }

  // Resample to compact mono WAV (~12kHz or scaled so payload stays <= ~13 MB)
  const duration = decodedBuffer.duration;
  const maxBytes = 12_500_000;
  const targetSampleRate = Math.max(
    8000,
    Math.min(16000, Math.floor(maxBytes / (2 * Math.max(1, duration))))
  );
  const frameCount = Math.max(1, Math.floor(duration * targetSampleRate));

  const offline = new OfflineAudioContext(1, frameCount, targetSampleRate);
  const src = offline.createBufferSource();
  src.buffer = decodedBuffer;
  src.connect(offline.destination);
  src.start(0);

  const resampled = await offline.startRendering();
  const wavBuf = encodeAudioBufferToWav(resampled);
  return {
    base64: arrayBufferToBase64(wavBuf),
    mimeType: 'audio/wav',
  };
}

function buildCosineFadeCurve(samples: number, fadeIn: boolean): Float32Array {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const t = i / Math.max(1, samples - 1);
    // Smooth half-cosine S-curve from 0 -> 1 or 1 -> 0
    curve[i] = fadeIn
      ? 0.5 * (1 - Math.cos(Math.PI * t))
      : 0.5 * (1 + Math.cos(Math.PI * t));
  }
  return curve;
}

export async function renderMasteredRingtoneBuffer(
  sourceBuffer: AudioBuffer,
  startSec: number,
  endSec: number
): Promise<AudioBuffer> {
  const safeStart = Math.max(0, Math.min(sourceBuffer.duration - 0.5, startSec));
  const safeEnd = Math.max(safeStart + 0.5, Math.min(sourceBuffer.duration, endSec));
  const clipDuration = safeEnd - safeStart;

  const sampleRate = sourceBuffer.sampleRate;
  const numChannels = Math.min(2, sourceBuffer.numberOfChannels);
  const frameCount = Math.max(1, Math.floor(clipDuration * sampleRate));

  const offline = new OfflineAudioContext(numChannels, frameCount, sampleRate);
  const src = offline.createBufferSource();
  src.buffer = sourceBuffer;

  const gain = offline.createGain();
  const fadeInSec = Math.min(DEFAULT_FADE_IN_SEC, clipDuration * 0.25);
  const fadeOutSec = Math.min(DEFAULT_FADE_OUT_SEC, clipDuration * 0.3);

  const fadeInCurve = buildCosineFadeCurve(64, true);
  const fadeOutCurve = buildCosineFadeCurve(64, false);

  gain.gain.setValueAtTime(0, 0);
  if (fadeInSec > 0.02) {
    gain.gain.setValueCurveAtTime(fadeInCurve, 0, fadeInSec);
  } else {
    gain.gain.setValueAtTime(1, 0);
  }

  if (fadeOutSec > 0.02) {
    const fadeOutStart = Math.max(fadeInSec, clipDuration - fadeOutSec);
    gain.gain.setValueAtTime(1, fadeOutStart);
    gain.gain.setValueCurveAtTime(fadeOutCurve, fadeOutStart, fadeOutSec);
  }

  src.connect(gain);
  gain.connect(offline.destination);
  src.start(0, safeStart, clipDuration);

  const rendered = await offline.startRendering();

  // Peak & loudness normalization to -1 dBFS ceiling
  let peak = 0;
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    const data = rendered.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
  }

  if (peak > 0.0001) {
    const normGain = Math.min(4.0, DEFAULT_TARGET_PEAK_LINEAR / peak);
    for (let c = 0; c < rendered.numberOfChannels; c++) {
      const data = rendered.getChannelData(c);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.max(-1, Math.min(1, data[i] * normGain));
      }
    }
  }

  return rendered;
}

export async function renderMasteredRingtoneWavBlob(
  sourceBuffer: AudioBuffer,
  startSec: number,
  endSec: number
): Promise<Blob> {
  const mastered = await renderMasteredRingtoneBuffer(sourceBuffer, startSec, endSec);
  const wav = encodeAudioBufferToWav(mastered);
  return new Blob([wav], { type: 'audio/wav' });
}
