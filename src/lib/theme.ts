// Design tokens for Iron WorkForce — industrial steel-blue theme.
export const colors = {
  background: '#f4f6f8',
  surface: '#ffffff',
  primary: '#2456d6',
  primaryDark: '#1a3ea0',
  text: '#101828',
  muted: '#667085',
  border: '#e4e7ec',
  danger: '#d92d20',
  dangerSoft: '#fef3f2',
  success: '#12805c',
  successSoft: '#ecfdf3',
  warning: '#b54708',
  warningSoft: '#fffaeb',
  infoSoft: '#eff4ff',
  chip: '#f2f4f7',
  white: '#ffffff',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;
