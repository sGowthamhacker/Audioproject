import { Mp3Encoder } from '@breezystack/lamejs';
import {
  DEFAULT_FADE_IN_SEC,
  DEFAULT_FADE_OUT_SEC,
  DEFAULT_TARGET_PEAK_LINEAR,
  EqEnhancements,
  EqPresetId,
  StemIsolationMode,
} from '../types/ringtone';

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatTimecodeMs(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const mins = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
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

export function extractWaveformWindowPeaks(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  bucketCount = 340
): number[] {
  const channels = buffer.numberOfChannels;
  const totalLength = buffer.length;
  const sampleRate = buffer.sampleRate;
  if (totalLength === 0 || sampleRate <= 0) return new Array(bucketCount).fill(0.05);

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelData.push(buffer.getChannelData(c));
  }

  // Estimate global max across the whole track so zoom amplitude stays consistent
  let globalMax = 0.0001;
  const globalStride = Math.max(1, Math.floor(totalLength / 4000));
  for (let j = 0; j < totalLength; j += globalStride) {
    let sum = 0;
    for (let c = 0; c < channels; c++) {
      sum += Math.abs(channelData[c][j]);
    }
    const avg = sum / channels;
    if (avg > globalMax) globalMax = avg;
  }

  const startSample = Math.max(0, Math.min(totalLength - 1, Math.floor(startSec * sampleRate)));
  const endSample = Math.max(startSample + 1, Math.min(totalLength, Math.ceil(endSec * sampleRate)));
  const windowLength = endSample - startSample;

  const peaks: number[] = new Array(bucketCount).fill(0);
  for (let i = 0; i < bucketCount; i++) {
    const s0 = startSample + Math.floor((i / bucketCount) * windowLength);
    const s1 = Math.max(
      s0 + 1,
      startSample + Math.floor(((i + 1) / bucketCount) * windowLength)
    );
    let maxAmp = 0;
    const innerStride = Math.max(1, Math.floor((s1 - s0) / 48));
    for (let j = s0; j < s1 && j < totalLength; j += innerStride) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        sum += Math.abs(channelData[c][j]);
      }
      const avg = sum / channels;
      if (avg > maxAmp) maxAmp = avg;
    }
    peaks[i] = Math.max(0.04, Math.min(1, maxAmp / globalMax));
  }

  return peaks;
}

export interface AcousticWindow {
  t0: number;
  t1: number;
  energy: number; // 0-100 normalized RMS loudness
  beatPunch: number; // 0-100 transient / beat intensity
  brightness: number; // 0-100 zero-crossing spectral brightness (low=bass/warm, high=vocals/treble)
}

export function extractAcousticTimeline(buffer: AudioBuffer): AcousticWindow[] {
  const duration = buffer.duration;
  const sampleRate = buffer.sampleRate;
  const totalLength = buffer.length;
  if (duration <= 0 || totalLength === 0 || sampleRate <= 0) return [];

  const mono = buffer.getChannelData(0);
  const windowSec = Math.max(4, Math.ceil(duration / 42));
  const rawWindows: Array<{ t0: number; t1: number; rms: number; onset: number; zcr: number }> = [];

  for (let t0 = 0; t0 < duration - 0.5; t0 += windowSec) {
    const t1 = Math.min(duration, t0 + windowSec);
    const s0 = Math.max(0, Math.floor(t0 * sampleRate));
    const s1 = Math.min(totalLength, Math.floor(t1 * sampleRate));
    const count = Math.max(1, s1 - s0);
    const stride = Math.max(1, Math.floor(count / 2400));

    let sumSq = 0;
    let prevAbs = 0;
    let onsetSum = 0;
    let zeroCrossings = 0;
    let prevSample = mono[s0] || 0;
    let sampled = 0;

    for (let i = s0; i < s1; i += stride) {
      const sample = mono[i];
      const abs = Math.abs(sample);
      sumSq += sample * sample;
      onsetSum += Math.max(0, abs - prevAbs);
      if ((sample >= 0 && prevSample < 0) || (sample < 0 && prevSample >= 0)) {
        zeroCrossings++;
      }
      prevAbs = abs;
      prevSample = sample;
      sampled++;
    }

    const rms = Math.sqrt(sumSq / Math.max(1, sampled));
    const onset = onsetSum / Math.max(1, sampled);
    const zcr = zeroCrossings / Math.max(1, sampled);

    rawWindows.push({
      t0: Number(t0.toFixed(1)),
      t1: Number(t1.toFixed(1)),
      rms,
      onset,
      zcr,
    });
  }

  const maxRms = Math.max(0.0001, ...rawWindows.map((w) => w.rms));
  const maxOnset = Math.max(0.0001, ...rawWindows.map((w) => w.onset));
  const maxZcr = Math.max(0.0001, ...rawWindows.map((w) => w.zcr));

  return rawWindows.map((w) => ({
    t0: w.t0,
    t1: w.t1,
    energy: Math.round((w.rms / maxRms) * 100),
    beatPunch: Math.round((w.onset / maxOnset) * 100),
    brightness: Math.round((w.zcr / maxZcr) * 100),
  }));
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
    originalBlob.size <= 4.5 * 1024 * 1024 &&
    compressedTypes.has(originalBlob.type.toLowerCase())
  ) {
    const buf = await originalBlob.arrayBuffer();
    return {
      base64: arrayBufferToBase64(buf),
      mimeType: originalBlob.type.toLowerCase() === 'audio/mp3' ? 'audio/mpeg' : originalBlob.type.toLowerCase(),
    };
  }

  // Resample to compact mono WAV (8-12kHz capped at ~4.5 MB) to keep latency & payload size low
  const duration = decodedBuffer.duration;
  const maxBytes = 4_500_000;
  const targetSampleRate = Math.max(
    8000,
    Math.min(12000, Math.floor(maxBytes / (2 * Math.max(1, duration))))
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

function normalizeEqEnhancements(eq: EqPresetId | EqEnhancements): EqEnhancements {
  if (typeof eq !== 'string') {
    return eq;
  }
  return {
    bassBoost: eq === 'bass',
    vocalClarity: eq === 'vocal',
    trebleLift: eq === 'treble',
  };
}

function connectWithEqPreset(
  ctx: OfflineAudioContext,
  source: AudioNode,
  destination: AudioNode,
  eqSettings: EqPresetId | EqEnhancements
): void {
  const { bassBoost, vocalClarity, trebleLift } = normalizeEqEnhancements(eqSettings);

  if (!bassBoost && !vocalClarity && !trebleLift) {
    source.connect(destination);
    return;
  }

  let tail: AudioNode = source;
  const attach = (node: AudioNode) => {
    tail.connect(node);
    tail = node;
  };

  if (bassBoost) {
    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 110;
    lowShelf.gain.value = 5.5;
    attach(lowShelf);

    const mudTrim = ctx.createBiquadFilter();
    mudTrim.type = 'peaking';
    mudTrim.frequency.value = 260;
    mudTrim.Q.value = 1.0;
    mudTrim.gain.value = -1.5;
    attach(mudTrim);
  }

  if (vocalClarity) {
    // Only apply 85 Hz sub-cut when bassBoost isn't active so combined Bass + Vocal stays punchy
    if (!bassBoost) {
      const rumbleCut = ctx.createBiquadFilter();
      rumbleCut.type = 'highpass';
      rumbleCut.frequency.value = 85;
      rumbleCut.Q.value = 0.7;
      attach(rumbleCut);
    }

    const midWarmth = ctx.createBiquadFilter();
    midWarmth.type = 'peaking';
    midWarmth.frequency.value = 1150;
    midWarmth.Q.value = 0.9;
    midWarmth.gain.value = 2.0;
    attach(midWarmth);

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2500;
    presence.Q.value = 1.1;
    presence.gain.value = 4.5;
    attach(presence);
  }

  if (trebleLift) {
    const highShelf = ctx.createBiquadFilter();
    highShelf.type = 'highshelf';
    highShelf.frequency.value = 5200;
    highShelf.gain.value = 5.0;
    attach(highShelf);

    const airPeak = ctx.createBiquadFilter();
    airPeak.type = 'peaking';
    airPeak.frequency.value = 9500;
    airPeak.Q.value = 0.8;
    airPeak.gain.value = 2.5;
    attach(airPeak);
  }

  tail.connect(destination);
}

function fftInPlace(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (sign * 2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uIdx = i + j;
        const vIdx = uIdx + half;
        const vRe = re[vIdx] * wRe - im[vIdx] * wIm;
        const vIm = re[vIdx] * wIm + im[vIdx] * wRe;
        re[vIdx] = re[uIdx] - vRe;
        im[vIdx] = im[uIdx] - vIm;
        re[uIdx] += vRe;
        im[uIdx] += vIm;
        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

export function normalizeStemBalance(value: number | StemIsolationMode): number {
  if (typeof value === 'number') {
    return Math.max(-100, Math.min(100, Math.round(value)));
  }
  if (value === 'vocal_remover') return -100;
  if (value === 'bgm_remover') return 100;
  return 0;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function medianInScratch(buf: Float32Array, len: number): number {
  for (let i = 1; i < len; i++) {
    const val = buf[i];
    let j = i - 1;
    while (j >= 0 && buf[j] > val) {
      buf[j + 1] = buf[j];
      j--;
    }
    buf[j + 1] = val;
  }
  return buf[len >> 1] || 0;
}

function isolateClipStem(
  sourceBuffer: AudioBuffer,
  safeStart: number,
  safeEnd: number,
  stemBalanceRaw: number
): AudioBuffer {
  const balance = Math.max(-100, Math.min(100, stemBalanceRaw));
  const isVocalRemoval = balance < 0;
  const amount = Math.abs(balance) / 100; // 0..1

  const sampleRate = sourceBuffer.sampleRate;
  const clipDuration = safeEnd - safeStart;
  const frameCount = Math.max(1, Math.floor(clipDuration * sampleRate));
  const startSample = Math.max(0, Math.floor(safeStart * sampleRate));
  const outChannels = Math.min(2, sourceBuffer.numberOfChannels);

  const srcLeft = sourceBuffer.getChannelData(0);
  const srcRight = outChannels > 1 ? sourceBuffer.getChannelData(1) : srcLeft;

  const leftSlice = new Float32Array(frameCount);
  const rightSlice = new Float32Array(frameCount);
  let midEnergy = 0;
  let sideEnergy = 0;

  for (let i = 0; i < frameCount; i++) {
    const idx = startSample + i;
    const l = idx < srcLeft.length ? srcLeft[idx] : 0;
    const r = idx < srcRight.length ? srcRight[idx] : 0;
    leftSlice[i] = l;
    rightSlice[i] = r;
    const mid = 0.5 * (l + r);
    const side = 0.5 * (l - r);
    midEnergy += mid * mid;
    sideEnergy += side * side;
  }

  const hasStereoWidth = outChannels >= 2 && sideEnergy > midEnergy * 0.004;

  const N = 2048;
  const H = 512;
  const halfN = N >> 1;
  const binsCount = halfN + 1;
  const numFrames = Math.max(1, Math.floor((frameCount + H - 1) / H));

  const hann = new Float32Array(N);
  for (let n = 0; n < N; n++) {
    hann[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / N));
  }

  const outL = new Float32Array(frameCount);
  const outR = new Float32Array(frameCount);
  const normAcc = new Float32Array(frameCount);

  const lRe = new Float32Array(N);
  const lIm = new Float32Array(N);
  const rRe = new Float32Array(N);
  const rIm = new Float32Array(N);

  // 7-frame centered lookahead ring buffer for real Harmonic/Percussive Separation (HPSS)
  const WIN_T = 7;
  const HALF_T = 3;
  const ringMidRe = Array.from({ length: WIN_T }, () => new Float32Array(binsCount));
  const ringMidIm = Array.from({ length: WIN_T }, () => new Float32Array(binsCount));
  const ringSideRe = Array.from({ length: WIN_T }, () => new Float32Array(binsCount));
  const ringSideIm = Array.from({ length: WIN_T }, () => new Float32Array(binsCount));
  const ringMidMag = Array.from({ length: WIN_T }, () => new Float32Array(binsCount));
  const ringSideMag = Array.from({ length: WIN_T }, () => new Float32Array(binsCount));
  const ringCoh = Array.from({ length: WIN_T }, () => new Float32Array(binsCount));

  const freqPerBin = sampleRate / N;
  const kVocalLow = Math.max(1, Math.floor(175 / freqPerBin));
  const kVocalHigh = Math.min(halfN, Math.ceil(4800 / freqPerBin));
  const kVoiceCoreLow = Math.max(1, Math.floor(220 / freqPerBin));
  const kVoiceCoreHigh = Math.min(halfN, Math.ceil(3200 / freqPerBin));

  const scratch = new Float32Array(16);
  const hTime = new Float32Array(binsCount);
  const pFreq = new Float32Array(binsCount);
  const smoothedCoh = new Float32Array(binsCount);
  const rawMidGain = new Float32Array(binsCount);
  const rawSideGain = new Float32Array(binsCount);
  const specMidGain = new Float32Array(binsCount);
  const specSideGain = new Float32Array(binsCount);
  const prevMidGain = new Float32Array(binsCount);
  const prevSideGain = new Float32Array(binsCount);
  const vocalBandVals = new Float32Array(Math.max(1, kVocalHigh - kVocalLow + 1));

  prevMidGain.fill(1.0);
  prevSideGain.fill(1.0);

  const pushFrameIntoRing = (fIdx: number) => {
    const slot = fIdx % WIN_T;
    const frameStart = fIdx * H;
    lRe.fill(0);
    lIm.fill(0);
    rRe.fill(0);
    rIm.fill(0);

    const copyLen = Math.min(N, frameCount - frameStart);
    for (let n = 0; n < copyLen; n++) {
      const win = hann[n];
      lRe[n] = leftSlice[frameStart + n] * win;
      rRe[n] = rightSlice[frameStart + n] * win;
    }

    fftInPlace(lRe, lIm, false);
    fftInPlace(rRe, rIm, false);

    const mReOut = ringMidRe[slot];
    const mImOut = ringMidIm[slot];
    const sReOut = ringSideRe[slot];
    const sImOut = ringSideIm[slot];
    const mMagOut = ringMidMag[slot];
    const sMagOut = ringSideMag[slot];
    const cohOut = ringCoh[slot];

    for (let k = 0; k <= halfN; k++) {
      const lr = lRe[k];
      const li = lIm[k];
      const rr = rRe[k];
      const ri = rIm[k];

      const mRe = 0.5 * (lr + rr);
      const mIm = 0.5 * (li + ri);
      const sRe = 0.5 * (lr - rr);
      const sIm = 0.5 * (li - ri);

      mReOut[k] = mRe;
      mImOut[k] = mIm;
      sReOut[k] = sRe;
      sImOut[k] = sIm;
      mMagOut[k] = Math.hypot(mRe, mIm);
      sMagOut[k] = Math.hypot(sRe, sIm);

      const lPow = lr * lr + li * li;
      const rPow = rr * rr + ri * ri;
      const dot = lr * rr + li * ri;
      cohOut[k] = Math.max(0, Math.min(1, (2 * dot) / (lPow + rPow + 1e-10)));
    }
  };

  // Pre-fill initial lookahead frames
  const initialLookahead = Math.min(numFrames, HALF_T);
  for (let f = 0; f < initialLookahead; f++) {
    pushFrameIntoRing(f);
  }

  for (let f = 0; f < numFrames; f++) {
    if (f + HALF_T < numFrames) {
      pushFrameIntoRing(f + HALF_T);
    }

    const slot = f % WIN_T;
    const mReArr = ringMidRe[slot];
    const mImArr = ringMidIm[slot];
    const sReArr = ringSideRe[slot];
    const sImArr = ringSideIm[slot];
    const mMagArr = ringMidMag[slot];
    const sMagArr = ringSideMag[slot];
    const cohCenter = ringCoh[slot];

    const tMin = Math.max(0, f - HALF_T);
    const tMax = Math.min(numFrames - 1, f + HALF_T);
    const prevSlot = Math.max(0, f - 1) % WIN_T;
    const nextSlot = Math.min(numFrames - 1, f + 1) % WIN_T;

    // 1. Temporal HPSS median (H), Frequency continuum median (P), Coherence smoothing & noise floor
    let vIdx = 0;
    let voiceCoreCenterSum = 0;
    let voiceCoreTotalSum = 0;

    for (let k = 0; k <= halfN; k++) {
      // Temporal median across up to 7 adjacent frames (~80ms)
      let tLen = 0;
      for (let t = tMin; t <= tMax; t++) {
        scratch[tLen++] = ringMidMag[t % WIN_T][k];
      }
      hTime[k] = medianInScratch(scratch, tLen);

      // Frequency median across 13 adjacent bins (~280Hz) for percussive/pad continuum
      const kMin = Math.max(0, k - 6);
      const kMax = Math.min(halfN, k + 6);
      let fLen = 0;
      for (let fk = kMin; fk <= kMax; fk++) {
        scratch[fLen++] = mMagArr[fk];
      }
      pFreq[k] = medianInScratch(scratch, fLen);

      // 3-bin + 3-frame smoothed coherence
      const prevK = k > 0 ? k - 1 : 0;
      const nextK = k < halfN ? k + 1 : halfN;
      const specCoh = 0.25 * cohCenter[prevK] + 0.5 * cohCenter[k] + 0.25 * cohCenter[nextK];
      const tempCoh =
        0.25 * ringCoh[prevSlot][k] + 0.5 * specCoh + 0.25 * ringCoh[nextSlot][k];
      smoothedCoh[k] = tempCoh;

      const mMag = mMagArr[k];
      if (k >= kVocalLow && k <= kVocalHigh) {
        vocalBandVals[vIdx++] = mMag;
      }
      if (k >= kVoiceCoreLow && k <= kVoiceCoreHigh) {
        const sMag = sMagArr[k];
        voiceCoreCenterSum += mMag * tempCoh;
        voiceCoreTotalSum += mMag + sMag;
      }
    }

    let noiseFloor = 0;
    if (vIdx > 4) {
      const sortedSlice = vocalBandVals.subarray(0, vIdx).slice().sort();
      noiseFloor = sortedSlice[Math.floor(vIdx * 0.44)] || 0;
    }

    // Whole-frame vocal presence indicator (0..1) to mute accompaniment-only gaps in A Cappella
    const frameVocalRatio =
      voiceCoreTotalSum > 1e-6 ? voiceCoreCenterSum / voiceCoreTotalSum : 0;
    const framePresence = hasStereoWidth
      ? smoothstep(0.32, 0.64, frameVocalRatio)
      : 1.0;

    // 2. Compute per-bin target Mid & Side gains
    for (let k = 0; k <= halfN; k++) {
      const freq = k * freqPerBin;
      const coh = smoothedCoh[k];
      const mMag = mMagArr[k];
      const sMag = sMagArr[k];
      const mPow = mMag * mMag;
      const sPow = sMag * sMag;

      const Hval = hTime[k];
      const Pval = pFreq[k];
      const hPow = Hval * Hval;
      const pPow = Pval * Pval;
      const harmRatio = hPow / (hPow + pPow + 1e-12); // ~1 for tonal/vocal, ~0 for drums/snare

      let midGain = 1.0;
      let sideGain = 1.0;

      if (isVocalRemoval) {
        // Vocal Remover + BGM Boost
        if (!hasStereoWidth) {
          const vocalBandFactor =
            smoothstep(160, 300, freq) * (1 - smoothstep(3400, 5200, freq));
          const harmonicCut = 0.35 + 0.65 * harmRatio;
          const bassLift = freq < 180 ? 1 + amount * 0.24 : 1.0;
          midGain = Math.max(0.06, (1 - amount * 0.88 * vocalBandFactor * harmonicCut) * bassLift);
          sideGain = midGain;
        } else {
          const bassKeep = 1 - smoothstep(125, 205, freq);
          const airKeep = smoothstep(6800, 9200, freq);
          const bandWeight = Math.max(0, 1 - bassKeep) * Math.max(0.3, 1 - airKeep * 0.7);

          const cohMask = smoothstep(0.36, 0.76, coh);
          const wienerCenter = Math.max(0, mPow - 0.85 * sPow) / (mPow + sPow + 1e-12);
          const centerProb = Math.min(1, 0.68 * cohMask + 0.32 * wienerCenter);

          // Protect percussive drum hits while carving harmonic center vocals
          const vocalMask = centerProb * (0.24 + 0.76 * harmRatio) * bandWeight;
          const subBoost = bassKeep * amount * 0.18;

          midGain = Math.max(0.022, 1 - amount * 0.975 * vocalMask + subBoost);
          // Expand stereo BGM cleanly while taming vocal reverb shimmer in mid-vocal bands
          const reverbTame = 1 - 0.16 * amount * vocalMask * framePresence;
          sideGain = (1 + amount * 0.4) * reverbTame;
        }
      } else {
        // BGM Remover + Clean A Cappella
        if (!hasStereoWidth) {
          const hp = smoothstep(165, 285, freq);
          const lp = 1 - smoothstep(4200, 6400, freq);
          const harmProminence = smoothstep(0.85, 1.55, mMag / (Pval + 1e-6));
          const gate =
            noiseFloor > 1e-6 ? smoothstep(noiseFloor * 0.95, noiseFloor * 2.25, mMag) : 1.0;
          const isoGain = hp * lp * (0.2 + 0.8 * harmRatio * harmProminence) * (0.06 + 0.94 * gate) * 1.25;
          midGain = (1 - amount) * 1.0 + amount * isoGain;
          sideGain = midGain;
        } else {
          const hp = smoothstep(150, 270, freq);
          const lp = 1 - smoothstep(4500, 6600, freq);

          const cohFocus = Math.pow(smoothstep(0.55, 0.88, coh), 1.45);
          const wienerVocal = Math.max(0, mPow - 1.15 * sPow) / (mPow + sPow + 1e-12);
          const spatialMask = cohFocus * (0.35 + 0.65 * wienerVocal);

          // Separate tonal vocal harmonics from centered drums & flat synth pads
          const harmFocus = 0.18 + 0.82 * Math.pow(harmRatio, 0.85);
          const harmProminence = 0.28 + 0.72 * smoothstep(0.88, 1.68, mMag / (Pval + 1e-6));
          const floorGate =
            noiseFloor > 1e-6 ? smoothstep(noiseFloor * 0.9, noiseFloor * 2.25, mMag) : 1.0;
          const formantsLift = freq >= 360 && freq <= 3300 ? 1.22 : 0.9;

          const acapellaMid =
            hp *
            lp *
            spatialMask *
            harmFocus *
            harmProminence *
            (0.03 + 0.97 * floorGate) *
            (0.14 + 0.86 * framePresence) *
            formantsLift;

          midGain = (1 - amount) * 1.0 + amount * acapellaMid;
          sideGain = Math.max(0, 1 - amount);
        }
      }

      rawMidGain[k] = midGain;
      rawSideGain[k] = sideGain;
    }

    // 3. Smooth gain curves across 3 frequency bins + temporal EMA to eliminate musical-noise chirps
    for (let k = 0; k <= halfN; k++) {
      const kPrev = k > 0 ? k - 1 : 0;
      const kNext = k < halfN ? k + 1 : halfN;
      const mSpec = 0.22 * rawMidGain[kPrev] + 0.56 * rawMidGain[k] + 0.22 * rawMidGain[kNext];
      const sSpec = 0.22 * rawSideGain[kPrev] + 0.56 * rawSideGain[k] + 0.22 * rawSideGain[kNext];

      const mFinal = f === 0 ? mSpec : 0.35 * prevMidGain[k] + 0.65 * mSpec;
      const sFinal = f === 0 ? sSpec : 0.35 * prevSideGain[k] + 0.65 * sSpec;

      specMidGain[k] = mFinal;
      specSideGain[k] = sFinal;
      prevMidGain[k] = mFinal;
      prevSideGain[k] = sFinal;
    }

    // 4. Reconstruct stereo spectrum & overlap-add
    for (let k = 0; k <= halfN; k++) {
      const midGain = specMidGain[k];
      const sideGain = specSideGain[k];

      const mRe = mReArr[k];
      const mIm = mImArr[k];
      const sRe = sReArr[k];
      const sIm = sImArr[k];

      const newLRe = midGain * mRe + sideGain * sRe;
      const newLIm = midGain * mIm + sideGain * sIm;
      const newRRe = midGain * mRe - sideGain * sRe;
      const newRIm = midGain * mIm - sideGain * sIm;

      lRe[k] = newLRe;
      lIm[k] = newLIm;
      rRe[k] = newRRe;
      rIm[k] = newRIm;

      if (k > 0 && k < halfN) {
        const mirror = N - k;
        lRe[mirror] = newLRe;
        lIm[mirror] = -newLIm;
        rRe[mirror] = newRRe;
        rIm[mirror] = -newRIm;
      }
    }

    fftInPlace(lRe, lIm, true);
    fftInPlace(rRe, rIm, true);

    const frameStart = f * H;
    const copyLen = Math.min(N, frameCount - frameStart);
    for (let n = 0; n < copyLen; n++) {
      const outIdx = frameStart + n;
      const win = hann[n];
      outL[outIdx] += lRe[n] * win;
      outR[outIdx] += rRe[n] * win;
      normAcc[outIdx] += win * win;
    }
  }

  for (let i = 0; i < frameCount; i++) {
    const denom = Math.max(1e-5, normAcc[i]);
    outL[i] /= denom;
    outR[i] /= denom;
  }

  const outBuf = new AudioBuffer({
    length: frameCount,
    numberOfChannels: outChannels,
    sampleRate,
  });
  outBuf.copyToChannel(outL, 0);
  if (outChannels > 1) {
    outBuf.copyToChannel(outR, 1);
  }
  return outBuf;
}

export async function renderMasteredRingtoneBuffer(
  sourceBuffer: AudioBuffer,
  startSec: number,
  endSec: number,
  eqSettings: EqPresetId | EqEnhancements = 'flat',
  stemBalanceOrMode: number | StemIsolationMode = 0
): Promise<AudioBuffer> {
  const safeStart = Math.max(0, Math.min(sourceBuffer.duration - 0.5, startSec));
  const safeEnd = Math.max(safeStart + 0.5, Math.min(sourceBuffer.duration, endSec));
  const clipDuration = safeEnd - safeStart;
  const stemBalance = normalizeStemBalance(stemBalanceOrMode);

  const workingBuffer =
    stemBalance === 0
      ? sourceBuffer
      : isolateClipStem(sourceBuffer, safeStart, safeEnd, stemBalance);
  const offsetInsideWorking = stemBalance === 0 ? safeStart : 0;

  const sampleRate = workingBuffer.sampleRate;
  const numChannels = Math.min(2, workingBuffer.numberOfChannels);
  const frameCount = Math.max(1, Math.floor(clipDuration * sampleRate));

  const offline = new OfflineAudioContext(numChannels, frameCount, sampleRate);
  const src = offline.createBufferSource();
  src.buffer = workingBuffer;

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

  connectWithEqPreset(offline, src, gain, eqSettings);
  gain.connect(offline.destination);
  src.start(0, offsetInsideWorking, clipDuration);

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
    const normGain = Math.min(6.0, DEFAULT_TARGET_PEAK_LINEAR / peak);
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
  endSec: number,
  eqSettings: EqPresetId | EqEnhancements = 'flat',
  stemBalanceOrMode: number | StemIsolationMode = 0
): Promise<Blob> {
  const mastered = await renderMasteredRingtoneBuffer(
    sourceBuffer,
    startSec,
    endSec,
    eqSettings,
    stemBalanceOrMode
  );
  const wav = encodeAudioBufferToWav(mastered);
  return new Blob([wav], { type: 'audio/wav' });
}

export function encodeAudioBufferToMp3Blob(buffer: AudioBuffer, kbps = 320): Blob {
  const channels = Math.max(1, Math.min(2, buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;

  const leftFloat = buffer.getChannelData(0);
  const leftInt16 = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, leftFloat[i]));
    leftInt16[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }

  let rightInt16: Int16Array | undefined;
  if (channels > 1) {
    const rightFloat = buffer.getChannelData(1);
    rightInt16 = new Int16Array(length);
    for (let i = 0; i < length; i++) {
      const s = Math.max(-1, Math.min(1, rightFloat[i]));
      rightInt16[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    }
  }

  const encoder = new Mp3Encoder(channels, sampleRate, kbps);
  const mp3Parts: Uint8Array<ArrayBuffer>[] = [];
  const blockSize = 1152;

  for (let i = 0; i < length; i += blockSize) {
    const end = Math.min(length, i + blockSize);
    const lChunk = leftInt16.subarray(i, end);
    const encoded = rightInt16
      ? encoder.encodeBuffer(lChunk, rightInt16.subarray(i, end))
      : encoder.encodeBuffer(lChunk);
    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Parts.push(new Uint8Array(flushed));
  }

  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}

export async function renderMasteredRingtoneMp3Blob(
  sourceBuffer: AudioBuffer,
  startSec: number,
  endSec: number,
  eqSettings: EqPresetId | EqEnhancements = 'flat',
  stemBalanceOrMode: number | StemIsolationMode = 0,
  kbps = 320
): Promise<Blob> {
  const mastered = await renderMasteredRingtoneBuffer(
    sourceBuffer,
    startSec,
    endSec,
    eqSettings,
    stemBalanceOrMode
  );
  return encodeAudioBufferToMp3Blob(mastered, kbps);
}
