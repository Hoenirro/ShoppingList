import { brandBook, brandKey, cleanName, productKey } from './dictionary';
import { averageRate, ONE, stepQuantity, validQuantity, type Quantity } from './quantity';
// utils/storage.ts
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { ShoppingList, ShoppingListItem, ShoppingSession, MasterItem, PriceRecord, ActiveSession, BrandVariant } from '../types';

const { Paths } = FileSystem;

const LISTS_DIR = new FileSystem.Directory(Paths.document, 'shopping_lists');
const IMAGES_DIR = new FileSystem.Directory(Paths.document, 'images');
const PRODUCTS_IMAGES_DIR = new FileSystem.Directory(IMAGES_DIR, 'products');
const RECEIPTS_IMAGES_DIR = new FileSystem.Directory(IMAGES_DIR, 'receipts');
const SESSIONS_DIR = new FileSystem.Directory(Paths.document, 'sessions');
const MASTER_ITEMS_DIR = new FileSystem.Directory(Paths.document, 'master_items');
// Each active session stored as active_session_<listId>.json
const activeSessionFile = (listId: string) =>
  new FileSystem.File(Paths.document, `active_session_${listId}.json`);
// Legacy single-session file (migrated on first boot)
const LEGACY_ACTIVE_FILE = new FileSystem.File(Paths.document, 'active_session.json');

export class ShoppingListStorage {
  static async initialize() {
    const dirs = [LISTS_DIR, PRODUCTS_IMAGES_DIR, RECEIPTS_IMAGES_DIR, SESSIONS_DIR, MASTER_ITEMS_DIR];
    for (const dir of dirs) {
      try { if (!dir.exists) dir.create({ intermediates: true }); }
      catch (error) { console.error(`Error creating directory ${dir.uri}:`, error); }
    }
    // Migrate legacy single active session file if present
    try {
      if (LEGACY_ACTIVE_FILE.exists) {
        const content = await LEGACY_ACTIVE_FILE.text();
        const session: ActiveSession = JSON.parse(content);
        if (session?.listId) {
          const dest = activeSessionFile(session.listId);
          await dest.write(content);
        }
        LEGACY_ACTIVE_FILE.delete();
      }
    } catch { /* non-critical */ }

    // Seed the default "Basics Basket" list on first install
    await this.seedDefaultList();
  }

  /**
   * On the very first launch, load TheBasicsBasket.shoplist from the app's
   * assets and save it as a real list — no "(imported)" suffix, no dialog.
   * A tiny flag file in the document directory prevents it running again.
   */
  static async seedDefaultList(): Promise<void> {
  try {
    const flagFile = new FileSystem.File(Paths.document, '.seeded_v1');
    if (flagFile.exists) return; // already done

    const parsed = {
      version: 2,
      list: {
        name: "The Basics Basket",
        items: [
          { name: "Milk", brand: "Store Brand", masterItemId: "default_001", variantIndex: 0, category: "🥛 Dairy" },
          { name: "Eggs", brand: "Store Brand", masterItemId: "default_002", variantIndex: 0, category: "🥛 Dairy" },
          { name: "Butter", brand: "Store Brand", masterItemId: "default_003", variantIndex: 0, category: "🥛 Dairy" },
          { name: "Cheddar Cheese", brand: "Store Brand", masterItemId: "default_004", variantIndex: 0, category: "🥛 Dairy" },
          { name: "Greek Yogurt", brand: "Store Brand", masterItemId: "default_005", variantIndex: 0, category: "🥛 Dairy" },
          { name: "Bread", brand: "Store Brand", masterItemId: "default_006", variantIndex: 0, category: "🍞 Bakery" },
          { name: "Chicken Breast", brand: "Store Brand", masterItemId: "default_007", variantIndex: 0, category: "🥩 Meat" },
          { name: "Ground Beef", brand: "Store Brand", masterItemId: "default_008", variantIndex: 0, category: "🥩 Meat" },
          { name: "Salmon Fillets", brand: "Store Brand", masterItemId: "default_009", variantIndex: 0, category: "🥩 Meat" },
          { name: "Bananas", brand: "Fresh", masterItemId: "default_010", variantIndex: 0, category: "🥦 Produce" },
          { name: "Apples", brand: "Fresh", masterItemId: "default_011", variantIndex: 0, category: "🥦 Produce" },
          { name: "Baby Spinach", brand: "Fresh", masterItemId: "default_012", variantIndex: 0, category: "🥦 Produce" },
          { name: "Tomatoes", brand: "Fresh", masterItemId: "default_013", variantIndex: 0, category: "🥦 Produce" },
          { name: "Onions", brand: "Fresh", masterItemId: "default_014", variantIndex: 0, category: "🥦 Produce" },
          { name: "Garlic", brand: "Fresh", masterItemId: "default_015", variantIndex: 0, category: "🥦 Produce" },
          { name: "Potatoes", brand: "Fresh", masterItemId: "default_016", variantIndex: 0, category: "🥦 Produce" },
          { name: "Broccoli", brand: "Fresh", masterItemId: "default_017", variantIndex: 0, category: "🥦 Produce" },
          { name: "Carrots", brand: "Fresh", masterItemId: "default_018", variantIndex: 0, category: "🥦 Produce" },
          { name: "Frozen Peas", brand: "Store Brand", masterItemId: "default_019", variantIndex: 0, category: "🧊 Frozen" },
          { name: "Orange Juice", brand: "Store Brand", masterItemId: "default_020", variantIndex: 0, category: "🥤 Drinks" },
          { name: "Sparkling Water", brand: "Store Brand", masterItemId: "default_021", variantIndex: 0, category: "🥤 Drinks" },
          { name: "Coffee", brand: "Store Brand", masterItemId: "default_022", variantIndex: 0, category: "🥤 Drinks" },
          { name: "Pasta", brand: "Store Brand", masterItemId: "default_023", variantIndex: 0, category: "🥫 Canned / Pantry" },
          { name: "Rice", brand: "Store Brand", masterItemId: "default_024", variantIndex: 0, category: "🥫 Canned / Pantry" },
          { name: "Canned Tomatoes", brand: "Store Brand", masterItemId: "default_025", variantIndex: 0, category: "🥫 Canned / Pantry" },
          { name: "Olive Oil", brand: "Store Brand", masterItemId: "default_026", variantIndex: 0, category: "🥫 Canned / Pantry" },
          { name: "Oats", brand: "Store Brand", masterItemId: "default_027", variantIndex: 0, category: "🥫 Canned / Pantry" },
          { name: "Peanut Butter", brand: "Store Brand", masterItemId: "default_028", variantIndex: 0, category: "🥫 Canned / Pantry" },
          { name: "Dish Soap", brand: "Store Brand", masterItemId: "default_029", variantIndex: 0, category: "🧹 Cleaning" },
          { name: "Laundry Detergent", brand: "Store Brand", masterItemId: "default_030", variantIndex: 0, category: "🧹 Cleaning" },
          { name: "Paper Towels", brand: "Store Brand", masterItemId: "default_031", variantIndex: 0, category: "🧹 Cleaning" },
          { name: "Toilet Paper", brand: "Store Brand", masterItemId: "default_032", variantIndex: 0, category: "🧹 Cleaning" },
          { name: "Shampoo", brand: "Store Brand", masterItemId: "default_033", variantIndex: 0, category: "🧴 Toiletries" },
          { name: "Toothpaste", brand: "Store Brand", masterItemId: "default_034", variantIndex: 0, category: "🧴 Toiletries" },
          { name: "Chips", brand: "Store Brand", masterItemId: "default_035", variantIndex: 0, category: "🍪 Snacks" },
          { name: "Dark Chocolate", brand: "Store Brand", masterItemId: "default_036", variantIndex: 0, category: "🧁 Sweets" },
        ],
      },
    };

    const now = Date.now();

    // Build master items and get resolved IDs (same logic as manual import)
    const masterItemMap = await this.findOrCreateMasterItemsFromImport(
      parsed.list.items.map((i: any) => ({
        name: i.name,
        brand: i.brand,
        category: i.category,
      }))
    );

    const newList: ShoppingList = {
      id: now.toString(),
      name: parsed.list.name, // ← exact name, no suffix
      createdAt: now,
      updatedAt: now,
      items: parsed.list.items.map((item: any): ShoppingListItem => {
        const key = JSON.stringify([item.name.trim(), item.brand.trim()]);
        const resolved = masterItemMap.get(key);
        return {
          masterItemId: resolved?.masterItemId ?? item.masterItemId,
          variantIndex: resolved?.variantIndex ?? item.variantIndex,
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

    await this.saveList(newList);

    // Write the flag so this never runs again
    await flagFile.write('1');
  } catch (error) {
    // Non-fatal — app works fine without the seed
    console.warn('seedDefaultList failed:', error);
  }
}

  static async addBrandVariant(masterItemId: string, variant: Omit<BrandVariant, 'createdAt' | 'updatedAt' | 'priceHistory'>): Promise<void> {
    try {
      const items = await this.getAllMasterItems();
      const itemIndex = items.findIndex(i => i.id === masterItemId);
      if (itemIndex === -1) return;
      const item = items[itemIndex];
      const brand = brandBook(items.flatMap(p => p.variants.map(v => v.brand))).resolve(variant.brand);
      if (item.variants.some(v => brandKey(v.brand) === brandKey(brand))) return;
      const now = Date.now();
      const newVariant: BrandVariant = {
        ...variant, brand,
        priceHistory: [{ price: variant.defaultPrice, priceUnit: variant.priceUnit, date: now }],
        createdAt: now,
        updatedAt: now,
      };
      item.variants.push(newVariant);
      item.updatedAt = now;
      await this.saveMasterItem(item);
    } catch (error) { console.error('Error adding brand variant:', error); throw error; }
  }

  static async updateBrandVariant(masterItemId: string, variantIndex: number, updates: Partial<BrandVariant>): Promise<void> {
    try {
      const items = await this.getAllMasterItems();
      const itemIndex = items.findIndex(i => i.id === masterItemId);
      if (itemIndex === -1) return;
      const item = items[itemIndex];
      if (variantIndex >= item.variants.length) return;
      const variant = item.variants[variantIndex];
      const now = Date.now();
      if (updates.defaultPrice != null && (updates.defaultPrice !== variant.defaultPrice || updates.priceUnit && updates.priceUnit !== variant.priceUnit)) {
        variant.priceUnit = updates.priceUnit ?? variant.priceUnit;
        variant.priceHistory.push({ price: updates.defaultPrice, priceUnit: variant.priceUnit, date: now });
        variant.averagePrice = averageRate(variant.priceHistory, variant.priceUnit);
      }
      if (updates.brand != null) {
        const brand = brandBook(items.flatMap(p => p.variants.map(v => v.brand))).resolve(updates.brand);
        if (item.variants.some((v, i) => i !== variantIndex && brandKey(v.brand) === brandKey(brand))) {
          throw Error('Brand already exists');
        }
        variant.brand = brand;
      }
      if (updates.imageUri !== undefined) variant.imageUri = updates.imageUri;
      if (updates.defaultPrice != null) variant.defaultPrice = updates.defaultPrice;
      variant.updatedAt = now;
      item.updatedAt = now;
      await this.saveMasterItem(item);
    } catch (error) { console.error('Error updating brand variant:', error); throw error; }
  }

  // ============= MASTER ITEMS =============

  static async getAllMasterItems(): Promise<MasterItem[]> {
    try {
      if (!MASTER_ITEMS_DIR.exists) return [];
      const files = MASTER_ITEMS_DIR.list();
      const items: MasterItem[] = [];
      for (const file of files) {
        if (file instanceof FileSystem.File && file.name.endsWith('.json')) {
          try {
            const content = await file.text();
            items.push(JSON.parse(content));
          } catch { /* skip corrupt */ }
        }
      }
      return items.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) { console.error('Error getting master items:', error); return []; }
  }

  static async saveMasterItem(item: MasterItem): Promise<void> {
    try {
      if (!MASTER_ITEMS_DIR.exists) MASTER_ITEMS_DIR.create({ intermediates: true });
      const file = new FileSystem.File(MASTER_ITEMS_DIR, `${item.id}.json`);
      await file.write(JSON.stringify(item, null, 2));
    } catch (error) { console.error('Error saving master item:', error); throw error; }
  }

  static async deleteMasterItem(id: string): Promise<void> {
    try {
      const file = new FileSystem.File(MASTER_ITEMS_DIR, `${id}.json`);
      if (file.exists) file.delete();
    } catch (error) { console.error('Error deleting master item:', error); }
  }

  static async findOrCreateMasterItemsFromImport(
    importedItems: { name: string; brand: string; category?: string; requested?: Quantity }[]
  ): Promise<Map<string, { masterItemId: string; variantIndex: number; brand: string }>> {
    const existingItems = await this.getAllMasterItems();
    const result = new Map<string, { masterItemId: string; variantIndex: number; brand: string }>();
    const updatedItems = [...existingItems];
    const brandIndex = brandBook(existingItems.flatMap(p => p.variants.map(v => v.brand)));

    for (const imported of importedItems) {
      const nameKey = productKey(imported.name);
      // Shared lists may contain intentional spellings. Reuse exact local names only.
      const brand = brandIndex.resolve(imported.brand, false);
      brandIndex.names.set(brandKey(brand), brand);
      const mapKey = JSON.stringify([imported.name.trim(), imported.brand.trim()]);

      const existingItem = updatedItems.find(i => productKey(i.name) === nameKey);

      if (!existingItem) {
        // Create new master item
        const now = Date.now();
        const newItem: MasterItem = {
          id: `${now}_${Math.random().toString(36).slice(2, 8)}`,
          name: cleanName(imported.name),
          preferredUnit: imported.requested?.unit,
          category: imported.category,
          variants: [{
            brand,
            priceUnit: imported.requested?.unit,
            defaultPrice: 0,
            averagePrice: 0,
            priceHistory: [],
            createdAt: now,
            updatedAt: now,
          }],
          defaultVariantIndex: 0,
          createdAt: now,
          updatedAt: now,
        };
        await this.saveMasterItem(newItem);
        updatedItems.push(newItem);
        result.set(mapKey, { masterItemId: newItem.id, variantIndex: 0, brand });
      } else {
        const variantIdx = existingItem.variants.findIndex(
          v => brandKey(v.brand) === brandKey(brand)
        );
        if (variantIdx !== -1) {
          result.set(mapKey, { masterItemId: existingItem.id, variantIndex: variantIdx, brand: existingItem.variants[variantIdx].brand });
        } else {
          // Add new brand variant
          const now = Date.now();
          existingItem.variants.push({
            brand,
            priceUnit: imported.requested?.unit,
            defaultPrice: 0,
            averagePrice: 0,
            priceHistory: [],
            createdAt: now,
            updatedAt: now,
          });
          existingItem.updatedAt = now;
          await this.saveMasterItem(existingItem);
          result.set(mapKey, { masterItemId: existingItem.id, variantIndex: existingItem.variants.length - 1, brand });
        }
      }
    }
    return result;
  }

  // ============= SHOPPING LISTS =============

  static async getAllLists(): Promise<ShoppingList[]> {
    try {
      if (!LISTS_DIR.exists) return [];
      const files = LISTS_DIR.list();
      const lists: ShoppingList[] = [];
      for (const file of files) {
        if (file instanceof FileSystem.File && file.name.endsWith('.json')) {
          try {
            const content = await file.text();
            lists.push(JSON.parse(content));
          } catch { /* skip corrupt */ }
        }
      }
      return lists.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch (error) { console.error('Error getting lists:', error); return []; }
  }

  // Queue read-modify-write operations so fast taps cannot overwrite each other.
  private static edits: Promise<void> = Promise.resolve();

  private static editList<T>(edit: () => Promise<T>) {
    const result = this.edits.then(edit);
    this.edits = result.then(() => {}, () => {});
    return result;
  }

  static async getList(listId: string): Promise<ShoppingList> {
    const file = new FileSystem.File(LISTS_DIR, `${listId}.json`);
    return JSON.parse(await file.text());
  }

  static changeRequested(listId: string, masterItemId: string, change: Quantity | 1 | -1) {
    return this.editList(async () => {
      const list = await this.getList(listId);
      const item = list.items.find(i => i.masterItemId === masterItemId);
      if (!item) throw new Error('Missing list item');
      const prior = item.requested ?? ONE;
      const requested = typeof change === 'number' ? stepQuantity(prior, change) : change;
      if (!validQuantity(requested)) throw new Error('Invalid quantity');
      item.requested = requested;
      await this.saveList({ ...list, updatedAt: Date.now() });
      if (prior.unit !== requested.unit) {
        const file = new FileSystem.File(MASTER_ITEMS_DIR, masterItemId + '.json');
        if (file.exists) {
          const product: MasterItem = JSON.parse(await file.text());
          await this.saveMasterItem({ ...product, preferredUnit: requested.unit, updatedAt: Date.now() });
        }
      }
      return requested;
    });
  }

  static removeFromList(listId: string, masterItemId: string) {
    return this.editList(async () => {
      const list = await this.getList(listId);
      list.items = list.items.filter(i => i.masterItemId !== masterItemId);
      await this.saveList({ ...list, updatedAt: Date.now() });
    });
  }

  static quickAdd(listId: string, query: string) {
    return this.editList(async () => {
      const name = cleanName(query);
      if (!name) throw new Error('Missing product name');
      const catalog = await this.getAllMasterItems();
      let product = catalog.find(m => productKey(m.name) === productKey(name));
      if (!product) {
        const now = Date.now();
        product = {
          id: `${now}_${Math.random().toString(36).slice(2)}`,
          name, createdAt: now, updatedAt: now, defaultVariantIndex: 0,
          variants: [{ brand: 'no-brand', defaultPrice: 0, averagePrice: 0,
            priceHistory: [], createdAt: now, updatedAt: now }],
        };
        await this.saveMasterItem(product);
      }
      return this.appendProduct(listId, product, product.defaultVariantIndex);
    });
  }

  static addMasterItemToList(listId: string, masterItemId: string, variantIndex = 0) {
    return this.editList(async () => {
      const file = new FileSystem.File(MASTER_ITEMS_DIR, `${masterItemId}.json`);
      return this.appendProduct(listId, JSON.parse(await file.text()), variantIndex);
    });
  }

  private static async appendProduct(listId: string, masterItem: MasterItem, index: number) {
    const list = await this.getList(listId);
    const masterItemId = masterItem.id;
    if (list.items.some(i => i.masterItemId === masterItemId)) return false;
    const variantIndex = masterItem.variants[index] ? index : 0;
    const variant = masterItem.variants[variantIndex];
    const newItem: ShoppingListItem = {
      masterItemId,
      variantIndex,
      name: masterItem.name,
      brand: variant.brand,
      requested: { value: 1, unit: masterItem.preferredUnit ?? ONE.unit },
      priceUnit: variant.priceUnit,
      lastPrice: variant.defaultPrice,
      averagePrice: variant.averagePrice,
      priceAtAdd: variant.defaultPrice,
      imageUri: variant.imageUri,
      category: masterItem.category,
      addedAt: Date.now(),
    };
    await this.saveList({ ...list, items: [...list.items, newItem], updatedAt: Date.now() });
    return true;
  }

  static async saveList(list: ShoppingList): Promise<void> {
    try {
      const file = new FileSystem.File(LISTS_DIR, `${list.id}.json`);
      if (!LISTS_DIR.exists) LISTS_DIR.create({ intermediates: true });
      await file.write(JSON.stringify(list, null, 2));
    } catch (error) { console.error('Error saving list:', error); throw error; }
  }

  static saveReceiptList(list: ShoppingList, products: MasterItem[]) {
    return this.editList(async () => {
      const target = new FileSystem.File(LISTS_DIR, list.id + '.json');
      if (target.exists) throw Error('List already exists');
      const backups = new Map<FileSystem.File, string | undefined>();
      try {
        for (const product of products) {
          const file = new FileSystem.File(MASTER_ITEMS_DIR, product.id + '.json');
          backups.set(file, file.exists ? await file.text() : undefined);
          await this.saveMasterItem(product);
        }
        backups.set(target, undefined);
        await this.saveList(list);
      } catch (error) {
        for (const [file, original] of backups) {
          if (original != null) await file.write(original);
          else if (file.exists) file.delete();
        }
        throw error;
      }
    });
  }

  static async renameList(listId: string, newName: string): Promise<void> {
    const lists = await this.getAllLists();
    const list = lists.find(l => l.id === listId);
    if (!list) return;
    await this.saveList({ ...list, name: newName.trim(), updatedAt: Date.now() });
    // Also update the name in any active session for this list
    const session = await this.getActiveSession(listId);
    if (session) {
      await this.saveActiveSession({ ...session, listName: newName.trim() });
    }
  }

  static async deleteList(listId: string): Promise<void> {
    try {
      // Images can still belong to other lists and the catalog.
      const file = new FileSystem.File(LISTS_DIR, `${listId}.json`);
      if (file.exists) file.delete();
    } catch (error) { console.error('Error deleting list:', error); }
  }

  // ============= SESSIONS =============

  static async saveSession(session: ShoppingSession): Promise<void> {
    try {
      const file = new FileSystem.File(SESSIONS_DIR, `${session.id}.json`);
      if (!SESSIONS_DIR.exists) SESSIONS_DIR.create({ intermediates: true });
      await file.write(JSON.stringify(session, null, 2));
    } catch (error) { console.error('Error saving session:', error); throw error; }
  }

  static async getSessions(): Promise<ShoppingSession[]> {
    try {
      if (!SESSIONS_DIR.exists) return [];
      const files = SESSIONS_DIR.list();
      const sessions: ShoppingSession[] = [];
      for (const file of files) {
        if (file instanceof FileSystem.File && file.name.endsWith('.json')) {
          try {
            const content = await file.text();
            sessions.push(JSON.parse(content));
          } catch { /* skip corrupt */ }
        }
      }
      return sessions.sort((a, b) => b.date - a.date);
    } catch (error) { console.error('Error getting sessions:', error); return []; }
  }

  static async deleteSession(sessionId: string): Promise<void> {
    try {
      const file = new FileSystem.File(SESSIONS_DIR, `${sessionId}.json`);
      if (file.exists) file.delete();
    } catch (error) { console.error('Error deleting session:', error); }
  }

  // ============= ACTIVE SESSIONS (multiple, keyed by listId) =============

  static async saveActiveSession(session: ActiveSession): Promise<void> {
    try {
      const file = activeSessionFile(session.listId);
      await file.write(JSON.stringify(session, null, 2));
    } catch (error) { console.error('Error saving active session:', error); throw error; }
  }

  static async getActiveSession(listId: string): Promise<ActiveSession | null> {
    try {
      const file = activeSessionFile(listId);
      if (!file.exists) return null;
      return JSON.parse(await file.text());
    } catch { throw new Error("Could not read active trip"); }
  }

  static async getAllActiveSessions(): Promise<ActiveSession[]> {
    try {
      const docDir = new FileSystem.Directory(Paths.document);
      const files = docDir.list();
      const sessions: ActiveSession[] = [];
      for (const file of files) {
        if (file instanceof FileSystem.File && file.name.startsWith('active_session_') && file.name.endsWith('.json')) {
          try {
            const content = await file.text();
            sessions.push(JSON.parse(content));
          } catch { /* skip corrupt */ }
        }
      }
      return sessions;
    } catch { return []; }
  }

  static async clearActiveSession(listId: string): Promise<void> {
    try {
      const file = activeSessionFile(listId);
      if (file.exists) file.delete();
    } catch (error) { throw error; }
  }

  static async isListActivelyBeingShopped(listId: string): Promise<boolean> {
    return activeSessionFile(listId).exists;
  }

  // ============= PRICE HISTORY =============

  static async addPriceToHistory(
    masterItemId: string,
    variantIndex: number,
    price: number,
    listId?: string,
    listName?: string,
    receiptImageUri?: string,
    details?: Pick<PriceRecord, 'priceUnit' | 'purchased' | 'lineTotal'>,
  ): Promise<void> {
    try {
      const file = new FileSystem.File(MASTER_ITEMS_DIR, `${masterItemId}.json`);
      if (!file.exists) return;
      const item: MasterItem = JSON.parse(await file.text());
      if (!item.variants[variantIndex]) return;
      const variant = item.variants[variantIndex];
      const record: PriceRecord = { ...details, priceUnit: details?.priceUnit ?? variant.priceUnit, price, date: Date.now(), listId, listName, receiptImageUri };
      if (!variant.priceHistory) variant.priceHistory = [];
      const index = listId ? variant.priceHistory.findIndex(r => r.listId === listId) : -1;
      if (index < 0) variant.priceHistory.push(record);
      else variant.priceHistory[index] = record;
      variant.priceUnit = record.priceUnit ?? variant.priceUnit;
      variant.averagePrice = averageRate(variant.priceHistory, variant.priceUnit, price);
      variant.defaultPrice = price;
      variant.updatedAt = Date.now();
      item.updatedAt = Date.now();
      await this.saveMasterItem(item);
    } catch (error) { throw error; }
  }

  // ============= MIGRATION =============

  static async migrateExistingItems(): Promise<void> {
    try {
      const items = await this.getAllMasterItems();
      for (const item of items) {
        let needsSave = false;
        for (const variant of item.variants) {
          if (!variant.priceHistory) { variant.priceHistory = []; needsSave = true; }
          if (variant.averagePrice == null) {
            variant.averagePrice = variant.priceHistory.length
              ? averageRate(variant.priceHistory, variant.priceUnit, variant.defaultPrice)
              : variant.defaultPrice;
            needsSave = true;
          }
          if (!variant.createdAt) { variant.createdAt = item.createdAt || Date.now(); needsSave = true; }
          if (!variant.updatedAt) { variant.updatedAt = item.updatedAt || Date.now(); needsSave = true; }
        }
        if (needsSave) await this.saveMasterItem(item);
      }
    } catch (error) { console.error('Error migrating items:', error); }
  }

  // ============= IMAGES =============

  static async saveImage(uri: string, type: 'product' | 'receipt'): Promise<string> {
    try {
      const timestamp = Date.now();
      const filename = `${timestamp}.jpg`;
      const destDir = type === 'product' ? PRODUCTS_IMAGES_DIR : RECEIPTS_IMAGES_DIR;
      if (!destDir.exists) destDir.create({ intermediates: true });
      const manipulated = await ImageManipulator.manipulateAsync(
        uri, [{ resize: { width: 800 } }],
        { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
      );
      const srcFile = new FileSystem.File(manipulated.uri);
      const destFile = new FileSystem.File(destDir, filename);
      srcFile.copy(destFile);
      return destFile.uri;
    } catch (error) { console.error('Error saving image:', error); throw error; }
  }

  static async pickImage(): Promise<string | null> {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      alert('Camera permission is required to take photos');
      return null;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      return result.assets[0].uri;
    }
    return null;
  }

  static async cleanupOrphanedImages(): Promise<void> {
    // Abort before deleting anything if any file fails to load.
    const used = new Set<string>();
    const remember = (_key: string, value: unknown) => {
      if (typeof value === 'string' && value.startsWith('file:')) used.add(value);
      return value;
    };
    for (const dir of [LISTS_DIR, MASTER_ITEMS_DIR, SESSIONS_DIR, Paths.document]) {
      for (const file of dir.list()) {
        if (!(file instanceof FileSystem.File) || !file.name.endsWith('.json')) continue;
        if (dir.uri === Paths.document.uri && !file.name.startsWith('active_session')) continue;
        JSON.parse(await file.text(), remember);
      }
    }
    for (const dir of [PRODUCTS_IMAGES_DIR, RECEIPTS_IMAGES_DIR]) {
      for (const file of dir.list()) {
        if (file instanceof FileSystem.File && !used.has(file.uri) &&
            file.modificationTime && file.modificationTime < Date.now() - 86400000) file.delete();
      }
    }
  }
}
