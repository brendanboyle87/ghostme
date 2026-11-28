import { action, agentStatus, decisions, el, renderDetail, renderView, routes } from './views.js';

const $ = id => document.getElementById(id);
const drawer = $('record-drawer');
let data;
let currentItem;
let previousFocus;
let busy = false;
let refreshTimer;
let refreshAfter = 0;
let requestNumber = 0;
let lastRender = '';
let lastDrawer = '';
const filters = { activity: 'all', subscriptions: 'all', search: '', privacy: 'discovered' };

async function api(route, payload) {
  const response = await fetch(route, payload === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok && !result.gate) {
    const error = new Error(result.error ?? 'This request is unavailable.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function notice(message) {
  for (const id of ['notice', 'landing-status']) {
    $(id).textContent = message;
    $(id).hidden = !message;
  }
}

function route() {
  return Object.hasOwn(routes, location.pathname) ? location.pathname : '/';
}

function go(path, { replace = false } = {}) {
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
  if (drawer.open) drawer.close();
  $('demo-toolbar').querySelector('details')?.removeAttribute('open');
  window.scrollTo(0, 0);
  lastRender = '';
  draw();
  if (path !== '/' && !$('shell').hidden) $('main-content').focus({ preventScroll: true });
}

function renderToolbar() {
  const toolbar = $('demo-toolbar');
  toolbar.hidden = !data.workspace.simulation;
  if (toolbar.hidden) return;
  const state = data.playback?.state ?? 'manual';
  const total = data.playback?.totalDays;
  const initialized = data.gate.state === 'active';
  const agentPaused = data.agentPhase === 'paused';
  const expanded = toolbar.querySelector('details')?.open ?? false;
  const modeLabels = { playing: 'Accelerated time', paused: 'Clock paused', finishing: 'Finishing due work',
    complete: 'Playback complete', limited: 'Playback limit reached', failed: 'Playback stopped', manual: 'Manual exploration' };
  const label = 'Day ' + data.day + (total && data.day <= total ? ' of ' + total : '');
  const main = el('div', { className: 'demo-description' },
    el('span', { className: 'demo-dot', 'aria-hidden': 'true' }), el('strong', {}, 'Demo mode'),
    el('span', { 'data-testid': 'demo-day' }, label), el('small', {}, modeLabels[state]),
    total && el('progress', { value: Math.min(data.day, total), max: total, 'aria-label': 'Simulated timeline' }));
  const controls = el('div', { className: 'demo-controls' });
  if (initialized && !agentPaused && ['playing', 'paused'].includes(state)) {
    const paused = state === 'paused';
    controls.append(action(paused ? 'Resume playback' : 'Pause playback', () =>
      mutate('/api/playback', { action: paused ? 'resume' : 'pause' }), 'quiet'));
    controls.append(action('Fast-forward', () => mutate('/api/timeline', { days: 7 }), 'quiet'));
  }
  const options = el('details', { className: 'demo-options', open: expanded },
    el('summary', {}, 'Demo options'),
    el('div', { className: 'demo-menu' },
      action('Advance 24 hours', () => mutate('/api/timeline', { days: 1 })),
      action('Advance 7 days', () => mutate('/api/timeline', { days: 7 })),
      action('Advance 30 days', () => mutate('/api/timeline', { days: 30 })),
      action(state === 'complete' ? 'Replay demo' : 'Reset demo', reset)));
  if (initialized && !agentPaused) controls.append(options);
  if (initialized && state === 'complete') controls.prepend(action('Replay demo', reset, 'quiet'));
  toolbar.replaceChildren(main, controls);
}

function restoreControl(container, previous) {
  if (!previous?.key) return;
  const field = container.querySelector('[data-control="' + CSS.escape(previous.key) + '"]');
  if (!field) return;
  field.focus({ preventScroll: true });
  if (previous.start != null && typeof field.setSelectionRange === 'function') {
    try { field.setSelectionRange(previous.start, previous.end); } catch {
      // Selects and search controls vary across browsers.
    }
  }
}

function focusedControl(container) {
  const node = document.activeElement;
  return container.contains(node) ? { key: node.dataset.control, start: node.selectionStart, end: node.selectionEnd } : null;
}

function draw() {
  const path = route();
  const showApp = Boolean(data?.activated && path !== '/');
  $('landing').hidden = showApp;
  $('shell').hidden = !showApp;
  document.querySelector('.skip').href = showApp ? '#main-content' : '#landing-content';
  $('experience').disabled = busy || Boolean(data && data.gate.state !== 'active');
  if (!showApp) {
    if (data?.gate.state && data.gate.state !== 'active') notice('The demo is temporarily unavailable.');
    return;
  }
  if (data.gate.state !== 'active') notice('GhostMe is paused. You can still explore this workspace.');
  const ctx = { data, filters, mutate, go, open, filter, reset };
  for (const anchor of $('app-nav').querySelectorAll('a')) {
    if (anchor.pathname === path) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
  document.title = routes[path] + ' · GhostMe';
  const count = decisions(data).length;
  $('nav-count').hidden = !count;
  $('nav-count').textContent = count;
  $('workspace-name').textContent = data.workspace.name;
  $('workspace-label').textContent = data.workspace.label;
  const [state, , tone] = agentStatus(data);
  $('sidebar-status').replaceChildren(el('span', { className: 'state-dot ' + tone }), el('span', {}, state));

  const key = JSON.stringify([path, data, filters]);
  if (key !== lastRender) {
    lastRender = key;
    const previous = focusedControl($('view'));
    renderToolbar();
    $('view').replaceChildren(renderView(ctx, path));
    restoreControl($('view'), previous);
  }
  if (currentItem && drawer.open) {
    const key = JSON.stringify([currentItem, data.day, data.actions, data.profiles, data.cases, data.events, data.liveMail]);
    if (key !== lastDrawer) {
      lastDrawer = key;
      const previous = focusedControl($('drawer-body'));
      $('drawer-body').replaceChildren(renderDetail(ctx, currentItem));
      restoreControl($('drawer-body'), previous);
    }
  }
}

function filter(key, value) {
  filters[key] = value;
  draw();
}

function open(item) {
  currentItem = item;
  lastDrawer = '';
  if (!drawer.open) {
    previousFocus = document.activeElement;
    drawer.showModal();
  }
  draw();
  if (item.type === 'diagnostics' && !item.values) {
    void api('/api/owner/diagnostics').then(values => {
      if (currentItem === item) { item.values = values; draw(); }
    }).catch(error => {
      if (currentItem === item) { item.error = error.message; draw(); }
    });
  }
}

drawer.addEventListener('close', () => {
  currentItem = undefined;
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
});
drawer.addEventListener('click', event => { if (event.target === drawer) drawer.close(); });

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  if (document.hidden || route() === '/' || !data?.activated || data.gate.state !== 'active') return;
  const pending = (data.agentPhase !== 'paused' && ['playing', 'finishing'].includes(data.playback?.state)) ||
    ['queued', 'initializing', 'discovering', 'evaluating', 'cleaning', 'investigating'].includes(data.agentPhase) ||
    (data.nextDue && data.nextDue - Date.now() < 3_000);
  if (pending || (data.liveMail?.activated && !data.liveMail.paused)) refreshTimer = setTimeout(() => void refresh(), Math.max(2_300, refreshAfter - Date.now()));
}

async function refresh() {
  const request = ++requestNumber;
  try {
    const snapshot = await api('/api/status');
    if (snapshot.workspace?.liveMail) {
      try { snapshot.liveMail = await api('/api/owner/agentmail'); }
      catch { snapshot.liveMail = { configured: true, error: true }; }
    }
    if (request !== requestNumber) return;
    if (refreshAfter) notice('');
    refreshAfter = 0;
    data = snapshot;
    draw();
  } catch (error) {
    if (request === requestNumber) {
      if (error.status === 429) refreshAfter = Date.now() + 30_000;
      notice(error.message);
    }
  } finally {
    if (request === requestNumber) scheduleRefresh();
  }
}

async function mutate(endpoint, payload, message = '') {
  if (busy) return;
  if (data?.gate.state !== 'active') { notice('GhostMe is temporarily paused.'); return; }
  busy = true;
  notice('');
  try {
    await api(endpoint, payload);
    notice(message);
    await refresh();
  } catch (error) {
    notice(error.message);
    await refresh();
  } finally {
    busy = false;
    $('experience').disabled = Boolean(data?.gate.state !== 'active');
  }
}

function reset() {
  if (!window.confirm('Start a fresh synthetic demonstration? This resets the current demo workspace.')) return;
  if (drawer.open) drawer.close();
  go('/app');
  void mutate('/api/reset', { confirm: true, playback: true });
}

$('experience').addEventListener('click', async () => {
  if (busy) return;
  if (data?.activated) { go('/app'); await refresh(); return; }
  busy = true;
  $('experience').disabled = true;
  notice('');
  try {
    await api('/api/activate', { authorize: true, playback: true });
    await refresh();
    go('/app');
    scheduleRefresh();
  } catch (error) {
    notice(error.message);
  } finally {
    busy = false;
    $('experience').disabled = Boolean(data && data.gate.state !== 'active');
  }
});

document.addEventListener('click', event => {
  const anchor = event.target.closest('a[data-route]');
  if (!anchor || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(anchor.pathname);
  scheduleRefresh();
});
window.addEventListener('popstate', () => { if (drawer.open) drawer.close(); lastRender = ''; draw(); scheduleRefresh(); });
document.addEventListener('visibilitychange', () => document.hidden ? clearTimeout(refreshTimer) : void refresh());
void refresh();
