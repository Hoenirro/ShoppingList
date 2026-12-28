import { identifyStore } from '../utils/receiptDictionary';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, FlatList, Image, Keyboard, KeyboardAvoidingView, Modal,
  Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Purchase, ShoppingListItem } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles, screenBackground } from '../theme/theme';
import { brandLabel } from '../utils/brands';
import { linePrice, quantityLabel } from '../utils/quantity';
import { amount } from '../utils/trip';
import { parseReceipt } from '../utils/receipt';
import { conflictsWithSelection, matchReceipt, receiptChoices, receiptList, type Choice, type ReviewLine } from '../utils/receiptMatching';
import { canScan, loadMatches, pickReceipt, readPhoto, saveMatches } from '../utils/receiptScanner';
import { ShoppingListStorage } from '../utils/storage';
import { ReceiptLineEditor } from './ReceiptLineEditor';

// Keep the collector and export tools out of standalone release bundles.
const training: typeof import('./ReceiptTrainingPanel') | null = __DEV__ ? require('./ReceiptTrainingPanel') : null;

type Props = { close: () => void } & ({
  mode: 'list';
  initialName: string;
  created: (id: string) => void;
} | {
  mode: 'trip';
  checked: ShoppingListItem[];
  purchases?: Record<string, Purchase>;
  previousPhoto: string | null;
  apply: (lines: ReviewLine[], paid?: number, uri?: string) => Promise<boolean>;
});

export function ReceiptScanner(props: Props) {
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  const trip = props.mode === 'trip';
  const [name, setName] = useState(trip ? '' : props.initialName.trim() || 'Groceries');
  const [photo, setPhoto] = useState<string>();
  const [paste, setPaste] = useState(false);
  const [text, setText] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [lines, setLines] = useState<ReviewLine[]>([]);
  const [originals, setOriginals] = useState<ReviewLine[]>([]);
  const [showTraining, setShowTraining] = useState(false);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [paid, setPaid] = useState('');
  const [store, setStore] = useState('');
  const [adjustments, setAdjustments] = useState(0);
  const [unverifiedTotal, setUnverifiedTotal] = useState<number>();
  const [subtotalMismatch, setSubtotalMismatch] = useState(false);
  const [editing, setEditing] = useState<number>();
  const [showSkipped, setShowSkipped] = useState(false);
  const [busy, setBusy] = useState('');
  const lock = useRef(false);
  const selected = lines.filter(r => r.selected);
  const skipped = lines.length - selected.length;
  const checked = trip ? props.checked : undefined;
  const cart = useMemo(() => new Map(checked?.map(i => [i.masterItemId, i])), [checked]);
  const currentQuantity = (id?: string) => id && trip
    ? props.purchases?.[id]?.quantity ?? cart.get(id)?.requested : undefined;
  const invalid = !trip ? !name.trim() || !selected.length
    : (paid !== '' && amount(paid) == null) || (!selected.length && !paid && !photo);

  function back() {
    if (lock.current) return;
    if (showTraining) setShowTraining(false);
    else if (editing != null) setEditing(undefined);
    else if (reviewing) { setReviewing(false); setLines([]); setShowSkipped(false); }
    else if (paste) setPaste(false);
    else props.close();
  }

  async function scan(source: 'camera' | 'gallery' | 'previous' | 'text') {
    if (lock.current) return;
    lock.current = true;
    setBusy('Reading receipt…');
    Keyboard.dismiss();
    try {
      let input = text;
      if (source !== 'text') {
        const uri = source === 'previous' && trip ? props.previousPhoto : await pickReceipt(source === 'camera');
        if (!uri) return;
        setPhoto(uri);
        setText('');
        input = await readPhoto(uri);
        setText(input);
      }
      const retailer = identifyStore(input);
      const receipt = parseReceipt(input, retailer);
      if (!receipt.lines.length && (!trip || (receipt.paid == null && receipt.unverifiedTotal == null))) {
        Alert.alert('No priced items found', 'Try a sharper photo with both columns visible, or edit the text.');
        return;
      }
      const [catalog, aliases] = await Promise.all([ShoppingListStorage.getAllMasterItems(), loadMatches()]);
      setChoices(receiptChoices(catalog, checked));
      setUnverifiedTotal(receipt.unverifiedTotal);
      setPaid(receipt.paid?.toFixed(2) ?? '');
      setAdjustments(receipt.adjustments);
      setSubtotalMismatch(!!receipt.subtotalMismatch);
      setStore(retailer);
      const matches = matchReceipt(receipt.lines, catalog, aliases, checked, retailer);
      if (training) setOriginals(matches);
      setLines(matches);
      setShowSkipped(!matches.some(row => row.selected));
      setReviewing(true);
    } catch (error) {
      Alert.alert('Could not read receipt', error instanceof Error && error.message.startsWith('Allow camera')
        ? error.message : 'Try another photo or paste the receipt text.');
    } finally {
      lock.current = false;
      setBusy('');
    }
  }

  async function remember(items: ShoppingListItem[]) {
    await saveMatches(selected, items, store);
    if (training) {
      try {
        await training.recordCorrections(store, originals, lines);
      } catch {
        Alert.alert('Receipt applied', 'The training examples could not be saved. Your shopping changes are safe.');
      }
    }
  }

  async function save(attachOnly = false) {
    if (lock.current || (!attachOnly && invalid)) return;
    lock.current = true;
    setBusy('Saving…');
    try {
      if (trip) {
        if (!await props.apply(attachOnly ? [] : selected, attachOnly ? undefined : amount(paid), photo)) return;
        if (!attachOnly) await remember(props.checked);
        props.close();
      } else {
        const catalog = await ShoppingListStorage.getAllMasterItems();
        const { list, products } = receiptList(name, selected, catalog);
        await ShoppingListStorage.saveReceiptList(list, products);
        await remember(list.items);
        props.created(list.id);
      }
    } catch (error) {
      Alert.alert('Could not apply receipt', error instanceof Error ? error.message : 'Please try again.');
    } finally { lock.current = false; setBusy(''); }
  }

  const update = (index: number, line: ReviewLine) => {
    const conflicts = (old: ReviewLine, i: number) => i !== index && conflictsWithSelection(old, line);
    const apply = () => {
      const next = lines.map((old, i) => i === index ? line :
        conflicts(old, i) ? { ...old, selected: false, conflict: true } : old);
      setLines(next);
      if (!next.some(r => r.selected)) setShowSkipped(true);
      else if (next.every(r => r.selected)) setShowSkipped(false);
      setEditing(undefined);
    };
    if (lines.some(conflicts)) {
      Alert.alert('Replace selection?', 'This will skip the other brand or incompatible quantity for ' + line.name + '.', [
        { text: 'Cancel', style: 'cancel' }, { text: 'Replace', onPress: apply },
      ]);
    } else apply();
  };
  const button = (label: string, press: () => void, primary = false, disabled = false) => (
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={press}
      style={[primary ? c.primaryButton : c.ghostButton, disabled && { opacity: 0.45 }]}>
      <Text style={primary ? c.primaryButtonText : c.ghostButtonText}>{label}</Text>
    </TouchableOpacity>
  );
  const note = [styles.note, { color: theme.textMuted }];
  const title = showTraining ? 'Training data' : editing != null ? 'Review item' : reviewing ? 'Review receipt' : 'Scan receipt';
  const summary = (
    <View style={[c.card, styles.summary]}>
      {!!store && <Text style={[styles.item, { color: theme.text }]}>{store}</Text>}
      {trip ? (
        <>
          <Text style={note}>{lines.length ? 'Only selected lines update checked items. Other prices stay as entered.'
            : 'No items were readable. Your item prices will stay unchanged.'}</Text>
          {unverifiedTotal != null && <Text style={[styles.note, { color: theme.text, fontWeight: '700' }]}>
            The scanned total of ${unverifiedTotal.toFixed(2)} needs checking. Enter the amount paid or leave this blank to skip the scanned total.
          </Text>}
          <Text style={c.label}>Receipt total including tax</Text>
          <TextInput style={c.input} keyboardType="decimal-pad" accessibilityLabel="Receipt total" selectTextOnFocus
            value={paid} onChangeText={setPaid} placeholder="Skip scanned total" placeholderTextColor={theme.placeholder} />
        </>
      ) : (
        <>
          <Text style={c.label}>List name</Text>
          <TextInput style={c.input} accessibilityLabel="List name" value={name} onChangeText={setName} maxLength={256} />
          <Text style={note}>New products and brands use receipt prices. Existing prices and trip history stay unchanged.</Text>
        </>
      )}
      {subtotalMismatch && <Text style={[styles.note, { color: theme.text, fontWeight: '700' }]}>
        The scanned prices don’t add up to the printed subtotal. Check for missing items or tap Back to edit the receipt text.
      </Text>}
      {adjustments > 0 && <Text style={note}>Unassigned discounts of ${adjustments.toFixed(2)} are excluded from item prices.</Text>}
      {!!lines.length && <Text style={note}>
        {showSkipped ? 'These items are optional. Tap a line to identify it or + to accept a suggestion.'
          : skipped ? 'You can save the selected items now or review the skipped ones separately.'
          : 'All items selected. Tap any line to edit.'}
        {' '}Corrections stay on this device.
      </Text>}
      {!!skipped && !!selected.length && button(showSkipped ? 'Show selected items (' + selected.length + ')' : 'Review skipped lines (' + skipped + ')',
        () => setShowSkipped(!showSkipped))}
    </View>
  );

  function renderLine({ item: { line, index } }: { item: { line: ReviewLine; index: number } }) {
    const old = line.id && cart.get(line.id);
    const addsBrand = !trip && line.id && !choices.some(c => c.id === line.id && c.brand === line.brand);
    const before = old && trip ? linePrice(old, props.purchases?.[old.masterItemId]) : undefined;
    const q = line.quantity ?? currentQuantity(line.id);
    return (
      <View style={[c.card, styles.line]}>
        <TouchableOpacity accessibilityRole={line.name ? 'checkbox' : 'button'}
          accessibilityState={line.name ? { checked: line.selected } : undefined}
          accessibilityLabel={(line.name ? 'Include ' : 'Identify ') + line.label} style={styles.toggle}
          onPress={() => line.name ? update(index, { ...line, selected: !line.selected }) : setEditing(index)}>
          <View style={[styles.check, { backgroundColor: line.selected ? theme.success : theme.chip }]}>
            <Text style={{ color: line.selected ? theme.successText : theme.text }}>{line.selected ? '✓' : line.name ? '+' : '✎'}</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={{ flex: 1, gap: 4 }} onPress={() => setEditing(index)}>
          <Text style={note}>{line.label}</Text>
          <Text style={[styles.item, { color: theme.text }]}>
            {line.name ? line.name + ' · ' + brandLabel(line.brand) :
              line.status === 'Not a product' ? 'Tap to identify instead' : trip ? 'Choose a checked item' : 'Choose a product'} ✎
          </Text>
          <View style={styles.row}>
            <Text style={{ color: line.selected ? theme.success : theme.textMuted }}>
              {addsBrand ? 'New brand' : line.selected && (line.status === 'Review' || line.status === 'Suggested') ? 'Confirmed' : line.status}{q ? ' · ' + quantityLabel(q) : ''}
            </Text>
            <Text style={[styles.item, { color: theme.text }]}>
              {before != null && before !== line.total ? '$' + before.toFixed(2) + ' → ' : ''}${line.total.toFixed(2)}
            </Text>
          </View>
          {line.conflict && !line.selected && <Text style={note}>Choose one brand and compatible units for this product.</Text>}
          {!!line.discount && <Text style={note}>Includes ${line.discount.toFixed(2)} off</Text>}
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <Modal animationType="slide" onRequestClose={back}>
      <SafeAreaView style={screenBackground(theme)}>
        <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.row}>
            <Text style={[styles.title, { color: theme.headerText }]}>{title}</Text>
            <TouchableOpacity accessibilityRole="button" onPress={back} style={styles.back}>
              <Text style={{ color: theme.headerTint, fontWeight: '700' }}>{showTraining || reviewing || paste ? 'Back' : 'Cancel'}</Text>
            </TouchableOpacity>
          </View>
          {busy ? (
            <View style={c.emptyContainer}><ActivityIndicator color={theme.accent} /><Text style={note}>{busy}</Text></View>
          ) : training && showTraining ? (
            <training.ReceiptTrainingPanel />
          ) : editing != null ? (
            <ReceiptLineEditor line={lines[editing]} choices={choices} trip={trip}
              onNotProduct={training ? () => update(editing, {
                ...lines[editing], name: '', brand: '', id: undefined, category: undefined,
                selected: false, conflict: false, status: 'Not a product',
              }) : undefined}
              currentQuantity={currentQuantity} onSave={line => update(editing, line)} />
          ) : reviewing ? (
            <>
              <FlatList key={showSkipped ? 'skipped' : 'selected'} style={styles.screen}
                data={lines.map((line, index) => ({ line, index })).filter(r => r.line.selected !== showSkipped)}
                keyExtractor={r => String(r.index)} renderItem={renderLine}
                ListHeaderComponent={summary} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" />
              <View style={styles.footer}>
                <Text style={note}>{selected.length} selected · {skipped} skipped</Text>
                {button(trip ? 'Apply to trip' : 'Create list', () => save(), true, !!invalid)}
              </View>
            </>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[c.card, styles.source]}>
              <Text style={note}>
                {trip ? 'Check prices before saving your trip.' : 'Turn a receipt into a shopping list.'} Review items before anything is saved.
              </Text>
              {paste ? (
                <>
                  <TextInput style={[c.input, styles.paste]} multiline textAlignVertical="top" autoFocus
                    accessibilityLabel="Receipt text" value={text} onChangeText={setText} maxLength={60000}
                    placeholder={'Milk  3.49\nApples  2.00\nTotal  5.49'} placeholderTextColor={theme.placeholder} />
                  {button('Read text', () => scan('text'), true, !text.trim())}
                </>
              ) : (
                <>
                  {photo && <Image source={{ uri: photo }} resizeMode="contain" style={{ height: 150 }} />}
                  {canScan ? (
                    <>
                      <Text style={note}>Include the names, prices and total in one clear photo. Recognition runs on your device.</Text>
                      {button('Take photo', () => scan('camera'), true)}
                      {button('Choose photo', () => scan('gallery'))}
                      {trip && props.previousPhoto && button('Read attached photo', () => scan('previous'))}
                    </>
                  ) : <Text style={note}>Photo scanning needs an Android build with the receipt reader. You can still paste text.</Text>}
                  {button(text ? 'Edit receipt text' : 'Paste receipt text', () => setPaste(true), !canScan)}
                  {trip && photo && button('Attach photo only', () => save(true))}
                  {training && button('Training data', () => setShowTraining(true))}
                </>
              )}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  source: { gap: 14, marginHorizontal: 12, paddingVertical: 18, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  title: { fontWeight: '800', fontSize: 24, marginLeft: 16, flexShrink: 1 },
  back: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 16 },
  note: { fontSize: 14, lineHeight: 20 },
  paste: { minHeight: 150, maxHeight: 300 },
  summary: { marginHorizontal: 12, padding: 16, gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, paddingLeft: 2 },
  item: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  toggle: { width: 48, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
  check: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: 12, gap: 6, alignItems: 'stretch' },
});
