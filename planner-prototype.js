import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

const $ = id => document.getElementById(id);
const authGate = $('authGate'), appShell = $('appShell'), authMessage = $('authMessage'), googleButton = $('googleSignIn');
let planner;

function setAuthMessage(message) { authMessage.textContent = message || ''; }
function friendlyAuthError(error) {
  const messages = {
    'auth/unauthorized-domain': '此網站尚未加入 Firebase 授權網域。請在 Firebase Authentication 設定中加入目前網域。',
    'auth/popup-closed-by-user': '登入視窗已關閉，請再試一次。',
    'auth/operation-not-allowed': 'Firebase 尚未啟用 Google 登入，請至 Authentication 的登入方式啟用。',
    'auth/network-request-failed': '網路連線失敗，請檢查網路後重試。'
  };
  return messages[error?.code] || `登入失敗：${error?.message || '請稍後再試。'}`;
}

try {
  const { firebaseConfig } = await import('./firebase-config.js');
  if (!firebaseConfig || Object.values(firebaseConfig).some(value => typeof value === 'string' && value.startsWith('REPLACE_'))) throw new Error('請先在 firebase-config.js 填入 Firebase Web App 設定。');
  const app = initializeApp(firebaseConfig), auth = getAuth(app), provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  $('signOut').addEventListener('click', () => signOut(auth));
  googleButton.addEventListener('click', async () => {
    googleButton.disabled = true; setAuthMessage('正在連線…');
    try { await signInWithPopup(auth, provider); }
    catch (error) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(error.code)) {
        try { await signInWithRedirect(auth, provider); return; } catch (redirectError) { error = redirectError; }
      }
      setAuthMessage(friendlyAuthError(error)); googleButton.disabled = false;
    }
  });
  getRedirectResult(auth).catch(error => setAuthMessage(friendlyAuthError(error)));
  onAuthStateChanged(auth, user => {
    if (user) {
      authGate.hidden = true; appShell.hidden = false;
      if (!planner) planner = createPlanner(user, async () => { await signOut(auth); planner = null; authGate.hidden = false; appShell.hidden = true; });
    } else { planner = null; authGate.hidden = false; appShell.hidden = true; googleButton.disabled = false; }
  });
} catch (error) {
  console.error('Firebase setup error', error); setAuthMessage(error.message); googleButton.disabled = true;
}

function createPlanner(user, logout) {
  const KEY = `shiguang.personalPlanner.v1:${user.uid}`;
  const localDate = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const shiftDate = (value, n) => { const d = parseDate(value); d.setDate(d.getDate() + n); return localDate(d); };
  const parseDate = value => { const [y, m, d] = value.split('-').map(Number); return new Date(y, m - 1, d); };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const dayNames = ['日', '一', '二', '三', '四', '五', '六'];
  const niceDate = value => { const d = parseDate(value); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  const weekStart = value => { const d = parseDate(value); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
  const weekDates = () => Array.from({ length: 7 }, (_, i) => { const d = weekStart(shiftDate(localDate(), weekOffset * 7)); d.setDate(d.getDate() + i); return localDate(d); });
  const demo = () => [
    { id: 'sample-1', type: 'event', name: '晨間散步', date: shiftDate(localDate(), 0), start: '08:30', end: '09:00', reminder: 0, status: '未開始', notes: '帶上耳機，去公園走一圈。' },
    { id: 'sample-2', type: 'event', name: '專案討論', date: shiftDate(localDate(), 0), start: '10:00', end: '11:00', reminder: 10, status: '未開始', notes: '準備本週進度更新。' },
    { id: 'sample-3', type: 'event', name: '午餐時間', date: shiftDate(localDate(), 0), start: '12:30', end: '13:30', reminder: 0, status: '未開始', notes: '' },
    { id: 'sample-4', type: 'task', name: '整理本週待辦清單', date: shiftDate(localDate(), 0), start: '', end: '', reminder: 0, status: '進行中', notes: '' },
    { id: 'sample-5', type: 'task', name: '預約下週洗牙', date: shiftDate(localDate(), 0), start: '', end: '', reminder: 0, status: '未開始', notes: '' },
    { id: 'sample-6', type: 'event', name: '和朋友吃晚餐', date: shiftDate(localDate(), 1), start: '18:30', end: '20:00', reminder: 15, status: '未開始', notes: '餐廳訂位 18:30。' }
  ];
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || null; } catch { state = null; }
  if (!state || !Array.isArray(state.items)) state = { items: demo(), defaultReminder: 10 };
  let selected = localDate(), weekOffset = 0, activeView = 'today', toastTimer;
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));
  const todayItems = date => state.items.filter(item => item.date === date);
  const ordered = items => [...items].sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99'));
  const showToast = message => { $('toast').textContent = message; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2500); };

  function render() {
    $('todayLabel').textContent = `${niceDate(localDate())} · 星期${dayNames[new Date().getDay()]}`;
    $('navTodayCount').textContent = todayItems(localDate()).filter(item => item.type === 'event').length;
    const eventsToday = todayItems(localDate()).filter(item => item.type === 'event');
    $('eventCount').innerHTML = `${eventsToday.length} <small>項</small>`;
    $('eventSummary').textContent = eventsToday.length ? `今天有 ${eventsToday.length} 個時段安排` : '留一點空白給自己';
    const tasksToday = todayItems(localDate()).filter(item => item.type === 'task');
    const completed = tasksToday.filter(item => item.status === '已完成').length;
    $('taskSummary').innerHTML = `${completed}<small> / ${tasksToday.length} 項完成</small>`;
    $('taskProgress').style.width = `${tasksToday.length ? completed / tasksToday.length * 100 : 0}%`;
    const next = ordered(eventsToday).find(item => item.start && item.start >= new Date().toTimeString().slice(0, 5));
    $('nextEvent').textContent = next?.name || '今天尚無安排'; $('nextEventTime').textContent = next ? `今天 ${next.start}${next.end ? ` – ${next.end}` : ''}` : '可以安心安排自己的步調';
    $('greeting').textContent = activeView === 'today' ? '今天，慢慢來也很好。' : activeView === 'week' ? '替這週留一點空間。' : '每件事，都可以一步一步完成。';
    $('subtitle').textContent = activeView === 'today' ? '安排清楚一點，心裡就多一點餘裕。' : activeView === 'week' ? '看見一週的節奏，也別忘了留白。' : '把待辦拆小，完成一項就前進一點。';
    $('eyebrow').textContent = activeView === 'today' ? 'YOUR DAY, AT A GLANCE' : activeView === 'week' ? 'YOUR WEEK AT A GLANCE' : 'SMALL STEPS, REAL PROGRESS';
    $('crumb').textContent = { today: '今日總覽', week: '週行程', tasks: '所有任務' }[activeView];
    document.querySelectorAll('.view-page').forEach(page => page.hidden = page.dataset.page !== activeView);
    document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === activeView));
    renderDayPicker(); renderTimeline(); renderTodayTasks(); renderWeek(); renderAllTasks();
  }
  function renderDayPicker() {
    const days = weekDates();
    $('dayPicker').innerHTML = days.map(day => `<button class="day-chip ${day === selected ? 'selected' : ''} ${day === localDate() ? 'is-today' : ''}" data-day="${day}"><span>週${dayNames[parseDate(day).getDay()]}</span><b>${parseDate(day).getDate()}</b>${todayItems(day).length ? '<i></i>' : ''}</button>`).join('');
    $('dayPicker').querySelectorAll('[data-day]').forEach(button => button.onclick = () => { selected = button.dataset.day; renderDayPicker(); renderTimeline(); });
    $('selectedTitle').textContent = `${niceDate(selected)} · 星期${dayNames[parseDate(selected).getDay()]}`;
    $('selectedCount').textContent = `${todayItems(selected).length} 項安排`;
  }
  function itemActions(item) { return `<span class="row-actions"><button data-edit="${escapeHtml(item.id)}" aria-label="編輯${escapeHtml(item.name)}">···</button><button data-delete="${escapeHtml(item.id)}" aria-label="刪除${escapeHtml(item.name)}">×</button></span>`; }
  function bindItemActions(root) {
    root.querySelectorAll('[data-edit]').forEach(button => button.onclick = () => openItem(state.items.find(item => item.id === button.dataset.edit)));
    root.querySelectorAll('[data-delete]').forEach(button => button.onclick = () => { const item = state.items.find(entry => entry.id === button.dataset.delete); if (item && confirm(`刪除「${item.name}」？`)) { state.items = state.items.filter(entry => entry.id !== item.id); save(); render(); showToast('已刪除'); } });
    root.querySelectorAll('[data-status]').forEach(select => select.onchange = () => { const item = state.items.find(entry => entry.id === select.dataset.status); if (item) { item.status = select.value; save(); render(); showToast('任務進度已更新'); } });
    root.querySelectorAll('button[data-status]').forEach(button => button.onclick = () => { const item = state.items.find(entry => entry.id === button.dataset.status); if (item) { item.status = item.status === '已完成' ? '未開始' : '已完成'; save(); render(); showToast(item.status === '已完成' ? '任務已完成' : '任務已移回未開始'); } });
  }
  function renderTimeline() {
    const items = ordered(todayItems(selected).filter(item => item.type === 'event'));
    $('timeline').innerHTML = items.length ? items.map(item => `<article class="timeline-row"><span class="time-label">${escapeHtml(item.start || '全天')}${item.end ? `<small>${escapeHtml(item.end)}</small>` : ''}</span><span class="timeline-line"><i></i></span><div class="event-card"><div class="event-card-top"><span class="event-tag">行程</span>${item.reminder ? `<span class="reminder-tag">◷ ${item.reminder} 分鐘前提醒</span>` : ''}${itemActions(item)}</div><h4>${escapeHtml(item.name)}</h4>${item.notes ? `<p>${escapeHtml(item.notes)}</p>` : ''}</div></article>`).join('') : `<div class="empty-state"><span>✧</span><strong>這天還沒有行程</strong><p>留白也很好，或安排一件重要的事。</p><button class="button button-quiet" data-add="event">＋ 新增行程</button></div>`;
    bindItemActions($('timeline')); bindAddButtons($('timeline'));
  }
  function taskCard(item) { return `<article class="task-row ${item.status === '已完成' ? 'is-done' : ''}"><button class="task-check ${item.status === '已完成' ? 'checked' : ''}" data-status="${escapeHtml(item.id)}" aria-label="更新任務狀態">${item.status === '已完成' ? '✓' : ''}</button><div class="task-copy"><strong>${escapeHtml(item.name)}</strong><small>${niceDate(item.date)}${item.start ? ` · ${escapeHtml(item.start)}` : ' · 彈性安排'}</small></div><select class="status-select ${item.status === '已完成' ? 'done' : item.status === '進行中' ? 'in-progress' : ''}" data-status="${escapeHtml(item.id)}" aria-label="任務狀態"><option ${item.status === '未開始' ? 'selected' : ''}>未開始</option><option ${item.status === '進行中' ? 'selected' : ''}>進行中</option><option ${item.status === '已完成' ? 'selected' : ''}>已完成</option></select>${itemActions(item)}</article>`; }
  function renderTodayTasks() {
    const tasks = ordered(todayItems(localDate()).filter(item => item.type === 'task'));
    $('todayTasks').innerHTML = tasks.length ? tasks.map(taskCard).join('') : '<div class="empty-inline">今天沒有待辦，享受這份餘裕吧。</div>';
    bindItemActions($('todayTasks'));
  }
  function renderWeek() {
    const days = weekDates(), start = parseDate(days[0]), end = parseDate(days[6]);
    $('weekRange').textContent = `${start.getFullYear()} 年 ${start.getMonth() + 1} 月 ${start.getDate()} 日 — ${end.getMonth() + 1} 月 ${end.getDate()} 日`;
    $('weekGrid').innerHTML = days.map(day => { const events = ordered(todayItems(day).filter(item => item.type === 'event')); const tasks = todayItems(day).filter(item => item.type === 'task'); return `<section class="week-day ${day === localDate() ? 'today' : ''}"><button class="week-day-title" data-pick="${day}"><span>週${dayNames[parseDate(day).getDay()]}</span><b>${parseDate(day).getDate()}</b></button><div class="week-day-items">${events.map(item => `<button class="week-event" data-edit="${escapeHtml(item.id)}"><small>${escapeHtml(item.start || '全天')}</small><strong>${escapeHtml(item.name)}</strong></button>`).join('')}${tasks.map(item => `<button class="week-task ${item.status === '已完成' ? 'done' : ''}" data-edit="${escapeHtml(item.id)}">✓ ${escapeHtml(item.name)}</button>`).join('')}${!events.length && !tasks.length ? '<span class="week-empty">—</span>' : ''}</div></section>`; }).join('');
    $('weekGrid').querySelectorAll('[data-pick]').forEach(button => button.onclick = () => { selected = button.dataset.pick; activeView = 'today'; render(); });
    $('weekGrid').querySelectorAll('[data-edit]').forEach(button => button.onclick = () => openItem(state.items.find(item => item.id === button.dataset.edit)));
  }
  function renderAllTasks() {
    const status = $('statusFilter').value;
    const tasks = ordered(state.items.filter(item => item.type === 'task' && (status === 'all' || item.status === status)));
    $('allTasks').innerHTML = tasks.length ? tasks.map(taskCard).join('') : '<div class="empty-state"><span>✧</span><strong>目前沒有符合條件的任務</strong><p>新增一項待辦，開始安排下一步。</p><button class="button button-quiet" data-add="task">＋ 新增任務</button></div>';
    bindItemActions($('allTasks')); bindAddButtons($('allTasks'));
  }
  function bindAddButtons(root = document) { root.querySelectorAll('[data-add]').forEach(button => button.onclick = () => openItem(null, button.dataset.add)); }
  function openItem(item = null, type = 'event') {
    const form = $('itemForm'); form.reset(); $('formError').textContent = '';
    $('itemId').value = item?.id || ''; $('itemName').value = item?.name || ''; $('itemType').value = item?.type || type; $('itemDate').value = item?.date || (selected || localDate()); $('itemStart').value = item?.start || ''; $('itemEnd').value = item?.end || ''; $('itemStatus').value = item?.status || '未開始'; $('itemReminder').value = String(item?.reminder ?? state.defaultReminder ?? 10); $('itemNotes').value = item?.notes || '';
    $('modalTitle').textContent = item ? `編輯${item.type === 'event' ? '行程' : '任務'}` : `新增${$('itemType').value === 'event' ? '行程' : '任務'}`;
    $('modalDescription').textContent = $('itemType').value === 'event' ? '把時間留給重要的事。' : '先記下來，完成時再更新進度。';
    updateFormFields(); $('itemModal').hidden = false; document.body.classList.add('modal-open'); setTimeout(() => $('itemName').focus(), 30);
  }
  function updateFormFields() {
    const isEvent = $('itemType').value === 'event'; document.querySelectorAll('.event-only').forEach(el => el.hidden = !isEvent); document.querySelectorAll('.task-only').forEach(el => el.hidden = isEvent);
    $('itemStart').required = isEvent; $('itemEnd').required = isEvent;
    $('modalTitle').textContent = `${$('itemId').value ? '編輯' : '新增'}${isEvent ? '行程' : '任務'}`;
    $('modalDescription').textContent = isEvent ? '把時間留給重要的事。' : '先記下來，完成時再更新進度。';
  }
  function closeModal() { $('itemModal').hidden = true; document.body.classList.remove('modal-open'); }
  bindAddButtons();
  document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => { if (button.dataset.view) { activeView = button.dataset.view; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); } });
  document.querySelectorAll('[data-close]').forEach(button => button.onclick = closeModal);
  $('itemModal').onclick = event => { if (event.target === $('itemModal')) closeModal(); };
  $('itemType').onchange = updateFormFields;
  $('itemForm').onsubmit = event => {
    event.preventDefault(); const id = $('itemId').value, type = $('itemType').value, start = type === 'event' ? $('itemStart').value : '', end = type === 'event' ? $('itemEnd').value : '';
    if (start && end && end <= start) { $('formError').textContent = '結束時間需要晚於開始時間。'; return; }
    const item = { id: id || `item-${Date.now()}`, type, name: $('itemName').value.trim(), date: $('itemDate').value, start, end, reminder: type === 'event' ? Number($('itemReminder').value) : 0, status: type === 'task' ? $('itemStatus').value : '未開始', notes: $('itemNotes').value.trim() };
    const index = state.items.findIndex(entry => entry.id === id); if (index >= 0) state.items[index] = item; else state.items.push(item);
    selected = item.date; save(); closeModal(); render(); showToast(index >= 0 ? '內容已更新' : `${type === 'event' ? '行程' : '任務'}已新增`);
  };
  $('statusFilter').onchange = renderAllTasks;
  $('prevWeek').onclick = () => { weekOffset--; selected = weekDates()[0]; render(); };
  $('nextWeek').onclick = () => { weekOffset++; selected = weekDates()[0]; render(); };
  $('thisWeek').onclick = () => { weekOffset = 0; selected = localDate(); render(); };
  $('settingsOpen').onclick = () => { $('defaultReminder').value = String(state.defaultReminder ?? 10); $('settingsModal').hidden = false; document.body.classList.add('modal-open'); };
  document.querySelectorAll('[data-settings-close]').forEach(button => button.onclick = () => { $('settingsModal').hidden = true; document.body.classList.remove('modal-open'); });
  $('settingsModal').onclick = event => { if (event.target === $('settingsModal')) { $('settingsModal').hidden = true; document.body.classList.remove('modal-open'); } };
  $('defaultReminder').onchange = event => { state.defaultReminder = Number(event.target.value); save(); showToast('預設提醒已更新'); };
  document.onkeydown = event => { if (event.key === 'Escape') { closeModal(); $('settingsModal').hidden = true; document.body.classList.remove('modal-open'); } };

  const notified = new Set();
  function checkReminders() {
    const now = new Date(), nowDate = localDate(now), minuteNow = now.getHours() * 60 + now.getMinutes();
    for (const item of state.items) {
      if (item.type !== 'event' || !item.reminder || !item.start || item.date !== nowDate) continue;
      const [hours, minutes] = item.start.split(':').map(Number), target = hours * 60 + minutes - Number(item.reminder), id = `${item.id}:${nowDate}`;
      if (minuteNow === target && !notified.has(id)) { notified.add(id); showToast(`即將開始：${item.name}（${item.reminder} 分鐘後）`); }
    }
  }
  render(); checkReminders(); setInterval(checkReminders, 30000);
  window.addEventListener('storage', event => { if (event.key === KEY && event.newValue) { try { const fresh = JSON.parse(event.newValue); if (Array.isArray(fresh.items)) { state = fresh; render(); } } catch { } } });
  return { logout };
}
