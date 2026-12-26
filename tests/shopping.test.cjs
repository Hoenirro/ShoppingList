const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { readFileSync } = require('node:fs');

// Isolate Expo and React Native. No device documents or project config are read.
function load(name, dependencies = {}, extension = '.ts') {
  const source = readFileSync(__dirname + '/../' + name + extension, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', js)(id => {
    if (!(id in dependencies)) throw Error('Unknown dependency ' + id);
    return dependencies[id];
  }, exports);
  return exports;
}

const { amount, restorePrices, tripTotals, reconcileTrip } = load('utils/trip');
const format = load('utils/shoplistFormat');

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
    'expo-file-system': fs, 'expo-image-picker': {}, 'expo-image-manipulator': {},
  });
  const { ShareListService } = load('utils/shareList', {
    'expo-file-system': fs, 'expo-sharing': {}, 'expo-document-picker': {},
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
  const { refreshProduct } = load('utils/trip');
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
test('checked items expose price, edit and brand controls in both layouts', () => {
  const react = require('react');
  const { ShoppingListRow } = load('components/ShoppingListRow', {
    react, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'view', Text: 'text', TouchableOpacity: 'button',
      Animated: { View: 'view' }, StyleSheet: { create: styles => styles } },
    './ProductThumbnail': { ProductThumbnail: 'thumbnail' },
    '../utils/brands': load('utils/brands'),
  }, '.tsx');
  for (const grid of [false, true]) {
    for (const multiple of [false, true]) {
      const calls = [];
      const variants = [{ brand: 'no-brand', defaultPrice: 0 }];
      if (multiple) variants.push({ brand: 'Local', defaultPrice: 4 });
      const row = ShoppingListRow.type({
        grid, item: { name: 'Tea', variantIndex: 0, brand: 'no-brand' },
        isChecked: true, price: 0, theme: {}, c: {}, masterItem: { variants },
        onEditItem: () => calls.push('edit'), onPriceTap: () => calls.push('price'),
        onBrandTap: () => calls.push('brands'),
        onToggleCheck: () => calls.push('toggle'),
      });
      const controls = [];
      function collect(element) {
        if (!react.isValidElement(element)) return;
        if (!element.props.disabled && (element.props.onPress || element.props.onEdit)) controls.push(element.props);
        react.Children.forEach(element.props.children, collect);
      }
      collect(row);
      controls.find(control => control.onEdit).onEdit();
      controls.find(control => control.accessibilityLabel?.startsWith('Edit price')).onPress();
      controls.find(control => control.accessibilityLabel?.includes('brand of')).onPress();
      assert.deepEqual(calls, multiple ? ['edit', 'price', 'brands'] : ['edit', 'price', 'edit']);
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
