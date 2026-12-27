import { requireOptionalNativeModule } from 'expo';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { receiptText } from './receipt';
import { rememberMatches, type Alias, type ReviewLine } from './receiptMatching';
import type { ShoppingListItem } from '../types';

type Reader = { scanReceipt?: (uri: string) => Promise<Parameters<typeof receiptText>[0]> };
const reader = requireOptionalNativeModule<Reader>('ShoplistInbox');
export const canScan = typeof reader?.scanReceipt === 'function';

export async function readPhoto(uri: string) {
  if (!reader?.scanReceipt) throw Error('Install the Android build with receipt scanning or paste the receipt text.');
  return receiptText(await reader.scanReceipt(uri));
}

export async function pickReceipt(camera: boolean) {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    throw Error('Allow camera access to take a photo, or choose one from your photos.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1 };
  const result = await (camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  return result.canceled ? undefined : result.assets[0]?.uri;
}

const aliasKey = '@receipt_matches_v1';

export async function loadMatches(): Promise<Alias[]> {
  try {
    const data = JSON.parse(await AsyncStorage.getItem(aliasKey) ?? '[]');
    return Array.isArray(data) ? data.filter(a => typeof a?.label === 'string' &&
      typeof a.id === 'string' && typeof a.brand === 'string' && (a.store == null || typeof a.store === 'string')) : [];
  } catch { return []; }
}

export async function saveMatches(rows: ReviewLine[], items: ShoppingListItem[], store?: string) {
  const next = rememberMatches(await loadMatches(), rows, items, store);
  // A cache failure should never cause a second copy of an already saved list.
  try { await AsyncStorage.setItem(aliasKey, JSON.stringify(next)); } catch { /* optional */ }
}
