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

export interface SavedRingtoneItem {
  id: string;
  trackTitle: string;
  clipTitle: string;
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
