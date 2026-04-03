'use strict';

// ── Constants ──────────────────────────────────────────
const TOTAL   = 15 * 60;
const DAYS_EN = ['Su','Mo','Tu','We','Th','Fr','Sa'];

// ── State ──────────────────────────────────────────────
let tasks        = JSON.parse(localStorage.getItem('tasks')  || '[]');
let timeBank     = parseInt(localStorage.getItem('timeBank') || '0', 10);
let editingTaskId = null; // null = add mode, number = edit mode

let timer = {
  taskId: null, remaining: TOTAL, overtime: 0,
  running: false, started: false, interval: null,
};

const rform = {
  freq: 'weekly', weekDays: [1], monthDate: 1, monthWeek: 1, monthDay: 1, time: '09:00',
};

// ── DOM ────────────────────────────────────────────────
const btnAdd         = document.getElementById('btnAdd');
const addForm        = document.getElementById('addForm');
const formModeLabel  = document.getElementById('formModeLabel');
const inputTask      = document.getElementById('inputTask');
const checkRepeat    = document.getElementById('checkRepeat');
const btnSubmit      = document.getElementById('btnSubmit');
const btnFormDelete  = document.getElementById('btnFormDelete');
const taskList       = document.getElementById('taskList');
const bankValueEl    = document.getElementById('bankValue');
const repeatOpts     = document.getElementById('repeatOpts');
const freqGroup      = document.getElementById('freqGroup');
const rowWeekDays    = document.getElementById('rowWeekDays');
const rowMonthDate   = document.getElementById('rowMonthDate');
const rowMonthWeek   = document.getElementById('rowMonthWeek');
const rowMonthDay    = document.getElementById('rowMonthDay');
const inputMonthDate = document.getElementById('inputMonthDate');
const repeatTime     = document.getElementById('repeatTime');

const notifBar   = document.getElementById('notifBar');
const notifText  = document.getElementById('notifText');
const notifStart = document.getElementById('notifStart');
const notifClose = document.getElementById('notifClose');

const timerScreen   = document.getElementById('timerScreen');
const timerTaskName = document.getElementById('timerTaskName');
const timerTimeWrap = document.getElementById('timerTimeWrap');
const timerTime     = document.getElementById('timerTime');
const timerCursor   = document.getElementById('timerCursor');
const timerStatus   = document.getElementById('timerStatus');
const timerPct      = document.getElementById('timerPct');
const timerBar      = document.getElementById('timerBar');
const bankDelta     = document.getElementById('bankDelta');
const btnTimerMain  = document.getElementById('btnTimerMain');
const btnTimerIcon  = document.getElementById('btnTimerIcon');
const btnTimerLabel = document.getElementById('btnTimerLabel');
const btnReset      = document.getElementById('btnReset');
const btnDone       = document.getElementById('btnDone');
const btnClose      = document.getElementById('btnClose');
const doneBanner    = document.getElementById('doneBanner');

// ── Helpers ────────────────────────────────────────────
const save     = () => localStorage.setItem('tasks', JSON.stringify(tasks));
const saveBank = () => localStorage.setItem('timeBank', timeBank);
const esc      = s  => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function fmt(sec) {
  const abs = Math.abs(sec), m = Math.floor(abs/60), s = abs%60;
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}
function fmtBank(sec) {
  if (sec === 0) return '±00:00';
  return (sec > 0 ? '+' : '−') + fmt(sec);
}

// ── Next due calculation ───────────────────────────────
function getNextDue(repeat) {
  if (!repeat) return null;
  const now = new Date();
  const [h, m] = (repeat.time || '09:00').split(':').map(Number);
  const st = d => { d.setHours(h, m, 0, 0); return d; };

  if (repeat.type === 'daily') {
    const d = st(new Date());
    if (d > now) return d;
    d.setDate(d.getDate() + 1); return d;
  }
  if (repeat.type === 'weekly') {
    const days = repeat.days?.length ? [...repeat.days].sort((a,b)=>a-b) : [1];
    const cur = now.getDay(), curMin = cur*1440+now.getHours()*60+now.getMinutes();
    for (const day of days) {
      if (day*1440+h*60+m > curMin) {
        const d = st(new Date());
        d.setDate(d.getDate() + (day-cur+7)%7); return d;
      }
    }
    const d = st(new Date());
    d.setDate(d.getDate() + ((days[0]-cur+7)%7 || 7)); return d;
  }
  if (repeat.type === 'monthly-date') {
    const date = repeat.date ?? 1;
    const d = st(new Date()); d.setDate(date);
    if (d > now) return d;
    d.setMonth(d.getMonth()+1); d.setDate(date); return d;
  }
  if (repeat.type === 'monthly-day') {
    return calcNthWeekday(repeat.week??1, repeat.weekday??1, h, m, now);
  }
  return null;
}

function calcNthWeekday(week, weekday, h, m, from) {
  function getIt(year, month) {
    if (week === -1) {
      const last = new Date(year, month+1, 0); last.setHours(h,m,0,0);
      const diff = (last.getDay()-weekday+7)%7;
      last.setDate(last.getDate()-diff); return last;
    } else {
      const d = new Date(year, month, 1); d.setHours(h,m,0,0);
      const diff = (weekday-d.getDay()+7)%7;
      d.setDate(1+diff+(week-1)*7);
      if (d.getMonth() !== month) return null; return d;
    }
  }
  const y = from.getFullYear(), mo = from.getMonth();
  let d = getIt(y, mo);
  if (!d || d <= from) {
    const nm = mo+1>11?0:mo+1, ny = mo+1>11?y+1:y;
    d = getIt(ny, nm);
  }
  return d;
}

function formatDue(date) {
  if (!date) return '';
  const now = new Date(), today = new Date(now); today.setHours(0,0,0,0);
  const tom = new Date(today); tom.setDate(tom.getDate()+1);
  const dDay = new Date(date); dDay.setHours(0,0,0,0);
  const hm = date.toLocaleTimeString('ja-JP', { hour:'2-digit', minute:'2-digit' });
  if (dDay < today) return `overdue ${hm}`;
  if (dDay.getTime() === today.getTime()) return `today ${hm}`;
  if (dDay.getTime() === tom.getTime())   return `tomorrow ${hm}`;
  const diff = Math.round((dDay-today)/86400000);
  if (diff < 7) return `${DAYS_EN[date.getDay()].toLowerCase()} ${hm}`;
  return `${date.getMonth()+1}/${date.getDate()} ${hm}`;
}

function isDueToday(date) {
  if (!date) return false;
  const today = new Date(); today.setHours(0,0,0,0);
  const d = new Date(date); d.setHours(0,0,0,0);
  return d.getTime() === today.getTime();
}

function isOverdue(date) { return date ? date < new Date() : false; }

// ── Notifications ──────────────────────────────────────
let notifTaskId = null; // task currently shown in notif bar

function checkAndNotify() {
  const now = Date.now();
  let triggered = null;

  tasks.forEach(t => {
    if (!t.repeat || !t.nextDue || t.done) return;
    if (t.nextDue <= now && t.lastNotified !== t.nextDue) {
      triggered = t;
    }
  });

  if (!triggered) return;

  // mark notified
  triggered.lastNotified = triggered.nextDue;
  save();

  // system notification
  if (Notification.permission === 'granted') {
    new Notification(triggered.name, {
      body: 'time to do it — 15:00',
      icon: 'icon-192.png',
      tag: `task-${triggered.id}`,
    });
  }

  // in-app bar (always shown as fallback)
  notifTaskId = triggered.id;
  notifText.textContent = triggered.name;
  notifBar.classList.add('is-visible');
}

function requestNotifPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

// ── Due task reset ─────────────────────────────────────
function checkDueTasks() {
  let changed = false;
  tasks.forEach(t => {
    if (!t.repeat || !t.done || !t.nextDue) return;
    if (new Date(t.nextDue) <= new Date()) {
      t.done = false;
      t.nextDue = getNextDue(t.repeat)?.getTime() ?? null;
      changed = true;
    }
  });
  if (changed) { save(); render(); }
}

// ── Bank display ───────────────────────────────────────
function renderBank() {
  bankValueEl.textContent = fmtBank(timeBank);
  bankValueEl.className = 'bank-value' +
    (timeBank > 0 ? ' is-positive' : timeBank < 0 ? ' is-negative' : '');
}

// ── CRUD ───────────────────────────────────────────────
function addTask(name, repeatConfig) {
  const nextDue = repeatConfig ? getNextDue(repeatConfig)?.getTime() ?? null : null;
  tasks.unshift({ id: Date.now(), name, repeat: repeatConfig, done: false,
                  lastCompleted: null, nextDue, lastNotified: null });
  save(); render();
}

function updateTask(id, name, repeatConfig) {
  const t = tasks.find(t => t.id === id);
  if (!t) return;
  t.name   = name;
  t.repeat = repeatConfig;
  t.nextDue = repeatConfig ? getNextDue(repeatConfig)?.getTime() ?? null : null;
  t.lastNotified = null; // reset so new schedule can notify
  save(); render();
}

function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  if (timer.taskId === id) { stopTimer(true); timerScreen.classList.remove('is-visible'); }
  save(); render();
}

function toggleDone(id) {
  const t = tasks.find(t => t.id === id);
  if (!t || t.repeat) return;
  t.done = !t.done; save(); render();
}

// ── Render ─────────────────────────────────────────────
function render() {
  if (!tasks.length) {
    taskList.innerHTML = `<div class="empty-state">no tasks yet.</div>`;
    return;
  }
  const sorted = [...tasks].sort((a,b) => {
    if (a.nextDue && b.nextDue) return a.nextDue - b.nextDue;
    if (a.nextDue) return -1; if (b.nextDue) return 1; return 0;
  });

  taskList.innerHTML = sorted.map((t, i) => {
    const nd    = t.nextDue ? new Date(t.nextDue) : null;
    const due   = nd ? formatDue(nd) : '';
    const today = isDueToday(nd);
    const over  = isOverdue(nd) && !t.done;
    const dueStr = over && !t.done
      ? `<span class="badge-due is-overdue">overdue</span>`
      : today && !t.done ? `<span class="badge-due">today</span>` : '';
    const repeatLabel = t.repeat ? repeatSummary(t.repeat) : '';

    return `
    <div class="task-row ${t.done?'is-done':''} ${timer.taskId===t.id?'is-active':''}" data-id="${t.id}">
      <span class="task-row-num">${String(i+1).padStart(2,'0')}</span>
      <div class="task-row-info" onclick="toggleDone(${t.id})">
        <div class="task-row-name">${esc(t.name)}</div>
        <div class="task-row-meta">
          <span>15 min</span>
          ${repeatLabel ? `<span>${repeatLabel}</span>` : ''}
          ${due && !today && !over ? `<span>${due}</span>` : ''}
          ${dueStr}
        </div>
      </div>
      <button class="btn-edit-row" onclick="openEdit(${t.id})" title="edit">✎</button>
      <button class="btn-start-row" onclick="openTimer(${t.id})" title="start">→</button>
      <button class="btn-del" onclick="deleteTask(${t.id})" title="delete">×</button>
    </div>`;
  }).join('');
}

function repeatSummary(r) {
  if (!r) return '';
  const t = r.time || '09:00';
  if (r.type === 'daily')         return `daily ${t}`;
  if (r.type === 'weekly')        return `${(r.days||[1]).map(d=>DAYS_EN[d]).join(',').toLowerCase()} ${t}`;
  if (r.type === 'monthly-date')  return `${r.date}th ${t}`;
  if (r.type === 'monthly-day') {
    const wk = r.week===-1?'last':`${r.week}${['','st','nd','rd','th'][r.week]}`;
    return `${wk} ${DAYS_EN[r.weekday??1].toLowerCase()} ${t}`;
  }
  return '';
}

// ── Edit ───────────────────────────────────────────────
function openEdit(id) {
  const t = tasks.find(t => t.id === id);
  if (!t) return;
  editingTaskId = id;

  // fill name
  inputTask.value = t.name;

  // fill repeat
  if (t.repeat) {
    checkRepeat.checked = true;
    repeatOpts.classList.add('is-open');
    addForm.style.maxHeight = '520px';

    rform.freq      = t.repeat.type;
    rform.time      = t.repeat.time || '09:00';
    rform.weekDays  = t.repeat.days  ? [...t.repeat.days] : [1];
    rform.monthDate = t.repeat.date  ?? 1;
    rform.monthWeek = t.repeat.week  ?? 1;
    rform.monthDay  = t.repeat.weekday ?? 1;
    repeatTime.value = rform.time;
    inputMonthDate.value = rform.monthDate;

    syncRepeatFormUI();
    updateRepeatRows();
  } else {
    checkRepeat.checked = false;
    repeatOpts.classList.remove('is-open');
    addForm.style.maxHeight = '160px';
  }

  // switch form to edit mode
  formModeLabel.textContent = `editing: ${t.name}`;
  formModeLabel.classList.add('is-edit');
  btnSubmit.textContent = 'save →';
  btnFormDelete.classList.add('is-visible');

  // open form
  addForm.classList.add('is-open');
  btnAdd.classList.add('is-open');
  inputTask.focus();
  inputTask.select();
}

function syncRepeatFormUI() {
  // freq
  document.querySelectorAll('[data-freq]').forEach(b =>
    b.classList.toggle('is-sel', b.dataset.freq === rform.freq));
  // weekly days
  document.querySelectorAll('.ropt-wday').forEach(b =>
    b.classList.toggle('is-sel', rform.weekDays.includes(parseInt(b.dataset.day))));
  // month week
  document.querySelectorAll('.ropt-week').forEach(b =>
    b.classList.toggle('is-sel', parseInt(b.dataset.week) === rform.monthWeek));
  // month day
  document.querySelectorAll('.ropt-mday').forEach(b =>
    b.classList.toggle('is-sel', parseInt(b.dataset.day) === rform.monthDay));
}

function closeForm() {
  editingTaskId = null;
  inputTask.value = '';
  checkRepeat.checked = false;
  repeatOpts.classList.remove('is-open');
  addForm.classList.remove('is-open');
  btnAdd.classList.remove('is-open');
  formModeLabel.classList.remove('is-edit');
  btnSubmit.textContent = 'add →';
  btnFormDelete.classList.remove('is-visible');
}

// ── Timer ──────────────────────────────────────────────
function openTimer(id) {
  const t = tasks.find(t => t.id === id);
  if (!t) return;
  if (timer.taskId !== id) {
    stopTimer(false);
    timer.taskId = id; timer.remaining = TOTAL;
    timer.overtime = 0; timer.started = false;
  }
  timerTaskName.textContent = t.name;
  updateDisplay(); syncDoneBtn();
  timerScreen.classList.add('is-visible');
  render();
}

function startTimer() {
  if (timer.running) return;
  timer.running = true; timer.started = true;
  setPlayState(true); syncDoneBtn();
  timer.interval = setInterval(tick, 1000);
}

function pauseTimer() {
  if (!timer.running) return;
  timer.running = false; setPlayState(false);
  timerStatus.textContent = 'paused';
  clearInterval(timer.interval);
}

function stopTimer(reset) {
  clearInterval(timer.interval); timer.running = false; setPlayState(false);
  if (reset) { timer.remaining=TOTAL; timer.overtime=0; timer.started=false; timer.taskId=null; }
}

function resetTimer() {
  stopTimer(false); timer.remaining=TOTAL; timer.overtime=0; timer.started=false;
  timerTimeWrap.classList.remove('is-overtime');
  timerStatus.textContent = 'ready';
  syncDoneBtn(); scramble(() => updateDisplay());
}

function tick() {
  if (timer.remaining > 0) {
    timer.remaining--;
    if (timer.remaining === 0) {
      timerTimeWrap.classList.add('is-overtime');
      timerStatus.textContent = 'overtime';
      if (navigator.vibrate) navigator.vibrate([100,50,100]);
    }
  } else { timer.overtime++; }
  updateDisplay();
}

function doneTask() {
  pauseTimer();
  const delta = timer.remaining > 0 ? timer.remaining : -timer.overtime;
  timeBank += delta; saveBank(); renderBank();

  const t = tasks.find(t => t.id === timer.taskId);
  if (t) {
    if (t.repeat) {
      t.lastCompleted = Date.now();
      t.nextDue = getNextDue(t.repeat)?.getTime() ?? null;
      t.lastNotified = null;
      t.done = false;
    } else { t.done = true; }
    save();
  }

  showBanner(delta);
  if (navigator.vibrate) navigator.vibrate([200,80,300]);
  if (Notification.permission === 'granted') {
    new Notification('15:00', { body: timerTaskName.textContent });
  }
  setTimeout(() => {
    timerScreen.classList.remove('is-visible');
    stopTimer(true);
    timerTimeWrap.classList.remove('is-overtime');
    render(); updateDisplay();
  }, 2200);
}

function showBanner(delta) {
  doneBanner.textContent = delta > 0
    ? `+${fmt(delta)} saved → bank: ${fmtBank(timeBank)}`
    : delta < 0 ? `−${fmt(-delta)} used → bank: ${fmtBank(timeBank)}`
    : `exactly 15:00 → bank: ${fmtBank(timeBank)}`;
  doneBanner.classList.add('is-visible');
  setTimeout(() => doneBanner.classList.remove('is-visible'), 3500);
}

function updateDisplay() {
  const isOT = timer.remaining === 0 && timer.overtime > 0;
  if (isOT) {
    timerTime.textContent = `−${fmt(timer.overtime)}`;
    timerPct.textContent  = `−${Math.round(timer.overtime/TOTAL*100)}%`;
    timerBar.style.transform = `scaleX(${Math.min(timer.overtime/TOTAL,1)})`;
  } else {
    timerTime.textContent = fmt(timer.remaining);
    const pct = timer.remaining/TOTAL;
    timerPct.textContent  = `${Math.round(pct*100)}%`;
    timerBar.style.transform = `scaleX(${pct})`;
  }
  if (timer.started) {
    const cur = timer.remaining > 0 ? timer.remaining : -timer.overtime;
    bankDelta.textContent = cur > 0 ? `bank ＋${fmt(cur)} if done now`
      : cur < 0 ? `bank −${fmt(-cur)} if done now` : 'exactly on time';
    bankDelta.className = `bank-delta${cur > 0 ? ' is-save' : cur < 0 ? ' is-use' : ''}`;
  } else { bankDelta.textContent = ''; bankDelta.className = 'bank-delta'; }
  if (timer.running) {
    timerStatus.textContent = (timer.remaining===0 && timer.overtime>0) ? 'overtime'
      : timer.remaining <= 60 ? 'ending...' : 'running';
  }
}

function setPlayState(playing) {
  btnTimerIcon.textContent  = playing ? '⏸' : '▶';
  btnTimerLabel.textContent = playing ? 'pause' : 'start';
  timerCursor.classList.toggle('is-blinking', playing);
  if (!playing && timer.remaining===TOTAL && !timer.started) timerStatus.textContent = 'ready';
}

function syncDoneBtn() {
  btnDone.style.visibility = timer.started ? 'visible' : 'hidden';
}

const CHARS = '0123456789';
function scramble(cb) {
  let frame = 0; const total = 6; const orig = timerTime.textContent;
  const id = setInterval(() => {
    timerTime.textContent = orig.split('').map((c,i) =>
      c===':'?':':(frame/total > i/orig.length ? c : CHARS[Math.random()*CHARS.length|0])
    ).join('');
    if (++frame > total) { clearInterval(id); timerTime.textContent = orig; cb?.(); }
  }, 40);
}

// ── Repeat Form ────────────────────────────────────────
function updateRepeatRows() {
  rowWeekDays.style.display  = rform.freq === 'weekly'       ? 'flex' : 'none';
  rowMonthDate.style.display = rform.freq === 'monthly-date' ? 'flex' : 'none';
  rowMonthWeek.style.display = rform.freq === 'monthly-day'  ? 'flex' : 'none';
  rowMonthDay.style.display  = rform.freq === 'monthly-day'  ? 'flex' : 'none';
}

function getRepeatConfig() {
  if (!checkRepeat.checked) return null;
  const base = { type: rform.freq, time: rform.time };
  if (rform.freq === 'weekly')       return { ...base, days: [...rform.weekDays] };
  if (rform.freq === 'monthly-date') return { ...base, date: rform.monthDate };
  if (rform.freq === 'monthly-day')  return { ...base, week: rform.monthWeek, weekday: rform.monthDay };
  return base;
}

// ── Events ─────────────────────────────────────────────

// freq buttons
freqGroup.addEventListener('click', e => {
  const btn = e.target.closest('[data-freq]'); if (!btn) return;
  rform.freq = btn.dataset.freq;
  freqGroup.querySelectorAll('.ropt-btn').forEach(b => b.classList.toggle('is-sel', b===btn));
  updateRepeatRows();
});

// weekly day toggle (multi)
document.querySelectorAll('.ropt-wday').forEach(btn => {
  btn.addEventListener('click', () => {
    const d = parseInt(btn.dataset.day), idx = rform.weekDays.indexOf(d);
    if (idx > -1) { if (rform.weekDays.length > 1) rform.weekDays.splice(idx,1); }
    else rform.weekDays.push(d);
    btn.classList.toggle('is-sel', rform.weekDays.includes(d));
  });
});

// monthly-day week ordinal (single)
document.querySelectorAll('.ropt-week').forEach(btn => {
  btn.addEventListener('click', () => {
    rform.monthWeek = parseInt(btn.dataset.week);
    document.querySelectorAll('.ropt-week').forEach(b => b.classList.toggle('is-sel', b===btn));
  });
});

// monthly-day weekday (single)
document.querySelectorAll('.ropt-mday').forEach(btn => {
  btn.addEventListener('click', () => {
    rform.monthDay = parseInt(btn.dataset.day);
    document.querySelectorAll('.ropt-mday').forEach(b => b.classList.toggle('is-sel', b===btn));
  });
});

inputMonthDate.addEventListener('input', () => {
  rform.monthDate = Math.min(31, Math.max(1, parseInt(inputMonthDate.value)||1));
});

repeatTime.addEventListener('change', () => { rform.time = repeatTime.value; });

checkRepeat.addEventListener('change', () => {
  repeatOpts.classList.toggle('is-open', checkRepeat.checked);
  addForm.style.maxHeight = checkRepeat.checked ? '520px' : '160px';
  if (checkRepeat.checked) updateRepeatRows();
});

// add/edit form open
btnAdd.addEventListener('click', () => {
  if (editingTaskId !== null) { closeForm(); return; }
  const open = addForm.classList.toggle('is-open');
  btnAdd.classList.toggle('is-open', open);
  if (open) { addForm.style.maxHeight = '160px'; setTimeout(() => inputTask.focus(), 50); }
});

// submit (add or save edit)
btnSubmit.addEventListener('click', () => {
  const name = inputTask.value.trim();
  if (!name) { inputTask.focus(); return; }
  if (editingTaskId !== null) {
    updateTask(editingTaskId, name, getRepeatConfig());
  } else {
    addTask(name, getRepeatConfig());
  }
  closeForm();
});

// delete from form
btnFormDelete.addEventListener('click', () => {
  if (editingTaskId === null) return;
  if (confirm(`「${tasks.find(t=>t.id===editingTaskId)?.name}」を削除しますか？`)) {
    deleteTask(editingTaskId);
    closeForm();
  }
});

inputTask.addEventListener('keydown', e => {
  if (e.key === 'Enter') btnSubmit.click();
  if (e.key === 'Escape') closeForm();
});

// timer controls
btnTimerMain.addEventListener('click', () => timer.running ? pauseTimer() : startTimer());
btnDone.addEventListener('click', doneTask);
btnReset.addEventListener('click', resetTimer);
btnClose.addEventListener('click', () => { pauseTimer(); timerScreen.classList.remove('is-visible'); render(); });

// notification bar
notifClose.addEventListener('click', () => notifBar.classList.remove('is-visible'));
notifStart.addEventListener('click', () => {
  notifBar.classList.remove('is-visible');
  if (notifTaskId) openTimer(notifTaskId);
});

// ── Notification schedule ──────────────────────────────
requestNotifPermission();
setInterval(checkAndNotify, 30000); // every 30s

// recheck when tab becomes visible again
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { checkDueTasks(); checkAndNotify(); }
});

// ── Service Worker ─────────────────────────────────────
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

// ── Init ───────────────────────────────────────────────
checkDueTasks();
checkAndNotify();
renderBank();
syncDoneBtn();
updateDisplay();
render();
