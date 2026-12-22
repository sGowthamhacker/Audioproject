import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowLeft,
  Download,
  RefreshCw,
  Trash2,
  Search,
  Lock,
  LogOut,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Activity,
  Music2,
  FileAudio,
  CalendarClock,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Home,
  Users,
  Wallet,
  Boxes,
  DollarSign,
} from 'lucide-react';
import { MOOD_CATEGORIES } from '../types/ringtone';
import { parseJsonResponseSafe } from '../utils/http';
import { BrandLogo } from './BrandLogo';
import { SecurityCaptcha } from './SecurityCaptcha';
import {
  ADMIN_LIGHT_THEMES,
  ADMIN_THEME_LIST,
  AdminFinanceRates,
  AdminLightThemeId,
  AdminSection,
  DEFAULT_ADMIN_FINANCE_RATES,
  formatUsd,
} from './admin/adminThemes';
import {
  AdminProviderComparisonSection,
  AdminQuotaOverviewBanner,
  ProfitLossChart,
  ProviderComparisonRow,
  ProviderRoleFilter,
  ProviderViewMode,
  QuotaSummaryBucket,
  UserActivityHeatMap,
  computeProfitLossSeries,
  formatMonthLabel,
  formatShortMonth,
} from './admin/AdminCharts';

type ThemeMode = 'dark' | 'light';
type EventTypeFilter = 'all' | 'source_load' | 'song_analyze' | 'ringtone_export' | 'human_verify';
type StatusFilter = 'all' | 'success' | 'failed';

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
      return 'AI Mood Analysis';
    case 'ringtone_export':
      return 'Ringtone Export';
    case 'human_verify':
      return 'Security Verify';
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

export const AdminManagerPage: React.FC<AdminManagerPageProps> = ({
  onBackToStudio,
}) => {
  const [lightThemeId, setLightThemeId] = useState<AdminLightThemeId>('alabaster');
  const activeTheme = ADMIN_LIGHT_THEMES[lightThemeId];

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

  const [activeSection, setActiveSection] = useState<AdminSection>('home');
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });

  const [rates, setRates] = useState<AdminFinanceRates>(DEFAULT_ADMIN_FINANCE_RATES);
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

  const panesContainerRef = useRef<HTMLDivElement | null>(null);

  const themeVars = useMemo(
    () =>
      ({
        '--adm-chrome': activeTheme.chromeBg,
        '--adm-glass': activeTheme.glassBg,
        '--adm-well': activeTheme.glassWell,
        '--adm-active': activeTheme.glassActive,
        '--adm-border': activeTheme.border,
        '--adm-border-strong': activeTheme.borderStrong,
        '--adm-divider': activeTheme.divider,
        '--adm-ink': activeTheme.ink,
        '--adm-ink-muted': activeTheme.inkMuted,
        '--adm-ink-faint': activeTheme.inkFaint,
        '--adm-accent': activeTheme.accent,
        '--adm-accent-soft': activeTheme.accentSoft,
        '--adm-accent-ink': activeTheme.accentInk,
      }) as React.CSSProperties,
    [activeTheme]
  );

  // GSAP pane rearrangement transitions across sections & light themes
  useEffect(() => {
    if (!panesContainerRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '[data-glass-pane]',
        { y: 12, opacity: 0, scale: 0.988 },
        {
          y: 0,
          opacity: 1,
          scale: 1,
          duration: 0.34,
          stagger: 0.04,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        }
      );
    }, panesContainerRef);

    return () => ctx.revert();
  }, [activeSection, lightThemeId, isAuthenticated]);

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
      setAuthError('Unable to reach Ringtone Studio authentication service.');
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
      if (!res.ok) throw new Error(data.error || 'Failed to load Ringtone Studio telemetry.');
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
      // Clear local state regardless of transient network failure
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
      setNotice(`Studio usage counters for ${formatMonthLabel(selectedMonth)} reset to 0.`);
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
        throw new Error(d.error || 'Could not clear ringtone logs.');
      }
      setConfirmClearOpen(false);
      setNotice('All ringtone logs and monthly counters cleared.');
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
      setNotice('Admin password updated.');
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
      'Action',
      'Status',
      'Input Channel',
      'Engine / Model',
      'Fallback Used',
      'Ringtone Format',
      'Song Title',
      'Selected Moods',
      'Duration (s)',
      'Latency (ms)',
      'Listener ID',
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
    a.download = `ringtone-studio-logs-${selectedMonth}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const topAudioApi = useMemo(() => {
    if (!summary) return null;
    return (
      [...summary.audioApiStats]
        .filter((r) => r.allTime.total > 0)
        .sort(
          (a, b) =>
            b.currentMonth.total - a.currentMonth.total || b.allTime.total - a.allTime.total
        )[0] || null
    );
  }, [summary]);

  const topAiModel = useMemo(() => {
    if (!summary) return null;
    return (
      [...summary.aiModelStats]
        .filter((r) => r.allTime.total > 0)
        .sort(
          (a, b) =>
            b.currentMonth.total - a.currentMonth.total || b.allTime.total - a.allTime.total
        )[0] || null
    );
  }, [summary]);

  const topMood = useMemo(() => {
    if (!summary) return null;
    return (
      [...summary.moodStats]
        .filter((r) => r.allTime.total > 0)
        .sort(
          (a, b) =>
            b.currentMonth.total - a.currentMonth.total || b.allTime.total - a.allTime.total
        )[0] || null
    );
  }, [summary]);

  const financeMetrics = useMemo(() => {
    const exportsCur = summary?.comparison.ringtonesExported.currentMonth ?? 0;
    const loadsCur = summary?.comparison.songsLoaded.currentMonth ?? 0;
    const analysesCur = summary?.comparison.songsAnalyzedSuccess.currentMonth ?? 0;
    const requestsCur = summary?.comparison.requests.currentMonth ?? 0;

    const exportsPrev = summary?.comparison.ringtonesExported.prevMonth ?? 0;
    const loadsPrev = summary?.comparison.songsLoaded.prevMonth ?? 0;
    const analysesPrev = summary?.comparison.songsAnalyzedSuccess.prevMonth ?? 0;
    const requestsPrev = summary?.comparison.requests.prevMonth ?? 0;

    const exportsAll = summary?.comparison.ringtonesExported.allTime ?? 0;
    const loadsAll = summary?.comparison.songsLoaded.allTime ?? 0;
    const analysesAll = summary?.comparison.songsAnalyzedSuccess.allTime ?? 0;
    const requestsAll = summary?.comparison.requests.allTime ?? 0;

    const revCur = exportsCur * rates.valuePerExportUsd + loadsCur * rates.valuePerLoadUsd;
    const costCur = analysesCur * rates.costPerAnalysisUsd + requestsCur * rates.costPerRequestUsd;
    const netCur = revCur - costCur;

    const revPrev = exportsPrev * rates.valuePerExportUsd + loadsPrev * rates.valuePerLoadUsd;
    const costPrev = analysesPrev * rates.costPerAnalysisUsd + requestsPrev * rates.costPerRequestUsd;
    const netPrev = revPrev - costPrev;

    const revAll = exportsAll * rates.valuePerExportUsd + loadsAll * rates.valuePerLoadUsd;
    const costAll = analysesAll * rates.costPerAnalysisUsd + requestsAll * rates.costPerRequestUsd;
    const netAll = revAll - costAll;

    const dailySeries = computeProfitLossSeries(summary?.byDay || [], rates);
    const marginPct = revCur > 0 ? Math.round((netCur / revCur) * 100) : 0;

    return {
      revCur,
      costCur,
      netCur,
      netPrev,
      revAll,
      costAll,
      netAll,
      marginPct,
      dailySeries,
    };
  }, [summary, rates]);

  const userCohorts = useMemo(() => {
    const events = summary?.events || [];
    const map = new Map<
      string,
      {
        hash: string;
        total: number;
        exports: number;
        analyses: number;
        loads: number;
        lastSeen: string;
        lastTrack: string;
      }
    >();
    for (const ev of events) {
      const key = ev.visitor_hash || 'listener';
      const prev = map.get(key) || {
        hash: key,
        total: 0,
        exports: 0,
        analyses: 0,
        loads: 0,
        lastSeen: ev.created_at,
        lastTrack: ev.track_title || '',
      };
      prev.total += 1;
      if (ev.event_type === 'ringtone_export') prev.exports += 1;
      if (ev.event_type === 'song_analyze') prev.analyses += 1;
      if (ev.event_type === 'source_load') prev.loads += 1;
      if (ev.created_at > prev.lastSeen) {
        prev.lastSeen = ev.created_at;
      }
      if (!prev.lastTrack && ev.track_title) {
        prev.lastTrack = ev.track_title;
      }
      map.set(key, prev);
    }
    return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 8);
  }, [summary?.events]);

  const currentMonthKey = summary?.monthCycle.currentMonth || selectedMonth;
  const prevMonthKey = summary?.monthCycle.prevMonth || shiftMonthKey(selectedMonth, -1);
  const canStepNextMonth = selectedMonth < currentMonthKey;

  const navItems: Array<{
    id: AdminSection;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  }> = [
    {
      id: 'home',
      label: 'Home',
      subtitle: 'Song loads, Gemini AI mood analysis & mastered MP3/M4R/WAV output',
      icon: Home,
    },
    {
      id: 'users',
      label: 'Users',
      subtitle: 'Ringtone listeners, peak activity heat map & request audit log',
      icon: Users,
    },
    {
      id: 'finance',
      label: 'Finance',
      subtitle: 'Export value vs. Gemini AI & audio extraction cost (P&L) & monthly quotas',
      icon: Wallet,
    },
    {
      id: 'products',
      label: 'Products',
      subtitle: 'Mood ringtones, MP3/M4R/WAV formats, YouTube extractors & AI models',
      icon: Boxes,
    },
  ];

  const activeNavMeta = navItems.find((n) => n.id === activeSection) || navItems[0];

  const ThemeDots = (
    <div
      role="radiogroup"
      aria-label="Light glass theme selector"
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/85 border border-[var(--adm-border)] shadow-xs"
    >
      {ADMIN_THEME_LIST.map((t) => {
        const selected = t.id === lightThemeId;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${t.label} light theme`}
            title={`${t.label} theme`}
            onClick={() => setLightThemeId(t.id)}
            className={`w-7 h-7 sm:w-5 sm:h-5 rounded-full border transition-transform cursor-pointer flex items-center justify-center touch-manipulation ${
              selected ? 'scale-110 ring-2 ring-offset-1 ring-slate-900/35' : 'hover:scale-105'
            }`}
            style={{
              backgroundColor: t.swatch,
              borderColor: selected ? t.accent : 'rgba(15,23,42,0.2)',
            }}
          >
            {selected && (
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: t.accent }}
              />
            )}
          </button>
        );
      })}
    </div>
  );

  const AmbientBackdrop = (
    <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-0">
      <div
        className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full blur-3xl transition-colors duration-500"
        style={{ background: activeTheme.orbA }}
      />
      <div
        className="absolute top-1/3 -right-28 w-[440px] h-[440px] rounded-full blur-3xl transition-colors duration-500"
        style={{ background: activeTheme.orbB }}
      />
      <div
        className="absolute -bottom-36 left-1/3 w-[520px] h-[380px] rounded-full blur-3xl transition-colors duration-500"
        style={{ background: activeTheme.orbC }}
      />
    </div>
  );

  // --- Restoring Session ---
  if (authLoading && !isAuthenticated) {
    return (
      <div
        style={{ ...themeVars, backgroundColor: activeTheme.canvasBg, color: activeTheme.ink }}
        className="min-h-screen relative flex items-center justify-center transition-colors duration-300 px-4"
      >
        {AmbientBackdrop}
        <div className="admin-glass-pane relative z-10 rounded-2xl px-6 py-4 flex items-center gap-3 text-sm text-[var(--adm-ink-muted)]">
          <RefreshCw className="w-4 h-4 animate-spin" style={{ color: activeTheme.accent }} />
          <span>Opening Ringtone Studio Admin...</span>
        </div>
      </div>
    );
  }

  // --- Unauthenticated / First-Run Setup View ---
  if (!isAuthenticated) {
    return (
      <div
        style={{ ...themeVars, backgroundColor: activeTheme.canvasBg, color: activeTheme.ink }}
        className="min-h-screen relative flex flex-col transition-colors duration-300"
      >
        {AmbientBackdrop}
        <header className="admin-glass-chrome border-b border-[var(--adm-border)] relative z-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <BrandLogo className="w-8 h-8" />
              <span className="text-sm sm:text-base font-semibold tracking-tight">
                Ringtone Studio Admin
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden sm:block">{ThemeDots}</div>
              <button
                type="button"
                onClick={onBackToStudio}
                className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-white border border-[var(--adm-border-strong)] text-xs font-semibold hover:border-slate-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Studio</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 relative z-10 flex flex-col items-center justify-center px-4 py-8 sm:py-12 gap-4">
          <div className="sm:hidden">{ThemeDots}</div>
          <div className="admin-glass-pane w-full max-w-md rounded-3xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3.5">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border border-[var(--adm-border)]"
                style={{ backgroundColor: activeTheme.accentSoft }}
              >
                <Lock className="w-5 h-5" style={{ color: activeTheme.accent }} />
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight">
                  {authStatus?.needsSetup ? 'Set Admin Passcode' : 'Ringtone Studio Admin'}
                </h1>
                <p className="text-xs text-[var(--adm-ink-muted)] mt-0.5">
                  AI analysis, audio APIs &amp; ringtone analytics
                </p>
              </div>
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
                  placeholder={authStatus?.needsSetup ? 'Minimum 6 characters' : 'Enter admin passcode'}
                  className="w-full min-h-[48px] sm:min-h-[44px] px-3.5 rounded-xl border border-[var(--adm-border-strong)] bg-white/95 text-base sm:text-sm text-[var(--adm-ink)] placeholder:text-[var(--adm-ink-faint)] focus:outline-none focus:ring-2 focus:ring-sky-500/30"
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
                    className="w-full min-h-[48px] sm:min-h-[44px] px-3.5 rounded-xl border border-[var(--adm-border-strong)] bg-white/95 text-base sm:text-sm text-[var(--adm-ink)] placeholder:text-[var(--adm-ink-faint)] focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                  />
                </div>
              )}

              <div
                style={
                  {
                    '--st-card': '#FFFFFF',
                    '--st-well-soft': 'rgba(248, 250, 252, 0.92)',
                    '--st-ink': activeTheme.ink,
                    '--st-ink-muted': activeTheme.inkMuted,
                    '--st-ink-faint': activeTheme.inkFaint,
                    '--st-border-strong': activeTheme.borderStrong,
                    '--st-divider': activeTheme.divider,
                    '--st-hover-bg': 'rgba(15, 23, 42, 0.04)',
                    '--st-green-ink': '#16A34A',
                    '--st-sky-ink': activeTheme.accentInk,
                    '--st-amber-ink': '#B45309',
                    '--st-peach-ink': '#BE123C',
                  } as React.CSSProperties
                }
              >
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
              </div>

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full min-h-[46px] rounded-xl text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer shadow-sm"
                style={{ backgroundColor: activeTheme.accent }}
              >
                {authSubmitting
                  ? 'Verifying...'
                  : authStatus?.needsSetup
                    ? 'Save & Open Studio Admin'
                    : 'Sign In to Admin'}
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  // --- Shared KPI Glass Panes (Ringtone Studio native metrics) ---
  const kpiCards = [
    {
      label: 'Studio Requests',
      value: summary ? summary.comparison.requests.currentMonth.toLocaleString() : '—',
      totalText: summary ? `${summary.comparison.requests.allTime.toLocaleString()} all-time` : '—',
      delta: summary
        ? formatMonthDelta(
            summary.comparison.requests.currentMonth,
            summary.comparison.requests.prevMonth,
            prevMonthKey
          )
        : '—',
      subline: summary
        ? `${summary.comparison.errors.currentMonth} failed · avg ${formatLatency(summary.comparison.avgLatencyMs.currentMonth)}`
        : 'Loading...',
      ratio: summary
        ? sharePct(
            summary.comparison.requests.currentMonth,
            summary.comparison.requests.allTime
          )
        : 0,
      color: activeTheme.accent,
      icon: Activity,
    },
    {
      label: 'Songs Analyzed',
      value: summary ? summary.comparison.songsAnalyzedSuccess.currentMonth.toLocaleString() : '—',
      totalText: summary
        ? `${summary.comparison.songsAnalyzedSuccess.allTime.toLocaleString()} all-time`
        : '—',
      delta: summary
        ? formatMonthDelta(
            summary.comparison.songsAnalyzedSuccess.currentMonth,
            summary.comparison.songsAnalyzedSuccess.prevMonth,
            prevMonthKey
          )
        : '—',
      subline: summary
        ? `${summary.comparison.songsLoaded.currentMonth} songs loaded · ${summary.comparison.uniqueUsers.currentMonth} listeners`
        : 'Loading...',
      ratio: summary
        ? sharePct(
            summary.comparison.songsAnalyzedSuccess.currentMonth,
            summary.comparison.songsAnalyzedSuccess.allTime
          )
        : 0,
      color: activeTheme.profitHex,
      icon: Music2,
    },
    {
      label: 'Ringtones Created',
      value: summary ? summary.comparison.ringtonesExported.currentMonth.toLocaleString() : '—',
      totalText: summary
        ? `${summary.comparison.ringtonesExported.allTime.toLocaleString()} all-time`
        : '—',
      delta: summary
        ? formatMonthDelta(
            summary.comparison.ringtonesExported.currentMonth,
            summary.comparison.ringtonesExported.prevMonth,
            prevMonthKey
          )
        : '—',
      subline: summary
        ? `${summary.comparison.fallbackCalls.currentMonth} fallback calls · MP3 / M4R / WAV`
        : 'Loading...',
      ratio: summary
        ? sharePct(
            summary.comparison.ringtonesExported.currentMonth,
            summary.comparison.ringtonesExported.allTime
          )
        : 0,
      color: '#D97706',
      icon: FileAudio,
    },
    {
      label: 'Net Studio Balance',
      value: summary ? formatUsd(financeMetrics.netCur) : '—',
      totalText: summary ? `${formatUsd(financeMetrics.netAll)} all-time` : '—',
      delta: summary
        ? `Value ${formatUsd(financeMetrics.revCur)} · Cost ${formatUsd(financeMetrics.costCur)}`
        : '—',
      subline: summary
        ? `${financeMetrics.marginPct}% margin in ${formatShortMonth(selectedMonth)}`
        : 'Loading...',
      ratio: Math.max(0, Math.min(100, financeMetrics.marginPct)),
      color: activeTheme.profitHex,
      icon: DollarSign,
    },
  ];

  const totalMoodMonth = summary
    ? summary.moodStats.reduce((s, r) => s + r.currentMonth.total, 0)
    : 0;
  const maxMoodAll = summary ? Math.max(1, ...summary.moodStats.map((r) => r.allTime.total)) : 1;

  // Rearranged Panes of Glass
  const KpiStripPane = (
    <section
      aria-label="Ringtone Studio key metrics"
      className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4"
    >
      {kpiCards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            data-glass-pane
            className="admin-glass-pane rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-3"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-medium text-[var(--adm-ink-muted)]">
              <span className="truncate">{card.label}</span>
              <span
                className="w-7 h-7 rounded-xl flex items-center justify-center border border-[var(--adm-border)] bg-white/85 shrink-0"
                style={{ color: card.color }}
              >
                <Icon className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="text-xl sm:text-3xl font-semibold font-mono tabular-nums tracking-tight text-[var(--adm-ink)]">
                {card.value}
              </span>
              <span className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[var(--adm-ink-faint)] whitespace-nowrap">
                {card.totalText}
              </span>
            </div>

            <div className="space-y-1">
              <div className="h-1.5 w-full rounded-full bg-black/[0.06] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(card.ratio > 0 ? 6 : 0, card.ratio)}%`,
                    backgroundColor: card.color,
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-mono tabular-nums text-[var(--adm-ink-faint)]">
                <span className="truncate">{card.delta}</span>
                <span>{card.ratio}%</span>
              </div>
            </div>

            <p className="text-[10px] sm:text-[11px] font-mono tabular-nums text-[var(--adm-ink-muted)] pt-2 border-t border-[var(--adm-divider)] truncate">
              {card.subline}
            </p>
          </div>
        );
      })}
    </section>
  );

  const SourcesAndFormatsPane = (
    <div
      data-glass-pane
      className="admin-glass-pane h-full rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-5"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <h2 className="text-base font-semibold text-[var(--adm-ink)]">Song Input Channels</h2>
          <span className="font-mono text-[var(--adm-ink-faint)]">
            {formatShortMonth(selectedMonth)} / All
          </span>
        </div>
        <div className="space-y-2.5 text-xs">
          {(summary?.sourceStats || []).map((row) => {
            const pct = sharePct(row.currentMonth.total, row.allTime.total);
            return (
              <div key={row.itemKey} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--adm-ink-muted)] font-medium">{row.displayLabel}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    <span className="text-emerald-700">{row.currentMonth.total}</span>
                    <span className="text-[var(--adm-ink-faint)]"> / {row.allTime.total}</span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-black/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${row.allTime.total > 0 ? Math.max(5, pct) : 0}%`,
                      backgroundColor: activeTheme.accent,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[var(--adm-divider)] pt-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <h2 className="text-base font-semibold text-[var(--adm-ink)]">Mastered Ringtone Formats</h2>
          <span className="font-mono text-[var(--adm-ink-faint)]">
            {formatShortMonth(selectedMonth)} / All
          </span>
        </div>
        <div className="space-y-2.5 text-xs">
          {(summary?.formatStats || []).map((row) => {
            const pct = sharePct(row.currentMonth.total, row.allTime.total);
            return (
              <div key={row.itemKey} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--adm-ink-muted)] font-medium">{row.displayLabel}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    <span className="text-emerald-700">{row.currentMonth.total}</span>
                    <span className="text-[var(--adm-ink-faint)]"> / {row.allTime.total}</span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-black/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${row.allTime.total > 0 ? Math.max(5, pct) : 0}%`,
                      backgroundColor: activeTheme.profitHex,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  const TopHighlightsPane = (
    <section
      data-glass-pane
      className="admin-glass-pane rounded-2xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--adm-divider)] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setActiveSection('products')}
        className="min-h-[68px] p-4 sm:p-5 text-left hover:bg-white/60 transition-colors cursor-pointer space-y-1"
      >
        <div className="text-xs text-[var(--adm-ink-muted)]">Top YouTube / Audio Source API</div>
        <div className="text-sm font-semibold truncate text-[var(--adm-ink)]">
          {topAudioApi ? topAudioApi.displayLabel : 'No audio API calls yet'}
        </div>
        <div className="text-xs font-mono tabular-nums text-emerald-700">
          {topAudioApi
            ? `${topAudioApi.currentMonth.total} in ${formatShortMonth(selectedMonth)} · ${topAudioApi.allTime.total} total`
            : 'Inspect audio extractors →'}
        </div>
      </button>

      <button
        type="button"
        onClick={() => setActiveSection('products')}
        className="min-h-[68px] p-4 sm:p-5 text-left hover:bg-white/60 transition-colors cursor-pointer space-y-1"
      >
        <div className="text-xs text-[var(--adm-ink-muted)]">Top Gemini AI Model</div>
        <div className="text-sm font-semibold truncate text-[var(--adm-ink)]">
          {topAiModel ? topAiModel.displayLabel : 'No AI analyses yet'}
        </div>
        <div className="text-xs font-mono tabular-nums text-sky-700">
          {topAiModel
            ? `${topAiModel.currentMonth.total} in ${formatShortMonth(selectedMonth)} · ${topAiModel.allTime.total} total`
            : 'Inspect Gemini routing →'}
        </div>
      </button>

      <button
        type="button"
        onClick={() => setActiveSection('products')}
        className="min-h-[68px] p-4 sm:p-5 text-left hover:bg-white/60 transition-colors cursor-pointer space-y-1"
      >
        <div className="text-xs text-[var(--adm-ink-muted)]">Most Popular Ringtone Mood</div>
        <div className="text-sm font-semibold truncate text-[var(--adm-ink)]">
          {topMood ? moodDisplayName(topMood.itemKey) : 'No moods recorded yet'}
        </div>
        <div className="text-xs font-mono tabular-nums text-amber-700">
          {topMood
            ? `${topMood.currentMonth.total} in ${formatShortMonth(selectedMonth)} · ${topMood.allTime.total} total`
            : 'Explore mood catalog →'}
        </div>
      </button>
    </section>
  );

  const UserCohortPane = (
    <div data-glass-pane className="admin-glass-pane h-full rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
            Top Ringtone Listeners
          </h2>
          <span className="text-xs font-mono tabular-nums text-[var(--adm-ink-faint)]">
            {summary?.comparison.uniqueUsers.currentMonth ?? 0} this month
          </span>
        </div>
        <p className="text-xs text-[var(--adm-ink-muted)]">
          Unique listener sessions ranked by song loads &amp; mastered exports
        </p>
      </div>

      {userCohorts.length === 0 ? (
        <div className="h-44 rounded-xl border border-dashed border-[var(--adm-border-strong)] bg-[var(--adm-well)] flex items-center justify-center px-4 text-center text-xs text-[var(--adm-ink-muted)]">
          Listener activity populates automatically as visitors make ringtones.
        </div>
      ) : (
        <div className="divide-y divide-[var(--adm-divider)]">
          {userCohorts.slice(0, 6).map((c) => (
            <div key={c.hash} className="min-h-[48px] py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <div className="font-mono font-semibold text-[var(--adm-ink)] truncate">
                  {c.hash.slice(0, 10)}
                </div>
                <div className="text-[11px] text-[var(--adm-ink-faint)] truncate">
                  {c.lastTrack || 'Ringtone creation session'}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="font-semibold text-[var(--adm-ink)]">{c.total} actions</div>
                <div className="text-[11px] text-emerald-700">{c.exports} ringtones</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="pt-2 border-t border-[var(--adm-divider)] flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--adm-ink-muted)]">
        <span>Security checks: {summary?.comparison.verifications.currentMonth ?? 0}</span>
        <span>All-time listeners: {summary?.comparison.uniqueUsers.allTime ?? 0}</span>
      </div>
    </div>
  );

  const ActivityLogPane = (
    <section data-glass-pane className="admin-glass-pane rounded-2xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-[var(--adm-divider)] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
              Song Loads, AI Picks &amp; Export Logs
            </h2>
            <p className="text-xs text-[var(--adm-ink-muted)] font-mono tabular-nums">
              {summary ? `${summary.totalFilteredCount} matching ringtone events` : 'Loading...'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!summary || summary.events.length === 0}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[var(--adm-border-strong)] bg-white text-xs font-semibold hover:border-slate-400 disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            {!confirmClearOpen ? (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                disabled={!summary || summary.comparison.requests.allTime === 0}
                className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[var(--adm-border)] bg-white text-xs font-semibold text-rose-700 hover:border-rose-300 disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Logs</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleClearLogs()}
                  disabled={isClearing}
                  className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {isClearing ? 'Clearing...' : 'Confirm Clear All'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(false)}
                  className="min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[var(--adm-border)] bg-white text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--adm-ink-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search song title, mood, Gemini model, format, or listener ID..."
              className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-4 rounded-xl border border-[var(--adm-border)] bg-white/90 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/25"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <select
              aria-label="Filter by action"
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value as EventTypeFilter)}
              className="min-h-[44px] sm:min-h-[40px] px-3 rounded-xl border border-[var(--adm-border)] bg-white/90 text-xs font-medium focus:outline-none"
            >
              <option value="all">All Actions</option>
              <option value="source_load">Song Loads</option>
              <option value="song_analyze">AI Mood Picks</option>
              <option value="ringtone_export">Ringtone Exports</option>
              <option value="human_verify">Security Checks</option>
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="min-h-[44px] sm:min-h-[40px] px-3 rounded-xl border border-[var(--adm-border)] bg-white/90 text-xs font-medium focus:outline-none"
            >
              <option value="all">All Status</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
            </select>
          </div>
        </div>
      </div>

      {/* Mobile Card List (zero horizontal scroll clip on 360px-767px screens) */}
      <div className="md:hidden divide-y divide-[var(--adm-divider)]">
        {loadingSummary && !summary ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="p-4 space-y-2">
              <div className="h-4 rounded bg-black/[0.06] animate-pulse w-2/3" />
              <div className="h-3 rounded bg-black/[0.04] animate-pulse w-1/2" />
            </div>
          ))
        ) : !summary || summary.events.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-[var(--adm-ink-muted)]">
            No ringtone events match this filter.
          </div>
        ) : (
          summary.events.map((ev) => {
            const usedTag = ev.model_used || ev.provider || '';
            const detailTag = ev.export_format
              ? ev.export_format.toUpperCase()
              : ev.moods && ev.moods.length > 0
                ? ev.moods.map(moodDisplayName).join(', ')
                : ev.source_type || '—';

            return (
              <div key={ev.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--adm-ink)] truncate">
                      {ev.track_title || eventTypeLabel(ev.event_type)}
                    </span>
                    <span
                      className={`font-semibold shrink-0 ${
                        ev.status === 'success' ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {ev.status === 'success' ? 'Success' : 'Failed'}
                    </span>
                  </div>

                  <div className="text-[11px] text-[var(--adm-ink-muted)] truncate">
                    {eventTypeLabel(ev.event_type)} · {detailTag}
                    {usedTag ? ` · ${usedTag}` : ''}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 text-[11px] font-mono tabular-nums text-[var(--adm-ink-faint)]">
                    <span>
                      {new Date(ev.created_at).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span>·</span>
                    <span>{formatLatency(ev.latency_ms)}</span>
                    <span>·</span>
                    <span>ID {ev.visitor_hash.slice(0, 6)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleDeleteEvent(ev.id)}
                  disabled={deletingId === ev.id}
                  aria-label="Delete event row"
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[var(--adm-ink-faint)] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Tablet / Desktop Full Ledger Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--adm-divider)] text-[var(--adm-ink-muted)] bg-[var(--adm-well)]">
              <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Time</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Action</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Engine / Model</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Song / Detail</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Moods / Format</th>
              <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Listener</th>
              <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Latency</th>
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
              <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap">Remove</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--adm-divider)]">
            {loadingSummary && !summary ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="h-11">
                  <td colSpan={9} className="px-4 py-2">
                    <div className="h-4 rounded bg-black/[0.06] animate-pulse w-full" />
                  </td>
                </tr>
              ))
            ) : !summary || summary.events.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-12 text-center text-[var(--adm-ink-muted)]">
                  No ringtone events match the current filter.
                </td>
              </tr>
            ) : (
              summary.events.map((ev) => {
                const usedTag = ev.model_used || ev.provider || '';
                return (
                  <tr key={ev.id} className="h-11 hover:bg-white/60 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[var(--adm-ink-muted)] whitespace-nowrap">
                      {new Date(ev.created_at).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-3 font-semibold whitespace-nowrap text-[var(--adm-ink)]">
                      {eventTypeLabel(ev.event_type)}
                      {ev.source_type ? ` · ${ev.source_type}` : ''}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                      {usedTag ? (
                        <span className={ev.is_fallback ? 'text-amber-700' : 'text-sky-700'}>
                          {usedTag}
                          {ev.is_fallback ? ' (fb)' : ''}
                        </span>
                      ) : (
                        <span className="text-[var(--adm-ink-faint)]">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 max-w-[240px] truncate text-[var(--adm-ink)]">
                      {ev.track_title || ev.error_message || '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[var(--adm-ink-muted)]">
                      {ev.export_format
                        ? ev.export_format.toUpperCase()
                        : ev.moods && ev.moods.length > 0
                          ? ev.moods.map(moodDisplayName).join(', ')
                          : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-[var(--adm-ink-faint)] whitespace-nowrap">
                      {ev.visitor_hash.slice(0, 8)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-sky-700 whitespace-nowrap">
                      {formatLatency(ev.latency_ms)}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                        ev.status === 'success' ? 'text-emerald-700' : 'text-rose-600'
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
                        className="p-1.5 rounded-lg text-[var(--adm-ink-faint)] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-40"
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
  );

  const FinanceUnitEconomicsPane = (
    <div data-glass-pane className="admin-glass-pane h-full rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
          Studio Value &amp; API Cost Model
        </h2>
        <p className="text-xs text-[var(--adm-ink-muted)]">
          Tune per-ringtone value and Gemini/audio extraction cost assumptions
        </p>
      </div>

      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-[var(--adm-ink-muted)]">
              Per Exported Ringtone ($)
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={rates.valuePerExportUsd}
              onChange={(e) =>
                setRates((prev) => ({
                  ...prev,
                  valuePerExportUsd: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[var(--adm-border)] bg-white/95 font-mono tabular-nums text-base sm:text-xs text-[var(--adm-ink)] focus:outline-none"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-[var(--adm-ink-muted)]">
              Per Song Loaded ($)
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={rates.valuePerLoadUsd}
              onChange={(e) =>
                setRates((prev) => ({
                  ...prev,
                  valuePerLoadUsd: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[var(--adm-border)] bg-white/95 font-mono tabular-nums text-base sm:text-xs text-[var(--adm-ink)] focus:outline-none"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-[var(--adm-ink-muted)]">
              Per Gemini Analysis ($)
            </span>
            <input
              type="number"
              min="0"
              step="0.005"
              value={rates.costPerAnalysisUsd}
              onChange={(e) =>
                setRates((prev) => ({
                  ...prev,
                  costPerAnalysisUsd: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[var(--adm-border)] bg-white/95 font-mono tabular-nums text-base sm:text-xs text-[var(--adm-ink)] focus:outline-none"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] font-medium text-[var(--adm-ink-muted)]">
              Per Fallback / API Call ($)
            </span>
            <input
              type="number"
              min="0"
              step="0.002"
              value={rates.costPerRequestUsd}
              onChange={(e) =>
                setRates((prev) => ({
                  ...prev,
                  costPerRequestUsd: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[var(--adm-border)] bg-white/95 font-mono tabular-nums text-base sm:text-xs text-[var(--adm-ink)] focus:outline-none"
            />
          </label>
        </div>

        <div className="rounded-xl bg-[var(--adm-well)] border border-[var(--adm-border)] p-3.5 space-y-2 font-mono tabular-nums">
          <div className="flex items-center justify-between">
            <span className="font-sans text-[var(--adm-ink-muted)]">Gross Ringtone Value</span>
            <strong className="text-emerald-700">{formatUsd(financeMetrics.revAll)}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="font-sans text-[var(--adm-ink-muted)]">AI &amp; Extraction Cost</span>
            <strong className="text-rose-600">-{formatUsd(financeMetrics.costAll)}</strong>
          </div>
          <div className="pt-2 border-t border-[var(--adm-divider)] flex items-center justify-between">
            <span className="font-sans font-semibold text-[var(--adm-ink)]">All-Time Net Balance</span>
            <strong className="text-sm" style={{ color: activeTheme.accent }}>
              {formatUsd(financeMetrics.netAll)}
            </strong>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setRates(DEFAULT_ADMIN_FINANCE_RATES)}
        className="min-h-[38px] text-xs font-semibold text-[var(--adm-accent-ink)] hover:underline text-left cursor-pointer"
      >
        Reset to default Studio rates
      </button>
    </div>
  );

  const ProviderFiltersToolbar = (
    <div data-glass-pane className="admin-glass-pane rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--adm-well)] border border-[var(--adm-border)]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'primary', label: 'Primary' },
              { id: 'fallback', label: 'Fallbacks' },
              { id: 'used', label: 'Used Only' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setProviderRoleFilter(opt.id)}
              className={`min-h-[36px] sm:min-h-[32px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                providerRoleFilter === opt.id
                  ? 'bg-white text-[var(--adm-ink)] shadow-sm'
                  : 'text-[var(--adm-ink-muted)] hover:text-[var(--adm-ink)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--adm-well)] border border-[var(--adm-border)]">
          {(
            [
              { id: 'cards', label: 'Glass Cards' },
              { id: 'table', label: 'Ledger Table' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setProviderViewMode(mode.id)}
              className={`min-h-[36px] sm:min-h-[32px] px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                providerViewMode === mode.id
                  ? 'bg-white text-[var(--adm-ink)] shadow-sm'
                  : 'text-[var(--adm-ink-muted)] hover:text-[var(--adm-ink)]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative w-full md:w-72">
        <Search className="w-4 h-4 text-[var(--adm-ink-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={providerSearch}
          onChange={(e) => setProviderSearch(e.target.value)}
          placeholder="Filter YouTube APIs, Gemini models..."
          className="w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-3 rounded-xl border border-[var(--adm-border)] bg-white/90 text-base sm:text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/25"
        />
      </div>
    </div>
  );

  const MoodCatalogPane = (
    <section data-glass-pane className="admin-glass-pane h-full rounded-2xl overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-[var(--adm-divider)] flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
            Ringtone Mood Catalog ({formatMonthLabel(selectedMonth)} vs All-Time)
          </h3>
          <p className="text-xs text-[var(--adm-ink-muted)] mt-0.5">
            Mood selections across Motivational, Happy / Jolly, Sad, Romantic, Mass &amp; Peaceful ringtones
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-[var(--adm-ink-muted)]">
          {totalMoodMonth.toLocaleString()} picks this month
        </div>
      </div>

      <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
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
                <span className="font-semibold text-[var(--adm-ink)]">
                  {moodDisplayName(row.itemKey)}
                </span>
                <span className="font-mono tabular-nums whitespace-nowrap">
                  <strong className="text-emerald-700">
                    {row.currentMonth.total.toLocaleString()}
                  </strong>
                  <span className="text-[var(--adm-ink-faint)]">
                    {' '}
                    / {row.allTime.total.toLocaleString()} ({monthShare}%)
                  </span>
                </span>
              </div>
              <div className="relative h-2 rounded-full bg-black/[0.06] overflow-hidden">
                {allW > 0 && (
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-sky-200"
                    style={{ width: `${Math.max(4, allW)}%` }}
                  />
                )}
                {curW > 0 && (
                  <div
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{
                      width: `${Math.max(4, curW)}%`,
                      backgroundColor: activeTheme.accent,
                    }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <div
      style={{ ...themeVars, backgroundColor: activeTheme.canvasBg, color: activeTheme.ink }}
      className="min-h-screen relative flex flex-col transition-colors duration-300"
    >
      {AmbientBackdrop}

      {/* Top Navigation Bar: static on mobile to obey <=15% sticky height cap, sticky on md+ */}
      <header className="admin-glass-chrome border-b border-[var(--adm-border)] relative md:sticky md:top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-2.5 text-sm sm:text-base font-semibold tracking-tight whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <BrandLogo className="w-7 h-7 sm:w-8 sm:h-8" />
            <span>Ringtone Studio</span>
          </button>

          {/* Zone 2: Desktop Segmented Section Switcher */}
          <nav
            aria-label="Admin dashboard sections"
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl bg-[var(--adm-well)] border border-[var(--adm-border)]"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[var(--adm-ink)] shadow-sm'
                      : 'text-[var(--adm-ink-muted)] hover:text-[var(--adm-ink)]'
                  }`}
                >
                  <Icon
                    className="w-3.5 h-3.5"
                    style={active ? { color: activeTheme.accent } : undefined}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Five Light Themes + Month + Studio Exit + Sign Out */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">{ThemeDots}</div>

            <div className="hidden xl:inline-flex items-center rounded-xl border border-[var(--adm-border)] bg-white/85 h-9 px-1 gap-1">
              <button
                type="button"
                onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, -1))}
                aria-label="Previous month"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[var(--adm-ink-muted)] hover:text-[var(--adm-ink)] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono font-semibold px-1.5 whitespace-nowrap tabular-nums">
                {formatMonthLabel(selectedMonth)}
              </span>
              <button
                type="button"
                disabled={!canStepNextMonth}
                onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, 1))}
                aria-label="Next month"
                className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-[var(--adm-ink-muted)] hover:text-[var(--adm-ink)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onBackToStudio}
              aria-label="Return to Ringtone Studio"
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 px-3 sm:px-3.5 rounded-xl border border-[var(--adm-border-strong)] bg-white/95 text-xs font-semibold hover:border-slate-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Studio</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Sign out of Admin Manager"
              className="min-h-[44px] min-w-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 rounded-xl border border-[var(--adm-border)] bg-white/85 text-xs font-semibold text-[var(--adm-ink-muted)] hover:text-rose-700 hover:border-rose-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main
        ref={panesContainerRef}
        className="flex-1 relative z-10 w-full max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5 pb-24 md:pb-14"
      >
        {/* Mobile Theme & Month Quick Controls */}
        <div className="sm:hidden flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {ThemeDots}
            <span className="text-[11px] font-medium text-[var(--adm-ink-muted)]">
              {activeTheme.label}
            </span>
          </div>
          <div className="inline-flex items-center rounded-xl border border-[var(--adm-border)] bg-white/90 h-11 px-1 gap-0.5">
            <button
              type="button"
              onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, -1))}
              aria-label="Previous month"
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-[var(--adm-ink-muted)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono font-semibold px-1 tabular-nums">
              {formatShortMonth(selectedMonth)}
            </span>
            <button
              type="button"
              disabled={!canStepNextMonth}
              onClick={() => setSelectedMonth(shiftMonthKey(selectedMonth, 1))}
              aria-label="Next month"
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-[var(--adm-ink-muted)] disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Context Title & Month Cycle Utility Strip */}
        <section className="admin-glass-pane rounded-2xl px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[var(--adm-ink)]">
                Ringtone Studio · {activeNavMeta.label}
              </h1>
              <span className="text-[var(--adm-ink-faint)] text-xs">·</span>
              <span className="text-xs font-mono tabular-nums text-[var(--adm-ink-muted)]">
                {formatMonthLabel(selectedMonth)}
              </span>
            </div>
            <p className="text-xs text-[var(--adm-ink-muted)] leading-relaxed">
              {activeNavMeta.subtitle}
              {summary && (
                <span className="hidden sm:inline text-[var(--adm-ink-faint)] font-mono tabular-nums">
                  {' '}
                  · {summary.storageMode === 'supabase' ? 'Supabase DB' : 'Memory'} · Resets in{' '}
                  {summary.monthCycle.daysUntilReset}d {summary.monthCycle.hoursUntilReset}h UTC
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedMonth !== currentMonthKey && (
              <button
                type="button"
                onClick={() => setSelectedMonth(currentMonthKey)}
                className="min-h-[44px] sm:min-h-[34px] px-3 rounded-xl border border-[var(--adm-border-strong)] bg-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                style={{ color: activeTheme.accentInk }}
              >
                Current Month
              </button>
            )}

            {!summary?.envPasscodeSet && (
              <button
                type="button"
                onClick={() => setPasswordModalOpen((v) => !v)}
                className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[var(--adm-border)] bg-white/95 text-xs font-semibold text-[var(--adm-ink-muted)] hover:text-[var(--adm-ink)] cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Password</span>
              </button>
            )}

            {!confirmResetMonthOpen ? (
              <button
                type="button"
                onClick={() => setConfirmResetMonthOpen(true)}
                className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-[var(--adm-border)] bg-white/95 text-xs font-semibold text-[var(--adm-ink-muted)] hover:text-amber-700 cursor-pointer whitespace-nowrap"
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
                  className="min-h-[44px] sm:min-h-[34px] px-3 rounded-xl bg-amber-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {isResettingMonth ? 'Resetting...' : `Confirm Zero ${formatShortMonth(selectedMonth)}`}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetMonthOpen(false)}
                  className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-xl border border-[var(--adm-border)] bg-white text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void fetchSummary()}
              disabled={loadingSummary}
              aria-label="Refresh Ringtone Studio data"
              className="min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] inline-flex items-center justify-center rounded-xl border border-[var(--adm-border-strong)] bg-white hover:border-slate-400 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </section>

        {/* Alerts */}
        {(summary?.rollupDbError || summary?.providerDbError || summary?.supabaseError || summary?.sessionDbError) && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900"
          >
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {summary.rollupDbError || summary.providerDbError || summary.supabaseError || summary.sessionDbError}
            </span>
          </div>
        )}

        {summaryError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{summaryError}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-xs font-medium text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {passwordModalOpen && !summary?.envPasscodeSet && (
          <form
            onSubmit={handleUpdatePassword}
            className="admin-glass-pane rounded-2xl p-4 flex flex-col sm:flex-row sm:items-end gap-3"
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
                className="w-full min-h-[44px] sm:min-h-[40px] px-3.5 rounded-xl border border-[var(--adm-border-strong)] bg-white text-base sm:text-sm focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={passwordBusy}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: activeTheme.accent }}
              >
                {passwordBusy ? 'Saving...' : 'Update Password'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasswordModalOpen(false);
                  setNewPasswordInput('');
                }}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-xl border border-[var(--adm-border)] bg-white text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* HOME SECTION */}
        {activeSection === 'home' && (
          <div className="space-y-4 sm:space-y-5">
            {KpiStripPane}

            <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
              <div data-glass-pane className="xl:col-span-7 flex flex-col">
                <ProfitLossChart
                  days={summary?.byDay || []}
                  rates={rates}
                  rangeDays={rangeDays}
                  onChangeRangeDays={setRangeDays}
                  themeSpec={activeTheme}
                />
              </div>
              <div data-glass-pane className="xl:col-span-5 flex flex-col">
                <UserActivityHeatMap
                  events={summary?.events || []}
                  themeSpec={activeTheme}
                />
              </div>
            </section>

            {TopHighlightsPane}

            <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
              <div data-glass-pane className="xl:col-span-8">
                {summary?.quotaSummary && (
                  <AdminQuotaOverviewBanner
                    title="Monthly Audio & AI API Capacity"
                    selectedMonth={selectedMonth}
                    bucket={summary.quotaSummary.overall}
                    breakdown={{
                      audioApis: summary.quotaSummary.audioApis,
                      aiModels: summary.quotaSummary.aiModels,
                      utilityApis: summary.quotaSummary.utilityApis,
                    }}
                    onOpenProducts={() => setActiveSection('products')}
                  />
                )}
              </div>
              <div className="xl:col-span-4">{SourcesAndFormatsPane}</div>
            </section>
          </div>
        )}

        {/* USERS SECTION */}
        {activeSection === 'users' && (
          <div className="space-y-4 sm:space-y-5">
            <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
              <div data-glass-pane className="xl:col-span-7 flex flex-col">
                <UserActivityHeatMap
                  events={summary?.events || []}
                  themeSpec={activeTheme}
                  title="Listener Engagement Heat Map"
                  subtitle="Tap or hover any weekday window to inspect listener & ringtone activity"
                />
              </div>
              <div className="xl:col-span-5 flex flex-col">{UserCohortPane}</div>
            </section>

            {ActivityLogPane}

            {KpiStripPane}
          </div>
        )}

        {/* FINANCE SECTION */}
        {activeSection === 'finance' && (
          <div className="space-y-4 sm:space-y-5">
            {KpiStripPane}

            <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
              <div data-glass-pane className="xl:col-span-8 flex flex-col">
                <ProfitLossChart
                  days={summary?.byDay || []}
                  rates={rates}
                  rangeDays={rangeDays}
                  onChangeRangeDays={setRangeDays}
                  themeSpec={activeTheme}
                  title="Studio Profit & Loss Ledger"
                  subtitle="Daily mastered ringtone export value vs. Gemini AI & extraction cost"
                  expanded
                />
              </div>
              <div className="xl:col-span-4 flex flex-col">{FinanceUnitEconomicsPane}</div>
            </section>

            {summary?.quotaSummary && (
              <div data-glass-pane>
                <AdminQuotaOverviewBanner
                  title="API Quota & Cost Utilization"
                  selectedMonth={selectedMonth}
                  bucket={summary.quotaSummary.overall}
                  breakdown={{
                    audioApis: summary.quotaSummary.audioApis,
                    aiModels: summary.quotaSummary.aiModels,
                    utilityApis: summary.quotaSummary.utilityApis,
                  }}
                  onOpenProducts={() => setActiveSection('products')}
                />
              </div>
            )}
          </div>
        )}

        {/* PRODUCTS SECTION */}
        {activeSection === 'products' && (
          <div className="space-y-4 sm:space-y-5">
            {TopHighlightsPane}

            <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
              <div className="xl:col-span-8">{MoodCatalogPane}</div>
              <div className="xl:col-span-4">{SourcesAndFormatsPane}</div>
            </section>

            {ProviderFiltersToolbar}

            <div data-glass-pane>
              <AdminProviderComparisonSection
                title="Gemini AI Models & Fallback Routing"
                subtitle="Monthly quota, mood-detection accuracy, and active call count per Gemini model."
                rows={summary?.aiModelStats || []}
                selectedMonth={selectedMonth}
                prevMonth={prevMonthKey}
                roleFilter={providerRoleFilter}
                viewMode={providerViewMode}
                search={providerSearch}
                emptyText="No AI models match this filter."
              />
            </div>

            <div data-glass-pane>
              <AdminProviderComparisonSection
                title="YouTube & Audio Extraction API Chain"
                subtitle="Monthly limits, active load share, and fallback health."
                rows={summary?.audioApiStats || []}
                selectedMonth={selectedMonth}
                prevMonth={prevMonthKey}
                roleFilter={providerRoleFilter}
                viewMode={providerViewMode}
                search={providerSearch}
                emptyText="No audio extraction APIs match this filter."
              />
            </div>

            <div data-glass-pane>
              <AdminProviderComparisonSection
                title="FFmpeg Mastering, Artwork & Security APIs"
                subtitle="Audio transcoding encoders, album cover lookups, and security verification."
                rows={summary?.utilityApiStats || []}
                selectedMonth={selectedMonth}
                prevMonth={prevMonthKey}
                roleFilter={providerRoleFilter}
                viewMode={providerViewMode}
                search={providerSearch}
                emptyText="No utility APIs match this filter."
              />
            </div>
          </div>
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Dock with safe-area clearance */}
      <nav
        aria-label="Mobile dashboard navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[calc(4rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] admin-glass-chrome border-t border-[var(--adm-border)] px-2 grid grid-cols-4 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSection(item.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors cursor-pointer touch-manipulation ${
                active
                  ? 'text-[var(--adm-ink)] font-semibold'
                  : 'text-[var(--adm-ink-faint)] font-medium'
              }`}
              style={active ? { color: activeTheme.accent } : undefined}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 w-6 h-[2.5px] rounded-full"
                  style={{ backgroundColor: activeTheme.accent }}
                />
              )}
              <Icon className="w-5 h-5" />
              <span className="text-[11px] leading-none tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
