import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, ScrollView, KeyboardAvoidingView,
  Platform, Modal, StyleSheet, Keyboard,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles } from '../theme/theme';
import { amount } from '../utils/trip';
import {
  UNIT_GROUPS, ONE, quantityLabel, quantityUnit, parseQuantity, stepQuantity, linePrice, rateLabel,
  type Quantity, type Unit,
} from '../utils/quantity';
import type { Purchase, ShoppingListItem } from '../types';

type UnitProps = { unit: Unit; choose: (unit: Unit) => void };

function UnitOptions({ options, unit, choose }: UnitProps & { options: readonly Unit[] }) {
  const { theme } = useTheme();
  return (
    <View style={styles.options}>
      {options.map(value => (
        <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{ checked: unit === value }}
          onPress={() => { Keyboard.dismiss(); choose(value); }}
          style={[styles.option, { backgroundColor: unit === value ? theme.accent : theme.chip }]}>
          <Text style={[styles.bold, { color: unit === value ? theme.accentText : theme.chipText }]}>
            {value === 'pc' ? 'Piece' : value}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Units(props: UnitProps) {
  const { theme } = useTheme();
  return (
    <>
      {UNIT_GROUPS.map(([group, options]) => (
        <View key={group} style={styles.group}>
          <Text style={[styles.caption, { color: theme.textMuted }]}>{group}</Text>
          <UnitOptions {...props} options={options} />
        </View>
      ))}
    </>
  );
}

function Dialog({ title, close, children, footer }: {
  title: string; close: () => void; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  return (
    <Modal transparent animationType="fade" onRequestClose={close} statusBarTranslucent={false}>
      <KeyboardAvoidingView style={c.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[c.modalCard, styles.dialog]}>
          <Text accessibilityRole="header" numberOfLines={2} style={[c.modalTitle, styles.dialogTitle]}>{title}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 8 }}>
            {children}
          </ScrollView>
          <View style={styles.footer}>
            <TouchableOpacity accessibilityRole="button" style={[c.ghostButton, styles.action]} onPress={close}>
              <Text style={c.ghostButtonText}>Cancel</Text>
            </TouchableOpacity>
            {footer}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function UnitButton({ label, unit, choose }: { label: string; unit: Unit; choose: (unit: Unit) => void }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={label + ', ' + unit}
        onPress={() => { Keyboard.dismiss(); setOpen(true); }}
        style={[styles.unitButton, { backgroundColor: theme.chip }]}>
        <Text style={[styles.bold, { color: theme.text }]}>{label}</Text>
        <Text style={[styles.bold, { color: theme.accent }]}>{unit === 'pc' ? 'Piece' : unit}  ▾</Text>
      </TouchableOpacity>
      {open && <Dialog title={label} close={() => setOpen(false)}>
        <Units unit={unit} choose={value => { choose(value); setOpen(false); }} />
      </Dialog>}
    </>
  );
}

type Props = {
  item: ShoppingListItem;
  shopping?: boolean;
  compact?: boolean;
  purchase?: Purchase;
  onChange: (change: Quantity | 1 | -1, total?: number) => void;
};

export function QuantityControl(props: Props) {
  const { theme } = useTheme();
  const { item, purchase, onChange, shopping, compact } = props;
  const [open, setOpen] = useState(false);
  const requested = item.requested ?? ONE;
  const q = purchase?.quantity ?? requested;
  const unitLabel = quantityUnit(q);
  const changed = q.value !== requested.value || q.unit !== requested.unit;
  const label = shopping ? 'purchased quantity' : 'requested quantity';
  const button = (step: 1 | -1) => {
    const disabled = stepQuantity(q, step) === q;
    return (
      <TouchableOpacity accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
        accessibilityLabel={(step === 1 ? 'Increase ' : 'Decrease ') + label + ' for ' + item.name}
        onPress={() => onChange(step)} style={[styles.step, compact && styles.compactStep, disabled && { opacity: 0.35 }]}>
        <View style={[styles.stepFace, { backgroundColor: theme.card }]}>
          <View style={[styles.minus, { backgroundColor: theme.accent }]} />
          {step === 1 && <View style={[styles.plus, { backgroundColor: theme.accent }]} />}
        </View>
      </TouchableOpacity>
    );
  };
  return (
    <View>
      {changed && <Text style={[styles.caption, { color: theme.textMuted }]}>Planned {quantityLabel(requested)}</Text>}
      <View style={[styles.stepper, { backgroundColor: theme.chip }]}>
        {button(-1)}
        <TouchableOpacity style={styles.value} accessibilityRole="button"
          accessibilityHint="Change amount or unit"
          accessibilityLabel={'Edit ' + label + ' for ' + item.name + ', ' + quantityLabel(q)}
          onPress={() => { Keyboard.dismiss(); setOpen(true); }}>
          <View style={[styles.readout, compact && styles.stacked]}>
            <Text style={[styles.number, { color: theme.text }]} adjustsFontSizeToFit numberOfLines={1}>{q.value}</Text>
            <Text style={[styles.unit, { color: theme.textMuted }]} numberOfLines={1} adjustsFontSizeToFit>
              {unitLabel} ▾
            </Text>
          </View>
        </TouchableOpacity>
        {button(1)}
      </View>
      {open && <QuantityEditor {...props} initial={q} close={() => setOpen(false)} />}
    </View>
  );
}

function QuantityEditor({ item, shopping, purchase, onChange, initial, close }: Props & {
  initial: Quantity; close: () => void;
}) {
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  const [value, setValue] = useState(String(initial.value));
  const [unit, setUnit] = useState(initial.unit);
  const [expanded, setExpanded] = useState(false);
  // Keep familiar choices in place while tapping between them.
  const quickUnits = [...new Set<Unit>([initial.unit, item.priceUnit ?? 'pc', 'pc', 'kg', 'g', 'L', 'mL'])].slice(0, 5);
  if (!quickUnits.includes(unit)) quickUnits[4] = unit;
  const [price, setPrice] = useState(purchase?.total?.toFixed(2) ?? '');
  const quantity = parseQuantity(value, unit);
  const total = price.trim() ? amount(price) : undefined;
  const estimate = quantity && linePrice(item, { quantity });
  const invalid = !quantity || (!!price.trim() && total == null);
  return (
    <Dialog title={item.name} close={close} footer={
      <TouchableOpacity accessibilityRole="button" disabled={invalid}
        style={[c.primaryButton, styles.action, invalid && { opacity: 0.5 }]}
        onPress={() => { if (quantity) { onChange(quantity, total); close(); } }}>
        <Text style={c.primaryButtonText}>Apply</Text>
      </TouchableOpacity>
    }>
      {shopping && <Text style={[styles.planned, { color: theme.textMuted }]}>
        Planned {quantityLabel(item.requested)} · {rateLabel(item.lastPrice, item.priceUnit)}
      </Text>}
      <View style={styles.fields}>
        <View style={styles.field}>
          <Text style={c.label}>{shopping ? 'Buying now' : 'Quantity needed'}</Text>
          <View style={[styles.inputBox, { backgroundColor: theme.chip }]}>
            <TextInput style={[styles.input, { color: theme.text }]} accessibilityLabel="Quantity" value={value}
              onChangeText={setValue} selectTextOnFocus keyboardType="decimal-pad" returnKeyType="done" />
            <Text style={[styles.bold, { color: theme.textMuted }]}>{unit}</Text>
          </View>
        </View>
        {shopping && (
          <View style={styles.field}>
            <Text style={c.label}>Item total</Text>
            <View style={[styles.inputBox, { backgroundColor: theme.chip }]}>
              <TextInput style={[styles.input, { color: theme.text }]} accessibilityLabel="Override item total" value={price}
                placeholder={estimate == null ? 'Optional' : '$' + estimate.toFixed(2)}
                placeholderTextColor={theme.textMuted} onChangeText={setPrice}
                selectTextOnFocus keyboardType="decimal-pad" returnKeyType="done" />
              {!!price && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear fixed total"
                style={styles.clear} onPress={() => setPrice('')}>
                <Text style={{ fontSize: 17, color: theme.text }}>✕</Text>
              </TouchableOpacity>}
            </View>
          </View>
        )}
      </View>
      {!quantity && <Text style={[styles.hint, { color: theme.danger }]}>Enter 0.001 to 999999 with up to three decimals.</Text>}
      {!!price && total == null && <Text style={[styles.hint, { color: theme.danger }]}>Use zero or a positive amount with up to two decimals.</Text>}
      {!invalid && <Text style={[styles.hint, { color: theme.textMuted }]}>
        {!shopping ? 'Your unit choice carries over to future lists.'
          : price ? 'Clear the fixed total to use the unit price.'
          : estimate == null ? 'Choose the unit it’s sold in or enter a total.'
          : 'Tap the total to enter a different price.'}
      </Text>}
      <View style={styles.unitHeading}>
        <Text style={[styles.bold, { color: theme.text }]}>Unit</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }}
          accessibilityLabel={expanded ? 'Fewer units' : 'More units'}
          style={styles.expand} onPress={() => { Keyboard.dismiss(); setExpanded(!expanded); }}>
          <Text style={[styles.bold, { color: theme.accent }]}>{expanded ? 'Fewer units  ▴' : 'More units  ▾'}</Text>
        </TouchableOpacity>
      </View>
      {expanded ? <Units unit={unit} choose={next => { setUnit(next); setExpanded(false); }} />
        : <UnitOptions unit={unit} options={quickUnits} choose={setUnit} />}
      {!shopping && (
        <View style={[styles.rates, { borderTopColor: theme.divider }]}>
          <Text style={{ color: theme.textMuted }}>Last {rateLabel(item.lastPrice, item.priceUnit)}</Text>
          <Text style={{ color: theme.textMuted }}>Avg {rateLabel(item.averagePrice, item.priceUnit)}</Text>
        </View>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 24 },
  step: { alignItems: 'center', justifyContent: 'center', height: 46, width: 44 },
  compactStep: { width: 38 },
  stepFace: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  minus: { width: 13, height: 2, borderRadius: 1 },
  plus: { position: 'absolute', height: 13, width: 2, borderRadius: 1 },
  value: { flex: 1, minHeight: 46, justifyContent: 'center', paddingVertical: 4 },
  readout: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 4 },
  stacked: { flexDirection: 'column', flexWrap: 'nowrap' },
  number: { fontWeight: '700', fontSize: 16, fontVariant: ['tabular-nums'], maxWidth: '100%' },
  unit: { fontSize: 13, fontWeight: '500', textAlign: 'center', maxWidth: '100%' },
  bold: { fontSize: 14, fontWeight: '700' },
  caption: { fontSize: 13, lineHeight: 18, marginBottom: 5 },
  dialog: { width: '93%', maxHeight: '92%', borderRadius: 24 },
  dialogTitle: { fontSize: 22, textAlign: 'left', marginBottom: 10 },
  planned: { fontSize: 14, marginBottom: 14 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { flexBasis: 134, flexGrow: 1 },
  inputBox: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, paddingHorizontal: 12 },
  input: { flex: 1, fontSize: 19, fontWeight: '600', paddingHorizontal: 0, minHeight: 52, fontVariant: ['tabular-nums'] },
  clear: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 8 },
  unitHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  expand: { minHeight: 44, justifyContent: 'center' },
  rates: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 16, paddingTop: 12, borderTopWidth: 1 },
  footer: { flexDirection: 'row', gap: 10, paddingTop: 8 },
  action: { flex: 1, paddingHorizontal: 6 },
  group: { marginTop: 12 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { minHeight: 44, flexGrow: 1, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderRadius: 12 },
  unitButton: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 12 },
});
