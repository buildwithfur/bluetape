import { Platform } from 'react-native';

/**
 * Native translation of DESIGN.md.
 *
 * Tokens are fixed by the design spec; do not add one-off colors in screens.
 * Satoshi is the brand face, but the repo has no font binaries, so native
 * falls back to the platform grotesque. Local-language text uses the platform
 * Noto Sans Myanmar build; JetBrains Mono falls back to the platform mono.
 */
export const colors = {
  background: '#F5F2EB',
  backgroundAlt: '#F0ECE4',
  surface: '#FBF8F2',
  surfaceHover: '#F8F4EE',
  surfaceActive: '#F2EDE5',
  surfaceFloating: '#FFFFFF',

  borderSubtle: '#ECE5D9',
  border: '#E2DACD',
  borderStrong: '#D5CBB9',

  ink: '#0A2950',
  ink700: '#173C68',
  textPrimary: '#171A20',
  textSecondary: '#5A5660',
  textTertiary: '#756A58',
  textDisabled: '#C9C0AE',
  textOnAccent: '#FFFFFF',

  accent: '#E3751B',
  accentText: '#A34B0B',
  accentHover: '#CC6412',
  accentSoft: '#F7C99D',
  accentBg: '#FFF7EF',

  navy900: '#06182E',
  navy800: '#0A2950',
  navy700: '#173C68',
  navy600: '#29517E',
  navy500: '#476C99',
  navy400: '#7191B4',
  navy300: '#A7BED6',
  navy200: '#D5E3EF',
  navy100: '#EEF5FA',

  orange900: '#8E4308',
  orange800: '#B7560F',
  orange700: '#CC6412',
  orange600: '#E3751B',
  orange500: '#F08D39',
  orange400: '#F5A55C',
  orange300: '#F8C38F',
  orange200: '#FBE1CA',
  orange100: '#FEF5EC',

  successBg: '#EEF8F2',
  successText: '#2A6B43',
  successAccent: '#52B46B',
  warningBg: '#FFF7E9',
  warningText: '#996100',
  warningAccent: '#E6A325',
  errorBg: '#FCEEEE',
  errorText: '#B63D3D',
  errorAccent: '#DF5A5A',
  infoBg: '#EEF5FD',
  infoText: '#2A609D',
  infoAccent: '#4A89DD',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  page: 22,
  gutter: 16,
} as const;

export const radius = {
  xs: 8,
  sm: 12,
  md: 20,
  lg: 28,
  full: 9999,
} as const;

const systemSans = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default: 'System',
});

export const fonts = {
  sans: systemSans,
  sansMedium: systemSans,
  sansSemiBold: systemSans,
  display: systemSans,
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  /** Local-language note names. Existing names were authored in Burmese. */
  local: Platform.select({
    ios: 'Myanmar Sangam MN',
    android: 'Noto Sans Myanmar',
    default: systemSans,
  }),
} as const;

/** Native type scale from docs/design/native-flows.md. */
export const type = {
  largeTitle: {
    fontFamily: fonts.display,
    fontSize: 34,
    fontWeight: '600' as const,
    letterSpacing: -1.0,
    lineHeight: 38,
    color: colors.ink,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600' as const,
    letterSpacing: -0.5,
    lineHeight: 29,
    color: colors.ink,
  },
  section: {
    fontFamily: fonts.sansMedium,
    fontSize: 11,
    fontWeight: '500' as const,
    letterSpacing: 1.3,
    color: colors.textTertiary,
    textTransform: 'uppercase' as const,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 23,
    color: colors.textPrimary,
  },
  rowTitle: {
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 20,
    color: colors.ink,
  },
  rowTitleDone: {
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 20,
    color: colors.textTertiary,
    textDecorationLine: 'line-through' as const,
  },
  meta: {
    fontFamily: fonts.mono,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textTertiary,
  },
  button: {
    fontFamily: fonts.sansMedium,
    fontSize: 15,
    fontWeight: '500' as const,
    lineHeight: 20,
  },
  tab: {
    fontFamily: fonts.sansMedium,
    fontSize: 10.5,
    fontWeight: '500' as const,
    letterSpacing: 0.6,
    textTransform: 'uppercase' as const,
  },
} as const;

export const hairline = Platform.select({ ios: 0.5, default: 1 });
