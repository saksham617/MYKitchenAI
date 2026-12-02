// DEMO (branch demo-ml): remembers today's approved meal in memory so the
// cart screen can build from it. Not saved anywhere; resets on app reload.
// (The real version is Phase 7/10: an approved meal becomes a `meal` row.)

import { useSyncExternalStore } from 'react';

export type ApprovedMeal = {
  mealName: string; // "Lunch"
  dishes: { id: string; name: string }[];
};

let current: ApprovedMeal | null = null;
const listeners = new Set<() => void>();

export function setApprovedMeal(meal: ApprovedMeal | null) {
  current = meal;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useApprovedMeal(): ApprovedMeal | null {
  return useSyncExternalStore(subscribe, () => current, () => current);
}
