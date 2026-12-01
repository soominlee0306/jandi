// Storage. Everything lives in one JSON object in localStorage.
// Backup files use the same format.

const KEY = 'jandi.data';

// When the data shape changes, bump this and add a conversion step to migrate().
export const DATA_VERSION = 1;

export const PALETTE = ['#39d353', '#4ea1ff', '#ff9f43', '#ff6b9a', '#a78bfa', '#facc15', '#2dd4bf', '#f87171'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLOR_RE = /^#[0-9a-f]{6}$/i;

export function emptyData() {
  return { version: DATA_VERSION, habits: [], logs: {}, restDays: {}, timer: null, lastBackupAt: null };
}

// Cleans up data coming from outside (storage, backup files) into a safe shape.
export function normalize(d) {
  const out = emptyData();
  if (!d || typeof d !== 'object') return out;

  if (Array.isArray(d.habits)) {
    out.habits = d.habits
      .filter((h) => h && h.id)
      .map((h) => ({
        id: String(h.id),
        name: String(h.name ?? 'Habit').slice(0, 40),
        icon: String(h.icon ?? '🌱').slice(0, 16),
        color: COLOR_RE.test(h.color) ? h.color : PALETTE[0],
        goalMin: Number(h.goalMin) > 0 ? Math.round(Number(h.goalMin)) : 30,
        lastInputMin: Number(h.lastInputMin) > 0 ? Math.round(Number(h.lastInputMin)) : null,
        archived: Boolean(h.archived),
      }));
  }

  if (d.logs && typeof d.logs === 'object') {
    for (const [key, day] of Object.entries(d.logs)) {
      if (!DATE_RE.test(key) || !day || typeof day !== 'object') continue;
      const clean = {};
      for (const [id, v] of Object.entries(day)) {
        const n = Math.round(Number(v));
        if (n > 0) clean[id] = n;
      }
      if (Object.keys(clean).length) out.logs[key] = clean;
    }
  }

  if (d.restDays && typeof d.restDays === 'object') {
    for (const [key, memo] of Object.entries(d.restDays)) {
      if (DATE_RE.test(key)) out.restDays[key] = typeof memo === 'string' ? memo.slice(0, 40) : '';
    }
  }

  if (d.timer && d.timer.habitId && !Number.isNaN(Date.parse(d.timer.startedAt))) {
    out.timer = { habitId: String(d.timer.habitId), startedAt: d.timer.startedAt, keep: Boolean(d.timer.keep) };
  }

  if (d.lastBackupAt && !Number.isNaN(Date.parse(d.lastBackupAt))) out.lastBackupAt = d.lastBackupAt;
  return out;
}

// Converts older data to the current shape. Keeps the original under another key first.
export function migrate(d, rawString) {
  const v = Number(d?.version) || 1;
  if (v < DATA_VERSION && rawString) {
    try { localStorage.setItem(`${KEY}.before-v${DATA_VERSION}`, rawString); } catch { /* out of space: skip */ }
  }
  // Example: if (v < 2) { d.habits.forEach((h) => { h.newField = defaultValue; }); }
  return d;
}

export function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { return emptyData(); }
  if (!raw) return emptyData();
  try {
    return normalize(migrate(JSON.parse(raw), raw));
  } catch {
    // Never throw away unreadable data: keep it under another key.
    try { localStorage.setItem(`${KEY}.broken-${Date.now()}`, raw); } catch { /* ignore */ }
    return emptyData();
  }
}

export function save(d) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

export function keepCopy(name, d) {
  try { localStorage.setItem(`${KEY}.${name}`, JSON.stringify(d)); } catch { /* ignore */ }
}

export function newId() {
  return 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function getMin(d, key, id) {
  return d.logs[key]?.[id] || 0;
}

export function setMin(d, key, id, min) {
  const value = Math.max(0, Math.round(min));
  const day = d.logs[key] || {};
  if (value > 0) day[id] = value;
  else delete day[id];
  if (Object.keys(day).length) d.logs[key] = day;
  else delete d.logs[key];
}

export function addMin(d, key, id, min) {
  setMin(d, key, id, getMin(d, key, id) + min);
}

export function isRest(d, key) {
  return Object.prototype.hasOwnProperty.call(d.restDays, key);
}

// memo === null clears the rest day
export function setRest(d, key, memo) {
  if (memo === null) delete d.restDays[key];
  else d.restDays[key] = memo;
}

export function deleteHabit(d, id) {
  d.habits = d.habits.filter((h) => h.id !== id);
  for (const [key, day] of Object.entries(d.logs)) {
    delete day[id];
    if (!Object.keys(day).length) delete d.logs[key];
  }
  if (d.timer?.habitId === id) d.timer = null;
}
