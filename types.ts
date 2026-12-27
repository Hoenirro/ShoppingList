import type { Unit, Quantity } from './utils/quantity';

export interface Purchase {
  quantity?: Quantity;
  total?: number; // Explicit line total, including zero. Absent means calculate from the rate.
}

export interface PriceRecord {
  priceUnit?: Unit;
  purchased?: Quantity;
  lineTotal?: number;
  price: number;
  date: number;
  listId?: string;
  listName?: string;
  receiptImageUri?: string;
}

export interface MasterItem {
  preferredUnit?: Unit;
  id: string;
  name: string;
  variants: BrandVariant[];
  defaultVariantIndex: number;
  category?: string;  // e.g. "🥛 Dairy" — optional
  createdAt: number;
  updatedAt: number;
}

export interface BrandVariant {
  priceUnit?: Unit;
  brand: string;
  defaultPrice: number;
  averagePrice: number;
  priceHistory: PriceRecord[];
  imageUri?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ShoppingListItem {
  requested?: Quantity;
  priceUnit?: Unit;
  masterItemId: string;
  variantIndex: number;
  name: string;
  brand: string;
  lastPrice: number;
  averagePrice: number;
  priceAtAdd: number;
  imageUri?: string;
  category?: string;  // snapshot from master item
  addedAt: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  items: ShoppingListItem[];
}

export interface ShoppingSession {
  id: string;
  listId: string;
  listName: string;
  date: number;
  total: number;
  calculatedTotal?: number;
  receiptImageUri?: string;
  items: {
    masterItemId: string;
    variantIndex: number;
    name: string;
    brand: string;
    price: number; // Line total
    unpriced?: boolean;
    requested?: Quantity;
    purchased?: Quantity;
    category?: string | null; // Missing on older trips, null when uncategorized at checkout.
    checked: boolean;
  }[];
}

export interface ActiveSession {
  receiptPaid?: { amount: number; cartTotal: number };
  id: string;
  listId: string;
  listName: string;
  startTime: number;
  purchases?: Record<string, Purchase>;
  itemPrices?: Record<string, number>;
  items: {
    masterItemId: string;
    variantIndex: number;
    name: string;
    brand: string;
    lastPrice: number;
    priceUnit?: Unit;
    requested?: Quantity;
    checked: boolean;
    price?: number;
    imageUri?: string;
    category?: string;
  }[];
  checkedItems: {
    [key: string]: {
      checked: boolean;
      price?: number;
      checkedAt: number;
    };
  };
  receiptImageUri?: string;
}

export type RootStackParamList = {
  Welcome: undefined;
  Theme: undefined;
  ItemManager: undefined;
  ShoppingList: { listId: string; openPicker?: boolean };
  ActiveList: { listId: string };
  EditMasterItem: { itemId?: string; variantIndex?: number; returnTo?: string; listId?: string; mode?: 'addToList'; initialName?: string };
  PriceHistory: { masterItemId: string; itemName: string };
  History: { listId: string; listName: string } | undefined;
  SessionDetails: { sessionId: string };
  SelectMasterItem: { listId: string };
};
