import { brandBook, cleanName } from '../utils/dictionary';
import { BrandCorrection } from './BrandCorrection';
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles } from '../theme/theme';
import { brandLabel } from '../utils/brands';
import { amount } from '../utils/trip';
import { ONE, parseQuantity, type Quantity } from '../utils/quantity';
import type { Choice, ReviewLine } from '../utils/receiptMatching';
import { UnitButton } from './QuantityControl';

type Props = {
  line: ReviewLine;
  choices: Choice[];
  trip: boolean;
  currentQuantity: (id?: string) => Quantity | undefined;
  onNotProduct?: () => void;
  onSave: (line: ReviewLine) => void;
};

export function ReceiptLineEditor({ line, choices, trip, currentQuantity, onSave, onNotProduct }: Props) {
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  const scroll = useRef<ScrollView>(null);
  const [choice, setChoice] = useState<Choice>({ id: line.id, name: line.name, brand: line.brand });
  const [keepSpelling, setKeepSpelling] = useState(false);
  const knownBrands = useMemo(() => brandBook(choices.map(c => c.brand)), [choices]);
  const suggested = trip ? choice.brand : knownBrands.resolve(choice.brand);
  const [query, setQuery] = useState('');
  const [price, setPrice] = useState(line.total.toFixed(2));
  const [quantity, setQuantity] = useState(line.quantity);
  const [count, setCount] = useState(line.quantity ? String(line.quantity.value) : '');
  const fallback = currentQuantity(choice.id) ?? ONE;
  const unit = quantity?.unit ?? fallback.unit;
  const parsed = parseQuantity(count || String(fallback.value), unit);
  const total = amount(price);
  const search = query.trim().toLowerCase();
  const matches = choices.filter(c => (c.name + ' ' + brandLabel(c.brand)).toLowerCase().includes(search));
  const valid = parsed && total != null && choice.name.trim() && (!trip || choice.id);
  const select = (next: Choice) => {
    setChoice(next);
    setKeepSpelling(false);
    setQuery('');
    scroll.current?.scrollTo({ y: 0 });
  };
  return (
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[c.card, { gap: 12, marginHorizontal: 12 }]}>
      <Text style={{ color: theme.textMuted }}>{line.label}</Text>
      {trip ? (
        <Text style={{ color: theme.text, fontSize: 19, fontWeight: '700' }}>
          {choice.id ? choice.name + ' · ' + brandLabel(choice.brand) : 'Choose a checked item below'}
        </Text>
      ) : (
        <>
          <TextInput style={c.input} accessibilityLabel="Product name" maxLength={120}
            value={choice.name} placeholder="Product name" placeholderTextColor={theme.placeholder}
            onChangeText={name => setChoice({ ...choice, name, id: undefined })} />
          <TextInput style={c.input} accessibilityLabel="Brand" maxLength={100}
            value={choice.brand === 'no-brand' ? '' : choice.brand}
            placeholder="Generic · optional brand" placeholderTextColor={theme.placeholder}
            autoCorrect={false} onChangeText={brand => { setKeepSpelling(false); setChoice({ ...choice, brand }); }} />
          <BrandCorrection typed={choice.brand} suggested={suggested} keep={keepSpelling}
            toggle={() => setKeepSpelling(!keepSpelling)} />
        </>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <View style={{ flexBasis: 110, flexGrow: 1 }}>
          <Text style={c.label}>Quantity</Text>
          <TextInput style={c.input} accessibilityLabel="Quantity" value={count} onChangeText={setCount}
            keyboardType="decimal-pad" placeholder={String(fallback.value)} placeholderTextColor={theme.textMuted} />
        </View>
        <View style={{ flexBasis: 110, flexGrow: 1 }}>
          <Text style={c.label}>Line total</Text>
          <TextInput style={c.input} accessibilityLabel="Line total" value={price} onChangeText={setPrice}
            keyboardType="decimal-pad" selectTextOnFocus />
        </View>
      </View>
      <UnitButton label="Unit" unit={unit} choose={next => setQuantity({ value: fallback.value, unit: next })} />
      <TouchableOpacity disabled={!valid} style={[c.primaryButton, !valid && { opacity: 0.4 }]}
        onPress={() => {
          if (parsed && total != null) onSave({
            ...line, ...choice, name: cleanName(choice.name), brand: keepSpelling ? cleanName(choice.brand) : suggested,
            category: choice.name === line.name ? line.category : undefined,
            total, quantity: count || quantity ? parsed : undefined, status: 'Edited', selected: true,
          });
        }}>
        <Text style={c.primaryButtonText}>Use item</Text>
      </TouchableOpacity>
      {onNotProduct && line.status !== 'Not a product' && (
        <TouchableOpacity accessibilityRole="button" onPress={onNotProduct} style={c.ghostButton}>
          <Text style={c.ghostButtonText}>Not a product</Text>
        </TouchableOpacity>
      )}
      <Text style={c.label}>{trip ? 'Match to a checked item' : 'Choose an existing product'}</Text>
      <TextInput style={c.input} placeholder="Search items or brands" accessibilityLabel="Search items or brands"
        value={query} onChangeText={setQuery} placeholderTextColor={theme.placeholder} />
      {matches.slice(0, 30).map(item => (
        <TouchableOpacity key={JSON.stringify([item.id, item.brand])} style={[c.ghostButton, { alignItems: 'flex-start' }]}
          onPress={() => select(item)}>
          <Text style={{ color: item.id === choice.id && item.brand === choice.brand ? theme.accent : theme.text }}>
            {item.name} · {brandLabel(item.brand)}
          </Text>
        </TouchableOpacity>
      ))}
      {!matches.length && <Text style={c.label}>No matching items</Text>}
      {matches.length > 30 && <Text style={c.label}>Search to narrow the results.</Text>}
    </ScrollView>
  );
}
