export interface ThemeTokenSet {
  name: 'light' | 'dark' | 'light-high-contrast' | 'dark-high-contrast';
  bgCanvas: string;
  bgSurface: string;
  bgSubtle: string;
  textPrimary: string;
  textSecondary: string;
  accentPrimary: string;
  accentPrimaryHover: string;
  accentText: string;
  statusSuccessBg: string;
  statusSuccessText: string;
  statusWarnBg: string;
  statusWarnText: string;
  statusErrorBg: string;
  statusErrorText: string;
}

export const THEME_TOKEN_SETS: readonly ThemeTokenSet[] = [
  {
    name: 'light',
    bgCanvas: '#ffffff',
    bgSurface: '#ffffff',
    bgSubtle: '#eef2f6',
    textPrimary: '#0f172a',
    textSecondary: '#334155',
    accentPrimary: '#1d4ed8',
    accentPrimaryHover: '#1e40af',
    accentText: '#ffffff',
    statusSuccessBg: '#dcfce7',
    statusSuccessText: '#14532d',
    statusWarnBg: '#fef3c7',
    statusWarnText: '#78350f',
    statusErrorBg: '#fee2e2',
    statusErrorText: '#7f1d1d',
  },
  {
    name: 'dark',
    bgCanvas: '#0b1120',
    bgSurface: '#111827',
    bgSubtle: '#1e293b',
    textPrimary: '#f8fafc',
    textSecondary: '#cbd5e1',
    accentPrimary: '#3b82f6',
    accentPrimaryHover: '#60a5fa',
    accentText: '#0b1120',
    statusSuccessBg: '#052e16',
    statusSuccessText: '#bbf7d0',
    statusWarnBg: '#451a03',
    statusWarnText: '#fde68a',
    statusErrorBg: '#450a0a',
    statusErrorText: '#fecaca',
  },
  {
    name: 'light-high-contrast',
    bgCanvas: '#ffffff',
    bgSurface: '#ffffff',
    bgSubtle: '#f1f5f9',
    textPrimary: '#000000',
    textSecondary: '#111827',
    accentPrimary: '#0000cc',
    accentPrimaryHover: '#000099',
    accentText: '#ffffff',
    statusSuccessBg: '#d1fae5',
    statusSuccessText: '#000000',
    statusWarnBg: '#fef08a',
    statusWarnText: '#000000',
    statusErrorBg: '#fecaca',
    statusErrorText: '#000000',
  },
  {
    name: 'dark-high-contrast',
    bgCanvas: '#000000',
    bgSurface: '#000000',
    bgSubtle: '#111111',
    textPrimary: '#ffffff',
    textSecondary: '#f8fafc',
    accentPrimary: '#ffff00',
    accentPrimaryHover: '#fde047',
    accentText: '#000000',
    statusSuccessBg: '#064e3b',
    statusSuccessText: '#ffffff',
    statusWarnBg: '#713f12',
    statusWarnText: '#ffffff',
    statusErrorBg: '#7f1d1d',
    statusErrorText: '#ffffff',
  },
];

function linearizeChannel(channelByte: number): number {
  const srgb = channelByte / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const normalized = hex.replace('#', '');
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return (
    0.2126 * linearizeChannel(r) +
    0.7152 * linearizeChannel(g) +
    0.0722 * linearizeChannel(b)
  );
}

export function computeContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
