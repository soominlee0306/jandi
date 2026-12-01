// Date helpers. A date key is always the phone's local date as 'YYYY-MM-DD'.
// Never use toISOString() for keys: it is UTC, so in Korea anything logged
// before 9 AM would land on the previous day.

export const pad = (n) => String(n).padStart(2, '0');

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function toKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const todayKey = () => toKey(new Date());

export function addDays(key, n) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function daysBetween(fromK, toK) {
  return Math.round((fromKey(toK) - fromKey(fromK)) / 864e5);
}

// Tue, Dec 1
export function dayLabel(key) {
  const d = fromKey(key);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function relativeDayLabel(key, today = todayKey()) {
  if (key === today) return 'Today';
  if (key === addDays(today, -1)) return 'Yesterday';
  return dayLabel(key);
}

// 27h 5m, 40m, 2h
export function formatMin(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

// For tight spots like calendar cells: 40m, 1:30
export function formatShort(min) {
  return min < 60 ? `${min}m` : `${Math.floor(min / 60)}:${pad(min % 60)}`;
}

// Timer display: 4:05, 1:02:09
export function formatClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

// Splits a timer run at local midnights: [{ key, min }]
export function splitByDay(startMs, endMs) {
  const parts = [];
  let cur = startMs;
  while (cur < endMs) {
    const d = new Date(cur);
    const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const segEnd = Math.min(nextMidnight, endMs);
    parts.push({ key: toKey(d), min: Math.round((segEnd - cur) / 60000) });
    cur = segEnd;
  }
  return parts;
}
