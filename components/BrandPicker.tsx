import { rateAmount } from '../utils/quantity';
import React from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import type { MasterItem } from '../types';
import { brandLabel } from '../utils/brands';
import { getCategoryEmoji } from '../utils/categories';

interface Props {
  product: MasterItem;
  selectedIndex?: number;
  currentPrice?: number;
  onSelect: (index: number) => void;
  onEdit: () => void;
  onClose: () => void;
}

export function BrandPicker({ product, selectedIndex, currentPrice, onSelect, onEdit, onClose }: Props) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const adding = selectedIndex == null;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: theme.surface }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.caption, { color: theme.textMuted }]}>
                {adding ? 'Choose a brand to add' : 'Choose a brand'}
              </Text>
              <Text accessibilityRole="header" numberOfLines={2} style={[styles.title, { color: theme.text }]}>
                {product.name}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close brand picker"
              style={[styles.close, { backgroundColor: theme.chip }]}>
              <Text style={{ fontSize: 17, color: theme.text }}>✕</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.options}>
            {product.variants.map((variant, index) => {
              const selected = index === selectedIndex;
              const price = selected ? currentPrice ?? variant.defaultPrice : variant.defaultPrice;
              const label = brandLabel(variant.brand);
              const suffix = selected && currentPrice != null ? ' total' : '/' + (variant.priceUnit ?? 'pc');
              return (
                <TouchableOpacity key={index}
                  accessibilityRole={adding ? 'button' : 'radio'}
                  accessibilityState={adding ? undefined : { checked: selected }}
                  accessibilityLabel={`${adding ? 'Add ' : ''}${label}, $${price.toFixed(2)}`}
                  onPress={() => {
                    onClose();
                    if (!selected) onSelect(index);
                  }}
                  style={[styles.option, {
                    backgroundColor: selected ? theme.chip : theme.card,
                    borderColor: selected ? theme.accent : theme.border,
                  }]}>
                  {variant.imageUri ? (
                    <Image style={styles.picture} source={{ uri: variant.imageUri }} />
                  ) : (
                    <View style={[styles.picture, { backgroundColor: selected ? theme.card : theme.chip }]}>
                      <Text allowFontScaling={false} style={{ fontSize: 21 }}>{getCategoryEmoji(product.category)}</Text>
                    </View>
                  )}
                  <View style={styles.description}>
                    <Text style={[styles.brand, { color: theme.text }]}>{label}</Text>
                    <Text style={[styles.price, { color: theme.textMuted }]}>{rateAmount(price)}{suffix}</Text>
                  </View>
                  <View style={[styles.marker, { borderColor: selected || adding ? theme.accent : theme.border,
                    backgroundColor: selected ? theme.accent : 'transparent' }]}>
                    <Text allowFontScaling={false} style={{ color: selected ? theme.accentText : theme.accent, fontWeight: '700' }}>
                      {adding ? '+' : selected ? '✓' : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Edit product"
            onPress={() => { onClose(); onEdit(); }}
            style={[styles.edit, { borderTopColor: theme.divider }]}>
            <Text style={[styles.editLabel, { color: theme.accent }]}>✎  Edit product</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 18,
    justifyContent: 'center', alignItems: 'center',
  },
  sheet: { width: '100%', maxWidth: 440, maxHeight: '90%', borderRadius: 22, overflow: 'hidden' },
  header: { padding: 18, flexDirection: 'row', alignItems: 'center', gap: 12 },
  caption: { fontSize: 14, marginBottom: 3 },
  title: { fontSize: 21, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  options: { paddingHorizontal: 16, gap: 8, paddingBottom: 16 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 15, borderWidth: 1.5 },
  picture: { width: 42, height: 42, borderRadius: 11, justifyContent: 'center', alignItems: 'center' },
  description: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 3 },
  brand: { fontSize: 16, fontWeight: '600', maxWidth: '100%', flexGrow: 1, textAlignVertical: 'center' },
  price: { fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'] },
  marker: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  editLabel: { fontSize: 16, fontWeight: '600' },
  edit: { minHeight: 58, borderTopWidth: 1, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
});
