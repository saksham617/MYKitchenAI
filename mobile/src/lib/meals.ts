// The four fixed meals (#078). Every household meal time and every cook
// arrival time belongs to exactly one of these, at most one time each.
// The codes must match the database's checks (migration 20261111134531).

export type MealLabel = 'breakfast' | 'lunch' | 'dinner' | 'snacks_other';

export const MEALS: {
  value: MealLabel;
  name: string;
  // Pre-filled for a household with no meal times yet (#078). Snacks/Other
  // has none: it's only added when the household asks for it.
  suggestedTime: string | null;
  // Where the time picker starts when the household adds this meal by hand
  // or ticks "cook comes for this". Just a starting point to edit.
  startTime: string;
  startArrival: string;
}[] = [
  { value: 'breakfast', name: 'Breakfast', suggestedTime: '08:30:00', startTime: '08:30:00', startArrival: '07:00:00' },
  { value: 'lunch', name: 'Lunch', suggestedTime: '13:30:00', startTime: '13:30:00', startArrival: '11:00:00' },
  { value: 'dinner', name: 'Dinner', suggestedTime: '20:30:00', startTime: '20:30:00', startArrival: '18:30:00' },
  { value: 'snacks_other', name: 'Snacks/Other', suggestedTime: null, startTime: '17:00:00', startArrival: '16:00:00' },
];

export function mealName(value: string) {
  return MEALS.find((m) => m.value === value)?.name ?? value;
}

// Breakfast, Lunch, Dinner, Snacks/Other — always in this order on screen.
export function mealOrder(value: string) {
  const index = MEALS.findIndex((m) => m.value === value);
  return index === -1 ? MEALS.length : index;
}

// One household meal time (`household_meal_time`). Times are "HH:MM:SS".
export type MealTime = { meal_label: MealLabel; target_time: string };

// One of the cook's arrival times (`cook_arrival_time`).
export type CookArrival = { meal_label: MealLabel; arrival_time: string };
