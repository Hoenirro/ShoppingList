import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Share, Modal,
  StatusBar, Alert, Keyboard, TextInput, ScrollView,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ShoppingSession, RootStackParamList } from '../types';
import { ShoppingListStorage } from '../utils/storage';
import {
  filterTrips, inPeriod, summarizeTrips, categoryShares, type TripStatus, type CategoryMetric,
} from '../utils/history';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles } from '../theme/theme';
import { ShoppingBanner } from '../components/Ads';

const PRESETS = [
  { label: 'All time', days: 0 },
  { label: 'Last 7 days', days: 7 },
  { label: 'Last 30 days', days: 30 },
  { label: 'Last 90 days', days: 90 },
  { label: 'Last 180 days', days: 180 },
  { label: 'Last 365 days', days: 365 },
];
type Tab = 'Trips' | 'Lists' | 'Categories';
type Summary = ReturnType<typeof summarizeTrips>;
type Row = Summary['trips'][number] | Summary['lists'][number] | ReturnType<typeof categoryShares>[number];
const money = (cents: number) => '$' + (cents / 100).toFixed(2);
const tripCount = (n: number) => n + (n === 1 ? ' trip' : ' trips');
const itemCount = (n: number) => n + (n === 1 ? ' item' : ' items');

function Choices<T extends string>({ options, value, select, label }: {
  options: readonly T[];
  value: T;
  select: (value: T) => void;
  label?: (value: T) => string;
}) {
  const { theme } = useTheme();
  return (
    <View style={[styles.choices, { backgroundColor: theme.chip }]}>
      {options.map(option => {
        const selected = option === value;
        return (
          <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{ selected }}
            onPress={() => { Keyboard.dismiss(); select(option); }}
            style={[styles.choice, selected && { backgroundColor: theme.accent }]}>
            <Text style={[styles.buttonText, { color: selected ? theme.accentText : theme.text }]}>
              {label ? label(option) : option}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export default function HistoryScreen({ navigation, route }: NativeStackScreenProps<RootStackParamList, 'History'>) {
  const { theme } = useTheme();
  const c = makeCommonStyles(theme);
  const results = useRef<FlatList<Row>>(null);
  const [sessions, setSessions] = useState<ShoppingSession[]>([]);
  const [catalog, setCatalog] = useState(new Map<string, string>());
  const [scope, setScope] = useState(route.params);
  const [search, setSearch] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [period, setPeriod] = useState(PRESETS[0]);
  const [showPeriods, setShowPeriods] = useState(false);
  const [status, setStatus] = useState<TripStatus>('All');
  const [tab, setTab] = useState<Tab>('Trips');
  const [metric, setMetric] = useState<CategoryMetric>('Spend');
  const query = search ?? scope?.listName ?? '';

  useEffect(() => {
    setScope(route.params);
    setSearch(null);
  }, [route.params]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useFocusEffect(useCallback(() => {
    let focused = true;
    ShoppingListStorage.getSessions().then(async trips => {
      if (!focused) return;
      setSessions(trips);
      if (trips.some(trip => trip.items.some(item => item.checked && item.category === undefined))) {
        const products = await ShoppingListStorage.getAllMasterItems();
        if (focused) setCatalog(new Map(products.map(p => [p.id, p.category ?? ''])));
      }
    });
    return () => { focused = false; };
  }, []));

  const matching = useMemo(() => filterTrips(sessions, search, scope), [sessions, search, scope]);
  const dated = useMemo(() => inPeriod(matching, period.days, Date.now()), [matching, period]);
  const summary = useMemo(() => summarizeTrips(dated, status, catalog), [dated, status, catalog]);
  const { trips, counts, paid, average, lists, items, cents } = summary;
  const activeMetric = cents ? metric : 'Items';
  const categories = useMemo(() => categoryShares(summary, activeMetric), [summary, activeMetric]);
  const rows = tab === 'Trips' ? trips : tab === 'Lists' ? lists : categories;
  const muted = [styles.meta, { color: theme.textMuted }];
  const title = [styles.title, { color: theme.text }];
  const amount = [styles.amount, { color: theme.accent }];

  const changeSearch = (text: string | null) => {
    setSearch(text);
    results.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const shareTrips = async () => {
    Keyboard.dismiss();
    const message = [
      '🛒 SHOPPING HISTORY',
      [period.label, status + ' trips', tripCount(trips.length)].join(' · '),
      '--------------------------------',
      ...trips.map(({ trip, bought }) =>
        [new Date(trip.date).toLocaleDateString(), trip.listName, bought + '/' + trip.items.length + ' bought',
          money(Math.round(trip.total * 100))].join('  ')),
      '--------------------------------',
      'TOTAL   ' + money(paid),
    ].join('\n');
    try {
      await Share.share({ message, title: 'Shopping History' });
    } catch {
      Alert.alert('Error', 'Could not share history.');
    }
  };

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'category') {
      const percent = item.percent > 0 && item.percent < 0.1 ? '<0.1' : +item.percent.toFixed(1);
      return (
        <View style={c.card} accessible>
          <View style={styles.line}>
            <Text style={[title, styles.name]}>{item.name}</Text>
            <Text style={amount}>{percent}%</Text>
          </View>
          <View style={[styles.track, { backgroundColor: theme.chip }]}>
            <View style={[styles.fill, { width: `${item.percent}%`, backgroundColor: theme.accent }]} />
          </View>
          <Text style={muted}>{money(item.cents)} · {itemCount(item.items)}</Text>
        </View>
      );
    }
    if (item.kind === 'list') {
      return (
        <TouchableOpacity style={c.card} accessibilityRole="button" accessibilityHint="Show trips for this list"
          onPress={() => {
            Keyboard.dismiss();
            setScope({ listId: item.listId, listName: item.listName });
            changeSearch(null);
            setTab('Trips');
          }}>
          <View style={styles.line}>
            <Text style={[title, styles.name]}>{item.listName}</Text>
            <Text style={amount}>{money(item.paid)}  ›</Text>
          </View>
          <Text style={[muted, styles.detail]}>
            {tripCount(item.trips)} · {item.full} full · {item.trips - item.full} incomplete
          </Text>
        </TouchableOpacity>
      );
    }

    const { trip, bought, full } = item;
    return (
      <TouchableOpacity style={c.card} accessibilityRole="button" accessibilityHint="Open trip details"
        onPress={() => {
          Keyboard.dismiss();
          navigation.navigate('SessionDetails', { sessionId: trip.id });
        }}>
        <View style={styles.line}>
          <Text style={[title, styles.name]}>{trip.listName}</Text>
          <Text style={amount}>{money(Math.round(trip.total * 100))}</Text>
        </View>
        <View style={[styles.line, styles.detail]}>
          <Text style={muted}>{new Date(trip.date).toLocaleDateString()}</Text>
          <View style={[styles.badge, { backgroundColor: (full ? theme.success : theme.warning) + '22' }]}>
            <Text style={[styles.badgeText, { color: theme.text }]}>
              {full ? '✓ Full' : 'Incomplete'} · {bought}/{trip.items.length} bought
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const header = typing ? (
    <Text style={[muted, { marginBottom: 8 }]}>
      {period.label} · {status} · {tripCount(trips.length)} · {money(paid)}
    </Text>
  ) : (
    <View style={styles.header}>
      <View style={styles.line}>
        <TouchableOpacity style={[styles.button, { backgroundColor: theme.chip }]} accessibilityRole="button"
          accessibilityLabel={'Date range, ' + period.label}
          onPress={() => { Keyboard.dismiss(); setShowPeriods(true); }}>
          <Text style={[styles.buttonText, { color: theme.text }]}>{period.label}  ▾</Text>
        </TouchableOpacity>
        {trips.length > 0 && (
          <TouchableOpacity style={styles.button} accessibilityRole="button" onPress={shareTrips}>
            <Text style={[styles.buttonText, { color: theme.text }]}>↑ Share trips</Text>
          </TouchableOpacity>
        )}
      </View>

      {dated.length > 0 && (
        <View style={[c.card, styles.summary]}>
          <View style={styles.line}>
            <View>
              <Text style={muted}>Total spent</Text>
              <Text style={[styles.total, { color: theme.text }]} accessibilityLiveRegion="polite">{money(paid)}</Text>
            </View>
            <View>
              <Text style={muted}>Avg. per trip</Text>
              <Text style={title}>{trips.length ? money(average) : '—'}</Text>
            </View>
          </View>
          <Choices<TripStatus> options={['All', 'Full', 'Incomplete']} value={status} select={setStatus}
            label={key => key + ' ' + counts[key]} />
        </View>
      )}
      {trips.length > 0 && (
        <Choices<Tab> options={['Trips', 'Lists', 'Categories']} value={tab} select={setTab} />
      )}
      {trips.length > 0 && tab === 'Categories' && items > 0 && (
        <>
          {cents > 0 && (
            <Choices<CategoryMetric> options={['Spend', 'Items']} value={activeMetric} select={setMetric}
              label={key => key === 'Spend' ? 'By spend' : 'By item count'} />
          )}
          <Text style={muted}>
            {activeMetric === 'Spend'
              ? 'Based on checked item prices (' + money(cents) + ') before receipt adjustments.'
              : cents ? 'Based on ' + itemCount(items) + ' checked, including zero-price items.'
                : 'Showing item counts because there is no recorded item spending.'}
            {summary.hasLegacyItems ? ' Older trips use current product categories when available.' : ''}
          </Text>
        </>
      )}
    </View>
  );

  const emptyMessage = !sessions.length ? 'Complete a shopping trip to see it here.'
    : !matching.length ? 'Try another list name or clear the search.'
    : !dated.length ? 'Choose a longer date range.'
    : !trips.length ? 'Choose All to see every trip in this period.'
    : 'No items were checked on these trips.';

  return (
    <View style={c.screen}>
      <StatusBar barStyle={theme.statusBarStyle} backgroundColor={theme.headerBg} />
      <View style={[styles.topBar, c.toolbar]}>
        <TextInput
          accessibilityLabel="Search history by list name"
          placeholder="Search by list name"
          placeholderTextColor={theme.textMuted}
          style={[c.input, { paddingRight: query ? 50 : 12 }]}
          value={query} onChangeText={changeSearch} autoCorrect={false} onBlur={() => setTyping(false)}
          returnKeyType="search" onSubmitEditing={Keyboard.dismiss}
        />
        {!!query && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear list search"
            style={styles.clearSearch} onPress={() => changeSearch('')}>
            <Text style={{ color: theme.text, fontSize: 18 }}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList<Row>
        ref={results}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        data={rows} renderItem={renderRow}
        keyExtractor={row => row.kind + '-' + (row.kind === 'trip' ? row.trip.id : row.kind === 'list' ? row.listId : row.name)}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View style={[c.emptyContainer, { paddingVertical: 24 }]}>
            <Text style={c.emptyText}>
              {!sessions.length ? 'No history yet' : !trips.length ? 'No matching trips' : 'No category data'}
            </Text>
            <Text style={[c.emptySubtext, { color: theme.textMuted }]}>{emptyMessage}</Text>
          </View>
        }
      />

      <Modal visible={showPeriods} transparent animationType="fade" onRequestClose={() => setShowPeriods(false)}>
        <View style={c.modalOverlay}>
          <View style={[c.modalCard, { maxHeight: '90%' }]}>
            <Text style={c.modalTitle}>Date range</Text>
            <ScrollView>
              {showPeriods && PRESETS.map(preset => {
                const selected = preset.days === period.days;
                const count = inPeriod(matching, preset.days, Date.now()).length;
                return (
                  <TouchableOpacity key={preset.days} accessibilityRole="button" accessibilityState={{ selected }}
                    style={[styles.line, styles.preset, { borderColor: selected ? theme.accent : theme.border },
                      selected && { backgroundColor: theme.accent + '18' }]}
                    onPress={() => { setPeriod(preset); setShowPeriods(false); }}>
                    <Text style={[title, styles.name]}>{selected ? '✓ ' : ''}{preset.label}</Text>
                    <Text style={muted}>{tripCount(count)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity style={c.ghostButton} onPress={() => setShowPeriods(false)}>
              <Text style={c.ghostButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <ShoppingBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 14, paddingVertical: 10, justifyContent: 'center', borderBottomWidth: 1 },
  clearSearch: { position: 'absolute', right: 14, width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 40 },
  header: { gap: 10, marginBottom: 12 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  summary: { gap: 12, marginBottom: 0 },
  total: { fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  button: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10 },
  buttonText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', padding: 3, borderRadius: 12 },
  choice: { flexGrow: 1, minHeight: 40, paddingVertical: 6, paddingHorizontal: 7, justifyContent: 'center', borderRadius: 9 },
  title: { fontSize: 16, fontWeight: '700' },
  name: { flexGrow: 1, flexBasis: '45%' },
  amount: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  meta: { fontSize: 14, lineHeight: 20 },
  detail: { marginTop: 7 },
  badge: { borderRadius: 8, paddingVertical: 5, paddingHorizontal: 8 },
  badgeText: { fontSize: 13, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, marginVertical: 9, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  preset: { padding: 12, borderRadius: 10, borderWidth: 1, marginBottom: 8 },
});
