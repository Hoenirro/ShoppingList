import React, { useState } from 'react';
import {
  View, Text, TouchableOpacity, TextInput, ScrollView, KeyboardAvoidingView,
  Platform, Modal, StyleSheet, Keyboard,
} from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles } from '../theme/theme';
import { amount } from '../utils/trip';
import {
  UNIT_GROUPS, ONE, quantityLabel, parseQuantity, stepQuantity, linePrice, rateLabel,
  type Quantity, type Unit,
} from '../utils/quantity';
import type { Purchase, ShoppingListItem } from '../types';

function Units({ unit, choose }: { unit: Unit; choose: (unit: Unit) => void }) {
  const { theme } = useTheme();
  return (
    <>
      {UNIT_GROUPS.map(([group, units]) => (
        <View key={group} style={styles.group}>
          <Text style={[styles.caption, { color: theme.textMuted }]}>{group}</Text>
          <View style={styles.options}>
            {units.map(value => (
              <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{ checked: unit === value }}
                onPress={() => { Keyboard.dismiss(); choose(value); }}
                style={[styles.option, { backgroundColor: unit === value ? theme.accent : theme.chip }]}>
                <Text style={[styles.bold, { color: unit === value ? theme.accentText : theme.chipText }]}>
                  {value === 'pc' ? 'Piece' : value}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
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
          <Text accessibilityRole="header" numberOfLines={2} style={c.modalTitle}>{title}</Text>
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
  purchase?: Purchase;
  onChange: (change: Quantity | 1 | -1, total?: number) => void;
};

export function QuantityControl(props: Props) {
  const { theme } = useTheme();
  const { item, purchase, onChange, shopping } = props;
  const [open, setOpen] = useState(false);
  const requested = item.requested ?? ONE;
  const q = purchase?.quantity ?? requested;
  const changed = q.value !== requested.value || q.unit !== requested.unit;
  const label = shopping ? 'purchased quantity' : 'requested quantity';
  const button = (step: 1 | -1) => {
    const disabled = stepQuantity(q, step) === q;
    return (
      <TouchableOpacity accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
        accessibilityLabel={(step === 1 ? 'Increase ' : 'Decrease ') + label + ' for ' + item.name}
        onPress={() => onChange(step)} style={[styles.step, disabled && { opacity: 0.35 }]}>
        <Text allowFontScaling={false} style={{ fontSize: 22, fontWeight: '600', color: theme.accent }}>
          {step === 1 ? '+' : '−'}
        </Text>
      </TouchableOpacity>
    );
  };
  return (
    <View>
      {changed && <Text style={[styles.caption, { color: theme.textMuted }]}>Need {quantityLabel(requested)}</Text>}
      <View style={[styles.stepper, { backgroundColor: theme.chip }]}>
        {button(-1)}
        <TouchableOpacity style={styles.value} accessibilityRole="button"
          accessibilityLabel={'Edit ' + label + ' for ' + item.name + ', ' + quantityLabel(q)}
          onPress={() => { Keyboard.dismiss(); setOpen(true); }}>
          <Text style={[styles.bold, { color: theme.text, textAlign: 'center' }]}>
            {quantityLabel(q)}<Text style={{ color: theme.accent, fontSize: 12 }}> ▾</Text>
          </Text>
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
      <Text style={c.label}>{shopping ? 'Buying now · Planned ' + quantityLabel(item.requested) : 'Quantity needed'}</Text>
      <View style={styles.inputs}>
        <TextInput style={[c.input, { flex: 1 }]} accessibilityLabel="Quantity" value={value}
          onChangeText={setValue} selectTextOnFocus keyboardType="decimal-pad" returnKeyType="done" />
        <Text style={[styles.bold, { color: theme.text }]}>{unit}</Text>
      </View>
      {!quantity && <Text style={{ color: theme.danger }}>Enter 0.001 to 999999 with up to three decimals.</Text>}
      {shopping && (
        <View style={{ marginTop: 12 }}>
          <Text style={c.label}>Item total · {rateLabel(item.lastPrice, item.priceUnit)}</Text>
          <View style={styles.inputs}>
            <TextInput style={[c.input, { flex: 1 }]} accessibilityLabel="Override item total" value={price}
              placeholder={estimate == null ? 'Optional' : '$' + estimate.toFixed(2)}
              placeholderTextColor={theme.placeholder} onChangeText={setPrice}
              selectTextOnFocus keyboardType="decimal-pad" returnKeyType="done" />
            {!!price && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear fixed total"
              style={styles.step} onPress={() => setPrice('')}>
              <Text style={{ fontSize: 18, color: theme.text }}>✕</Text>
            </TouchableOpacity>}
          </View>
          {!!price && total == null && <Text style={{ color: theme.danger }}>Use zero or a positive amount with up to two decimals.</Text>}
        </View>
      )}
      <Text style={[styles.caption, { color: theme.textMuted, marginTop: 8 }]}>
        {shopping && price ? 'Fixed total. Clear it to use automatic pricing.'
          : quantity && estimate == null && shopping ? 'Enter the total or select the unit it is sold in.'
          : quantity && estimate == null ? 'No matching price. The new unit will be used on future lists.'
          : shopping ? 'Calculated from the quantity unless you enter a total.'
          : 'Changing units also sets the default for future lists.'}
      </Text>
      <Units unit={unit} choose={setUnit} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12 },
  step: { alignItems: 'center', justifyContent: 'center', height: 44, width: 38 },
  value: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 4 },
  bold: { fontSize: 14, fontWeight: '700' },
  caption: { fontSize: 13, lineHeight: 18, marginBottom: 5 },
  dialog: { width: '93%', maxHeight: '92%' },
  footer: { flexDirection: 'row', gap: 10, paddingTop: 8 },
  action: { flex: 1, paddingHorizontal: 6 },
  inputs: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  group: { marginTop: 12 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 12 },
  unitButton: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', padding: 12, borderRadius: 12 },
});
