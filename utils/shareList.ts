import { ONE, type Quantity } from './quantity';
import { MAX_BYTES, parseShoplist, SHOPLIST_FORMAT_VERSION } from './shoplistFormat';
// utils/shareList.ts
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { ShoppingList, ShoppingListItem } from '../types';
import { ShoppingListStorage } from './storage';

const { Paths } = FileSystem;

export interface ShoplistFile {
  version: number;
  exportedAt: number;
  list: {
    name: string;
    items: ExportedItem[];
  };
}

export interface ExportedItem {
  requested: Quantity;
  name: string;
  brand: string;
  masterItemId: string;
  variantIndex: number;
  category?: string;
}

export class ShareListService {

  // ─── EXPORT ────────────────────────────────────────────────────────────────

  static async exportList(list: ShoppingList): Promise<void> {
    try {
      const exportPayload: ShoplistFile = {
        version: SHOPLIST_FORMAT_VERSION,
        exportedAt: Date.now(),
        list: {
          name: list.name,
          items: list.items.map(item => ({
            name: item.name,
            requested: item.requested ?? ONE,
            brand: item.brand,
            masterItemId: item.masterItemId,
            variantIndex: item.variantIndex,
            category: item.category,
          })),
        },
      };

      const safeName = list.name
        .replace(/[^a-zA-Z0-9 _-]/g, '')
        .trim()
        .replace(/\s+/g, '_') || 'Shopping_List';

      const filename = `${safeName.slice(0, 100)}_${Date.now()}.shoplist`;
      const cacheDir = new FileSystem.Directory(Paths.cache);
      if (!cacheDir.exists) cacheDir.create({ intermediates: true });

      const file = new FileSystem.File(cacheDir, filename);
      const content = JSON.stringify(exportPayload);
      parseShoplist(content);
      await file.write(content);
      if (file.size > MAX_BYTES) {
        file.delete();
        throw new Error('List too large to share');
      }

      const isAvailable = await Sharing.isAvailableAsync();
      if (!isAvailable) throw new Error('Sharing is not available on this device');

      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/octet-stream',
        dialogTitle: `Share "${list.name}"`,
        UTI: 'com.shoppinglist.shoplist',
      });

      // Leave the file in the OS cache for recipients that read it asynchronously.

    } catch (error: any) {
      if (error?.message === 'Sharing is not available on this device') throw error;
      console.error('Export error:', error);
      throw new Error('Failed to export list. Please try again.');
    }
  }

  // ─── SHARED PARSE + SAVE LOGIC ────────────────────────────────────────────

  static async parseAndSave(content: string) {
    const list = parseShoplist(content);
    const now = Date.now();

    const masterItemMap = await ShoppingListStorage.findOrCreateMasterItemsFromImport(
      list.items
    );

    const newList: ShoppingList = {
      id: `${now}_${Math.random().toString(36).slice(2)}`,
      name: `${list.name} (imported)`,
      createdAt: now,
      updatedAt: now,
      items: list.items.map((item): ShoppingListItem => {
        const key = JSON.stringify([item.name.trim(), item.brand.trim()]);
        const resolved = masterItemMap.get(key);
        if (!resolved) throw new Error('Could not match a product.');
        return {
          ...resolved,
          requested: item.requested,
          name: item.name,
          brand: item.brand,
          category: item.category,
          lastPrice: 0,
          priceAtAdd: 0,
          averagePrice: 0,
          imageUri: undefined,
          addedAt: now,
        };
      }),
    };

    await ShoppingListStorage.saveList(newList);
    return { id: newList.id, name: newList.name, itemCount: newList.items.length };
  }

  // ─── IMPORT VIA DOCUMENT PICKER (↓ Import button) ─────────────────────────

  static async importList() {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return null;
    const asset = result.assets[0];
    const file = new FileSystem.File(asset.uri);
    try {
      if (!asset.name.toLowerCase().endsWith('.shoplist')) throw new Error('Select a .shoplist file.');
      if (file.size > MAX_BYTES) throw new Error('Select a list smaller than 1 MB.');
      return await this.parseAndSave(await file.text());
    } finally {
      try { if (file.uri.startsWith(Paths.cache.uri)) file.delete(); } catch { /* OS cache */ }
    }
  }
}
