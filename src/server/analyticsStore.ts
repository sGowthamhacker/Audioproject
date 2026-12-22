import crypto from 'crypto';

export type AnalyticsEventType =
  | 'source_load'
  | 'song_analyze'
  | 'ringtone_export'
  | 'human_verify';

export type AnalyticsEventStatus = 'success' | 'failed';
export type SourceType = 'file' | 'url' | 'youtube';
export type ExportFormatType = 'mp3' | 'm4r' | 'wav';
export type ProviderCategory =
  | 'audio_api'
  | 'ai_model'
  | 'utility_api'
  | 'mood'
  | 'source'
  | 'format';

export interface AnalyticsEventRecord {
  id: string;
  event_type: AnalyticsEventType;
  status: AnalyticsEventStatus;
  source_type?: SourceType | null;
  export_format?: ExportFormatType | null;
  track_title?: string | null;
  moods?: string[] | null;
  duration_sec?: number | null;
  latency_ms?: number | null;
  visitor_hash: string;
  error_message?: string | null;
  provider?: string | null;
  model_used?: string | null;
  is_fallback?: boolean;
  billing_month?: string | null;
  created_at: string;
}

export interface LogEventInput {
  eventType: AnalyticsEventType;
  status: AnalyticsEventStatus;
  ip: string;
  sourceType?: SourceType | null;
  exportFormat?: ExportFormatType | null;
  trackTitle?: string | null;
  moods?: string[] | null;
  durationSec?: number | null;
  latencyMs?: number | null;
  errorMessage?: string | null;
  provider?: string | null;
  modelUsed?: string | null;
  isFallback?: boolean;
}

export interface ProviderUsageInput {
  category: ProviderCategory;
  itemKey: string;
  displayLabel?: string;
  isFallback?: boolean;
  success: boolean;
  latencyMs?: number | null;
}

export interface AdminSummaryFilter {
  rangeDays: number; // 0 = all time
  monthKey?: string; // UTC YYYY-MM
  eventType?: 'all' | AnalyticsEventType;
  status?: 'all' | AnalyticsEventStatus;
  search?: string;
  limit?: number;
}

interface CatalogEntry {
  itemKey: string;
  displayLabel: string;
  isFallback: boolean;
}

export const AUDIO_API_CATALOG: readonly CatalogEntry[] = [
  { itemKey: 'rapidapi_primary', displayLabel: 'RapidAPI Primary (youtube-mp36)', isFallback: false },
  { itemKey: 'rapidapi_fb1', displayLabel: 'RapidAPI Fallback 1 (info-download)', isFallback: true },
  { itemKey: 'rapidapi_fb2', displayLabel: 'RapidAPI Fallback 2 (youtube-mp310)', isFallback: true },
  { itemKey: 'rapidapi_fb3', displayLabel: 'RapidAPI Fallback 3 (youtube-to-mp3)', isFallback: true },
  { itemKey: 'rapidapi_fb4', displayLabel: 'RapidAPI Fallback 4 (media-downloader)', isFallback: true },
  { itemKey: 'rapidapi_fb5', displayLabel: 'RapidAPI Fallback 5 (yt-api)', isFallback: true },
  { itemKey: 'ytdl_direct', displayLabel: 'ytdl Direct Stream', isFallback: true },
  { itemKey: 'invidious_relay', displayLabel: 'Invidious Public Relay', isFallback: true },
  { itemKey: 'direct_url', displayLabel: 'Direct Audio URL Fetch', isFallback: false },
] as const;

export const AI_MODEL_CATALOG: readonly CatalogEntry[] = [
  { itemKey: 'gemini-helium', displayLabel: 'Gemini Helium (Primary)', isFallback: false },
  { itemKey: 'gemini-3.5-flash-lite', displayLabel: 'Gemini 3.5 Flash-Lite', isFallback: true },
  { itemKey: 'gemini-flash-latest', displayLabel: 'Gemini Flash Latest', isFallback: true },
  { itemKey: 'gemini-flash-lite-latest', displayLabel: 'Gemini Flash-Lite Latest', isFallback: true },
  { itemKey: 'gemini-4-hydrogen', displayLabel: 'Gemini 4 Hydrogen', isFallback: true },
  { itemKey: 'openrouter_audio', displayLabel: 'OpenRouter Audio (Omni 30B)', isFallback: true },
  { itemKey: 'openrouter_text', displayLabel: 'OpenRouter Acoustic (:free)', isFallback: true },
  { itemKey: 'analysis_cache', displayLabel: 'Analysis Cache Hit', isFallback: false },
] as const;

export const UTILITY_API_CATALOG: readonly CatalogEntry[] = [
  { itemKey: 'itunes_artwork', displayLabel: 'iTunes Artwork & Metadata API', isFallback: false },
  { itemKey: 'youtube_oembed', displayLabel: 'YouTube oEmbed Lookup', isFallback: true },
  { itemKey: 'ffmpeg_mp3', displayLabel: 'FFmpeg MP3 (320 kbps)', isFallback: false },
  { itemKey: 'ffmpeg_m4r', displayLabel: 'FFmpeg M4R (AAC 256 kbps)', isFallback: false },
  { itemKey: 'js_mp3_fallback', displayLabel: 'Pure-JS MP3 Fallback', isFallback: true },
  { itemKey: 'human_verify', displayLabel: 'Human Verification Check', isFallback: false },
] as const;

export const MOOD_CATALOG: readonly CatalogEntry[] = [
  { itemKey: 'motivational', displayLabel: 'Motivational', isFallback: false },
  { itemKey: 'happy', displayLabel: 'Happy / Jolly', isFallback: false },
  { itemKey: 'sad', displayLabel: 'Sad', isFallback: false },
  { itemKey: 'romantic', displayLabel: 'Romantic', isFallback: false },
  { itemKey: 'mass', displayLabel: 'Mass / Attitude', isFallback: false },
  { itemKey: 'energetic', displayLabel: 'Energetic', isFallback: false },
  { itemKey: 'peaceful', displayLabel: 'Peaceful', isFallback: false },
] as const;

const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() ||
  process.env.VERIFY_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

const VISITOR_SALT =
  process.env.ANALYTICS_SALT?.trim() ||
  process.env.VERIFY_SECRET?.trim() ||
  crypto.randomBytes(16).toString('hex');

const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

interface ProviderMonthlyRow {
  month_key: string;
  category: ProviderCategory;
  item_key: string;
  display_label: string;
  is_fallback: boolean;
  total_calls: number;
  success_calls: number;
  failed_calls: number;
  total_latency_ms: number;
  last_used_at: string;
}

export type LimitCategory = 'audio_api' | 'ai_model' | 'utility_api';
export type QuotaStatus = 'unset' | 'ok' | 'warning' | 'exceeded';
export type QuotaSource = 'live_header' | 'env_override' | 'default_plan' | 'unlimited';

const MAX_MONTHLY_LIMIT = 100_000_000;

interface DefaultQuotaEntry {
  limit: number;
  envVar?: string;
}

// Built-in free-tier monthly baseline limits (auto-overwritten by live provider response headers)
const DEFAULT_MONTHLY_QUOTAS: Record<string, DefaultQuotaEntry> = {
  'audio_api|rapidapi_primary': { limit: 300, envVar: 'RAPIDAPI_PRIMARY_MONTHLY_LIMIT' },
  'audio_api|rapidapi_fb1': { limit: 500, envVar: 'RAPIDAPI_FALLBACK1_MONTHLY_LIMIT' },
  'audio_api|rapidapi_fb2': { limit: 300, envVar: 'RAPIDAPI_FALLBACK2_MONTHLY_LIMIT' },
  'audio_api|rapidapi_fb3': { limit: 100, envVar: 'RAPIDAPI_FALLBACK3_MONTHLY_LIMIT' },
  'audio_api|rapidapi_fb4': { limit: 100, envVar: 'RAPIDAPI_FALLBACK4_MONTHLY_LIMIT' },
  'audio_api|rapidapi_fb5': { limit: 500, envVar: 'RAPIDAPI_FALLBACK5_MONTHLY_LIMIT' },
  'ai_model|openrouter_audio': { limit: 1500, envVar: 'OPENROUTER_MONTHLY_LIMIT' },
  'ai_model|openrouter_text': { limit: 1500, envVar: 'OPENROUTER_MONTHLY_LIMIT' },
};

interface LiveQuotaSnapshot {
  monthKey: string;
  limit: number;
  remaining: number;
  used: number;
  resetAtIso: string | null;
  updatedAtIso: string;
}

const MAX_MEMORY_EVENTS = 500;
const MAX_DB_ACTIVITY_ROWS = Math.max(
  0,
  Math.min(2000, Number.isFinite(Number(process.env.MAX_DB_ACTIVITY_ROWS)) ? Number(process.env.MAX_DB_ACTIVITY_ROWS) : 300)
);
const FLUSH_INTERVAL_MS = 10_000;
const PRUNE_EVERY_N_EVENTS = 25;
const PRUNE_MIN_INTERVAL_MS = 60_000;
const MAX_TRACKED_VISITORS_PER_MONTH = 50_000;
const MAX_TRACKED_VISITORS_PER_DAY = 25_000;

interface RollupCounters {
  total_requests: number;
  songs_loaded: number;
  songs_analyzed: number;
  songs_analyzed_success: number;
  songs_analyzed_failed: number;
  ringtones_exported: number;
  verifications: number;
  errors: number;
  unique_users: number;
  latency_sum_ms: number;
  latency_count: number;
}

interface MonthlyRollupRow extends RollupCounters {
  month_key: string;
  updated_at: string;
}

interface DailyRollupRow extends RollupCounters {
  day: string;
  month_key: string;
  updated_at: string;
}

interface PendingProviderDelta {
  month_key: string;
  category: ProviderCategory;
  item_key: string;
  display_label: string;
  is_fallback: boolean;
  total_delta: number;
  success_delta: number;
  failed_delta: number;
  latency_delta: number;
}

function emptyRollupCounters(): RollupCounters {
  return {
    total_requests: 0,
    songs_loaded: 0,
    songs_analyzed: 0,
    songs_analyzed_success: 0,
    songs_analyzed_failed: 0,
    ringtones_exported: 0,
    verifications: 0,
    errors: 0,
    unique_users: 0,
    latency_sum_ms: 0,
    latency_count: 0,
  };
}

function addRollupDelta(target: RollupCounters, delta: RollupCounters): void {
  target.total_requests += delta.total_requests;
  target.songs_loaded += delta.songs_loaded;
  target.songs_analyzed += delta.songs_analyzed;
  target.songs_analyzed_success += delta.songs_analyzed_success;
  target.songs_analyzed_failed += delta.songs_analyzed_failed;
  target.ringtones_exported += delta.ringtones_exported;
  target.verifications += delta.verifications;
  target.errors += delta.errors;
  target.unique_users += delta.unique_users;
  target.latency_sum_ms += delta.latency_sum_ms;
  target.latency_count += delta.latency_count;
}

function hasNonZeroRollup(c: RollupCounters): boolean {
  return (
    c.total_requests > 0 ||
    c.songs_loaded > 0 ||
    c.songs_analyzed > 0 ||
    c.ringtones_exported > 0 ||
    c.verifications > 0 ||
    c.errors > 0 ||
    c.unique_users > 0
  );
}

function getCurrentDayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

const memoryEvents: AnalyticsEventRecord[] = [];
const memoryProviderMonthly = new Map<string, ProviderMonthlyRow>();
const memoryMonthlyRollups = new Map<string, MonthlyRollupRow>();
const memoryDailyRollups = new Map<string, DailyRollupRow>();
const memoryProviderLimits = new Map<string, number>();
const memoryLiveQuotas = new Map<string, LiveQuotaSnapshot>();

const pendingProviderDeltas = new Map<string, PendingProviderDelta>();
const pendingMonthlyDeltas = new Map<string, MonthlyRollupRow>();
const pendingDailyDeltas = new Map<string, DailyRollupRow>();
const pendingRawEvents: AnalyticsEventRecord[] = [];
const seenVisitorsByMonth = new Map<string, Set<string>>();
const seenVisitorsByDay = new Map<string, Set<string>>();

let rawEventsInsertedSincePrune = 0;
let lastPruneAtMs = 0;
let flushInFlight: Promise<void> | null = null;
let flushTimer: NodeJS.Timeout | null = null;

let memoryAdminPasswordHash: string | null = null;
let lastSupabaseError: string | null = null;
let lastProviderDbError: string | null = null;
let lastRollupDbError: string | null = null;
let usageEventsExtendedColumnsSupported = true;
let providerRpcSupported = true;
let providerDeltaRpcSupported = true;
let monthlyRollupRpcSupported = true;
let dailyRollupRpcSupported = true;
let pruneRpcSupported = true;

export function getCurrentMonthKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getPreviousMonthKey(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return getCurrentMonthKey();
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const d = new Date(Date.UTC(year, monthIdx - 1, 1));
  return getCurrentMonthKey(d);
}

export function getNextMonthResetInfo(now = new Date()): {
  nextResetAtIso: string;
  daysUntilReset: number;
  hoursUntilReset: number;
} {
  const nextMonthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  );
  const diffMs = Math.max(0, nextMonthStart.getTime() - now.getTime());
  const totalHours = Math.ceil(diffMs / (60 * 60 * 1000));
  return {
    nextResetAtIso: nextMonthStart.toISOString(),
    daysUntilReset: Math.floor(totalHours / 24),
    hoursUntilReset: totalHours % 24,
  };
}

function getSupabaseConfig(): { url: string; apiKey: string; keyMode: 'service' | 'anon' } | null {
  const rawUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceKey || anonKey;
  if (!rawUrl || !apiKey) return null;

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      lastSupabaseError = 'SUPABASE_URL must start with https://';
      return null;
    }
    return {
      url: `${parsed.protocol}//${parsed.host}`,
      apiKey,
      keyMode: serviceKey ? 'service' : 'anon',
    };
  } catch {
    lastSupabaseError = 'SUPABASE_URL is not a valid URL.';
    return null;
  }
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function hashVisitorIp(ip: string): string {
  return crypto
    .createHash('sha256')
    .update(`${VISITOR_SALT}:${ip || 'unknown'}`)
    .digest('hex')
    .slice(0, 16);
}

function sanitizeText(raw: string | null | undefined, maxLen: number): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : null;
}

function sanitizeMoodList(moods: string[] | null | undefined): string[] {
  if (!Array.isArray(moods)) return [];
  const allowed = new Set([
    'sad',
    'happy',
    'motivational',
    'romantic',
    'mass',
    'energetic',
    'peaceful',
  ]);
  return Array.from(
    new Set(
      moods
        .map((m) => String(m || '').toLowerCase().trim())
        .filter((m) => allowed.has(m))
    )
  ).slice(0, 7);
}

function lookupCatalogMeta(category: ProviderCategory, itemKey: string): {
  label: string;
  isFallback: boolean;
} {
  const catalog =
    category === 'audio_api'
      ? AUDIO_API_CATALOG
      : category === 'ai_model'
        ? AI_MODEL_CATALOG
        : category === 'utility_api'
          ? UTILITY_API_CATALOG
          : category === 'mood'
            ? MOOD_CATALOG
            : [];
  const found = catalog.find((c) => c.itemKey === itemKey);
  if (found) return { label: found.displayLabel, isFallback: found.isFallback };
  return { label: itemKey, isFallback: category === 'ai_model' && itemKey !== 'gemini-helium' };
}

async function supabaseRequest(
  pathWithQuery: string,
  init: RequestInit = {},
  timeoutMs = 5000
): Promise<Response> {
  const cfg = getSupabaseConfig();
  if (!cfg) throw new Error('Supabase is not configured.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${pathWithQuery}`, {
      ...init,
      signal: controller.signal,
      headers: {
        apikey: cfg.apiKey,
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    if (res.ok) {
      lastSupabaseError = null;
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export function recordProviderUsage(input: ProviderUsageInput): void {
  const itemKey = sanitizeText(input.itemKey, 120);
  if (!itemKey) return;
  const meta = lookupCatalogMeta(input.category, itemKey);
  const displayLabel = sanitizeText(input.displayLabel, 120) || meta.label;
  const isFallback = typeof input.isFallback === 'boolean' ? input.isFallback : meta.isFallback;
  const latencyMs =
    typeof input.latencyMs === 'number' && Number.isFinite(input.latencyMs) && input.latencyMs > 0
      ? Math.round(input.latencyMs)
      : 0;
  const nowIso = new Date().toISOString();
  const monthKey = getCurrentMonthKey();

  const memKey = `${monthKey}|${input.category}|${itemKey}`;
  const existing = memoryProviderMonthly.get(memKey);
  if (existing) {
    existing.total_calls += 1;
    existing.success_calls += input.success ? 1 : 0;
    existing.failed_calls += input.success ? 0 : 1;
    existing.total_latency_ms += latencyMs;
    existing.last_used_at = nowIso;
    existing.display_label = displayLabel;
    existing.is_fallback = isFallback;
  } else {
    memoryProviderMonthly.set(memKey, {
      month_key: monthKey,
      category: input.category,
      item_key: itemKey,
      display_label: displayLabel,
      is_fallback: isFallback,
      total_calls: 1,
      success_calls: input.success ? 1 : 0,
      failed_calls: input.success ? 0 : 1,
      total_latency_ms: latencyMs,
      last_used_at: nowIso,
    });
  }

  if (!getSupabaseConfig() || !providerRpcSupported) return;

  // Merge into pending batch buffer instead of sending 1 HTTP RPC per call
  const pending = pendingProviderDeltas.get(memKey);
  if (pending) {
    pending.display_label = displayLabel;
    pending.is_fallback = isFallback;
    pending.total_delta += 1;
    pending.success_delta += input.success ? 1 : 0;
    pending.failed_delta += input.success ? 0 : 1;
    pending.latency_delta += latencyMs;
  } else {
    pendingProviderDeltas.set(memKey, {
      month_key: monthKey,
      category: input.category,
      item_key: itemKey,
      display_label: displayLabel,
      is_fallback: isFallback,
      total_delta: 1,
      success_delta: input.success ? 1 : 0,
      failed_delta: input.success ? 0 : 1,
      latency_delta: latencyMs,
    });
  }
}

function trackUniqueVisitor(
  bucketMap: Map<string, Set<string>>,
  key: string,
  visitorHash: string,
  maxPerBucket: number
): boolean {
  let set = bucketMap.get(key);
  if (!set) {
    set = new Set<string>();
    bucketMap.set(key, set);
    // Keep only the 3 most recent buckets in memory
    if (bucketMap.size > 4) {
      const oldestKey = Array.from(bucketMap.keys()).sort()[0];
      if (oldestKey && oldestKey !== key) bucketMap.delete(oldestKey);
    }
  }
  if (set.has(visitorHash)) return false;
  if (set.size >= maxPerBucket) return false;
  set.add(visitorHash);
  return true;
}

function recordRollupDelta(
  record: AnalyticsEventRecord,
  dayKey: string,
  monthKey: string
): void {
  const isNewMonthlyVisitor = trackUniqueVisitor(
    seenVisitorsByMonth,
    monthKey,
    record.visitor_hash,
    MAX_TRACKED_VISITORS_PER_MONTH
  );
  const isNewDailyVisitor = trackUniqueVisitor(
    seenVisitorsByDay,
    dayKey,
    record.visitor_hash,
    MAX_TRACKED_VISITORS_PER_DAY
  );
  const lat =
    typeof record.latency_ms === 'number' && Number.isFinite(record.latency_ms) && record.latency_ms > 0
      ? Math.round(record.latency_ms)
      : 0;

  const baseDelta: RollupCounters = {
    total_requests: 1,
    songs_loaded: record.event_type === 'source_load' && record.status === 'success' ? 1 : 0,
    songs_analyzed: record.event_type === 'song_analyze' ? 1 : 0,
    songs_analyzed_success:
      record.event_type === 'song_analyze' && record.status === 'success' ? 1 : 0,
    songs_analyzed_failed:
      record.event_type === 'song_analyze' && record.status === 'failed' ? 1 : 0,
    ringtones_exported:
      record.event_type === 'ringtone_export' && record.status === 'success' ? 1 : 0,
    verifications: record.event_type === 'human_verify' && record.status === 'success' ? 1 : 0,
    errors: record.status === 'failed' ? 1 : 0,
    unique_users: 0,
    latency_sum_ms: lat,
    latency_count: lat > 0 ? 1 : 0,
  };

  const monthDelta: RollupCounters = {
    ...baseDelta,
    unique_users: isNewMonthlyVisitor ? 1 : 0,
  };
  const dayDelta: RollupCounters = {
    ...baseDelta,
    unique_users: isNewDailyVisitor ? 1 : 0,
  };

  // Update in-memory totals immediately for instant UI response
  let memMonth = memoryMonthlyRollups.get(monthKey);
  if (!memMonth) {
    memMonth = { month_key: monthKey, ...emptyRollupCounters(), updated_at: record.created_at };
    memoryMonthlyRollups.set(monthKey, memMonth);
  }
  addRollupDelta(memMonth, monthDelta);
  memMonth.updated_at = record.created_at;

  let memDay = memoryDailyRollups.get(dayKey);
  if (!memDay) {
    memDay = {
      day: dayKey,
      month_key: monthKey,
      ...emptyRollupCounters(),
      updated_at: record.created_at,
    };
    memoryDailyRollups.set(dayKey, memDay);
  }
  addRollupDelta(memDay, dayDelta);
  memDay.updated_at = record.created_at;

  if (!getSupabaseConfig()) return;

  if (monthlyRollupRpcSupported) {
    let pendM = pendingMonthlyDeltas.get(monthKey);
    if (!pendM) {
      pendM = { month_key: monthKey, ...emptyRollupCounters(), updated_at: record.created_at };
      pendingMonthlyDeltas.set(monthKey, pendM);
    }
    addRollupDelta(pendM, monthDelta);
    pendM.updated_at = record.created_at;
  }

  if (dailyRollupRpcSupported) {
    let pendD = pendingDailyDeltas.get(dayKey);
    if (!pendD) {
      pendD = {
        day: dayKey,
        month_key: monthKey,
        ...emptyRollupCounters(),
        updated_at: record.created_at,
      };
      pendingDailyDeltas.set(dayKey, pendD);
    }
    addRollupDelta(pendD, dayDelta);
    pendD.updated_at = record.created_at;
  }
}

async function pruneUsageEventsIfNeeded(): Promise<void> {
  if (!getSupabaseConfig() || MAX_DB_ACTIVITY_ROWS <= 0) return;
  const nowMs = Date.now();
  if (
    rawEventsInsertedSincePrune < PRUNE_EVERY_N_EVENTS ||
    nowMs - lastPruneAtMs < PRUNE_MIN_INTERVAL_MS
  ) {
    return;
  }
  rawEventsInsertedSincePrune = 0;
  lastPruneAtMs = nowMs;

  if (pruneRpcSupported) {
    try {
      const res = await supabaseRequest('rpc/prune_usage_events', {
        method: 'POST',
        body: JSON.stringify({ p_keep_latest: MAX_DB_ACTIVITY_ROWS }),
      });
      if (res.ok) return;
      const text = await res.text().catch(() => '');
      if (res.status === 404 || /Could not find the function/i.test(text)) {
        pruneRpcSupported = false;
      } else {
        return;
      }
    } catch {
      return;
    }
  }

  // Fallback prune when RPC is not installed yet: delete rows older than the Nth newest event
  try {
    const params = new URLSearchParams();
    params.set('select', 'created_at');
    params.set('order', 'created_at.desc');
    params.set('offset', String(MAX_DB_ACTIVITY_ROWS));
    params.set('limit', '1');
    const cutoffRes = await supabaseRequest(`usage_events?${params.toString()}`, { method: 'GET' });
    if (!cutoffRes.ok) return;
    const rows = (await cutoffRes.json()) as Array<{ created_at?: string }>;
    const cutoffIso = rows[0]?.created_at;
    if (!cutoffIso) return;
    const delParams = new URLSearchParams();
    delParams.append('created_at', `lte.${cutoffIso}`);
    await supabaseRequest(`usage_events?${delParams.toString()}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  } catch {
    // Non-fatal retention cleanup
  }
}

function requeueProviderDelta(key: string, delta: PendingProviderDelta): void {
  const cur = pendingProviderDeltas.get(key);
  if (!cur) {
    pendingProviderDeltas.set(key, delta);
  } else {
    cur.total_delta += delta.total_delta;
    cur.success_delta += delta.success_delta;
    cur.failed_delta += delta.failed_delta;
    cur.latency_delta += delta.latency_delta;
  }
}

async function performFlushBatch(): Promise<void> {
  if (!getSupabaseConfig()) return;

  // 1. Flush merged provider_usage_monthly deltas
  if (pendingProviderDeltas.size > 0 && providerRpcSupported) {
    const batch = Array.from(pendingProviderDeltas.entries());
    pendingProviderDeltas.clear();

    for (const [key, d] of batch) {
      if (d.total_delta <= 0) continue;
      try {
        if (providerDeltaRpcSupported) {
          const res = await supabaseRequest('rpc/increment_provider_usage_delta', {
            method: 'POST',
            body: JSON.stringify({
              p_month_key: d.month_key,
              p_category: d.category,
              p_item_key: d.item_key,
              p_display_label: d.display_label,
              p_is_fallback: d.is_fallback,
              p_total_delta: d.total_delta,
              p_success_delta: d.success_delta,
              p_failed_delta: d.failed_delta,
              p_latency_delta: d.latency_delta,
            }),
          });
          if (res.ok) {
            lastProviderDbError = null;
            continue;
          }
          const txt = await res.text().catch(() => '');
          if (res.status === 404 || /Could not find the function/i.test(txt)) {
            providerDeltaRpcSupported = false;
            lastProviderDbError =
              'Run the updated supabase_schema.sql to enable merged rollup tables and batched counters.';
          } else {
            lastProviderDbError = `Provider delta HTTP ${res.status}: ${txt.slice(0, 120)}`;
            requeueProviderDelta(key, d);
            continue;
          }
        }

        // Legacy single-call RPC fallback if schema hasn't been upgraded yet
        const calls = Math.min(d.total_delta, 15);
        for (let i = 0; i < calls; i++) {
          const isSuccess = i < d.success_delta;
          const lat = i === 0 ? d.latency_delta : 0;
          const legacyRes = await supabaseRequest('rpc/increment_provider_usage', {
            method: 'POST',
            body: JSON.stringify({
              p_month_key: d.month_key,
              p_category: d.category,
              p_item_key: d.item_key,
              p_display_label: d.display_label,
              p_is_fallback: d.is_fallback,
              p_is_success: isSuccess,
              p_latency_ms: lat,
            }),
          });
          if (!legacyRes.ok) {
            const legacyTxt = await legacyRes.text().catch(() => '');
            if (legacyRes.status === 404 || /Could not find the function/i.test(legacyTxt)) {
              providerRpcSupported = false;
              lastProviderDbError =
                'Run the updated supabase_schema.sql to persist monthly fallback API & AI model counters in Supabase.';
              break;
            }
          }
        }
      } catch (err) {
        lastProviderDbError = err instanceof Error ? err.message : 'Provider flush failed';
        requeueProviderDelta(key, d);
      }
    }
  }

  // 2. Flush merged monthly rollups (1 row/month)
  if (pendingMonthlyDeltas.size > 0 && monthlyRollupRpcSupported) {
    const batch = Array.from(pendingMonthlyDeltas.entries());
    pendingMonthlyDeltas.clear();

    for (const [monthKey, d] of batch) {
      if (!hasNonZeroRollup(d)) continue;
      try {
        const res = await supabaseRequest('rpc/increment_usage_monthly_rollup', {
          method: 'POST',
          body: JSON.stringify({
            p_month_key: monthKey,
            p_requests: d.total_requests,
            p_songs_loaded: d.songs_loaded,
            p_songs_analyzed: d.songs_analyzed,
            p_songs_analyzed_success: d.songs_analyzed_success,
            p_songs_analyzed_failed: d.songs_analyzed_failed,
            p_ringtones_exported: d.ringtones_exported,
            p_verifications: d.verifications,
            p_errors: d.errors,
            p_unique_users: d.unique_users,
            p_latency_sum_ms: d.latency_sum_ms,
            p_latency_count: d.latency_count,
          }),
        });
        if (res.ok) {
          lastRollupDbError = null;
          continue;
        }
        const txt = await res.text().catch(() => '');
        if (res.status === 404 || /Could not find the function/i.test(txt)) {
          monthlyRollupRpcSupported = false;
          lastRollupDbError =
            'Run the updated supabase_schema.sql to enable merged daily/monthly rollups (keeps DB tiny).';
        } else {
          lastRollupDbError = `Monthly rollup HTTP ${res.status}: ${txt.slice(0, 120)}`;
          const cur = pendingMonthlyDeltas.get(monthKey);
          if (!cur) pendingMonthlyDeltas.set(monthKey, d);
          else addRollupDelta(cur, d);
        }
      } catch (err) {
        lastRollupDbError = err instanceof Error ? err.message : 'Monthly rollup flush failed';
        const cur = pendingMonthlyDeltas.get(monthKey);
        if (!cur) pendingMonthlyDeltas.set(monthKey, d);
        else addRollupDelta(cur, d);
      }
    }
  }

  // 3. Flush merged daily rollups (1 row/day)
  if (pendingDailyDeltas.size > 0 && dailyRollupRpcSupported) {
    const batch = Array.from(pendingDailyDeltas.entries());
    pendingDailyDeltas.clear();

    for (const [dayKey, d] of batch) {
      if (!hasNonZeroRollup(d)) continue;
      try {
        const res = await supabaseRequest('rpc/increment_usage_daily_rollup', {
          method: 'POST',
          body: JSON.stringify({
            p_day: dayKey,
            p_month_key: d.month_key,
            p_requests: d.total_requests,
            p_songs_loaded: d.songs_loaded,
            p_songs_analyzed: d.songs_analyzed,
            p_songs_analyzed_success: d.songs_analyzed_success,
            p_songs_analyzed_failed: d.songs_analyzed_failed,
            p_ringtones_exported: d.ringtones_exported,
            p_verifications: d.verifications,
            p_errors: d.errors,
            p_unique_users: d.unique_users,
            p_latency_sum_ms: d.latency_sum_ms,
            p_latency_count: d.latency_count,
          }),
        });
        if (res.ok) continue;
        const txt = await res.text().catch(() => '');
        if (res.status === 404 || /Could not find the function/i.test(txt)) {
          dailyRollupRpcSupported = false;
          lastRollupDbError =
            'Run the updated supabase_schema.sql to enable merged daily/monthly rollups (keeps DB tiny).';
        } else {
          const cur = pendingDailyDeltas.get(dayKey);
          if (!cur) pendingDailyDeltas.set(dayKey, d);
          else addRollupDelta(cur, d);
        }
      } catch {
        const cur = pendingDailyDeltas.get(dayKey);
        if (!cur) pendingDailyDeltas.set(dayKey, d);
        else addRollupDelta(cur, d);
      }
    }
  }

  // 4. Bulk insert capped recent Activity Log rows (1 POST for all queued events)
  if (pendingRawEvents.length > 0 && MAX_DB_ACTIVITY_ROWS > 0) {
    const batch = pendingRawEvents.splice(0, 100);
    const toBaseRow = (r: AnalyticsEventRecord) => ({
      id: r.id,
      event_type: r.event_type,
      status: r.status,
      source_type: r.source_type,
      export_format: r.export_format,
      track_title: r.track_title,
      moods: r.moods,
      duration_sec: r.duration_sec,
      latency_ms: r.latency_ms,
      visitor_hash: r.visitor_hash,
      error_message: r.error_message,
      created_at: r.created_at,
    });
    const toPayload = (r: AnalyticsEventRecord) =>
      usageEventsExtendedColumnsSupported
        ? {
            ...toBaseRow(r),
            provider: r.provider,
            model_used: r.model_used,
            is_fallback: r.is_fallback,
            billing_month: r.billing_month,
          }
        : toBaseRow(r);

    try {
      const res = await supabaseRequest('usage_events', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(batch.map(toPayload)),
      });
      if (res.ok) {
        rawEventsInsertedSincePrune += batch.length;
        void pruneUsageEventsIfNeeded();
      } else {
        const text = await res.text().catch(() => '');
        if (
          usageEventsExtendedColumnsSupported &&
          res.status === 400 &&
          /column|billing_month|model_used|is_fallback|provider/i.test(text)
        ) {
          usageEventsExtendedColumnsSupported = false;
          const retryRes = await supabaseRequest('usage_events', {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify(batch.map(toBaseRow)),
          });
          if (retryRes.ok) {
            rawEventsInsertedSincePrune += batch.length;
            void pruneUsageEventsIfNeeded();
          } else {
            const retryTxt = await retryRes.text().catch(() => '');
            lastSupabaseError = `Supabase write HTTP ${retryRes.status}: ${retryTxt.slice(0, 120)}`;
          }
        } else {
          lastSupabaseError = `Supabase write HTTP ${res.status}: ${text.slice(0, 120)}`;
        }
      }
    } catch (err) {
      lastSupabaseError = err instanceof Error ? err.message : 'Supabase write failed';
    }
  }
}

export function flushAnalyticsBatch(): Promise<void> {
  if (flushInFlight) return flushInFlight;
  flushInFlight = performFlushBatch().finally(() => {
    flushInFlight = null;
  });
  return flushInFlight;
}

export function startAnalyticsFlusher(): void {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    void flushAnalyticsBatch();
  }, FLUSH_INTERVAL_MS);
  if (typeof flushTimer.unref === 'function') {
    flushTimer.unref();
  }
}

export function recordAnalyticsEvent(input: LogEventInput): void {
  const createdAt = new Date();
  const billingMonth = getCurrentMonthKey(createdAt);
  const dayKey = getCurrentDayKey(createdAt);
  const sanitizedMoods = sanitizeMoodList(input.moods);
  const provider = sanitizeText(input.provider, 120);
  const modelUsed = sanitizeText(input.modelUsed, 120);
  const isFallback = Boolean(input.isFallback);

  const record: AnalyticsEventRecord = {
    id: crypto.randomUUID(),
    event_type: input.eventType,
    status: input.status,
    source_type: input.sourceType ?? null,
    export_format: input.exportFormat ?? null,
    track_title: sanitizeText(input.trackTitle, 140),
    moods: sanitizedMoods,
    duration_sec:
      typeof input.durationSec === 'number' && Number.isFinite(input.durationSec) && input.durationSec >= 0
        ? Number(input.durationSec.toFixed(2))
        : null,
    latency_ms:
      typeof input.latencyMs === 'number' && Number.isFinite(input.latencyMs) && input.latencyMs >= 0
        ? Math.round(input.latencyMs)
        : null,
    visitor_hash: hashVisitorIp(input.ip),
    error_message: sanitizeText(input.errorMessage, 240),
    provider,
    model_used: modelUsed,
    is_fallback: isFallback,
    billing_month: billingMonth,
    created_at: createdAt.toISOString(),
  };

  memoryEvents.unshift(record);
  if (memoryEvents.length > MAX_MEMORY_EVENTS) {
    memoryEvents.length = MAX_MEMORY_EVENTS;
  }

  // Merge exact totals into daily & monthly rollup buffers (1 row/day, 1 row/month)
  recordRollupDelta(record, dayKey, billingMonth);

  // Record mood/source/format monthly rollups into merged provider delta buffer
  if (input.eventType === 'song_analyze' && sanitizedMoods.length > 0) {
    for (const mood of sanitizedMoods) {
      recordProviderUsage({
        category: 'mood',
        itemKey: mood,
        isFallback: false,
        success: input.status === 'success',
        latencyMs: record.latency_ms,
      });
    }
  }
  if (input.eventType === 'source_load' && input.sourceType) {
    recordProviderUsage({
      category: 'source',
      itemKey: input.sourceType,
      displayLabel:
        input.sourceType === 'file'
          ? 'Audio File Upload'
          : input.sourceType === 'youtube'
            ? 'YouTube Link'
            : 'Direct Audio URL',
      isFallback: false,
      success: input.status === 'success',
      latencyMs: record.latency_ms,
    });
  }
  if (input.eventType === 'ringtone_export' && input.exportFormat && input.status === 'success') {
    recordProviderUsage({
      category: 'format',
      itemKey: input.exportFormat,
      displayLabel:
        input.exportFormat === 'mp3'
          ? 'MP3 320 kbps'
          : input.exportFormat === 'm4r'
            ? 'M4R iPhone'
            : 'WAV Lossless',
      isFallback: false,
      success: true,
      latencyMs: record.latency_ms,
    });
  }
  if (input.eventType === 'human_verify') {
    recordProviderUsage({
      category: 'utility_api',
      itemKey: 'human_verify',
      isFallback: false,
      success: input.status === 'success',
      latencyMs: record.latency_ms,
    });
  }

  if (!getSupabaseConfig() || MAX_DB_ACTIVITY_ROWS <= 0) return;

  pendingRawEvents.push(record);
  // Keep in-memory pending activity buffer bounded under extreme traffic spikes
  if (pendingRawEvents.length > MAX_DB_ACTIVITY_ROWS) {
    pendingRawEvents.splice(0, pendingRawEvents.length - MAX_DB_ACTIVITY_ROWS);
  }
}

// --- Password Hashing & Admin Authentication ---

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPasswordAgainstHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeComparePasscode(input: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

export function hasEnvAdminPasscode(): boolean {
  return Boolean((process.env.ADMIN_PASSCODE || '').trim());
}

async function fetchStoredAdminPasswordHash(): Promise<string | null> {
  if (getSupabaseConfig()) {
    try {
      const res = await supabaseRequest(
        'admin_config?select=password_hash&id=eq.default&limit=1',
        { method: 'GET' }
      );
      if (res.ok) {
        const rows = (await res.json()) as Array<{ password_hash?: string }>;
        if (rows[0]?.password_hash) {
          memoryAdminPasswordHash = rows[0].password_hash;
          return rows[0].password_hash;
        }
      }
    } catch {
      // fall through to memory hash
    }
  }
  return memoryAdminPasswordHash;
}

async function saveStoredAdminPasswordHash(hash: string): Promise<void> {
  memoryAdminPasswordHash = hash;
  if (!getSupabaseConfig()) return;
  try {
    const res = await supabaseRequest('admin_config?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({
        id: 'default',
        password_hash: hash,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      lastSupabaseError = `Admin config save HTTP ${res.status}: ${txt.slice(0, 100)}`;
    }
  } catch (err) {
    lastSupabaseError = err instanceof Error ? err.message : 'Admin config save failed';
  }
}

export async function getAdminAuthStatus(): Promise<{
  envPasscodeSet: boolean;
  needsSetup: boolean;
  supabaseConfigured: boolean;
  keyMode: 'service' | 'anon' | 'none';
}> {
  const cfg = getSupabaseConfig();
  const envPasscodeSet = hasEnvAdminPasscode();
  const storedHash = envPasscodeSet ? null : await fetchStoredAdminPasswordHash();
  return {
    envPasscodeSet,
    needsSetup: !envPasscodeSet && !storedHash,
    supabaseConfigured: Boolean(cfg),
    keyMode: cfg ? cfg.keyMode : 'none',
  };
}

export async function claimFirstRunAdminPassword(
  password: string
): Promise<{ ok: boolean; error?: string }> {
  if (hasEnvAdminPasscode()) {
    return { ok: false, error: 'Admin passcode is already managed by server environment variables.' };
  }
  if (password.length < 6 || password.length > 128) {
    return { ok: false, error: 'Password must be between 6 and 128 characters.' };
  }
  const existing = await fetchStoredAdminPasswordHash();
  if (existing) {
    return { ok: false, error: 'Admin password has already been claimed. Please sign in.' };
  }
  await saveStoredAdminPasswordHash(hashPassword(password));
  return { ok: true };
}

export async function verifyAdminCredentials(password: string): Promise<boolean> {
  if (!password || typeof password !== 'string') return false;
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return safeComparePasscode(password, envPass);
  }
  const stored = await fetchStoredAdminPasswordHash();
  if (!stored) return false;
  return verifyPasswordAgainstHash(password, stored);
}

export async function updateAdminPassword(
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  if (hasEnvAdminPasscode()) {
    return {
      ok: false,
      error: 'Password is set via ADMIN_PASSCODE in server Secrets. Update it there to change it.',
    };
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return { ok: false, error: 'Password must be between 6 and 128 characters.' };
  }
  await saveStoredAdminPasswordHash(hashPassword(newPassword));
  return { ok: true };
}

// --- Supabase DB-Backed Admin Sessions (no localStorage) ---

interface StoredAdminSession {
  token_hash: string;
  user_agent?: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
}

const memoryAdminSessions = new Map<string, StoredAdminSession>();
let lastSessionDbError: string | null = null;

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function pruneExpiredMemorySessions(): void {
  const nowMs = Date.now();
  for (const [hash, sess] of memoryAdminSessions.entries()) {
    if (Date.parse(sess.expires_at) <= nowMs) {
      memoryAdminSessions.delete(hash);
    }
  }
}

async function pruneExpiredSupabaseSessions(): Promise<void> {
  if (!getSupabaseConfig()) return;
  try {
    const nowIso = new Date().toISOString();
    const params = new URLSearchParams();
    params.append('expires_at', `lte.${nowIso}`);
    await supabaseRequest(`admin_sessions?${params.toString()}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  } catch {
    // Non-fatal cleanup
  }
}

export async function createAdminDbSession(
  userAgent?: string | null
): Promise<{ token: string; expiresAt: number; storedInDb: boolean }> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();
  const expiresAtMs = now.getTime() + ADMIN_TOKEN_TTL_MS;
  const session: StoredAdminSession = {
    token_hash: tokenHash,
    user_agent: sanitizeText(userAgent, 160),
    created_at: now.toISOString(),
    last_seen_at: now.toISOString(),
    expires_at: new Date(expiresAtMs).toISOString(),
  };

  pruneExpiredMemorySessions();
  memoryAdminSessions.set(tokenHash, session);

  let storedInDb = false;
  if (getSupabaseConfig()) {
    void pruneExpiredSupabaseSessions();
    try {
      const res = await supabaseRequest('admin_sessions', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(session),
      });
      if (res.ok) {
        storedInDb = true;
        lastSessionDbError = null;
      } else {
        const txt = await res.text().catch(() => '');
        lastSessionDbError = `admin_sessions insert HTTP ${res.status}: ${txt.slice(0, 120)}`;
      }
    } catch (err) {
      lastSessionDbError = err instanceof Error ? err.message : 'Session DB write failed';
    }
  }

  return { token: rawToken, expiresAt: expiresAtMs, storedInDb };
}

export async function validateAdminDbSession(
  rawToken: string | null | undefined
): Promise<boolean> {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const trimmed = rawToken.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmed)) return false;

  const tokenHash = hashSessionToken(trimmed);
  const nowMs = Date.now();

  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.set('select', 'token_hash,expires_at');
      params.append('token_hash', `eq.${tokenHash}`);
      params.set('limit', '1');
      const res = await supabaseRequest(`admin_sessions?${params.toString()}`, {
        method: 'GET',
      });
      if (res.ok) {
        lastSessionDbError = null;
        const rows = (await res.json()) as Array<{ token_hash?: string; expires_at?: string }>;
        const row = rows[0];
        if (!row || !row.expires_at) {
          memoryAdminSessions.delete(tokenHash);
          return false;
        }
        const expMs = Date.parse(row.expires_at);
        if (!Number.isFinite(expMs) || expMs <= nowMs) {
          await revokeAdminDbSession(trimmed);
          return false;
        }
        const patchParams = new URLSearchParams();
        patchParams.append('token_hash', `eq.${tokenHash}`);
        void supabaseRequest(`admin_sessions?${patchParams.toString()}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ last_seen_at: new Date(nowMs).toISOString() }),
        }).catch(() => {});
        return true;
      }
      const txt = await res.text().catch(() => '');
      lastSessionDbError = `admin_sessions lookup HTTP ${res.status}: ${txt.slice(0, 120)}`;
    } catch (err) {
      lastSessionDbError = err instanceof Error ? err.message : 'Session DB read failed';
    }
  }

  pruneExpiredMemorySessions();
  const mem = memoryAdminSessions.get(tokenHash);
  if (!mem) return false;
  if (Date.parse(mem.expires_at) <= nowMs) {
    memoryAdminSessions.delete(tokenHash);
    return false;
  }
  mem.last_seen_at = new Date(nowMs).toISOString();
  return true;
}

export async function revokeAdminDbSession(
  rawToken: string | null | undefined
): Promise<void> {
  if (!rawToken || typeof rawToken !== 'string') return;
  const trimmed = rawToken.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmed)) return;
  const tokenHash = hashSessionToken(trimmed);
  memoryAdminSessions.delete(tokenHash);

  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.append('token_hash', `eq.${tokenHash}`);
      await supabaseRequest(`admin_sessions?${params.toString()}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
    } catch {
      // ignore transient delete errors
    }
  }
}

export async function countActiveAdminSessions(): Promise<{
  count: number;
  sessionStorageMode: 'supabase' | 'memory';
  sessionDbError: string | null;
}> {
  const nowIso = new Date().toISOString();
  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.set('select', 'token_hash');
      params.append('expires_at', `gt.${nowIso}`);
      const res = await supabaseRequest(`admin_sessions?${params.toString()}`, {
        method: 'GET',
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{ token_hash: string }>;
        return {
          count: Array.isArray(rows) ? rows.length : 0,
          sessionStorageMode: 'supabase',
          sessionDbError: null,
        };
      }
    } catch {
      // fall through
    }
  }
  pruneExpiredMemorySessions();
  return {
    count: memoryAdminSessions.size,
    sessionStorageMode: 'memory',
    sessionDbError: lastSessionDbError,
  };
}

function signAdminPayload(payload: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
}

export function issueAdminSessionToken(): { token: string; expiresAt: number } {
  const nonce = crypto.randomBytes(16).toString('hex');
  const expiresAt = Date.now() + ADMIN_TOKEN_TTL_MS;
  const payload = `admin.${nonce}.${expiresAt}`;
  const sig = signAdminPayload(payload);
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyAdminTokenString(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4 || parts[0] !== 'admin') return false;
  const [role, nonce, expiresStr, sig] = parts;
  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
  const expected = signAdminPayload(`${role}.${nonce}.${expiresStr}`);
  if (!/^[a-f0-9]{64}$/i.test(sig)) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

export function verifyAdminBearerHeader(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  return verifyAdminTokenString(authHeader.slice('Bearer '.length));
}

// --- Analytics Queries & Monthly Comparison Engine ---

async function loadAllEventsFromStore(): Promise<{
  events: AnalyticsEventRecord[];
  storageMode: 'supabase' | 'memory';
}> {
  if (getSupabaseConfig()) {
    try {
      const fetchLimit = String(Math.max(100, Math.min(1000, MAX_DB_ACTIVITY_ROWS || 300)));
      const params = new URLSearchParams();
      params.set('select', '*');
      params.set('order', 'created_at.desc');
      params.set('limit', fetchLimit);
      const res = await supabaseRequest(`usage_events?${params.toString()}`, {
        method: 'GET',
      });
      if (res.ok) {
        const rows = (await res.json()) as AnalyticsEventRecord[];
        return { events: Array.isArray(rows) ? rows : [], storageMode: 'supabase' };
      }
      const txt = await res.text().catch(() => '');
      lastSupabaseError = `Supabase read HTTP ${res.status}: ${txt.slice(0, 120)}`;
    } catch (err) {
      lastSupabaseError = err instanceof Error ? err.message : 'Supabase read failed';
    }
  }

  return { events: [...memoryEvents], storageMode: 'memory' };
}

function normalizeRollupCounters(r: Record<string, unknown>): RollupCounters {
  return {
    total_requests: Number(r.total_requests) || 0,
    songs_loaded: Number(r.songs_loaded) || 0,
    songs_analyzed: Number(r.songs_analyzed) || 0,
    songs_analyzed_success: Number(r.songs_analyzed_success) || 0,
    songs_analyzed_failed: Number(r.songs_analyzed_failed) || 0,
    ringtones_exported: Number(r.ringtones_exported) || 0,
    verifications: Number(r.verifications) || 0,
    errors: Number(r.errors) || 0,
    unique_users: Number(r.unique_users) || 0,
    latency_sum_ms: Number(r.latency_sum_ms) || 0,
    latency_count: Number(r.latency_count) || 0,
  };
}

function rollupToTotals(c: RollupCounters) {
  return {
    requests: c.total_requests,
    songsLoaded: c.songs_loaded,
    songsAnalyzed: c.songs_analyzed,
    songsAnalyzedSuccess: c.songs_analyzed_success,
    songsAnalyzedFailed: c.songs_analyzed_failed,
    ringtonesExported: c.ringtones_exported,
    uniqueUsers: c.unique_users,
    verifications: c.verifications,
    errors: c.errors,
    avgLatencyMs: c.latency_count > 0 ? Math.round(c.latency_sum_ms / c.latency_count) : 0,
  };
}

async function loadMonthlyRollups(): Promise<{
  rows: MonthlyRollupRow[];
  rollupStorageMode: 'supabase' | 'memory';
}> {
  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.set('select', '*');
      params.set('order', 'month_key.desc');
      params.set('limit', '120');
      const res = await supabaseRequest(`usage_monthly_rollup?${params.toString()}`, {
        method: 'GET',
      });
      if (res.ok) {
        const data = (await res.json()) as Array<Record<string, unknown>>;
        const normalized: MonthlyRollupRow[] = (Array.isArray(data) ? data : [])
          .filter((r) => typeof r.month_key === 'string')
          .map((r) => ({
            month_key: String(r.month_key),
            ...normalizeRollupCounters(r),
            updated_at: typeof r.updated_at === 'string' ? r.updated_at : '',
          }));
        lastRollupDbError = null;
        // Re-enable batched/prune RPCs automatically once the new SQL schema is detected
        providerRpcSupported = true;
        providerDeltaRpcSupported = true;
        monthlyRollupRpcSupported = true;
        dailyRollupRpcSupported = true;
        pruneRpcSupported = true;
        return { rows: normalized, rollupStorageMode: 'supabase' };
      }
      const txt = await res.text().catch(() => '');
      if (res.status === 404 || /Could not find the table/i.test(txt)) {
        lastRollupDbError =
          'Run the updated supabase_schema.sql to enable merged daily/monthly rollups (keeps DB tiny).';
      } else {
        lastRollupDbError = `Monthly rollup read HTTP ${res.status}: ${txt.slice(0, 120)}`;
      }
    } catch (err) {
      lastRollupDbError = err instanceof Error ? err.message : 'Monthly rollup read failed';
    }
  }
  return {
    rows: Array.from(memoryMonthlyRollups.values()).map((r) => ({ ...r })),
    rollupStorageMode: 'memory',
  };
}

async function loadDailyRollups(): Promise<{
  rows: DailyRollupRow[];
  dailyStorageMode: 'supabase' | 'memory';
}> {
  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.set('select', '*');
      params.set('order', 'day.desc');
      params.set('limit', '400');
      const res = await supabaseRequest(`usage_daily_rollup?${params.toString()}`, {
        method: 'GET',
      });
      if (res.ok) {
        const data = (await res.json()) as Array<Record<string, unknown>>;
        const normalized: DailyRollupRow[] = (Array.isArray(data) ? data : [])
          .filter((r) => typeof r.day === 'string')
          .map((r) => ({
            day: String(r.day),
            month_key: typeof r.month_key === 'string' ? r.month_key : String(r.day).slice(0, 7),
            ...normalizeRollupCounters(r),
            updated_at: typeof r.updated_at === 'string' ? r.updated_at : '',
          }));
        return { rows: normalized, dailyStorageMode: 'supabase' };
      }
    } catch {
      // fall back to memory
    }
  }
  return {
    rows: Array.from(memoryDailyRollups.values()).map((r) => ({ ...r })),
    dailyStorageMode: 'memory',
  };
}

async function loadProviderMonthlyRows(): Promise<{
  rows: ProviderMonthlyRow[];
  providerStorageMode: 'supabase' | 'memory';
}> {
  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.set('select', '*');
      params.set('order', 'month_key.desc');
      params.set('limit', '5000');
      const res = await supabaseRequest(`provider_usage_monthly?${params.toString()}`, {
        method: 'GET',
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<
          Partial<ProviderMonthlyRow> & {
            month_key: string;
            category: ProviderCategory;
            item_key: string;
          }
        >;
        const normalized: ProviderMonthlyRow[] = (Array.isArray(rows) ? rows : []).map((r) => ({
          month_key: r.month_key,
          category: r.category,
          item_key: r.item_key,
          display_label: r.display_label || r.item_key,
          is_fallback: Boolean(r.is_fallback),
          total_calls: Number(r.total_calls) || 0,
          success_calls: Number(r.success_calls) || 0,
          failed_calls: Number(r.failed_calls) || 0,
          total_latency_ms: Number(r.total_latency_ms) || 0,
          last_used_at: r.last_used_at || '',
        }));
        lastProviderDbError = null;
        return { rows: normalized, providerStorageMode: 'supabase' };
      }
      const txt = await res.text().catch(() => '');
      if (res.status === 404 || /Could not find the table/i.test(txt)) {
        lastProviderDbError =
          'Run the updated supabase_schema.sql to persist monthly fallback API & AI model counters in Supabase.';
      } else {
        lastProviderDbError = `Provider monthly read HTTP ${res.status}: ${txt.slice(0, 120)}`;
      }
    } catch (err) {
      lastProviderDbError = err instanceof Error ? err.message : 'Provider monthly read failed';
    }
  }

  return {
    rows: Array.from(memoryProviderMonthly.values()).map((r) => ({ ...r })),
    providerStorageMode: 'memory',
  };
}

interface StatCounter {
  total: number;
  success: number;
  failed: number;
  latencySum: number;
  latencyCount: number;
  lastUsedAt: string | null;
}

function emptyStatCounter(): StatCounter {
  return { total: 0, success: 0, failed: 0, latencySum: 0, latencyCount: 0, lastUsedAt: null };
}

export interface ComparisonMetric {
  currentMonth: number;
  prevMonth: number;
  allTime: number;
}

export interface ProviderComparisonRow {
  category: ProviderCategory;
  itemKey: string;
  displayLabel: string;
  isFallback: boolean;
  monthlyLimit: number; // 0 = no monthly cap
  quotaUsed: number; // live provider used (if header synced) or tracked month calls
  remaining: number | null; // null when no monthly cap
  overage: number; // > 0 when used exceeds monthlyLimit
  quotaUsedPct: number | null; // uncapped integer %, null when no monthly cap
  quotaStatus: QuotaStatus;
  quotaSource: QuotaSource;
  quotaResetAtIso: string | null;
  currentMonth: {
    total: number;
    success: number;
    failed: number;
    avgLatencyMs: number;
    lastUsedAt: string | null;
  };
  prevMonthTotal: number;
  allTime: {
    total: number;
    success: number;
    failed: number;
    avgLatencyMs: number;
    lastUsedAt: string | null;
  };
}

export interface QuotaSummaryBucket {
  configuredCount: number; // metered APIs with monthly limit
  liveHeaderCount: number; // metered APIs synced from live provider headers
  totalCount: number; // all APIs in this group
  totalMonthlyLimit: number; // calculated sum of all monthly limits
  totalUsedInLimited: number; // total used across metered APIs
  totalUsedAll: number; // total calls across all APIs (incl. uncapped)
  totalRemaining: number | null; // calculated remaining across metered APIs
  totalOverage: number;
  totalAllTime: number;
  usedPct: number | null; // capped 0..100 for bar width
  rawUsedPct: number | null; // uncapped %
  warningCount: number;
  exceededCount: number;
}

function limitMapKey(category: string, itemKey: string): string {
  return `${category}|${itemKey}`;
}

function resolveDefaultQuota(category: string, itemKey: string): {
  limit: number;
  source: QuotaSource;
} {
  const key = limitMapKey(category, itemKey);
  const entry = DEFAULT_MONTHLY_QUOTAS[key];
  if (!entry) return { limit: 0, source: 'unlimited' };
  if (entry.envVar) {
    const raw = Number((process.env[entry.envVar] || '').trim());
    if (Number.isFinite(raw) && raw > 0) {
      return {
        limit: Math.min(MAX_MONTHLY_LIMIT, Math.floor(raw)),
        source: 'env_override',
      };
    }
  }
  return { limit: entry.limit, source: 'default_plan' };
}

export function recordProviderQuotaSnapshot(input: {
  category: LimitCategory;
  itemKey: string;
  limit?: number | null;
  remaining?: number | null;
  resetSeconds?: number | null;
}): void {
  const limit =
    typeof input.limit === 'number' && Number.isFinite(input.limit) && input.limit > 0
      ? Math.min(MAX_MONTHLY_LIMIT, Math.floor(input.limit))
      : 0;
  if (limit <= 0) return;

  const remaining =
    typeof input.remaining === 'number' && Number.isFinite(input.remaining) && input.remaining >= 0
      ? Math.min(limit, Math.floor(input.remaining))
      : null;

  const nowMs = Date.now();
  const resetAtIso =
    typeof input.resetSeconds === 'number' &&
    Number.isFinite(input.resetSeconds) &&
    input.resetSeconds > 0
      ? new Date(nowMs + Math.round(input.resetSeconds) * 1000).toISOString()
      : null;

  const key = limitMapKey(input.category, input.itemKey);
  const monthKey = getCurrentMonthKey();
  const prev = memoryLiveQuotas.get(key);
  const resolvedRemaining = remaining !== null ? remaining : prev?.remaining ?? limit;

  memoryLiveQuotas.set(key, {
    monthKey,
    limit,
    remaining: resolvedRemaining,
    used: Math.max(0, limit - resolvedRemaining),
    resetAtIso: resetAtIso ?? prev?.resetAtIso ?? null,
    updatedAtIso: new Date(nowMs).toISOString(),
  });
  memoryProviderLimits.set(key, limit);

  // Best-effort persist of the real detected monthly limit into Supabase (if table exists)
  if (getSupabaseConfig()) {
    void supabaseRequest('provider_limits?on_conflict=category,item_key', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([
        {
          category: input.category,
          item_key: input.itemKey,
          monthly_limit: limit,
          updated_at: new Date(nowMs).toISOString(),
        },
      ]),
    }).catch(() => {});
  }
}

export async function loadProviderLimits(): Promise<{
  limits: Map<string, number>;
  limitsStorageMode: 'supabase' | 'memory';
}> {
  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.set('select', 'category,item_key,monthly_limit');
      params.set('limit', '1000');
      const res = await supabaseRequest(`provider_limits?${params.toString()}`, {
        method: 'GET',
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          category?: string;
          item_key?: string;
          monthly_limit?: number | string;
        }>;
        const map = new Map<string, number>();
        for (const r of Array.isArray(rows) ? rows : []) {
          if (!r.category || !r.item_key) continue;
          const val = Math.max(0, Math.min(MAX_MONTHLY_LIMIT, Math.floor(Number(r.monthly_limit) || 0)));
          if (val <= 0) continue;
          const key = limitMapKey(r.category, r.item_key);
          map.set(key, val);
          memoryProviderLimits.set(key, val);
        }
        return { limits: map, limitsStorageMode: 'supabase' };
      }
    } catch {
      // Silently fall back to in-memory + default plan baselines
    }
  }
  return {
    limits: new Map(memoryProviderLimits),
    limitsStorageMode: 'memory',
  };
}

function buildQuotaBucket(rows: ProviderComparisonRow[]): QuotaSummaryBucket {
  let configuredCount = 0;
  let liveHeaderCount = 0;
  let totalMonthlyLimit = 0;
  let totalUsedInLimited = 0;
  let totalUsedAll = 0;
  let totalOverage = 0;
  let totalAllTime = 0;
  let warningCount = 0;
  let exceededCount = 0;

  for (const r of rows) {
    totalUsedAll += r.currentMonth.total;
    totalAllTime += r.allTime.total;
    if (r.monthlyLimit > 0) {
      configuredCount += 1;
      if (r.quotaSource === 'live_header') liveHeaderCount += 1;
      totalMonthlyLimit += r.monthlyLimit;
      totalUsedInLimited += r.quotaUsed;
      totalOverage += r.overage;
      if (r.quotaStatus === 'exceeded') exceededCount += 1;
      else if (r.quotaStatus === 'warning') warningCount += 1;
    }
  }

  const totalRemaining =
    totalMonthlyLimit > 0 ? Math.max(0, totalMonthlyLimit - totalUsedInLimited) : null;
  const rawUsedPct =
    totalMonthlyLimit > 0 ? Math.round((totalUsedInLimited / totalMonthlyLimit) * 100) : null;
  const usedPct = rawUsedPct !== null ? Math.min(100, rawUsedPct) : null;

  return {
    configuredCount,
    liveHeaderCount,
    totalCount: rows.length,
    totalMonthlyLimit,
    totalUsedInLimited,
    totalUsedAll,
    totalRemaining,
    totalOverage,
    totalAllTime,
    usedPct,
    rawUsedPct,
    warningCount,
    exceededCount,
  };
}

function buildComparisonRows(
  category: ProviderCategory,
  catalog: readonly CatalogEntry[],
  providerRows: ProviderMonthlyRow[],
  selectedMonth: string,
  prevMonth: string,
  limitsMap?: Map<string, number>
): ProviderComparisonRow[] {
  const metaMap = new Map<string, { displayLabel: string; isFallback: boolean }>();
  for (const c of catalog) {
    metaMap.set(c.itemKey, { displayLabel: c.displayLabel, isFallback: c.isFallback });
  }

  const curMap = new Map<string, StatCounter>();
  const prevMap = new Map<string, number>();
  const allMap = new Map<string, StatCounter>();

  const bump = (map: Map<string, StatCounter>, key: string, r: ProviderMonthlyRow) => {
    let s = map.get(key);
    if (!s) {
      s = emptyStatCounter();
      map.set(key, s);
    }
    s.total += r.total_calls;
    s.success += r.success_calls;
    s.failed += r.failed_calls;
    s.latencySum += r.total_latency_ms;
    s.latencyCount += r.total_calls;
    if (r.last_used_at && (!s.lastUsedAt || r.last_used_at > s.lastUsedAt)) {
      s.lastUsedAt = r.last_used_at;
    }
  };

  for (const r of providerRows) {
    if (r.category !== category) continue;
    if (!metaMap.has(r.item_key)) {
      metaMap.set(r.item_key, {
        displayLabel: r.display_label || r.item_key,
        isFallback: r.is_fallback,
      });
    }
    bump(allMap, r.item_key, r);
    if (r.month_key === selectedMonth) {
      bump(curMap, r.item_key, r);
    } else if (r.month_key === prevMonth) {
      prevMap.set(r.item_key, (prevMap.get(r.item_key) || 0) + r.total_calls);
    }
  }

  const isViewingCurrentMonth = selectedMonth === getCurrentMonthKey();
  const rows: ProviderComparisonRow[] = [];
  for (const [itemKey, meta] of metaMap.entries()) {
    const cur = curMap.get(itemKey) || emptyStatCounter();
    const all = allMap.get(itemKey) || emptyStatCounter();

    const key = limitMapKey(category, itemKey);
    const liveSnap = memoryLiveQuotas.get(key);
    const dbStoredLimit = limitsMap?.get(key) || 0;
    const def = resolveDefaultQuota(category, itemKey);

    let monthlyLimit = 0;
    let quotaSource: QuotaSource = 'unlimited';
    let quotaUsed = cur.total;
    let remaining: number | null = null;
    let quotaResetAtIso: string | null = null;

    if (isViewingCurrentMonth && liveSnap && liveSnap.monthKey === selectedMonth) {
      monthlyLimit = liveSnap.limit;
      quotaSource = 'live_header';
      quotaUsed = Math.max(cur.total, liveSnap.used);
      remaining = Math.max(0, liveSnap.limit - quotaUsed);
      quotaResetAtIso = liveSnap.resetAtIso;
    } else if (def.source === 'env_override') {
      monthlyLimit = def.limit;
      quotaSource = 'env_override';
      remaining = Math.max(0, monthlyLimit - cur.total);
    } else if (dbStoredLimit > 0) {
      monthlyLimit = dbStoredLimit;
      quotaSource = 'live_header';
      remaining = Math.max(0, monthlyLimit - cur.total);
    } else if (def.limit > 0) {
      monthlyLimit = def.limit;
      quotaSource = 'default_plan';
      remaining = Math.max(0, monthlyLimit - cur.total);
    }

    const overage = monthlyLimit > 0 ? Math.max(0, quotaUsed - monthlyLimit) : 0;
    const quotaUsedPct = monthlyLimit > 0 ? Math.round((quotaUsed / monthlyLimit) * 100) : null;
    const quotaStatus: QuotaStatus =
      monthlyLimit <= 0
        ? 'unset'
        : quotaUsed >= monthlyLimit
          ? 'exceeded'
          : quotaUsedPct !== null && quotaUsedPct >= 80
            ? 'warning'
            : 'ok';

    rows.push({
      category,
      itemKey,
      displayLabel: meta.displayLabel,
      isFallback: meta.isFallback,
      monthlyLimit,
      quotaUsed,
      remaining,
      overage,
      quotaUsedPct,
      quotaStatus,
      quotaSource,
      quotaResetAtIso,
      currentMonth: {
        total: cur.total,
        success: cur.success,
        failed: cur.failed,
        avgLatencyMs: cur.latencyCount > 0 ? Math.round(cur.latencySum / cur.latencyCount) : 0,
        lastUsedAt: cur.lastUsedAt,
      },
      prevMonthTotal: prevMap.get(itemKey) || 0,
      allTime: {
        total: all.total,
        success: all.success,
        failed: all.failed,
        avgLatencyMs: all.latencyCount > 0 ? Math.round(all.latencySum / all.latencyCount) : 0,
        lastUsedAt: all.lastUsedAt,
      },
    });
  }

  // Keep catalog order when unused, or sort active rows highest currentMonth -> allTime first
  const catalogOrder = new Map(catalog.map((c, idx) => [c.itemKey, idx]));
  rows.sort((a, b) => {
    if (b.currentMonth.total !== a.currentMonth.total) {
      return b.currentMonth.total - a.currentMonth.total;
    }
    if (b.allTime.total !== a.allTime.total) {
      return b.allTime.total - a.allTime.total;
    }
    return (catalogOrder.get(a.itemKey) ?? 999) - (catalogOrder.get(b.itemKey) ?? 999);
  });

  return rows;
}

function summarizeEventsForScope(events: AnalyticsEventRecord[]) {
  const visitorSet = new Set<string>();
  let songsLoaded = 0;
  let songsAnalyzed = 0;
  let songsAnalyzedSuccess = 0;
  let songsAnalyzedFailed = 0;
  let ringtonesExported = 0;
  let verifications = 0;
  let errors = 0;
  let latencySum = 0;
  let latencyCount = 0;

  for (const ev of events) {
    visitorSet.add(ev.visitor_hash);
    if (ev.status === 'failed') errors += 1;
    if (typeof ev.latency_ms === 'number' && ev.latency_ms > 0) {
      latencySum += ev.latency_ms;
      latencyCount += 1;
    }
    if (ev.event_type === 'source_load' && ev.status === 'success') songsLoaded += 1;
    else if (ev.event_type === 'song_analyze') {
      songsAnalyzed += 1;
      if (ev.status === 'success') songsAnalyzedSuccess += 1;
      else songsAnalyzedFailed += 1;
    } else if (ev.event_type === 'ringtone_export' && ev.status === 'success') {
      ringtonesExported += 1;
    } else if (ev.event_type === 'human_verify' && ev.status === 'success') {
      verifications += 1;
    }
  }

  return {
    requests: events.length,
    songsLoaded,
    songsAnalyzed,
    songsAnalyzedSuccess,
    songsAnalyzedFailed,
    ringtonesExported,
    uniqueUsers: visitorSet.size,
    verifications,
    errors,
    avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
  };
}

function eventMonthKey(ev: AnalyticsEventRecord): string {
  if (ev.billing_month && /^\d{4}-\d{2}$/.test(ev.billing_month)) {
    return ev.billing_month;
  }
  return (ev.created_at || '').slice(0, 7) || getCurrentMonthKey();
}

export async function getAdminAnalyticsSummary(filter: AdminSummaryFilter) {
  const rangeDays = [0, 1, 7, 14, 30, 90].includes(filter.rangeDays)
    ? filter.rangeDays
    : 30;
  const limit = Math.min(500, Math.max(20, Number(filter.limit) || 200));

  const currentMonth = getCurrentMonthKey();
  const requestedMonth =
    filter.monthKey && /^\d{4}-\d{2}$/.test(filter.monthKey)
      ? filter.monthKey
      : currentMonth;
  const prevMonth = getPreviousMonthKey(requestedMonth);
  const resetInfo = getNextMonthResetInfo();

  // Flush any pending merged deltas before reading so /admin always shows live totals
  await flushAnalyticsBatch().catch(() => {});

  const [
    { events: allEvents, storageMode },
    { rows: providerRows, providerStorageMode },
    { limits: providerLimitsMap, limitsStorageMode },
    { rows: monthlyRollups, rollupStorageMode },
    { rows: dailyRollups, dailyStorageMode },
  ] = await Promise.all([
    loadAllEventsFromStore(),
    loadProviderMonthlyRows(),
    loadProviderLimits(),
    loadMonthlyRollups(),
    loadDailyRollups(),
  ]);
  const cfg = getSupabaseConfig();
  const useRollups = rollupStorageMode === 'supabase';

  // Backfill mood/source/format stats from usage_events if provider_usage_monthly has no rows for them yet
  const syntheticRows: ProviderMonthlyRow[] = [...providerRows];
  const hasProviderMoods = providerRows.some((r) => r.category === 'mood');
  const hasProviderSources = providerRows.some((r) => r.category === 'source');
  const hasProviderFormats = providerRows.some((r) => r.category === 'format');
  const hasProviderModels = providerRows.some((r) => r.category === 'ai_model');
  const hasProviderAudioApis = providerRows.some((r) => r.category === 'audio_api');

  const mergeSynthetic = (
    monthKey: string,
    category: ProviderCategory,
    itemKey: string,
    displayLabel: string,
    isFallback: boolean,
    isSuccess: boolean,
    latencyMs: number,
    createdAt: string
  ) => {
    syntheticRows.push({
      month_key: monthKey,
      category,
      item_key: itemKey,
      display_label: displayLabel,
      is_fallback: isFallback,
      total_calls: 1,
      success_calls: isSuccess ? 1 : 0,
      failed_calls: isSuccess ? 0 : 1,
      total_latency_ms: latencyMs > 0 ? latencyMs : 0,
      last_used_at: createdAt,
    });
  };

  for (const ev of allEvents) {
    const mk = eventMonthKey(ev);
    const lat = ev.latency_ms || 0;
    const ok = ev.status === 'success';

    if (!hasProviderMoods && ev.event_type === 'song_analyze' && Array.isArray(ev.moods)) {
      for (const m of ev.moods) {
        const meta = lookupCatalogMeta('mood', m);
        mergeSynthetic(mk, 'mood', m, meta.label, false, ok, lat, ev.created_at);
      }
    }
    if (!hasProviderSources && ev.event_type === 'source_load' && ev.source_type) {
      mergeSynthetic(
        mk,
        'source',
        ev.source_type,
        ev.source_type === 'file'
          ? 'Audio File Upload'
          : ev.source_type === 'youtube'
            ? 'YouTube Link'
            : 'Direct Audio URL',
        false,
        ok,
        lat,
        ev.created_at
      );
    }
    if (!hasProviderFormats && ev.event_type === 'ringtone_export' && ev.export_format && ok) {
      mergeSynthetic(
        mk,
        'format',
        ev.export_format,
        ev.export_format === 'mp3'
          ? 'MP3 320 kbps'
          : ev.export_format === 'm4r'
            ? 'M4R iPhone'
            : 'WAV Lossless',
        false,
        true,
        lat,
        ev.created_at
      );
    }
    if (!hasProviderModels && ev.event_type === 'song_analyze' && ev.model_used) {
      const meta = lookupCatalogMeta('ai_model', ev.model_used);
      mergeSynthetic(mk, 'ai_model', ev.model_used, meta.label, Boolean(ev.is_fallback), ok, lat, ev.created_at);
    }
    if (!hasProviderAudioApis && ev.event_type === 'source_load' && ev.provider) {
      const meta = lookupCatalogMeta('audio_api', ev.provider);
      mergeSynthetic(mk, 'audio_api', ev.provider, meta.label, Boolean(ev.is_fallback), ok, lat, ev.created_at);
    }
  }

  // Available months sorted newest first
  const monthSet = new Set<string>([currentMonth, requestedMonth, prevMonth]);
  for (const ev of allEvents) monthSet.add(eventMonthKey(ev));
  for (const r of providerRows) {
    if (/^\d{4}-\d{2}$/.test(r.month_key)) monthSet.add(r.month_key);
  }
  for (const r of monthlyRollups) {
    if (/^\d{4}-\d{2}$/.test(r.month_key)) monthSet.add(r.month_key);
  }
  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  const monthEvents = allEvents.filter((ev) => eventMonthKey(ev) === requestedMonth);
  const prevMonthEvents = allEvents.filter((ev) => eventMonthKey(ev) === prevMonth);

  const curMonthRollup = monthlyRollups.find((r) => r.month_key === requestedMonth);
  const prevMonthRollup = monthlyRollups.find((r) => r.month_key === prevMonth);
  const allTimeRollupSum = emptyRollupCounters();
  for (const r of monthlyRollups) addRollupDelta(allTimeRollupSum, r);

  const curTotals = useRollups
    ? rollupToTotals(curMonthRollup || emptyRollupCounters())
    : summarizeEventsForScope(monthEvents);
  const prevTotals = useRollups
    ? rollupToTotals(prevMonthRollup || emptyRollupCounters())
    : summarizeEventsForScope(prevMonthEvents);
  const allTimeTotals = useRollups
    ? rollupToTotals(allTimeRollupSum)
    : summarizeEventsForScope(allEvents);

  // Build range-filtered events for the recent Activity Log tab
  const sinceMs =
    rangeDays > 0 ? Date.now() - rangeDays * 24 * 60 * 60 * 1000 : 0;
  const sinceDayKey =
    rangeDays > 0 ? new Date(sinceMs).toISOString().slice(0, 10) : '';
  const rangeEvents =
    rangeDays === 0
      ? allEvents
      : allEvents.filter((ev) => Date.parse(ev.created_at) >= sinceMs);

  const filteredDailyRollups =
    rangeDays === 0
      ? dailyRollups
      : dailyRollups.filter((r) => r.day >= sinceDayKey);
  const rangeRollupSum = emptyRollupCounters();
  for (const r of filteredDailyRollups) addRollupDelta(rangeRollupSum, r);

  const useDailyRollups = dailyStorageMode === 'supabase';
  const rangeTotals = useDailyRollups
    ? rollupToTotals(rangeRollupSum)
    : summarizeEventsForScope(rangeEvents);

  const bySource: Record<SourceType, number> = { file: 0, url: 0, youtube: 0 };
  const byFormat: Record<ExportFormatType, number> = { mp3: 0, m4r: 0, wav: 0 };
  const moodCounts = new Map<string, number>();
  const dayBuckets = new Map<
    string,
    { date: string; requests: number; loads: number; analyses: number; exports: number }
  >();

  if (useDailyRollups) {
    for (const r of filteredDailyRollups) {
      dayBuckets.set(r.day, {
        date: r.day,
        requests: r.total_requests,
        loads: r.songs_loaded,
        analyses: r.songs_analyzed_success,
        exports: r.ringtones_exported,
      });
    }
  } else {
    for (const ev of rangeEvents) {
      const dayKey = (ev.created_at || '').slice(0, 10) || 'unknown';
      let bucket = dayBuckets.get(dayKey);
      if (!bucket) {
        bucket = { date: dayKey, requests: 0, loads: 0, analyses: 0, exports: 0 };
        dayBuckets.set(dayKey, bucket);
      }
      bucket.requests += 1;
      if (ev.event_type === 'source_load' && ev.status === 'success') bucket.loads += 1;
      else if (ev.event_type === 'song_analyze' && ev.status === 'success') bucket.analyses += 1;
      else if (ev.event_type === 'ringtone_export' && ev.status === 'success') bucket.exports += 1;
    }
  }

  // Prefer permanent merged provider_usage_monthly counts for source/format/mood breakdowns
  if (hasProviderSources) {
    for (const r of providerRows) {
      if (r.category === 'source' && r.month_key === requestedMonth && r.item_key in bySource) {
        bySource[r.item_key as SourceType] += r.total_calls;
      }
    }
  } else {
    for (const ev of rangeEvents) {
      if (ev.event_type === 'source_load' && ev.source_type && ev.source_type in bySource) {
        bySource[ev.source_type] += 1;
      }
    }
  }

  if (hasProviderFormats) {
    for (const r of providerRows) {
      if (r.category === 'format' && r.month_key === requestedMonth && r.item_key in byFormat) {
        byFormat[r.item_key as ExportFormatType] += r.total_calls;
      }
    }
  } else {
    for (const ev of rangeEvents) {
      if (ev.event_type === 'ringtone_export' && ev.status === 'success' && ev.export_format && ev.export_format in byFormat) {
        byFormat[ev.export_format] += 1;
      }
    }
  }

  if (hasProviderMoods) {
    for (const r of providerRows) {
      if (r.category === 'mood' && r.month_key === requestedMonth) {
        moodCounts.set(r.item_key, (moodCounts.get(r.item_key) || 0) + r.total_calls);
      }
    }
  } else {
    for (const ev of rangeEvents) {
      if (ev.event_type === 'song_analyze' && Array.isArray(ev.moods)) {
        for (const m of ev.moods) moodCounts.set(m, (moodCounts.get(m) || 0) + 1);
      }
    }
  }

  const chartDays = rangeDays === 7 || rangeDays === 14 || rangeDays === 30 ? rangeDays : 0;
  if (chartDays > 0) {
    const today = new Date();
    for (let i = chartDays - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setUTCDate(today.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      if (!dayBuckets.has(key)) {
        dayBuckets.set(key, { date: key, requests: 0, loads: 0, analyses: 0, exports: 0 });
      }
    }
  }

  const byDay = Array.from(dayBuckets.values()).sort((a, b) => a.date.localeCompare(b.date));
  const byMood = Array.from(moodCounts.entries())
    .map(([mood, count]) => ({ mood, count }))
    .sort((a, b) => b.count - a.count);

  const audioApiStats = buildComparisonRows(
    'audio_api',
    AUDIO_API_CATALOG,
    syntheticRows,
    requestedMonth,
    prevMonth,
    providerLimitsMap
  );
  const aiModelStats = buildComparisonRows(
    'ai_model',
    AI_MODEL_CATALOG,
    syntheticRows,
    requestedMonth,
    prevMonth,
    providerLimitsMap
  );
  const utilityApiStats = buildComparisonRows(
    'utility_api',
    UTILITY_API_CATALOG,
    syntheticRows,
    requestedMonth,
    prevMonth,
    providerLimitsMap
  );
  const quotaSummary = {
    overall: buildQuotaBucket([...audioApiStats, ...aiModelStats, ...utilityApiStats]),
    audioApis: buildQuotaBucket(audioApiStats),
    aiModels: buildQuotaBucket(aiModelStats),
    utilityApis: buildQuotaBucket(utilityApiStats),
  };
  const moodStats = buildComparisonRows(
    'mood',
    MOOD_CATALOG,
    syntheticRows,
    requestedMonth,
    prevMonth
  );
  const sourceStats = buildComparisonRows(
    'source',
    [
      { itemKey: 'file', displayLabel: 'Audio File Upload', isFallback: false },
      { itemKey: 'youtube', displayLabel: 'YouTube Link', isFallback: false },
      { itemKey: 'url', displayLabel: 'Direct Audio URL', isFallback: false },
    ],
    syntheticRows,
    requestedMonth,
    prevMonth
  );
  const formatStats = buildComparisonRows(
    'format',
    [
      { itemKey: 'mp3', displayLabel: 'MP3 320 kbps', isFallback: false },
      { itemKey: 'm4r', displayLabel: 'M4R iPhone', isFallback: false },
      { itemKey: 'wav', displayLabel: 'WAV Lossless', isFallback: false },
    ],
    syntheticRows,
    requestedMonth,
    prevMonth
  );

  // Fallback calls KPI (sum across all fallback audio/AI/utility APIs)
  const fallbackRows = [...audioApiStats, ...aiModelStats, ...utilityApiStats].filter(
    (r) => r.isFallback
  );
  const fallbackCalls: ComparisonMetric = {
    currentMonth: fallbackRows.reduce((s, r) => s + r.currentMonth.total, 0),
    prevMonth: fallbackRows.reduce((s, r) => s + r.prevMonthTotal, 0),
    allTime: fallbackRows.reduce((s, r) => s + r.allTime.total, 0),
  };

  const apiCallsTotal: ComparisonMetric = {
    currentMonth: [...audioApiStats, ...aiModelStats, ...utilityApiStats].reduce(
      (s, r) => s + r.currentMonth.total,
      0
    ),
    prevMonth: [...audioApiStats, ...aiModelStats, ...utilityApiStats].reduce(
      (s, r) => s + r.prevMonthTotal,
      0
    ),
    allTime: [...audioApiStats, ...aiModelStats, ...utilityApiStats].reduce(
      (s, r) => s + r.allTime.total,
      0
    ),
  };

  const searchTerm = (filter.search || '').trim().toLowerCase();
  const filteredEvents = rangeEvents.filter((ev) => {
    if (filter.eventType && filter.eventType !== 'all' && ev.event_type !== filter.eventType) {
      return false;
    }
    if (filter.status && filter.status !== 'all' && ev.status !== filter.status) {
      return false;
    }
    if (searchTerm) {
      const haystack = [
        ev.track_title || '',
        ev.event_type,
        ev.source_type || '',
        ev.export_format || '',
        ev.provider || '',
        ev.model_used || '',
        ev.error_message || '',
        (ev.moods || []).join(' '),
        ev.visitor_hash,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchTerm)) return false;
    }
    return true;
  });

  return {
    storageMode,
    providerStorageMode,
    providerDbError: lastProviderDbError,
    rollupStorageMode,
    rollupDbError: lastRollupDbError,
    retentionCap: MAX_DB_ACTIVITY_ROWS,
    limitsStorageMode,
    supabaseConfigured: Boolean(cfg),
    keyMode: cfg ? cfg.keyMode : 'none',
    supabaseError: lastSupabaseError,
    envPasscodeSet: hasEnvAdminPasscode(),
    rangeDays,
    quotaSummary,
    monthCycle: {
      currentMonth,
      selectedMonth: requestedMonth,
      prevMonth,
      nextResetAtIso: resetInfo.nextResetAtIso,
      daysUntilReset: resetInfo.daysUntilReset,
      hoursUntilReset: resetInfo.hoursUntilReset,
      availableMonths,
    },
    comparison: {
      requests: {
        currentMonth: curTotals.requests,
        prevMonth: prevTotals.requests,
        allTime: allTimeTotals.requests,
      },
      songsLoaded: {
        currentMonth: curTotals.songsLoaded,
        prevMonth: prevTotals.songsLoaded,
        allTime: allTimeTotals.songsLoaded,
      },
      songsAnalyzedSuccess: {
        currentMonth: curTotals.songsAnalyzedSuccess,
        prevMonth: prevTotals.songsAnalyzedSuccess,
        allTime: allTimeTotals.songsAnalyzedSuccess,
      },
      songsAnalyzedFailed: {
        currentMonth: curTotals.songsAnalyzedFailed,
        prevMonth: prevTotals.songsAnalyzedFailed,
        allTime: allTimeTotals.songsAnalyzedFailed,
      },
      ringtonesExported: {
        currentMonth: curTotals.ringtonesExported,
        prevMonth: prevTotals.ringtonesExported,
        allTime: allTimeTotals.ringtonesExported,
      },
      uniqueUsers: {
        currentMonth: curTotals.uniqueUsers,
        prevMonth: prevTotals.uniqueUsers,
        allTime: allTimeTotals.uniqueUsers,
      },
      verifications: {
        currentMonth: curTotals.verifications,
        prevMonth: prevTotals.verifications,
        allTime: allTimeTotals.verifications,
      },
      errors: {
        currentMonth: curTotals.errors,
        prevMonth: prevTotals.errors,
        allTime: allTimeTotals.errors,
      },
      fallbackCalls,
      apiCallsTotal,
      avgLatencyMs: {
        currentMonth: curTotals.avgLatencyMs,
        prevMonth: prevTotals.avgLatencyMs,
        allTime: allTimeTotals.avgLatencyMs,
      },
    },
    totals: rangeTotals,
    audioApiStats,
    aiModelStats,
    utilityApiStats,
    moodStats,
    sourceStats,
    formatStats,
    byDay,
    bySource,
    byFormat,
    byMood,
    totalFilteredCount: filteredEvents.length,
    events: filteredEvents.slice(0, limit),
  };
}

export async function resetMonthCycleUsage(
  monthKey: string
): Promise<{ ok: boolean; error?: string }> {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) {
    return { ok: false, error: 'Invalid month key format (expected YYYY-MM).' };
  }

  // Clear in-memory monthly counters, rollups, pending deltas & events matching this month
  for (const key of Array.from(memoryProviderMonthly.keys())) {
    if (key.startsWith(`${monthKey}|`)) memoryProviderMonthly.delete(key);
  }
  for (const key of Array.from(pendingProviderDeltas.keys())) {
    if (key.startsWith(`${monthKey}|`)) pendingProviderDeltas.delete(key);
  }
  memoryMonthlyRollups.delete(monthKey);
  pendingMonthlyDeltas.delete(monthKey);
  seenVisitorsByMonth.delete(monthKey);
  for (const dayKey of Array.from(memoryDailyRollups.keys())) {
    if (dayKey.startsWith(`${monthKey}-`)) memoryDailyRollups.delete(dayKey);
  }
  for (const dayKey of Array.from(pendingDailyDeltas.keys())) {
    if (dayKey.startsWith(`${monthKey}-`)) pendingDailyDeltas.delete(dayKey);
  }
  for (const dayKey of Array.from(seenVisitorsByDay.keys())) {
    if (dayKey.startsWith(`${monthKey}-`)) seenVisitorsByDay.delete(dayKey);
  }
  for (let i = memoryEvents.length - 1; i >= 0; i--) {
    if (eventMonthKey(memoryEvents[i]) === monthKey) memoryEvents.splice(i, 1);
  }
  for (let i = pendingRawEvents.length - 1; i >= 0; i--) {
    if (eventMonthKey(pendingRawEvents[i]) === monthKey) pendingRawEvents.splice(i, 1);
  }

  if (getSupabaseConfig()) {
    try {
      const pParams = new URLSearchParams();
      pParams.append('month_key', `eq.${monthKey}`);
      const pRes = await supabaseRequest(`provider_usage_monthly?${pParams.toString()}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
      if (!pRes.ok && pRes.status !== 404) {
        return { ok: false, error: `Could not reset monthly API counters (HTTP ${pRes.status}).` };
      }

      const mrParams = new URLSearchParams();
      mrParams.append('month_key', `eq.${monthKey}`);
      await supabaseRequest(`usage_monthly_rollup?${mrParams.toString()}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      }).catch(() => {});

      const drParams = new URLSearchParams();
      drParams.append('month_key', `eq.${monthKey}`);
      await supabaseRequest(`usage_daily_rollup?${drParams.toString()}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      }).catch(() => {});

      // Compute UTC start/end timestamps for the selected month so it works even without billing_month column
      const [yStr, mStr] = monthKey.split('-');
      const startIso = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, 1, 0, 0, 0)).toISOString();
      const endIso = new Date(Date.UTC(Number(yStr), Number(mStr), 1, 0, 0, 0)).toISOString();
      const eParams = new URLSearchParams();
      eParams.append('created_at', `gte.${startIso}`);
      eParams.append('created_at', `lt.${endIso}`);
      const eRes = await supabaseRequest(`usage_events?${eParams.toString()}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
      if (!eRes.ok) {
        return { ok: false, error: `Could not reset monthly events (HTTP ${eRes.status}).` };
      }
    } catch {
      return { ok: false, error: 'Supabase monthly reset request failed.' };
    }
  }

  return { ok: true };
}

export async function deleteAnalyticsEvent(id: string): Promise<{ ok: boolean; error?: string }> {
  if (!/^[a-f0-9-]{8,64}$/i.test(id)) {
    return { ok: false, error: 'Invalid event ID.' };
  }
  const idx = memoryEvents.findIndex((e) => e.id === id);
  if (idx !== -1) memoryEvents.splice(idx, 1);

  if (getSupabaseConfig()) {
    try {
      const params = new URLSearchParams();
      params.append('id', `eq.${id}`);
      const res = await supabaseRequest(`usage_events?${params.toString()}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
      if (!res.ok) {
        return { ok: false, error: `Could not delete row (HTTP ${res.status}).` };
      }
    } catch {
      return { ok: false, error: 'Supabase delete request failed.' };
    }
  }
  return { ok: true };
}

export async function clearAllAnalyticsEvents(): Promise<{ ok: boolean; error?: string }> {
  memoryEvents.length = 0;
  pendingRawEvents.length = 0;
  memoryProviderMonthly.clear();
  pendingProviderDeltas.clear();
  memoryMonthlyRollups.clear();
  pendingMonthlyDeltas.clear();
  memoryDailyRollups.clear();
  pendingDailyDeltas.clear();
  seenVisitorsByMonth.clear();
  seenVisitorsByDay.clear();
  if (getSupabaseConfig()) {
    try {
      const res = await supabaseRequest(
        'usage_events?created_at=gte.1970-01-01T00:00:00Z',
        {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        }
      );
      if (!res.ok) {
        return { ok: false, error: `Could not clear logs (HTTP ${res.status}).` };
      }
      await Promise.all([
        supabaseRequest('provider_usage_monthly?month_key=gte.0000-00', {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        }).catch(() => {}),
        supabaseRequest('usage_monthly_rollup?month_key=gte.0000-00', {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        }).catch(() => {}),
        supabaseRequest('usage_daily_rollup?day=gte.0000-00-00', {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        }).catch(() => {}),
      ]);
    } catch {
      return { ok: false, error: 'Supabase clear request failed.' };
    }
  }
  return { ok: true };
}
