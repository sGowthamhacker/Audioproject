import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ADMIN_LIGHT_THEMES,
  AdminFinanceRates,
  AdminThemeSpec,
  formatUsd,
} from './adminThemes';

export interface DailyMetricPoint {
  date: string;
  requests: number;
  loads: number;
  analyses: number;
  exports: number;
}

export interface HeatMapEventInput {
  id: string;
  created_at: string;
  visitor_hash: string;
  event_type: string;
  status: string;
}

export type QuotaStatus = 'unset' | 'ok' | 'warning' | 'exceeded';
export type QuotaSource = 'live_header' | 'env_override' | 'default_plan' | 'unlimited';
export type ProviderRoleFilter = 'all' | 'primary' | 'fallback' | 'used';
export type ProviderViewMode = 'cards' | 'table';

export interface ProviderComparisonRow {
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

export interface QuotaSummaryBucket {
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

export function formatMonthLabel(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  const idx = Number(m[2]) - 1;
  return `${MONTH_NAMES[idx] || m[2]} ${m[1]}`;
}

export function formatShortMonth(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return MONTH_NAMES[Number(m[2]) - 1] || m[2];
}

function formatShortDate(isoDay: string): string {
  const parts = isoDay.split('-');
  if (parts.length !== 3) return isoDay;
  return `${parts[1]}/${parts[2]}`;
}

function formatLatency(ms?: number | null): string {
  if (!ms || ms <= 0) return '—';
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms}ms`;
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

function sharePct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((part / total) * 100));
}

function successRateText(success: number, total: number): string {
  if (total <= 0) return '—';
  return `${Math.round((success / total) * 100)}%`;
}

function quotaBarColor(status: QuotaStatus): string {
  if (status === 'exceeded') return 'bg-rose-500';
  if (status === 'warning') return 'bg-amber-500';
  if (status === 'ok') return 'bg-emerald-500';
  return 'bg-sky-400/70';
}

function bucketBarColor(bucket: QuotaSummaryBucket): string {
  if (bucket.totalMonthlyLimit <= 0) return 'bg-sky-400/60';
  if (bucket.exceededCount > 0 || bucket.totalUsedInLimited >= bucket.totalMonthlyLimit) {
    return 'bg-rose-500';
  }
  if (bucket.warningCount > 0 || (bucket.rawUsedPct ?? 0) >= 80) {
    return 'bg-amber-500';
  }
  return 'bg-emerald-500';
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
    return { label: 'Uncapped', className: 'text-[var(--adm-ink-faint)]' };
  }
  if (row.quotaStatus === 'exceeded') {
    return {
      label: row.overage > 0 ? `Exceeded (+${row.overage.toLocaleString()})` : 'Limit reached',
      className: 'text-rose-600',
    };
  }
  if (row.quotaStatus === 'warning') {
    return { label: 'Near limit', className: 'text-amber-700' };
  }
  return { label: 'Healthy', className: 'text-emerald-700' };
}

export interface ProfitLossDayRow extends DailyMetricPoint {
  revenue: number;
  cost: number;
  net: number;
}

export function computeProfitLossSeries(
  days: DailyMetricPoint[],
  rates: AdminFinanceRates
): ProfitLossDayRow[] {
  return days.map((d) => {
    const revenue =
      d.exports * rates.valuePerExportUsd + d.loads * rates.valuePerLoadUsd;
    const cost =
      d.analyses * rates.costPerAnalysisUsd + d.requests * rates.costPerRequestUsd;
    const net = revenue - cost;
    return {
      ...d,
      revenue,
      cost,
      net,
    };
  });
}

export const ProfitLossChart: React.FC<{
  days: DailyMetricPoint[];
  rates: AdminFinanceRates;
  rangeDays: number;
  onChangeRangeDays: (days: number) => void;
  themeSpec: AdminThemeSpec;
  title?: string;
  subtitle?: string;
  expanded?: boolean;
}> = ({
  days,
  rates,
  rangeDays,
  onChangeRangeDays,
  themeSpec,
  title = 'Ringtone Value vs. API Cost (P&L)',
  subtitle = 'Daily mastered MP3/M4R/WAV export value vs. Gemini AI & audio extraction cost',
  expanded = false,
}) => {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const series = useMemo(() => computeProfitLossSeries(days, rates), [days, rates]);

  useEffect(() => {
    setActiveIdx(null);
  }, [rangeDays, days.length]);

  const totals = useMemo(() => {
    return series.reduce(
      (acc, r) => {
        acc.revenue += r.revenue;
        acc.cost += r.cost;
        acc.net += r.net;
        acc.exports += r.exports;
        acc.requests += r.requests;
        return acc;
      },
      { revenue: 0, cost: 0, net: 0, exports: 0, requests: 0 }
    );
  }, [series]);

  const maxAbs = useMemo(() => {
    if (series.length === 0) return 1;
    return Math.max(
      0.1,
      ...series.map((d) => Math.max(d.revenue, d.cost, Math.abs(d.net)))
    );
  }, [series]);

  useEffect(() => {
    if (!chartRef.current || series.length === 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '[data-pnl-bar]',
        { scaleY: 0, transformOrigin: 'bottom center' },
        {
          scaleY: 1,
          duration: 0.5,
          stagger: 0.015,
          ease: 'power3.out',
          clearProps: 'transform',
        }
      );

      const linePath = chartRef.current?.querySelector('[data-pnl-line]') as SVGPathElement | null;
      if (linePath) {
        const len = linePath.getTotalLength();
        gsap.fromTo(
          linePath,
          { strokeDasharray: len, strokeDashoffset: len },
          { strokeDashoffset: 0, duration: 0.65, ease: 'power2.out' }
        );
      }
    }, chartRef);

    return () => ctx.revert();
  }, [series, themeSpec.id]);

  // Responsive SVG coordinates fit cleanly on mobile (360px+) and desktop (1440px) with zero scroll clip
  const svgWidth = 640;
  const svgHeight = expanded ? 236 : 206;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 16;
  const baselineY = expanded ? 148 : 130;
  const plotW = svgWidth - padLeft - padRight;
  const upHeight = baselineY - padTop;
  const downHeight = svgHeight - baselineY - 26;

  const netPath = useMemo(() => {
    if (series.length < 2) return '';
    const step = plotW / series.length;
    return series
      .map((d, i) => {
        const x = padLeft + i * step + step / 2;
        const y =
          d.net >= 0
            ? baselineY - (d.net / maxAbs) * upHeight
            : baselineY + (Math.abs(d.net) / maxAbs) * downHeight;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [series, plotW, maxAbs, baselineY, upHeight, downHeight]);

  const activeRow = activeIdx !== null && series[activeIdx] ? series[activeIdx] : null;

  return (
    <div
      ref={chartRef}
      className="admin-glass-pane h-full flex-1 rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
              {title}
            </h2>
            <span className="text-xs font-mono tabular-nums text-[var(--adm-ink-faint)]">
              Net {formatUsd(totals.net)}
            </span>
          </div>
          <p className="text-xs text-[var(--adm-ink-muted)] leading-relaxed">{subtitle}</p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--adm-well)] border border-[var(--adm-border)] self-start shrink-0">
          {[
            { label: '7D', days: 7 },
            { label: '14D', days: 14 },
            { label: '30D', days: 30 },
            { label: 'All', days: 0 },
          ].map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => onChangeRangeDays(opt.days)}
              className={`min-h-[40px] sm:min-h-[28px] px-3 sm:px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                rangeDays === opt.days
                  ? 'bg-white text-[var(--adm-ink)] shadow-sm'
                  : 'text-[var(--adm-ink-muted)] hover:text-[var(--adm-ink)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live / Tap Metric Summary Strip */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 rounded-xl bg-[var(--adm-well)] border border-[var(--adm-border)] text-xs font-mono tabular-nums">
        <div className="min-w-0">
          <span className="block text-[10px] sm:text-[11px] font-sans text-[var(--adm-ink-faint)] truncate">
            {activeRow ? `Value (${formatShortDate(activeRow.date)})` : 'Export Value'}
          </span>
          <strong className="text-sm font-semibold" style={{ color: themeSpec.profitHex }}>
            {formatUsd(activeRow ? activeRow.revenue : totals.revenue)}
          </strong>
        </div>
        <div className="min-w-0">
          <span className="block text-[10px] sm:text-[11px] font-sans text-[var(--adm-ink-faint)] truncate">
            {activeRow ? `API Cost (${formatShortDate(activeRow.date)})` : 'AI & API Cost'}
          </span>
          <strong className="text-sm font-semibold" style={{ color: themeSpec.lossHex }}>
            -{formatUsd(activeRow ? activeRow.cost : totals.cost)}
          </strong>
        </div>
        <div className="text-right min-w-0">
          <span className="block text-[10px] sm:text-[11px] font-sans text-[var(--adm-ink-faint)] truncate">
            {activeRow ? `${activeRow.exports} exports` : 'Net Margin'}
          </span>
          <strong className="text-sm font-semibold" style={{ color: themeSpec.netHex }}>
            {formatUsd(activeRow ? activeRow.net : totals.net)}
          </strong>
        </div>
      </div>

      {series.length === 0 ? (
        <div className="h-48 rounded-xl border border-dashed border-[var(--adm-border-strong)] bg-[var(--adm-well)] flex flex-col items-center justify-center gap-2 text-center px-4">
          <p className="text-xs font-medium text-[var(--adm-ink-muted)]">
            No studio activity recorded in this window yet.
          </p>
          {rangeDays !== 0 && (
            <button
              type="button"
              onClick={() => onChangeRangeDays(0)}
              className="min-h-[44px] sm:min-h-[38px] px-4 py-1.5 rounded-xl bg-white border border-[var(--adm-border-strong)] text-xs font-semibold text-[var(--adm-ink)] hover:border-slate-400 cursor-pointer transition-colors"
            >
              Show All Recorded Days
            </button>
          )}
        </div>
      ) : (
        <div className="w-full">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-auto select-none overflow-visible touch-manipulation"
            role="img"
            aria-label="Ringtone value versus AI and API operating cost chart"
          >
            {[0.5, 1].map((frac) => {
              const y = baselineY - frac * upHeight;
              return (
                <g key={frac}>
                  <line
                    x1={padLeft}
                    x2={svgWidth - padRight}
                    y1={y}
                    y2={y}
                    stroke={themeSpec.divider}
                    strokeDasharray="3 4"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[var(--adm-ink-faint)] text-[10px] font-mono tabular-nums"
                  >
                    {formatUsd(maxAbs * frac)}
                  </text>
                </g>
              );
            })}

            <line
              x1={padLeft}
              x2={svgWidth - padRight}
              y1={baselineY}
              y2={baselineY}
              stroke={themeSpec.borderStrong}
              strokeWidth={1}
            />
            <text
              x={padLeft - 6}
              y={baselineY + 3}
              textAnchor="end"
              className="fill-[var(--adm-ink-faint)] text-[10px] font-mono tabular-nums"
            >
              $0
            </text>

            <line
              x1={padLeft}
              x2={svgWidth - padRight}
              y1={baselineY + downHeight}
              y2={baselineY + downHeight}
              stroke={themeSpec.divider}
              strokeDasharray="3 4"
            />
            <text
              x={padLeft - 6}
              y={baselineY + downHeight + 3}
              textAnchor="end"
              className="fill-[var(--adm-ink-faint)] text-[10px] font-mono tabular-nums"
            >
              -{formatUsd(maxAbs)}
            </text>

            {series.map((d, idx) => {
              const slotW = plotW / series.length;
              const barW = Math.min(18, Math.max(4, slotW * 0.56));
              const cx = padLeft + idx * slotW + slotW / 2;
              const revH = Math.max(d.revenue > 0 ? 3 : 0, (d.revenue / maxAbs) * upHeight);
              const costH = Math.max(d.cost > 0 ? 3 : 0, (d.cost / maxAbs) * downHeight);
              const isSelected = activeIdx === idx;
              const showLabel =
                series.length <= 10 ||
                idx === 0 ||
                idx === series.length - 1 ||
                idx % Math.ceil(series.length / 6) === 0;

              return (
                <g
                  key={d.date}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => setActiveIdx(isSelected ? null : idx)}
                  onMouseLeave={() => setActiveIdx(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={cx - slotW / 2}
                    y={padTop}
                    width={slotW}
                    height={svgHeight - padTop - 18}
                    rx={6}
                    fill={isSelected ? themeSpec.accentSoft : 'transparent'}
                  />

                  {revH > 0 && (
                    <rect
                      data-pnl-bar
                      x={cx - barW / 2}
                      y={baselineY - revH}
                      width={barW}
                      height={revH}
                      rx={3}
                      fill={themeSpec.profitHex}
                      fillOpacity={isSelected ? 0.96 : 0.8}
                    />
                  )}

                  {costH > 0 && (
                    <rect
                      data-pnl-bar
                      x={cx - barW / 2}
                      y={baselineY + 1}
                      width={barW}
                      height={costH}
                      rx={3}
                      fill={themeSpec.lossHex}
                      fillOpacity={isSelected ? 0.92 : 0.65}
                    />
                  )}

                  {showLabel && (
                    <text
                      x={cx}
                      y={svgHeight - 4}
                      textAnchor="middle"
                      className="fill-[var(--adm-ink-faint)] text-[10px] font-mono tabular-nums"
                    >
                      {formatShortDate(d.date)}
                    </text>
                  )}
                </g>
              );
            })}

            {netPath && (
              <path
                data-pnl-line
                d={netPath}
                fill="none"
                stroke={themeSpec.netHex}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[var(--adm-divider)] text-[11px] text-[var(--adm-ink-muted)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: themeSpec.profitHex }} />
            Export Value
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: themeSpec.lossHex }} />
            AI &amp; API Cost
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 rounded-full" style={{ backgroundColor: themeSpec.netHex }} />
            Net Balance
          </span>
        </div>
        <span className="font-mono tabular-nums text-[var(--adm-ink-faint)]">
          {totals.exports.toLocaleString()} exports · {totals.requests.toLocaleString()} req
        </span>
      </div>
    </div>
  );
};

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIME_SLOTS = ['00–04', '04–08', '08–12', '12–16', '16–20', '20–24'];

export const UserActivityHeatMap: React.FC<{
  events: HeatMapEventInput[];
  themeSpec: AdminThemeSpec;
  title?: string;
  subtitle?: string;
}> = ({
  events,
  themeSpec,
  title = 'Listener Activity Heat Map',
  subtitle = 'Tap or hover any slot for ringtone creation traffic (UTC)',
}) => {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const [selectedCell, setSelectedCell] = useState<{
    dayIdx: number;
    slotIdx: number;
    count: number;
    uniqueUsers: number;
  } | null>(null);

  const matrix = useMemo(() => {
    const grid = Array.from({ length: 7 }, () =>
      Array.from({ length: 6 }, () => ({ count: 0, visitors: new Set<string>() }))
    );

    for (const ev of events) {
      const d = new Date(ev.created_at);
      if (Number.isNaN(d.getTime())) continue;
      const dayIdx = (d.getUTCDay() + 6) % 7;
      const slotIdx = Math.min(5, Math.floor(d.getUTCHours() / 4));
      grid[dayIdx][slotIdx].count += 1;
      if (ev.visitor_hash) {
        grid[dayIdx][slotIdx].visitors.add(ev.visitor_hash);
      }
    }

    let maxCount = 0;
    const flat = grid.map((row, dayIdx) =>
      row.map((cell, slotIdx) => {
        if (cell.count > maxCount) maxCount = cell.count;
        return {
          dayIdx,
          slotIdx,
          count: cell.count,
          uniqueUsers: cell.visitors.size,
        };
      })
    );

    return { rows: flat, maxCount };
  }, [events]);

  useEffect(() => {
    if (!mapRef.current || events.length === 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        '[data-heatmap-cell]',
        { scale: 0.86, opacity: 0.45 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.35,
          stagger: { amount: 0.25, from: 'start' },
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        }
      );
    }, mapRef);

    return () => ctx.revert();
  }, [events.length, themeSpec.id]);

  const levelColor = (count: number) => {
    if (count === 0 || matrix.maxCount === 0) return themeSpec.heatmapScale[0];
    const ratio = count / matrix.maxCount;
    if (ratio >= 0.78) return themeSpec.heatmapScale[4];
    if (ratio >= 0.52) return themeSpec.heatmapScale[3];
    if (ratio >= 0.26) return themeSpec.heatmapScale[2];
    return themeSpec.heatmapScale[1];
  };

  return (
    <div
      ref={mapRef}
      className="admin-glass-pane h-full flex-1 rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4"
    >
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
            {title}
          </h2>
          <span className="text-xs font-mono tabular-nums text-[var(--adm-ink-faint)]">
            {events.length.toLocaleString()} events
          </span>
        </div>
        <p className="text-xs text-[var(--adm-ink-muted)] leading-relaxed">
          {selectedCell
            ? `${WEEK_DAYS[selectedCell.dayIdx]} ${TIME_SLOTS[selectedCell.slotIdx]} UTC · ${selectedCell.count} actions · ${selectedCell.uniqueUsers} listeners`
            : subtitle}
        </p>
      </div>

      {events.length === 0 ? (
        <div className="h-44 rounded-xl border border-dashed border-[var(--adm-border-strong)] bg-[var(--adm-well)] flex items-center justify-center px-4 text-center text-xs text-[var(--adm-ink-muted)]">
          Listener traffic density populates automatically when songs are loaded and mastered.
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="grid grid-cols-[30px_repeat(6,minmax(0,1fr))] sm:grid-cols-[34px_repeat(6,minmax(0,1fr))] gap-1 sm:gap-1.5 items-center text-[10px] font-mono tabular-nums text-[var(--adm-ink-faint)]">
            <span />
            {TIME_SLOTS.map((slot) => (
              <span key={slot} className="text-center truncate">
                {slot}
              </span>
            ))}
          </div>

          <div className="space-y-1 sm:space-y-1.5">
            {matrix.rows.map((row, dayIdx) => (
              <div
                key={WEEK_DAYS[dayIdx]}
                className="grid grid-cols-[30px_repeat(6,minmax(0,1fr))] sm:grid-cols-[34px_repeat(6,minmax(0,1fr))] gap-1 sm:gap-1.5 items-center"
              >
                <span className="text-[11px] font-medium text-[var(--adm-ink-muted)]">
                  {WEEK_DAYS[dayIdx]}
                </span>
                {row.map((cell) => {
                  const active =
                    selectedCell?.dayIdx === cell.dayIdx && selectedCell?.slotIdx === cell.slotIdx;
                  return (
                    <button
                      key={`${cell.dayIdx}-${cell.slotIdx}`}
                      type="button"
                      data-heatmap-cell
                      onMouseEnter={() => setSelectedCell(cell)}
                      onFocus={() => setSelectedCell(cell)}
                      onClick={() =>
                        setSelectedCell(active ? null : cell)
                      }
                      aria-label={`${WEEK_DAYS[cell.dayIdx]} ${TIME_SLOTS[cell.slotIdx]} UTC: ${cell.count} ringtone actions`}
                      className={`h-9 sm:h-7 rounded-md transition-transform duration-150 cursor-pointer border touch-manipulation ${
                        active ? 'scale-105 border-[var(--adm-ink)]' : 'border-black/[0.05]'
                      }`}
                      style={{ backgroundColor: levelColor(cell.count) }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--adm-divider)] text-[11px] text-[var(--adm-ink-faint)]">
        <span className="font-mono tabular-nums">Peak: {matrix.maxCount} actions / window</span>
        <div className="flex items-center gap-1">
          <span>Quiet</span>
          {themeSpec.heatmapScale.map((hex, i) => (
            <span
              key={i}
              className="w-3 h-3 rounded-sm border border-black/[0.06]"
              style={{ backgroundColor: hex }}
            />
          ))}
          <span>Busy</span>
        </div>
      </div>
    </div>
  );
};

export const AdminQuotaOverviewBanner: React.FC<{
  title: string;
  selectedMonth: string;
  bucket: QuotaSummaryBucket;
  breakdown?: {
    audioApis: QuotaSummaryBucket;
    aiModels: QuotaSummaryBucket;
    utilityApis: QuotaSummaryBucket;
  };
  onOpenProducts?: () => void;
}> = ({ title, selectedMonth, bucket, breakdown, onOpenProducts }) => {
  const hasLimit = bucket.totalMonthlyLimit > 0;
  const usedValue = hasLimit ? bucket.totalUsedInLimited : bucket.totalUsedAll;
  const barWidth = hasLimit
    ? Math.max(usedValue > 0 ? 3 : 0, bucket.usedPct ?? 0)
    : 0;
  const isOver = hasLimit && bucket.totalUsedInLimited >= bucket.totalMonthlyLimit;
  const isWarn = !isOver && hasLimit && (bucket.rawUsedPct ?? 0) >= 80;

  return (
    <section aria-label={title} className="admin-glass-pane rounded-2xl overflow-hidden">
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
              {title}
            </h2>
            <p className="text-xs text-[var(--adm-ink-muted)] font-mono tabular-nums">
              {formatMonthLabel(selectedMonth)}
              <span className="mx-1.5 text-[var(--adm-ink-faint)]">·</span>
              {bucket.configuredCount} metered API{bucket.configuredCount === 1 ? '' : 's'} ({bucket.totalMonthlyLimit.toLocaleString()} req/mo)
              {bucket.liveHeaderCount > 0 && (
                <>
                  <span className="mx-1.5 text-[var(--adm-ink-faint)]">·</span>
                  <span className="text-emerald-700 font-medium">
                    {bucket.liveHeaderCount} live header synced
                  </span>
                </>
              )}
            </p>
          </div>
          {onOpenProducts && (
            <button
              type="button"
              onClick={onOpenProducts}
              className="min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-[var(--adm-accent-ink)] hover:underline cursor-pointer whitespace-nowrap"
            >
              Inspect AI &amp; Audio Engines →
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
          <div className="space-y-0.5">
            <div className="text-xs text-[var(--adm-ink-muted)]">Monthly Limit</div>
            <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-[var(--adm-ink)]">
              {hasLimit ? bucket.totalMonthlyLimit.toLocaleString() : 'Uncapped'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--adm-ink-faint)]">
              {bucket.configuredCount} metered providers
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--adm-ink-muted)]">
              Used ({formatShortMonth(selectedMonth)})
            </div>
            <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {usedValue.toLocaleString()}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--adm-ink-faint)]">
              All-time: {bucket.totalAllTime.toLocaleString()}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--adm-ink-muted)]">Remaining</div>
            <div
              className={`text-lg sm:text-2xl font-bold font-mono tabular-nums ${
                !hasLimit
                  ? 'text-[var(--adm-ink-faint)]'
                  : isOver
                    ? 'text-rose-600'
                    : isWarn
                      ? 'text-amber-700'
                      : 'text-sky-700'
              }`}
            >
              {bucket.totalRemaining !== null ? bucket.totalRemaining.toLocaleString() : 'Uncapped'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--adm-ink-faint)]">
              {bucket.totalOverage > 0
                ? `${bucket.totalOverage.toLocaleString()} overage`
                : 'Resets UTC monthly'}
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="text-xs text-[var(--adm-ink-muted)]">Quota Share</div>
            <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-[var(--adm-ink)]">
              {hasLimit ? `${bucket.rawUsedPct ?? 0}%` : '—'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[var(--adm-ink-muted)]">
              {bucket.exceededCount > 0 ? (
                <span className="text-rose-600 font-semibold">
                  {bucket.exceededCount} exceeded
                </span>
              ) : bucket.warningCount > 0 ? (
                <span className="text-amber-700 font-semibold">
                  {bucket.warningCount} near limit
                </span>
              ) : (
                <span className="text-emerald-700">Nominal capacity</span>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-black/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${bucketBarColor(bucket)}`}
              style={{ width: `${barWidth}%` }}
            />
          </div>
        </div>
      </div>

      {breakdown && (
        <div className="border-t border-[var(--adm-divider)] bg-[var(--adm-well)] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--adm-divider)]">
          {[
            { label: 'YouTube & Audio APIs', b: breakdown.audioApis },
            { label: 'Gemini AI Models', b: breakdown.aiModels },
            { label: 'FFmpeg & Utility APIs', b: breakdown.utilityApis },
          ].map(({ label, b }) => {
            const bHas = b.totalMonthlyLimit > 0;
            return (
              <div key={label} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--adm-ink)]">{label}</span>
                  <span className="font-mono tabular-nums text-[11px] text-[var(--adm-ink-faint)]">
                    {bHas ? `${b.rawUsedPct ?? 0}%` : 'Uncapped'}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-sm font-semibold text-[var(--adm-ink)]">
                  <span className="text-emerald-700">
                    {(bHas ? b.totalUsedInLimited : b.totalUsedAll).toLocaleString()}
                  </span>
                  <span className="text-[var(--adm-ink-faint)] font-normal">
                    {' '}
                    / {bHas ? b.totalMonthlyLimit.toLocaleString() : '∞'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const AdminProviderComparisonSection: React.FC<{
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
      if (
        roleFilter === 'used' &&
        r.allTime.total === 0 &&
        r.currentMonth.total === 0 &&
        r.quotaUsed === 0
      ) {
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
  const sumMonth = filtered.reduce(
    (s, r) => s + (r.monthlyLimit > 0 ? r.quotaUsed : r.currentMonth.total),
    0
  );
  const sumAllTime = filtered.reduce((s, r) => s + r.allTime.total, 0);
  const sumRemaining = sumLimit > 0 ? Math.max(0, sumLimit - sumUsedInLimited) : null;
  const maxAllTime = Math.max(1, ...filtered.map((r) => r.allTime.total));

  return (
    <section className="admin-glass-pane rounded-2xl overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-[var(--adm-divider)] flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold tracking-tight text-[var(--adm-ink)]">
            {title}
          </h3>
          <p className="text-xs text-[var(--adm-ink-muted)] mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[var(--adm-ink-muted)]">
          <span>
            Limit:{' '}
            <strong className="text-[var(--adm-ink)]">
              {sumLimit > 0 ? sumLimit.toLocaleString() : 'Uncapped'}
            </strong>
          </span>
          <span className="text-[var(--adm-ink-faint)]">·</span>
          <span>
            Used:{' '}
            <strong className="text-emerald-700">
              {(sumLimit > 0 ? sumUsedInLimited : sumMonth).toLocaleString()}
            </strong>
          </span>
          <span className="text-[var(--adm-ink-faint)]">·</span>
          <span>
            Remaining:{' '}
            <strong className="text-sky-700">
              {sumRemaining !== null ? sumRemaining.toLocaleString() : '—'}
            </strong>
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 px-4 text-center text-xs text-[var(--adm-ink-muted)]">
          {emptyText}
        </div>
      ) : viewMode === 'cards' ? (
        <div className="divide-y divide-[var(--adm-divider)]">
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
                className="px-4 sm:px-5 py-4 hover:bg-white/60 transition-colors space-y-2.5"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-[var(--adm-ink)]">
                        {row.displayLabel}
                      </span>
                      <span className="text-[var(--adm-ink-faint)] text-xs">·</span>
                      <span
                        className={`text-xs font-medium ${
                          row.isFallback ? 'text-amber-700' : 'text-sky-700'
                        }`}
                      >
                        {row.isFallback ? 'Fallback' : 'Primary'}
                      </span>
                      <span className="text-[var(--adm-ink-faint)] text-xs">·</span>
                      <span className={`text-xs font-medium ${status.className}`}>
                        {status.label}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[var(--adm-ink-faint)] truncate">
                      {row.itemKey} · {quotaSourceLabel(row.quotaSource)}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4 sm:gap-7 shrink-0 items-center font-mono tabular-nums">
                    <div>
                      <div className="text-[11px] font-sans text-[var(--adm-ink-faint)]">Limit</div>
                      <div className="text-sm font-semibold text-[var(--adm-ink)]">
                        {row.monthlyLimit > 0 ? row.monthlyLimit.toLocaleString() : 'Uncapped'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-sans text-[var(--adm-ink-faint)]">
                        Used ({formatShortMonth(selectedMonth)})
                      </div>
                      <div className="text-sm font-semibold text-emerald-700">
                        {displayedUsed.toLocaleString()}
                      </div>
                    </div>
                    <div className="text-right sm:text-left">
                      <div className="text-[11px] font-sans text-[var(--adm-ink-faint)]">Remaining</div>
                      <div className="text-sm font-semibold text-sky-700">
                        {row.remaining !== null ? row.remaining.toLocaleString() : '—'}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 flex-1 rounded-full bg-black/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${quotaBarColor(row.quotaStatus)}`}
                        style={{ width: `${barW}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--adm-ink-muted)] w-11 text-right">
                      {row.quotaUsedPct !== null ? `${row.quotaUsedPct}%` : '—'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[var(--adm-ink-faint)]">
                    <span>
                      {formatShortMonth(prevMonth)}: {row.prevMonthTotal.toLocaleString()} · All-time:{' '}
                      {row.allTime.total.toLocaleString()} · OK: {activeOk}
                    </span>
                    <span>
                      Latency: {formatLatency(activeLatency)} · Last used: {formatLastUsed(lastIso)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--adm-divider)] text-[var(--adm-ink-muted)] bg-[var(--adm-well)]">
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap">Engine</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Role</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Limit</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Used ({formatShortMonth(selectedMonth)})
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Remaining</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">All-Time</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">OK Rate</th>
                <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--adm-divider)]">
              {filtered.map((row) => {
                const displayedUsed = row.monthlyLimit > 0 ? row.quotaUsed : row.currentMonth.total;
                const activeOk =
                  row.currentMonth.total > 0
                    ? successRateText(row.currentMonth.success, row.currentMonth.total)
                    : successRateText(row.allTime.success, row.allTime.total);
                const activeLatency =
                  row.currentMonth.total > 0 ? row.currentMonth.avgLatencyMs : row.allTime.avgLatencyMs;
                return (
                  <tr key={row.itemKey} className="h-11 hover:bg-white/60 transition-colors">
                    <td className="py-2.5 px-4 font-medium text-[var(--adm-ink)] whitespace-nowrap">
                      {row.displayLabel}
                    </td>
                    <td
                      className={`py-2.5 px-3 whitespace-nowrap font-medium ${
                        row.isFallback ? 'text-amber-700' : 'text-sky-700'
                      }`}
                    >
                      {row.isFallback ? 'Fallback' : 'Primary'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {row.monthlyLimit > 0 ? row.monthlyLimit.toLocaleString() : 'Uncapped'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {displayedUsed.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-700">
                      {row.remaining !== null ? row.remaining.toLocaleString() : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {row.allTime.total.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{activeOk}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[var(--adm-ink-muted)]">
                      {formatLatency(activeLatency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="border-t border-[var(--adm-divider)] bg-[var(--adm-well)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums text-[var(--adm-ink-muted)]">
          <span className="font-sans font-semibold text-[var(--adm-ink)]">
            {filtered.length} providers
          </span>
          <span>
            {sharePct(sumMonth, sumAllTime)}% of {sumAllTime.toLocaleString()} all-time calls
          </span>
        </div>
      )}
    </section>
  );
};

export { ADMIN_LIGHT_THEMES };
