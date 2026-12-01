// Screens and user actions
import {
  load, save, normalize, migrate, keepCopy, newId, getMin, setMin, addMin, isRest, setRest, deleteHabit,
  PALETTE, DATA_VERSION,
} from './store.js';
import {
  todayKey, addDays, toKey, dayLabel, relativeDayLabel, formatMin, formatShort, formatClock, daysBetween,
  splitByDay, pad, MONTHS, MONTHS_LONG,
} from './dates.js';
import { level, totalMinutes, monthMinutes, streak } from './stats.js';
import { createWheel } from './wheel.js';

// ---- Settings you can change ----
const APP_NAME = 'Jandi';
const APP_VERSION = '1.0.0';
const LONG_TIMER_MIN = 240; // A timer running longer than this asks for the real time when the app reopens
const BACKUP_REMIND_DAYS = 7; // Show a reminder at the top when the last backup is older than this

// Hour wheel: 0 and 1, plus primes whose every digit is an odd prime digit (3, 5, 7).
// 2 is left out, so 23 is excluded; 47 and 191 are excluded for their 4, 1 and 9.
// 0 stays so times under an hour can be entered. Within 0-23 this gives 0, 1, 3, 5, 7.
const isPrime = (n) => {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return false;
  return true;
};
const hasOnlyOddPrimeDigits = (n) => [...String(n)].every((c) => '357'.includes(c));
const HOURS = [0, 1, ...Array.from({ length: 24 }, (_, i) => i).filter((n) => isPrime(n) && hasOnlyOddPrimeDigits(n))];
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const WEEK_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

let data = load();
const ui = { view: 'main', year: new Date().getFullYear(), habitId: null, month: null, mainScroll: 0, hideInstall: false };
let renderedDay = '';

const root = document.getElementById('app');
const sheetRoot = document.getElementById('sheet-root');
const toastEl = document.getElementById('toast');

// ---- Small helpers ----
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid);
  return el;
}

const habitById = (id) => data.habits.find((x) => x.id === id);
const activeHabits = () => data.habits.filter((x) => !x.archived);
const snapshot = () => JSON.stringify(data);

function undoAction(snap) {
  return {
    label: 'Undo',
    run: () => {
      data = normalize(JSON.parse(snap));
      commit();
      toast('Undone');
    },
  };
}

function commit() {
  if (!save(data)) toast('Could not save. Check your phone storage.');
  render();
}

let toastTimer = 0;
function toast(msg, action) {
  toastEl.replaceChildren(h('span', null, msg));
  if (action) toastEl.append(h('button', { onclick: () => { toastEl.classList.remove('show'); action.run(); } }, action.label));
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
    toastEl.replaceChildren(); // so a hidden Undo button never lingers
  }, action ? 5000 : 2500);
}

function firstGrapheme(s) {
  const t = s.trim();
  if (!t) return '🌱';
  if (window.Intl?.Segmenter) {
    const first = new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(t)[Symbol.iterator]().next();
    return first.value?.segment || '🌱';
  }
  return Array.from(t)[0];
}

const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

// ---- Screens ----
function render() {
  const today = todayKey();
  renderedDay = today;
  if (ui.view === 'detail' && !habitById(ui.habitId)) ui.view = 'main';
  root.replaceChildren(ui.view === 'detail' ? renderDetail(today) : renderMain(today));
  tick();
}

function renderMain(today) {
  const habits = activeHabits();
  const thisYear = new Date().getFullYear();
  return h('div', { class: 'screen' },
    h('header', { class: 'top' },
      h('h1', { class: 'brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), APP_NAME),
      h('div', { class: 'year-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous year', onclick: () => { ui.year--; render(); } }, '‹'),
        h('span', { class: 'year' }, String(ui.year)),
        h('button', { class: 'icon-btn', 'aria-label': 'Next year', disabled: ui.year >= thisYear, onclick: () => { ui.year++; render(); } }, '›')),
      h('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: openSettings }, '⋯')),
    installBanner(),
    backupBanner(today),
    habits.length
      ? habits.map((hb) => renderCard(hb, today))
      : h('div', { class: 'empty' }, h('p', null, 'No habits yet.'), h('p', null, 'Add your first one below.')),
    h('button', { class: 'add-habit', onclick: () => openHabitForm(null) }, '+ Add habit'));
}

function installBanner() {
  if (ui.hideInstall || isStandalone()) return null;
  return h('div', { class: 'banner' },
    h('div', { class: 'banner-text' },
      h('b', null, 'Add this to your Home Screen. '),
      'In Safari, tap Share → "Add to Home Screen". Records made in Safari are stored separately from the Home Screen app.'),
    h('button', { class: 'icon-btn small', 'aria-label': 'Close', onclick: () => { ui.hideInstall = true; render(); } }, '×'));
}

function backupBanner(today) {
  if (!Object.keys(data.logs).length) return null;
  const days = data.lastBackupAt ? daysBetween(toKey(new Date(data.lastBackupAt)), today) : null;
  if (days !== null && days < BACKUP_REMIND_DAYS) return null;
  return h('div', { class: 'banner warn' },
    h('div', { class: 'banner-text' }, days === null ? 'You have never backed up.' : `Last backup was ${days} days ago.`),
    h('button', { class: 'btn-sm', onclick: exportBackup }, 'Back up'));
}

function renderCard(hb, today) {
  const done = getMin(data, today, hb.id) > 0;
  return h('section', { class: 'card', style: `--c:${hb.color}`, onclick: () => openDetail(hb.id) },
    h('div', { class: 'card-head' },
      h('div', { class: 'card-icon' }, hb.icon),
      h('div', { class: 'card-title' },
        h('div', { class: 'card-name' }, hb.name),
        h('div', { class: 'card-total' }, formatMin(totalMinutes(data, hb.id)))),
      h('div', { class: 'card-actions' },
        timerPill(hb),
        h('button', { class: 'pill', 'aria-label': `Log time for ${hb.name}`, onclick: (e) => { e.stopPropagation(); openAddSheet(hb.id); } }, '+'),
        h('div', { class: `streak${done ? ' on' : ''}`, 'aria-label': 'Streak' },
          h('span', { class: 'flame' }, '🔥'), h('b', null, String(streak(data, hb.id, today)))))),
    heatmap(hb, ui.year, today));
}

function timerPill(hb) {
  const running = data.timer?.habitId === hb.id;
  return h('button', {
    class: `pill timer${running ? ' running' : ''}`,
    'aria-label': running ? 'Stop timer and log' : 'Start timer',
    onclick: (e) => { e.stopPropagation(); running ? stopTimer() : startTimer(hb.id); },
  }, running ? ['■ ', h('span', { class: 'timer-text' }, '0:00')] : '▶');
}

// A year of cells. Each column is a week (Mon to Sun), each cell a day.
function heatmap(hb, year, today) {
  const jan1 = new Date(year, 0, 1);
  const offset = (jan1.getDay() + 6) % 7;
  const daysInYear = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
  const weeks = Math.ceil((offset + daysInYear) / 7);

  const cells = [];
  const d = new Date(year, 0, 1 - offset);
  for (let i = 0; i < weeks * 7; i++) {
    const key = toKey(d);
    let cls;
    if (d.getFullYear() !== year) cls = 'out';
    else if (key > today) cls = 'fut';
    else {
      const m = getMin(data, key, hb.id);
      cls = m > 0 ? `l${level(m, hb.goalMin)}` : (isRest(data, key) ? 'rest' : 'l0');
    }
    if (key === today) cls += ' today';
    cells.push(h('i', { class: cls }));
    d.setDate(d.getDate() + 1);
  }

  const months = [];
  for (let m = 0; m < 12; m++) {
    const doy = Math.round((new Date(year, m, 1) - jan1) / 864e5);
    const col = Math.floor((offset + doy) / 7);
    months.push(h('span', { style: `grid-column:${col + 1} / span 3` }, MONTHS[m]));
  }

  return h('div', { class: 'hm', style: `--weeks:${weeks}` },
    h('div', { class: 'hm-months' }, months),
    h('div', { class: 'hm-body' },
      h('div', { class: 'hm-days' }, h('span', null, 'Mon'), h('span'), h('span', null, 'Wed'), h('span'), h('span', null, 'Fri'), h('span'), h('span')),
      h('div', { class: 'hm-grid' }, cells)));
}

// ---- Detail screen ----
function openDetail(id) {
  ui.mainScroll = window.scrollY;
  ui.view = 'detail';
  ui.habitId = id;
  const now = new Date();
  ui.month = [now.getFullYear(), now.getMonth()];
  history.pushState({ v: 'detail' }, '');
  render();
  window.scrollTo(0, 0);
}

function goBack() {
  if (history.state?.v === 'detail') history.back();
  else showMain();
}

function showMain() {
  ui.view = 'main';
  render();
  window.scrollTo(0, ui.mainScroll);
}

function renderDetail(today) {
  const hb = habitById(ui.habitId);
  const [y, m] = ui.month;
  const now = new Date();
  const canNext = y < now.getFullYear() || (y === now.getFullYear() && m < now.getMonth());
  const moveMonth = (delta) => {
    const d = new Date(y, m + delta, 1);
    ui.month = [d.getFullYear(), d.getMonth()];
    render();
  };

  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('div', { class: 'day empty' }));
  for (let dd = 1; dd <= daysInMonth; dd++) {
    const key = `${y}-${pad(m + 1)}-${pad(dd)}`;
    const min = getMin(data, key, hb.id);
    const rest = isRest(data, key);
    const cls = ['day', `l${min > 0 ? level(min, hb.goalMin) : 0}`];
    if (rest && !min) cls.push('rest');
    if (key === today) cls.push('today');
    cells.push(h('button', { class: cls.join(' '), disabled: key > today, onclick: () => openDaySheet(hb.id, key) },
      h('span', { class: 'day-num' }, String(dd)),
      h('span', { class: 'day-min' }, min > 0 ? formatShort(min) : (rest ? 'rest' : ''))));
  }

  const running = data.timer?.habitId === hb.id;
  const s = streak(data, hb.id, today);
  return h('div', { class: 'screen detail', style: `--c:${hb.color}` },
    h('header', { class: 'top' },
      h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: goBack }, '‹'),
      h('div', { class: 'detail-title' }, h('span', { class: 'detail-icon' }, hb.icon), hb.name),
      h('button', { class: 'text-btn', onclick: () => openHabitForm(hb.id) }, 'Edit')),
    h('div', { class: 'stats' },
      stat('Total', formatMin(totalMinutes(data, hb.id))),
      stat('Streak', `${s} ${s === 1 ? 'day' : 'days'}`),
      stat(MONTHS[m], formatMin(monthMinutes(data, hb.id, y, m))),
      stat('Daily goal', formatMin(hb.goalMin))),
    h('div', { class: 'detail-actions' },
      h('button', { class: 'btn primary', onclick: () => openAddSheet(hb.id) }, '+ Log time'),
      h('button', { class: `btn${running ? ' running' : ''}`, onclick: () => (running ? stopTimer() : startTimer(hb.id)) },
        running ? ['■ Stop ', h('span', { class: 'timer-text' }, '0:00')] : '▶ Start timer')),
    h('div', { class: 'month-nav' },
      h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => moveMonth(-1) }, '‹'),
      h('span', null, `${MONTHS_LONG[m]} ${y}`),
      h('button', { class: 'icon-btn', 'aria-label': 'Next month', disabled: !canNext, onclick: () => moveMonth(1) }, '›')),
    h('div', { class: 'cal' }, WEEK_MON_FIRST.map((w) => h('div', { class: 'cal-wd' }, w)), cells),
    h('div', { class: 'legend' },
      h('span', null, 'Less'), [1, 2, 3, 4].map((l) => h('i', { class: `l${l}` })), h('span', null, 'More'),
      h('i', { class: 'rest' }), h('span', null, 'Rest day')),
    h('p', { class: 'hint' }, 'Tap a date to change its time or mark it as a rest day.'));
}

function stat(label, value) {
  return h('div', { class: 'stat' }, h('div', { class: 'stat-v' }, value), h('div', { class: 'stat-l' }, label));
}

// ---- Sheets (panels that slide up from the bottom) ----
let sheetClose = null;

function openSheet(content, accentColor) {
  closeSheet(true);
  const backdrop = h('div', { class: 'sheet-backdrop' });
  const panel = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', style: accentColor ? `--c:${accentColor}` : null },
    h('div', { class: 'sheet-handle' }), content);
  const wrap = h('div', { class: 'sheet-wrap' }, backdrop, panel);
  sheetRoot.append(wrap);
  document.body.classList.add('sheet-open');
  void wrap.offsetHeight; // paint the start position first so the slide-up animates
  wrap.classList.add('show');
  backdrop.addEventListener('click', () => closeSheet());
  sheetClose = (immediate) => {
    sheetClose = null;
    document.body.classList.remove('sheet-open');
    if (immediate) wrap.remove();
    else {
      wrap.classList.remove('show');
      setTimeout(() => wrap.remove(), 280);
    }
  };
  return panel;
}

function closeSheet(immediate = false) {
  sheetClose?.(immediate);
}

function durationPicker(initialMin, onChange) {
  const init = Math.max(0, Math.min(HOURS.at(-1) * 60 + 59, Math.round(initialMin || 0)));
  const hw = createWheel({ values: HOURS, label: 'hr', onChange: () => onChange?.() });
  const mw = createWheel({ values: MINUTES, loop: true, label: 'min', format: pad, onChange: () => onChange?.() });
  return {
    el: h('div', { class: 'picker' }, h('div', { class: 'picker-band' }), hw.el, mw.el),
    mount() {
      hw.setValue(Math.floor(init / 60));
      mw.setValue(init % 60);
    },
    get value() {
      return hw.value * 60 + mw.value;
    },
  };
}

// The + button on a card: adds time to that day's total
function openAddSheet(id) {
  const hb = habitById(id);
  const today = todayKey();
  const yesterday = addDays(today, -1);
  let key = today;

  const info = h('p', { class: 'sheet-info' });
  const addBtn = h('button', { class: 'btn primary', onclick: onAdd }, 'Add');
  const picker = durationPicker(hb.lastInputMin || hb.goalMin || 30, () => updateInfo());

  const chipToday = h('button', { class: 'chip', onclick: () => pick(today) }, 'Today');
  const chipYesterday = h('button', { class: 'chip', onclick: () => pick(yesterday) }, 'Yesterday');
  const dateText = h('span', null, 'Pick date');
  const dateInput = h('input', {
    type: 'date', max: today, value: today, 'aria-label': 'Pick date',
    onchange: (e) => { if (e.target.value) pick(e.target.value > today ? today : e.target.value); },
    onclick: (e) => { try { e.target.showPicker?.(); } catch { /* fall back to the default behavior */ } },
  });
  const chipDate = h('label', { class: 'chip chip-date' }, dateText, dateInput);

  function pick(k) {
    key = k;
    chipToday.classList.toggle('on', key === today);
    chipYesterday.classList.toggle('on', key === yesterday);
    const other = key !== today && key !== yesterday;
    chipDate.classList.toggle('on', other);
    dateText.textContent = other ? dayLabel(key) : 'Pick date';
    updateInfo();
  }

  function updateInfo() {
    const cur = getMin(data, key, id);
    const v = picker.value;
    info.textContent = `${relativeDayLabel(key, today)}: ${formatMin(cur)}${v > 0 ? ` → ${formatMin(cur + v)} after adding` : ''}`;
    addBtn.disabled = v === 0;
  }

  function onAdd() {
    const v = picker.value;
    const habit = habitById(id);
    if (!v || !habit) return;
    const snap = snapshot();
    addMin(data, key, id, v);
    habit.lastInputMin = v;
    closeSheet();
    commit();
    toast(`${habit.name} +${formatMin(v)} · ${relativeDayLabel(key, today)}`, undoAction(snap));
  }

  openSheet(h('div', null,
    h('h2', null, `${hb.icon} ${hb.name}`),
    h('div', { class: 'chips' }, chipToday, chipYesterday, chipDate),
    picker.el,
    info,
    h('div', { class: 'sheet-buttons' }, h('button', { class: 'btn', onclick: () => closeSheet() }, 'Cancel'), addBtn)), hb.color);
  picker.mount();
  pick(today);
}

// Tapping a date in the detail calendar: set that day's total and mark rest days
function openDaySheet(id, key) {
  const hb = habitById(id);
  const rest = isRest(data, key);
  const picker = durationPicker(getMin(data, key, id));
  const memo = h('input', { class: 'text-input', type: 'text', maxlength: 40, placeholder: 'Note (e.g. training, travel, sick)', value: rest ? data.restDays[key] : '' });
  const memoRow = h('div', { class: `memo-row${rest ? '' : ' hidden'}` }, memo);
  const restToggle = h('input', {
    type: 'checkbox', class: 'switch', checked: rest, 'aria-label': 'Rest day',
    onchange: (e) => memoRow.classList.toggle('hidden', !e.target.checked),
  });

  function onSave() {
    const snap = snapshot();
    setMin(data, key, id, picker.value);
    setRest(data, key, restToggle.checked ? memo.value.trim() : null);
    closeSheet();
    commit();
    toast('Saved', undoAction(snap));
  }

  openSheet(h('div', null,
    h('h2', null, dayLabel(key)),
    h('p', { class: 'sheet-sub' }, `${hb.icon} ${hb.name} · total for the day`),
    picker.el,
    h('label', { class: 'toggle-row' }, h('span', null, 'Rest day ', h('small', null, '(all habits)')), restToggle),
    memoRow,
    h('div', { class: 'sheet-buttons' }, h('button', { class: 'btn', onclick: () => closeSheet() }, 'Cancel'), h('button', { class: 'btn primary', onclick: onSave }, 'Save'))), hb.color);
  picker.mount();
}

// Create / edit a habit
function openHabitForm(id) {
  const hb = id ? habitById(id) : null;
  const used = new Set(activeHabits().map((x) => x.color));
  let color = hb?.color || PALETTE.find((c) => !used.has(c)) || PALETTE[data.habits.length % PALETTE.length];

  const icon = h('input', { class: 'text-input icon-input', type: 'text', value: hb?.icon || '🌱', 'aria-label': 'Icon emoji' });
  const name = h('input', { class: 'text-input', type: 'text', maxlength: 30, placeholder: 'e.g. Japanese', value: hb?.name || '', 'aria-label': 'Name' });
  const swatches = h('div', { class: 'swatches' }, PALETTE.map((c) => h('button', {
    class: `swatch${c === color ? ' on' : ''}`, style: `--sw:${c}`, 'aria-label': `Color ${c}`,
    onclick: (e) => {
      color = c;
      swatches.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', s === e.currentTarget));
      panel.style.setProperty('--c', c);
    },
  })));
  const goal = durationPicker(hb?.goalMin || 30);

  function onSave() {
    const n = name.value.trim();
    if (!n) { name.focus(); toast('Enter a name'); return; }
    const g = goal.value;
    if (g < 1) { toast('Set a daily goal of at least 1 minute'); return; }
    const fields = { name: n, icon: firstGrapheme(icon.value), color, goalMin: g };
    if (hb) Object.assign(habitById(hb.id), fields);
    else data.habits.push({ id: newId(), ...fields, lastInputMin: null, archived: false });
    closeSheet();
    commit();
  }

  function onArchive() {
    if (!confirm(`Archive "${hb.name}"?\nIts records stay, and you can bring it back from Settings.`)) return;
    const snap = snapshot();
    if (data.timer?.habitId === hb.id) stopTimer(true);
    habitById(hb.id).archived = true;
    closeSheet();
    if (ui.view === 'detail') goBack();
    commit();
    toast('Archived', undoAction(snap));
  }

  function onDelete() {
    if (!confirm(`Delete "${hb.name}" and all of its records?`)) return;
    const snap = snapshot();
    deleteHabit(data, hb.id);
    closeSheet();
    if (ui.view === 'detail') goBack();
    commit();
    toast('Deleted', undoAction(snap));
  }

  const panel = openSheet(h('div', null,
    h('h2', null, hb ? 'Edit habit' : 'New habit'),
    h('div', { class: 'field' }, h('div', { class: 'field-label' }, 'Icon and name'), h('div', { class: 'row' }, icon, name)),
    h('div', { class: 'field' }, h('div', { class: 'field-label' }, 'Color'), swatches),
    h('div', { class: 'field' }, h('div', { class: 'field-label' }, 'Daily goal (sets how dark the cells get)'), goal.el),
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary', onclick: onSave }, hb ? 'Save' : 'Create'),
      hb ? h('button', { class: 'btn', onclick: onArchive }, 'Archive') : null,
      hb ? h('button', { class: 'btn danger', onclick: onDelete }, 'Delete') : null,
      h('button', { class: 'btn ghost', onclick: () => closeSheet() }, 'Cancel'))), color);
  goal.mount();
  if (!hb) setTimeout(() => name.focus(), 300);
}

// ---- Timer ----
// Only the start time is stored; elapsed = now - start, so it stays right even in the background.
function startTimer(id) {
  if (data.timer && data.timer.habitId !== id) {
    const other = habitById(data.timer.habitId);
    if (!confirm(`The ${other ? other.name : 'other'} timer is running.\nLog its time and start this one?`)) return;
    stopTimer(true);
  }
  data.timer = { habitId: id, startedAt: new Date().toISOString(), keep: false };
  commit();
}

function stopTimer(quiet = false) {
  const t = data.timer;
  if (!t) return;
  const snap = snapshot();
  const hb = habitById(t.habitId);
  let total = 0;
  if (hb) {
    for (const part of splitByDay(Date.parse(t.startedAt), Date.now())) {
      if (part.min > 0) {
        addMin(data, part.key, t.habitId, part.min);
        total += part.min;
      }
    }
  }
  data.timer = null;
  commit();
  if (quiet) return;
  if (total > 0) toast(`${hb.name} +${formatMin(total)} logged`, undoAction(snap));
  else toast('Under 1 minute, so nothing was logged');
}

function checkLongTimer() {
  const t = data.timer;
  if (!t || t.keep || sheetClose) return;
  const elapsedMin = Math.floor((Date.now() - Date.parse(t.startedAt)) / 60000);
  if (elapsedMin < LONG_TIMER_MIN) return;
  const hb = habitById(t.habitId);
  if (!hb) { data.timer = null; commit(); return; }

  const startKey = toKey(new Date(t.startedAt));
  const picker = durationPicker(hb.goalMin);
  const finish = (minutes, msg) => {
    const snap = snapshot();
    if (minutes > 0) addMin(data, startKey, hb.id, minutes);
    data.timer = null;
    closeSheet();
    commit();
    toast(msg, undoAction(snap));
  };

  openSheet(h('div', null,
    h('h2', null, 'Timer has been running a while'),
    h('p', { class: 'sheet-sub' }, `The ${hb.icon} ${hb.name} timer has been on for ${formatMin(elapsedMin)}. Pick the time you actually spent. It will be logged on ${dayLabel(startKey)}.`),
    picker.el,
    h('div', { class: 'stack' },
      h('button', { class: 'btn primary', onclick: () => { const v = picker.value; finish(v, v > 0 ? `${hb.name} +${formatMin(v)} logged` : 'Timer stopped'); } }, 'Log this time'),
      h('button', { class: 'btn', onclick: () => { data.timer.keep = true; closeSheet(); commit(); } }, 'Keep it running'),
      h('button', { class: 'btn danger', onclick: () => finish(0, 'Stopped without logging') }, 'Stop without logging'))), hb.color);
  picker.mount();
}

function tick() {
  if (todayKey() !== renderedDay) { render(); return; } // redraw after midnight
  const t = data.timer;
  if (!t) return;
  const text = formatClock(Date.now() - Date.parse(t.startedAt));
  for (const el of document.querySelectorAll('.timer-text')) el.textContent = text;
}

// ---- Settings and backup ----
function openSettings() {
  const lastBackup = data.lastBackupAt
    ? (() => { const n = daysBetween(toKey(new Date(data.lastBackupAt)), todayKey()); return n === 0 ? 'today' : `${n} ${n === 1 ? 'day' : 'days'} ago`; })()
    : 'never';
  const archived = data.habits.filter((x) => x.archived);
  const storageNote = h('p', { class: 'set-note' });
  if (navigator.storage?.persisted) {
    navigator.storage.persisted()
      .then((p) => { storageNote.textContent = p ? 'Storage: protected (the phone will not clear it on its own)' : 'Storage: not protected. Back up often.'; })
      .catch(() => {});
  }

  openSheet(h('div', null,
    h('h2', null, 'Settings'),
    h('section', { class: 'set-section' },
      h('h3', null, 'Backup'),
      h('p', { class: 'set-note' }, `Last backup: ${lastBackup}`),
      h('div', { class: 'stack' },
        h('button', { class: 'btn primary', onclick: exportBackup }, 'Export backup file'),
        h('button', { class: 'btn', onclick: importBackup }, 'Import backup file')),
      h('p', { class: 'set-note' }, 'Save the exported file to the Files app or iCloud Drive. Importing replaces your current records with the file.')),
    h('section', { class: 'set-section' },
      h('h3', null, 'Archived habits'),
      archived.length
        ? archived.map((x) => h('div', { class: 'list-row' },
          h('span', null, `${x.icon} ${x.name}`),
          h('button', { class: 'btn-sm', onclick: () => { habitById(x.id).archived = false; closeSheet(); commit(); toast('Restored'); } }, 'Restore')))
        : h('p', { class: 'set-note' }, 'None')),
    h('section', { class: 'set-section' },
      h('h3', null, 'App'),
      h('button', { class: 'btn', onclick: checkForUpdate }, 'Check for updates'),
      storageNote,
      h('p', { class: 'set-note' }, `Version ${APP_VERSION} · data v${DATA_VERSION}`))), '#39d353');
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// The share sheet must open in the same tap, so share() is called right away with no await before it
function exportBackup() {
  const file = new File([JSON.stringify(data, null, 2)], `jandi-backup-${todayKey()}.json`, { type: 'application/json' });
  const done = () => {
    data.lastBackupAt = new Date().toISOString();
    closeSheet();
    commit();
    toast('Backup file saved');
  };
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: `${APP_NAME} backup` })
      .then(done)
      .catch((err) => { if (err?.name !== 'AbortError') { downloadFile(file); done(); } });
  } else {
    downloadFile(file);
    done();
  }
}

function importBackup() {
  const input = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.habits) || typeof parsed.logs !== 'object') throw new Error('format');
      const next = normalize(migrate(parsed));
      const days = Object.keys(next.logs).length;
      if (!confirm(`Replace your data with this backup?\n${next.habits.length} habits, ${days} days with records\nYour current records will be replaced by the file.`)) return;
      keepCopy('before-import', data);
      const snap = snapshot();
      data = next;
      closeSheet();
      commit();
      toast('Backup imported', undoAction(snap));
    } catch {
      toast('Could not read the backup file');
    }
  });
  document.body.append(input);
  input.click();
}

// Fetches every new file first and reloads. If any download fails, the current version stays.
async function checkForUpdate() {
  if (!navigator.onLine) { toast('You need an internet connection for this'); return; }
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg?.active) { location.reload(); return; }
  toast('Downloading the new version…');
  reg.update().catch(() => {});
  const ok = await new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => resolve(Boolean(e.data?.ok));
    reg.active.postMessage({ type: 'refresh' }, [ch.port2]);
    setTimeout(() => resolve(false), 15000);
  });
  if (ok) location.reload();
  else toast('Could not get the update. Keeping the current version.');
}

// ---- Start ----
window.addEventListener('popstate', () => {
  if (ui.view === 'detail') {
    closeSheet(true);
    showMain();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    render();
    checkLongTimer();
  }
});

setInterval(tick, 1000);
render();
checkLongTimer();
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
