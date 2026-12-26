import { QuantityControl } from './QuantityControl';
import { linePrice, rateLabel, type Quantity } from '../utils/quantity';
import type { Purchase } from '../types';
// components/ShoppingListRow.tsx
import React, { memo } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, Animated, StyleSheet
} from 'react-native';
import { ProductThumbnail } from './ProductThumbnail';
import { brandLabel } from '../utils/brands';
import type { MasterItem, ShoppingListItem } from '../types';
import type { AppTheme, makeCommonStyles } from '../theme/theme';

interface ShoppingListRowProps {
  item: ShoppingListItem;
  grid: boolean;
  isChecked: boolean;
  isPending: boolean;
  pendingProgress: Animated.Value | undefined;
  price: number;
  purchase?: Purchase;
  onQuantityChange: (change: Quantity | 1 | -1, total?: number) => void;
  isEditing: boolean;
  editingValue: string;
  showDivider: boolean;
  checkedCount: number;
  theme: AppTheme;
  c: ReturnType<typeof makeCommonStyles>;
  onToggleCheck: () => void;
  onPriceTap: () => void;
  onPriceChange: (v: string) => void;
  onPriceCommit: () => void;
  onEditItem: () => void;
  isMoving?: boolean;
  moveAnim?: Animated.Value;
  onBrandTap: () => void;
  masterItem?: MasterItem;
}

export const ShoppingListRow = memo(({
  item, grid,
  isChecked,
  isPending,
  pendingProgress,
  price,
  isEditing,
  editingValue,
  showDivider,
  checkedCount,
  theme,
  c,
  onToggleCheck,
  purchase, onQuantityChange,
  onPriceTap,
  onPriceChange,
  onPriceCommit,
  onEditItem,
  isMoving,
  moveAnim,
  onBrandTap,
  masterItem,
}: ShoppingListRowProps) => {
  const animatedStyle = moveAnim ? {
    transform: [{
      translateY: moveAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [isChecked ? -10 : 10, 0],
      }),
    }],
    opacity: moveAnim.interpolate({
      inputRange: [0, 0.3, 0.7, 1],
      outputRange: [0.35, 0.6, 0.9, 1],
    }),
  } : {};

  const showRate = isEditing || purchase?.total != null ||
    ((purchase?.quantity ?? item.requested)?.value ?? 1) !== 1 || (item.priceUnit ?? 'pc') !== 'pc' ||
    linePrice(item, purchase) == null;
  const hasMultipleBrands = (masterItem?.variants.length ?? 0) > 1;
  const thumbnail = (
    <ProductThumbnail name={item.name} category={item.category} imageUri={item.imageUri}
      onEdit={masterItem ? onEditItem : undefined} />
  );
  const checkbox = (
    <TouchableOpacity style={styles.checkBtnWrap} onPress={onToggleCheck} activeOpacity={0.7}
      accessibilityRole="checkbox" accessibilityState={{ checked: isChecked, busy: isPending }}
      accessibilityLabel={isPending ? `Undo checking ${item.name}` : item.name}>
      <View style={[styles.checkBtn, grid && styles.gridCheck, {
        backgroundColor: isChecked || isPending ? theme.success : 'transparent',
        borderColor: isChecked || isPending ? theme.success : theme.textSubtle,
      }]}>
        {(isPending || isChecked) && (
          <Text allowFontScaling={false} style={[styles.checkMark, { color: theme.successText }]}>{isPending ? '↶' : '✓'}</Text>
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <>
      {showDivider && (
        <View style={[styles.sectionDivider, { borderColor: theme.divider }]}>
          <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
          <Text style={[styles.dividerLabel, { color: theme.textSubtle, backgroundColor: theme.bg }]}>
            Done ({checkedCount})
          </Text>
          <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
        </View>
      )}
      <Animated.View style={[
        c.card, grid && styles.gridCard,
        isChecked && { backgroundColor: theme.chip, borderColor: 'transparent' },
        isPending && { borderColor: theme.success, backgroundColor: theme.surface },
        isMoving && animatedStyle,
      ]}>
        <View style={grid ? styles.gridContent : styles.itemRow}>
          {grid ? (
            <View style={styles.gridTop}>{thumbnail}{checkbox}</View>
          ) : thumbnail}
          <View style={grid ? styles.gridDetails : styles.listDetails}>
            <Text style={[styles.itemName, grid && styles.gridName, { color: isChecked ? theme.textMuted : theme.text },
              isChecked && styles.strikethrough]}>
              {item.name}
            </Text>
            {isPending && pendingProgress ? (
              <TouchableOpacity onPress={onToggleCheck} accessibilityLabel={`Undo checking ${item.name}`}
                style={styles.undo}>
                <Text style={{ fontWeight: '700', color: theme.text }}>Tap to undo</Text>
                <View style={[styles.timer, { backgroundColor: theme.border }]}>
                  <Animated.View style={{ height: 4, borderRadius: 2, backgroundColor: theme.success,
                    width: pendingProgress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '0%'] }) }} />
                </View>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.brandControl, grid && styles.gridBrand]}
                accessibilityRole="button"
                accessibilityLabel={`${hasMultipleBrands ? 'Change' : 'Edit'} brand of ${item.name}, ${brandLabel(item.brand)}`}
                disabled={!masterItem}
                onPress={hasMultipleBrands ? onBrandTap : onEditItem}
              >
                <Text numberOfLines={grid ? 1 : 2} style={[styles.itemBrand, { color: theme.textMuted }]}>
                  {brandLabel(item.brand)}
                </Text>
                {masterItem && (
                  <Text style={{ color: theme.accent, fontWeight: '700' }}>{hasMultipleBrands ? '▾' : '✎'}</Text>
                )}
              </TouchableOpacity>
            )}
            <View pointerEvents={isPending ? 'none' : 'auto'} style={isPending && { opacity: 0.45 }}>
              <QuantityControl item={item} shopping purchase={purchase} onChange={onQuantityChange} />
            </View>
            <View style={grid && styles.gridFooter}>
              {showRate && <Text style={{ marginTop: 5, color: theme.textMuted, fontSize: 13 }}>
                {isEditing ? 'Item total' : purchase?.total != null ? 'Fixed total' : rateLabel(item.lastPrice, item.priceUnit)}
              </Text>}
              {isEditing ? (
                <TextInput
                  accessibilityLabel={`Price of ${item.name}`}
                  style={[styles.priceInput, { color: theme.accent, borderColor: theme.accent, backgroundColor: theme.inputBg }]}
                  value={editingValue}
                  onChangeText={onPriceChange}
                  keyboardType="decimal-pad"
                  autoFocus
                  selectTextOnFocus
                  onBlur={onPriceCommit}
                  submitBehavior="blurAndSubmit"
                />
              ) : (
                <TouchableOpacity accessibilityRole="button"
                  accessibilityLabel={`Edit price of ${item.name}, ${price.toFixed(2)}`}
                  onPress={onPriceTap}
                  style={[styles.priceChip, grid ? styles.gridPrice : { backgroundColor: isChecked ? theme.surface : theme.chip }]}>
                  <Text style={[styles.priceChipText, grid && styles.gridPriceText, { color: theme.text }]}>
                    {linePrice(item, purchase) == null ? 'Set total' : '$' + price.toFixed(2)}
                  </Text>
                  <Text style={[styles.priceEditHint, { color: theme.accent }, grid && {
                    backgroundColor: isChecked ? theme.surface : theme.chip, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3,
                  }]}>✎</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
          {!grid && checkbox}
        </View>
      </Animated.View>
    </>
  );
});

const styles = StyleSheet.create({
  sectionDivider: {
    flexDirection: 'row', alignItems: 'center', marginVertical: 8, gap: 8,
  },
  dividerLine: { flex: 1, height: 1 },
  dividerLabel: {
    fontSize: 13, fontWeight: '700', letterSpacing: 0.6,
    textTransform: 'uppercase', paddingHorizontal: 6,
  },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  listDetails: { flex: 1 },
  gridCard: { padding: 12, paddingBottom: 6, borderRadius: 18, flexGrow: 1 },
  gridContent: { flexGrow: 1 },
  gridTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  gridDetails: { flexGrow: 1 },
  gridName: { fontSize: 17, fontWeight: '700', flexGrow: 1 },
  gridCheck: { width: 32, height: 32, borderRadius: 12 },
  gridBrand: { justifyContent: 'space-between' },
  gridFooter: { paddingTop: 3 },
  gridPrice: { width: '100%', paddingHorizontal: 0, minHeight: 40, justifyContent: 'space-between' },
  gridPriceText: { flexShrink: 1, fontSize: 18, fontVariant: ['tabular-nums'] },
  checkMark: { fontSize: 20, fontWeight: '700' },
  brandControl: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 },
  undo: { minHeight: 32, justifyContent: 'center', marginBottom: 3 },
  timer: { height: 4, marginTop: 4, borderRadius: 2 },
  itemName: { fontSize: 16, fontWeight: '600', marginBottom: 2 },
  strikethrough: { textDecorationLine: 'line-through' },
  itemBrand: { flexShrink: 1, fontSize: 14, fontWeight: '500' },
  priceChip: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
    gap: 5, paddingHorizontal: 9, minHeight: 36, maxWidth: '100%', borderRadius: 8,
  },

  priceChipText: { flexShrink: 1, fontSize: 16, fontWeight: '700' },
  priceEditHint: { fontSize: 13 },
  priceInput: {
    fontSize: 15, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 8, borderWidth: 1.5, minWidth: 80,
  },
  checkBtnWrap: {
    width: 48, height: 48,
    justifyContent: 'center', alignItems: 'center',
  },
  checkBtn: {
    width: 38, height: 38, borderRadius: 19, borderWidth: 2,
    justifyContent: 'center', alignItems: 'center',
  },
});
