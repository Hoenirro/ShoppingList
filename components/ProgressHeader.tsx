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
      <View>
        <View style={styles.summary}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={[styles.headerTitle, { color: theme.text }]}>{listName}</Text>
            <Text style={[styles.headerSub, { color: theme.headerText }]}>
              {checkedCount} / {totalItems} · ${totalSoFar.toFixed(2)}
            </Text>
          </View>
          <View style={[styles.switch, { backgroundColor: theme.chip }]}>
            {['List', 'Grid'].map((label, index) => {
              const selected = grid === (index === 1);
              return (
                <TouchableOpacity key={label} accessibilityRole="button"
                  accessibilityLabel={`${label} view`} accessibilityState={{ selected }}
                  onPress={() => onLayoutChange(index === 1)}
                  style={[styles.choice, selected && { backgroundColor: theme.accent }]}>
                  <Text style={[styles.smallBtnText, { color: selected ? theme.accentText : theme.chipText }]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: theme.chip }]}>
          <View style={[styles.progressFill, {
            backgroundColor: theme.success,
            width: `${progress * 100}%` as any,
          }]} />
        </View>
      </View>
      <View style={styles.headerBtns}>
        <TouchableOpacity
          style={[styles.smallBtn, { backgroundColor: theme.chip }]}
          onPress={onAddPress}
        >
          <Text style={[styles.smallBtnText, { color: theme.accent }]}>+ Add</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.smallBtn, { backgroundColor: theme.success }]}
          disabled={pending}
          onPress={onDonePress}
        >
          <Text style={[styles.smallBtnText, { color: theme.successText }]}>{pending ? 'Checking…' : editingPrice ? 'Save price' : 'Done ✓'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: { padding: 14, borderBottomWidth: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  switch: { flexDirection: 'row', padding: 3, borderRadius: 12 },
  choice: { borderRadius: 9, minWidth: 48, minHeight: 40, paddingHorizontal: 9, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700', marginBottom: 2 },
  headerSub: { fontSize: 14 },
  progressTrack: { height: 5, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: 5, borderRadius: 3 },
  headerBtns: { flexDirection: 'row', gap: 8, marginTop: 10 },
  smallBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  smallBtnText: { fontSize: 14, fontWeight: '700' },
});
