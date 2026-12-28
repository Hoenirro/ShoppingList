import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles } from '../theme/theme';
import {
  correctionKey, exportCorrections, loadCorrections, removeCorrections, type Correction,
} from '../utils/receiptTraining';

export { recordCorrections } from '../utils/receiptTraining';

function describe(product: string | null, brand: string | null) {
  return [product || 'Unidentified', brand].filter(Boolean).join(' · ');
}

export function ReceiptTrainingPanel() {
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  const [rows, setRows] = useState<Correction[]>([]);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadCorrections().then(setRows).catch(() => setFailed(true)).finally(() => setBusy(false));
  }, []);

  async function remove(row?: Correction) {
    setBusy(true);
    try {
      setRows(await removeCorrections(row));
      setFailed(false);
    } catch {
      Alert.alert('Could not remove training data', 'Please try again.');
    } finally { setBusy(false); }
  }

  async function share() {
    setBusy(true);
    try {
      await exportCorrections(rows);
    } catch {
      Alert.alert('Could not share training data', 'Check that sharing is available and try again.');
    } finally { setBusy(false); }
  }

  const clear = () => Alert.alert('Clear training data?',
    'This deletes the examples and cached export on this device. Your lists, trips and remembered matches stay intact.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => remove() }]);

  const note = { color: theme.textMuted, fontSize: 15 };
  return (
    <View style={{ flex: 1, gap: 10, paddingHorizontal: 12 }}>
      <Text style={{ color: theme.text }}>
        Development only · {rows.length} {rows.length === 1 ? 'example' : 'examples'}
      </Text>
      <Text style={note}>Review the labels below for mistakes or personal details before sharing the JSON file.</Text>
      <FlatList style={{ flex: 1 }} data={rows} keyExtractor={correctionKey}
        ListEmptyComponent={busy ? <ActivityIndicator color={theme.accent} /> :
          <Text style={note}>{failed ? 'Could not read examples. Reopen this screen to retry.' :
            'Correct a product or brand, then create the list or apply the receipt to a trip. Corrections will appear here.'}</Text>}
        renderItem={({ item }) => (
          <View style={[c.card, { gap: 5 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[note, { flex: 1 }]}>{item.store || 'Unknown store'} · {item.source}</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Remove ' + item.originalText}
                disabled={busy} style={{ padding: 12 }} onPress={() => remove(item)}>
                <Text style={{ color: theme.danger }}>Remove</Text>
              </TouchableOpacity>
            </View>
            <Text style={{ color: theme.text, fontWeight: '700' }}>{item.originalText}</Text>
            <Text style={note}>{describe(item.prediction, item.predictedBrand)}</Text>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '700' }}>
              → {item.kind === 'not_product' ? 'Not a product' : describe(item.correctProduct, item.correctBrand)}
            </Text>
          </View>
        )} />
      <TouchableOpacity accessibilityRole="button" disabled={busy || !rows.length} onPress={share}
        style={[c.primaryButton, (busy || !rows.length) && { opacity: 0.45 }]}>
        <Text style={c.primaryButtonText}>Export training data</Text>
      </TouchableOpacity>
      {(!!rows.length || failed) && <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={clear}
        style={c.ghostButton}><Text style={{ color: theme.danger }}>Clear training data</Text></TouchableOpacity>}
    </View>
  );
}
