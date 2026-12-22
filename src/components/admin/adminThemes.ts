export type AdminLightThemeId = 'alabaster' | 'porcelain' | 'glacier' | 'mint' | 'lavender';

export type AdminSection = 'home' | 'users' | 'finance' | 'products';

export interface AdminThemeSpec {
  id: AdminLightThemeId;
  label: string;
  swatch: string;
  canvasBg: string;
  chromeBg: string;
  glassBg: string;
  glassWell: string;
  glassActive: string;
  border: string;
  borderStrong: string;
  divider: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  profitHex: string;
  lossHex: string;
  netHex: string;
  heatmapScale: [string, string, string, string, string];
  orbA: string;
  orbB: string;
  orbC: string;
}

export const ADMIN_LIGHT_THEMES: Record<AdminLightThemeId, AdminThemeSpec> = {
  alabaster: {
    id: 'alabaster',
    label: 'Alabaster',
    swatch: '#FFFFFF',
    canvasBg: '#F8FAFC',
    chromeBg: 'rgba(255, 255, 255, 0.84)',
    glassBg: 'rgba(255, 255, 255, 0.82)',
    glassWell: 'rgba(241, 245, 249, 0.72)',
    glassActive: '#FFFFFF',
    border: 'rgba(15, 23, 42, 0.08)',
    borderStrong: 'rgba(15, 23, 42, 0.16)',
    divider: 'rgba(15, 23, 42, 0.07)',
    ink: '#0F172A',
    inkMuted: '#475569',
    inkFaint: '#64748B',
    accent: '#0A84FF',
    accentSoft: 'rgba(10, 132, 255, 0.10)',
    accentInk: '#0369A1',
    profitHex: '#16A34A',
    lossHex: '#E11D48',
    netHex: '#0A84FF',
    heatmapScale: ['#F1F5F9', '#DBEAFE', '#93C5FD', '#3B82F6', '#1D4ED8'],
    orbA: 'rgba(10, 132, 255, 0.09)',
    orbB: 'rgba(22, 163, 74, 0.07)',
    orbC: 'rgba(148, 163, 184, 0.10)',
  },
  porcelain: {
    id: 'porcelain',
    label: 'Porcelain',
    swatch: '#FAF6F0',
    canvasBg: '#FAF8F5',
    chromeBg: 'rgba(253, 251, 248, 0.86)',
    glassBg: 'rgba(255, 254, 251, 0.84)',
    glassWell: 'rgba(245, 240, 232, 0.72)',
    glassActive: '#FFFFFF',
    border: 'rgba(28, 25, 23, 0.08)',
    borderStrong: 'rgba(28, 25, 23, 0.16)',
    divider: 'rgba(28, 25, 23, 0.07)',
    ink: '#1C1917',
    inkMuted: '#57534E',
    inkFaint: '#78716C',
    accent: '#D97706',
    accentSoft: 'rgba(217, 119, 6, 0.10)',
    accentInk: '#B45309',
    profitHex: '#15803D',
    lossHex: '#DC2626',
    netHex: '#D97706',
    heatmapScale: ['#F5F2EC', '#FEF3C7', '#FCD34D', '#F59E0B', '#B45309'],
    orbA: 'rgba(217, 119, 6, 0.08)',
    orbB: 'rgba(21, 128, 61, 0.06)',
    orbC: 'rgba(214, 211, 209, 0.16)',
  },
  glacier: {
    id: 'glacier',
    label: 'Glacier',
    swatch: '#EBF4FF',
    canvasBg: '#F3F7FB',
    chromeBg: 'rgba(248, 251, 255, 0.85)',
    glassBg: 'rgba(255, 255, 255, 0.80)',
    glassWell: 'rgba(226, 238, 249, 0.68)',
    glassActive: '#FFFFFF',
    border: 'rgba(11, 19, 36, 0.08)',
    borderStrong: 'rgba(11, 19, 36, 0.16)',
    divider: 'rgba(11, 19, 36, 0.07)',
    ink: '#0B1324',
    inkMuted: '#475569',
    inkFaint: '#64748B',
    accent: '#0284C7',
    accentSoft: 'rgba(2, 132, 199, 0.10)',
    accentInk: '#0369A1',
    profitHex: '#0D9488',
    lossHex: '#E11D48',
    netHex: '#0284C7',
    heatmapScale: ['#EFF6FF', '#CFFAFE', '#67E8F9', '#06B6D4', '#0E7490'],
    orbA: 'rgba(14, 165, 233, 0.11)',
    orbB: 'rgba(13, 148, 136, 0.07)',
    orbC: 'rgba(186, 230, 253, 0.22)',
  },
  mint: {
    id: 'mint',
    label: 'Mint',
    swatch: '#E8F7EF',
    canvasBg: '#F3F9F6',
    chromeBg: 'rgba(248, 253, 250, 0.86)',
    glassBg: 'rgba(255, 255, 255, 0.82)',
    glassWell: 'rgba(226, 242, 234, 0.68)',
    glassActive: '#FFFFFF',
    border: 'rgba(11, 31, 22, 0.08)',
    borderStrong: 'rgba(11, 31, 22, 0.16)',
    divider: 'rgba(11, 31, 22, 0.07)',
    ink: '#0B1F16',
    inkMuted: '#3F5A4D',
    inkFaint: '#5B776A',
    accent: '#059669',
    accentSoft: 'rgba(5, 150, 105, 0.10)',
    accentInk: '#047857',
    profitHex: '#059669',
    lossHex: '#E11D48',
    netHex: '#0D9488',
    heatmapScale: ['#ECFDF5', '#D1FAE5', '#6EE7B7', '#10B981', '#047857'],
    orbA: 'rgba(16, 185, 129, 0.10)',
    orbB: 'rgba(8, 203, 0, 0.06)',
    orbC: 'rgba(167, 243, 208, 0.20)',
  },
  lavender: {
    id: 'lavender',
    label: 'Lavender',
    swatch: '#F1EEFF',
    canvasBg: '#F7F5FB',
    chromeBg: 'rgba(251, 249, 255, 0.85)',
    glassBg: 'rgba(255, 255, 255, 0.82)',
    glassWell: 'rgba(237, 233, 249, 0.68)',
    glassActive: '#FFFFFF',
    border: 'rgba(22, 18, 41, 0.08)',
    borderStrong: 'rgba(22, 18, 41, 0.16)',
    divider: 'rgba(22, 18, 41, 0.07)',
    ink: '#161229',
    inkMuted: '#504B69',
    inkFaint: '#6F6A8A',
    accent: '#4F46E5',
    accentSoft: 'rgba(79, 70, 229, 0.10)',
    accentInk: '#4338CA',
    profitHex: '#16A34A',
    lossHex: '#E11D48',
    netHex: '#4F46E5',
    heatmapScale: ['#F5F3FF', '#E0E7FF', '#A5B4FC', '#6366F1', '#4338CA'],
    orbA: 'rgba(99, 102, 241, 0.10)',
    orbB: 'rgba(14, 165, 233, 0.07)',
    orbC: 'rgba(221, 214, 254, 0.20)',
  },
};

export const ADMIN_THEME_LIST: AdminThemeSpec[] = [
  ADMIN_LIGHT_THEMES.alabaster,
  ADMIN_LIGHT_THEMES.porcelain,
  ADMIN_LIGHT_THEMES.glacier,
  ADMIN_LIGHT_THEMES.mint,
  ADMIN_LIGHT_THEMES.lavender,
];

export interface AdminFinanceRates {
  valuePerExportUsd: number;
  valuePerLoadUsd: number;
  costPerAnalysisUsd: number;
  costPerRequestUsd: number;
}

export const DEFAULT_ADMIN_FINANCE_RATES: AdminFinanceRates = {
  valuePerExportUsd: 0.24,
  valuePerLoadUsd: 0.05,
  costPerAnalysisUsd: 0.032,
  costPerRequestUsd: 0.008,
};

export function formatUsd(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = abs >= 1000 ? abs.toLocaleString(undefined, { maximumFractionDigits: 0 }) : abs.toFixed(2);
  return amount < 0 ? `-$${formatted}` : `$${formatted}`;
}
