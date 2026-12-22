export type MoodId =
  | 'sad'
  | 'happy'
  | 'motivational'
  | 'romantic'
  | 'mass'
  | 'energetic'
  | 'peaceful';

export type EnergyLevel = 'Low' | 'Medium' | 'High' | 'Peak';

export type ExportFormat = 'wav' | 'mp3' | 'm4r';

export interface MoodCategoryMeta {
  id: MoodId;
  label: string;
  descriptor: string;
}

export const MOOD_CATEGORIES: MoodCategoryMeta[] = [
  {
    id: 'motivational',
    label: 'Motivational',
    descriptor: 'Anthemic chorus, uplifting lyrics, rising percussion',
  },
  {
    id: 'mass',
    label: 'Mass / Attitude',
    descriptor: 'Heavy bass drop, swagger hooks, punchy entrance theme',
  },
  {
    id: 'energetic',
    label: 'Energetic',
    descriptor: 'High-tempo groove, driving beat drop, electric peak',
  },
  {
    id: 'romantic',
    label: 'Romantic',
    descriptor: 'Warm melodic hook, expressive vocals, intimate phrasing',
  },
  {
    id: 'happy',
    label: 'Happy / Jolly',
    descriptor: 'Bright major chords, bouncy rhythm, cheerful refrain',
  },
  {
    id: 'sad',
    label: 'Sad',
    descriptor: 'Emotional bridge, minor harmonies, heartfelt lyric peak',
  },
  {
    id: 'peaceful',
    label: 'Peaceful',
    descriptor: 'Ambient acoustics, gentle melody, calm instrumental flow',
  },
];

export interface RingtoneCandidate {
  id: string;
  title: string;
  sectionType: string;
  startSec: number;
  endSec: number;
  matchedMoods: MoodId[];
  energyLevel: EnergyLevel;
  lyricSnippet: string;
  reason: string;
}

export interface SongSectionItem {
  id: string;
  sectionName: string;
  sectionStartSec: number;
  sectionEndSec: number;
  ringtoneStartSec: number;
  ringtoneEndSec: number;
  primaryMood: MoodId;
  moods: MoodId[];
  energyLevel: EnergyLevel;
  musicalCue: string;
  lyricSnippet: string;
}

export interface SongAnalysisResult {
  songTitleGuess: string;
  detectedLanguage: string;
  estimatedBpm: number;
  musicalKeyFeel: string;
  overallSummary: string;
  topCandidates: RingtoneCandidate[];
  allSections: SongSectionItem[];
}

export interface TrackMetadata {
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  genre?: string;
  codec?: string;
  bitrateKbps?: number;
  fileSizeBytes?: number;
  artworkDataUrl?: string;
}

export interface SavedRingtoneItem {
  id: string;
  trackTitle: string;
  clipTitle: string;
  fileName?: string;
  moods: MoodId[];
  startSec: number;
  endSec: number;
  durationSec: number;
  format: ExportFormat;
  createdAt: string;
}

export const DEFAULT_RINGTONE_DURATION_SEC = 30;
export const DEFAULT_FADE_IN_SEC = 1.5;
export const DEFAULT_FADE_OUT_SEC = 2.0;
export const DEFAULT_TARGET_PEAK_LINEAR = 0.89125; // -1 dBFS ceiling

export type EqPresetId = 'flat' | 'bass' | 'vocal' | 'treble';

export interface EqEnhancements {
  bassBoost: boolean;
  vocalClarity: boolean;
  trebleLift: boolean;
}

export interface EqEnhancementToggleMeta {
  key: keyof EqEnhancements;
  label: string;
  bandFreq: string;
  boostDb: string;
  detail: string;
  accentHex: string;
}

export const EQ_ENHANCEMENT_TOGGLES: EqEnhancementToggleMeta[] = [
  {
    key: 'bassBoost',
    label: 'Bass Boost',
    bandFreq: '110 Hz',
    boostDb: '+5.5 dB',
    detail: 'Deep low-end punch',
    accentHex: '#08CB00',
  },
  {
    key: 'vocalClarity',
    label: 'Vocal Clarity',
    bandFreq: '2.5 kHz',
    boostDb: '+4.5 dB',
    detail: 'Forward lyric presence',
    accentHex: '#97D7FF',
  },
  {
    key: 'trebleLift',
    label: 'Treble Enhancement',
    bandFreq: '5.2 kHz',
    boostDb: '+5.0 dB',
    detail: 'Crisp high shimmer',
    accentHex: '#FFA239',
  },
];

export interface EqPresetMeta {
  id: EqPresetId;
  label: string;
  detail: string;
}

export const EQ_PRESETS: EqPresetMeta[] = [
  { id: 'flat', label: 'Balanced', detail: 'Original studio mix' },
  { id: 'bass', label: 'Bass Boost', detail: 'Deep low-end punch' },
  { id: 'vocal', label: 'Vocal Clarity', detail: 'Forward lyric presence' },
  { id: 'treble', label: 'Treble Lift', detail: 'Crisp high shimmer' },
];

export type StemIsolationMode = 'full' | 'vocal_remover' | 'bgm_remover';

export interface StemIsolationMeta {
  id: StemIsolationMode;
  label: string;
  detail: string;
  balance: number; // -100 (Instrumental/BGM) .. 0 (Original) .. +100 (Vocals/A Cappella)
}

export const STEM_ISOLATION_MODES: StemIsolationMeta[] = [
  {
    id: 'vocal_remover',
    label: 'Vocal Remover (BGM Boost)',
    detail: 'Strip lead vocals, boost instrumental',
    balance: -100,
  },
  {
    id: 'full',
    label: 'Original Mix',
    detail: 'Balanced vocals & music',
    balance: 0,
  },
  {
    id: 'bgm_remover',
    label: 'BGM Remover (A Cappella)',
    detail: 'Isolate clean vocals, cut music',
    balance: 100,
  },
];
