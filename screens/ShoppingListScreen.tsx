import { QuantityControl } from '../components/QuantityControl';
import { linePrice, rateLabel, type Quantity } from '../utils/quantity';
import { refreshProduct } from '../utils/trip';
// screens/ShoppingListScreen.tsx
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, TouchableWithoutFeedback,
  Alert, StatusBar, Animated, BackHandler, TextInput, Keyboard, useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShoppingListStorage } from '../utils/storage';
import { ShareListService } from '../utils/shareList';
import { ShoppingList, ShoppingListItem, MasterItem } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles, makeShadow } from '../theme/theme';
import { BrandPicker } from '../components/BrandPicker';
import { ProductThumbnail } from '../components/ProductThumbnail';
import { brandLabel } from '../utils/brands';

export default function ShoppingListScreen({ route, navigation }: any) {
  const { listId } = route.params;
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  const insets = useSafeAreaInsets();

  const [list, setList] = useState<ShoppingList | null>(null);
  const [brandProduct, setBrandProduct] = useState<MasterItem | null>(null);
  const listedProducts = useMemo(() => new Map(list?.items.map(i => [i.masterItemId, i])), [list]);
  const selectedItem = brandProduct && listedProducts.get(brandProduct.id);

  // ── Panel state ──────────────────────────────────────────────────────────
  const [panelOpen, setPanelOpen] = useState(false);
  const panelAnim = useRef(new Animated.Value(0)).current; // 0 = hidden, 1 = shown
  const { height } = useWindowDimensions();
  const root = useRef<View>(null);
  const [available, setAvailable] = useState(height);
  const [keyboardY, setKeyboardY] = useState<number | null>(null);
  const [overlap, setOverlap] = useState(0);
  const panelHeight = keyboardY == null ? Math.min(height * 0.62, available) : Math.max(0, available - overlap);
  const [feedback, setFeedback] = useState<{ message: string } | null>(null);
  const feedbackOpacity = useRef(new Animated.Value(0)).current;
  const results = useRef<FlatList<MasterItem>>(null);

  // ── Item picker state ────────────────────────────────────────────────────
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const reload = useRef(0);
  const loadList = useCallback(async () => {
    const request = ++reload.current;
    try {
      const [found, products] = await Promise.all([
        ShoppingListStorage.getList(listId), ShoppingListStorage.getAllMasterItems(),
      ]);
      if (request !== reload.current) return;
      const catalog = new Map(products.map(product => [product.id, product]));
      setMasterItems(products);
      setList({ ...found, items: found.items.map(item => refreshProduct(item, catalog.get(item.masterItemId))) });
    } catch {
      Alert.alert('Cannot open this list', 'Please reopen it from My Lists.');
    }
  }, [listId]);

  useFocusEffect(useCallback(() => {
    loadList();
  }, [loadList]));

  // Measure only the part still obscured after Android has resized the root.
  useEffect(() => {
    if (keyboardY == null) { setOverlap(0); return; }
    root.current?.measureInWindow((_x, y, _width, h) => setOverlap(Math.max(0, y + h - keyboardY)));
  }, [available, keyboardY]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e => setKeyboardY(e.endCoordinates.screenY));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardY(null));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const animation = Animated.sequence([
      Animated.timing(feedbackOpacity, { toValue: 1, duration: 120, useNativeDriver: true }),
      Animated.delay(1450),
      Animated.timing(feedbackOpacity, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => { if (finished) setFeedback(null); });
    return () => animation.stop();
  }, [feedback, feedbackOpacity]);

  const openBrands = (product: MasterItem) => {
    Keyboard.dismiss();
    setBrandProduct(product);
  };

  const handleSwitchVariant = async (item: ShoppingListItem, newVariantIndex: number) => {
    if (!list) return;
    const master = masterItems.find(m => m.id === item.masterItemId);
    if (!master) return;
    const newVariant = master.variants[newVariantIndex];
    if (!newVariant) return;
    const updatedItems = list.items.map(i =>
      i.masterItemId === item.masterItemId ? {
        ...i,
        variantIndex: newVariantIndex,
        brand: newVariant.brand,
        priceUnit: newVariant.priceUnit,
        imageUri: newVariant.imageUri,
        lastPrice: newVariant.defaultPrice ?? i.lastPrice,
        averagePrice: newVariant.averagePrice ?? i.averagePrice,
      } : i
    );
    const updatedList = { ...list, items: updatedItems, updatedAt: Date.now() };
    try {
      await ShoppingListStorage.saveList(updatedList);
      setList(updatedList);
    } catch {
      Alert.alert('Could not save brand', 'Please try again.');
    }
  };

  // ── Panel open/close ─────────────────────────────────────────────────────
  const openPanel = () => {
    setSearchQuery('');
    Keyboard.dismiss();
    setPanelOpen(true);
    results.current?.scrollToOffset({ offset: 0, animated: false });
    Animated.spring(panelAnim, { toValue: 1, useNativeDriver: true, tension: 65, friction: 11 }).start();
  };

  useEffect(() => {
    if (!list || !route.params.openPicker) return;
    navigation.setParams({ openPicker: false });
    openPanel();
  }, [list, navigation, route.params.openPicker]);

  const closePanel = () => {
    Keyboard.dismiss();
    Animated.spring(panelAnim, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }).start(() => {
      setPanelOpen(false);
      setSearchQuery('');
    });
  };

  useFocusEffect(useCallback(() => {
    if (!panelOpen) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { closePanel(); return true; });
    return () => back.remove();
  }, [panelOpen]));

  const togglePanel = () => panelOpen ? closePanel() : openPanel();

  const panelTranslateY = panelAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [panelHeight + overlap, 0],
  });
  const fabOpacity = panelAnim.interpolate({
    inputRange: [0, 0.3],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  // ── List actions ─────────────────────────────────────────────────────────
  const handleShareList = async () => {
    if (!list) return;
    try { await ShareListService.exportList(list); }
    catch (error: any) { Alert.alert('Share Failed', error.message || 'Could not share this list.'); }
  };

  const handleRemoveItem = (item: ShoppingListItem) => {
    if (!list) return;
    Alert.alert('Remove Item', `Remove "${item.name}" from this list?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: async () => {
          await removeProduct(item.masterItemId);
        },
      },
    ]);
  };

  // ── Picker actions ───────────────────────────────────────────────────────
  const removeProduct = async (id: string) => {
    Keyboard.dismiss();
    try {
      await ShoppingListStorage.removeFromList(listId, id);
      await loadList();
      setFeedback({ message: 'Removed from list' });
    } catch { Alert.alert('Could not remove item', 'Please try again.'); }
  };

  const query = searchQuery.trim();
  const key = query.toLowerCase();
  const exact = masterItems.find(item => item.name.trim().toLowerCase() === key);
  const filteredMasterItems = masterItems.filter(item =>
    item.name.toLowerCase().includes(key) ||
    item.variants.some(v => brandLabel(v.brand).toLowerCase().includes(key))
  ).sort((a, b) => key ? Number(b === exact) - Number(a === exact) : b.updatedAt - a.updatedAt);

  const add = async (item?: MasterItem, index = item?.defaultVariantIndex ?? 0, fromKeyboard = false) => {
    const name = item?.name ?? query;
    if (!name) return;
    // Keep the filtered list in place for taps. Enter starts the next typed item.
    if (fromKeyboard) setSearchQuery('');
    else Keyboard.dismiss();
    try {
      const added = item
        ? await ShoppingListStorage.addMasterItemToList(listId, item.id, index)
        : await ShoppingListStorage.quickAdd(listId, name);
      setFeedback({ message: added ? `✓  Added ${name}` : `${name} is already on the list` });
      await loadList();
    } catch {
      setSearchQuery(current => current || name);
      Alert.alert('Could not add product', 'Please try again.');
    }
  };

  const changeRequest = async (id: string, change: Quantity | 1 | -1) => {
    try {
      const requested = await ShoppingListStorage.changeRequested(listId, id, change);
      setList(prev => prev && { ...prev, items: prev.items.map(i =>
        i.masterItemId === id ? { ...i, requested } : i) });
    } catch {
      await loadList();
      Alert.alert('Could not save quantity', 'Please try again.');
    }
  };

  // ── Render: current list item ────────────────────────────────────────────
  const renderListItem = ({ item }: { item: ShoppingListItem }) => {
    const master = masterItems.find(m => m.id === item.masterItemId);
    const edit = () => navigation.navigate('EditMasterItem', {
      listId, itemId: item.masterItemId, variantIndex: item.variantIndex, returnTo: 'ShoppingList',
    });
    const estimate = linePrice(item);
    const hasMultipleBrands = (master?.variants?.length ?? 0) > 1;
    return (
      <View style={c.card}>
        <View style={styles.itemRow}>
          <ProductThumbnail name={item.name} category={item.category} imageUri={item.imageUri}
            onEdit={master ? edit : undefined} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={[styles.itemName, { color: theme.text }]}>{item.name}</Text>
            <TouchableOpacity
              disabled={!master}
              accessibilityRole="button"
              accessibilityLabel={hasMultipleBrands ? `Change brand of ${item.name}` : `Edit ${item.name}`}
              onPress={() => master && hasMultipleBrands ? openBrands(master) : edit()}
              style={{ paddingVertical: 4 }}
            >
              <Text style={[styles.itemBrand, { color: theme.accent }]}>
                {brandLabel(item.brand)}{master ? (hasMultipleBrands ? ' ▾' : ' ✎') : ''}
              </Text>
            </TouchableOpacity>
            <View style={styles.priceRow}>
              <Text style={[styles.priceChip, { color: theme.accent, backgroundColor: theme.chip }]}>
                Last {rateLabel(item.lastPrice, item.priceUnit)}
              </Text>
              <Text style={[styles.priceChip, { color: theme.textMuted, backgroundColor: theme.chip }]}>
                Avg {rateLabel(item.averagePrice, item.priceUnit)}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: theme.danger + '22' }]}
            accessibilityLabel={`Remove ${item.name}`}
            onPress={() => handleRemoveItem(item)}
          >
            <Text style={{ color: theme.danger, fontSize: 18, fontWeight: '700' }}>✕</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.quantityRow}>
          <View style={{ flexGrow: 1, flexBasis: 156 }}>
            <QuantityControl item={item} onChange={change => changeRequest(item.masterItemId, change)} />
          </View>
          <View style={{ flexShrink: 1 }}>
            <Text style={{ color: theme.textMuted, fontSize: 13 }}>Estimate</Text>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>
              {estimate == null ? '—' : '$' + estimate.toFixed(2)}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  // ── Render: picker row ───────────────────────────────────────────────────
  const editProduct = (product?: MasterItem, addToList = false, variantIndex?: number) => {
    if (panelOpen) closePanel();
    navigation.navigate('EditMasterItem', {
      itemId: product?.id, variantIndex, initialName: query, returnTo: 'ShoppingList', listId,
      mode: addToList ? 'addToList' : undefined,
    });
  };

  const renderPickerItem = ({ item }: { item: MasterItem }) => {
    const listed = listedProducts.get(item.id);
    const isAdded = !!listed;
    const index = listed?.variantIndex ?? item.defaultVariantIndex;
    const variant = item.variants[index] ?? item.variants[0];

    return (
      <View style={[styles.pickerCard, { backgroundColor: theme.card }, c.panelBorder]}>
        <View style={styles.pickerRow}>
          <ProductThumbnail name={item.name} category={item.category} imageUri={variant?.imageUri}
            onEdit={() => editProduct(item, false, index)} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <TouchableOpacity disabled={isAdded} onPress={() => add(item)}>
              <Text style={[styles.pickerName, { color: isAdded ? theme.textMuted : theme.text }]}>{item.name}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`${item.variants.length > 1 ? 'Choose brand for' : 'Edit'} ${item.name}`}
              onPress={() => item.variants.length > 1 ? openBrands(item) : editProduct(item)}
              style={{ paddingVertical: 4 }}
            >
              <Text style={[styles.pickerSub, { color: theme.accent }]} numberOfLines={1}>
                {brandLabel(variant?.brand)}{item.variants.length > 1 ? ' ▾' : ' ✎'}
              </Text>
            </TouchableOpacity>
            {!!variant?.defaultPrice && <Text style={[styles.pickerPrice, { color: theme.accent }]}>
              {rateLabel(variant.defaultPrice, variant.priceUnit)}
            </Text>}
          </View>

          {/* + / − */}
          <TouchableOpacity
            style={[styles.toggleBtn, {
              backgroundColor: isAdded ? theme.danger + '22' : theme.success + '22',
            }]}
            accessibilityLabel={`${isAdded ? 'Remove' : 'Add'} ${item.name}`}
            onPress={() => isAdded ? removeProduct(item.id) : add(item)}
          >
            <Text style={[styles.toggleBtnText, {
              color: isAdded ? theme.danger : theme.success,
            }]}>
              {isAdded ? '−' : '+'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (!list) return (
    <View style={[c.screen, c.emptyContainer]}>
      <TouchableOpacity onPress={loadList} style={c.ghostButton}>
        <Text style={c.ghostButtonText}>Reload shopping list</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View ref={root} collapsable={false} onLayout={e => setAvailable(e.nativeEvent.layout.height)} style={c.screen}>
      <StatusBar barStyle={theme.statusBarStyle} backgroundColor={theme.headerBg} />

      {/* Header */}
      <View style={[styles.header, c.toolbar]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>{list.name}</Text>
          <Text style={[styles.headerSub, { color: theme.headerText }]}>{list.items.length} items</Text>
        </View>
        <TouchableOpacity
          style={[styles.headerBtn, { backgroundColor: theme.chip }]}
          onPress={handleShareList}
        >
          <Text style={[styles.headerBtnText, { color: theme.accent }]}>↑ Share</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.headerBtn, { backgroundColor: theme.accent, ...makeShadow(theme, 'sm') }]}
          onPress={() => navigation.navigate('ActiveList', { listId })}
        >
          <Text style={[styles.headerBtnText, { color: theme.accentText }]}>Shop 🛒</Text>
        </TouchableOpacity>
      </View>

      {/* Current list */}
      <FlatList
        importantForAccessibility={panelOpen ? "no-hide-descendants" : "auto"}
        data={list.items}
        renderItem={renderListItem}
        keyExtractor={item => item.masterItemId}
        contentContainerStyle={styles.listContainer}
        onRefresh={loadList}
        refreshing={false}
        ListEmptyComponent={
          <View style={c.emptyContainer}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>🧺</Text>
            <Text style={c.emptyText}>This list is empty</Text>
            <Text style={c.emptySubtext}>Tap + to add items</Text>
          </View>
        }
      />

      {/* Scrim — tap to close panel */}
      {panelOpen && (
        <TouchableWithoutFeedback onPress={() => keyboardY == null ? closePanel() : Keyboard.dismiss()}>
          <View style={styles.scrim} />
        </TouchableWithoutFeedback>
      )}

      {/* Sliding bottom panel */}
      <Animated.View
        style={[
          styles.panel,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            height: panelHeight, bottom: overlap, paddingBottom: keyboardY == null ? insets.bottom : 0,
            transform: [{ translateY: panelTranslateY }],
          },
        ]}
        accessibilityElementsHidden={!panelOpen}
        importantForAccessibility={panelOpen ? "yes" : "no-hide-descendants"}
        pointerEvents={panelOpen ? 'auto' : 'none'}
      >
        <View style={[styles.panelHeader, { borderBottomColor: theme.divider }]}>
          <TouchableOpacity accessibilityLabel="Close product picker" style={styles.panelCloseBtn} onPress={closePanel} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={[styles.panelCloseTxt, { color: theme.textMuted }]}>✕</Text>
          </TouchableOpacity>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <TextInput
              style={[c.input, { paddingLeft: 12, paddingRight: searchQuery ? 38 : 12 }]}
              placeholder="Find or add a product"
              placeholderTextColor={theme.placeholder}
              value={searchQuery}
              onChangeText={value => {
                setSearchQuery(value);
                results.current?.scrollToOffset({ offset: 0, animated: false });
              }}
              onSubmitEditing={() => add(exact, exact?.defaultVariantIndex, true)}
              returnKeyType="done"
              submitBehavior="submit"
              maxLength={256}
            />
            {!!searchQuery && (
              <TouchableOpacity accessibilityLabel="Clear search" style={styles.clearSearch}
                onPress={() => { setSearchQuery(''); results.current?.scrollToOffset({ offset: 0, animated: false }); }}>
                <Text style={{ color: theme.textMuted, fontSize: 18 }}>⊗</Text>
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            accessibilityLabel={exact ? 'Edit product' : 'Create product'}
            style={{ paddingVertical: 12 }}
            onPress={() => editProduct(exact, !exact || !listedProducts.has(exact.id))}
          >
            <Text style={{ color: theme.accent, fontWeight: '700' }}>{exact ? 'Edit' : '+ New'}</Text>
          </TouchableOpacity>
        </View>
        <FlatList
          ref={results}
          style={{ flex: 1 }}
          ListHeaderComponent={query && !exact ? (
            <TouchableOpacity style={[c.primaryButton, { marginBottom: 10 }]} onPress={() => add()}>
              <Text numberOfLines={1} style={c.primaryButtonText}>＋ Add “{query}”</Text>
            </TouchableOpacity>
          ) : null}
          data={filteredMasterItems}
          keyExtractor={item => item.id}
          renderItem={renderPickerItem}
          contentContainerStyle={styles.pickerList}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={!query ? <Text style={c.emptySubtext}>Type a product name and press Enter</Text> : null}
        />
      </Animated.View>

      {feedback && (
        <Animated.View pointerEvents="none" style={[styles.toast, makeShadow(theme, 'md'), {
          bottom: Math.max(overlap, keyboardY == null ? insets.bottom : 0) + 16,
          opacity: feedbackOpacity, backgroundColor: theme.text,
        }]}>
          <Text numberOfLines={2} accessibilityLiveRegion="polite" style={[styles.toastText, { color: theme.surface }]}>
            {feedback.message}
          </Text>
        </Animated.View>
      )}

      {brandProduct && (
        <BrandPicker product={brandProduct} selectedIndex={selectedItem?.variantIndex}
          onClose={() => setBrandProduct(null)}
          onSelect={index => selectedItem ? handleSwitchVariant(selectedItem, index) : add(brandProduct, index)}
          onEdit={() => editProduct(brandProduct, false, selectedItem?.variantIndex)}
        />
      )}

      {/* FAB */}
      <Animated.View
        style={[styles.fabContainer, { opacity: fabOpacity, zIndex: 30 }]}
        pointerEvents={panelOpen ? 'none' : 'box-none'}
      >
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: theme.accent, ...makeShadow(theme, 'lg') }]}
          accessibilityLabel="Add products"
          onPress={togglePanel}
          activeOpacity={0.85}
        >
          <Text style={[styles.fabText, { color: theme.accentText }]}>
            {panelOpen ? '↓' : '+'}
          </Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, gap: 8 },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  headerSub: { fontSize: 13, marginTop: 2 },
  headerBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  headerBtnText: { fontSize: 13, fontWeight: '700' },
  listContainer: { padding: 14, paddingBottom: 120 },
  fabContainer: { position: 'absolute', bottom: 28, right: 22, alignItems: 'center', justifyContent: 'center' },

  // List items
  itemRow: { flexDirection: 'row', alignItems: 'center' },
  itemName: { fontSize: 16, fontWeight: '600', marginBottom: 2 },
  itemBrand: { fontSize: 13, marginBottom: 6 },
  quantityRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 10, alignItems: 'center' },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  priceChip: { fontSize: 13, fontWeight: '600', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  actionBtn: { width: 44, height: 44, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginLeft: 8 },

  // Scrim
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)', zIndex: 10 },

  // Panel
  panel: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    borderTopWidth: 1, borderLeftWidth: 1, borderRightWidth: 1,
    zIndex: 20,
    overflow: 'hidden',
  },
  clearSearch: { position: 'absolute', right: 0, width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  panelHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, gap: 8 },
  panelCloseBtn: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  panelCloseTxt: { fontSize: 16, fontWeight: '600' },
  pickerList: { padding: 12, paddingBottom: 70 },

  // Picker rows
  pickerCard: { borderRadius: 14, borderWidth: 1, padding: 12, marginBottom: 10 },
  pickerRow: { flexDirection: 'row', alignItems: 'center' },
  pickerName: { fontSize: 16, fontWeight: '600', marginBottom: 2 },
  pickerSub: { fontSize: 13, marginBottom: 3 },
  pickerPrice: { fontSize: 13, fontWeight: '600' },
  toggleBtn: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginLeft: 8 },
  toggleBtnText: { fontSize: 22, fontWeight: '600', lineHeight: 26 },

  toast: {
    position: 'absolute', alignSelf: 'center', zIndex: 40, maxWidth: '88%',
    borderRadius: 22, paddingHorizontal: 18, paddingVertical: 11,
  },
  toastText: { textAlign: 'center', fontWeight: '600', fontSize: 14 },

  // FAB
  fab: { width: 58, height: 58, borderRadius: 29, justifyContent: 'center', alignItems: 'center', zIndex: 30 },
  fabText: { fontSize: 28, fontWeight: '300', lineHeight: 32 },
});
