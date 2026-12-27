import { countTrips } from '../utils/history';
import { ReceiptScanner } from '../components/ReceiptScanner';
import { useAds } from '../components/Ads';
import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Alert, TextInput, Modal, StatusBar, KeyboardAvoidingView, ScrollView, useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ShoppingListStorage } from '../utils/storage';
import { ShareListService } from '../utils/shareList';
import { ShoppingList, ActiveSession } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { makeCommonStyles, makeShadow } from '../theme/theme';

export default function WelcomeScreen({ navigation }: any) {
  const { privacyRequired, showPrivacy } = useAds();
  const { theme } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const c = makeCommonStyles(theme);

  const [tripCounts, setTripCounts] = useState(new Map<string, number>());
  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [scanning, setScanning] = useState(false);
  const creating = useRef(false);
  const [newListName, setNewListName] = useState('');
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [isImporting, setIsImporting] = useState(false);

  // Inline rename state: which list is being renamed + current edit value
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameInputRef = useRef<TextInput>(null);

  useFocusEffect(
    useCallback(() => {
      loadData();
      // Load the badges separately so a long history never delays the list cards.
      let focused = true;
      ShoppingListStorage.getSessions().then(trips => {
        if (focused) setTripCounts(countTrips(trips));
      });
      return () => { focused = false; };
    }, [])
  );

  const loadData = async () => {
    const [allLists, allSessions] = await Promise.all([
      ShoppingListStorage.getAllLists(),
      ShoppingListStorage.getAllActiveSessions(),
    ]);
    setLists(allLists);
    setActiveSessions(allSessions);
  };

  const createNewList = async () => {
    if (!newListName.trim()) { Alert.alert('Error', 'Please enter a list name'); return; }
    if (creating.current) return;
    creating.current = true;
    const id = String(Date.now());
    try {
      await ShoppingListStorage.saveList({
        id, name: newListName.trim(), createdAt: Date.now(), updatedAt: Date.now(), items: [],
      });
      setNewListName('');
      setModalVisible(false);
      navigation.navigate('ShoppingList', { listId: id, openPicker: true });
    } catch {
      Alert.alert('Could not create list', 'Please try again.');
    } finally {
      creating.current = false;
    }
  };

  // ── Inline rename ──────────────────────────────────────────────────────────
  const startRename = (list: ShoppingList) => {
    setRenamingId(list.id);
    setRenameValue(list.name);
  };

  const commitRename = async (item: ShoppingList) => {
    const name = renameValue.trim();
    setRenamingId(id => id === item.id ? null : id);
    if (!name || name === item.name) return;
    try {
      await ShoppingListStorage.renameList(item.id, name);
      await loadData();
    } catch {
      Alert.alert('Could not rename list', 'Please try again.');
    }
  };

  // ── Delete with active session guard ──────────────────────────────────────
  const cancelTrip = async (listId: string, removeList = false) => {
    try {
      await ShoppingListStorage.clearActiveSession(listId);
      if (removeList) await ShoppingListStorage.deleteList(listId);
      await loadData();
    } catch {
      Alert.alert('Could not cancel trip', 'Please try again.');
    }
  };

  const deleteList = async (listId: string, listName: string) => {
    const isActive = await ShoppingListStorage.isListActivelyBeingShopped(listId);
    if (isActive) {
      Alert.alert(
        'List In Use',
        `"${listName}" has an active shopping trip. Cancel the trip before deleting?`,
        [
          { text: 'Keep', style: 'cancel' },
          {
            text: 'Cancel Trip & Delete', style: 'destructive',
            onPress: () => cancelTrip(listId, true),
          },
        ]
      );
      return;
    }
    Alert.alert('Delete List', `Delete "${listName}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => { await ShoppingListStorage.deleteList(listId); loadData(); },
      },
    ]);
  };

  const handleShareList = async (list: ShoppingList) => {
    try { await ShareListService.exportList(list); }
    catch (error: any) { Alert.alert('Share Failed', error.message || 'Could not share this list.'); }
  };

  const handleImportList = async () => {
    if (isImporting) return;
    setIsImporting(true);
    try {
      const result = await ShareListService.importList();
      if (result) {
        navigation.navigate('ShoppingList', { listId: result.id });
      }
    } catch (error: any) {
      Alert.alert('Import Failed', error.message || 'Could not import this list.');
    } finally {
      setIsImporting(false);
    }
  };

  const renderActiveSession = (session: ActiveSession) => (
    <View key={session.listId} style={styles.activeSessionWrapper}>
      <TouchableOpacity
        style={[styles.activeSessionCard, { backgroundColor: theme.card }, makeShadow(theme, 'md')]}
        onPress={() => navigation.navigate('ActiveList', { listId: session.listId })}
        activeOpacity={0.85}
      >
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={[styles.activeSessionLabel, { color: theme.success }]}>🛒 ACTIVE SHOPPING</Text>
          <Text style={[styles.activeSessionName, { color: theme.text }]}>{session.listName}</Text>
        </View>
        <View>
          <Text style={[styles.activeSessionStats, { color: theme.success }]}>
            {Object.keys(session.checkedItems).length} / {session.items.length}
          </Text>
          <Text style={[styles.activeSessionResume, { color: theme.textMuted }]}>Tap to resume →</Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.clearActiveBtn, { backgroundColor: theme.card, borderWidth: 0 }]}
        onPress={() => {
          Alert.alert('Cancel Shopping', `Cancel trip for "${session.listName}"? Progress will be lost.`, [
            { text: 'Keep', style: 'cancel' },
            {
              text: 'Cancel Trip', style: 'destructive',
              onPress: () => cancelTrip(session.listId),
            },
          ]);
        }}
      >
        <Text style={[styles.clearActiveBtnText, { color: theme.danger }]}>✕ Cancel trip</Text>
      </TouchableOpacity>
    </View>
  );

  const renderList = ({ item }: { item: ShoppingList }) => {
    const isRenaming = renamingId === item.id;
    const isActive = activeSessions.some(s => s.listId === item.id);
    const trips = tripCounts.get(item.id) ?? 0;
    const openList = () => navigation.navigate('ShoppingList', { listId: item.id });

    return (
      <View style={[c.card, styles.listItem]}>
        <View style={styles.listInfo}>
          {isRenaming ? (
            <TextInput
              ref={renameInputRef}
              autoFocus
              accessibilityLabel="List name"
              style={[styles.renameInput, { color: theme.text, borderColor: theme.accent, backgroundColor: theme.inputBg }]}
              maxLength={256}
              value={renameValue}
              onChangeText={setRenameValue}
              onBlur={() => commitRename(item)}
              submitBehavior="blurAndSubmit"
              selectTextOnFocus
              returnKeyType="done"
            />
          ) : (
            <TouchableOpacity style={styles.listSummary} accessibilityRole="button"
              onPress={openList} activeOpacity={0.75}>
              {width / fontScale >= 400 && (
                <View style={[styles.listIconBox, { backgroundColor: isActive ? theme.success + '33' : theme.chip }]}>
                  <Text style={{ fontSize: 22 }}>{isActive ? '🛒' : '📋'}</Text>
                </View>
              )}
              <View style={styles.listInfo}>
                <Text style={[styles.listName, { color: theme.text }]}>{item.name}</Text>
                <Text style={[styles.listMeta, { color: theme.textMuted }]}>
                  {item.items.length} items · {new Date(item.updatedAt).toLocaleDateString()}
                  {isActive ? ' · 🟢 Shopping' : ''}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        </View>

        {!isRenaming && trips > 0 && (
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: theme.accent + '20' }]}
            accessibilityRole="button"
            accessibilityLabel={`History for ${item.name}, ${trips} ${trips === 1 ? 'trip' : 'trips'}`}
            onPress={() => navigation.navigate('History', { listId: item.id, listName: item.name })}
            hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
          >
            <Text style={styles.actionBtnText}>📊</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.actionBtn, { backgroundColor: theme.accent + '20' }]}
          accessibilityRole="button"
          accessibilityLabel={isRenaming ? 'Save list name' : 'Edit list'}
          onPress={() => isRenaming ? renameInputRef.current?.blur() : startRename(item)}
          hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
        >
          <Text style={[styles.actionBtnText, { color: theme.text }]}>{isRenaming ? '✓' : '✎'}</Text>
        </TouchableOpacity>

        {isRenaming ? (
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: theme.danger + '20' }]}
            accessibilityRole="button"
            accessibilityLabel="Delete list"
            onPress={() => deleteList(item.id, item.name)}
            hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
          >
            <Text style={styles.actionBtnText}>🗑️</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.actionBtn, { backgroundColor: theme.accent + '20' }]}
            accessibilityRole="button"
            accessibilityLabel="Share list"
            onPress={() => handleShareList(item)}
            hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
          >
            <Text style={[styles.actionBtnText, { color: theme.text }]}>↑</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={c.screen}>
      <StatusBar barStyle={theme.statusBarStyle} backgroundColor={theme.headerBg} />

      {/* Top nav bar */}
      <View style={[styles.topBar, c.toolbar]}>
        <TouchableOpacity style={[styles.navPill, { backgroundColor: theme.chip }]} onPress={() => navigation.navigate('ItemManager')}>
          <Text accessible={false} style={styles.navIcon}>📦</Text>
          <Text style={[styles.navPillText, { color: theme.text }]}>Items</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityLabel="History" accessibilityRole="button"
          style={[styles.navPill, { backgroundColor: theme.chip }]} onPress={() => navigation.navigate('History')}>
          <Text accessible={false} style={styles.navIcon}>📊</Text>
          <Text style={[styles.navPillText, { color: theme.text }]}>History</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.navPill, { backgroundColor: theme.chip }]} onPress={() => navigation.navigate('Theme')}>
          <Text accessible={false} style={styles.navIcon}>🎨</Text>
          <Text style={[styles.navPillText, { color: theme.text }]}>Theme</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={lists}
        renderItem={renderList}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContainer}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            {/* Active sessions — one card per active trip */}
            {activeSessions.map(renderActiveSession)}

            {/* Section header */}
            <View style={styles.sectionHeader}>
              <Text style={[c.sectionTitle, { color: theme.text }]}>Your Lists</Text>
              <TouchableOpacity
                style={[styles.importBtn, { backgroundColor: theme.chip }, c.panelBorder]}
                onPress={handleImportList}
                disabled={isImporting}
              >
                <Text style={[styles.importBtnText, { color: theme.accent }]}>
                  {isImporting ? 'Importing…' : '↓ Import'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        }
        ListFooterComponent={privacyRequired ? (
          <TouchableOpacity accessibilityRole="button" style={{ padding: 16 }} onPress={showPrivacy}>
            <Text style={{ color: theme.accent, textAlign: 'center' }}>Ad privacy options</Text>
          </TouchableOpacity>
        ) : null}
        ListEmptyComponent={
          <View style={c.emptyContainer}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>🛍️</Text>
            <Text style={c.emptyText}>No shopping lists yet</Text>
            <Text style={c.emptySubtext}>Tap + to create one or ↓ Import to receive one</Text>
          </View>
        }
      />

      {/* FAB */}
      <TouchableOpacity
        accessibilityLabel="Create shopping list"
        style={[styles.fab, { backgroundColor: theme.accent, ...makeShadow(theme, 'lg') }]}
        onPress={() => setModalVisible(true)}
      >
        <Text style={[styles.fabText, { color: theme.accentText }]}>+</Text>
      </TouchableOpacity>

      {scanning && (
        <ReceiptScanner mode="list" initialName={newListName}
          close={() => { setScanning(false); setModalVisible(true); }}
          created={listId => {
            setScanning(false);
            setNewListName('');
            navigation.navigate('ShoppingList', { listId });
          }} />
      )}

      {/* Create List Modal */}
      <Modal animationType="fade" transparent visible={modalVisible} onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior="padding" style={c.modalOverlay}>
          <ScrollView
            style={{ width: '100%' }}
            contentContainerStyle={styles.dialogArea}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={c.modalCard}>
              <Text style={c.modalTitle}>New Shopping List</Text>
              <TextInput
                style={[c.input, { marginBottom: 20 }]}
                placeholder="e.g. Weekly Groceries"
                placeholderTextColor={theme.placeholder}
                maxLength={256}
                value={newListName}
                onChangeText={setNewListName}
                autoFocus
                onSubmitEditing={createNewList}
                returnKeyType="done"
              />
              <View style={styles.modalButtons}>
                <TouchableOpacity style={[c.ghostButton, { flex: 1, marginRight: 8 }]} onPress={() => { setModalVisible(false); setNewListName(''); }}>
                  <Text style={c.ghostButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[c.primaryButton, { flex: 1, marginLeft: 8 }]} onPress={createNewList}>
                  <Text style={c.primaryButtonText}>Create</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity accessibilityRole="button" style={{ paddingTop: 16, paddingBottom: 6, alignItems: 'center' }}
                onPress={() => { setModalVisible(false); setScanning(true); }}>
                <Text style={[c.ghostButtonText, { color: theme.accent }]}>Create from receipt</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  dialogArea: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  topBar: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, gap: 8 },
  navPill: {
    flex: 1, minHeight: 46, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 10,
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 5,
  },
  navIcon: { fontSize: 15 },
  navPillText: { fontSize: 14, textAlign: 'center', fontWeight: '700' },
  listContainer: { padding: 16, paddingBottom: 100 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  importBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  importBtnText: { fontSize: 13, fontWeight: '700' },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  listSummary: { flexDirection: 'row', alignItems: 'center' },
  listIconBox: { width: 46, height: 46, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  listInfo: { flex: 1 },
  listName: { fontSize: 16, fontWeight: '600', marginBottom: 3 },
  listMeta: { fontSize: 13 },
  renameInput: {
    fontSize: 15, fontWeight: '600', borderBottomWidth: 1.5,
    paddingVertical: 10, paddingHorizontal: 8, borderRadius: 8,
  },
  actionBtn: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  actionBtnText: { fontSize: 17, fontWeight: '700' },
  activeSessionWrapper: { marginBottom: 12 },
  activeSessionCard: { borderRadius: 14, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  activeSessionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, opacity: 0.9, marginBottom: 4 },
  activeSessionName: { fontSize: 18, fontWeight: '700' },
  activeSessionStats: { fontSize: 20, fontWeight: '700', textAlign: 'right' },
  activeSessionResume: { fontSize: 13, fontWeight: '600', textAlign: 'right' },
  clearActiveBtn: { borderRadius: 10, paddingVertical: 8, alignItems: 'center', borderWidth: 1 },
  clearActiveBtnText: { fontSize: 13, fontWeight: '600' },
  fab: { position: 'absolute', bottom: 28, right: 22, width: 58, height: 58, borderRadius: 29, justifyContent: 'center', alignItems: 'center' },
  fabText: { fontSize: 28, fontWeight: '300', lineHeight: 32 },
  modalButtons: { flexDirection: 'row' },
});
