import { brandBook, brandKey, cleanName, productKey } from '../utils/dictionary';
import { BrandCorrection } from '../components/BrandCorrection';
import { UnitButton } from '../components/QuantityControl';
import { averageRate, type Unit } from '../utils/quantity';
import { brandLabel } from '../utils/brands';
import { amount } from '../utils/trip';
// screens/EditMasterItemScreen.tsx
import React, { useMemo, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, Image,
  Alert, ScrollView, StatusBar, Modal,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-aware-scroll-view';
import { ShoppingListStorage } from '../utils/storage';
import { MasterItem, BrandVariant } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles } from '../theme/theme';
import { BUILT_IN_CATEGORIES, EMOJI_PALETTE, getCategoryEmoji } from '../utils/categories';

export default function EditMasterItemScreen({ route, navigation }: any) {
  const { itemId, returnTo, listId, initialName, mode, variantIndex } = route.params || {};
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  const isEditing = !!itemId;

  const [productName, setProductName] = useState<string>(initialName ?? '');
  const [category, setCategory] = useState<string | undefined>(undefined);
  const [preferredUnit, setPreferredUnit] = useState<Unit>('pc');
  const [priceUnit, setPriceUnit] = useState<Unit>('pc');
  const [variants, setVariants] = useState<BrandVariant[]>(() => {
    if (isEditing) return [];
    const now = Date.now();
    return [{
      brand: 'no-brand', defaultPrice: 0, averagePrice: 0, priceHistory: [],
      createdAt: now, updatedAt: now,
    }];
  });
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);
  const [showBrandForm, setShowBrandForm] = useState(false);
  const isNewBrand = selectedVariantIndex === variants.length;
  const [isSaving, setIsSaving] = useState(false);
  const [originalItem, setOriginalItem] = useState<MasterItem | null>(null);
  const [currentBrand, setCurrentBrand] = useState('');
  const [catalogBrands, setCatalogBrands] = useState<string[]>([]);
  const [keepSpelling, setKeepSpelling] = useState(false);
  const knownBrands = useMemo(() => brandBook([
    ...catalogBrands, ...variants.map(v => v.brand),
  ]), [catalogBrands, variants]);
  const suggested = knownBrands.resolve(currentBrand);
  const [currentPrice, setCurrentPrice] = useState('');
  const [currentImageUri, setCurrentImageUri] = useState('');

  // Category picker modal
  const [categoryModalVisible, setCategoryModalVisible] = useState(false);
  // Custom category sub-state
  const [customMode, setCustomMode] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customEmoji, setCustomEmoji] = useState('🛒');

  useEffect(() => {
    navigation.setOptions({ title: isEditing ? 'Edit Product' : 'Create Product' });
    loadItem();
  }, [itemId]);

  useEffect(() => {
    setKeepSpelling(false);
    if (variants.length > 0 && selectedVariantIndex < variants.length) {
      const v = variants[selectedVariantIndex];
      setCurrentBrand(v.brand === 'no-brand' ? '' : v.brand);
      setCurrentPrice(String(+v.defaultPrice.toFixed(6)));
      setPriceUnit(v.priceUnit ?? 'pc');
      setCurrentImageUri(v.imageUri || '');
    } else { setPriceUnit(preferredUnit); setCurrentBrand(''); setCurrentPrice(''); setCurrentImageUri(''); }
  }, [selectedVariantIndex, variants]);

  const loadItem = async () => {
    const items = await ShoppingListStorage.getAllMasterItems();
    setCatalogBrands(items.flatMap(p => p.variants.map(v => v.brand)));
    if (!isEditing) return;
    const item = items.find(i => i.id === itemId);
    if (item) {
      setOriginalItem(item);
      setProductName(item.name);
      setCategory(item.category);
      setPreferredUnit(item.preferredUnit ?? 'pc');
      setVariants(item.variants || []);
      setSelectedVariantIndex(item.variants[variantIndex] ? variantIndex : item.defaultVariantIndex || 0);
      setShowBrandForm(true);
    }
  };

  const withDraft = (): BrandVariant[] | undefined => {
    if (!showBrandForm || (isNewBrand && !currentBrand.trim() && !currentPrice && !currentImageUri)) return variants;
    const previous = variants[selectedVariantIndex];
    const price = previous && currentPrice === String(+previous.defaultPrice.toFixed(6))
      ? previous.defaultPrice : amount(currentPrice || '0');
    if (price == null) {
      Alert.alert('Invalid price', 'Enter zero or a positive price with up to two decimals.');
      return;
    }
    const brand = keepSpelling ? cleanName(currentBrand) : suggested;
    if (variants.some((v, i) => i !== selectedVariantIndex && brandKey(v.brand) === brandKey(brand))) {
      Alert.alert('Brand already exists', 'Choose the existing brand or enter another name.');
      return;
    }
    if (previous && (previous.priceUnit ?? 'pc') === priceUnit && previous.brand === brand && previous.defaultPrice === price &&
        (previous.imageUri ?? '') === currentImageUri) return variants;
    const now = Date.now();
    const history = [...(previous?.priceHistory ?? [])];
    if ((price !== previous?.defaultPrice || priceUnit !== (previous?.priceUnit ?? 'pc')) &&
        (price > 0 || previous?.defaultPrice)) history.push({ price, priceUnit, date: now });
    const next = [...variants];
    next[selectedVariantIndex] = {
      ...previous, brand, priceUnit, defaultPrice: price, priceHistory: history,
      averagePrice: averageRate(history, priceUnit, price),
      imageUri: currentImageUri || undefined, createdAt: previous?.createdAt ?? now, updatedAt: now,
    };
    return next;
  };

  const applyBrand = () => {
    const next = withDraft();
    if (!next) return;
    if (isNewBrand && next === variants) setSelectedVariantIndex(0);
    setVariants(next);
    setShowBrandForm(false);
  };

  const openBrand = (index: number) => {
    if (showBrandForm && index === selectedVariantIndex) {
      applyBrand();
      return;
    }
    const next = withDraft();
    if (!next) return;
    setVariants(next);
    setSelectedVariantIndex(index);
    setShowBrandForm(true);
  };

  const handleDeleteVariant = () => {
    if (variants.length <= 1) { Alert.alert('Cannot Delete', 'Need at least one brand'); return; }
    Alert.alert('Delete Brand', `Delete "${brandLabel(variants[selectedVariantIndex].brand)}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          setVariants(variants.filter((_, i) => i !== selectedVariantIndex));
          setSelectedVariantIndex(0);
        },
      },
    ]);
  };

  const handleSave = async () => {
    if (isSaving || (isEditing && !originalItem)) return;
    if (!productName.trim()) { Alert.alert('Error', 'Enter a product name'); return; }
    const finalVariants = withDraft();
    if (!finalVariants?.length) return;
    setIsSaving(true);
    try {
      const now = Date.now();
      const genericOnly = finalVariants.length === 1 && finalVariants[0].brand === 'no-brand' &&
        !finalVariants[0].imageUri && finalVariants[0].defaultPrice === 0;
      const allItems = await ShoppingListStorage.getAllMasterItems();
      const existing = allItems.find(i => i.id !== itemId && productKey(i.name) === productKey(productName));
      if (isEditing && originalItem) {
        if (existing) {
          Alert.alert('Product already exists', 'Open ' + existing.name + ' to add a brand, or choose a different name.');
          return;
        }
        // ── Editing existing item ──────────────────────────────────────────
        await ShoppingListStorage.saveMasterItem({
          ...originalItem, name: cleanName(productName), category, preferredUnit,
          variants: finalVariants, defaultVariantIndex: Math.min(selectedVariantIndex, finalVariants.length - 1), updatedAt: now,
        });
        if (listId && mode === 'addToList') {
          await ShoppingListStorage.addMasterItemToList(listId, originalItem.id,
            Math.min(selectedVariantIndex, finalVariants.length - 1));
        }
      } else {
        const selected = finalVariants[Math.min(selectedVariantIndex, finalVariants.length - 1)];
        const product = existing ?? {
          id: String(now), name: cleanName(productName), category, preferredUnit, variants: finalVariants,
          defaultVariantIndex: Math.min(selectedVariantIndex, finalVariants.length - 1),
          createdAt: now, updatedAt: now,
        };
        if (existing && !genericOnly) {
          const additions = finalVariants.filter(v =>
            !existing.variants.some(ev => brandKey(ev.brand) === brandKey(v.brand)));
          product.variants = [...existing.variants, ...additions];
          product.category = category ?? existing.category;
          product.updatedAt = now;
        }
        if (!existing || !genericOnly) await ShoppingListStorage.saveMasterItem(product);
        if (listId) {
          const index = !genericOnly ? product.variants.findIndex(v => brandKey(v.brand) === brandKey(selected.brand)) : -1;
          await ShoppingListStorage.addMasterItemToList(listId, product.id,
            index < 0 ? product.defaultVariantIndex : index);
        } else if (existing) {
          Alert.alert('Existing product', `Kept the saved brands for ${product.name} and added any new ones.`);
        }
      }
      navigateBack();
    } catch (e) { Alert.alert('Error', 'Failed to save'); } finally { setIsSaving(false); }
  };

  const navigateBack = () => {
    if (!returnTo) { navigation.goBack(); return; }
    // Use popTo if available (React Navigation 7) — pops the stack back to the
    // target screen without pushing a new copy. Falls back to goBack() otherwise.
    if (typeof navigation.popTo === 'function') {
      if (listId && ['ActiveList', 'ShoppingList', 'SelectMasterItem'].includes(returnTo)) {
        navigation.popTo(returnTo as any, { listId });
      } else {
        navigation.popTo(returnTo as any);
      }
    } else {
      navigation.goBack();
    }
  };

  const handleSelectBuiltIn = (label: string) => {
    setCategory(label);
    setCategoryModalVisible(false);
    setCustomMode(false);
  };

  const handleSaveCustom = () => {
    if (!customName.trim()) { Alert.alert('Error', 'Enter a category name'); return; }
    setCategory(`${customEmoji} ${customName.trim()}`);
    setCategoryModalVisible(false);
    setCustomMode(false);
    setCustomName('');
  };

  return (
    <KeyboardAwareScrollView
        style={c.screen}
        contentContainerStyle={styles.scroll}
        enableOnAndroid
        keyboardShouldPersistTaps="handled"
        extraScrollHeight={24}
      >
      <StatusBar barStyle={theme.statusBarStyle} backgroundColor={theme.headerBg} />

      {/* Product name */}
      <View style={styles.section}>
        <Text style={[c.label, { color: theme.text }]}>Product Name *</Text>
        <TextInput
          maxLength={256} style={c.input} value={productName} onChangeText={setProductName}
          placeholder="e.g., Milk" placeholderTextColor={theme.placeholder}
        />
      </View>

      {/* Category picker */}
      <View style={styles.section}>
        <Text style={c.label}>Category</Text>
        <TouchableOpacity
          style={[styles.categoryBtn, { backgroundColor: theme.chip }, c.panelBorder]}
          onPress={() => { setCustomMode(false); setCategoryModalVisible(true); }}
        >
          <Text style={{ fontSize: 20, marginRight: 8 }}>
            {category ? getCategoryEmoji(category) : '📦'}
          </Text>
          <Text style={[styles.categoryBtnText, { color: category ? theme.text : theme.placeholder }]}>
            {category ?? 'Choose a category (optional)'}
          </Text>
          {category && (
            <TouchableOpacity
              onPress={(e) => { e.stopPropagation?.(); setCategory(undefined); }}
              style={styles.clearCategory}
            >
              <Text style={[styles.clearCategoryText, { color: theme.textSubtle }]}>✕</Text>
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <UnitButton label="Default list unit" unit={preferredUnit} choose={unit => {
          setPreferredUnit(unit);
          if (!isEditing && !isNewBrand && variants.length === 1 && !variants[0].defaultPrice &&
              !Number(currentPrice) && priceUnit === preferredUnit) {
            setPriceUnit(unit);
            if (!showBrandForm) setVariants([{ ...variants[0], priceUnit: unit }]);
          }
        }} />
      </View>

      <Text style={c.label}>Brand (optional)</Text>
      <View style={styles.tabs}>
        {variants.map((v, i) => {
          const selected = i === selectedVariantIndex;
          return (
            <TouchableOpacity key={i}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${brandLabel(v.brand)} brand, price and photo`}
              accessibilityState={{ expanded: selected && showBrandForm }}
              style={[c.chip, styles.brandTab, selected && c.chipSelected]}
              onPress={() => openBrand(i)}
            >
              <Text style={[c.chipText, selected && c.chipTextSelected]}>{brandLabel(v.brand)}  ✎</Text>
            </TouchableOpacity>
          );
        })}
        {(showBrandForm || variants.length > 1) && !isNewBrand && (
          <TouchableOpacity style={[c.chip, styles.brandTab]} onPress={() => openBrand(variants.length)}>
            <Text style={[c.chipText, { color: theme.accent }]}>＋ Add brand</Text>
          </TouchableOpacity>
        )}
      </View>
      {!showBrandForm && (
        <Text style={[styles.brandHint, { color: theme.textMuted }]}>
          Tap a brand to add a photo, set a price or change the brand.
        </Text>
      )}

      {/* Brand form */}
      {showBrandForm && <View style={[styles.brandForm, { backgroundColor: theme.card }, c.panelBorder]}>
        <TouchableOpacity accessibilityLabel={currentImageUri ? "Replace photo" : "Add photo"} style={styles.photoBtn} onPress={async () => {
          const uri = await ShoppingListStorage.pickImage();
          if (uri) { const saved = await ShoppingListStorage.saveImage(uri, 'product'); setCurrentImageUri(saved); }
        }}>
          {currentImageUri ? <Image source={{ uri: currentImageUri }} style={styles.photo} /> : (
            <View style={[styles.photo, {
              backgroundColor: theme.chip, borderColor: theme.border, borderWidth: 2,
              borderStyle: 'dashed', justifyContent: 'center', alignItems: 'center', borderRadius: 12,
            }]}>
              <Text style={{ fontSize: 28 }}>📷</Text>
              <Text style={{ fontSize: 12, color: theme.textMuted, marginTop: 4 }}>Add Photo</Text>
            </View>
          )}
        </TouchableOpacity>

        <View style={styles.section}>
          <Text style={c.label}>Brand name</Text>
          <TextInput maxLength={256} style={c.input} value={currentBrand} autoCorrect={false}
            onChangeText={text => { setKeepSpelling(false); setCurrentBrand(text); }}
            placeholder={isNewBrand ? "Brand name" : "Generic"} placeholderTextColor={theme.placeholder} />
          <BrandCorrection typed={currentBrand} suggested={suggested} keep={keepSpelling}
            toggle={() => setKeepSpelling(!keepSpelling)} />
        </View>
        <View style={styles.section}>
          <UnitButton label="Price per" unit={priceUnit} choose={setPriceUnit} />
          <Text style={[c.label, { marginTop: 10 }]}>Price per {priceUnit} (optional)</Text>
          <TextInput style={c.input} value={currentPrice} selectTextOnFocus onChangeText={setCurrentPrice}
            placeholder="0.00" placeholderTextColor={theme.placeholder} keyboardType="decimal-pad" />
        </View>

        {isNewBrand ? (
          <TouchableOpacity style={[c.primaryButton, { backgroundColor: theme.success }]} onPress={applyBrand}>
            <Text style={c.primaryButtonText}>Add brand</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.variantBtns}>
            <TouchableOpacity style={[c.primaryButton, { flex: 1 }]} onPress={applyBrand}>
              <Text style={c.primaryButtonText}>Apply</Text>
            </TouchableOpacity>
            {variants.length > 1 && <TouchableOpacity style={[c.dangerButton, { flex: 1 }]} onPress={handleDeleteVariant}>
              <Text style={c.dangerButtonText}>Delete</Text>
            </TouchableOpacity>}
          </View>
        )}
      </View>}

      <TouchableOpacity
        style={[c.primaryButton, { marginTop: 8 }, isSaving && { opacity: 0.5 }]}
        onPress={handleSave} disabled={isSaving}
      >
        <Text style={c.primaryButtonText}>
          {isSaving ? 'Saving…' : mode === 'addToList' ? 'Save and add to list' : isEditing ? 'Update Product' : listId ? 'Add to list' : 'Create Product'}
        </Text>
      </TouchableOpacity>

      {/* ── Category picker modal ── */}
      <Modal visible={categoryModalVisible} transparent animationType="slide" onRequestClose={() => setCategoryModalVisible(false)}>
        <View style={c.modalOverlay}>
          <View style={[c.modalCard, { maxHeight: '80%' }]}>
            {!customMode ? (
              <>
                <Text style={c.modalTitle}>Choose Category</Text>
                <ScrollView showsVerticalScrollIndicator={false}>
                  {/* Built-in options */}
                  <View style={styles.categoryGrid}>
                    {BUILT_IN_CATEGORIES.map(cat => (
                      <TouchableOpacity
                        key={cat.label}
                        style={[styles.catOption, {
                          backgroundColor: category === cat.label ? theme.chipSelected : theme.chip,
                          borderColor: category === cat.label ? theme.accent : theme.border,
                        }]}
                        onPress={() => handleSelectBuiltIn(cat.label)}
                      >
                        <Text style={{ fontSize: 22 }}>{cat.emoji}</Text>
                        <Text style={[styles.catOptionText, {
                          color: category === cat.label ? theme.chipSelectedText : theme.chipText,
                        }]}>
                          {cat.label.replace(/^\S+\s/, '')}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  {/* Custom option */}
                  <TouchableOpacity
                    style={[styles.customBtn, { backgroundColor: theme.chip }, c.panelBorder]}
                    onPress={() => setCustomMode(true)}
                  >
                    <Text style={{ fontSize: 20, marginRight: 8 }}>✏️</Text>
                    <Text style={[styles.customBtnText, { color: theme.accent }]}>Create custom category…</Text>
                  </TouchableOpacity>
                </ScrollView>

                <TouchableOpacity style={[c.ghostButton, { marginTop: 14 }]} onPress={() => setCategoryModalVisible(false)}>
                  <Text style={c.ghostButtonText}>Cancel</Text>
                </TouchableOpacity>
              </>
            ) : (
              /* Custom category creator */
              <ScrollView keyboardShouldPersistTaps="handled">
                <TouchableOpacity onPress={() => setCustomMode(false)} style={styles.backBtn}>
                  <Text style={[styles.backBtnText, { color: theme.accent }]}>← Back</Text>
                </TouchableOpacity>
                <Text style={c.modalTitle}>Custom Category</Text>

                <Text style={c.label}>Name</Text>
                <TextInput
                  style={[c.input, { marginBottom: 16 }]}
                  onSubmitEditing={handleSaveCustom} value={customName} onChangeText={setCustomName}
                  placeholder="e.g., Spices" placeholderTextColor={theme.placeholder}
                  autoFocus
                />

                <Text style={c.label}>Pick an emoji</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 }}>
                  {EMOJI_PALETTE.map((emoji, i) => (
                    <TouchableOpacity key={i}
                      style={[styles.emojiCell, customEmoji === emoji && { backgroundColor: theme.chipSelected, borderRadius: 8 }]}
                      onPress={() => setCustomEmoji(emoji)}>
                      <Text style={{ fontSize: 22 }}>{emoji}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity style={[c.ghostButton, { flex: 1 }]} onPress={() => setCustomMode(false)}>
                    <Text style={c.ghostButtonText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[c.primaryButton, { flex: 1 }]} onPress={handleSaveCustom}>
                    <Text style={c.primaryButtonText}>{customEmoji} Save</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 60 },
  section: { marginBottom: 16 },
  categoryBtn: {
    flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1,
    paddingHorizontal: 14, paddingVertical: 13,
  },
  categoryBtnText: { flex: 1, fontSize: 15 },
  clearCategory: { padding: 4 },
  clearCategoryText: { fontSize: 14 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginBottom: 10 },
  brandTab: { minHeight: 44, maxWidth: '100%', justifyContent: 'center' },
  brandHint: { fontSize: 14, lineHeight: 20, marginBottom: 12 },
  brandForm: { borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1 },
  photoBtn: { alignItems: 'center', marginBottom: 16 },
  photo: { width: 100, height: 100, borderRadius: 12 },
  variantBtns: { flexDirection: 'row', gap: 10 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  catOption: {
    width: '30%', alignItems: 'center', paddingVertical: 12, borderRadius: 12,
    borderWidth: 1, gap: 4,
  },
  catOptionText: { fontSize: 11, fontWeight: '600', textAlign: 'center' },
  customBtn: {
    flexDirection: 'row', alignItems: 'center', padding: 14,
    borderRadius: 12, borderWidth: 1, marginBottom: 4,
  },
  customBtnText: { fontSize: 15, fontWeight: '600' },
  backBtn: { marginBottom: 8 },
  backBtnText: { fontSize: 15, fontWeight: '600' },
  emojiCell: { width: 42, height: 42, justifyContent: 'center', alignItems: 'center' },
});
