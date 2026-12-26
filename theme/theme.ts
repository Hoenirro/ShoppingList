// theme/theme.ts

export interface AppTheme {
  id: string;
  name: string;
  emoji: string;
  dark: boolean;

  // Backgrounds
  bg: string;
  gradient: string;
  surface: string;
  card: string;
  elevated: string;

  // Text
  text: string;
  textMuted: string;
  textSubtle: string;

  // Accent
  accent: string;
  accentText: string; // text on top of accent color

  // Semantic
  success: string;
  successText: string;
  danger: string;
  warning: string;

  // Borders & Dividers
  border: string;
  divider: string;

  // UI Components
  inputBg: string;
  inputBorder: string;
  placeholder: string;
  chip: string;
  chipSelected: string;
  chipText: string;
  chipSelectedText: string;

  // Nav / Header
  headerBg: string;
  headerText: string;
  headerTint: string;

  // Status bar
  statusBarStyle: 'light-content' | 'dark-content';
}

const LOGO_RED = '#D91233';
const CHERRY = '#78122F';

const signature: AppTheme = {
  id: 'signature',
  name: 'Signature',
  emoji: '🛒',
  dark: true,
  bg: '#000000',
  gradient: `linear-gradient(180deg, ${LOGO_RED} 0%, #940C28 8%, #400916 20%, #100306 32%, #000000 44%)`,
  surface: '#151718',
  card: '#1E2022',
  elevated: '#292C2E',
  text: '#FFFFFF',
  textMuted: '#D2D7D5',
  textSubtle: '#B7BFBD',
  accent: '#77EE90',
  accentText: '#082311',
  success: '#57E980',
  successText: '#082311',
  danger: '#FF8898',
  warning: '#FFD373',
  border: '#484E50',
  divider: '#323738',
  inputBg: '#282B2E',
  inputBorder: '#555D5F',
  placeholder: '#B9C2BF',
  chip: '#303535',
  chipSelected: '#77EE90',
  chipText: '#E3F9E9',
  chipSelectedText: '#082311',
  headerBg: LOGO_RED,
  headerText: '#FFFFFF',
  headerTint: '#FFFFFF',
  statusBarStyle: 'light-content',
};

const blackCherry: AppTheme = {
  id: 'black-cherry',
  name: 'Black Cherry',
  emoji: '🍒',
  dark: true,
  bg: '#060405',
  gradient: `linear-gradient(180deg, ${CHERRY} 0%, #4A0E20 7%, #220911 15%, #060405 29%)`,
  surface: '#191416',
  card: '#251E21',
  elevated: '#32282B',
  text: '#FFFAF3',
  textMuted: '#E0D0CB',
  textSubtle: '#C9B6B1',
  accent: '#FFD479',
  accentText: '#211606',
  success: '#84E2A6',
  successText: '#0F2117',
  danger: '#FF90A6',
  warning: '#FFB17A',
  border: '#554349',
  divider: '#3E3035',
  inputBg: '#30262B',
  inputBorder: '#69555D',
  placeholder: '#CDBAB5',
  chip: '#3B2D32',
  chipSelected: '#FFD479',
  chipText: '#FFEDD5',
  chipSelectedText: '#211606',
  headerBg: CHERRY,
  headerText: '#FFF8EE',
  headerTint: '#FFE2AA',
  statusBarStyle: 'light-content',
};

const blush: AppTheme = {
  id: 'blush',
  name: 'Blush',
  emoji: '🍓',
  dark: false,
  bg: '#FAF6F6',
  gradient: 'linear-gradient(180deg, #FF9FAE 0%, #FFCBD2 10%, #FFE7E9 21%, #FAF6F6 40%)',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  elevated: '#FFF9F9',
  text: '#291C22',
  textMuted: '#58494F',
  textSubtle: '#6B575F',
  accent: '#00653F',
  accentText: '#FFFFFF',
  success: '#00704A',
  successText: '#FFFFFF',
  danger: '#A81535',
  warning: '#9D5200',
  border: '#D7C9CD',
  divider: '#ECE2E4',
  inputBg: '#FFF9FA',
  inputBorder: '#CAB9C0',
  placeholder: '#755F68',
  chip: '#F4E9EC',
  chipSelected: '#00653F',
  chipText: '#47363E',
  chipSelectedText: '#FFFFFF',
  headerBg: '#FF9FAE',
  headerText: '#291C22',
  headerTint: '#291C22',
  statusBarStyle: 'dark-content',
};

const honey: AppTheme = {
  ...blush,
  id: 'honey',
  name: 'Honey',
  emoji: '🍯',
  bg: '#FBF7ED',
  gradient: 'linear-gradient(180deg, #FFD171 0%, #FFE2A4 7%, #FFF0CF 16%, #FBF7ED 33%)',
  surface: '#FFFCF5',
  elevated: '#FFFAF0',
  text: '#2B201B',
  textMuted: '#584B40',
  textSubtle: '#705D4C',
  accent: '#8F2043',
  border: '#D8CBB5',
  divider: '#EEE5D4',
  inputBg: '#FFFDF7',
  inputBorder: '#CCBCA2',
  placeholder: '#73624F',
  chip: '#F5ECDB',
  chipSelected: '#8F2043',
  chipText: '#483B2E',
  headerBg: '#FFD171',
  headerText: '#2B201B',
  headerTint: '#642239',
};

export const THEMES = [signature, blackCherry, blush, honey];
export const DEFAULT_THEME_ID = signature.id;

// Each backdrop supplies the neutral surfaces and readable text for its brightness.
const backgrounds = {
  Black: signature,
  Navy: { ...signature, bg: '#0A1527', surface: '#122038', card: '#192941', chip: '#25364E', inputBg: '#202E42' },
  Plum: { ...blackCherry, bg: '#210F23', surface: '#29162D', card: '#302037', chip: '#402B42', inputBg: '#38243A' },
  Pearl: blush,
  Cream: honey,
  Mist: { ...blush, bg: '#E3F3F1', chip: '#E4F2F2', inputBg: '#F8FDFC', inputBorder: '#B3CDCB', divider: '#DDEAE8' },
};

// Pair each hue with a softer header and deeper action color on light backgrounds.
const hues = {
  Ruby:   { darkTop: LOGO_RED,   lightTop: '#FF9FAE', darkAction: '#FFA3AB', lightAction: '#AB173E' },
  Gold:   { darkTop: '#864607', lightTop: '#FFD171', darkAction: '#FFD479', lightAction: '#844400' },
  Green:  { darkTop: '#056147', lightTop: '#94E4B6', darkAction: '#77EE90', lightAction: '#00653F' },
  Blue:   { darkTop: '#164FA2', lightTop: '#9BCBFF', darkAction: '#8DCBFF', lightAction: '#1655A5' },
  Violet: { darkTop: '#6837A2', lightTop: '#C9AEFF', darkAction: '#D4B1FF', lightAction: '#64359D' },
  Rose:   { darkTop: '#9D245F', lightTop: '#FFB2D7', darkAction: '#FFA4D3', lightAction: '#95245D' },
};

export type CustomColors = {
  background: keyof typeof backgrounds;
  header: keyof typeof hues;
  accent: keyof typeof hues;
};

export const DEFAULT_COLORS: CustomColors = { background: 'Navy', header: 'Blue', accent: 'Gold' };

export function readColors(saved: string | null): CustomColors {
  if (saved) {
    try {
      const { background, header, accent } = JSON.parse(saved);
      if (Object.keys(backgrounds).includes(background) && Object.keys(hues).includes(header)
          && Object.keys(hues).includes(accent)) return { background, header, accent };
    } catch { /* An invalid preference should not prevent the app from opening. */ }
  }
  return DEFAULT_COLORS;
}

export function colorChoices(field: keyof CustomColors, dark: boolean) {
  if (field === 'background') return Object.entries(backgrounds).map(([name, t]) => ({ name, color: t.bg }));
  const key = field === 'header' ? (dark ? 'darkTop' : 'lightTop') : (dark ? 'darkAction' : 'lightAction');
  return Object.entries(hues).map(([name, hue]) => ({ name, color: hue[key] }));
}

export function customTheme(colors: CustomColors): AppTheme {
  const base = backgrounds[colors.background];
  const headerBg = hues[colors.header][base.dark ? 'darkTop' : 'lightTop'];
  const accent = hues[colors.accent][base.dark ? 'darkAction' : 'lightAction'];
  return {
    ...base, id: 'custom', name: 'Custom', emoji: '🎨',
    headerBg, headerText: base.text, headerTint: base.text,
    accent, chipSelected: accent,
    gradient: `linear-gradient(180deg, ${headerBg} 0%, ${base.bg} 36%)`,
  };
}

// Shared shadow style factory
export const makeShadow = (theme: AppTheme, depth: 'sm' | 'md' | 'lg' = 'sm') => {
  const shadows = {
    sm: { shadowOpacity: 0.06, shadowRadius: 3, elevation: 2 },
    md: { shadowOpacity: 0.10, shadowRadius: 6, elevation: 4 },
    lg: { shadowOpacity: 0.18, shadowRadius: 12, elevation: 8 },
  };
  return {
    shadowColor: theme.dark ? '#000' : '#2D4A3E',
    shadowOffset: { width: 0, height: depth === 'sm' ? 1 : depth === 'md' ? 2 : 4 },
    ...shadows[depth],
  };
};

// Draw on a stationary native View, including on screens rooted in a ScrollView.
export const screenBackground = (t: AppTheme) => ({
  flex: 1,
  backgroundColor: t.bg,
  experimental_backgroundImage: t.gradient,
});

export const toolbarStyle = { backgroundColor: 'transparent', borderBottomWidth: 0 };

// Common reusable style fragments
export const makeCommonStyles = (t: AppTheme) => ({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  toolbar: toolbarStyle,
  panelBorder: { borderColor: 'transparent' },
  card: {
    backgroundColor: t.card,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    ...makeShadow(t, 'sm'),
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600' as const,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
    color: t.textSubtle,
    marginBottom: 10,
    marginTop: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: t.textMuted,
    marginBottom: 6,
  },
  input: {
    backgroundColor: t.inputBg,
    borderRadius: 10,
    padding: 13,
    fontSize: 15,
    color: t.text,
    borderWidth: 1,
    borderColor: t.inputBorder,
  },
  primaryButton: {
    backgroundColor: t.accent,
    padding: 15,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  primaryButtonText: {
    color: t.accentText,
    fontSize: 15,
    fontWeight: '700' as const,
  },
  dangerButton: {
    backgroundColor: t.danger,
    padding: 15,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  dangerButtonText: {
    color: t.accentText,
    fontSize: 15,
    fontWeight: '700' as const,
  },
  ghostButton: {
    backgroundColor: t.chip,
    padding: 15,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 0,
    borderColor: t.border,
  },
  ghostButtonText: {
    color: t.textMuted,
    fontSize: 15,
    fontWeight: '600' as const,
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: 10,
    marginRight: 12,
  },
  placeholder: {
    backgroundColor: t.chip,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  emptyContainer: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 17,
    fontWeight: '600' as const,
    color: t.textMuted,
    marginBottom: 6,
  },
  emptySubtext: {
    fontSize: 14,
    color: t.textSubtle,
    textAlign: 'center' as const,
  },
  chip: {
    backgroundColor: t.chip,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
  },
  chipSelected: {
    backgroundColor: t.chipSelected,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600' as const,
    color: t.chipText,
  },
  chipTextSelected: {
    color: t.chipSelectedText,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  modalCard: {
    backgroundColor: t.surface,
    borderRadius: 18,
    padding: 18,
    width: '88%' as const,
    maxWidth: 420,
    borderWidth: 0,
    borderColor: t.border,
    ...makeShadow(t, 'lg'),
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: t.text,
    marginBottom: 16,
    textAlign: 'center' as const,
  },
  divider: {
    height: 1,
    backgroundColor: t.divider,
    marginVertical: 10,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  spaceBetween: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: t.chip,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700' as const,
    color: t.textMuted,
  },
});
