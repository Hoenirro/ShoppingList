// components/ProgressHeader.tsx
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { toolbarStyle, type AppTheme } from '../theme/theme';

interface ProgressHeaderProps {
  listName: string;
  checkedCount: number;
  totalItems: number;
  totalSoFar: number;
  progress: number;
  theme: AppTheme;
  editingPrice: boolean;
  grid: boolean;
  onLayoutChange: (grid: boolean) => void;
  onAddPress: () => void;
  pending: boolean;
  onDonePress: () => void;
}

export const ProgressHeader = ({
  listName,
  checkedCount,
  totalItems,
  totalSoFar,
  progress,
  theme,
  editingPrice,
  grid, onLayoutChange, onAddPress,
  pending, onDonePress,
}: ProgressHeaderProps) => {
  return (
    <View style={[styles.header, toolbarStyle]}>
      <View style={styles.summary}>
        <View style={styles.name}>
          <Text numberOfLines={2} style={[styles.headerTitle, { color: theme.headerText }]}>{listName}</Text>
          <Text style={[styles.caption, { color: theme.headerText }]}>
            {checkedCount} of {totalItems} {totalItems === 1 ? 'item' : 'items'}
          </Text>
        </View>
        <View style={styles.cart}>
          <Text style={[styles.caption, { color: theme.headerText }]}>Cart total</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.total, { color: theme.headerText }]}>
            ${totalSoFar.toFixed(2)}
          </Text>
        </View>
      </View>
      <View style={[styles.progressTrack, { backgroundColor: theme.chip }]}
        accessible accessibilityRole="progressbar" accessibilityLabel="Items checked"
        accessibilityValue={{ min: 0, now: checkedCount, max: Math.max(totalItems, 1) }}>
        <View style={[styles.progressFill, { backgroundColor: theme.success, width: `${progress * 100}%` }]} />
      </View>
      <View style={styles.controls}>
        <View style={[styles.switch, { backgroundColor: theme.chip }]}>
          {['List', 'Grid'].map((label, index) => {
            const selected = grid === (index === 1);
            return (
              <TouchableOpacity key={label} accessibilityRole="button"
                accessibilityLabel={`${label} view`} accessibilityState={{ selected }}
                onPress={() => onLayoutChange(index === 1)}
                style={[styles.choice, selected && { backgroundColor: theme.card }]}>
                <Text style={[styles.btnText, { color: selected ? theme.accent : theme.textMuted }]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TouchableOpacity accessibilityRole="button" style={[styles.btn, { backgroundColor: theme.chip }]} onPress={onAddPress}>
          <Text style={[styles.btnText, { color: theme.text }]}>+ Add</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={pending} onPress={onDonePress}
          style={[styles.btn, { flexBasis: 90, backgroundColor: theme.success }]}>
          <Text style={[styles.btnText, { color: theme.successText }]}>
            {pending ? 'Checking…' : editingPrice ? 'Save price' : 'Done ✓'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  name: { flexGrow: 1, flexBasis: 120, gap: 2 },
  headerTitle: { fontSize: 20, letterSpacing: -0.35, fontWeight: '700' },
  caption: { fontSize: 14, fontWeight: '500' },
  cart: { alignItems: 'flex-end', maxWidth: '100%' },
  total: { fontSize: 24, letterSpacing: -0.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  progressTrack: { height: 6, borderRadius: 3, marginVertical: 12 },
  progressFill: { height: 6, borderRadius: 3 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 8 },
  switch: { flexDirection: 'row', padding: 3, borderRadius: 14 },
  choice: { borderRadius: 11, minWidth: 48, minHeight: 40, paddingHorizontal: 9, justifyContent: 'center', alignItems: 'center' },
  btn: { flexBasis: 74, flexGrow: 1, minHeight: 46, paddingHorizontal: 6, paddingVertical: 6, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
