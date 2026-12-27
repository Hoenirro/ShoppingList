import { linePrice, ONE, stepQuantity, type Quantity } from '../utils/quantity';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { amount, tripTotals, reconcileTrip, tripLine, checkoutRate } from '../utils/trip';
import { ShoppingBanner, USE_TEST_ADS, useAds } from '../components/Ads';
// screens/ActiveListScreen.tsx (refactored)
import React, { useEffect, useCallback, useMemo, useState, useRef } from 'react';
import {
  View, Text, TouchableOpacity, FlatList,
  StatusBar, Alert, Keyboard,
} from 'react-native';
import {
  InterstitialAd,
  AdEventType,
  TestIds,
} from 'react-native-google-mobile-ads';
import { ShoppingListStorage } from '../utils/storage';
import { MasterItem, ShoppingListItem } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles } from '../theme/theme';

// Hooks
import { useActiveListSession } from '../hooks/useActiveListSession';
import { usePendingChecks } from '../hooks/usePendingChecks';
import { useItemMovement } from '../hooks/useItemMovement';
import { usePriceEditing } from '../hooks/usePriceEditing';
import { useCompletionModal } from '../hooks/useCompletionModal';

// Components
import { BrandPicker } from '../components/BrandPicker';
import { ShoppingListRow } from '../components/ShoppingListRow';
import { ProgressHeader } from '../components/ProgressHeader';
import { CompletionModal } from '../components/CompletionModal';
import { ReceiptScanner } from '../components/ReceiptScanner';
import { receiptPurchases, type ReviewLine } from '../utils/receiptMatching';

const INTERSTITIAL_ID = USE_TEST_ADS
  ? TestIds.INTERSTITIAL
  : (process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ID as string);

const LAYOUT_KEY = '@shopping_layout';

export default function ActiveListScreen({ route, navigation }: any) {
  const { listId } = route.params;
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);

  // Custom hooks
  const {
    list,
    checkedItems,
    itemPrices,
    receiptImage,
    isLoading,
    masterItems, current, listRef, getItemKey, loadActiveSession, persist,
  } = useActiveListSession(listId);

  const { pendingChecks, startPendingCheck, cancelPendingCheck, clearAllPending } = usePendingChecks();
  const { movingItems, animateMovement } = useItemMovement();
  const { editingKey, editingValue, startEditing, stopEditing, updateEditingValue } = usePriceEditing();

  const [brandItemId, setBrandItemId] = useState<string | null>(null);
  const brandItem = list?.items.find(item => item.masterItemId === brandItemId);
  const brandProduct = masterItems.find(product => product.id === brandItemId);

  const [grid, setGrid] = useState(true);
  const [scanning, setScanning] = useState(false);
  const layoutChosen = useRef(false);
  useEffect(() => {
    AsyncStorage.getItem(LAYOUT_KEY).then(value => {
      if (!layoutChosen.current) setGrid(value !== 'list');
    }).catch(() => {});
  }, []);

  const chooseLayout = (nextGrid: boolean) => {
    if (grid === nextGrid) return;
    if (editingKey) Keyboard.dismiss();
    layoutChosen.current = true;
    setGrid(nextGrid);
    AsyncStorage.setItem(LAYOUT_KEY, nextGrid ? 'grid' : 'list').catch(() => {});
  };

  // ── Ads ──────────────────────────────────────────────────────────────────
  const { enabled } = useAds();
  const interstitial = useMemo(() => enabled && INTERSTITIAL_ID
    ? InterstitialAd.createForAdRequest(INTERSTITIAL_ID, { requestNonPersonalizedAdsOnly: true })
    : null, [enabled]);
  const showingAd = useRef(false);
  const saving = useRef(false);
  const rows = useRef<FlatList>(null);

  const {
    completionModalVisible,
    estimatedTotal,
    actualPaid,
    editingActual,
    checkedCount,
    openModal,
    closeModal,
    startEditingActual,
    stopEditingActual,
    updateActualPaid,
  } = useCompletionModal(list, checkedItems, itemPrices, getItemKey, current.current?.receiptPaid);

  // Derived data
  const unchecked = useMemo(() => 
    list?.items.filter(i => !checkedItems[getItemKey(i)]?.checked) ?? [],
    [list, checkedItems, getItemKey]
  );
  const checked = useMemo(() => 
    list?.items.filter(i => checkedItems[getItemKey(i)]?.checked) ?? [],
    [list, checkedItems, getItemKey]
  );
  const sortedItems = useMemo(() => [...unchecked, ...checked], [unchecked, checked]);
  const totalSoFar = tripTotals(list?.items ?? [], checkedItems, itemPrices).actual;
  const openSummary = useRef(openModal);
  useEffect(() => { openSummary.current = openModal; }, [openModal]);

  useEffect(() => {
    if (!interstitial) return;
    const finish = () => {
      if (!showingAd.current) return;
      showingAd.current = false;
      if (navigation.isFocused()) openSummary.current();
    };
    const closed = interstitial.addAdEventListener(AdEventType.CLOSED, () => {
      finish();
      interstitial.load();
    });
    const failed = interstitial.addAdEventListener(AdEventType.ERROR, finish);
    interstitial.load();
    return () => { closed(); failed(); };
  }, [interstitial, navigation]);

  const progress = useMemo(() => 
    list ? checkedCount / Math.max(list.items.length, 1) : 0,
    [list, checkedCount]
  );

  // Effects
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={async () => {
            if (!await persist()) return;
            navigation.navigate('Welcome');
          }}
          style={{ marginRight: 16 }}
        >
          <Text style={{ color: theme.headerTint, fontSize: 15, fontWeight: '600' }}>Exit</Text>
        </TouchableOpacity>
      ),
    });

  }, [navigation, theme, persist]);

  useEffect(() => {
    const load = () => {
      loadActiveSession();
    };
    if (navigation.isFocused()) load();
    const focus = navigation.addListener('focus', load);
    const blur = navigation.addListener('blur', clearAllPending);
    return () => { focus(); blur(); clearAllPending(); };
  }, [navigation, loadActiveSession, clearAllPending]);

  useEffect(() => {
    if (!editingKey) return;
    const index = sortedItems.findIndex(item => getItemKey(item) === editingKey);
    const scroll = () => {
      if (index >= 0) rows.current?.scrollToIndex({ index: grid ? Math.floor(index / 2) : index, viewPosition: 0.4 });
    };
    const sub = Keyboard.addListener('keyboardDidShow', scroll);
    return () => sub.remove();
  }, [editingKey, sortedItems, getItemKey, grid]);

  const handleToggleCheck = useCallback((item: ShoppingListItem) => {
    const key = getItemKey(item);
    if (cancelPendingCheck(key)) return;
    const uncheck = current.current?.checkedItems[key]?.checked;
    const commit = () => {
      const session = current.current;
      if (!session) return;
      const checks = { ...session.checkedItems };
      const prices = { ...session.itemPrices };
      if (uncheck) delete checks[key];
      else {
        const price = prices[key] ?? linePrice(item) ?? 0;
        prices[key] = price;
        checks[key] = { checked: true, price, checkedAt: Date.now() };
      }
      animateMovement(key);
      void persist({ checkedItems: checks, itemPrices: prices });
    };
    if (uncheck) commit();
    else startPendingCheck(key, 1000, commit);
  }, [getItemKey, current, persist, animateMovement, startPendingCheck, cancelPendingCheck]);

  const handleSwitchVariant = useCallback(async (item: ShoppingListItem, newVariantIndex: number) => {
    if (!listRef.current) return;
    if (newVariantIndex === item.variantIndex) return;
    const master = masterItems.find((m: MasterItem) => m.id === item.masterItemId);
    if (!master) return;
    const newVariant = master.variants[newVariantIndex];
    if (!newVariant) return;

    const updatedItems = listRef.current.items.map(i =>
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
    const updatedList = { ...listRef.current, items: updatedItems, updatedAt: Date.now() };

    cancelPendingCheck(getItemKey(item));
    try {
      await ShoppingListStorage.saveList(updatedList);
      await persist(reconcileTrip(updatedItems, current.current), updatedList);
    } catch {
      Alert.alert('Could not save brand', 'Please try again.');
    }
  }, [masterItems, current, listRef, persist, cancelPendingCheck, getItemKey]);

  const handlePriceTap = useCallback((item: ShoppingListItem) => {
    const key = getItemKey(item);
    startEditing(key, itemPrices[key] ?? linePrice(item) ?? 0);
  }, [getItemKey, itemPrices, startEditing]);

  const changePurchase = useCallback((item: ShoppingListItem, change: Quantity | 1 | -1, total?: number) => {
    const session = current.current;
    const items = listRef.current?.items;
    if (!session || !items) return;
    const id = item.masterItemId;
    const prior = session.purchases?.[id];
    const next = typeof change === 'number'
      ? { ...prior, quantity: stepQuantity(prior?.quantity ?? item.requested ?? ONE, change) }
      : { quantity: change, total };
    const purchases = { ...session.purchases, [id]: next };
    void persist(reconcileTrip(items, { ...session, purchases }));
  }, [current, listRef, persist]);

  const handlePriceCommit = useCallback(async (item: ShoppingListItem) => {
    const key = getItemKey(item);
    const price = amount(editingValue || '0');
    stopEditing();
    if (price == null) {
      Alert.alert('Invalid price', 'Use a positive amount or zero with up to two decimals.');
      return;
    }
    const prior = current.current?.purchases?.[item.masterItemId];
    const original = linePrice(item, prior);
    if (price === original || (original == null && !editingValue.trim())) return;
    const purchases = { ...current.current?.purchases, [item.masterItemId]: { ...prior, total: price } };
    const checks = { ...current.current?.checkedItems };
    if (checks[key]) checks[key] = { ...checks[key], price };
    await persist({ purchases, checkedItems: checks, itemPrices: { ...current.current?.itemPrices, [key]: price } });
  }, [getItemKey, editingValue, persist, current, stopEditing]);

  const handleEditItem = useCallback((item: ShoppingListItem) => {
    navigation.navigate('EditMasterItem', { 
      itemId: item.masterItemId, variantIndex: item.variantIndex,
      returnTo: 'ActiveList', 
      listId 
    });
  }, [navigation, listId]);

  const handleCompleteShopping = useCallback(() => {
    if (showingAd.current || Object.keys(pendingChecks).length) return;
    if (!interstitial?.loaded) {
      interstitial?.load();
      openModal();
      return;
    }
    showingAd.current = true;
    interstitial.show().catch(() => {
      if (showingAd.current) openSummary.current();
      showingAd.current = false;
    });
  }, [openModal, interstitial, pendingChecks]);

  const handleTakeReceiptPhoto = useCallback(async () => {
    try {
      const uri = await ShoppingListStorage.pickImage();
      if (uri) await persist({ receiptImageUri: await ShoppingListStorage.saveImage(uri, 'receipt'), receiptPaid: undefined });
    } catch {
      Alert.alert('Could not save receipt', 'Please try again.');
    }
  }, [persist]);

  const applyReceipt = async (rows: ReviewLine[], paid?: number, uri?: string) => {
    const active = current.current;
    if (!active || !list) return false;
    const changes = receiptPurchases(list.items, active, rows);
    const receiptImageUri = uri && uri !== receiptImage
      ? await ShoppingListStorage.saveImage(uri, 'receipt') : active.receiptImageUri;
    const total = tripTotals(list.items, changes.checkedItems, changes.itemPrices).actual;
    const receiptPaid = paid != null ? { amount: paid, cartTotal: total } : undefined;
    if (!await persist({ ...changes, receiptImageUri, receiptPaid })) return false;
    if (paid != null || (rows.length && (amount(actualPaid) === totalSoFar || amount(actualPaid) === active.receiptPaid?.amount))) {
      updateActualPaid((paid ?? total).toFixed(2));
    }
    return true;
  };

  const handleSaveSession = useCallback(async () => {
    if (!list || saving.current || !current.current) return;
    const paid = amount(actualPaid);
    if (paid == null) {
      Alert.alert('Enter the amount paid', 'Use a positive amount or zero.');
      return;
    }
    saving.current = true;
    try {
      const active = current.current;
      const sessionId = active.id;

      const session = {
        id: sessionId,
        listId: list.id,
        listName: list.name,
        date: Date.now(),
        total: paid,
        calculatedTotal: estimatedTotal,
        receiptImageUri: receiptImage || undefined,
        items: list.items.map(item => tripLine(item, active)),
      };

      const updatedList = { ...list, updatedAt: Date.now(), items: [...list.items] };
      for (const [index, item] of list.items.entries()) {
        const rate = checkoutRate(item, active);
        if (!rate) continue;
        await ShoppingListStorage.addPriceToHistory(
          item.masterItemId, item.variantIndex, rate.price, sessionId, list.name, receiptImage || undefined, rate,
        );
        updatedList.items[index] = { ...item, lastPrice: rate.price, priceUnit: rate.priceUnit };
      }
      await ShoppingListStorage.saveList(updatedList);

      await ShoppingListStorage.saveSession(session);
      await ShoppingListStorage.clearActiveSession(list.id);
      navigation.reset({ index: 0, routes: [{ name: 'Welcome' }] });
    } catch {
      Alert.alert('Could not finish saving', 'Your trip is still open. Please try again.');
    } finally {
      saving.current = false;
    }
  }, [current, list, actualPaid, estimatedTotal, receiptImage, navigation]);

  // Render item
  const renderItem = useCallback(({ item, index }: { item: ShoppingListItem; index: number }) => {
    const key = getItemKey(item);
    const isChecked = checkedItems[key]?.checked || false;
    const isPending = !!pendingChecks[key];
    const pendingProgress = pendingChecks[key]?.progress;
    const price = itemPrices[key] ?? linePrice(item) ?? 0;
    const isEditing = editingKey === key;
    const showDivider = !grid && index === unchecked.length && checked.length > 0 && unchecked.length > 0;
    const isMoving = !!movingItems[key];
    const moveAnim = movingItems[key];
    const master = masterItems.find((m: MasterItem) => m.id === item.masterItemId);

    return (
      <View style={grid ? { width: '50%', paddingHorizontal: 5 } : undefined}>
        <ShoppingListRow
          grid={grid}
          item={item}
          isChecked={isChecked}
          isPending={isPending}
          pendingProgress={pendingProgress}
          price={price}
          purchase={current.current?.purchases?.[item.masterItemId]}
          onQuantityChange={(change, total) => changePurchase(item, change, total)}
          isEditing={isEditing}
          editingValue={editingValue}
          showDivider={showDivider}
          checkedCount={checkedCount}
          theme={theme}
          c={c}
          onToggleCheck={() => handleToggleCheck(item)}
          onPriceTap={() => handlePriceTap(item)}
          onPriceChange={updateEditingValue}
          onPriceCommit={() => handlePriceCommit(item)}
          onEditItem={() => handleEditItem(item)}
          isMoving={isMoving}
          moveAnim={moveAnim}
          masterItem={master}
          onBrandTap={() => setBrandItemId(item.masterItemId)}
        />
      </View>
    );
  }, [
    grid, checkedItems, pendingChecks, itemPrices, editingKey, editingValue,
    unchecked.length, checked.length, checkedCount, movingItems,
    masterItems,
    theme, c, handleToggleCheck, handlePriceTap, handlePriceCommit,
    handleEditItem, updateEditingValue, getItemKey, changePurchase, current
  ]);

  if (isLoading || !list) {
    return (
      <View style={[c.screen, { justifyContent: 'center', alignItems: 'center' }]}>
        {isLoading ? <Text style={{ color: theme.textMuted, fontSize: 15 }}>Loading…</Text> : (
          <TouchableOpacity style={c.primaryButton} onPress={loadActiveSession}>
            <Text style={c.primaryButtonText}>Retry opening trip</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <View style={c.screen}>
      <StatusBar barStyle={theme.statusBarStyle} backgroundColor={theme.headerBg} />

      <ProgressHeader
        listName={list.name}
        checkedCount={checkedCount}
        totalItems={list.items.length}
        totalSoFar={totalSoFar}
        progress={progress}
        theme={theme}
        editingPrice={!!editingKey}
        grid={grid}
        onLayoutChange={chooseLayout}
        onAddPress={() => navigation.navigate('ShoppingList', { listId, openPicker: true })}
        pending={Object.keys(pendingChecks).length > 0}
        onDonePress={editingKey ? Keyboard.dismiss : handleCompleteShopping}
      />

      <FlatList
        key={grid ? 'grid' : 'list'}
        numColumns={grid ? 2 : 1}
        ref={rows}
        onScrollToIndexFailed={({ index, averageItemLength }) => rows.current?.scrollToOffset({ offset: index * averageItemLength })}
        data={sortedItems}
        renderItem={renderItem}
        keyExtractor={item => getItemKey(item)}
        extraData={[checkedItems, pendingChecks, itemPrices, editingKey, movingItems]}
        removeClippedSubviews={false}
        contentContainerStyle={{ paddingTop: 12, paddingHorizontal: grid ? 9 : 14, paddingBottom: 24 }}
        ListEmptyComponent={
          <View style={c.emptyContainer}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>🧺</Text>
            <Text style={c.emptyText}>No items yet</Text>
            <TouchableOpacity
              style={[c.primaryButton, { marginTop: 16, paddingHorizontal: 24 }]}
              onPress={() => navigation.navigate('ShoppingList', { listId })}
            >
              <Text style={c.primaryButtonText}>Add Items</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <ShoppingBanner />

      {brandItem && brandProduct && (
        <BrandPicker product={brandProduct} selectedIndex={brandItem.variantIndex}
          currentPrice={current.current?.purchases?.[brandItem.masterItemId]?.total}
          onSelect={index => handleSwitchVariant(brandItem, index)}
          onEdit={() => handleEditItem(brandItem)}
          onClose={() => setBrandItemId(null)}
        />
      )}

      {scanning && (
        <ReceiptScanner mode="trip" checked={checked} purchases={current.current?.purchases}
          previousPhoto={receiptImage} apply={applyReceipt} close={() => setScanning(false)} />
      )}
      <CompletionModal
        visible={completionModalVisible && !scanning}
        onClose={closeModal}
        estimatedTotal={estimatedTotal}
        actualTotal={totalSoFar}
        actualPaid={actualPaid}
        editingActual={editingActual}
        checkedCount={checkedCount}
        unpricedCount={checked.filter(i => linePrice(i, current.current?.purchases?.[i.masterItemId]) == null).length}
        totalItems={list.items.length}
        receiptImage={receiptImage}
        theme={theme}
        c={c}
        onStartEditingActual={startEditingActual}
        onStopEditingActual={stopEditingActual}
        onUpdateActualPaid={updateActualPaid}
        onTakeReceiptPhoto={handleTakeReceiptPhoto}
        onScan={() => { stopEditingActual(); setScanning(true); }}
        onSaveSession={handleSaveSession}
      />
    </View>
  );
}
