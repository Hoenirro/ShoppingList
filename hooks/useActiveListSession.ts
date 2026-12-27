import { itemKey as getItemKey, reconcileTrip, refreshProduct } from '../utils/trip';
// hooks/useActiveListSession.ts
import { useState, useRef, useCallback } from 'react';
import { Alert } from 'react-native';
import { ShoppingListStorage } from '../utils/storage';
import { ShoppingList, ActiveSession, MasterItem } from '../types';

export const useActiveListSession = (listId: string) => {
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [list, setList] = useState<ShoppingList | null>(null);
  const [checkedItems, setCheckedItems] = useState<{ [key: string]: { checked: boolean; price?: number; checkedAt: number } }>({});
  const [itemPrices, setItemPrices] = useState<{ [key: string]: number }>({});
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const current = useRef<ActiveSession | null>(null);
  const listRef = useRef<ShoppingList | null>(null);
  const generation = useRef(0);

  const persist = useCallback(async (changes: Partial<ActiveSession> = {}, nextList = listRef.current) => {
    if (!current.current || !nextList) return false;
    const session = { ...current.current, ...changes, listName: nextList.name };
    session.items = nextList.items.map(item => ({
      ...item,
      checked: !!session.checkedItems[getItemKey(item)]?.checked,
      price: session.itemPrices?.[getItemKey(item)],
    }));
    current.current = session;
    listRef.current = nextList;
    setList(nextList);
    setCheckedItems(session.checkedItems);
    setItemPrices(session.itemPrices ?? {});
    setReceiptImage(session.receiptImageUri ?? null);
    try {
      await ShoppingListStorage.saveActiveSession(session);
      return true;
    } catch {
      Alert.alert('Trip not saved', 'Check your storage and try again before leaving.');
      return false;
    }
  }, []);

  const loadActiveSession = useCallback(async () => {
    const request = ++generation.current;
    setIsLoading(true);
    try {
      const [activeSession, currentList, products] = await Promise.all([
        ShoppingListStorage.getActiveSession(listId),
        ShoppingListStorage.getList(listId),
        ShoppingListStorage.getAllMasterItems(),
      ]);

      if (request !== generation.current) return;
      setMasterItems(products);
      const masterMap = new Map(products.map(m => [m.id, m]));
      const freshList = {
        ...currentList,
        items: currentList.items.map(item => refreshProduct(item, masterMap.get(item.masterItemId))),
      };
      const now = Date.now();
      const { checkedItems, itemPrices, purchases } = reconcileTrip(freshList.items, activeSession);
      current.current = {
        id: activeSession?.id ?? String(now), listId, listName: freshList.name,
        startTime: activeSession?.startTime ?? now, items: [], checkedItems, itemPrices, purchases,
        receiptImageUri: activeSession?.receiptImageUri,
        receiptPaid: activeSession?.receiptPaid,
      };
      await persist({}, freshList);
    } catch {
      Alert.alert('Unable to load trip', 'Please reopen the list to try again.');
    } finally {
      if (request === generation.current) setIsLoading(false);
    }
  }, [listId, persist]);

  return { list, masterItems, checkedItems, itemPrices, receiptImage, isLoading, current, listRef,
    getItemKey, loadActiveSession, persist };
};
