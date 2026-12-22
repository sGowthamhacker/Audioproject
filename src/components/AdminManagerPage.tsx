import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  RefreshCw,
  Trash2,
  Search,
  Lock,
  LogOut,
  Sun,
  Moon,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Database,
  Activity,
  Music2,
  FileAudio,
  LayoutDashboard,
  ServerCog,
  Cpu,
  ScrollText,
  CalendarClock,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { MOOD_CATEGORIES } from '../types/ringtone';
import { parseJsonResponseSafe } from '../utils/http';
import { BrandLogo } from './BrandLogo';
import { SecurityCaptcha } from './SecurityCaptcha';

type ThemeMode = 'dark' | 'light';
type AdminTab = 'overview' | 'apis' | 'models' | 'logs';
type EventTypeFilter = 'all' | 'source_load' | 'song_analyze' | 'ringtone_export' | 'human_verify';
type StatusFilter = 'all' | 'success' | 'failed';
type ProviderRoleFilter = 'all' | 'primary' | 'fallback' | 'used';
type ProviderViewMode = 'cards' | 'table';
type QuotaStatus = 'unset' | 'ok' | 'warning' | 'exceeded';
type QuotaSource = 'live_header' | 'env_override' | 'default_plan' | 'unlimited';

interface AdminAuthStatus {
  envPasscodeSet: boolean;
  needsSetup: boolean;
  supabaseConfigured: boolean;
  keyMode: 'service' | 'anon' | 'none';
  authenticated?: boolean;
}

interface ComparisonMetric {
  currentMonth: number;
  prevMonth: number;
  allTime: number;
}

interface ProviderComparisonRow {
  category?: string;
  itemKey: string;
  displayLabel: string;
  isFallback: boolean;
  monthlyLimit: number;
  quotaUsed: number;
  remaining: number | null;
  overage: number;
  quotaUsedPct: number | null;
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

interface QuotaSummaryBucket {
  configuredCount: number;
  liveHeaderCount: number;
  totalCount: number;
  totalMonthlyLimit: number;
  totalUsedInLimited: number;
  totalUsedAll: number;
  totalRemaining: number | null;
  totalOverage: number;
  totalAllTime: number;
  usedPct: number | null;
  rawUsedPct: number | null;
  warningCount: number;
  exceededCount: number;
}

interface AnalyticsEventRow {
  id: string;
  event_type: 'source_load' | 'song_analyze' | 'ringtone_export' | 'human_verify';
  status: 'success' | 'failed';
  source_type?: 'file' | 'url' | 'youtube' | null;
  export_format?: 'mp3' | 'm4r' | 'wav' | null;
  track_title?: string | null;
  moods?: string[] | null;
  duration_sec?: number | null;
  latency_ms?: number | null;
  visitor_hash: string;
  error_message?: string | null;
  provider?: string | null;
  model_used?: string | null;
  is_fallback?: boolean;
  created_at: string;
}

interface AdminSummaryResponse {
  storageMode: 'supabase' | 'memory';
  providerStorageMode?: 'supabase' | 'memory';
  providerDbError?: string | null;
  rollupStorageMode?: 'supabase' | 'memory';
  rollupDbError?: string | null;
  retentionCap?: number;
  limitsStorageMode?: 'supabase' | 'memory';
  supabaseConfigured: boolean;
  keyMode: 'service' | 'anon' | 'none';
  supabaseError?: string | null;
  activeSessions?: number;
  sessionStorageMode?: 'supabase' | 'memory';
  sessionDbError?: string | null;
  envPasscodeSet: boolean;
  rangeDays: number;
  quotaSummary?: {
    overall: QuotaSummaryBucket;
    audioApis: QuotaSummaryBucket;
    aiModels: QuotaSummaryBucket;
    utilityApis: QuotaSummaryBucket;
  };
  monthCycle: {
    currentMonth: string;
    selectedMonth: string;
    prevMonth: string;
    nextResetAtIso: string;
    daysUntilReset: number;
    hoursUntilReset: number;
    availableMonths: string[];
  };
  comparison: {
    requests: ComparisonMetric;
    songsLoaded: ComparisonMetric;
    songsAnalyzedSuccess: ComparisonMetric;
    songsAnalyzedFailed: ComparisonMetric;
    ringtonesExported: ComparisonMetric;
    uniqueUsers: ComparisonMetric;
    verifications: ComparisonMetric;
    errors: ComparisonMetric;
    fallbackCalls: ComparisonMetric;
    apiCallsTotal: ComparisonMetric;
    avgLatencyMs: ComparisonMetric;
  };
  totals: {
    requests: number;
    songsLoaded: number;
    songsAnalyzed: number;
    songsAnalyzedSuccess: number;
    songsAnalyzedFailed: number;
    ringtonesExported: number;
    uniqueUsers: number;
    verifications: number;
    errors: number;
    avgLatencyMs: number;
  };
  audioApiStats: ProviderComparisonRow[];
  aiModelStats: ProviderComparisonRow[];
  utilityApiStats: ProviderComparisonRow[];
  moodStats: ProviderComparisonRow[];
  sourceStats: ProviderComparisonRow[];
  formatStats: ProviderComparisonRow[];
  byDay: Array<{
    date: string;
    requests: number;
    loads: number;
    analyses: number;
    exports: number;
  }>;
  bySource: { file: number; url: number; youtube: number };
  byFormat: { mp3: number; m4r: number; wav: number };
  byMood: Array<{ mood: string; count: number }>;
  totalFilteredCount: number;
  events: AnalyticsEventRow[];
}

interface AdminManagerPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackToStudio: () => void;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatMonthLabel(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  const idx = Number(m[2]) - 1;
  return `${MONTH_NAMES[idx] || m[2]} ${m[1]}`;
}

function formatShortMonth(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return MONTH_NAMES[Number(m[2]) - 1] || m[2];
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function moodDisplayName(id: string): string {
  return MOOD_CATEGORIES.find((m) => m.id === id)?.label || id;
}

function eventTypeLabel(type: AnalyticsEventRow['event_type']): string {
  switch (type) {
    case 'source_load':
      return 'Song Load';
    case 'song_analyze':
      return 'AI Analysis';
    case 'ringtone_export':
      return 'Ringtone Export';
    case 'human_verify':
      return 'Human Verify';
    default:
      return type;
  }
}

function csvSafeCell(value: unknown): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function formatLatency(ms?: number | null): string {
  if (!ms || ms <= 0) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms}ms`;
}

function formatShortDate(isoDay: string): string {
  const parts = isoDay.split('-');
  if (parts.length !== 3) return isoDay;
  return `${parts[1]}/${parts[2]}`;
}

function formatLastUsed(iso?: string | null): string {
  if (!iso) return 'Never';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const diffMin = Math.floor((Date.now() - ms) / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatMonthDelta(cur: number, prev: number, prevMonthKey: string): string {
  const prevName = formatShortMonth(prevMonthKey);
  if (prev === 0 && cur === 0) return `0 in ${prevName}`;
  if (prev === 0) return `New vs ${prevName}`;
  const pct = Math.round(((cur - prev) / prev) * 100);
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct}% vs ${prevName}`;
}

function sharePct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((part / total) * 100));
}

function successRateText(success: number, total: number): string {
  if (total <= 0) return '—';
  return `${Math.round((success / total) * 100)}%`;
}

function quotaBarColor(status: QuotaStatus): string {
  if (status === 'exceeded') return 'bg-[#FF6B6B]';
  if (status === 'warning') return 'bg-[#FFA239]';
  if (status === 'ok') return 'bg-[#08CB00]';
  return 'bg-[#97D7FF]/55';
}

function bucketBarColor(bucket: QuotaSummaryBucket): string {
  if (bucket.totalMonthlyLimit <= 0) return 'bg-[#97D7FF]/45';
  if (bucket.exceededCount > 0 || bucket.totalUsedInLimited >= bucket.totalMonthlyLimit) {
    return 'bg-[#FF6B6B]';
  }
  if (bucket.warningCount > 0 || (bucket.rawUsedPct ?? 0) >= 80) {
    return 'bg-[#FFA239]';
  }
  return 'bg-[#08CB00]';
}

function quotaSourceLabel(source: QuotaSource): string {
  switch (source) {
    case 'live_header':
      return 'Live API header';
    case 'env_override':
      return 'Plan override';
    case 'default_plan':
      return 'Free-tier plan';
    case 'unlimited':
    default:
      return 'No monthly cap';
  }
}

function quotaStatusMeta(row: ProviderComparisonRow): { label: string; className: string } {
  if (row.monthlyLimit <= 0) {
    return { label: 'No monthly cap', className: 'text-[var(--st-ink-faint)]' };
  }
  if (row.quotaStatus === 'exceeded') {
    return {
      label: row.overage > 0 ? `Exceeded (+${row.overage.toLocaleString()})` : 'Limit reached',
      className: 'text-[#FF6B6B]',
    };
  }
  if (row.quotaStatus === 'warning') {
    return { label: 'Near limit', className: 'text-[var(--st-amber-ink)]' };
  }
  return { label: 'Within limit', className: 'text-[var(--st-green-ink)]' };
}

const QuotaCategoryMini: React.FC<{
  label: string;
  bucket: QuotaSummaryBucket;
  onClick?: () => void;
}> = ({ label, bucket, onClick }) => {
  const hasLimit = bucket.totalMonthlyLimit > 0;
  const barW = hasLimit
    ? Math.max(bucket.totalUsedInLimited > 0 ? 3 : 0, bucket.usedPct ?? 0)
    : 0;
  const remainingText =
    bucket.totalRemaining !== null ? bucket.totalRemaining.toLocaleString() : 'Uncapped';
  const Wrapper: React.ElementType = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`p-4 text-left space-y-2 transition-colors ${
        onClick ? 'hover:bg-[var(--st-hover-bg)] cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--st-ink)] truncate">{label}</span>
        <span className="font-mono tabular-nums text-[11px] text-[var(--st-ink-faint)] whitespace-nowrap">
          {hasLimit ? `${bucket.configuredCount} metered / ${bucket.totalCount}` : `${bucket.totalCount} uncapped`}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
        <div className="text-sm font-bold text-[var(--st-ink)]">
          <span className="text-[var(--st-green-ink)]">
            {(hasLimit ? bucket.totalUsedInLimited : bucket.totalUsedAll).toLocaleString()}
          </span>
          <span className="text-[var(--st-ink-disabled)] font-normal"> / </span>
          <span>{hasLimit ? bucket.totalMonthlyLimit.toLocaleString() : 'No cap'}</span>
        </div>
        <span className="text-[11px] text-[var(--st-ink-muted)] whitespace-nowrap">
          {hasLimit ? `${bucket.rawUsedPct ?? 0}% used` : `${bucket.totalAllTime.toLocaleString()} all-time`}
        </span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-[var(--st-divider)] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${bucketBarColor(bucket)}`}
          style={{ width: `${barW}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)]">
        <span>Remaining: <strong className="text-[var(--st-ink)]">{remainingText}</strong></span>
        {bucket.exceededCount > 0 ? (
          <span className="text-[#FF6B6B] font-semibold">{bucket.exceededCount} exceeded</span>
        ) : bucket.warningCount > 0 ? (
          <span className="text-[var(--st-amber-ink)] font-semibold">{bucket.warningCount} near limit</span>
        ) : bucket.liveHeaderCount > 0 ? (
          <span className="text-[var(--st-green-ink)]">{bucket.liveHeaderCount} live</span>
        ) : (
          <span className="text-[var(--st-ink-faint)]">All-time: {bucket.totalAllTime.toLocaleString()}</span>
        )}
      </div>
    </Wrapper>
  );
};

const QuotaOverviewBanner: React.FC<{
  title: string;
  selectedMonth: string;
  bucket: QuotaSummaryBucket;
  breakdown?: {
    audioApis: QuotaSummaryBucket;
    aiModels: QuotaSummaryBucket;
    utilityApis: QuotaSummaryBucket;
  };
  onNavigateTab?: (tab: AdminTab) => void;
}> = ({ title, selectedMonth, bucket, breakdown, onNavigateTab }) => {
  const hasLimit = bucket.totalMonthlyLimit > 0;
  const usedValue = hasLimit ? bucket.totalUsedInLimited : bucket.totalUsedAll;
  const barWidth = hasLimit
    ? Math.max(usedValue > 0 ? 3 : 0, bucket.usedPct ?? 0)
    : 0;
  const isOver = hasLimit && bucket.totalUsedInLimited >= bucket.totalMonthlyLimit;
  const isWarn = !isOver && hasLimit && (bucket.rawUsedPct ?? 0) >= 80;

  return (
    <section
      aria-label={title}
      className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] overflow-hidden"
    >
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm sm:text-base font-bold tracking-tight">{title}</h2>
            <p className="text-xs text-[var(--st-ink-muted)] font-mono tabular-nums">
              {formatMonthLabel(selectedMonth)}
              <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
              {bucket.configuredCount} metered API{bucket.configuredCount === 1 ? '' : 's'} totaling{' '}
              {bucket.totalMonthlyLimit.toLocaleString()} req/mo
              {bucket.totalCount > bucket.configuredCount && (
                <>
                  <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
                  {bucket.totalCount - bucket.configuredCount} uncapped
                </>
              )}
              {bucket.liveHeaderCount > 0 && (
                <>
                  <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
                  <span className="text-[var(--st-green-ink)]">
                    {bucket.liveHeaderCount} synced live from provider headers
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)] whitespace-nowrap">
            Auto-tracked · resets monthly
          </div>
        </div>

        {/* 4-Column Calculated Total Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
          <div className="space-y-0.5">
            <div className="text-xs text-[var(--st-ink-muted)]">Total API Limit</div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[var(--st-ink)]">
              {hasLimit ? bucket.totalMonthlyLimit.toLocaleString() : 'No cap'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)]">
              {hasLimit ? `Sum of all ${bucket.configuredCount} metered APIs` : 'No fixed monthly cap'}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--st-ink-muted)]">Used ({formatShortMonth(selectedMonth)})</div>
            <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[var(--st-green-ink)]">
              {usedValue.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)]">
              All-time: {bucket.totalAllTime.toLocaleString()}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--st-ink-muted)]">Remaining</div>
            <div
              className={`text-xl sm:text-2xl font-bold font-mono tabular-nums ${
                !hasLimit
                  ? 'text-[var(--st-ink-faint)]'
                  : isOver
                    ? 'text-[#FF6B6B]'
                    : isWarn
                      ? 'text-[var(--st-amber-ink)]'
                      : 'text-[var(--st-sky-ink)]'
              }`}
            >
              {bucket.totalRemaining !== null ? bucket.totalRemaining.toLocaleString() : 'Uncapped'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)]">
              {!hasLimit
                ? 'Local & free uncapped tools'
                : bucket.totalOverage > 0
                  ? `${bucket.totalOverage.toLocaleString()} over individual limit`
                  : 'Resets to 0 next UTC month'}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--st-ink-muted)]">Usage Share</div>
            <div
              className={`text-xl sm:text-2xl font-bold font-mono tabular-nums ${
                !hasLimit
                  ? 'text-[var(--st-ink-faint)]'
                  : isOver
                    ? 'text-[#FF6B6B]'
                    : isWarn
                      ? 'text-[var(--st-amber-ink)]'
                      : 'text-[var(--st-ink)]'
              }`}
            >
              {hasLimit ? `${bucket.rawUsedPct ?? 0}%` : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)]">
              {!hasLimit ? (
                'Unlimited'
              ) : bucket.exceededCount > 0 ? (
                <span className="text-[#FF6B6B] font-semibold">
                  {bucket.exceededCount} exceeded · {bucket.warningCount} near limit
                </span>
              ) : bucket.warningCount > 0 ? (
                <span className="text-[var(--st-amber-ink)] font-semibold">
                  {bucket.warningCount} near limit (80%+)
                </span>
              ) : (
                <span className="text-[var(--st-green-ink)]">All metered APIs healthy</span>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width Combined Quota Progress Bar */}
        <div className="space-y-1.5">
          <div className="h-2.5 w-full rounded-full bg-[var(--st-divider)] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${bucketBarColor(bucket)}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)]">
            <span>
              {hasLimit
                ? `You used ${usedValue.toLocaleString()} out of ${bucket.totalMonthlyLimit.toLocaleString()} total monthly requests across all metered APIs`
                : `${usedValue.toLocaleString()} calls recorded this month across uncapped tools`}
            </span>
            {hasLimit && bucket.totalRemaining !== null && (
              <span className="text-[var(--st-ink-muted)] font-semibold">
                {bucket.totalRemaining.toLocaleString()} remaining
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Optional 3-column category breakdown on Overview */}
      {breakdown && (
        <div className="border-t border-[var(--st-divider)] bg-[var(--st-well-soft)] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--st-divider)]">
          <QuotaCategoryMini
            label="YouTube & Audio APIs"
            bucket={breakdown.audioApis}
            onClick={onNavigateTab ? () => onNavigateTab('apis') : undefined}
          />
          <QuotaCategoryMini
            label="AI Analysis Models"
            bucket={breakdown.aiModels}
            onClick={onNavigateTab ? () => onNavigateTab('models') : undefined}
          />
          <QuotaCategoryMini
            label="Utility & Export APIs"
            bucket={breakdown.utilityApis}
            onClick={onNavigateTab ? () => onNavigateTab('apis') : undefined}
          />
        </div>
      )}
    </section>
  );
};

const ProviderComparisonSection: React.FC<{
  title: string;
  subtitle: string;
  rows: ProviderComparisonRow[];
  selectedMonth: string;
  prevMonth: string;
  roleFilter: ProviderRoleFilter;
  viewMode: ProviderViewMode;
  search: string;
  emptyText: string;
}> = ({
  title,
  subtitle,
  rows,
  selectedMonth,
  prevMonth,
  roleFilter,
  viewMode,
  search,
  emptyText,
}) => {
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (roleFilter === 'primary' && r.isFallback) return false;
      if (roleFilter === 'fallback' && !r.isFallback) return false;
      if (roleFilter === 'used' && r.allTime.total === 0 && r.currentMonth.total === 0 && r.quotaUsed === 0) {
        return false;
      }
      if (q && !r.displayLabel.toLowerCase().includes(q) && !r.itemKey.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, roleFilter, search]);

  const sumLimit = filtered.reduce((s, r) => s + (r.monthlyLimit > 0 ? r.monthlyLimit : 0), 0);
  const sumUsedInLimited = filtered.reduce(
    (s, r) => s + (r.monthlyLimit > 0 ? r.quotaUsed : 0),
    0
  );
  const sumMonth = filtered.reduce((s, r) => s + (r.monthlyLimit > 0 ? r.quotaUsed : r.currentMonth.total), 0);
  const sumPrev = filtered.reduce((s, r) => s + r.prevMonthTotal, 0);
  const sumAllTime = filtered.reduce((s, r) => s + r.allTime.total, 0);
  const sumRemaining = sumLimit > 0 ? Math.max(0, sumLimit - sumUsedInLimited) : null;
  const totalPct = sumLimit > 0 ? Math.round((sumUsedInLimited / sumLimit) * 100) : null;
  const maxAllTime = Math.max(1, ...filtered.map((r) => r.allTime.total));

  return (
    <section className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] overflow-hidden">
      <div className="px-5 py-4 border-b border-[var(--st-divider)] flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h3 className="text-sm sm:text-base font-bold tracking-tight">{title}</h3>
          <p className="text-xs text-[var(--st-ink-muted)] mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[var(--st-ink-muted)]">
          <span>
            Total Limit:{' '}
            <strong className="text-[var(--st-ink)]">
              {sumLimit > 0 ? sumLimit.toLocaleString() : 'Uncapped'}
            </strong>
          </span>
          <span className="text-[var(--st-ink-disabled)]">·</span>
          <span>
            Used: <strong className="text-[var(--st-green-ink)]">{(sumLimit > 0 ? sumUsedInLimited : sumMonth).toLocaleString()}</strong>
          </span>
          <span className="text-[var(--st-ink-disabled)]">·</span>
          <span>
            Remaining:{' '}
            <strong className="text-[var(--st-sky-ink)]">
              {sumRemaining !== null ? sumRemaining.toLocaleString() : '—'}
            </strong>
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 px-4 text-center text-xs text-[var(--st-ink-muted)]">{emptyText}</div>
      ) : viewMode === 'cards' ? (
        <>
          <div className="divide-y divide-[var(--st-divider)]">
            {filtered.map((row) => {
              const status = quotaStatusMeta(row);
              const displayedUsed = row.monthlyLimit > 0 ? row.quotaUsed : row.currentMonth.total;
              const barW =
                row.monthlyLimit > 0
                  ? Math.min(100, Math.max(displayedUsed > 0 ? 3 : 0, row.quotaUsedPct ?? 0))
                  : row.allTime.total > 0
                    ? Math.max(3, Math.round((row.currentMonth.total / maxAllTime) * 100))
                    : 0;
              const activeOk =
                row.currentMonth.total > 0
                  ? successRateText(row.currentMonth.success, row.currentMonth.total)
                  : successRateText(row.allTime.success, row.allTime.total);
              const activeLatency =
                row.currentMonth.total > 0 ? row.currentMonth.avgLatencyMs : row.allTime.avgLatencyMs;
              const lastIso = row.currentMonth.lastUsedAt || row.allTime.lastUsedAt;

              return (
                <div
                  key={row.itemKey}
                  className="px-5 py-4 hover:bg-[var(--st-hover-bg)]/60 transition-colors space-y-3"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Left: Identity & Role */}
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[var(--st-ink)]">
                          {row.displayLabel}
                        </span>
                        <span className="text-[var(--st-ink-disabled)] text-xs">·</span>
                        <span
                          className={`text-xs font-medium ${
                            row.isFallback ? 'text-[var(--st-amber-ink)]' : 'text-[var(--st-sky-ink)]'
                          }`}
                        >
                          {row.isFallback ? 'Fallback' : 'Primary'}
                        </span>
                        <span className="text-[var(--st-ink-disabled)] text-xs">·</span>
                        <span className={`text-xs font-medium ${status.className}`}>
                          {status.label}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--st-ink-faint)] truncate">
                        {row.itemKey}
                        <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
                        <span className={row.quotaSource === 'live_header' ? 'text-[var(--st-green-ink)]' : ''}>
                          {quotaSourceLabel(row.quotaSource)}
                        </span>
                      </div>
                    </div>

                    {/* Right: 3-Column Limit / Used / Remaining */}
                    <div className="grid grid-cols-3 gap-4 sm:gap-7 shrink-0 items-center">
                      <div className="space-y-0.5">
                        <div className="text-[11px] text-[var(--st-ink-faint)]">Monthly Limit</div>
                        <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-[var(--st-ink)]">
                          {row.monthlyLimit > 0 ? row.monthlyLimit.toLocaleString() : 'Uncapped'}
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <div className="text-[11px] text-[var(--st-ink-faint)]">
                          Used ({formatShortMonth(selectedMonth)})
                        </div>
                        <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-[var(--st-green-ink)]">
                          {displayedUsed.toLocaleString()}
                        </div>
                      </div>

                      <div className="space-y-0.5 text-right sm:text-left">
                        <div className="text-[11px] text-[var(--st-ink-faint)]">Remaining</div>
                        <div
                          className={`text-sm sm:text-base font-bold font-mono tabular-nums ${
                            row.monthlyLimit <= 0
                              ? 'text-[var(--st-ink-faint)]'
                              : row.quotaStatus === 'exceeded'
                                ? 'text-[#FF6B6B]'
                                : row.quotaStatus === 'warning'
                                  ? 'text-[var(--st-amber-ink)]'
                                  : 'text-[var(--st-sky-ink)]'
                          }`}
                        >
                          {row.remaining !== null ? row.remaining.toLocaleString() : '—'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Full-width Quota Progress Meter */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-3">
                      <div className="h-2 flex-1 rounded-full bg-[var(--st-divider)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${quotaBarColor(row.quotaStatus)}`}
                          style={{ width: `${barW}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)] w-12 text-right whitespace-nowrap">
                        {row.quotaUsedPct !== null ? `${row.quotaUsedPct}%` : '—'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)]">
                      <span>
                        {formatShortMonth(prevMonth)}: {row.prevMonthTotal.toLocaleString()}
                        <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
                        All-time: {row.allTime.total.toLocaleString()}
                        <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
                        OK rate: {activeOk}
                      </span>
                      <span>
                        Latency: {formatLatency(activeLatency)}
                        <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
                        Last used: {formatLastUsed(lastIso)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Group Totals Footer */}
          <div className="border-t border-[var(--st-border)] bg-[var(--st-well-soft)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
            <span className="font-sans font-semibold text-[var(--st-ink)]">
              Combined Total ({filtered.length} providers)
            </span>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <span>
                Total Limit:{' '}
                <strong className="text-[var(--st-ink)]">
                  {sumLimit > 0 ? sumLimit.toLocaleString() : 'Uncapped'}
                </strong>
              </span>
              <span>
                Used:{' '}
                <strong className="text-[var(--st-green-ink)]">
                  {(sumLimit > 0 ? sumUsedInLimited : sumMonth).toLocaleString()}
                </strong>
              </span>
              <span>
                Remaining:{' '}
                <strong className="text-[var(--st-sky-ink)]">
                  {sumRemaining !== null ? sumRemaining.toLocaleString() : '—'}
                </strong>
              </span>
              <span>
                Usage: <strong className="text-[var(--st-ink)]">{totalPct !== null ? `${totalPct}%` : '—'}</strong>
              </span>
              <span className="text-[var(--st-ink-muted)]">
                All-time: {sumAllTime.toLocaleString()}
              </span>
            </div>
          </div>
        </>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--st-divider)] text-[var(--st-ink-muted)] bg-[var(--st-well-soft)]">
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Provider</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Role</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Monthly Limit</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Used ({formatShortMonth(selectedMonth)})
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Remaining</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap min-w-[150px]">
                  Quota Meter
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  {formatShortMonth(prevMonth)}
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">All-Time</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">OK Rate</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Latency</th>
                <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap">Last Used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--st-divider)]">
              {filtered.map((row) => {
                const displayedUsed = row.monthlyLimit > 0 ? row.quotaUsed : row.currentMonth.total;
                const barW =
                  row.monthlyLimit > 0
                    ? Math.min(100, Math.max(displayedUsed > 0 ? 3 : 0, row.quotaUsedPct ?? 0))
                    : 0;
                const activeOk =
                  row.currentMonth.total > 0
                    ? successRateText(row.currentMonth.success, row.currentMonth.total)
                    : successRateText(row.allTime.success, row.allTime.total);
                const activeLatency =
                  row.currentMonth.total > 0
                    ? row.currentMonth.avgLatencyMs
                    : row.allTime.avgLatencyMs;
                const lastIso = row.currentMonth.lastUsedAt || row.allTime.lastUsedAt;
                const okRateNum =
                  row.currentMonth.total > 0
                    ? Math.round((row.currentMonth.success / row.currentMonth.total) * 100)
                    : row.allTime.total > 0
                      ? Math.round((row.allTime.success / row.allTime.total) * 100)
                      : null;

                return (
                  <tr
                    key={row.itemKey}
                    className="h-11 hover:bg-[var(--st-hover-bg)] transition-colors"
                  >
                    <td className="py-2.5 px-4 min-w-[190px]">
                      <div className="font-semibold text-[var(--st-ink)] leading-snug">
                        {row.displayLabel}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--st-ink-faint)] truncate max-w-[240px]">
                        {row.itemKey} · {quotaSourceLabel(row.quotaSource)}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 px-3 whitespace-nowrap font-medium ${
                        row.isFallback ? 'text-[var(--st-amber-ink)]' : 'text-[var(--st-sky-ink)]'
                      }`}
                    >
                      {row.isFallback ? 'Fallback' : 'Primary'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--st-ink)] whitespace-nowrap">
                      {row.monthlyLimit > 0 ? row.monthlyLimit.toLocaleString() : 'Uncapped'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[var(--st-green-ink)] whitespace-nowrap">
                      {displayedUsed.toLocaleString()}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        row.monthlyLimit <= 0
                          ? 'text-[var(--st-ink-faint)]'
                          : row.quotaStatus === 'exceeded'
                            ? 'text-[#FF6B6B]'
                            : row.quotaStatus === 'warning'
                              ? 'text-[var(--st-amber-ink)]'
                              : 'text-[var(--st-sky-ink)]'
                      }`}
                    >
                      {row.remaining !== null ? row.remaining.toLocaleString() : '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {row.monthlyLimit > 0 ? (
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-[var(--st-divider)] overflow-hidden min-w-[72px]">
                            <div
                              className={`h-full rounded-full ${quotaBarColor(row.quotaStatus)}`}
                              style={{ width: `${barW}%` }}
                            />
                          </div>
                          <span
                            className={`text-[11px] font-mono tabular-nums w-12 text-right ${
                              row.quotaStatus === 'exceeded'
                                ? 'text-[#FF6B6B] font-semibold'
                                : row.quotaStatus === 'warning'
                                  ? 'text-[var(--st-amber-ink)] font-semibold'
                                  : 'text-[var(--st-ink-muted)]'
                            }`}
                          >
                            {row.quotaUsedPct ?? 0}%
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[var(--st-ink-faint)]">No cap</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--st-ink-muted)] whitespace-nowrap">
                      {row.prevMonthTotal.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--st-ink)] whitespace-nowrap">
                      {row.allTime.total.toLocaleString()}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                        okRateNum === null
                          ? 'text-[var(--st-ink-faint)]'
                          : okRateNum >= 80
                            ? 'text-[var(--st-green-ink)]'
                            : okRateNum >= 50
                              ? 'text-[var(--st-amber-ink)]'
                              : 'text-[var(--st-peach-ink)]'
                      }`}
                    >
                      {activeOk}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--st-sky-ink)] whitespace-nowrap">
                      {formatLatency(activeLatency)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--st-ink-faint)] whitespace-nowrap">
                      {formatLastUsed(lastIso)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--st-border)] bg-[var(--st-well-soft)] text-xs font-semibold">
                <td className="py-2.5 px-4" colSpan={2}>
                  Total ({filtered.length} providers)
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--st-ink)]">
                  {sumLimit > 0 ? sumLimit.toLocaleString() : 'Uncapped'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--st-green-ink)]">
                  {(sumLimit > 0 ? sumUsedInLimited : sumMonth).toLocaleString()}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--st-sky-ink)]">
                  {sumRemaining !== null ? sumRemaining.toLocaleString() : '—'}
                </td>
                <td className="py-2.5 px-3 text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)]">
                  {totalPct !== null ? `${totalPct}% combined` : 'Uncapped'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--st-ink-muted)]">
                  {sumPrev.toLocaleString()}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {sumAllTime.toLocaleString()}
                </td>
                <td className="py-2.5 px-4 text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)] text-right" colSpan={3}>
                  {sumAllTime > 0
                    ? `${sharePct(sumMonth, sumAllTime)}% in ${formatShortMonth(selectedMonth)}`
                    : 'No calls yet'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};



export const AdminManagerPage: React.FC<AdminManagerPageProps> = ({
  theme,
  onToggleTheme,
  onBackToStudio,
}) => {
  const isLight = theme === 'light';

  // Admin session is stored strictly in Supabase DB + HttpOnly cookie (zero localStorage/sessionStorage)
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [adminCaptchaToken, setAdminCaptchaToken] = useState<string | null>(null);
  const [adminCaptchaExpiresAt, setAdminCaptchaExpiresAt] = useState<number>(0);
  const [adminCaptchaPrompt, setAdminCaptchaPrompt] = useState(false);
  const [adminCaptchaResetKey, setAdminCaptchaResetKey] = useState(0);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });

  const [eventTypeFilter, setEventTypeFilter] = useState<EventTypeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [providerRoleFilter, setProviderRoleFilter] = useState<ProviderRoleFilter>('all');
  const [providerViewMode, setProviderViewMode] = useState<ProviderViewMode>('cards');
  const [providerSearch, setProviderSearch] = useState('');

  const [summary, setSummary] = useState<AdminSummaryResponse | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [confirmResetMonthOpen, setConfirmResetMonthOpen] = useState(false);
  const [isResettingMonth, setIsResettingMonth] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [hoveredDay, setHoveredDay] = useState<{
    date: string;
    requests: number;
    loads: number;
    analyses: number;
    exports: number;
  } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 260);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const loadAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/admin/auth-status', {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Could not check admin status.');
      const data = await parseJsonResponseSafe<AdminAuthStatus>(res);
      setAuthStatus(data);
      setIsAuthenticated(Boolean(data.authenticated));
    } catch {
      setAuthError('Unable to reach server authentication status.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus();
  }, [loadAuthStatus]);

  const fetchSummary = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const params = new URLSearchParams({
        rangeDays: String(rangeDays),
        monthKey: selectedMonth,
        eventType: eventTypeFilter,
        status: statusFilter,
        search: debouncedSearch,
        limit: '250',
      });
      const res = await fetch(`/api/admin/summary?${params.toString()}`, {
        credentials: 'include',
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      const data = await parseJsonResponseSafe<AdminSummaryResponse & { error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Failed to load analytics.');
      setSummary(data);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoadingSummary(false);
    }
  }, [isAuthenticated, rangeDays, selectedMonth, eventTypeFilter, statusFilter, debouncedSearch]);

  useEffect(() => {
    if (isAuthenticated) {
      void fetchSummary();
    }
  }, [isAuthenticated, fetchSummary]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (authStatus?.needsSetup) {
      if (passwordInput.length < 6) {
        setAuthError('Choose a password with at least 6 characters.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('Passwords do not match.');
        return;
      }
    } else if (!passwordInput) {
      setAuthError('Enter your admin password.');
      return;
    }

    if (!adminCaptchaToken || Date.now() >= adminCaptchaExpiresAt) {
      setAdminCaptchaToken(null);
      setAdminCaptchaExpiresAt(0);
      setAdminCaptchaPrompt(true);
      setAuthError('Complete the security check before signing in.');
      return;
    }

    setAdminCaptchaPrompt(false);
    setAuthSubmitting(true);
    try {
      const endpoint = authStatus?.needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RingtoneStudio',
          'x-human-token': adminCaptchaToken,
        },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await parseJsonResponseSafe<{ authenticated?: boolean; error?: string }>(res);
      if (!res.ok || !data.authenticated) {
        throw new Error(data.error || 'Authentication failed.');
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      setAdminCaptchaToken(null);
      setAdminCaptchaExpiresAt(0);
      setIsAuthenticated(true);
      setAuthStatus((prev) => (prev ? { ...prev, needsSetup: false, authenticated: true } : prev));
    } catch (err) {
      setAdminCaptchaToken(null);
      setAdminCaptchaExpiresAt(0);
      setAdminCaptchaResetKey((k) => k + 1);
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'RingtoneStudio' },
      });
    } catch {
      // Clear local view state regardless of transient network error
    }
    setIsAuthenticated(false);
    setSummary(null);
    setPasswordModalOpen(false);
    setConfirmClearOpen(false);
    setConfirmResetMonthOpen(false);
    setNotice(null);
    setAuthError(null);
    setAdminCaptchaToken(null);
    setAdminCaptchaExpiresAt(0);
    setAdminCaptchaPrompt(false);
    setAdminCaptchaResetKey((k) => k + 1);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
  };

  const handleResetMonth = async () => {
    if (!isAuthenticated) return;
    setIsResettingMonth(true);
    setNotice(null);
    setSummaryError(null);
    try {
      const res = await fetch('/api/admin/reset-month', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RingtoneStudio',
        },
        body: JSON.stringify({ monthKey: selectedMonth }),
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        return;
      }
      const data = await parseJsonResponseSafe<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Could not reset month counters.');
      setConfirmResetMonthOpen(false);
      setNotice(`All usage counters for ${formatMonthLabel(selectedMonth)} have been reset to 0.`);
      await fetchSummary();
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Failed to reset month cycle.');
    } finally {
      setIsResettingMonth(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!isAuthenticated) return;
    setDeletingId(id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/events/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-Requested-With': 'RingtoneStudio' },
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        return;
      }
      if (!res.ok) {
        const d = await parseJsonResponseSafe<{ error?: string }>(res);
        throw new Error(d.error || 'Could not delete log row.');
      }
      await fetchSummary();
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Could not delete row.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearLogs = async () => {
    if (!isAuthenticated) return;
    setIsClearing(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/events', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'X-Requested-With': 'RingtoneStudio' },
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        return;
      }
      if (!res.ok) {
        const d = await parseJsonResponseSafe<{ error?: string }>(res);
        throw new Error(d.error || 'Could not clear analytics logs.');
      }
      setConfirmClearOpen(false);
      setNotice('All analytics logs and monthly counters have been cleared.');
      await fetchSummary();
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Failed to clear logs.');
    } finally {
      setIsClearing(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) return;
    if (newPasswordInput.length < 6) {
      setSummaryError('New password must be at least 6 characters.');
      return;
    }
    setPasswordBusy(true);
    setSummaryError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'RingtoneStudio',
        },
        body: JSON.stringify({ newPassword: newPasswordInput }),
      });
      if (res.status === 401) {
        setIsAuthenticated(false);
        return;
      }
      const data = await parseJsonResponseSafe<{ ok?: boolean; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Could not update password.');
      setNewPasswordInput('');
      setPasswordModalOpen(false);
      setNotice('Admin password updated successfully.');
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Password update failed.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!summary || summary.events.length === 0) return;
    const headers = [
      'Timestamp',
      'Event Type',
      'Status',
      'Source',
      'Provider / Model',
      'Fallback Used',
      'Format',
      'Track Title',
      'Moods',
      'Duration (s)',
      'Latency (ms)',
      'User ID',
      'Error',
    ];
    const rows = summary.events.map((ev) => [
      csvSafeCell(ev.created_at),
      csvSafeCell(eventTypeLabel(ev.event_type)),
      csvSafeCell(ev.status),
      csvSafeCell(ev.source_type || ''),
      csvSafeCell(ev.model_used || ev.provider || ''),
      csvSafeCell(ev.is_fallback ? 'Yes' : 'No'),
      csvSafeCell(ev.export_format || ''),
      csvSafeCell(ev.track_title || ''),
      csvSafeCell((ev.moods || []).join(', ')),
      csvSafeCell(ev.duration_sec ?? ''),
      csvSafeCell(ev.latency_ms ?? ''),
      csvSafeCell(ev.visitor_hash),
      csvSafeCell(ev.error_message || ''),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ringtone-studio-analytics-${selectedMonth}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const maxDailyRequests = useMemo(() => {
    if (!summary || summary.byDay.length === 0) return 1;
    return Math.max(1, ...summary.byDay.map((d) => d.requests));
  }, [summary]);

  const topAudioApi = useMemo(() => {
    if (!summary) return null;
    return [...summary.audioApiStats]
      .filter((r) => r.allTime.total > 0)
      .sort(
        (a, b) =>
          b.currentMonth.total - a.currentMonth.total || b.allTime.total - a.allTime.total
      )[0] || null;
  }, [summary]);

  const topAiModel = useMemo(() => {
    if (!summary) return null;
    return [...summary.aiModelStats]
      .filter((r) => r.allTime.total > 0)
      .sort(
        (a, b) =>
          b.currentMonth.total - a.currentMonth.total || b.allTime.total - a.allTime.total
      )[0] || null;
  }, [summary]);

  const topMood = useMemo(() => {
    if (!summary) return null;
    return [...summary.moodStats]
      .filter((r) => r.allTime.total > 0)
      .sort(
        (a, b) =>
          b.currentMonth.total - a.currentMonth.total || b.allTime.total - a.allTime.total
      )[0] || null;
  }, [summary]);

  const currentMonthKey = summary?.monthCycle.currentMonth || selectedMonth;
  const prevMonthKey = summary?.monthCycle.prevMonth || shiftMonthKey(selectedMonth, -1);
  const canStepNextMonth = selectedMonth < currentMonthKey;

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'apis', label: 'Fallback APIs', icon: ServerCog },
    { id: 'models', label: 'Models & Moods', icon: Cpu },
    { id: 'logs', label: 'Activity Log', icon: ScrollText },
  ];

  // --- Restoring HttpOnly DB Session ---
  if (authLoading && !isAuthenticated) {
    return (
      <div className="min-h-screen bg-[var(--st-page)] text-[var(--st-ink)] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-[var(--st-ink-muted)]">
          <RefreshCw className="w-4 h-4 text-[var(--st-green-ink)] animate-spin" />
          <span>Restoring admin session...</span>
        </div>
      </div>
    );
  }

  // --- Unauthenticated / First-Run Setup View ---
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[var(--st-page)] text-[var(--st-ink)] flex flex-col transition-colors duration-200">
        <header className="border-b border-[var(--st-border)] bg-[var(--st-chrome)]">
          <div className="w-full px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <BrandLogo className="w-8 h-8" />
              <span className="text-base sm:text-lg font-bold tracking-tight">Admin Manager</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-card)] hover:border-[#08CB00] transition-colors cursor-pointer"
              >
                {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#FFA239]" />}
              </button>
              <button
                type="button"
                onClick={onBackToStudio}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs font-semibold hover:border-[#08CB00] transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Studio</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#08CB00]/15 border border-[#08CB00]/40 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[var(--st-green-ink)]" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">
                {authStatus?.needsSetup ? 'Set Up Admin Password' : 'Admin Sign In'}
              </h1>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-password" className="block text-xs font-semibold">
                  {authStatus?.needsSetup ? 'New Admin Password' : 'Admin Password'}
                </label>
                <input
                  id="admin-password"
                  type="password"
                  autoComplete={authStatus?.needsSetup ? 'new-password' : 'current-password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  disabled={authSubmitting}
                  placeholder={authStatus?.needsSetup ? 'Minimum 6 characters' : 'Enter passcode'}
                  className="w-full min-h-[44px] px-3.5 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm text-[var(--st-ink)] placeholder:text-[var(--st-ink-faint)] focus:outline-none focus:border-[#08CB00]"
                />
              </div>

              {authStatus?.needsSetup && (
                <div className="space-y-1.5">
                  <label htmlFor="admin-password-confirm" className="block text-xs font-semibold">
                    Confirm Password
                  </label>
                  <input
                    id="admin-password-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    disabled={authSubmitting}
                    placeholder="Re-enter password"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm text-[var(--st-ink)] placeholder:text-[var(--st-ink-faint)] focus:outline-none focus:border-[#08CB00]"
                  />
                </div>
              )}

              <SecurityCaptcha
                scope="admin"
                highlighted={adminCaptchaPrompt}
                disabled={authSubmitting}
                resetKey={adminCaptchaResetKey}
                onVerified={(grant) => {
                  setAdminCaptchaToken(grant.token);
                  setAdminCaptchaExpiresAt(grant.expiresAt);
                  setAdminCaptchaPrompt(false);
                  setAuthError(null);
                }}
                onExpired={() => {
                  setAdminCaptchaToken(null);
                  setAdminCaptchaExpiresAt(0);
                }}
              />

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-[#FFA239]/45 bg-[#FFA239]/12 px-3.5 py-2.5 text-xs text-[var(--st-peach-ink)]"
                >
                  <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[44px] rounded-lg bg-[#08CB00] text-black text-sm font-bold hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
              >
                {authSubmitting
                  ? 'Verifying...'
                  : authStatus?.needsSetup
                    ? 'Save & Open Admin Manager'
                    : 'Sign In'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  // --- Authenticated Admin Workspace ---
  const kpiCards: Array<{
    label: string;
    metric?: ComparisonMetric;
    subline: string;
    accentColor: string;
    barColor: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      label: 'Total Requests',
      metric: summary?.comparison.requests,
      subline: summary
        ? `${summary.comparison.errors.currentMonth} failed · avg ${formatLatency(summary.comparison.avgLatencyMs.currentMonth)}`
        : 'Loading...',
      accentColor: 'text-[var(--st-sky-ink)]',
      barColor: 'bg-[#97D7FF]',
      icon: Activity,
    },
    {
      label: 'Songs Analyzed',
      metric: summary?.comparison.songsAnalyzedSuccess,
      subline: summary
        ? `${summary.comparison.songsLoaded.currentMonth} loaded · ${summary.comparison.songsAnalyzedFailed.currentMonth} failed`
        : 'Loading...',
      accentColor: 'text-[var(--st-green-ink)]',
      barColor: 'bg-[#08CB00]',
      icon: Music2,
    },
    {
      label: 'Ringtones Exported',
      metric: summary?.comparison.ringtonesExported,
      subline: summary
        ? `${summary.comparison.uniqueUsers.currentMonth} active users this month`
        : 'Loading...',
      accentColor: 'text-[var(--st-amber-ink)]',
      barColor: 'bg-[#FFA239]',
      icon: FileAudio,
    },
    {
      label: 'Fallback API Calls',
      metric: summary?.comparison.fallbackCalls,
      subline: summary
        ? `${summary.comparison.apiCallsTotal.currentMonth} total provider calls this month`
        : 'Loading...',
      accentColor: 'text-[var(--st-aqua-ink)]',
      barColor: 'bg-[#9ED3DC]',
      icon: ServerCog,
    },
  ];

  const totalMoodMonth = summary
    ? summary.moodStats.reduce((s, r) => s + r.currentMonth.total, 0)
    : 0;
  const maxMoodAll = summary
    ? Math.max(1, ...summary.moodStats.map((r) => r.allTime.total))
    : 1;

  const totalModelMonth = summary
    ? summary.aiModelStats.reduce((s, r) => s + r.currentMonth.total, 0)
    : 0;
  const totalModelAll = summary
    ? summary.aiModelStats.reduce((s, r) => s + r.allTime.total, 0)
    : 0;

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[var(--st-page)] text-[var(--st-ink)] flex flex-col transition-colors duration-200">
      {/* Top Bar */}
      <header className="border-b border-[var(--st-border)] bg-[var(--st-chrome)] sticky top-0 shrink-0 z-30">
        <div className="w-full px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToStudio}
              className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BrandLogo className="w-8 h-8" />
              <span className="hidden sm:inline">Ringtone Studio</span>
            </button>
            <span className="text-[var(--st-ink-disabled)]">/</span>
            <h1 className="text-sm sm:text-base font-semibold text-[var(--st-green-ink)] truncate">
              Admin Manager
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:inline-flex items-center rounded-lg border border-[var(--st-border)] bg-[var(--st-well)] h-10 px-1 gap-1">
              <button
                type="button"
                onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, -1))}
                aria-label="Previous month"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono font-semibold px-2 whitespace-nowrap tabular-nums">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                disabled={!canStepNextMonth}
                onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, 1))}
                aria-label="Next month"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-card)] hover:border-[#08CB00] transition-colors cursor-pointer"
            >
              {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#FFA239]" />}
            </button>

            <button
              type="button"
              onClick={onBackToStudio}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-card)] text-xs font-semibold hover:border-[#08CB00] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Studio</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[var(--st-border)] bg-[var(--st-card)] text-xs font-semibold text-[var(--st-ink-muted)] hover:text-[var(--st-amber-ink)] hover:border-[#FFA239]/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace: Sidebar (desktop) + Viewport */}
      <div className="flex-1 min-h-0 w-full flex flex-col lg:flex-row lg:overflow-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-60 shrink-0 flex-col border-r border-[var(--st-border)] bg-[var(--st-chrome)] px-3 py-5 gap-6 lg:h-full lg:overflow-y-auto">
          <nav aria-label="Admin sections" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[42px] flex items-center gap-3 px-3.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--st-active)] text-[var(--st-green-ink)] font-semibold'
                      : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[var(--st-divider)] pt-4 px-2 space-y-3 text-xs">
            <div className="space-y-1">
              <div className="text-[var(--st-ink-faint)]">Monthly Recycle Cycle</div>
              <div className="font-mono tabular-nums font-semibold text-[var(--st-ink)]">
                {formatMonthLabel(currentMonthKey)}
              </div>
              {summary && (
                <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)]">
                  Resets to 0 in {summary.monthCycle.daysUntilReset}d {summary.monthCycle.hoursUntilReset}h (UTC)
                </div>
              )}
            </div>

            <div className="space-y-1 pt-2 border-t border-[var(--st-divider)]">
              <div className="text-[var(--st-ink-faint)]">Database</div>
              <div
                className={`font-medium ${
                  summary?.storageMode === 'supabase'
                    ? 'text-[var(--st-green-ink)]'
                    : 'text-[var(--st-amber-ink)]'
                }`}
              >
                {summary?.storageMode === 'supabase' ? 'Supabase Connected' : 'Memory Fallback'}
              </div>
              {summary?.storageMode === 'supabase' && (
                <>
                  <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)]">
                    {summary.sessionStorageMode === 'supabase'
                      ? `${summary.activeSessions ?? 1} active DB session${(summary.activeSessions ?? 1) === 1 ? '' : 's'}`
                      : 'Sessions in memory'}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)]">
                    {summary.rollupStorageMode === 'supabase'
                      ? `Merged rollups · ${summary.retentionCap ?? 300}-row log cap`
                      : `Run SQL for rollups · ${summary.retentionCap ?? 300}-row cap`}
                  </div>
                </>
              )}
            </div>

            <div className="pt-2 border-t border-[var(--st-divider)] flex flex-col gap-1.5">
              {!summary?.envPasscodeSet && (
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[var(--st-sky-ink)] font-semibold hover:underline cursor-pointer text-left py-1"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Change Password</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void fetchSummary()}
                disabled={loadingSummary}
                className="inline-flex items-center gap-1.5 text-[var(--st-green-ink)] font-semibold hover:underline cursor-pointer text-left py-1 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
                <span>Refresh Data</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 min-h-0 lg:overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 space-y-5 pb-16">
          {/* Mobile Tab Bar + Month Switcher */}
          <div className="lg:hidden space-y-3">
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[var(--st-card)] border border-[var(--st-border)]">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`min-h-[40px] px-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap truncate ${
                      active ? 'bg-[#08CB00] text-black' : 'text-[var(--st-ink-muted)]'
                    }`}
                  >
                    {item.label === 'Models & Moods'
                      ? 'Models'
                      : item.label === 'Fallback APIs'
                        ? 'APIs'
                        : item.label === 'Activity Log'
                          ? 'Logs'
                          : item.label}
                  </button>
                );
              })}
            </div>

            <div className="sm:hidden flex items-center justify-between rounded-lg border border-[var(--st-border)] bg-[var(--st-card)] px-2 h-10">
              <button
                type="button"
                onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, -1))}
                aria-label="Previous month"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[var(--st-ink-muted)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono font-semibold tabular-nums">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                disabled={!canStepNextMonth}
                onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, 1))}
                aria-label="Next month"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[var(--st-ink-muted)] disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Monthly Cycle Header Strip */}
          <section className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <CalendarClock className="w-4 h-4 text-[var(--st-green-ink)] shrink-0" />
              <div className="text-xs leading-relaxed">
                <span className="font-semibold text-[var(--st-ink)]">
                  {formatMonthLabel(selectedMonth)} vs All-Time Total
                </span>
                <span className="mx-1.5 text-[var(--st-ink-disabled)]">·</span>
                <span className="text-[var(--st-ink-muted)] font-mono tabular-nums">
                  {summary
                    ? `Auto-recycles to 0 on ${new Date(summary.monthCycle.nextResetAtIso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} (${summary.monthCycle.daysUntilReset}d ${summary.monthCycle.hoursUntilReset}h)`
                    : 'Every UTC month starts fresh at 0'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {selectedMonth !== currentMonthKey && (
                <button
                  type="button"
                  onClick={() => setSelectedMonth(currentMonthKey)}
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-well)] text-xs font-semibold text-[var(--st-sky-ink)] hover:border-[#97D7FF] cursor-pointer whitespace-nowrap"
                >
                  Jump to Current
                </button>
              )}

              {!confirmResetMonthOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmResetMonthOpen(true)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-lg border border-[var(--st-border)] bg-[var(--st-well)] text-xs font-semibold text-[var(--st-ink-muted)] hover:text-[var(--st-amber-ink)] hover:border-[#FFA239]/60 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset {formatShortMonth(selectedMonth)}</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isResettingMonth}
                    onClick={() => void handleResetMonth()}
                    className="min-h-[36px] px-3 rounded-lg bg-[#FFA239] text-black text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {isResettingMonth ? 'Resetting...' : `Confirm Zero ${formatShortMonth(selectedMonth)}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetMonthOpen(false)}
                    className="min-h-[36px] px-2.5 rounded-lg border border-[var(--st-border)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => void fetchSummary()}
                disabled={loadingSummary}
                aria-label="Refresh analytics"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-well)] hover:border-[#08CB00] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </section>

          {/* Notices & Errors */}
          {(summary?.rollupDbError || summary?.providerDbError || summary?.supabaseError || summary?.sessionDbError) && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#FFA239]/45 bg-[#FFA239]/12 px-4 py-3 text-xs text-[var(--st-peach-ink)]"
            >
              <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0 mt-0.5" />
              <span>
                {summary.rollupDbError || summary.providerDbError || summary.supabaseError || summary.sessionDbError}
              </span>
            </div>
          )}

          {summaryError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#FFA239]/45 bg-[#FFA239]/12 px-4 py-3 text-xs text-[var(--st-peach-ink)]"
            >
              <AlertCircle className="w-4 h-4 text-[var(--st-amber-ink)] shrink-0 mt-0.5" />
              <span>{summaryError}</span>
            </div>
          )}

          {notice && (
            <div className="flex items-center gap-2.5 rounded-xl border border-[#08CB00]/45 bg-[#08CB00]/12 px-4 py-3 text-xs font-medium">
              <CheckCircle2 className="w-4 h-4 text-[var(--st-green-ink)] shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {passwordModalOpen && !summary?.envPasscodeSet && (
            <form
              onSubmit={handleUpdatePassword}
              className="rounded-xl border border-[var(--st-border-strong)] bg-[var(--st-card)] p-4 flex flex-col sm:flex-row sm:items-end gap-3"
            >
              <div className="flex-1 space-y-1">
                <label htmlFor="new-admin-pw" className="block text-xs font-semibold">
                  New Admin Password
                </label>
                <input
                  id="new-admin-pw"
                  type="password"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full min-h-[42px] px-3.5 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-well)] text-sm focus:outline-none focus:border-[#08CB00]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={passwordBusy}
                  className="min-h-[42px] px-5 rounded-lg bg-[#08CB00] text-black text-xs font-bold hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {passwordBusy ? 'Saving...' : 'Update Password'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPasswordModalOpen(false);
                    setNewPasswordInput('');
                  }}
                  className="min-h-[42px] px-4 rounded-lg border border-[var(--st-border)] text-xs font-semibold text-[var(--st-ink-muted)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {/* Grand Total Monthly API Quota Capacity (Sum of All APIs) */}
              {summary?.quotaSummary && (
                <QuotaOverviewBanner
                  title="Total Monthly API Quota (All APIs Combined)"
                  selectedMonth={selectedMonth}
                  bucket={summary.quotaSummary.overall}
                  breakdown={{
                    audioApis: summary.quotaSummary.audioApis,
                    aiModels: summary.quotaSummary.aiModels,
                    utilityApis: summary.quotaSummary.utilityApis,
                  }}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}

              {/* 4-Column Comparison KPI Strip (Current Month vs All-Time Total) */}
              <section
                aria-label="Current month vs all-time comparison"
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
              >
                {kpiCards.map((card) => {
                  const Icon = card.icon;
                  const cur = card.metric?.currentMonth ?? 0;
                  const prev = card.metric?.prevMonth ?? 0;
                  const all = card.metric?.allTime ?? 0;
                  const ratio = sharePct(cur, all);
                  return (
                    <div
                      key={card.label}
                      className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] p-4 sm:p-5 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--st-ink-muted)]">
                        <span>{card.label}</span>
                        <Icon className={`w-4 h-4 shrink-0 ${card.accentColor}`} />
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                          {summary ? cur.toLocaleString() : '—'}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-[var(--st-ink-faint)] whitespace-nowrap">
                          / {summary ? all.toLocaleString() : '—'} total
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="h-1.5 w-full rounded-full bg-[var(--st-divider)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${card.barColor}`}
                            style={{ width: `${all > 0 ? Math.max(cur > 0 ? 4 : 0, ratio) : 0}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)]">
                          <span>{summary ? formatMonthDelta(cur, prev, prevMonthKey) : '—'}</span>
                          <span>{all > 0 ? `${ratio}% of all-time` : '0%'}</span>
                        </div>
                      </div>

                      <p className="text-[11px] font-mono tabular-nums text-[var(--st-ink-muted)] pt-2 border-t border-[var(--st-divider)]">
                        {card.subline}
                      </p>
                    </div>
                  );
                })}
              </section>

              {/* Top Highlights Row (Hairline-divided single elevation surface) */}
              <section className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--st-divider)]">
                <button
                  type="button"
                  onClick={() => setActiveTab('apis')}
                  className="p-4 sm:p-5 text-left hover:bg-[var(--st-hover-bg)] transition-colors cursor-pointer space-y-1"
                >
                  <div className="text-xs text-[var(--st-ink-muted)]">Top Audio / Fallback API</div>
                  <div className="text-sm font-bold truncate">
                    {topAudioApi ? topAudioApi.displayLabel : 'No API calls yet'}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[var(--st-green-ink)]">
                    {topAudioApi
                      ? `${topAudioApi.currentMonth.total} in ${formatShortMonth(selectedMonth)} · ${topAudioApi.allTime.total} total`
                      : 'View all 9 providers →'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('models')}
                  className="p-4 sm:p-5 text-left hover:bg-[var(--st-hover-bg)] transition-colors cursor-pointer space-y-1"
                >
                  <div className="text-xs text-[var(--st-ink-muted)]">Top AI Model</div>
                  <div className="text-sm font-bold truncate">
                    {topAiModel ? topAiModel.displayLabel : 'No AI calls yet'}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[var(--st-sky-ink)]">
                    {topAiModel
                      ? `${topAiModel.currentMonth.total} in ${formatShortMonth(selectedMonth)} · ${topAiModel.allTime.total} total`
                      : 'View model breakdown →'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('models')}
                  className="p-4 sm:p-5 text-left hover:bg-[var(--st-hover-bg)] transition-colors cursor-pointer space-y-1"
                >
                  <div className="text-xs text-[var(--st-ink-muted)]">Top Mood Selected</div>
                  <div className="text-sm font-bold truncate">
                    {topMood ? moodDisplayName(topMood.itemKey) : 'No moods yet'}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[var(--st-amber-ink)]">
                    {topMood
                      ? `${topMood.currentMonth.total} in ${formatShortMonth(selectedMonth)} · ${topMood.allTime.total} total`
                      : 'View mood breakdown →'}
                  </div>
                </button>
              </section>

              {/* Daily Activity Chart + Sources/Formats Comparison */}
              <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                <div className="xl:col-span-8 rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] p-4 sm:p-5 flex flex-col justify-between gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-sm sm:text-base font-bold">Daily Activity Trend</h2>
                      <p className="text-xs text-[var(--st-ink-muted)] font-mono tabular-nums mt-0.5">
                        {hoveredDay
                          ? `${hoveredDay.date} · ${hoveredDay.requests} req · ${hoveredDay.loads} load · ${hoveredDay.analyses} analyze · ${hoveredDay.exports} export`
                          : 'Hover any bar for daily breakdown'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--st-well)] border border-[var(--st-border)]">
                      {[
                        { label: '7D', days: 7 },
                        { label: '14D', days: 14 },
                        { label: '30D', days: 30 },
                        { label: 'All', days: 0 },
                      ].map((opt) => (
                        <button
                          key={opt.days}
                          type="button"
                          onClick={() => setRangeDays(opt.days)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                            rangeDays === opt.days
                              ? 'bg-[var(--st-active)] text-[var(--st-green-ink)]'
                              : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!summary || summary.byDay.length === 0 ? (
                    <div className="h-52 flex items-center justify-center text-xs text-[var(--st-ink-muted)] border border-dashed border-[var(--st-border)] rounded-lg">
                      No activity recorded in this window yet.
                    </div>
                  ) : (
                    <div className="h-52 flex items-end gap-1 sm:gap-1.5 pt-2 overflow-x-auto">
                      {summary.byDay.map((d) => {
                        const totalH = Math.max(4, Math.round((d.requests / maxDailyRequests) * 100));
                        const sumTyped = d.loads + d.analyses + d.exports;
                        const loadPct = sumTyped > 0 ? (d.loads / sumTyped) * 100 : 0;
                        const analyzePct = sumTyped > 0 ? (d.analyses / sumTyped) * 100 : 0;
                        const exportPct = sumTyped > 0 ? (d.exports / sumTyped) * 100 : 0;
                        const showLabel =
                          summary.byDay.length <= 14 ||
                          d.date === summary.byDay[0].date ||
                          d.date === summary.byDay[summary.byDay.length - 1].date ||
                          summary.byDay.indexOf(d) % 5 === 0;

                        return (
                          <div
                            key={d.date}
                            onMouseEnter={() => setHoveredDay(d)}
                            onMouseLeave={() => setHoveredDay(null)}
                            className="flex-1 min-w-[10px] h-full flex flex-col items-center justify-end gap-1.5 cursor-default"
                          >
                            <div
                              className="w-full max-w-[26px] rounded-t-sm overflow-hidden flex flex-col-reverse bg-[var(--st-chip-bg)]"
                              style={{ height: d.requests > 0 ? `${totalH}%` : '3px' }}
                            >
                              {loadPct > 0 && (
                                <div className="w-full bg-[#97D7FF]" style={{ height: `${loadPct}%` }} />
                              )}
                              {analyzePct > 0 && (
                                <div className="w-full bg-[#08CB00]" style={{ height: `${analyzePct}%` }} />
                              )}
                              {exportPct > 0 && (
                                <div className="w-full bg-[#FFA239]" style={{ height: `${exportPct}%` }} />
                              )}
                            </div>
                            <span className="text-[10px] font-mono tabular-nums text-[var(--st-ink-faint)] h-3.5 leading-none">
                              {showLabel ? formatShortDate(d.date) : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center gap-4 text-[11px] text-[var(--st-ink-muted)] pt-2 border-t border-[var(--st-divider)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#97D7FF]" /> Loads
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#08CB00]" /> Analyzed
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#FFA239]" /> Exported
                    </span>
                  </div>
                </div>

                {/* Sources & Formats Month vs Total */}
                <div className="xl:col-span-4 rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] p-4 sm:p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <h2 className="text-sm font-bold">Input Sources</h2>
                      <span className="font-mono text-[var(--st-ink-faint)]">
                        {formatShortMonth(selectedMonth)} / All
                      </span>
                    </div>
                    <div className="space-y-2.5 text-xs">
                      {(summary?.sourceStats || []).map((row) => {
                        const pct = sharePct(row.currentMonth.total, row.allTime.total);
                        return (
                          <div key={row.itemKey} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[var(--st-ink-muted)]">{row.displayLabel}</span>
                              <span className="font-mono tabular-nums font-semibold">
                                <span className="text-[var(--st-green-ink)]">{row.currentMonth.total}</span>
                                <span className="text-[var(--st-ink-disabled)]"> / </span>
                                <span>{row.allTime.total}</span>
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--st-divider)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#97D7FF]"
                                style={{ width: `${row.allTime.total > 0 ? Math.max(4, pct) : 0}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-[var(--st-divider)] pt-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <h2 className="text-sm font-bold">Export Formats</h2>
                      <span className="font-mono text-[var(--st-ink-faint)]">
                        {formatShortMonth(selectedMonth)} / All
                      </span>
                    </div>
                    <div className="space-y-2.5 text-xs">
                      {(summary?.formatStats || []).map((row) => {
                        const pct = sharePct(row.currentMonth.total, row.allTime.total);
                        return (
                          <div key={row.itemKey} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[var(--st-ink-muted)]">{row.displayLabel}</span>
                              <span className="font-mono tabular-nums font-semibold">
                                <span className="text-[var(--st-green-ink)]">{row.currentMonth.total}</span>
                                <span className="text-[var(--st-ink-disabled)]"> / </span>
                                <span>{row.allTime.total}</span>
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--st-divider)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#08CB00]"
                                style={{ width: `${row.allTime.total > 0 ? Math.max(4, pct) : 0}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: FALLBACK APIS */}
          {activeTab === 'apis' && (
            <div className="space-y-5">
              {summary?.quotaSummary && (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
                  <QuotaOverviewBanner
                    title="YouTube & Audio API Monthly Quota"
                    selectedMonth={selectedMonth}
                    bucket={summary.quotaSummary.audioApis}
                  />
                  <QuotaOverviewBanner
                    title="Utility & Export API Monthly Quota"
                    selectedMonth={selectedMonth}
                    bucket={summary.quotaSummary.utilityApis}
                  />
                </div>
              )}

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--st-card)] border border-[var(--st-border)]">
                    {(
                      [
                        { id: 'all', label: 'All APIs' },
                        { id: 'primary', label: 'Primary' },
                        { id: 'fallback', label: 'Fallbacks' },
                        { id: 'used', label: 'Used Only' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setProviderRoleFilter(opt.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          providerRoleFilter === opt.id
                            ? 'bg-[var(--st-active)] text-[var(--st-green-ink)]'
                            : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--st-card)] border border-[var(--st-border)]">
                    {(
                      [
                        { id: 'cards', label: 'Quota View' },
                        { id: 'table', label: 'Detailed Table' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setProviderViewMode(mode.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          providerViewMode === mode.id
                            ? 'bg-[var(--st-active)] text-[var(--st-sky-ink)]'
                            : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative w-full md:w-72">
                  <Search className="w-4 h-4 text-[var(--st-ink-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={providerSearch}
                    onChange={(e) => setProviderSearch(e.target.value)}
                    placeholder="Filter provider name or key..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[var(--st-border)] bg-[var(--st-card)] text-xs focus:outline-none focus:border-[#08CB00]"
                  />
                </div>
              </div>

              <ProviderComparisonSection
                title="YouTube & Audio Download API Chain"
                subtitle="Automatic monthly limit, used count, and remaining balance for every primary and fallback provider."
                rows={summary?.audioApiStats || []}
                selectedMonth={selectedMonth}
                prevMonth={prevMonthKey}
                roleFilter={providerRoleFilter}
                viewMode={providerViewMode}
                search={providerSearch}
                emptyText="No audio providers match this filter."
              />

              <ProviderComparisonSection
                title="Metadata, Transcoding & Verification APIs"
                subtitle="Artwork lookups, oEmbed fallback, FFmpeg encoders, pure-JS MP3 fallback, and human verification checks."
                rows={summary?.utilityApiStats || []}
                selectedMonth={selectedMonth}
                prevMonth={prevMonthKey}
                roleFilter={providerRoleFilter}
                viewMode={providerViewMode}
                search={providerSearch}
                emptyText="No utility APIs match this filter."
              />
            </div>
          )}

          {/* TAB 3: AI MODELS & MOODS */}
          {activeTab === 'models' && (
            <div className="space-y-5">
              {summary?.quotaSummary && (
                <QuotaOverviewBanner
                  title="AI Models Monthly Quota"
                  selectedMonth={selectedMonth}
                  bucket={summary.quotaSummary.aiModels}
                />
              )}

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="text-xs text-[var(--st-ink-muted)] font-mono tabular-nums">
                  AI Calls: <strong className="text-[var(--st-green-ink)]">{totalModelMonth}</strong> in{' '}
                  {formatShortMonth(selectedMonth)} / <strong className="text-[var(--st-ink)]">{totalModelAll}</strong> all-time
                  <span className="mx-2 text-[var(--st-ink-disabled)]">·</span>
                  Mood Selections: <strong className="text-[var(--st-amber-ink)]">{totalMoodMonth}</strong> in{' '}
                  {formatShortMonth(selectedMonth)}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--st-card)] border border-[var(--st-border)]">
                    {(
                      [
                        { id: 'all', label: 'All Models' },
                        { id: 'primary', label: 'Primary' },
                        { id: 'fallback', label: 'Fallbacks' },
                        { id: 'used', label: 'Used Only' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setProviderRoleFilter(opt.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          providerRoleFilter === opt.id
                            ? 'bg-[var(--st-active)] text-[var(--st-green-ink)]'
                            : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--st-card)] border border-[var(--st-border)]">
                    {(
                      [
                        { id: 'cards', label: 'Quota View' },
                        { id: 'table', label: 'Detailed Table' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setProviderViewMode(mode.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          providerViewMode === mode.id
                            ? 'bg-[var(--st-active)] text-[var(--st-sky-ink)]'
                            : 'text-[var(--st-ink-muted)] hover:text-[var(--st-ink)]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <ProviderComparisonSection
                title="AI Analysis Models & Fallback Usage"
                subtitle="Per-model monthly quota, current usage, remaining requests, and fallback comparison."
                rows={summary?.aiModelStats || []}
                selectedMonth={selectedMonth}
                prevMonth={prevMonthKey}
                roleFilter={providerRoleFilter}
                viewMode={providerViewMode}
                search={providerSearch}
                emptyText="No AI models match this filter."
              />

              {/* Mood Comparison Breakdown */}
              <section className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] overflow-hidden">
                <div className="px-5 py-4 border-b border-[var(--st-divider)] flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold tracking-tight">
                      Mood Selection Usage ({formatMonthLabel(selectedMonth)} vs All-Time)
                    </h3>
                    <p className="text-xs text-[var(--st-ink-muted)] mt-0.5">
                      Green bar shows current month selections overlaid on all-time total volume.
                    </p>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-[var(--st-ink-muted)]">
                    {totalMoodMonth.toLocaleString()} selections this month
                  </div>
                </div>

                <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                  {(summary?.moodStats || []).map((row) => {
                    const allW = Math.round((row.allTime.total / maxMoodAll) * 100);
                    const curW =
                      row.allTime.total > 0
                        ? Math.min(allW, Math.round((row.currentMonth.total / maxMoodAll) * 100))
                        : 0;
                    const monthShare = sharePct(row.currentMonth.total, totalMoodMonth);

                    return (
                      <div key={row.itemKey} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-3 text-xs">
                          <span className="font-semibold text-[var(--st-ink)]">
                            {moodDisplayName(row.itemKey)}
                          </span>
                          <span className="font-mono tabular-nums whitespace-nowrap">
                            <strong className="text-[var(--st-green-ink)]">
                              {row.currentMonth.total.toLocaleString()}
                            </strong>
                            <span className="text-[var(--st-ink-disabled)]"> / </span>
                            <span className="text-[var(--st-ink-muted)]">
                              {row.allTime.total.toLocaleString()} total
                            </span>
                            <span className="text-[var(--st-ink-faint)] ml-2">
                              ({monthShare}% share)
                            </span>
                          </span>
                        </div>
                        <div className="relative h-2.5 rounded-full bg-[var(--st-divider)] overflow-hidden">
                          {allW > 0 && (
                            <div
                              className="absolute inset-y-0 left-0 rounded-full bg-[#97D7FF]/35"
                              style={{ width: `${Math.max(4, allW)}%` }}
                            />
                          )}
                          {curW > 0 && (
                            <div
                              className="absolute inset-y-0 left-0 rounded-full bg-[#08CB00]"
                              style={{ width: `${Math.max(4, curW)}%` }}
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--st-ink-faint)]">
                          <span>{formatMonthDelta(row.currentMonth.total, row.prevMonthTotal, prevMonthKey)}</span>
                          <span>Last used: {formatLastUsed(row.currentMonth.lastUsedAt || row.allTime.lastUsedAt)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* TAB 4: ACTIVITY LOG */}
          {activeTab === 'logs' && (
            <section className="rounded-xl border border-[var(--st-border)] bg-[var(--st-card)] overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[var(--st-divider)] space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-bold">Request &amp; Song Activity Log</h2>
                    <p className="text-xs text-[var(--st-ink-muted)] font-mono tabular-nums">
                      {summary ? `${summary.totalFilteredCount} matching events` : 'Loading...'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      disabled={!summary || summary.events.length === 0}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[var(--st-border-strong)] bg-[var(--st-well)] text-xs font-semibold hover:border-[#08CB00] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>

                    {!confirmClearOpen ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClearOpen(true)}
                        disabled={!summary || summary.comparison.requests.allTime === 0}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[var(--st-border)] bg-[var(--st-well)] text-xs font-semibold text-[var(--st-peach-ink)] hover:border-[#FFA239] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear All Data</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleClearLogs()}
                          disabled={isClearing}
                          className="min-h-[38px] px-3.5 rounded-lg bg-[#FFA239] text-black text-xs font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          {isClearing ? 'Clearing...' : 'Confirm Clear All'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearOpen(false)}
                          className="min-h-[38px] px-3 rounded-lg border border-[var(--st-border)] text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[var(--st-ink-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search song, provider, AI model, mood, or user ID..."
                      className="w-full min-h-[40px] pl-9 pr-4 rounded-lg border border-[var(--st-border)] bg-[var(--st-well)] text-xs sm:text-sm focus:outline-none focus:border-[#08CB00]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter by event type"
                      value={eventTypeFilter}
                      onChange={(e) => setEventTypeFilter(e.target.value as EventTypeFilter)}
                      className="min-h-[40px] px-3 rounded-lg border border-[var(--st-border)] bg-[var(--st-well)] text-xs font-medium focus:outline-none focus:border-[#08CB00]"
                    >
                      <option value="all">All Events</option>
                      <option value="source_load">Song Loads</option>
                      <option value="song_analyze">AI Analyses</option>
                      <option value="ringtone_export">Ringtone Exports</option>
                      <option value="human_verify">Human Verifies</option>
                    </select>

                    <select
                      aria-label="Filter by status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                      className="min-h-[40px] px-3 rounded-lg border border-[var(--st-border)] bg-[var(--st-well)] text-xs font-medium focus:outline-none focus:border-[#08CB00]"
                    >
                      <option value="all">All Status</option>
                      <option value="success">Success</option>
                      <option value="failed">Failed</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--st-divider)] text-[var(--st-ink-muted)] bg-[var(--st-well-soft)]">
                      <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Time</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Action</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">API / Model</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Song / Detail</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Moods / Format</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">User</th>
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Latency</th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--st-divider)]">
                    {loadingSummary && !summary ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <tr key={i} className="h-11">
                          <td colSpan={9} className="px-4 py-2">
                            <div className="h-4 rounded bg-[var(--st-divider)] animate-pulse w-full" />
                          </td>
                        </tr>
                      ))
                    ) : !summary || summary.events.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-12 text-center text-[var(--st-ink-muted)]">
                          No events match the current filter.
                        </td>
                      </tr>
                    ) : (
                      summary.events.map((ev) => {
                        const usedTag = ev.model_used || ev.provider || '';
                        return (
                          <tr
                            key={ev.id}
                            className="h-11 hover:bg-[var(--st-hover-bg)] transition-colors"
                          >
                            <td className="py-2.5 px-4 font-mono tabular-nums text-[var(--st-ink-muted)] whitespace-nowrap">
                              {new Date(ev.created_at).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                              {eventTypeLabel(ev.event_type)}
                              {ev.source_type ? ` · ${ev.source_type}` : ''}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                              {usedTag ? (
                                <span
                                  className={
                                    ev.is_fallback
                                      ? 'text-[var(--st-amber-ink)]'
                                      : 'text-[var(--st-sky-ink)]'
                                  }
                                >
                                  {usedTag}
                                  {ev.is_fallback ? ' (fb)' : ''}
                                </span>
                              ) : (
                                <span className="text-[var(--st-ink-faint)]">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 max-w-[240px] truncate text-[var(--st-ink)]">
                              {ev.track_title || ev.error_message || '—'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap text-[var(--st-aqua-ink)]">
                              {ev.export_format
                                ? ev.export_format.toUpperCase()
                                : ev.moods && ev.moods.length > 0
                                  ? ev.moods.map(moodDisplayName).join(', ')
                                  : '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-right text-[var(--st-ink-faint)] whitespace-nowrap">
                              {ev.visitor_hash.slice(0, 8)}
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-right text-[var(--st-sky-ink)] whitespace-nowrap">
                              {formatLatency(ev.latency_ms)}
                            </td>
                            <td
                              className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                                ev.status === 'success'
                                  ? 'text-[var(--st-green-ink)]'
                                  : 'text-[var(--st-amber-ink)]'
                              }`}
                            >
                              {ev.status === 'success' ? 'Success' : 'Failed'}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleDeleteEvent(ev.id)}
                                disabled={deletingId === ev.id}
                                aria-label="Delete event row"
                                className="p-1.5 rounded-lg text-[var(--st-ink-faint)] hover:text-[var(--st-amber-ink)] hover:bg-[var(--st-chip-bg)] transition-colors cursor-pointer disabled:opacity-40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
