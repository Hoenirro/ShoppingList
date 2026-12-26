import React from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import {
  type AppTheme, type CustomColors, colorChoices, customTheme,
  makeCommonStyles, makeShadow, screenBackground, THEMES,
} from '../theme/theme';

const fields = [
  { key: 'background', label: 'Background' },
  { key: 'header', label: 'Top gradient' },
  { key: 'accent', label: 'Buttons & highlights' },
] as const;

export default function ThemeScreen() {
  const { theme, themeId, setThemeId, colors } = useTheme();
  const c = makeCommonStyles(theme);
  const custom = customTheme(colors);
  const editing = themeId === 'custom';
  const select = (id: string, next = colors) => {
    setThemeId(id, next).catch(() => {
      Alert.alert('Could not save theme', 'Your changes may be lost when you close the app. Tap the theme to try again.');
    });
  };

  return (
    <View style={c.screen}>
      <StatusBar barStyle={theme.statusBarStyle} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[c.sectionTitle, { marginHorizontal: 20, marginTop: 20, color: theme.text }]}>
          Choose a theme
        </Text>

        <View style={styles.grid}>
          {THEMES.map(t => (
            <ThemeCard
              key={t.id}
              t={t}
              selected={t.id === themeId}
              onSelect={() => select(t.id)}
            />
          ))}
        </View>

        <View style={[styles.customPanel, { backgroundColor: theme.card, borderColor: editing ? theme.accent : 'transparent' }, makeShadow(theme)]}>
          <TouchableOpacity accessibilityRole="radio" accessibilityState={{ checked: editing }}
            accessibilityLabel="Custom theme" onPress={() => select('custom')} style={styles.customTitle}>
            <View style={styles.colors}>
              {[custom.headerBg, custom.bg, custom.accent].map((color, index) => (
                <View key={index} style={[styles.dot, { backgroundColor: color, borderColor: theme.card }]} />
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.themeName, { color: theme.text }]}>Custom</Text>
              <Text style={[styles.themeType, { color: theme.textMuted }]}>
                {editing ? 'Changes save automatically' : 'Choose three colors'}
              </Text>
            </View>
            {editing ? (
              <View style={[styles.selectedBadge, { backgroundColor: theme.accent }]}>
                <Text style={{ color: theme.accentText, fontWeight: '700' }}>✓</Text>
              </View>
            ) : <Text style={{ fontSize: 24, color: theme.text }}>›</Text>}
          </TouchableOpacity>
          {editing && fields.map(({ key, label }) => (
            <ColorRow key={key} field={key} label={label} selected={colors[key]}
              onChange={value => select('custom', { ...colors, [key]: value })} />
          ))}
        </View>

        {/* Preview panel */}
        <View style={[styles.previewContainer, { backgroundColor: theme.surface }, c.panelBorder]}>
          <Text style={[styles.previewLabel, { color: theme.textMuted }]}>PREVIEW</Text>

          {/* Simulated list item */}
          <View style={[styles.previewItem, c.panelBorder, { backgroundColor: theme.card, ...makeShadow(theme, 'sm') }]}>
            <View style={[styles.previewThumb, { backgroundColor: theme.chip }]}>
              <Text style={{ fontSize: 20 }}>🛒</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.previewItemName, { color: theme.text }]}>Organic Milk</Text>
              <Text style={[styles.previewItemSub, { color: theme.textMuted }]}>Organic Valley · Last: $4.99</Text>
            </View>
            <View style={[styles.previewCheck, { backgroundColor: theme.success }]}>
              <Text style={{ color: theme.successText, fontWeight: '700', fontSize: 13 }}>✓</Text>
            </View>
          </View>

          {/* Simulated chips */}
          <View style={styles.previewChips}>
            {['All', 'Dairy', 'Produce'].map((label, i) => (
              <View
                key={label}
                style={[
                  styles.previewChip,
                  i === 0
                    ? { backgroundColor: theme.chipSelected }
                    : { backgroundColor: theme.chip },
                ]}
              >
                <Text style={{ fontSize: 12, fontWeight: '600', color: i === 0 ? theme.chipSelectedText : theme.chipText }}>
                  {label}
                </Text>
              </View>
            ))}
          </View>

          {/* Simulated button */}
          <View style={[c.primaryButton, { marginTop: 12 }]}>
            <Text style={c.primaryButtonText}>Start Shopping</Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function ColorRow({ field, label, selected, onChange }: {
  field: keyof CustomColors;
  label: string;
  selected: string;
  onChange: (color: string) => void;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.field}>
      <View style={styles.fieldLabel}>
        <Text style={{ color: theme.text, fontWeight: '600' }}>{label}</Text>
        <Text style={{ color: theme.textMuted }}>{selected}</Text>
      </View>
      <View style={styles.palette}>
        {colorChoices(field, theme.dark).map(({ name, color }) => (
          <TouchableOpacity key={name} accessibilityRole="radio" accessibilityLabel={label + ', ' + name}
            accessibilityState={{ checked: name === selected }} onPress={() => onChange(name)}
            style={styles.swatchButton}>
            <View style={[styles.ring, { borderColor: name === selected ? theme.text : 'transparent' }]}>
              <View style={[styles.swatch, { backgroundColor: color, borderColor: theme.border }]} />
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

function ThemeCard({ t, selected, onSelect }: { t: AppTheme; selected: boolean; onSelect: () => void }) {
  return (
    <TouchableOpacity
      style={[
        styles.card,
        { backgroundColor: t.card, borderColor: selected ? t.accent : 'transparent' },
        selected && { ...makeShadow(t, 'md') },
      ]}
      onPress={onSelect}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={t.name + (t.dark ? ', dark theme' : ', light theme')}
      activeOpacity={0.8}
    >
      <View style={[screenBackground(t), styles.sample]}>
        <View style={[styles.sampleCard, { backgroundColor: t.card }, makeShadow(t)]}>
          <Text allowFontScaling={false} style={styles.emoji}>{t.emoji}</Text>
          <View style={styles.sampleLines}>
            <View style={[styles.sampleLine, { backgroundColor: t.text }]} />
            <View style={[styles.sampleLine, { backgroundColor: t.success, width: '60%' }]} />
          </View>
          <View style={[styles.sampleAction, { backgroundColor: t.accent }]}>
            <Text allowFontScaling={false} style={{ color: t.accentText, fontWeight: '700' }}>+</Text>
          </View>
        </View>
      </View>

      <View style={styles.cardBody}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.themeName, { color: t.text }]}>{t.name}</Text>
          <Text style={[styles.themeType, { color: t.textMuted }]}>{t.dark ? 'Dark' : 'Light'}</Text>
        </View>
        {selected && (
          <View style={[styles.selectedBadge, { backgroundColor: t.accent }]}>
            <Text allowFontScaling={false} style={{ color: t.accentText, fontSize: 13, fontWeight: '700' }}>✓</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 40,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    gap: 12,
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 4,
  },
  card: {
    flexBasis: '46%',
    flexGrow: 1,
    borderRadius: 16,
    borderWidth: 2,
    overflow: 'hidden',
  },
  sample: {
    flex: 0,
    height: 76,
    paddingHorizontal: 10,
    paddingTop: 22,
  },
  sampleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 9,
    borderRadius: 10,
  },
  sampleLines: { flex: 1, gap: 6 },
  sampleLine: { height: 4, borderRadius: 2 },
  sampleAction: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 12,
  },
  emoji: { fontSize: 20 },
  themeName: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  themeType: {
    fontSize: 12,
    fontWeight: '500',
  },
  selectedBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  customPanel: { marginHorizontal: 14, borderRadius: 16, borderWidth: 2, paddingHorizontal: 12, marginBottom: 18 },
  customTitle: { minHeight: 72, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  colors: { flexDirection: 'row', paddingLeft: 8 },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, marginLeft: -8 },
  field: { marginBottom: 12 },
  fieldLabel: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, marginBottom: 3 },
  palette: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
  swatchButton: { flex: 1, minWidth: 42, height: 48, alignItems: 'center', justifyContent: 'center' },
  ring: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  swatch: { width: 30, height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth },
  previewContainer: {
    marginHorizontal: 14,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
  },
  previewLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 14,
  },
  previewItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  previewThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    marginRight: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewItemName: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  previewItemSub: {
    fontSize: 12,
  },
  previewCheck: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  previewChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
  },
});
