import { useEffect } from 'react';
import { requireOptionalNativeModule } from 'expo';
import { Alert, ToastAndroid } from 'react-native';
import { ShareListService } from '../utils/shareList';

type Inbox = {
  addListener(event: 'incoming', callback: () => void): { remove(): void };
  take(): Promise<string | null>;
};
const inbox = requireOptionalNativeModule<Inbox>('ShoplistInbox');

export function useShoplistInbox(ready: boolean, open: (id: string) => void) {
  useEffect(() => {
    if (!ready || !inbox) return;
    const source = inbox;
    let active = true;
    let draining = false;
    let requested = false;
    async function drain() {
      if (draining) { requested = true; return; }
      draining = true;
      try {
        while (active) {
          requested = false;
          const content = await source.take();
          if (content === null) break;
          try {
            const result = await ShareListService.parseAndSave(content);
            if (active) {
              open(result.id);
              ToastAndroid.show(`Imported ${result.itemCount} items`, ToastAndroid.SHORT);
            }
          } catch (error) {
            Alert.alert('Import failed', error instanceof Error ? error.message : 'Invalid shopping list.');
          }
        }
      } catch {
        Alert.alert('Could not open attachment', 'Choose a .shoplist file up to 1 MB, or save it and use Import.');
      } finally {
        draining = false;
        if (active && requested) void drain();
      }
    }
    const sub = source.addListener('incoming', drain);
    void drain();
    return () => { active = false; sub.remove(); };
  }, [ready, open]);
}
