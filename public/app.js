const $ = id => document.getElementById(id);
const categories = {
  retail: 'Retail promotions', technology: 'Technology newsletters', travel: 'Travel offers',
  finance: 'Financial newsletters', restaurant: 'Restaurant promotions', jobs: 'Job alerts',
  software: 'Software marketing', social: 'Social notifications', other: 'Other subscriptions'
};
const eventNames = {
  kept: 'Preserved', queued: 'Matched standing mission', unsubscribe: 'Unsubscribed',
  review: 'Needs review', preference: 'Preference saved', classifier: 'Classifier notice',
  guard: 'Agent paused', privacy: 'Privacy case'
};
const caseStates = {
  'candidate-identified': 'Potential account', 'research-pending': 'Researching',
  'awaiting-approval': 'Awaiting approval', approved: 'Approved',
  'awaiting-response': 'Awaiting company response', 'manual-intervention': 'Needs your attention',
  'provider-reports-completion': 'Company reported completion'
};
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
let current;
let working = false;
let refreshTimer;
let contentKey = '';

function el(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function set(id, value) {
  $(id).textContent = value;
}

function textDate(value) {
  return value ? dateTime.format(value) : 'Waiting';
}

function button(text, action, name) {
  const node = el('button', text);
  node.type = 'button';
  if (name) node.setAttribute('aria-label', name);
  node.addEventListener('click', action);
  return node;
}

function feedback(message) {
  for (const id of ['feedback', 'landing-feedback']) {
    set(id, message);
    $(id).hidden = !message;
  }
}

async function api(route, json) {
  const response = await fetch(route, json === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json)
  });
  const data = await response.json();
  if (!response.ok && !data.gate) throw new Error(data.error ?? 'The request could not be completed.');
  return data;
}

function row(title, subtitle, controls) {
  const item = el('article');
  const copy = el('div');
  copy.append(el('h3', title), el('p', subtitle));
  item.append(copy);
  if (controls?.length) {
    const actions = el('div', undefined, 'row-actions');
    actions.append(...controls);
    item.append(actions);
  }
  return item;
}

function replace(id, children, empty) {
  $(id).replaceChildren(...(children.length ? children : [el('p', empty, 'empty')]));
}

function privacyCase(item) {
  const card = el('article');
  card.append(el('h3', item.company), el('p', caseStates[item.status] ?? item.status), el('p', item.nextAction));
  if (item.lastContact) card.append(el('p', `Last observed contact ${textDate(item.lastContact)}`));
  const details = el('details');
  details.append(el('summary', item.payload ? 'Review the deletion request' : 'Evidence and privacy procedure'));
  for (const evidence of item.evidence ?? []) details.append(el('p', evidence));
  if (item.uncertainty) details.append(el('p', item.uncertainty));
  if (item.policy) details.append(el('p', `Simulated policy source ${item.policy.source}`), el('p', item.policy.instructions));
  if (item.payload) {
    details.append(
      el('p', `Simulated destination ${item.payload.destination}`), el('p', item.payload.text),
      el('p', `Data disclosed ${item.payload.identifiers.join(', ')}`),
      el('p', `Authorized outbound follow-ups ${item.payload.authorizedFollowUp.maxAttempts}`)
    );
  }
  const effects = item.payload?.consequences ?? item.policy?.consequences ?? [];
  if (effects.length) {
    const list = el('ul');
    list.append(...effects.map(effect => el('li', effect)));
    details.append(list);
  }
  if (item.response) details.append(el('p', item.response.note));
  if (item.status === 'awaiting-approval') {
    details.append(button('Approve deletion request', () => mutate('/api/cases/approve', { id: item.id, digest: item.digest }),
      `Approve deletion request for ${item.company}`));
  }
  const history = el('details');
  history.append(el('summary', 'Case history'), ...item.history.map(event => el('p', `${textDate(event.at)} · ${event.detail}`)));
  card.append(details, history);
  return card;
}

function render(data) {
  current = data;
  const reason = data.gate?.reason;
  $('landing').hidden = Boolean(data.activated);
  $('dashboard').hidden = !data.activated;
  $('activate').disabled = Boolean(reason);
  if (reason) feedback(reason);
  if (!data.activated) return;

  set('agent-status', reason ? 'Paused' : data.autonomous ? 'Agent active' : 'Review first');
  $('agent-status').parentNode.dataset.paused = String(Boolean(reason) || !data.autonomous);
  set('metric-scanned', data.mailCount.toLocaleString());
  set('metric-complete', data.totals.complete ?? 0);
  set('metric-review', data.totals.review ?? 0);
  set('review-count', data.totals.review ?? 0);
  set('timeline-day', `Day ${data.day}`);
  set('heartbeat', textDate(data.heartbeat));
  set('next-due', data.nextDue ? textDate(data.nextDue) : 'No work scheduled');
  set('protected', data.protectedCount.toLocaleString());
  set('account-count', data.cases.length);
  set('open-cases', data.cases.filter(item => item.status !== 'provider-reports-completion').length);
  set('bodies', data.bodiesAccessed);
  set('classifier', data.liveConfigured && !data.liveDecisions ? 'Synthetic rules · awaiting Jev' : data.classifier);
  $('autonomous').checked = data.autonomous;
  $('autonomous').disabled = Boolean(reason);
  $('budget-row').hidden = !data.liveConfigured;
  set('budget', data.gate.usedTokens.toLocaleString());
  $('expiry-row').hidden = !data.expiresAt;
  set('expiry', textDate(data.expiresAt));
  document.querySelectorAll('[data-days], #reset').forEach(node => { node.disabled = Boolean(reason); });

  const key = JSON.stringify([data.events, data.actions, data.profiles, data.keep, data.categoryRules, data.cases]);
  if (key === contentKey) return;
  contentKey = key;

  replace('history-list', data.events.slice(0, 8).map(event =>
    row(eventNames[event.kind] ?? event.kind, event.note, [el('time', textDate(event.created), 'action-status')])),
  'GhostMe is waiting to report its first action.');

  replace('review-list', data.actions.filter(item => item.status === 'review').map(item => {
    const actions = [];
    if (item.eligible) actions.push(button('Approve', () => mutate('/api/review', { id: item.id, allow: true }), `Approve ${item.label}`));
    actions.push(button('Always keep', () => mutate('/api/preferences', {
      kind: 'list', listId: item.id, preference: 'keep'
    }), `Always keep ${item.label}`));
    actions.push(button('Dismiss', () => mutate('/api/review', { id: item.id, allow: false }), `Dismiss ${item.label}`));
    return row(item.label, item.reason, actions);
  }), 'There are no decisions waiting for you.');

  const actionById = new Map(data.actions.map(action => [action.id, action]));
  replace('subscription-list', data.profiles.filter(profile =>
    profile.decision.category === 'marketing' || actionById.get(profile.id)?.status === 'complete'
  ).slice(0, 18).map(profile => {
    const state = actionById.get(profile.id)?.status ?? profile.status;
    const status = { kept: 'Kept', complete: 'Unsubscribed', queued: 'Queued', review: 'Review' }[state] ?? 'Observed';
    return row(profile.name, `${profile.messages} messages · ${categories[profile.senderCategory] ?? 'Subscription'}`,
      [el('span', status, 'action-status')]);
  }), 'Discovered lists will appear here.');

  $('keep-list').replaceChildren(...data.keep.map(item => {
    const li = el('li', item.value);
    li.append(button('Remove', () => mutate('/api/preferences', {
      kind: item.kind, value: item.value, enabled: false
    }), `Remove keep rule for ${item.value}`));
    return li;
  }));

  $('category-list').replaceChildren(...Object.entries(data.categoryRules).map(([kind, value]) => {
    const label = el('label', categories[kind]);
    const select = el('select');
    for (const preference of ['keep', 'review', 'remove']) {
      const option = el('option', preference[0].toUpperCase() + preference.slice(1));
      option.value = preference;
      option.selected = preference === value;
      select.append(option);
    }
    select.addEventListener('change', () => mutate('/api/preferences', {
      kind: 'category', value: kind, preference: select.value
    }));
    label.append(select);
    return label;
  }));
  replace('case-list', data.cases.map(privacyCase), 'GhostMe will look for registration evidence.');
}

async function refresh(remaining = 24) {
  clearTimeout(refreshTimer);
  try {
    const data = await api('/api/status');
    render(data);
    if (data.activated && !data.gate.reason && remaining > 0 && !document.hidden &&
        (!data.heartbeat || (data.nextDue && data.nextDue <= Date.now()))) {
      refreshTimer = setTimeout(() => void refresh(remaining - 1), 650);
    }
  } catch (error) {
    $('landing').hidden = false;
    feedback(error.message);
  }
}

async function mutate(route, data, success) {
  if (working || current?.gate?.reason) return;
  working = true;
  feedback('');
  try {
    await api(route, data);
    feedback(success ?? '');
    await refresh();
  } catch (error) {
    feedback(error.message);
    await refresh(0);
  } finally {
    working = false;
  }
}

$('activate').addEventListener('click', () => mutate('/api/activate', { authorize: true }));

async function showGmail(result) {
  try {
    const state = result ?? await api('/api/owner/gmail/status');
    $('gmail-controls').hidden = false;
    $('gmail-authorize').hidden = state.connected;
    $('gmail-scan').hidden = !state.connected;
    $('gmail-disconnect').hidden = !state.connected;
    set('gmail-status', state.connected
      ? `${state.mailCount.toLocaleString()} messages scanned · ${state.bodiesAccessed} bodies accessed · Local classification`
      : 'Authorize metadata access for your configured dedicated test inbox.');
    $('gmail-controls').scrollIntoView({ block: 'nearest' });
  } catch {
    feedback('Gmail setup is available to the owner on a configured private instance.');
  }
}

$('gmail').addEventListener('click', () => void showGmail());
$('gmail-authorize').addEventListener('click', async () => {
  try {
    const { authorizationUrl } = await api('/api/owner/gmail/connect', { confirm: true });
    const destination = new URL(authorizationUrl);
    if (destination.origin !== 'https://accounts.google.com') throw new Error('Unexpected authorization destination.');
    window.location.assign(destination.href);
  } catch (error) { set('gmail-status', error.message); }
});
$('gmail-scan').addEventListener('click', async () => {
  $('gmail-scan').disabled = true;
  try { await showGmail(await api('/api/owner/gmail/sync', {})); }
  catch (error) { set('gmail-status', error.message); }
  finally { $('gmail-scan').disabled = false; }
});
$('gmail-disconnect').addEventListener('click', async () => {
  if (!window.confirm('Disconnect the dedicated Gmail account and revoke its authorization?')) return;
  try {
    await api('/api/owner/gmail/disconnect', { confirm: true });
    await showGmail();
  } catch (error) { set('gmail-status', error.message); }
});
$('autonomous').addEventListener('change', () => mutate('/api/preferences', { autonomous: $('autonomous').checked }));
$('preference-form').addEventListener('submit', event => {
  event.preventDefault();
  const value = $('keep-value').value.trim();
  if (!value) return;
  void mutate('/api/preferences', { kind: value.includes('@') ? 'sender' : 'domain', value, enabled: true }, 'Keep rule saved.');
  $('keep-value').value = '';
});
document.querySelectorAll('[data-days]').forEach(node => node.addEventListener('click', () =>
  mutate('/api/timeline', { days: Number(node.dataset.days) })));
$('reset').addEventListener('click', () => {
  if (window.confirm('Reset the preferences and activity in this synthetic session?')) {
    void mutate('/api/reset', { confirm: true });
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refresh();
  else clearTimeout(refreshTimer);
});
void refresh();
if (new URLSearchParams(location.search).get('gmail') === 'connected') void showGmail();
