// Intensity levels, totals and streaks
import { addDays, pad } from './dates.js';
import { getMin, isRest } from './store.js';

// Level boundaries as a share of the daily goal:
// under 50% -> 1, under 100% -> 2, under 200% -> 3, otherwise 4
export const LEVEL_STEPS = [0.5, 1, 2];

export function level(min, goalMin) {
  if (!min) return 0;
  const r = min / (goalMin || 30);
  if (r < LEVEL_STEPS[0]) return 1;
  if (r < LEVEL_STEPS[1]) return 2;
  if (r < LEVEL_STEPS[2]) return 3;
  return 4;
}

export function totalMinutes(data, id) {
  let t = 0;
  for (const day of Object.values(data.logs)) t += day[id] || 0;
  return t;
}

export function monthMinutes(data, id, year, monthIndex) {
  const prefix = `${year}-${pad(monthIndex + 1)}-`;
  let t = 0;
  for (const [key, day] of Object.entries(data.logs)) if (key.startsWith(prefix)) t += day[id] || 0;
  return t;
}

// Grows with each consecutive day that has at least 1 minute logged.
// Rest days are skipped: they neither break nor extend the streak.
// If nothing is logged today yet, the streak up to yesterday is shown.
export function streak(data, id, today) {
  let earliest = null;
  for (const [key, day] of Object.entries(data.logs)) {
    if (day[id] > 0 && (earliest === null || key < earliest)) earliest = key;
  }
  if (earliest === null) return 0;

  let d = today;
  if (!(getMin(data, d, id) > 0)) d = addDays(d, -1);
  let count = 0;
  while (d >= earliest) {
    if (getMin(data, d, id) > 0) count++;
    else if (!isRest(data, d)) break;
    d = addDays(d, -1);
  }
  return count;
}
