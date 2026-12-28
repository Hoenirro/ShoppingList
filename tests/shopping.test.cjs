const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');

// Isolate Expo and React Native. No device documents or project config are read.
function load(name, dependencies = {}, extension = '.ts', dev = false) {
  const source = readFileSync(__dirname + '/../' + name + extension, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', '__DEV__', js)(id => {
    if (!(id in dependencies)) throw Error('Unknown dependency ' + id);
    return dependencies[id];
  }, exports, dev);
  return exports;
}

const data = {
  '../data/brands.json': { default: require('../data/brands.json') },
  '../data/products.json': { default: require('../data/products.json') },
  '../data/stores.json': { default: require('../data/stores.json') },
  '../data/receiptLabels.json': { default: require('../data/receiptLabels.json') },
};
const dictionary = load('utils/dictionary', data);
const receiptDictionary = load('utils/receiptDictionary', { ...data, './dictionary': dictionary, './categories': load('utils/categories') });
const qty = load('utils/quantity');
const trip = load('utils/trip', { './quantity': qty });
const { amount, restorePrices, tripTotals, reconcileTrip } = trip;
const format = load('utils/shoplistFormat', { './quantity': qty, './dictionary': dictionary });

test('Android development and preview use sample ads and production validates the AdMob app ID', () => {
  // Evaluate config with synthetic variables and a stub for dotenv.
  const source = readFileSync(__dirname + '/../app.config.js', 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  function androidId(profile, id, platform = 'android') {
    const result = {};
    const env = { EAS_BUILD_PLATFORM: platform, EAS_BUILD_PROFILE: profile, ADMOB_APP_ID: id };
    new Function('process', 'require', 'exports', js)({ env }, name => assert.equal(name, 'dotenv/config'), result);
    return result.default.expo.plugins.find(p => p[0] === 'react-native-google-mobile-ads')[1].androidAppId;
  }
  const sample = 'ca-app-pub-3940256099942544~3347511713';
  const appId = 'ca-app-pub-0000000000000000~1234567890';
  const bannerId = appId.replace('~', '/');
  assert.equal(androidId('development'), sample);
  assert.equal(androidId('development', bannerId), sample);
  assert.equal(androidId('preview'), sample);
  assert.equal(androidId('preview', appId), sample);
  const profiles = require('../eas.json').build;
  assert.equal(profiles.preview.env.EXPO_PUBLIC_USE_TEST_ADS, 'true');
  assert.notEqual(profiles.production.env?.EXPO_PUBLIC_USE_TEST_ADS, 'true');
  assert.equal(androidId('production', appId), appId);
  assert.throws(() => androidId('production', bannerId), /ADMOB_APP_ID/);
  assert.throws(() => androidId('production'), /ADMOB_APP_ID/);
  assert.doesNotThrow(() => androidId('production', undefined, 'ios'));
});

function sandbox() {
  const files = new Map();
  class File {
    constructor(...parts) {
      this.uri = parts.map(p => p.uri ?? p).join('/');
      this.name = this.uri.split('/').pop();
      this.modificationTime = 1;
    }
    get exists() { return files.has(this.uri); }
    write(value) { files.set(this.uri, value); }
    async text() { return files.get(this.uri); }
    delete() { files.delete(this.uri); }
  }
  class Directory extends File {
    get exists() { return true; }
    list() {
      return [...files.keys()].filter(path => path.slice(0, path.lastIndexOf('/')) === this.uri)
        .map(path => new File(path));
    }
  }
  const fs = { File, Directory, Paths: { document: new Directory('file:///docs'), cache: new Directory('file:///tmp') } };
  const storage = load('utils/storage', {
    './dictionary': dictionary,
    './quantity': qty, 'expo-file-system': fs, 'expo-image-picker': {}, 'expo-image-manipulator': {},
  });
  const { ShareListService } = load('utils/shareList', {
    './quantity': qty, 'expo-file-system': fs, 'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async () => {} }, 'expo-document-picker': {},
    './shoplistFormat': format, './storage': storage,
  });
  return { store: storage.ShoppingListStorage, ShareListService, files };
}

test('zero is valid, comma decimals work and invalid prices fail', () => {
  assert.equal(amount('0.00'), 0);
  assert.equal(amount('1,05'), 1.05);
  for (const text of ['-1', 'Infinity', '1.234', '3x', '']) assert.equal(amount(text), undefined);
});

test('resume old and new trips, keeping zero and unchecked prices', () => {
  const items = [{ masterItemId: 'a', variantIndex: 0, lastPrice: 5 },
    { masterItemId: 'b', variantIndex: 0, lastPrice: 3 }];
  const checkedItems = { a_0: { checked: true, price: 0 } };
  const prices = restorePrices({ items, checkedItems, itemPrices: { b_0: 7 } });
  assert.deepEqual(prices, { a_0: 0, b_0: 7 });
  assert.deepEqual(tripTotals(items, checkedItems, prices), { estimated: 7, actual: 0 });
  assert.equal(restorePrices({ items, checkedItems }).a_0, 0);
});

test('rapid adds reuse exact names and preserve all distinct products', async () => {
  const { store } = sandbox();
  await store.saveList({ id: 'x', items: [] });
  await Promise.all(['Milk', 'Bananas', ' milk ', 'Eggs'].map(n => store.quickAdd('x', n)));
  const list = await store.getList('x');
  assert.deepEqual(list.items.map(i => i.name), ['Milk', 'Bananas', 'Eggs']);
  assert.equal(list.items[0].lastPrice, 0);
  assert.equal((await store.getAllMasterItems()).length, 3);
  await store.removeFromList('x', list.items[0].masterItemId);
  assert.equal((await store.getList('x')).items.length, 2);
});

test('invalid attachments never partially create products', async () => {
  const { ShareListService, files } = sandbox();
  for (const bad of ['{', 'null', JSON.stringify({version: 3, list: {name:'X', items:[]}}),
    JSON.stringify({version: 2, list: {name:'X', items:[{ name:'Milk' }, { name:12 }]}}),
    'x'.repeat(format.MAX_BYTES + 1)]) {
    await assert.rejects(ShareListService.parseAndSave(bad));
  }
  assert.equal(files.size, 0);
});

test('imports resolve local IDs, keep the original list and reuse products', async () => {
  const { store, ShareListService } = sandbox();
  const file = JSON.stringify({ version: 2, list: { name: 'Market',
    items: [{name:'Beans', brand:'Local', masterItemId:'foreign'}] } });
  const a = await ShareListService.parseAndSave(file);
  const b = await ShareListService.parseAndSave(file);
  assert.notEqual(a.id, b.id);
  const first = (await store.getList(a.id)).items[0];
  assert.notEqual(first.masterItemId, 'foreign');
  assert.equal(first.masterItemId, (await store.getList(b.id)).items[0].masterItemId);
});

test('cleanup protects active and completed receipts, history and shared images', async () => {
  const { store, files } = sandbox();
  const image = name => 'file:///docs/images/' + name + '.jpg';
  for (const name of ['receipts/a', 'receipts/b', 'receipts/c', 'products/shared', 'products/unused'])
    files.set(image(name), 'jpeg');
  await store.saveActiveSession({ listId: 'x', receiptImageUri: image('receipts/a') });
  await store.saveSession({ id: 'y', receiptImageUri: image('receipts/b') });
  await store.saveMasterItem({ id:'m', variants: [{ imageUri:image('products/shared'),
    priceHistory:[{ receiptImageUri:image('receipts/c') }] }] });
  await store.saveList({ id:'z', items:[{ imageUri:image('products/shared') }] });
  await store.deleteList('z');
  files.set('file:///docs/sessions/broken.json', '{');
  await assert.rejects(store.cleanupOrphanedImages());
  assert.ok(files.has(image('products/unused')));
  files.delete('file:///docs/sessions/broken.json');
  await store.cleanupOrphanedImages();
  assert.ok(!files.has(image('products/unused')));
  for (const name of ['receipts/a', 'receipts/b', 'receipts/c', 'products/shared'])
    assert.ok(files.has(image(name)));
});

test('saving a trip twice does not double its price history', async () => {
  const { store } = sandbox();
  await store.saveMasterItem({ id:'a', name:'Milk', variants:[{priceHistory:[]}] });
  for (const price of [4, 0]) await store.addPriceToHistory('a', 0, price, 'trip', 'Store', 'receipt');
  const variant = (await store.getAllMasterItems())[0].variants[0];
  assert.equal(variant.priceHistory.length, 1);
  assert.equal(variant.averagePrice, 0);
  assert.equal(variant.priceHistory[0].receiptImageUri, 'receipt');
});

test('brand selection survives an earlier variant being removed', () => {
  const { refreshProduct } = trip;
  const item = { brand: 'B', variantIndex: 1, lastPrice: 5 };
  const product = { variants: [{ brand:'B', defaultPrice:0 }, { brand:'C', defaultPrice:10 }] };
  const fresh = refreshProduct(item, product);
  assert.equal(fresh.variantIndex, 0);
  assert.equal(fresh.lastPrice, 0);
});

test('quick add picks the catalog default brand', async () => {
  const { store } = sandbox();
  await store.saveList({id:'x', items:[]});
  await store.saveMasterItem({id:'a', name:'Tea', defaultVariantIndex:1,
    variants:[{brand:'A',defaultPrice:1},{brand:'B',defaultPrice:2}]});
  await store.quickAdd('x', 'tea');
  assert.equal((await store.getList('x')).items[0].brand, 'B');
});

test('cancel immediately, then check two items independently', async () => {
  const { usePendingChecks } = load('hooks/usePendingChecks', {
    react: { useState: value => [value, () => {}], useRef: current => ({current}), useCallback: fn => fn },
    'react-native': { Easing: { linear: x => x }, Animated: { Value: class { stopAnimation() {} }, timing: () => ({start() {}}) } },
  });
  const pending = usePendingChecks();
  const completed = [];
  const start = key => pending.startPendingCheck(key, 10, () => completed.push(key));
  start('a');
  assert.equal(pending.cancelPendingCheck('a'), true);
  start('b');
  start('b');
  start('c');
  start('d');
  pending.cancelPendingCheck('d');
  await new Promise(resolve => setTimeout(resolve, 25));
  assert.deepEqual(completed, ['b','c']);
});

test('interrupted trip reads cannot silently replace unreadable data', async () => {
  const { store, files } = sandbox();
  files.set('file:///docs/active_session_x.json', '{');
  await assert.rejects(store.getActiveSession('x'));
  assert.equal(files.get('file:///docs/active_session_x.json'), '{');
});

test('first launch seeds one basket and never duplicates it', async () => {
  const { store } = sandbox();
  await store.initialize();
  await store.initialize();
  const lists = await store.getAllLists();
  assert.equal(lists.length, 1);
  assert.equal(lists[0].items.length, 36);
  const ids = new Set((await store.getAllMasterItems()).map(product => product.id));
  assert.ok(lists[0].items.every(item => ids.has(item.masterItemId)));
});

test('a checked brand switch keeps the timestamp, updates totals and survives a reload', () => {
  const milk = { masterItemId: 'milk', variantIndex: 0, brand: 'A', lastPrice: 4 };
  const bread = { masterItemId: 'bread', variantIndex: 0, brand: 'Store', lastPrice: 2 };
  const session = {
    items: [milk, bread],
    checkedItems: { milk_0: { checked: true, price: 4, checkedAt: 123 } },
    itemPrices: { milk_0: 4, bread_0: 0 },
  };
  for (const price of [0, 6.25]) {
    const items = [{ ...milk, variantIndex: 1, brand: 'B', lastPrice: price }, bread];
    const updated = reconcileTrip(items, session);
    assert.deepEqual(updated.checkedItems, { milk_1: { checked: true, price, checkedAt: 123 } });
    assert.deepEqual(updated.itemPrices, { milk_1: price, bread_0: 0 });
    assert.equal(tripTotals(items, updated.checkedItems, updated.itemPrices).actual, price);
    assert.deepEqual(reconcileTrip(items, { ...updated, items }), updated);
  }
});

test('an edited zero price survives a brand reordering and the check stays on the product', () => {
  const old = { masterItemId: 'a', variantIndex: 2, brand: 'Local', lastPrice: 8 };
  const session = {
    items: [old], checkedItems: { a_2: { checked: true, price: 0, checkedAt: 42 } },
    itemPrices: { a_2: 0 },
  };
  const updated = reconcileTrip([{ ...old, variantIndex: 0 }], session);
  assert.deepEqual(updated.checkedItems, { a_0: { checked: true, price: 0, checkedAt: 42 } });
  assert.deepEqual(updated.itemPrices, { a_0: 0 });
});

test('editing the only brand updates the default price on a checked product', () => {
  const old = { masterItemId: 'a', variantIndex: 0, brand: 'no-brand', lastPrice: 0 };
  const updated = reconcileTrip([{ ...old, brand: 'Local', lastPrice: 2.99 }], {
    items: [old], checkedItems: { a_0: { checked: true, price: 0, checkedAt: 42 } },
  });
  assert.equal(updated.itemPrices.a_0, 2.99);
  assert.deepEqual(updated.checkedItems.a_0, { checked: true, price: 2.99, checkedAt: 42 });
});

test('legacy unbranded products show as Generic without renaming store brands', () => {
  const { brandLabel } = load('utils/brands');
  assert.equal(brandLabel('no-brand'), 'Generic');
  assert.equal(brandLabel(''), 'Generic');
  assert.equal(brandLabel('Store Brand'), 'Store Brand');
});

// Exercise the rendered controls without loading a native Android runtime.
test('checked items expose price, quantity, edit and brand controls in both layouts', () => {
  const react = require('react');
  const { ShoppingListRow } = load('components/ShoppingListRow', {
    react, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'view', Text: 'text', TouchableOpacity: 'button',
      Animated: { View: 'view' }, StyleSheet: { create: styles => styles } },
    './ProductThumbnail': { ProductThumbnail: 'thumbnail' },
    './QuantityControl': { QuantityControl: 'quantity' }, '../utils/quantity': qty,
    '../utils/brands': load('utils/brands'),
  }, '.tsx');
  for (const grid of [false, true]) {
    for (const multiple of [false, true]) {
      const calls = [];
      const variants = [{ brand: 'no-brand', defaultPrice: 0 }];
      if (multiple) variants.push({ brand: 'Local', defaultPrice: 4 });
      const purchase = { quantity: measure(0.5, 'kg'), total: 0 };
      const row = ShoppingListRow.type({
        grid, item: { name: 'Loose leaf jasmine green tea', variantIndex: 0, brand: 'no-brand', lastPrice: 0, requested: measure(3) },
        purchase, onQuantityChange: change => calls.push(change),
        isChecked: true, price: 0, theme: {}, c: {}, masterItem: { variants },
        onEditItem: () => calls.push('edit'), onPriceTap: () => calls.push('price'),
        onBrandTap: () => calls.push('brands'),
        onToggleCheck: () => calls.push('toggle'),
      });
      const controls = [];
      function collect(element) {
        if (!react.isValidElement(element)) return;
        if (element.type === 'quantity') controls.push(element.props);
        if (!element.props.disabled && (element.props.onPress || element.props.onEdit)) controls.push(element.props);
        react.Children.forEach(element.props.children, collect);
      }
      collect(row);
      controls.find(control => control.onEdit).onEdit();
      controls.find(control => control.accessibilityLabel?.startsWith('Edit price')).onPress();
      controls.find(control => control.accessibilityLabel?.includes('brand of')).onPress();
      assert.deepEqual(calls, multiple ? ['edit', 'price', 'brands'] : ['edit', 'price', 'edit']);
      const quantity = controls.find(control => control.onChange);
      assert.equal(quantity.compact, grid);
      assert.equal(quantity.purchase, purchase);
      quantity.onChange(1);
      assert.equal(calls.at(-1), 1);
      assert.equal(controls.filter(control => control.accessibilityRole === 'checkbox').length, 1);
    }
  }
});


test('brand popup shows the actual price and supports switching, adding, editing and dismissal', () => {
  const react = require('react');
  const { BrandPicker } = load('components/BrandPicker', {
    react, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'view', Text: 'text', TouchableOpacity: 'button', Image: 'image',
      Modal: 'modal', Pressable: 'pressable', ScrollView: 'scroll', StyleSheet: { create: styles => styles } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../theme/ThemeContext': { useTheme: () => ({ theme: {} }) },
    '../utils/brands': load('utils/brands'),
    '../utils/quantity': qty,
    '../utils/categories': { getCategoryEmoji: () => 'T' },
  }, '.tsx');
  const product = { name: 'Tea', variants: [
    { brand: 'no-brand', defaultPrice: 2.50 }, { brand: 'Local', defaultPrice: 5 },
  ] };
  for (const selectedIndex of [0, undefined]) {
    const calls = [], buttons = [];
    const modal = BrandPicker({
      product, selectedIndex, currentPrice: 0, onSelect: i => calls.push(i),
      onClose: () => calls.push('close'), onEdit: () => calls.push('edit'),
    });
    function visit(node) {
      if (!react.isValidElement(node)) return;
      if (node.props.onPress) buttons.push(node.props);
      react.Children.forEach(node.props.children, visit);
    }
    visit(modal);
    const options = buttons.filter(b => b.accessibilityLabel?.includes('$'));
    assert.equal(options.length, 2);
    const adding = selectedIndex === undefined;
    assert.equal(options[0].accessibilityLabel, adding ? 'Add Generic, $2.50' : 'Generic, $0.00');
    assert.equal(options[0].accessibilityState?.checked, adding ? undefined : true);
    options[0].onPress();
    assert.deepEqual(calls.splice(0), adding ? ['close', 0] : ['close']);
    options[1].onPress();
    assert.deepEqual(calls.splice(0), ['close', 1]);
    buttons.find(b => b.accessibilityLabel === 'Edit product').onPress();
    assert.deepEqual(calls.splice(0), ['close', 'edit']);
    modal.props.onRequestClose();
    assert.deepEqual(calls, ['close']);
  }
});

const { countTrips, filterTrips } = load('utils/history');
const trips = [
  { id: '1', listId: 'milk', listName: 'Weekly' },
  { id: '2', listId: 'snacks', listName: 'Weekly' },
  { id: '3', listId: 'milk', listName: 'Before rename' },
  { id: '4', listId: 'bulk', listName: 'Weekly Costco' },
];

test('history badges and shortcuts are specific to a completed list, including earlier names', () => {
  const counts = countTrips(trips);
  assert.equal(counts.get('milk'), 2);
  assert.equal(counts.get('snacks'), 1);
  assert.equal(counts.has('new'), false);
  const list = { listId: 'milk', listName: 'Weekly' };
  assert.deepEqual(filterTrips(trips, null, list), [trips[0], trips[2]]);
  assert.deepEqual(filterTrips(trips, '', list), trips);
  assert.deepEqual(filterTrips(trips, 'Weekly', list), [trips[0], trips[1], trips[3]]);
});

test('history search accepts partial names, ignores case and whitespace, and clears to all trips', () => {
  assert.deepEqual(filterTrips(trips, null), trips);
  assert.deepEqual(filterTrips(trips, '  CoST  '), [trips[3]]);
  assert.deepEqual(filterTrips(trips, 'missing'), []);
  assert.deepEqual(filterTrips(trips, '   '), trips);
  assert.deepEqual(filterTrips([], ''), []);
});

const { summarizeTrips, inPeriod, categoryShares } = load('utils/history');
const receipts = [
  { ...trips[0], total: 4.29, items: [
    { masterItemId: 'a', category: 'Produce', price: 3, checked: true },
    { masterItemId: 'b', category: null, price: 0, checked: true },
  ] },
  { ...trips[1], total: 0, items: [
    { masterItemId: 'c', price: 1, checked: true },
    { masterItemId: 'd', price: 10, checked: false },
  ] },
  { ...trips[2], total: 0.1, items: [
    { masterItemId: 'deleted', price: 0, checked: true },
    { masterItemId: 'a', price: 3, checked: false },
  ] },
];
const catalog = new Map([['a', 'Other'], ['b', 'Other'], ['c', 'Dairy']]);

test('history groups by list ID, uses paid totals including zero and separates full from incomplete', () => {
  const all = summarizeTrips(receipts, 'All', catalog);
  assert.equal(all.paid, 439);
  assert.equal(all.average, 146);
  assert.deepEqual(all.counts, { All: 3, Full: 1, Incomplete: 2 });
  assert.deepEqual(all.lists.map(l => [l.listName, l.listId, l.paid, l.trips, l.full]), [
    ['Weekly', 'milk', 439, 2, 1], ['Weekly', 'snacks', 0, 1, 0],
  ]);
  const full = summarizeTrips(receipts, 'Full', catalog);
  assert.equal(full.paid, 429);
  assert.equal(full.hasLegacyItems, false);
  assert.deepEqual(full.trips.map(t => t.bought), [2]);
  const incomplete = summarizeTrips(receipts, 'Incomplete', catalog);
  assert.deepEqual(incomplete.counts, all.counts);
  assert.deepEqual(incomplete.trips.map(t => t.bought), [1, 1]);
  assert.equal(incomplete.average, 5);
  assert.equal(incomplete.items, 2);
});

test('category shares use checked prices and preserve category snapshots over catalog changes', () => {
  const all = summarizeTrips(receipts, 'All', catalog);
  assert.equal(all.cents, 400);
  assert.equal(all.items, 4);
  assert.equal(all.hasLegacyItems, true);
  assert.deepEqual(categoryShares(all, 'Spend').map(c => [c.name, c.percent]), [
    ['Produce', 75], ['Dairy', 25], ['Uncategorized', 0],
  ]);
  assert.deepEqual(categoryShares(all, 'Items').map(c => [c.name, c.percent]), [
    ['Uncategorized', 50], ['Dairy', 25], ['Produce', 25],
  ]);
});

test('empty and unchecked trips are incomplete and zero-price purchases still count', () => {
  const empty = summarizeTrips([
    { ...trips[0], total: 0, items: [] },
    { ...trips[1], total: 0, items: [{ checked: false, price: 10 }] },
  ], 'All', catalog);
  assert.equal(empty.counts.Incomplete, 2);
  assert.deepEqual(categoryShares(empty, 'Items'), []);
  assert.equal(summarizeTrips([], 'All', catalog).average, 0);
  const free = summarizeTrips([receipts[2]], 'All', catalog);
  assert.deepEqual(categoryShares(free, 'Spend'), []);
  assert.equal(categoryShares(free, 'Items')[0].percent, 100);
});

test('history date ranges include the entire first local day and work with list search', () => {
  const now = new Date(2026, 2, 12, 12).getTime();
  const start = new Date(2026, 2, 6).getTime();
  const dated = receipts.map((trip, i) => ({ ...trip, date: [now, start, start - 1][i] }));
  assert.deepEqual(inPeriod(dated, 0, now), dated);
  assert.deepEqual(inPeriod(dated, 7, now), dated.slice(0, 2));
  const milk = filterTrips(dated, null, { listId: 'milk', listName: 'Weekly' });
  assert.deepEqual(inPeriod(milk, 7, now), [dated[0]]);
});

const themes = load('theme/theme');

test('preset and custom themes retain readable text on headers, controls and cards', () => {
  function luminance(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(channel => {
      const value = parseInt(channel, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const combinations = [];
  for (const { name: background } of themes.colorChoices('background', false)) {
    for (const { name: header } of themes.colorChoices('header', false)) {
      for (const { name: accent } of themes.colorChoices('accent', false)) {
        combinations.push(themes.customTheme({ background, header, accent }));
      }
    }
  }
  assert.equal(combinations.length, 216);
  for (const t of [...themes.THEMES, ...combinations]) {
    const id = t.id + ' ' + t.bg;
    const c = themes.makeCommonStyles(t);
    const backdrop = themes.screenBackground(t);
    assert.ok(backdrop.experimental_backgroundImage.includes(t.headerBg + ' 0%'));
    assert.equal(c.screen.backgroundColor, 'transparent');
    assert.equal(c.toolbar.backgroundColor, 'transparent');
    assert.equal(c.card.borderColor, 'transparent');
    for (const [fg, bg] of [
      [t.headerText, t.headerBg], [t.headerTint, t.headerBg], [t.text, t.headerBg],
      [t.text, t.card], [t.textMuted, t.chip], [t.textSubtle, t.card],
      [t.accent, t.chip], [t.danger, t.chip], [t.placeholder, t.inputBg],
      [t.chipText, t.chip], [t.chipSelectedText, t.chipSelected], [t.success, t.card],
      [t.accentText, t.accent], [t.successText, t.success], [c.dangerButtonText.color, t.danger],
    ]) {
      const a = luminance(fg), b = luminance(bg);
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(contrast >= 4.5, id + ' ' + fg + ' on ' + bg + ' contrast ' + contrast);
    }
  }
});

test('four presets plus Custom switch live, retaining swatches across preset changes', () => {
  const react = require('react');
  assert.equal(themes.DEFAULT_THEME_ID, 'signature');
  assert.deepEqual(themes.THEMES.map(t => t.id), ['signature', 'black-cherry', 'blush', 'honey']);
  assert.deepEqual(themes.THEMES.map(t => t.dark), [true, true, false, false]);
  let current = themes.DEFAULT_THEME_ID, colors = themes.DEFAULT_COLORS;
  const ThemeScreen = load('screens/ThemeScreen', {
    react, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'view', ScrollView: 'scroll', Text: 'text', StatusBar: 'status',
      TouchableOpacity: 'button', StyleSheet: { create: styles => styles } },
    '../theme/theme': themes,
    '../theme/ThemeContext': { useTheme: () => ({
      theme: current === 'custom' ? themes.customTheme(colors) : themes.THEMES.find(t => t.id === current),
      themeId: current, colors, setThemeId: async (id, next) => { current = id; colors = next; },
    }) },
  }, '.tsx').default;
  function render() {
    const options = [];
    function visit(element) {
      if (!react.isValidElement(element)) return;
      if (typeof element.type === 'function') return visit(element.type(element.props));
      if (element.props.accessibilityRole === 'radio') options.push(element.props);
      react.Children.forEach(element.props.children, visit);
    }
    visit(ThemeScreen());
    assert.equal(options.length, current === 'custom' ? 23 : 5);
    assert.equal(options.slice(0, 5).filter(p => p.accessibilityState.checked).length, 1);
    return options;
  }
  for (const [i, id] of ['signature', 'black-cherry', 'blush', 'honey', 'custom'].entries()) {
    render()[i].onPress();
    assert.equal(current, id);
    assert.equal(render()[i].accessibilityState.checked, true);
  }
  for (const label of ['Background, Mist', 'Top gradient, Ruby', 'Buttons & highlights, Violet']) {
    render().find(p => p.accessibilityLabel === label).onPress();
  }
  render()[0].onPress();
  render()[4].onPress();
  assert.deepEqual(colors, { background: 'Mist', header: 'Ruby', accent: 'Violet' });
  assert.equal(themes.customTheme(colors).dark, false);
});

test('saved custom settings round-trip and unknown or malformed swatches fall back safely', () => {
  const colors = { background: 'Plum', header: 'Green', accent: 'Rose' };
  assert.deepEqual(themes.readColors(JSON.stringify(colors)), colors);
  for (const invalid of [null, 'bad', 'null', '{}', JSON.stringify({ ...colors, accent: 'constructor' })]) {
    assert.deepEqual(themes.readColors(invalid), themes.DEFAULT_COLORS);
  }
});

test('theme provider restores custom colors and replaces retired selections with Signature', async () => {
  const saved = new Map();
  const storage = {
    multiGet: async keys => keys.map(k => [k, saved.get(k) ?? null]),
    multiSet: async entries => entries.forEach(([k, v]) => saved.set(k, v)),
  };
  async function start() {
    let state = null, pending = true;
    const { ThemeProvider } = load('theme/ThemeContext', {
      react: {
        createContext: () => ({ Provider: 'provider' }),
        useState: () => [state, next => { state = next; }],
        useEffect: fn => { if (pending) { pending = false; fn(); } },
      },
      'react/jsx-runtime': require('react/jsx-runtime'),
      '@react-native-async-storage/async-storage': { default: storage },
      './theme': themes,
    }, '.tsx');
    const render = () => ThemeProvider({ children: null }).props.value;
    assert.equal(render().ready, false);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(render().ready, true);
    return render();
  }
  assert.equal((await start()).themeId, 'signature');
  saved.set('@shopping_theme_id', 'midnight');
  assert.equal((await start()).themeId, 'signature');
  saved.set('@shopping_theme_id', 'black-cherry');
  const cherry = await start();
  assert.equal(cherry.themeId, 'black-cherry');
  const colors = { background: 'Cream', header: 'Blue', accent: 'Ruby' };
  await cherry.setThemeId('custom', colors);
  const restored = await start();
  assert.deepEqual(restored.theme, themes.customTheme(colors));
  await restored.setThemeId('blush');
  const light = await start();
  assert.equal(light.themeId, 'blush');
  assert.deepEqual(light.colors, colors);
});

const measure = (value, unit = 'pc') => ({ value, unit });
const apples = {
  masterItemId: 'apple', name: 'Apples', variantIndex: 0, brand: 'A',
  lastPrice: 3.8, priceUnit: 'kg', requested: measure(3),
};

test('exact amounts support local decimal separators and all listed units, without negative or zero quantities', () => {
  for (const [, group] of qty.UNIT_GROUPS) {
    for (const unit of group) assert.deepEqual(qty.parseQuantity(' 0,125 ', unit), measure(0.125, unit));
  }
  for (const text of ['1.0001', '0', '-1', '1e2', '9999999', '1,2.3', '']) {
    assert.equal(qty.parseQuantity(text, 'kg'), undefined);
  }
  assert.deepEqual(qty.stepQuantity(measure(1), -1), measure(1));
  assert.deepEqual(qty.stepQuantity(measure(0.1, 'L'), 1), measure(1.1, 'L'));
});

test('unit pricing converts compatible measures and never guesses from count or package to weight', () => {
  assert.equal(qty.linePrice(apples), undefined);
  assert.equal(qty.linePrice(apples, { quantity: measure(650, 'g') }), 2.47);
  assert.equal(qty.linePrice(apples, { quantity: measure(1, 'bag') }), undefined);
  assert.equal(qty.linePrice(apples, { total: 0 }), 0);
  assert.equal(qty.linePrice({ lastPrice: 2.99, priceUnit: 'L', requested: measure(500, 'mL') }), 1.5);
  assert.equal(qty.linePrice({ lastPrice: 4, priceUnit: 'dozen', requested: measure(6) }), 2);
  assert.equal(qty.linePrice({ lastPrice: 12, priceUnit: 'lb', requested: measure(8, 'oz') }), 6);
  assert.equal(qty.linePrice({ lastPrice: 0, requested: measure(2) }), 0);
  assert.equal(qty.linePrice({ lastPrice: 7 }), 7);
});

test('planned quantities persist, rapid changes accumulate and later lists remember just the unit', async () => {
  const { store } = sandbox();
  for (const id of ['a', 'b']) await store.saveList({ id, items: [] });
  await store.quickAdd('a', 'Yogurt');
  const [row] = (await store.getList('a')).items;
  assert.deepEqual(row.requested, qty.ONE);
  await store.changeRequested('a', row.masterItemId, measure(0.25, 'kg'));
  await Promise.all([1, 1, 1, -1].map(n => store.changeRequested('a', row.masterItemId, n)));
  assert.deepEqual((await store.getList('a')).items[0].requested, measure(2.25, 'kg'));
  await store.quickAdd('b', 'Yogurt');
  assert.deepEqual((await store.getList('b')).items[0].requested, measure(1, 'kg'));
  await assert.rejects(store.changeRequested('a', row.masterItemId, measure(-3)));
});

test('checkout retains planned pieces, purchased grams and unit rate across restarts', async () => {
  const { store } = sandbox();
  const session = {
    listId: 'groceries', items: [apples], purchases: { apple: { quantity: measure(650, 'g') } },
    checkedItems: { apple_0: { checked: true, checkedAt: 99 } },
  };
  await store.saveActiveSession({ ...session, ...reconcileTrip([apples], session) });
  const loaded = await store.getActiveSession(session.listId);
  const resumed = reconcileTrip([apples], loaded);
  assert.equal(resumed.itemPrices.apple_0, 2.47);
  assert.equal(tripTotals([apples], resumed.checkedItems, resumed.itemPrices).actual, 2.47);
  const snapshot = trip.tripLine(apples, loaded);
  assert.deepEqual(snapshot.requested, measure(3));
  assert.deepEqual(snapshot.purchased, measure(650, 'g'));
  assert.equal(snapshot.price, 2.47);
  assert.equal(trip.checkoutRate(apples, loaded).price, 3.8);
  assert.equal(trip.checkoutRate(apples, { ...loaded, checkedItems: {} }), undefined);
  assert.equal(trip.tripLine(apples, { ...loaded, checkedItems: {} }).purchased, undefined);
  const other = { ...apples, variantIndex: 1, brand: 'B', lastPrice: 6 };
  loaded.purchases.apple.total = 0;
  assert.equal(reconcileTrip([apples], loaded).itemPrices.apple_0, 0);
  const switched = reconcileTrip([other], loaded);
  assert.equal(switched.itemPrices.apple_1, 3.9);
  assert.equal(switched.checkedItems.apple_1.checkedAt, 99);
});

test('a manual total stays fixed and price history averages comparable units only', async () => {
  const { store } = sandbox();
  const milk = { masterItemId: 'milk', variantIndex: 0, priceUnit: 'carton', lastPrice: 6, requested: measure(2, 'carton') };
  await store.saveMasterItem({ id: 'milk', name: 'Milk', variants: [{ priceHistory: [{ price: 1 }, { price: 18, priceUnit: 'pack' }] }] });
  assert.equal(qty.linePrice(milk), 12);
  const rate = qty.purchaseRate(milk, { total: 10 });
  assert.equal(rate.price, 5);
  assert.equal(qty.linePrice(milk, { quantity: measure(4, 'carton'), total: 10 }), 10);
  assert.equal(qty.purchaseRate(milk, { total: 0 }).price, 0);
  for (let retry = 0; retry < 2; retry++) {
    await store.addPriceToHistory('milk', 0, rate.price, 't1', 'Weekly', undefined, rate);
  }
  const [variant] = (await store.getAllMasterItems())[0].variants;
  assert.equal(variant.priceHistory.length, 3);
  assert.equal(variant.priceUnit, 'carton');
  assert.equal(variant.defaultPrice, 5);
  assert.equal(variant.averagePrice, 5);
  assert.equal(variant.priceHistory[2].lineTotal, 10);
  assert.deepEqual(variant.priceHistory[2].purchased, measure(2, 'carton'));
});

test('sharing round-trips quantity only, defaults legacy files and rejects malformed measurements before writes', async () => {
  const { store, ShareListService, files } = sandbox();
  const source = { name: 'Market', items: [{ ...apples, requested: measure(1.25, 'kg') }] };
  await ShareListService.exportList(source);
  const content = [...files.values()][0];
  assert.equal(JSON.parse(content).list.items[0].lastPrice, undefined);
  const imported = await ShareListService.parseAndSave(content);
  assert.deepEqual((await store.getList(imported.id)).items[0].requested, measure(1.25, 'kg'));
  for (const version of [1, 2]) {
    const old = JSON.stringify({ version, list: { name: 'Old', items: [{ name: 'Milk' }] } });
    assert.deepEqual(format.parseShoplist(old).items[0].requested, qty.ONE);
  }
  const before = [...files.entries()];
  for (const requested of [null, measure(0), measure('2'), measure(0.00001), measure(2, 'unknown')]) {
    const bad = JSON.stringify({ version: 2, list: { name:'Bad', items: [{name:'X'}, {name:'Y', requested}] } });
    await assert.rejects(ShareListService.parseAndSave(bad));
  }
  assert.deepEqual([...files.entries()], before);
});

test('editing a plan during a trip keeps the already checked quantity and the fixed total', () => {
  const milk = { ...apples, priceUnit: 'pc', lastPrice: 2, requested: measure(3) };
  const session = {
    items: [milk], purchases: { apple: { total: 5 } },
    checkedItems: { apple_0: { checked: true, checkedAt: 42 } },
  };
  const next = { ...milk, requested: measure(4) };
  const resumed = reconcileTrip([next], session);
  const saved = trip.tripLine(next, resumed);
  assert.deepEqual(saved.requested, measure(4));
  assert.deepEqual(saved.purchased, measure(3));
  assert.equal(saved.price, 5);
  assert.equal(tripTotals([next], resumed.checkedItems, {}).estimated, 8);
});

test('a missing compatible rate is different from a deliberate zero and never overwrites the kg price', () => {
  const session = { checkedItems: { apple_0: { checked: true } }, purchases: {} };
  assert.equal(trip.tripLine(apples, session).unpriced, true);
  assert.equal(trip.checkoutRate(apples, session), undefined);
  session.purchases.apple = { quantity: measure(3), total: 0 };
  assert.equal(trip.tripLine(apples, session).unpriced, undefined);
  assert.equal(trip.checkoutRate(apples, session), undefined);
  const different = { ...apples, lastPrice: 2, priceUnit: 'pc' };
  session.purchases.apple = { quantity: measure(650, 'g'), total: 2.47 };
  const inferred = trip.checkoutRate(different, session);
  assert.equal(inferred.priceUnit, 'kg');
  assert.ok(Math.abs(inferred.price - 3.8) < 1e-8);
});

test('quantity editor supports steppers, measured purchases, clearing totals, invalid input and cancel', () => {
  const react = require('react');
  const state = [];
  let cursor;
  const { QuantityControl } = load('components/QuantityControl', {
    react: { useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], next => { state[index] = next; }];
    } },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': {
      View: 'view', TouchableOpacity: 'button', Text: 'text', TextInput: 'input', Modal: 'modal',
      ScrollView: 'scroll', KeyboardAvoidingView: 'keyboard', Platform: { OS: 'android' },
      Keyboard: { dismiss() {} }, StyleSheet: { create: styles => styles },
    },
    '../theme/ThemeContext': { useTheme: () => ({ theme: themes.THEMES[0] }) },
    '../theme/theme': themes, '../utils/trip': trip, '../utils/quantity': qty,
  }, '.tsx');
  const calls = [];
  function render() {
    cursor = 0;
    const controls = new Map();
    function visit(element) {
      if (!react.isValidElement(element)) return;
      if (typeof element.type === 'function') return visit(element.type(element.props));
      const props = element.props;
      if (props.onPress || props.onChangeText) controls.set(props.accessibilityLabel ?? props.children.props.children, props);
      react.Children.forEach(props.children, visit);
    }
    visit(QuantityControl({ item: apples, shopping: true, purchase: { total: 9 },
      onChange: (...args) => calls.push(args) }));
    return controls;
  }
  render().get('Increase purchased quantity for Apples').onPress();
  render().get('Decrease purchased quantity for Apples').onPress();
  assert.deepEqual(calls.splice(0), [[1], [-1]]);
  const open = () => render().get('Edit purchased quantity for Apples, 3 pcs').onPress();
  open();
  render().get('Cancel').onPress();
  assert.deepEqual(calls, []);
  open();
  assert.equal(render().has('carton'), false);
  render().get('More units').onPress();
  assert.equal(render().get('Fewer units').accessibilityState.expanded, true);
  render().get('carton').onPress();
  assert.equal(render().get('More units').accessibilityState.expanded, false);
  assert.equal(render().get('carton').accessibilityState.checked, true);
  assert.deepEqual(calls, []);
  render().get('Quantity').onChangeText('0');
  assert.equal(render().get('Apply').disabled, true);
  render().get('kg').onPress();
  render().get('Quantity').onChangeText('0,65');
  render().get('Clear fixed total').onPress();
  assert.equal(render().get('Override item total').placeholder, '$2.47');
  render().get('Apply').onPress();
  assert.deepEqual(calls, [[measure(0.65, 'kg'), undefined]]);
});

const { receiptText, parseReceipt } = load('utils/receipt', { './quantity': qty, './receiptDictionary': receiptDictionary });
const classifier = load('utils/receiptClassifier');
const receiptModel = require('../data/receiptModel.json');
const receiptTools = load('utils/receiptMatching', {
  './quantity': qty, './trip': trip, './dictionary': dictionary, './receiptDictionary': receiptDictionary,
  './receiptClassifier': classifier, '../data/receiptModel.json': receiptModel,
});

test('offline classifier covers the bilingual dictionary and refuses ambiguous or unrelated descriptions', () => {
  const labels = data['../data/products.json'].default.map(p => p.name);
  assert.deepEqual(new Set(receiptModel.names), new Set(labels));
  for (const [input, expected] of [
    ['Sunflwr 0il', 'Sunflower oil'], ['BNLSS CHCKN BRST', 'Boneless chicken breast'],
    ['FROMAG CHEDDAR', 'Cheddar cheese'], ['SDLESS RED GRP', 'Seedless red grapes'],
  ]) assert.equal(classifier.predictReceiptProduct(input, receiptModel), expected, input);
  for (const input of ['Raisins', '???', 'TREE RIPENED PEA', 'SELECTION LARGE', 'UNKNOWN RECEIPT TEXT',
    'SUNSET HOTHOUSE', 'Chicken shampoo', '1.165 kg @ $6.59/kg', 'TOTAL 42.00', 'milk 1234']) {
    assert.equal(classifier.predictReceiptProduct(input, receiptModel), undefined, input);
  }
  assert.notEqual(classifier.predictReceiptProduct('Milk chocolate', receiptModel), 'Chocolate milk');
  const mixed = receiptTools.matchReceipt(parseReceipt('Milk chocolate 1.99\nRAISINS 2.00').lines, [], []);
  assert.equal(mixed[0].name, 'Milk chocolate');
  assert.equal(mixed[1].selected, false);
});

test('suggestions preserve OCR evidence and never enter a list or personal memory without confirmation', () => {
  const lines = parseReceipt('Unico SUNFLWR 0IL 4.25\nSDLESS RED GRP\n0.500 kg @ 4.00/kg 2.00\nBread 1.50').lines;
  const rows = receiptTools.matchReceipt(lines, [], [], undefined, 'Metro');
  assert.deepEqual(rows.slice(0, 2).map(r => [r.name, r.brand, r.selected, r.status]), [
    ['Sunflower Oil', 'Unico', false, 'Suggested'], ['Seedless Red Grapes', 'no-brand', false, 'Suggested'],
  ]);
  assert.equal(rows[0].label, 'Unico SUNFLWR 0IL');
  assert.equal(rows[1].total, 2);
  assert.deepEqual(rows[1].quantity, measure(0.5, 'kg'));
  const skipped = receiptTools.receiptList('Weekly', rows, []);
  assert.deepEqual(skipped.list.items.map(i => i.name), ['Bread']);
  assert.deepEqual(receiptTools.rememberMatches([], rows, skipped.list.items).map(a => a.label), ['bread']);
  rows[0].selected = true;
  const saved = receiptTools.receiptList('Weekly', rows, []);
  const learned = receiptTools.rememberMatches([], rows, saved.list.items, 'Metro');
  const next = receiptTools.matchReceipt(lines, saved.products, learned, undefined, 'Metro');
  assert.equal(next[0].status, 'Remembered');
  assert.equal(next[0].selected, true);
  assert.equal(next[1].selected, false);
});

test('classifier defers to retailer rules, confirmed corrections, and the checked brand', () => {
  const lines = parseReceipt('Unico SUNFLWR 0IL 4.25\nPORK TENDERL 6.00\nSUNSET HOTHOUSE 1.00').lines;
  const checked = [{ masterItemId: 'oil', name: 'Sunflower Oil', brand: 'Unico' }];
  const rows = receiptTools.matchReceipt(lines, [], [], checked);
  assert.equal(rows[0].id, 'oil');
  assert.equal(rows[0].selected, false);
  assert.equal(rows[1].id, undefined);
  const other = receiptTools.matchReceipt(lines, [], [], [{ ...checked[0], brand: 'Other' }]);
  assert.equal(other[0].id, undefined);
  const metro = receiptTools.matchReceipt(lines, [], [], undefined, 'Metro');
  assert.equal(metro[1].status, 'New');
  assert.equal(metro[1].selected, true);
  assert.equal(metro[2].status, 'Unmatched');
  const aliases = [{ label: 'unico sunflwr 0il', id: 'pantry', brand: 'Unico', store: 'Metro' }];
  const catalog = [{ id: 'pantry', name: 'Cooking Oil', variants: [{ brand: 'Unico' }] }];
  assert.equal(receiptTools.matchReceipt(lines, catalog, aliases, undefined, 'Metro')[0].name, 'Cooking Oil');
});

test('No Frills flag cleanup preserves OCR, amounts and the original alias on repeat visits', () => {
  const input = 'N0 FR1LLS\nNN DISH BRUSH BL HMRJ 2.25\nAVOCADOS MRJ 3.50\nGREEN LENTILS MR. 0.00\nDL MNT MNG NCTR HRJ 1.99';
  const store = receiptDictionary.identifyStore(input);
  assert.equal(store, 'No Frills');
  const { lines } = parseReceipt(input);
  for (const retailer of [store, '']) {
    const rows = receiptTools.matchReceipt(lines, [], [], undefined, retailer);
    assert.deepEqual(rows.map(r => [r.name, r.brand, r.total, r.selected]), [
      ['Dish Brush', 'No Name', 2.25, true], ['Avocados', 'no-brand', 3.50, true],
      ['Green Lentils', 'no-brand', 0, true], ['Mango Nectar', 'Del Monte', 1.99, true],
    ]);
    assert.equal(rows[0].label, 'NN DISH BRUSH BL HMRJ');
  }
  const catalog = [{ id: 'brush', name: 'My Dish Scrubber', variants: [{ brand: 'No Name' }] }];
  const remembered = [{ label: 'nn dish brush bl hmrj', store, id: 'brush', brand: 'No Name' }];
  const [first] = receiptTools.matchReceipt(lines, catalog, remembered, undefined, store);
  assert.equal(first.name, 'My Dish Scrubber');
  const stale = [{ ...catalog[0], name: lines[0].label }];
  const [corrected] = receiptTools.matchReceipt(lines, stale, remembered, undefined, store);
  assert.equal(corrected.name, 'Dish Brush');
  assert.equal(first.status, 'Remembered');
  assert.equal(receiptTools.matchReceipt(lines, [], [], undefined, 'Metro')[1].selected, false);
  assert.equal(receiptTools.matchReceipt([lines[1]], [], [])[0].selected, false);
  assert.equal(receiptDictionary.identifyStore('Metro\nNO FRILLS 2.00'), 'Metro');
});

test('confirmed retailer labels distinguish products from short ambiguous descriptions and OCR totals', () => {
  const { lines, paid } = parseReceipt('Metro\nPORK TILNDERL 1.00\nTREE RIPENED PER 2.00\nSUBTDTAL 3.00\nTOTAL 3.00');
  const rows = receiptTools.matchReceipt(lines, [], [], undefined, 'Metro');
  assert.deepEqual(rows.map(r => [r.name, r.selected]), [['Pork Tenderloin', true], ['', false]]);
  assert.equal(paid, 3);
  const items = parseReceipt('CORONA HMRJ 1.00\nPC ITALIAN STYL MRJ 2.00\nBLK T MRJ 4.00\nHS SHANP00 HMRJ 3.00');
  const choices = receiptTools.matchReceipt(items.lines, [], [], undefined, 'No Frills');
  assert.deepEqual(choices.map(r => [r.name, r.brand, r.selected]), [
    ['', '', false], ['', "President's Choice", false], ['Black Tea', 'no-brand', true],
    ['Shampoo', 'Head & Shoulders', true],
  ]);
});

test('Metro needs the dairy heading before suggesting eggs and never carries it into produce', () => {
  const { lines } = parseReceipt('Metro\nSELECTION LARGE 2.99\nDAIRY\nSELECTION LARGE\n9.99\nPRODUCE\nSELECTION LARGE 5.00');
  const rows = receiptTools.matchReceipt(lines, [], [], undefined, 'Metro');
  assert.deepEqual(rows.map(r => [r.status, r.name, r.selected]), [
    ['Unmatched', '', false], ['Suggested', 'Large Eggs', false], ['Unmatched', '', false],
  ]);
  assert.equal(rows[1].total, 9.99);
  const catalog = [{ id: 'eggs', name: 'Large Eggs', variants: [{ brand: 'Selection' }] }];
  const aliases = [{ label: 'selection large', id: 'eggs', brand: 'Selection', store: 'Metro' }];
  const repeat = receiptTools.matchReceipt(lines, catalog, aliases, undefined, 'Metro');
  assert.deepEqual(repeat.map(r => r.selected), [false, true, false]);
});

test('brand-specific shorthand stays optional on No Frills receipts, including cropped photos', () => {
  const { lines } = parseReceipt('DUHA kb dk rd sm HMRJ 3.00\nss frutas crsp 2.00\nBread 1.50');
  for (const store of ['No Frills', '']) {
    const rows = receiptTools.matchReceipt(lines, [], [], undefined, store);
    assert.deepEqual(rows.slice(0, 2).map(r => [r.name, r.brand, r.status, r.selected]), [
      ['Dark Red Kidney Beans', 'Dunya Harvest', 'Suggested', false],
      ['Crisps', 'SS Frutas', 'Suggested', false],
    ]);
    assert.deepEqual(receiptTools.receiptList('Review', rows, []).list.items.map(i => i.name), ['Bread']);
    assert.deepEqual(receiptTools.rememberMatches([], rows.slice(0, 2), [], store), []);
  }
});

test('additional Metro descriptions use shopping names and avoid guessing from truncated fruit labels', () => {
  const labels = ['UNTCO SUNFL.0IL', 'LEAN GR0UND BEEF', 'TREE RIPENED PEA', 'IRRS.MAPLE BELG.',
    'SEL.EC.CINNAMON', 'LAY S LIGH. SALT.', 'BAUDUC.CHOC. CHIP', 'COSMIC CRISP APP',
    'GRANNY SMITH APP', 'ROY.NUTS DRIED C', 'SPRING LETT.MIX', 'TS FETA CHEESE T'];
  const rows = receiptTools.matchReceipt(labels.map(label => ({ label, total: 1 })), [], [], undefined, 'Metro');
  assert.deepEqual(rows.filter(r => r.selected).map(r => r.name), [
    'Sunflower Oil', 'Lean Ground Beef', 'Frozen Maple Belgian Waffles', 'Cinnamon', 'Lightly Salted Potato Chips',
    'Chocolate Chip Mini Panettone', 'Cosmic Crisp Apples', 'Granny Smith Apples', 'Spring Mix', 'Feta Cheese',
  ]);
  assert.equal(rows[2].status, 'Unmatched');
  assert.equal(rows[9].status, 'Suggested');
  assert.equal(rows[7].brand, 'no-brand');
  assert.equal(rows[8].brand, 'no-brand');
  assert.equal(rows[6].brand, 'Bauducco');
});

test('public and reviewed spellings help new suggestions without auto-accepting predictions or package changes', () => {
  assert.ok(new Set(receiptModel.names).size >= 1500);
  assert.ok(require('../scripts/public-receipt-labels.json').flatMap(([, ...labels]) => labels).length > 1000);
  const labels = ['ACORN SQSH', 'ALMD BUTTER', 'CHIIPS ORIGL', 'CLRX BLCH 121OZ', 'LYSOL APC 40OZ', 'MILK 2L'];
  const lines = labels.map(label => ({ label, total: 2.75 }));
  const rows = receiptTools.matchReceipt(lines, [], [], undefined, 'Walmart');
  assert.deepEqual(rows.map(r => r.name), ['Acorn Squash', 'Almond Butter', 'Original Potato Chips',
    'Bleach', 'All Purpose Cleaner', 'Milk']);
  assert.ok(rows.slice(0, 3).every(r => r.status === 'Suggested'));
  assert.ok(rows.every((r, i) => !r.selected && r.label === labels[i]));
  assert.equal(rows[3].brand, 'Clorox');
  assert.equal(rows[4].brand, 'Lysol');
  assert.throws(() => receiptTools.receiptList('Test', rows, []), /select at least one product/);
});

test('receipt names keep catalog spelling and separate a complete product from a shorter catalog match', () => {
  const labels = ['BUTTER COOKIES', 'AVOCADOS', 'FREE RANGE EGGS', 'BLEUETS SURGELÉS'];
  const catalog = [{ id: 'butter', name: 'Butter', variants: [{ brand: 'no-brand' }] },
    { id: 'avocados', name: 'AvOcAdOs', variants: [{ brand: 'no-brand' }] }];
  const rows = receiptTools.matchReceipt(labels.map(label => ({ label, total: 1 })), catalog, []);
  assert.deepEqual(rows.map(r => r.name), ['Butter Cookies', 'AvOcAdOs', 'Free Range Eggs', 'Frozen Blueberries']);
  assert.equal(rows[0].id, undefined);
  assert.equal(rows[0].selected, false);
  assert.equal(rows[1].id, 'avocados');
  assert.equal(rows[3].selected, false);
});

test('receipt OCR reorders separate price columns and compensates for camera tilt', () => {
  const fragment = (text, x, y) => ({ text, x, y, height: 12, slope: 0.1 });
  const text = receiptText([
    fragment('1.00', 260, 36), fragment('2.50', 260, 56),
    fragment('MILK', 10, 11), fragment('BREAD', 10, 31),
  ]);
  assert.equal(text, 'MILK 1.00\nBREAD 2.50');
});

test('tilted product rows keep the correct prices when the OCR price column reports zero slope', () => {
  const rows = [['APPLES', '2.00'], ['BREAD', '3.00'], ['MILK', '4.00'], ['TOTAL', '9.00']];
  for (const slope of [-0.08, 0, 0.08]) {
    const fragments = rows.flatMap(([name, price], i) => [
      { text: name, x: 10, y: 20 * i + 10 * slope, height: 13, slope },
      { text: price, x: 270, y: 20 * i + 270 * slope, height: 13, slope: 0 },
    ]);
    const receipt = parseReceipt(receiptText(fragments.reverse()));
    assert.deepEqual(receipt.lines.map(line => [line.label, line.total]), [['APPLES', 2], ['BREAD', 3], ['MILK', 4]]);
    assert.equal(receipt.paid, 9);
  }
});

test('tax registration headers, price flags and widely spaced totals survive OCR', () => {
  const result = parseReceipt('Metro\nHST R000000000\nMilk 3.50 G\nS U B T O T A L 3 .50\nT 0 T A L 3 .50');
  assert.equal(result.paid, 3.5);
  assert.equal(result.subtotalMismatch, false);
  assert.deepEqual(result.lines.map(line => [line.label, line.total]), [['Milk', 3.5]]);
});

test('receipt parser separates quantity, line total, coupons, taxes and amount paid', () => {
  const r = parseReceipt([
    'Store 123', 'Cashier 1', '000123456789 APPLES', '0.650 kg @ $3.80/kg 2.47',
    'Milk 2 @ 1.50 3.00 H', 'Promo -0.25', 'COUPON -0.50',
    'Subtotal 4.72', 'HST 0.10', 'TOTAL $4.82', 'VISA 4.82', 'Change 0.00', 'You saved 0.75',
  ].join('\n'));
  assert.deepEqual(r.lines, [
    { label: 'APPLES', quantity: measure(0.65, 'kg'), total: 2.47 },
    { label: 'Milk', quantity: measure(2), total: 2.75, discount: 0.25 },
  ]);
  assert.equal(r.paid, 4.82);
  assert.equal(r.adjustments, 0.5);
});

test('receipt parser understands decimals, split rates and package sizes without inventing weights', () => {
  const r = parseReceipt('MILK 4L $4.20\n2 x BREAD 3,99\nGRAPES 0.5 kg @ 4.00/kg\n2.00\nEGGS 0.00\nTOTAL 10,19');
  assert.equal(r.lines.length, 4);
  assert.equal(r.lines[0].label, 'MILK 4L');
  assert.equal(r.lines[0].quantity, undefined);
  assert.deepEqual(r.lines[1].quantity, measure(2));
  assert.deepEqual(r.lines[2].quantity, measure(0.5, 'kg'));
  assert.equal(r.lines[3].total, 0);
  assert.equal(r.paid, 10.19);
  assert.equal(parseReceipt('TOTAL 0.00').paid, 0);
  assert.equal(parseReceipt('No product prices\nVISA 1.23').lines.length, 0);
});

test('a paid receipt never replaces its total with change or a zero balance', () => {
  const text = 'Milk 4.30\nSubtotal\n4.30\nTotal\n$4.30\nVISA 4.30\nBalance Due 0.00';
  const result = parseReceipt(text);
  assert.equal(result.paid, 4.30);
  assert.equal(result.subtotalMismatch, false);
  assert.equal(parseReceipt('Milk 4.30\nDEBIT 4.30\nBALANCE DUE 0.00').paid, undefined);
  assert.equal(parseReceipt('BREAD 2.00\nCASH 5.00\nCHANGE 3.00\nAmount due 0.00').paid, undefined);
  assert.equal(parseReceipt('Milk 0.00\nSUBTOTAL 0.00\nTOTAL 0.00').paid, 0);
  assert.equal(parseReceipt('GRAND TOTAL\n$4,30').paid, 4.30);
});

test('contradictory totals stay out of checkout and missing lines raise a subtotal warning across stores', () => {
  const receipt = parseReceipt('Walmart\nBread 3.50\nSubtotal 3.50\nHST 0.45\nTotal 39.50');
  assert.equal(receipt.paid, undefined);
  assert.equal(receipt.unverifiedTotal, 39.50);
  assert.equal(parseReceipt('Milk 3.00\nSubtotal 3.00\nTotal 0.03').paid, undefined);
  assert.equal(parseReceipt('Milk 3.00\nTotal 3.00\nTotal 30.00').paid, undefined);
  const incomplete = parseReceipt('Bread 3.50\nSubtotal 4.50\nGST 0.20\nPST 0.25\nTotal 4.95');
  assert.equal(incomplete.subtotalMismatch, true);
  assert.equal(incomplete.paid, 4.95);
  const valid = parseReceipt('Bread 3.50\nCOUPON -0.50\nSUBTOTAL 3.00\n3.00 HST (13.000)% 0.39\nTOTAL 3.39');
  assert.equal(valid.subtotalMismatch, false);
  assert.equal(valid.paid, 3.39);
  assert.equal(parseReceipt('Bread 3.50\nPromo 0.50\nSubtotal 3.50').lines[0].total, 3.50);
  assert.equal(parseReceipt('Bread 3.50\nPromo -0.50\nSubtotal 3.00').lines[0].total, 3);
});

test('rates require compatible units and cannot leak into another named product', () => {
  const input = 'Milk 3.00\n2 @ 4.00\nBread 8.00\nApples 2.00 kg\nEggs 0.00';
  const items = parseReceipt(input).lines;
  assert.deepEqual(items.map(l => l.label), ['Milk', 'Bread', 'Eggs']);
  assert.equal(items[1].quantity, undefined);
  assert.equal(parseReceipt('BEEF 1 kg @ 3.00/lb 3.00').lines.length, 0);
  assert.equal(parseReceipt('BEEF\n1 kg @ 3.00/lb 3.00').lines.length, 0);
  assert.deepEqual(parseReceipt('BEEF\n1.2 kg @ $5.00/kg\n6.00').lines[0].quantity, measure(1.2, 'kg'));
  assert.deepEqual(parseReceipt('Bread 4.00\n2 @ $2.00').lines[0].quantity, measure(2));
  assert.equal(parseReceipt('2.00 HST (13.000)% 0.26\nTOTAL 2.26').lines.length, 0);
});

test('receipt matches only checked products, leaving uncertain matches and missing products optional', () => {
  const milk = { masterItemId: 'm', name: 'Milk', brand: 'Local' };
  const lines = parseReceipt('Apple 1.23\nMLK 4.20\nSalt 1.99').lines;
  const rows = receiptTools.matchReceipt(lines, [], [], [apples, milk]);
  assert.deepEqual(rows.map(r => r.status), ['Matched', 'Review', 'Unmatched']);
  assert.deepEqual(rows.map(r => r.selected), [true, false, false]);
  assert.equal(rows[1].id, 'm');
  const aliases = receiptTools.rememberMatches([], rows, [apples, milk]);
  assert.equal(aliases.length, 1);
  rows[1].selected = true;
  const remembered = receiptTools.rememberMatches(aliases, rows, [apples, milk]);
  assert.equal(receiptTools.matchReceipt(lines, [], remembered, [milk])[1].status, 'Remembered');
  assert.equal(receiptTools.matchReceipt(lines, [], remembered, [{ ...milk, brand: 'Other' }])[1].status, 'Review');
  assert.equal(receiptTools.matchReceipt(lines, [], remembered, [])[1].selected, false);
});

test('receipt checkout updates checked purchases, preserves manual entries and planned amounts, and is repeatable', () => {
  const milk = { ...apples, name: 'Milk', masterItemId: 'milk', lastPrice: 3, priceUnit: 'pc' };
  const items = [apples, milk];
  const session = { items, checkedItems: { apple_0: { checked: true }, milk_0: { checked: true } },
    purchases: { milk: { quantity: measure(2), total: 4 } } };
  const rows = receiptTools.matchReceipt(parseReceipt('Apples 0.650 kg @ 3.80/kg 2.47\nUnknown 1.00').lines, [], [], items);
  const updated = receiptTools.receiptPurchases(items, session, rows);
  assert.deepEqual(updated.purchases.apple, { quantity: measure(0.65, 'kg'), total: 2.47 });
  assert.deepEqual(updated.purchases.milk, session.purchases.milk);
  assert.equal(updated.checkedItems.apple_0.price, 2.47);
  assert.equal(tripTotals(items, updated.checkedItems, updated.itemPrices).actual, 6.47);
  assert.equal(session.purchases.apple, undefined);
  assert.deepEqual(trip.tripLine(apples, updated).requested, measure(3));
  assert.deepEqual(receiptTools.receiptPurchases(items, { ...session, ...updated }, rows), updated);
  assert.throws(() => receiptTools.receiptPurchases(items, { ...session, checkedItems: {} }, rows));
});

test('repeated receipt lines combine once, including zero and compatible units', () => {
  const rows = receiptTools.matchReceipt(parseReceipt('Milk 0.00\nMILK 1.75\nBREAD 2.99').lines, [], []);
  const { list, products } = receiptTools.receiptList('Friday', rows, [], 100);
  assert.equal(list.items.length, 2);
  assert.deepEqual(list.items[0].requested, measure(2));
  assert.equal(products[0].variants[0].defaultPrice, 0.875);
  assert.equal(qty.linePrice(list.items[0]), 1.75);
  rows[0].quantity = measure(0.75, 'kg');
  rows[1].quantity = measure(250, 'g');
  assert.deepEqual(receiptTools.combineLines(rows)[0].quantity, measure(1, 'kg'));
  rows[1].quantity = measure(1, 'L');
  assert.throws(() => receiptTools.combineLines(rows), /compatible units/);
  assert.throws(() => receiptTools.receiptList('Empty', [], []));
});

test('incompatible scans stay optional without blocking other items or losing compatible quantities', () => {
  const raw = 'Metro\nNATREL FINFILT.2 3.20\nLACTAN PU.MILK2% 3.20\nBread 1.50\nBread 1.50';
  const rows = receiptTools.matchReceipt(parseReceipt(raw).lines, [], [], undefined, 'Metro');
  assert.deepEqual(rows.map(r => r.selected), [false, false, true, true]);
  assert.equal(rows[0].conflict, true);
  const { list } = receiptTools.receiptList('Test', rows, []);
  assert.equal(list.items.length, 1);
  assert.deepEqual(list.items[0].requested, measure(2));
  rows[0].selected = true;
  assert.equal(receiptTools.conflictsWithSelection(rows[0], { ...rows[1], selected: true }), true);
  assert.equal(receiptTools.conflictsWithSelection(rows[0], rows[2]), false);
  assert.equal(receiptTools.receiptList('Test', rows, []).list.items[0].brand, 'Natrel');
  const units = parseReceipt('Apples 3.00\nApples 0.5 kg @ 2.00/kg 1.00');
  assert.ok(receiptTools.matchReceipt(units.lines, [], []).every(r => r.conflict && !r.selected));
});

test('receipt list reuses products and adds brands without inventing trips or overwriting catalog prices', async () => {
  const { store } = sandbox();
  await store.saveList({ id: 'old', items: [] });
  await store.quickAdd('old', 'Milk');
  const catalog = await store.getAllMasterItems();
  const rows = receiptTools.matchReceipt(parseReceipt('MILK 3.49\nCRACKERS 1.00').lines, catalog, []);
  assert.equal(rows[0].status, 'Matched');
  const reused = receiptTools.receiptList('Reuse', rows, catalog);
  assert.equal(reused.products.length, 1);
  assert.equal(reused.list.items[0].masterItemId, catalog[0].id);
  assert.equal(reused.list.items[0].lastPrice, 0);
  rows[0].brand = 'Local';
  const { products, list } = receiptTools.receiptList('Fresh', rows, catalog);
  assert.equal(catalog[0].variants.length, 1);
  assert.equal(list.items[0].variantIndex, 1);
  await store.saveReceiptList(list, products);
  assert.equal((await store.getAllMasterItems()).length, 2);
  assert.equal((await store.getList(list.id)).items[0].lastPrice, 3.49);
  assert.deepEqual(await store.getSessions(), []);
  assert.equal((await store.getAllMasterItems()).find(p => p.name === 'Milk').variants[1].priceHistory.length, 0);
});

test('failed receipt list creation rolls back new products and brand additions', async () => {
  const { store, files } = sandbox();
  await store.saveList({ id: 'old', items: [] });
  await store.quickAdd('old', 'Tea');
  const catalog = await store.getAllMasterItems();
  const rows = receiptTools.matchReceipt(parseReceipt('Tea 1.50\nBread 1.25').lines, catalog, []);
  rows[0].brand = 'Local';
  const { list, products } = receiptTools.receiptList('Test', rows, catalog);
  const before = [...files];
  store.saveList = async () => { throw Error('Disk full'); };
  await assert.rejects(store.saveReceiptList(list, products), /Disk full/);
  assert.deepEqual([...files], before);
});

test('a known brand on a different product requires confirmation before adding the variant', () => {
  const catalog = [
    { id: 't', name: 'Tea', defaultVariantIndex: 0, variants: [{ brand: 'Local' }] },
    { id: 'm', name: 'Milk', defaultVariantIndex: 0, variants: [{ brand: 'no-brand' }] },
  ];
  const [row] = receiptTools.matchReceipt(parseReceipt('LOCAL MILK 3.50').lines, catalog, []);
  assert.equal(row.id, 'm');
  assert.equal(row.brand, 'Local');
  assert.equal(row.selected, false);
  const saved = receiptTools.receiptList('Test', [{ ...row, selected: true }], catalog);
  assert.equal(saved.products[0].variants[1].brand, 'Local');
  assert.equal(saved.list.items[0].lastPrice, 3.5);
});

test('trip summary keeps the scanned amount across reopening until the cart total changes', () => {
  const state = [];
  const { useCompletionModal } = load('hooks/useCompletionModal', {
    react: { useMemo: fn => fn(), useCallback: fn => fn, useState(value) {
      const index = state.push(value) - 1;
      return [value, next => { state[index] = next; }];
    } }, '../utils/trip': trip,
  });
  for (const [price, expected] of [[3, '3.25'], [4, '4.00']]) {
    state.length = 0;
    const hook = useCompletionModal({ items: [apples] }, { apple_0: { checked: true } },
      { apple_0: price }, trip.itemKey, { amount: 3.25, cartTotal: 3 });
    hook.openModal();
    assert.equal(state[3], expected);
  }
});

test('receipt reader works with an optional native module and remembers only confirmed product links', async () => {
  const data = new Map();
  const reader = native => load('utils/receiptScanner', {
    expo: { requireOptionalNativeModule: () => native },
    'expo-image-picker': { launchImageLibraryAsync: async () => ({ canceled: true }) },
    '@react-native-async-storage/async-storage': { default: {
      setItem: async (key, value) => data.set(key, value), getItem: async key => data.get(key),
    } },
    './receipt': { receiptText }, './receiptMatching': receiptTools,
  });
  const oldBuild = reader({ take() {} });
  assert.equal(oldBuild.canScan, false);
  await assert.rejects(oldBuild.readPhoto('file:///receipt.jpg'), /paste/);
  const scanner = reader({ scanReceipt: async () => [{ text: 'APPLE 3.99', x: 1, y: 1, height: 10, slope: 0 }] });
  assert.equal(scanner.canScan, true);
  assert.equal(await scanner.pickReceipt(false), undefined);
  const input = await scanner.readPhoto('file:///receipt.jpg');
  assert.equal(input, 'APPLE 3.99');
  const rows = receiptTools.matchReceipt(parseReceipt(input).lines, [], [], [apples]);
  await scanner.saveMatches(rows, [apples]);
  assert.deepEqual(await scanner.loadMatches(), [{ id: 'apple', brand: 'A', label: 'apple' }]);
});

test('mock photo through saved list and checkout keeps weights, discounts, paid amount and checked scope separate', async () => {
  const { store } = sandbox();
  const basket = [
    ['Metro'], ['PRODUCE'], ['PREMIUM BANANA'], ['0.600 kg @ $2.00/kg', '1.20'],
    ['Saving', '0.60'], ['(2)COKE BOTTLE H'], ['2 @ $3.00', '6.00'], ['MULTIPLE BUY', '-1.00'],
    ['BREAD', '3.50'], ['SELECTION LARGE', '2.50'], ['BTL DEPOSIT', '0.20'],
    ['SUBTOTAL', '12.40'], ['HST', '0.65'], ['TOTAL', '13.05'], ['DEBIT', '13.05'],
  ];
  const fragments = basket.flatMap(([label, price], i) => [
    { text: label, x: 20, y: i * 20 - 1, height: 12, slope: -0.05 },
    ...(price ? [{ text: price, x: 420, y: i * 20 - 21, height: 12, slope: 0 }] : []),
  ]).reverse();
  const reader = load('utils/receiptScanner', {
    expo: { requireOptionalNativeModule: () => ({ scanReceipt: async () => fragments }) },
    'expo-image-picker': {}, '@react-native-async-storage/async-storage': {},
    './receipt': { receiptText }, './receiptMatching': receiptTools,
  });
  const text = await reader.readPhoto('file:///test.jpg');
  const r = parseReceipt(text);
  assert.equal(r.paid, 13.05);
  assert.equal(r.subtotalMismatch, false);
  const retailer = receiptDictionary.identifyStore(text);
  const rows = receiptTools.matchReceipt(r.lines, [], [], undefined, retailer);
  const { list, products } = receiptTools.receiptList('Test', rows, []);
  await store.saveReceiptList(list, products);
  const { items } = await store.getList(list.id);
  assert.deepEqual(items.map(i => [i.name, i.requested, qty.linePrice(i)]), [
    ['Bananas', measure(0.6, 'kg'), 1.20], ['Bottled Cola', measure(2), 5], ['Bread', measure(1), 3.50],
  ]);
  const checked = items.slice(0, 2);
  const active = { items, checkedItems: Object.fromEntries(checked.map(i => [trip.itemKey(i), { checked: true }])) };
  const atCheckout = receiptTools.matchReceipt(r.lines, await store.getAllMasterItems(), [], checked, retailer);
  const updates = receiptTools.receiptPurchases(items, active, atCheckout);
  assert.equal(tripTotals(items, updates.checkedItems, updates.itemPrices).actual, 6.20);
  assert.equal(trip.checkoutRate(items[1], updates).price, 2.50);
  assert.equal(trip.checkoutRate(items[2], updates), undefined);
  assert.deepEqual(trip.tripLine(items[0], updates).purchased, measure(0.6, 'kg'));
  assert.equal((await store.getSessions()).length, 0);
});

function trainingSandbox() {
  const storage = new Map(), shares = [];
  let content;
  class File {
    constructor(dir, name) { this.uri = dir + name; }
    get exists() { return content != null; }
    write(value) { content = value; }
    delete() { content = undefined; }
  }
  const training = load('utils/receiptTraining', {
    './dictionary': dictionary,
    '@react-native-async-storage/async-storage': { default: {
      getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k),
    } },
    'expo-file-system': { Paths: { cache: 'cache/' }, File },
    'expo-sharing': { isAvailableAsync: async () => true, shareAsync: (uri, options) => shares.push({ uri, options }) },
  });
  return { ...training, storage, shares, content: () => content };
}

test('developer export contains the original guess and final correction only, with one example per store and label', async () => {
  const t = trainingSandbox();
  const guess = { label: 'UNICD SUNFL.0IL', name: 'Vegetable Oil', brand: 'no-brand', status: 'Suggested',
    total: 12.34, id: 'private', quantity: measure(2), selected: false, uri: 'private.jpg' };
  const fixed = { ...guess, selected: true, status: 'Edited', name: 'Sunflower Oil', brand: 'Unico' };
  await t.recordCorrections('Metro', [guess], [{ ...fixed, name: 'Oil' }]);
  await t.recordCorrections('Metro', [guess], [fixed]);
  await t.recordCorrections('Sobeys', [guess], [fixed]);
  const rows = await t.loadCorrections();
  assert.deepEqual(rows.map(r => r.store), ['Sobeys', 'Metro']);
  assert.deepEqual(rows[1], {
    store: 'Metro', originalText: guess.label, source: 'Suggested', prediction: 'Vegetable Oil',
    predictedBrand: null, correctProduct: 'Sunflower Oil', correctBrand: 'Unico', kind: 'product_and_brand',
  });
  assert.equal(t.shares.length, 0);
  await t.exportCorrections(rows.map(r => ({ ...r, imageUri: 'private.jpg', amount: 12.34 })));
  assert.deepEqual(JSON.parse(t.content()), { version: 1, corrections: rows });
  assert.equal(t.shares[0].uri, 'cache/receipt-training.json');
  assert.equal(t.shares[0].options.mimeType, 'application/json');
  assert.deepEqual(await t.loadCorrections(), rows);
  assert.deepEqual(await t.removeCorrections(rows[0]), [rows[1]]);
  assert.equal(t.content(), undefined);
  t.storage.set('@receipt_matches_v1', 'unchanged');
  await t.removeCorrections();
  assert.deepEqual(await t.loadCorrections(), []);
  assert.equal(t.storage.get('@receipt_matches_v1'), 'unchanged');
});

test('training ignores price edits, skipped guesses, sensitive labels and metadata, and records explicit negatives', async () => {
  const t = trainingSandbox();
  const guess = { label: 'BREAD', name: 'Bread', brand: 'no-brand', status: 'New', selected: true };
  const edited = { ...guess, status: 'Edited', name: 'Rye Bread' };
  for (const final of [guess, { ...edited, selected: false }, { ...edited, name: 'bread', brand: 'Generic', total: 2, quantity: measure(2) },
    { ...edited, name: 'example@example.com' }, { ...edited, brand: 'Account 123' }]) {
    await t.recordCorrections('', [guess], [final]);
  }
  for (const label of ['Loyalty card', 'DEBIT', 'Code 12 34 56', 'Call (123) 456-1234', 'TOTAL $12.34', 'Milk\nCustomer']) {
    await t.recordCorrections('', [{ ...guess, label }], [{ ...edited, label }]);
  }
  await t.recordCorrections('Metro', [guess, guess], [edited, { ...edited, name: 'Corn Bread' }]);
  assert.equal(t.storage.size, 0);
  const originals = [guess, { ...guess, label: 'SNACK', name: '', status: 'Unmatched' },
    { ...guess, label: 'Promo' }, { ...guess, label: 'Rye' }];
  await t.recordCorrections('', originals, [
    { ...guess, status: 'Edited', brand: 'New Brand' },
    { ...edited, label: 'SNACK', name: 'Pretzels' },
    { ...guess, label: 'Promo', status: 'Not a product', selected: false },
    { ...edited, label: 'Rye' },
  ]);
  const rows = await t.loadCorrections();
  assert.deepEqual(rows.map(r => r.kind), ['brand', 'unidentified', 'not_product', 'product']);
  assert.equal(rows[1].prediction, null);
  assert.equal(rows[2].correctProduct, null);
});

test('receipt review waits for confirmation and skips unknown checkout lines in one tap', async () => {
  const react = require('react');
  for (const dev of [false, true]) for (const mode of ['list', 'trip']) {
    const { store, files } = sandbox();
    const state = [], calls = [], prompts = [];
    const training = trainingSandbox();
    let applyOK = true;
    let cursor;
    const { ReceiptScanner } = load('components/ReceiptScanner', {
      react: { useMemo: fn => fn(), useRef: current => ({ current }), useState(value) {
        const index = cursor++;
        if (!(index in state)) state[index] = value;
        return [state[index], next => { state[index] = typeof next === 'function' ? next(state[index]) : next; }];
      } },
      'react/jsx-runtime': require('react/jsx-runtime'),
      'react-native': {
        View: 'view', Text: 'text', TextInput: 'input', Modal: 'modal', TouchableOpacity: 'button',
        ScrollView: 'scroll', FlatList: 'list', KeyboardAvoidingView: 'keyboard', Keyboard: { dismiss() {} },
        Platform: { OS: 'android' }, StyleSheet: { create: s => s }, Alert: {
          alert: (title, message, buttons) => {
            assert.equal(title, 'Replace selection?', message);
            prompts.push(buttons);
          },
        },
      },
      'react-native-safe-area-context': { SafeAreaView: 'safe' },
      '../theme/ThemeContext': { useTheme: () => ({ theme: themes.THEMES[0] }) },
      '../theme/theme': themes, '../utils/quantity': qty, '../utils/trip': trip,
      '../utils/receiptDictionary': receiptDictionary, '../utils/receipt': { parseReceipt }, '../utils/receiptMatching': receiptTools,
      '../utils/brands': load('utils/brands'), '../utils/storage': { ShoppingListStorage: store },
      '../utils/receiptScanner': { canScan: false, loadMatches: async () => [], saveMatches: async () => {} },
      './ReceiptLineEditor': { ReceiptLineEditor: 'editor' },
      ...(dev ? { './ReceiptTrainingPanel': { ...training, ReceiptTrainingPanel: 'training' } } : {}),
    }, '.tsx', dev);
    function render() {
      cursor = 0;
      const controls = new Map();
      function visit(element) {
        if (!react.isValidElement(element)) return;
        const p = element.props;
        if (element.type === 'editor' || element.type === 'training') controls.set(element.type, p);
        if (element.type === 'list') {
          visit(p.ListHeaderComponent);
          for (const item of p.data) visit(p.renderItem({ item }));
        }
        if (p.onChangeText || p.onPress) controls.set(p.accessibilityLabel ?? p.children?.props?.children, p);
        react.Children.forEach(p.children, visit);
      }
      visit(ReceiptScanner({ mode, checked: [apples], initialName: 'Sunday',
        created: id => calls.push(id), apply: async (...args) => { calls.push(args); return applyOK; }, close() {} }));
      return controls;
    }
    assert.equal(render().has('Training data'), dev);
    if (dev) {
      render().get('Training data').onPress();
      assert.ok(render().has('training'));
      render().get('Back').onPress();
    }
    render().get('Paste receipt text').onPress();
    render().get('Receipt text').onChangeText('Apples 2.40\nMints 1.20\nTotal 3.78');
    await render().get('Read text').onPress();
    assert.equal(files.size, 0);
    assert.equal(calls.length, 0);
    if (mode === 'list') {
      await render().get('Create list').onPress();
      const list = await store.getList(calls[0]);
      assert.equal(list.name, 'Sunday');
      assert.equal(list.items.length, 2);
      render().get('Back').onPress();
      render().get('Receipt text').onChangeText('Metro\nNATREL FINFILT.2 4.00\nLACTAN.PU.MILK2% 4.50\nBread 2.00');
      await render().get('Read text').onPress();
      render().get('Review skipped lines (2)').onPress();
      render().get('Include NATREL FINFILT.2').onPress();
      render().get('Include LACTAN.PU.MILK2%').onPress();
      assert.equal(prompts.length, 1);
      assert.ok(render().has('Include LACTAN.PU.MILK2%'));
      prompts[0].find(b => b.text === 'Replace').onPress();
      assert.ok(render().has('Include NATREL FINFILT.2'));
      await render().get('Create list').onPress();
      const replaced = await store.getList(calls[1]);
      assert.deepEqual(replaced.items.map(i => i.brand), ['Lactantia', 'no-brand']);
    } else {
      assert.equal(render().has('Identify Mints'), false);
      render().get('Review skipped lines (1)').onPress();
      const controls = render();
      assert.equal(controls.has('Include Apples'), false);
      assert.equal(controls.get('Identify Mints').accessibilityRole, 'button');
      controls.get('Show selected items (1)').onPress();
      assert.equal(render().has('Include Apples'), true);
      await controls.get('Apply to trip').onPress();
      assert.equal(calls[0][0].length, 1);
      assert.equal(calls[0][0][0].total, 2.4);
      assert.equal(calls[0][1], 3.78);

      // Replay the screen with a contradictory total. Nothing should submit
      // the suspect value, and the shopper can correct it without rescanning.
      render().get('Back').onPress();
      render().get('Receipt text').onChangeText('Apples 2.40\nSubtotal 2.40\nHST 0.00\nTotal 24.00');
      await render().get('Read text').onPress();
      assert.equal(render().get('Receipt total').value, '');
      await render().get('Apply to trip').onPress();
      assert.equal(calls[1][1], undefined);
      assert.equal(calls[1][0][0].total, 2.40);
      render().get('Receipt total').onChangeText('2.40');
      await render().get('Apply to trip').onPress();
      assert.equal(calls[2][1], 2.40);
    }
    assert.deepEqual(await training.loadCorrections(), []);
    if (dev) {
      render().get('Back').onPress();
      render().get('Receipt text').onChangeText('Metro\nSELECTION LARGE 3.99\nBread 2.00');
      await render().get('Read text').onPress();
      if (render().has('Review skipped lines (1)')) render().get('Review skipped lines (1)').onPress();
      render().get('Identify SELECTION LARGE').onPress();
      const editor = render().get('editor');
      editor.onNotProduct();
      render().get('Identify SELECTION LARGE').onPress();
      const change = render().get('editor');
      const chosen = mode === 'trip' ? change.choices[0] : { name: 'Eggs', brand: 'Selection' };
      change.onSave({ ...change.line, ...chosen, status: 'Edited', selected: true });
      assert.deepEqual(await training.loadCorrections(), []);
      if (mode === 'trip') {
        applyOK = false;
        await render().get('Apply to trip').onPress();
        assert.deepEqual(await training.loadCorrections(), []);
        applyOK = true;
      }
      await render().get(mode === 'list' ? 'Create list' : 'Apply to trip').onPress();
      const corrections = await training.loadCorrections();
      assert.equal(corrections.length, 1);
      assert.equal(corrections[0].source, 'Unmatched');
      assert.equal(corrections[0].correctProduct, chosen.name);
    }
  }
});

test('Metro separates savings, actual discounts, deposits, split counts and weight prices', () => {
  const input = [
    'HST# EXAMPLE', 'GROCERY', '(2)COKE BOTTLE H', '2 @ $4.00 8.00', 'MULTIPLE BUY -1.00',
    'BTL DEPOSIT L 0.20', 'PRODUCE', 'SDLESS RED GRAPE', '0.500 kg a $6.00/kg 3.00',
    'Saving 1.50', 'Savirg 0.50', 'Saviny 0.25', 'WHITE POTATO', '0.250 kg 4.00/kg', '1.00',
    'SUBTOTAL 11.20', 'TOTAL 12.00', '*** metro.ca ***',
  ].join('\n');
  assert.equal(receiptDictionary.identifyStore(input), 'Metro');
  const r = parseReceipt(input);
  assert.deepEqual(r.lines, [
    { label: 'COKE BOTTLE', department: 'GROCERY', total: 7, discount: 1, quantity: measure(2) },
    { label: 'SDLESS RED GRAPE', department: 'PRODUCE', total: 3, quantity: measure(0.5, 'kg') },
    { label: 'WHITE POTATO', department: 'PRODUCE', total: 1, quantity: measure(0.25, 'kg') },
  ]);
  assert.equal(r.adjustments, 0);
  assert.equal(r.paid, 12);
  assert.equal(r.subtotalMismatch, false);
  assert.equal(parseReceipt(input.replace('WHITE POTATO', '')).subtotalMismatch, true);
  assert.equal(parseReceipt('Metro\n(2)MILK\n3 @ $1.00 3.00').lines.length, 0);
  const split = parseReceipt('Metro\n(2)CRACKBAR.X OLD C\n2 0 $3.99 7.98\nMULTIPLE BUY -1.98\nONI SWT COLOSSAL\n0.800 kg 0 $3.00/kg 2.40');
  assert.deepEqual(split.lines.map(r => [r.quantity, r.total]), [[measure(2), 6], [measure(0.8, 'kg'), 2.4]]);
  assert.equal(parseReceipt('Metro\nMilk 3.50\nSaving -1.00').lines[0].total, 2.5);
});

test('Metro recognizes complete noisy descriptions and leaves fragments optional', () => {
  const input = [
    'MARS SIHICK.CHO,B H', 'UNICD UNFL.0IL', 'STEWINi BEEF', 'SELECT[OM SALT.B', 'LACTAN PU.MILK2t',
    'Ariel jan croWn', 'SEEDLESS WATERME', 'BANANA PLANTAIN', 'FANTA STRAWBERRY H',
    'TREE RIPENED PEA', 'SELECTOH LARGE', 'SUNSET HOTHOUSE', 'LACTAN PU.MILK1%',
    'SELECTION SALT.P', 'CRACKBAR.X OLD M',
  ].map(label => label + ' 1.50').join('\n');
  const { lines } = parseReceipt(input, 'Metro');
  const rows = receiptTools.matchReceipt(lines, [], [], undefined, 'Metro');
  const { list } = receiptTools.receiptList('Weekly', rows, []);
  assert.deepEqual(list.items.map(item => [item.name, item.brand]), [
    ['Chocolate Bar', 'Mars'], ['Sunflower Oil', 'Unico'], ['Stewing Beef', 'no-brand'],
    ['Salted Butter', 'Selection'], ['2% Milk', 'Lactantia'], ['Jam Crown', 'no-brand'],
    ['Seedless Watermelon', 'no-brand'], ['Plantains', 'no-brand'], ['Strawberry Soda', 'Fanta'],
  ]);
  assert.equal(list.items[3].category, '🥛 Dairy');
  assert.ok(rows.slice(9).every(r => !r.selected));
  assert.equal(receiptTools.matchReceipt(lines, [], [], undefined, 'Walmart')[0].selected, false);
});

test('store descriptions supersede raw imports, respect corrections and only update compatible checked items', () => {
  const catalog = [
    { id: 'raw', name: 'PORK TENDERL', variants: [{ brand: 'no-brand' }] },
    { id: 'custom', name: 'My pork', variants: [{ brand: 'Local' }] },
    { id: 'milk', name: '2% Milk', variants: [{ brand: 'Natrel' }] },
    { id: 'fragment', name: 'Large', variants: [{ brand: 'Selection' }] },
  ];
  const { lines } = parseReceipt('Metro\nPORK TENDERL 3.00\nLACTAN.PU.MILK2% 2.00\nSELECTION LARGE 1.00');
  const aliases = [
    { store: 'Metro', label: 'pork tenderl', id: 'raw', brand: 'no-brand' },
    { store: 'Metro', label: 'selection large', id: 'fragment', brand: 'Selection' },
  ];
  const rows = receiptTools.matchReceipt(lines, catalog, aliases, undefined, 'Metro');
  assert.equal(rows[0].name, 'Pork Tenderloin');
  assert.equal(rows[1].id, 'milk');
  assert.equal(rows[1].brand, 'Lactantia');
  assert.equal(rows[2].selected, false);
  aliases[0] = { store: 'Metro', label: 'pork tenderl', id: 'custom', brand: 'Local' };
  assert.equal(receiptTools.matchReceipt(lines, catalog, aliases, undefined, 'Metro')[0].name, 'My pork');
  const cart = [{ masterItemId: 'milk', name: '2% Milk', brand: 'Natrel' }];
  assert.equal(receiptTools.matchReceipt(lines, catalog, [], cart, 'Metro')[1].selected, false);
  cart[0].brand = 'Lactantia';
  assert.equal(receiptTools.matchReceipt(lines, catalog, [], cart, 'Metro')[1].selected, true);
});

test('receipt weight calculations never become names or change unrelated products', () => {
  for (const row of [
    '1.165kg @ $6.59/kg', '1.165kg @ $6.59/kg. 7.68', 'WT 1.165kg @ $6.59/kg 7.68',
    '1,165 KG @ 6,59 / K G 7,68', '1.165kg @ 6.59', '1.165 kg 6.59/kg 7.68',
    '1.165kg @ $6.59/kg\n7.68', '1.165kg @ $6.59/kg = 7.68',
  ]) {
    const { lines } = parseReceipt('Milk 3.00\n' + row + '\nBread 2.75');
    assert.deepEqual(lines.map(l => [l.label, l.quantity]), [['Milk', undefined], ['Bread', undefined]], row);
  }
  assert.equal(parseReceipt('Lean Beef 1.165kg @ $6.59/kg 76.80').lines.length, 0);
  for (const raw of [
    'Lean Beef 7.68\n1.165kg @ $6.59/kg',
    'Lean Beef\n1.165kg @ $6.59/kg 7.68',
    'Lean Beef\n1.165 kg @ $6.59 / kg\n7.68',
    'Lean Beef 1.165kg @ $6.59/kg 7.68',
  ]) {
    assert.deepEqual(parseReceipt(raw).lines, [{ label: 'Lean Beef', total: 7.68, quantity: measure(1.165, 'kg') }], raw);
  }
});

test('receipt skips nonproducts and leaves unfamiliar labels out of new lists by default', () => {
  const input = 'ITEM COUNT 1.00\nYOU SAVE 2.50\nWWW.SHOP.CA 2.40\nXXX 1.00\nUNKNOWN RECEIPT TEXT 4.29\nMilk 3.99';
  const rows = receiptTools.matchReceipt(parseReceipt(input).lines, [], []);
  assert.deepEqual(rows.map(r => [r.name, r.selected]), [['Unknown Receipt Text', false], ['Milk', true]]);
  const saved = receiptTools.receiptList('Usual', rows, []);
  assert.deepEqual(saved.products.map(p => p.name), ['Milk']);
  assert.deepEqual(receiptTools.rememberMatches([], rows, saved.list.items).map(a => a.label), ['milk']);
});

test('catalog typos suggest a correction, preserve the original label and learn only on confirmation', () => {
  const product = { id: 'b', name: 'Ground Beef', variants: [{ brand: 'Store Brand' }] };
  const checked = [{ masterItemId: 'b', name: product.name, brand: 'Store Brand' }];
  const input = parseReceipt('lean 6round beef 7.68\n1.165kg @ $6.59/kg').lines;
  for (const cart of [undefined, checked]) {
    const [row] = receiptTools.matchReceipt(input, [product], [], cart);
    assert.equal(row.name, 'Ground Beef');
    assert.equal(row.label, 'lean 6round beef');
    assert.equal(row.selected, false);
    assert.deepEqual(row.quantity, measure(1.165, 'kg'));
    assert.deepEqual(receiptTools.rememberMatches([], [row], checked), []);
    const learned = receiptTools.rememberMatches([], [{ ...row, selected: true }], checked);
    const [next] = receiptTools.matchReceipt(input, [product], learned, cart);
    assert.equal(next.selected, true);
    assert.equal(next.status, 'Remembered');
  }
  const [emptyCatalog] = receiptTools.matchReceipt(input, [], []);
  assert.equal(emptyCatalog.name, 'Lean Ground Beef');
  assert.equal(emptyCatalog.selected, false);
  for (const typo of ['Gorund', 'Groun', 'Groound', 'Groumd', 'Gr0und', 'GRND']) {
    const [row] = receiptTools.matchReceipt(parseReceipt(typo + ' Beef 6.30').lines, [product], []);
    assert.equal(row.id, 'b', typo);
    assert.equal(row.selected, false, typo);
  }
});

test('receipt brand initials and abbreviations require review and ambiguous choices stay unassigned', () => {
  const catalog = [
    { id: 'milk', name: 'Milk', variants: [{ brand: 'Generic' }, { brand: 'Great Value' }] },
    { id: 'soda', name: '7UP', variants: [{ brand: 'no-brand' }] },
  ];
  const lines = parseReceipt('GV MLK 2% 4L 4.19\n7UP 1.99').lines;
  const [milk, soda] = receiptTools.matchReceipt(lines, catalog, []);
  assert.equal(milk.brand, 'Great Value');
  assert.equal(milk.name, 'Milk');
  assert.equal(milk.selected, false);
  assert.equal(soda.name, '7UP');
  assert.equal(soda.selected, true);
  catalog.push({ id: 'tea', name: 'Tea', variants: [{ brand: 'Green Valley' }] });
  const [ambiguous] = receiptTools.matchReceipt(lines, catalog, []);
  assert.equal(ambiguous.id, undefined);
  assert.equal(ambiguous.selected, false);
});

test('Canadian dictionaries have distinct keys, valid store links and no duplicate brand aliases', () => {
  const brands = data['../data/brands.json'].default;
  const stores = data['../data/stores.json'].default;
  const products = data['../data/products.json'].default;
  const keys = brands.flatMap(b => [b.name, ...(b.aliases ?? [])]).map(dictionary.brandKey);
  assert.ok(brands.length >= 490 && brands.length <= 550);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(new Set(products.map(p => dictionary.productKey(p.name))).size, products.length);
  assert.ok(products.length >= 200 && products.every(p => p.fr));
  assert.equal(new Set(stores.map(s => s.name)).size, stores.length);
  for (const store of stores) {
    for (const brand of store.brands) assert.ok(brands.some(b => b.name === brand), brand);
    assert.equal(receiptDictionary.identifyStore(store.name + '\nMilk 4.99'), store.name);
  }
  for (const [store, entries] of Object.entries(data['../data/receiptLabels.json'].default)) {
    assert.ok(stores.some(s => s.name === store));
    const seen = new Set();
    for (const entry of entries) {
      if (entry.brand) assert.ok(brands.some(b => b.name === entry.brand), entry.brand);
      for (const label of entry.labels) {
        const key = receiptDictionary.normalize(label).replace(/ /g, '');
        assert.ok(key && !seen.has(key), label);
        seen.add(key);
        const match = receiptDictionary.receiptProduct(label, store);
        assert.equal(match.name, entry.name);
        assert.equal(match.suggestion, entry.suggestion);
        if (entry.category) assert.ok(match.category?.endsWith(' ' + entry.category), label);
      }
    }
  }
});

test('brand corrections include the personal catalog, preserve short and ambiguous names and keep No Name distinct', () => {
  const book = dictionary.brandBook(['Moon Farms', 'Lemonbee', 'Lemonboo']);
  assert.equal(book.resolve('  Great   Vlaue '), 'Great Value');
  assert.equal(book.resolve('GV'), 'Great Value');
  assert.equal(book.resolve('Hienz'), 'Heinz');
  assert.equal(book.resolve('Presidents Choice'), "President's Choice");
  assert.equal(book.resolve('liberte'), 'Liberté');
  assert.equal(book.resolve('Moon FramS'), 'Moon Farms');
  assert.equal(book.resolve('Lemonbeo'), 'Lemonbeo');
  assert.equal(book.resolve('Dov'), 'Dov');
  assert.equal(book.resolve('My New Brand'), 'My New Brand');
  assert.equal(book.resolve('Generic'), 'no-brand');
  assert.equal(book.resolve('no name'), 'No Name');
  assert.equal(book.resolve('Krafft', false), 'Krafft');
  assert.equal(book.resolve('Krafft'), 'Kraft');
});

test('confirmed products and brands are reusable and duplicate variants keep price history', async () => {
  const { store, ShareListService } = sandbox();
  const [row] = receiptTools.matchReceipt(parseReceipt('MNT HNY 7.99').lines, [], []);
  assert.equal(row.selected, false);
  const confirmed = { ...row, name: 'Mountain Honey', brand: 'Moon Farms', selected: true };
  const first = receiptTools.receiptList('Canada', [confirmed], [], 101);
  await store.saveReceiptList(first.list, first.products);
  const id = first.list.items[0].masterItemId;
  const repeated = await store.getAllMasterItems();
  const [learned] = receiptTools.matchReceipt(parseReceipt('Moon Farms Mountain Honey 8.29').lines, repeated, []);
  assert.equal(learned.id, id);
  assert.equal(learned.brand, 'Moon Farms');
  assert.equal(learned.selected, true);
  const next = receiptTools.receiptList('Again', [{...learned, name: 'MOUNTAIN  honey', brand: 'Moon-Farms'}], repeated);
  assert.equal(next.products.length, 0);
  await store.quickAdd('101', '  mountain   honey ');
  await store.addBrandVariant(id, { brand: 'Moon Frams', defaultPrice: 10, averagePrice: 10 });
  await store.addBrandVariant(id, { brand: 'Krafft', defaultPrice: 2, averagePrice: 2 });
  await store.addBrandVariant(id, { brand: 'KRAFT', defaultPrice: 5, averagePrice: 5 });
  await assert.rejects(store.updateBrandVariant(id, 1, { brand: 'moon farms' }), /already exists/);
  const result = await ShareListService.parseAndSave(JSON.stringify({ version: 2, list: { name: 'Imported',
    items: [{ name: 'Mountain   Honey', brand: 'MOON-FARMS' }] } }));
  assert.equal((await store.getList(result.id)).items[0].brand, 'Moon Farms');
  const catalog = await store.getAllMasterItems();
  assert.equal(catalog.length, 1);
  assert.deepEqual(catalog[0].variants.map(v => v.brand), ['Moon Farms', 'Kraft']);
  assert.equal(catalog[0].variants[1].priceHistory[0].price, 2);
  assert.equal((await store.getList('101')).items.length, 1);
});

test('the receipt dictionary expands bilingual labels and brand codes only as review suggestions', () => {
  const input = 'WAL-MART Supercentre\nGV MLK 4.99\nKRAFFT CHDR CHS 4.00\nPC BNLS CHKN BRST 6.99\nBOEUF HACHÉ 8.00';
  const rows = receiptTools.matchReceipt(parseReceipt(input).lines, [], [], undefined, receiptDictionary.identifyStore(input));
  assert.deepEqual(rows.map(r => [r.name, r.brand]), [
    ['Milk', 'Great Value'], ['Cheddar Cheese', 'Kraft'], ['Boneless Chicken Breast', "President's Choice"],
    ['Ground Beef', 'no-brand'],
  ]);
  assert.ok(rows.every(r => !r.selected));
  assert.equal(receiptDictionary.identifyStore('PAYMENT\nMetro apples 4.99'), '');
});

test('store-specific receipt corrections never replace those for a different retailer', () => {
  const catalog = [{ id: 'milk', name: 'Milk', variants: [{ brand: 'Great Value' }, { brand: 'Green Valley' }] }];
  const input = parseReceipt('GV MLK 3.49').lines;
  const [scanned] = receiptTools.matchReceipt(input, catalog, [], undefined, 'Walmart');
  assert.equal(scanned.brand, 'Great Value');
  assert.equal(scanned.selected, false);
  let aliases = [];
  for (const [store, brand] of [['Walmart', 'Great Value'], ['Metro', 'Green Valley'], ['Metro', 'Green Valley']]) {
    aliases = receiptTools.rememberMatches(aliases, [{ ...scanned, selected: true, brand }],
      [{ masterItemId: 'milk', name: 'Milk', brand }], store);
  }
  assert.equal(aliases.length, 2);
  assert.equal(receiptTools.matchReceipt(input, catalog, aliases, undefined, 'Walmart')[0].brand, 'Great Value');
  assert.equal(receiptTools.matchReceipt(input, catalog, aliases, undefined, 'Metro')[0].brand, 'Green Valley');
  assert.equal(receiptTools.matchReceipt(input, catalog, aliases, undefined, 'Costco')[0].selected, false);
});

test('brand forms preview the corrected spelling, allow an override and save the chosen value', async () => {
  const react = require('react');
  for (const receipt of [false, true]) for (const keep of [false, true]) {
    const { store } = sandbox();
    const state = [];
    let cursor, saved;
    const mocks = {
      react: { useMemo: cb => cb(), useEffect() {}, useRef: current => ({ current }), useState(initial) {
        const i = cursor++;
        if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
        return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
      } },
      'react/jsx-runtime': require('react/jsx-runtime'),
      'react-native': {
        Text: 'text', TouchableOpacity: 'button', TextInput: 'input', View: 'view', Image: 'image',
        ScrollView: 'scroll', Modal: 'modal', StatusBar: 'status', StyleSheet: { create: s => s },
        Alert: { alert: assert.fail },
      },
      'react-native-keyboard-aware-scroll-view': { KeyboardAwareScrollView: 'scroll' },
      '../theme/ThemeContext': { useTheme: () => ({ theme: themes.THEMES[0] }) },
      '../theme/theme': themes, '../utils/dictionary': dictionary, '../utils/trip': trip,
      '../utils/quantity': qty, '../utils/storage': { ShoppingListStorage: store },
      '../utils/categories': { BUILT_IN_CATEGORIES: [], EMOJI_PALETTE: [] },
      '../utils/brands': load('utils/brands'),
      '../components/QuantityControl': { UnitButton: 'unit' }, './QuantityControl': { UnitButton: 'unit' },
      '../components/BrandCorrection': { BrandCorrection: 'correction' }, './BrandCorrection': { BrandCorrection: 'correction' },
    };
    const screen = receipt ? load('components/ReceiptLineEditor', mocks, '.tsx').ReceiptLineEditor
      : load('screens/EditMasterItemScreen', mocks, '.tsx').default;
    const props = receipt
      ? { line: { label: 'CHEESE', name: 'Cheese', total: 0, brand: 'no-brand' }, currentQuantity: () => undefined,
          choices: [], onSave: line => { saved = line; } }
      : { route: { params: { initialName: 'Cheese' } }, navigation: { goBack() {} } };
    function render() {
      cursor = 0;
      const controls = new Map();
      function visit(el) {
        if (!react.isValidElement(el)) return;
        const p = el.props;
        if (el.type === 'correction') controls.set('preview', p);
        if (p.onChangeText) controls.set(p.accessibilityLabel ?? p.placeholder, p);
        if (p.onPress) controls.set(p.accessibilityLabel ?? p.children?.props?.children, p);
        react.Children.forEach(p.children, visit);
      }
      visit(screen(props));
      return controls;
    }
    if (!receipt) render().get('Edit Generic brand, price and photo').onPress();
    render().get(receipt ? 'Brand' : 'Generic').onChangeText('Krafft');
    const preview = render().get('preview');
    assert.equal(preview.suggested, 'Kraft');
    if (keep) preview.toggle();
    await render().get(receipt ? 'Use item' : 'Create Product').onPress();
    const brand = receipt ? saved.brand : (await store.getAllMasterItems())[0].variants[0].brand;
    assert.equal(brand, keep ? 'Krafft' : 'Kraft');
  }
});
