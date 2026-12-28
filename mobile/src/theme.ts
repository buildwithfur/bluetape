import { Platform } from 'react-native';

/**
 * Bluetape design tokens. Colours, type and spacing are settled; do not add
 * one-off values in screens.
 *
 * Each font weight is its own font file, so styles pick a weight through
 * `fonts.*` and never set `fontWeight` (Android would fake or drop the weight).
 * The files are loaded in app/_layout.tsx.
 */
export const colors = {
  background: '#FFFFFF',
  backgroundAlt: '#F1F3F6',
  surface: '#FFFFFF',
  surfaceHover: '#F1F3F6',
  surfaceActive: '#E9ECF1',
  surfaceFloating: '#FFFFFF',

  borderSubtle: '#E3E6EC',
  border: '#E3E6EC',
  borderStrong: '#C5CBD6',
  /** Edges of inputs and empty check circles. */
  outline: '#8791A5',

  ink: '#0C1A30',
  ink700: '#0E4DB0',
  textPrimary: '#0C1A30',
  textSecondary: '#56617A',
  textTertiary: '#56617A',
  textDisabled: '#A9B1C1',
  textOnAccent: '#FFFFFF',

  accent: '#1565E0',
  accentText: '#0E4DB0',
  accentHover: '#0E4DB0',
  accentSoft: '#A9CBFA',
  accentBg: '#F1F3F6',
  /** Behind the open tab: `textSecondary` at 12%. */
  tabTint: '#56617A1F',
  /** Behind something that was just saved. */
  accentGlow: '#1565E02E',

  /** Tape colours: one per family member. Put ink text on yellow, coral and kraft. */
  tapeBlue: '#1565E0',
  tapeYellow: '#FFC933',
  tapeCoral: '#FF8466',
  tapeTeal: '#0B766C',
  kraft: '#D9B27C',
  /** A kraft strip that was just stuck down. */
  kraftSoft: '#F0D5AE',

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
  page: 20,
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
  sans: 'Figtree_400Regular',
  sansMedium: 'Figtree_500Medium',
  sansSemiBold: 'Figtree_600SemiBold',
  sansBold: 'Figtree_700Bold',
  display: 'FamiljenGrotesk_700Bold',
  displayMedium: 'FamiljenGrotesk_500Medium',
  /** Local-language note names. Existing names were authored in Burmese. */
  local: Platform.select({
    ios: 'Myanmar Sangam MN',
    android: 'Noto Sans Myanmar',
    default: systemSans,
  }),
} as const;

/** Native type scale. */
export const type = {
  largeTitle: {
    fontFamily: fonts.display,
    fontSize: 36,
    letterSpacing: -0.72,
    lineHeight: 40,
    color: colors.ink,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 24,
    letterSpacing: -0.3,
    lineHeight: 29,
    color: colors.ink,
  },
  section: {
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 25,
    color: colors.ink,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  rowTitle: {
    fontFamily: fonts.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  rowTitleDone: {
    fontFamily: fonts.sansMedium,
    fontSize: 16,
    lineHeight: 22,
    color: colors.textTertiary,
    textDecorationLine: 'line-through' as const,
  },
  meta: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 19,
    color: colors.textTertiary,
  },
  button: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 16,
    lineHeight: 22,
  },
  tab: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 17,
  },
} as const;

export const hairline = Platform.select({ ios: 0.5, default: 1 });
