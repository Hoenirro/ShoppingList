import type { RootStackParamList, ShoppingSession } from '../types';

export function countTrips(sessions: ShoppingSession[]) {
  const counts = new Map<string, number>();
  for (const { listId } of sessions) {
    counts.set(listId, (counts.get(listId) ?? 0) + 1);
  }
  return counts;
}

export function filterTrips(sessions: ShoppingSession[], query: string | null, list?: RootStackParamList['History']) {
  // The shortcut follows the original list even if it has since been renamed.
  if (list && query === null) return sessions.filter(trip => trip.listId === list.listId);
  const term = query?.trim().toLowerCase();
  if (!term) return sessions;
  return sessions.filter(trip => trip.listName.toLowerCase().includes(term));
}

export type TripStatus = 'All' | 'Full' | 'Incomplete';
export type CategoryMetric = 'Spend' | 'Items';

export function inPeriod(trips: ShoppingSession[], days: number, now: number) {
  if (!days) return trips;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  return trips.filter(trip => trip.date >= start.getTime());
}

type ListSummary = {
  kind: 'list';
  listId: string;
  listName: string;
  paid: number;
  full: number;
  trips: number;
};
type CategorySummary = { kind: 'category'; name: string; cents: number; items: number };
type TripRow = { kind: 'trip'; trip: ShoppingSession; bought: number; full: boolean };

// Trips arrive newest first. Group by ID so renamed lists keep their earlier purchases.
// All monetary amounts in the summary are integer cents.
export function summarizeTrips(sessions: ShoppingSession[], status: TripStatus, catalog: ReadonlyMap<string, string>) {
  const lists = new Map<string, ListSummary>();
  const categories = new Map<string, CategorySummary>();
  const trips: TripRow[] = [];
  const counts = { All: sessions.length, Full: 0, Incomplete: 0 };
  let paid = 0, cents = 0, items = 0;
  let hasLegacyItems = false;

  for (const trip of sessions) {
    const purchases = trip.items.filter(item => item.checked);
    const full = purchases.length > 0 && purchases.length === trip.items.length;
    const outcome = full ? 'Full' : 'Incomplete';
    counts[outcome]++;
    if (status !== 'All' && status !== outcome) continue;

    trips.push({ kind: 'trip', trip, bought: purchases.length, full });
    const amount = Math.round(trip.total * 100);
    paid += amount;
    const list = lists.get(trip.listId) ?? {
      kind: 'list', listId: trip.listId, listName: trip.listName, paid: 0, full: 0, trips: 0,
    };
    list.paid += amount;
    list.trips++;
    if (full) list.full++;
    lists.set(trip.listId, list);

    // The amount paid can include a receipt adjustment that has no item category.
    for (const item of purchases) {
      if (item.category === undefined) hasLegacyItems = true;
      const snapshot = item.category === undefined ? catalog.get(item.masterItemId) : item.category;
      const name = snapshot?.trim() || 'Uncategorized';
      const group = categories.get(name) ?? { kind: 'category', name, cents: 0, items: 0 };
      const price = Math.round(item.price * 100);
      group.cents += price;
      group.items++;
      categories.set(name, group);
      cents += price;
      items++;
    }
  }

  return {
    trips, counts, paid, average: trips.length ? Math.round(paid / trips.length) : 0,
    lists: [...lists.values()].sort((a, b) => b.paid - a.paid),
    categories: [...categories.values()], cents, items, hasLegacyItems,
  };
}

export function categoryShares(summary: ReturnType<typeof summarizeTrips>, metric: CategoryMetric) {
  const key = metric === 'Spend' ? 'cents' : 'items';
  const total = summary[key];
  if (!total) return [];
  return summary.categories
    .map(group => ({ ...group, percent: 100 * group[key] / total }))
    .sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
}

