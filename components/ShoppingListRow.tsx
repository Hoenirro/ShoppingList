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

  const missingPrice = linePrice(item, purchase) == null;
  const quantity = purchase?.quantity ?? item.requested;
  const showRate = missingPrice || (quantity?.value ?? 1) !== 1 || (item.priceUnit ?? 'pc') !== 'pc';
  const priceHint = purchase?.total != null ? 'Fixed total'
    : showRate ? rateLabel(item.lastPrice, item.priceUnit) : undefined;
  const hasMultipleBrands = (masterItem?.variants.length ?? 0) > 1;
  const thumbnail = (
    <ProductThumbnail name={item.name} category={item.category} imageUri={item.imageUri}
      onEdit={masterItem ? onEditItem : undefined} />
  );
  const checkbox = (
    <TouchableOpacity style={styles.checkBtnWrap} onPress={onToggleCheck} activeOpacity={0.7}
      accessibilityRole="checkbox" accessibilityState={{ checked: isChecked, busy: isPending }}
      accessibilityLabel={isPending ? `Undo checking ${item.name}` : item.name}>
      <View style={[styles.checkBtn, {
        backgroundColor: isChecked || isPending ? theme.success : 'transparent',
        borderColor: isChecked || isPending ? theme.success : theme.textMuted,
      }]}>
        {(isPending || isChecked) && (
          <Text allowFontScaling={false} style={[styles.checkMark, { color: theme.successText }]}>{isPending ? '↶' : '✓'}</Text>
        )}
      </View>
    </TouchableOpacity>
  );

  const description = (
    <View style={grid ? styles.gridDescription : styles.listDescription}>
      <Text style={[styles.itemName, { color: isChecked ? theme.textMuted : theme.text },
        isChecked && styles.strikethrough]}>
        {item.name}
      </Text>
      {isPending && pendingProgress ? (
        <TouchableOpacity onPress={onToggleCheck} accessibilityRole="button"
          accessibilityLabel={`Undo checking ${item.name}`} style={styles.undo}>
          <Text style={{ fontWeight: '700', color: theme.success }}>Tap to undo</Text>
          <View style={[styles.timer, { backgroundColor: theme.border }]}>
            <Animated.View style={{ height: 4, borderRadius: 2, backgroundColor: theme.success,
              width: pendingProgress.interpolate({ inputRange: [0, 1], outputRange: ['100%', '0%'] }) }} />
          </View>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity style={styles.brandControl} accessibilityRole="button"
          accessibilityLabel={`${hasMultipleBrands ? 'Change' : 'Edit'} brand of ${item.name}, ${brandLabel(item.brand)}`}
          disabled={!masterItem}
          onPress={hasMultipleBrands ? onBrandTap : onEditItem}>
          <Text numberOfLines={grid ? 1 : 2} style={[styles.itemBrand, { color: theme.textMuted }]}>
            {brandLabel(item.brand)}
          </Text>
          {masterItem && <Text style={{ color: theme.textMuted }}>{hasMultipleBrands ? '▾' : '✎'}</Text>}
        </TouchableOpacity>
      )}
    </View>
  );

  const quantityControl = (
    <View style={[!grid && styles.listQuantity, isPending && { opacity: 0.45 }]}
      pointerEvents={isPending ? 'none' : 'auto'}>
      <QuantityControl item={item} shopping compact={grid} purchase={purchase} onChange={onQuantityChange} />
    </View>
  );

  const priceControl = (
    <View style={[styles.priceBlock, !grid && styles.listPrice]}>
      {isEditing ? (
        <TextInput accessibilityLabel={`Item total for ${item.name}`} placeholder="Total" placeholderTextColor={theme.placeholder}
          style={[styles.priceInput, { color: theme.text, borderColor: theme.accent, backgroundColor: theme.inputBg }]}
          value={editingValue} onChangeText={onPriceChange} keyboardType="decimal-pad"
          autoFocus selectTextOnFocus onBlur={onPriceCommit} submitBehavior="blurAndSubmit" />
      ) : (
        <TouchableOpacity accessibilityRole="button"
          accessibilityLabel={`Edit price of ${item.name}, ${missingPrice ? 'no price' : price.toFixed(2)}`}
          onPress={onPriceTap} style={[styles.priceButton, !grid && styles.alignEnd]}>
          <View style={styles.priceLine}>
            <Text style={[styles.price, { color: missingPrice ? theme.accent : theme.text },
              missingPrice && { fontSize: 16 }]}>
              {missingPrice ? 'Set total' : '$' + price.toFixed(2)}
            </Text>
            <Text style={{ color: theme.textMuted, fontSize: 15 }}>✎</Text>
          </View>
          {!!priceHint && <Text style={[styles.hint, { color: theme.textMuted }]}>{priceHint}</Text>}
        </TouchableOpacity>
      )}
    </View>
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
        isChecked && { backgroundColor: theme.surface },
        isPending && { borderColor: theme.success },
        isMoving && animatedStyle,
      ]}>
        <View style={styles.topRow}>
          {thumbnail}
          {!grid && description}
          {checkbox}
        </View>
        {grid ? (
          <>
            {description}
            {priceControl}
            {quantityControl}
          </>
        ) : (
          <View style={styles.listFooter}>
            {quantityControl}
            {priceControl}
          </View>
        )}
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
  gridCard: { padding: 12, paddingHorizontal: 10, borderRadius: 20, flexGrow: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  gridDescription: { marginTop: 10, marginBottom: 2, flexGrow: 1 },
  listDescription: { flex: 1 },
  itemName: { fontSize: 17, fontWeight: '700', letterSpacing: -0.25 },
  strikethrough: { textDecorationLine: 'line-through' },
  itemBrand: { flexShrink: 1, fontSize: 14 },
  brandControl: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 6 },
  listFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 10, gap: 10 },
  listQuantity: { flexBasis: 154, flexGrow: 1, maxWidth: 216 },
  priceBlock: { minHeight: 46, justifyContent: 'center', marginBottom: 8 },
  listPrice: { flexGrow: 1, flexShrink: 1, marginBottom: 0, minWidth: 84, alignItems: 'flex-end' },
  priceButton: { justifyContent: 'center', minHeight: 46 },
  priceLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  alignEnd: { alignItems: 'flex-end' },
  price: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, fontVariant: ['tabular-nums'], flexShrink: 1 },
  hint: { fontSize: 13, fontVariant: ['tabular-nums'], marginTop: 1 },
  priceInput: { fontSize: 17, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 12, borderWidth: 1.5, width: '100%', minHeight: 46 },
  undo: { minHeight: 34, justifyContent: 'center' },
  timer: { height: 4, marginTop: 4, borderRadius: 2 },
  checkBtnWrap: { width: 48, height: 48, justifyContent: 'center', alignItems: 'center' },
  checkBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkMark: { fontSize: 20, fontWeight: '700' },
});
