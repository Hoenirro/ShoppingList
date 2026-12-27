import { tripTotals } from '../utils/trip';
// hooks/useCompletionModal.ts
import { useState, useCallback, useMemo } from 'react';
import { ActiveSession, ShoppingList, ShoppingListItem } from '../types';

export const useCompletionModal = (
  list: ShoppingList | null,
  checkedItems: { [key: string]: any },
  itemPrices: { [key: string]: number },
  getItemKey: (item: ShoppingListItem) => string,
  receiptPaid?: ActiveSession['receiptPaid'],
) => {
  const [completionModalVisible, setCompletionModalVisible] = useState(false);
  const [estimatedTotal, setEstimatedTotal] = useState(0);
  const [actualTotal, setActualTotal] = useState(0);
  const [actualPaid, setActualPaid] = useState('');
  const [editingActual, setEditingActual] = useState(false);

  const openModal = useCallback(() => {
    const items = list?.items ?? [];
    const { actual } = tripTotals(items, checkedItems, itemPrices);
    // Keep the original list estimate independent of purchases and fixed totals.
    setEstimatedTotal(tripTotals(items, checkedItems, {}).estimated);
    setActualTotal(actual);
    setActualPaid((receiptPaid?.cartTotal === actual ? receiptPaid.amount : actual).toFixed(2));
    setCompletionModalVisible(true);
  }, [list, checkedItems, itemPrices, receiptPaid]);

  const closeModal = useCallback(() => {
    setEditingActual(false);
    setCompletionModalVisible(false);
  }, []);

  const startEditingActual = useCallback(() => {
    setEditingActual(true);
  }, []);

  const stopEditingActual = useCallback(() => {
    setEditingActual(false);
  }, []);

  const updateActualPaid = useCallback((value: string) => {
    setActualPaid(value);
  }, []);

  const checkedCount = useMemo(() => 
    list ? list.items.filter(i => checkedItems[getItemKey(i)]?.checked).length : 0,
    [list, checkedItems, getItemKey]
  );

  return {
    completionModalVisible,
    estimatedTotal,
    actualTotal,
    actualPaid,
    editingActual,
    checkedCount,
    openModal,
    closeModal,
    startEditingActual,
    stopEditingActual,
    updateActualPaid,
  };
};
