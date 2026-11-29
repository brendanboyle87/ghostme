export const routes = {
  '/app': 'Home', '/app/activity': 'Activity', '/app/needs-you': 'Needs You',
  '/app/subscriptions': 'Subscriptions', '/app/privacy-cases': 'Privacy Cases', '/app/settings': 'Settings'
};
const categoryNames = {
  retail: 'Retail promotions', technology: 'Technology newsletters', travel: 'Travel offers',
  finance: 'Financial newsletters', restaurant: 'Restaurant promotions', jobs: 'Job alerts',
  software: 'Software marketing', social: 'Social notifications', other: 'Other subscriptions'
};
const reviewNames = {
  preference: 'Your preference', uncertain: 'Unclear purpose',
  safety: 'Safety check', verification: 'Unconfirmed outcome'
};
const caseStates = {
  'candidate-identified': 'Potential account', 'research-pending': 'Research in progress',
  'awaiting-approval': 'Awaiting your approval', approved: 'Approved',
  'awaiting-response': 'Company acknowledged request', 'manual-intervention': 'Owner review',
  'provider-reports-completion': 'Company reported completion', declined: 'Declined', kept: 'Kept by you'
};
const eventKinds = {
  discovery: ['Discovery', '⌕', 'work'], monitoring: ['Inbox update', '↻', 'work'],
  followup: ['Monitoring', '↻', 'work'], unsubscribe: ['Unsubscribed', '✓', 'good'],
  kept: ['Preserved', '✓', 'good'], privacy: ['Privacy cleanup', '□', 'work'],
  review: ['Needs a decision', '◇', 'warn'], preference: ['Preference saved', '◇', 'work'],
  error: ['Worker error', '!', 'warn']
};
const closedCases = new Set(['provider-reports-completion', 'declined', 'kept', 'rejected']);
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const formatNumber = value => Number(value ?? 0).toLocaleString();

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'onClick') node.addEventListener('click', value);
    else if (key === 'onChange') node.addEventListener('change', value);
    else if (key === 'onInput') node.addEventListener('input', value);
    else if (key === 'className') node.className = value;
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export const action = (text, onClick, tone = '') => el('button', { type: 'button', className: 'button ' + tone, onClick }, text);
const link = (text, href, tone = '') => el('a', { href, 'data-route': true, className: 'button ' + tone }, text);
const pill = (text, tone = '') => el('span', { className: 'pill ' + tone }, text);
const muted = text => el('p', { className: 'muted' }, text);
const timestamp = time => time ? dateFormat.format(time) : 'Pending';
const title = (heading, description) => el('header', { className: 'page-title' }, el('h1', {}, heading), muted(description));
const empty = text => el('div', { className: 'empty' }, muted(text));
const card = (...children) => el('section', { className: 'card' }, children);
const label = (name, value) => el('div', {}, el('dt', {}, name), el('dd', {}, value ?? 'Unavailable'));
const facts = (...rows) => el('dl', { className: 'facts' }, rows);
const heading = (name, more = null) => el('div', { className: 'section-title' }, el('h2', {}, name), more);

function allDecisions(data) {
  return [
    ...data.cases.filter(item => ['awaiting-approval', 'manual-intervention'].includes(item.status)).map(item => ({
      type: 'case', id: item.id, title: item.company, label: caseStates[item.status], reason: item.nextAction
    })),
    ...data.actions.filter(item => item.status === 'review').map(item => ({
      type: 'review', id: item.id, title: item.label, label: reviewNames[item.reviewKind] ?? 'Review requested',
      reason: item.reason
    }))
  ];
}

function deferredUntil(data, item) {
  return data.deferrals?.find(entry => entry.kind === item.type && entry.entity === item.id && entry.untilDay > data.day)?.untilDay;
}

export function decisions(data) {
  return allDecisions(data).filter(item => !deferredUntil(data, item));
}

export function agentStatus(data) {
  if (data.gate.state !== 'active') return ['Work paused', 'This workspace is temporarily unavailable.', 'warn'];
  if (data.agentPhase === 'paused') return ['Agent paused', 'Your worker and automatic demo steps will wait until you resume the agent.', 'warn'];
  if (data.playback?.state === 'limited') return ['Demo limit reached', 'The current workspace is available to explore.', 'warn'];
  if (data.agentPhase === 'failed' || data.playback?.state === 'failed') return ['Needs a check', 'The last worker cycle did not finish. Open Activity to see what happened.', 'warn'];
  const phases = {
    queued: ['Work queued', 'A workspace task is ready for the worker.'],
    initializing: ['Starting up', 'Preparing the synthetic workspace and its standing mission.'],
    discovering: ['Reading mailbox metadata', 'I’m looking for subscriptions and account traces.'],
    evaluating: ['Evaluating senders', 'I’m matching mailbox signals against your preferences.'],
    cleaning: ['Cleaning up', 'I’m sending verified unsubscribe requests under your standing rules.'],
    investigating: ['Checking privacy cases', 'I’m reviewing account evidence and due responses.']
  };
  if (phases[data.agentPhase]) return [...phases[data.agentPhase], 'working'];
  if (data.playback?.state === 'complete') return ['Demo complete', 'Explore the work I handled and the decisions I saved for you.', 'good'];
  if (data.playback?.state === 'paused') return ['Playback paused', 'Your workspace is saved. The simulated clock is on hold.', 'warn'];
  if (data.cases.some(item => item.status === 'awaiting-response')) return ['Waiting for a response', 'A company acknowledged your request. I’ll check for a response when it’s due.', 'work'];
  if (!data.autonomous) return ['Review first', 'I can inspect messages. Verified unsubscribe requests now wait for your decision.', 'warn'];
  if (data.playback?.state === 'playing') return ['Between inbox updates', 'I’m ready for the next simulated arrival.', 'work'];
  if (decisions(data).length) return ['Ready for your input', 'Routine work can continue while these decisions wait.', 'work'];
  return ['Idle', 'The last scheduled work is up to date.', 'good'];
}

function row(title, subtitle, onClick, badge, symbol = '›') {
  return el('button', { className: 'record-row', type: 'button', onClick },
    el('span', { className: 'row-symbol', 'aria-hidden': 'true' }, symbol),
    el('span', { className: 'row-copy' }, el('strong', {}, title), el('small', {}, subtitle)),
    badge, el('span', { className: 'chevron', 'aria-hidden': 'true' }, '›'));
}

function activityRows(ctx, activity, compact = false) {
  const entries = [];
  for (const event of activity) {
    const previous = entries.at(-1);
    if (previous && event.kind === 'kept' && previous[0].kind === 'kept') previous.push(event);
    else entries.push([event]);
  }
  return entries.slice(0, compact ? 4 : 75).map(events => {
    const [event] = events;
    const [type, symbol, tone] = eventKinds[event.kind];
    const description = events.length > 1 ? formatNumber(events.length) + ' sender groups preserved' : event.note;
    return row(description, type + ' · ' + timestamp(event.created), () => ctx.open({ type: 'activity', ids: events.map(item => item.id) }),
      compact ? null : pill(type, tone), symbol);
  });
}

function attentionRow(ctx, item) {
  return row(item.title, item.reason, () => ctx.open(item), pill(item.label, 'warn'), '◇');
}

function home(ctx) {
  const data = ctx.data;
  const count = data.totals.complete ?? 0;
  const needs = decisions(data);
  const [state, detail, tone] = agentStatus(data);
  const activeCases = data.cases.filter(item => ['research-pending', 'approved', 'awaiting-response'].includes(item.status)).length;
  const pending = (data.totals.queued ?? 0) + (data.totals.in_flight ?? 0) + activeCases;
  const reported = data.cases.filter(item => item.status === 'provider-reports-completion').length;
  const outstanding = allDecisions(data).length;
  const finished = data.playback?.state === 'complete';
  const intro = count ? 'I’ve handled ' + formatNumber(count) + (count === 1 ? ' unwanted subscription.' : ' unwanted subscriptions.') :
    data.mailCount ? 'I’ve looked through your inbox.' : 'I’m ready to lighten your inbox.';
  const signal = el('div', { className: 'hero-agent', 'aria-hidden': 'true', 'data-motion': tone === 'working' ? 'working' : null },
    el('div', { className: 'agent-orbit' }), el('div', { className: 'agent-mark' }, el('i'), el('i')));
  return el('div', { className: 'stack' },
    el('section', { className: 'agent-hero' },
      el('div', { className: 'agent-copy' }, pill(state, tone), el('h1', {}, intro), el('p', { className: 'hero-detail' }, detail),
        el('div', { className: 'standing-mission' }, el('strong', {}, 'Standing mission'),
          muted('Remove unwanted marketing, protect important mail, and investigate forgotten accounts.'))),
      signal),
    el('section', { className: 'signal-bar', 'aria-label': 'Workspace summary' },
      ...[['Subscriptions handled', count], ['Work items pending', pending], ['Needs your attention', needs.length]].map(([name, value]) =>
        el('div', {}, el('strong', {}, formatNumber(value)), el('span', {}, name)))),
    data.liveMail?.activated && data.liveMail.totals && card(heading('Private AgentMail inbox', link('Open mailbox settings', '/app/settings', 'quiet')),
      liveInboxTotals(data.liveMail.totals),
      muted(data.liveMail.scanPending ? 'Checking the inbox' : 'Last check · ' + timestamp(data.liveMail.lastPoll))),
    finished && card(heading('Your demo summary'), muted(
      formatNumber(data.mailCount) + ' messages scanned · ' + formatNumber(data.protectedCount) + ' protected messages · ' +
      formatNumber(reported) + (reported === 1 ? ' company reported completion' : ' companies reported completion') + ' · ' +
      formatNumber(outstanding) + (outstanding === 1 ? ' outstanding decision' : ' outstanding decisions') +
      (pending ? ' · ' + formatNumber(pending) + ' work items pending' : '')),
    el('div', { className: 'actions' }, action('Replay demo', ctx.reset, 'primary'), link('Explore activity', '/app/activity'))),
    el('div', { className: 'home-grid' },
      card(heading('Needs you', link('See decisions', '/app/needs-you', 'quiet')),
        needs.length ? needs.slice(0, 2).map(item => attentionRow(ctx, item)) : empty('There are no decisions waiting for you.')),
      card(heading('Recent activity', link('See activity', '/app/activity', 'quiet')),
        ...activityRows(ctx, data.events.filter(event => eventKinds[event.kind]), true),
        !data.events.length && empty('Updates appear here as the worker completes its first scan.'))),
    data.playback?.nextAt && data.playback.state === 'playing' &&
      el('p', { className: 'upcoming muted' }, 'Next simulated inbox update · ' + timestamp(data.playback.nextAt)));
}

function filters(ctx, key, choices) {
  return el('div', { className: 'filters', role: 'group', 'aria-label': key === 'privacy' ? 'Privacy case views' : 'Filter ' + key },
    choices.map(([value, text]) => el('button', {
      className: 'filter', type: 'button', 'data-control': key + '-' + value, 'aria-pressed': String(ctx.filters[key] === value),
      onClick: () => ctx.filter(key, value)
    }, text)));
}

function activity(ctx) {
  const groups = { unsubscribes: ['unsubscribe'], preserved: ['kept'], privacy: ['privacy'], decisions: ['review', 'preference'], errors: ['error'] };
  const selected = groups[ctx.filters.activity];
  const events = ctx.data.events.filter(event => eventKinds[event.kind] && (!selected || selected.includes(event.kind)));
  const liveEvents = (ctx.data.liveMail?.events ?? []).filter(event => ['agentmail-external', 'agentmail-controlled'].includes(event.details?.provenance) &&
    (!selected || selected.includes(event.kind)));
  return el('div', { className: 'stack' },
    title('Activity', 'A history of what GhostMe did, what it found, and what changed.'),
    filters(ctx, 'activity', [['all', 'All activity'], ['unsubscribes', 'Unsubscribes'], ['preserved', 'Preserved'], ['privacy', 'Privacy cleanup'], ['decisions', 'Decisions'], ['errors', 'Errors']]),
    liveEvents.length > 0 && card(heading('Private AgentMail activity'), liveEvents.map(event => el('div', { className: 'timeline-entry' },
      el('strong', {}, event.note), muted([event.details.authorization, timestamp(event.created)].filter(Boolean).join(' · '))))),
    card(events.length ? activityRows(ctx, events) : empty('No activity matches this filter.')));
}

function needsYou(ctx) {
  const items = decisions(ctx.data);
  const deferred = allDecisions(ctx.data).filter(item => deferredUntil(ctx.data, item));
  return el('div', { className: 'stack' },
    title('Needs You', 'GhostMe handles routine cleanup independently. These decisions need your judgment.'),
    card(heading(formatNumber(items.length) + (items.length === 1 ? ' open decision' : ' open decisions')),
      items.length ? items.map(item => attentionRow(ctx, item)) : empty('You’re all caught up.')),
    deferred.length > 0 && card(heading('Deferred decisions'), deferred.map(item =>
      el('div', { className: 'setting-line' }, item.title + ' · Returns on simulated day ' + deferredUntil(ctx.data, item),
        action('Bring back', () => ctx.mutate('/api/decisions/defer', { kind: item.type, id: item.id, defer: false }))))),
    el('details', { className: 'card explain' }, el('summary', {}, 'How to read these decisions'),
      facts(label('Your preference', 'A verified opt-out is available. Your rule asks you to choose.'),
        label('Unclear purpose', 'GhostMe cannot confidently identify the mail as unwanted.'),
        label('Safety check', 'The sender or unsubscribe destination could not be verified.'),
        label('Unconfirmed outcome', 'A previous request could not be confirmed. GhostMe avoids a duplicate.'),
        label('Privacy request', 'An initial deletion request needs your approval of the exact draft and disclosure.'),
        label('Account consequences', 'An account might have valuable rewards or reservations. You decide what to keep.'))));
}

function subscriptionState(profile, outcome) {
  if (outcome?.status === 'complete') return ['unsubscribed', 'Acknowledged', 'good'];
  if (profile.status === 'manual') return ['manual', 'Manual opt-out', 'warn'];
  if (outcome?.status === 'review') return outcome.reviewKind === 'verification' ?
    ['manual', 'Outcome unconfirmed', 'warn'] : ['review', 'Needs review', 'warn'];
  if (profile.protected || ['account', 'transactional'].includes(profile.decision?.category)) return ['protected', 'Protected', 'good'];
  if (outcome?.status === 'kept' || profile.status === 'kept') return ['preserved', 'Preserved', 'good'];
  return ['active', outcome?.status === 'queued' ? 'Queued' : 'Active', 'work'];
}

function subscriptions(ctx) {
  const search = ctx.filters.search.trim().toLowerCase();
  const outcomes = new Map(ctx.data.actions.map(item => [item.id, item]));
  const profiles = ctx.data.profiles.map(item => ({ item, state: subscriptionState(item, outcomes.get(item.id)) }))
    .filter(({ item, state }) => (ctx.filters.subscriptions === 'all' || ctx.filters.subscriptions === state[0]) &&
      (!search || [item.name, item.description, item.sender, item.listIdentity].some(value => value?.toLowerCase().includes(search))))
    .sort((a, b) => a.item.name.localeCompare(b.item.name) || a.item.sender.localeCompare(b.item.sender));
  const input = el('input', {
    type: 'search', placeholder: 'Search senders or companies', 'aria-label': 'Search subscriptions', 'data-control': 'search',
    onInput: event => ctx.filter('search', event.target.value)
  });
  input.value = ctx.filters.search;
  return el('div', { className: 'stack' },
    title('Subscriptions', 'Inspect mailing lists and the evidence behind the agent’s actions.'),
    el('div', { className: 'tools-line' }, input,
      filters(ctx, 'subscriptions', [['all', 'All'], ['active', 'Active'], ['preserved', 'Preserved'], ['unsubscribed', 'Unsubscribed'],
        ['review', 'Needs review'], ['protected', 'Protected'], ['manual', 'Manual or failed']])),
    card(heading(formatNumber(profiles.length) + (profiles.length === 1 ? ' result' : ' results')),
      profiles.length ? profiles.map(({ item, state }) => row(item.name,
        [item.description, item.sender, formatNumber(item.messages) + ' messages'].filter(Boolean).join(' · '),
        () => ctx.open({ type: 'subscription', id: item.id }), pill(state[1], state[2]), '▤')) : empty('No subscriptions match this search.')));
}

function privacy(ctx) {
  const current = ctx.filters.privacy;
  const items = ctx.data.cases.filter(item => current === 'resolved' ? closedCases.has(item.status) :
    current === 'active' ? !closedCases.has(item.status) &&
      (item.status !== 'candidate-identified' && (item.status !== 'manual-intervention' || item.payload)) : true);
  return el('div', { className: 'stack' },
    title('Privacy Cases', 'Follow account discoveries, request approvals, and company responses.'),
    ctx.data.liveMail?.cases?.length > 0 && card(heading('Private AgentMail cases'),
      ctx.data.liveMail.cases.map(item => row(item.company, item.nextAction,
        () => ctx.open({ type: 'live-case', id: item.id }), pill(caseStates[item.status] ?? item.status, 'work'), '□'))),
    filters(ctx, 'privacy', [['discovered', 'Discovered accounts'], ['active', 'Active cases'], ['resolved', 'Resolved cases']]),
    card(items.length ? items.map(item => row(item.company,
      current === 'discovered' ? 'Potential account · Last contact ' + (item.lastContact ? dayFormat.format(item.lastContact) : 'unknown') :
        item.nextAction, () => ctx.open({ type: 'case', id: item.id }), pill(caseStates[item.status] ?? item.status, 'work'), '□')) :
      empty(current === 'resolved' ? 'No cases have reached a recorded outcome.' : 'Account discoveries appear after GhostMe reviews the evidence.')));
}

function preferenceSelect(ctx, category, value, profile = null, live = false) {
  const select = el('select', {
    'aria-label': live ? 'AgentMail ' + categoryNames[category] : profile ? 'Mailing-list preference' : categoryNames[category],
    'data-control': live ? 'live-pref-' + category : profile ? 'profile-preference' : 'pref-' + category,
    onChange: event => live ? void ctx.mutate('/api/owner/agentmail', {
      action: 'live-category-preference', category, preference: event.target.value
    }) : void ctx.mutate('/api/preferences', profile ?
      { kind: 'list', listId: profile.id, preference: event.target.value } :
      { kind: 'category', value: category, preference: event.target.value })
  }, ['keep', 'review', 'remove'].map(item => el('option', { value: item }, item[0].toUpperCase() + item.slice(1))));
  select.value = value;
  return select;
}

function settings(ctx) {
  const data = ctx.data;
  const keepInput = el('input', { maxlength: 254, required: true, 'aria-label': 'Sender or domain to keep', placeholder: 'Sender or domain', 'data-control': 'keep-entry' });
  const keep = el('form', { className: 'input-row' }, keepInput, el('button', { className: 'button' }, 'Add keep rule'));
  keep.addEventListener('submit', event => {
    event.preventDefault();
    const value = keepInput.value.trim();
    if (value) void ctx.mutate('/api/preferences', { kind: value.includes('@') ? 'sender' : 'domain', value, enabled: true });
  });
  return el('div', { className: 'stack settings' },
    title('Settings', 'Set the boundaries once. GhostMe uses them for future decisions.'),
    card(heading('Agent & preferences'),
      el('div', { className: 'setting-line' }, el('div', {}, el('strong', {}, 'Agent work'),
        muted('Holds all workspace tasks. Pause playback to hold only the simulated clock.')),
      action(data.agentPhase === 'paused' ? 'Resume agent' : 'Pause agent', () =>
        ctx.mutate('/api/agent', { action: data.agentPhase === 'paused' ? 'resume' : 'pause' }), 'quiet')),
      el('div', { className: 'setting-line' }, el('div', {}, el('strong', {}, 'Automatic unsubscribe'),
        muted('Allows verified one-click requests for marketing you’ve chosen to remove.')),
      action(data.autonomous ? 'Switch to review first' : 'Enable automatic unsubscribe',
        () => ctx.mutate('/api/preferences', { autonomous: !data.autonomous }), 'quiet')),
      muted('Financial, security, account and transactional mail is protected. Keep preserves a category. Review asks you about verified opt-outs. Remove authorizes verified routine unsubscribe.'),
      el('div', { className: 'preference-grid' }, Object.entries(data.categoryRules).map(([category, value]) =>
        el('label', {}, el('span', {}, categoryNames[category]), preferenceSelect(ctx, category, value)))),
      keep, data.keep.map(item => el('div', { className: 'setting-line' }, item.value, action('Remove rule',
        () => ctx.mutate('/api/preferences', { kind: item.kind, value: item.value, enabled: false }), 'quiet')))),
    card(heading('Workspace & playback'),
      facts(label('Mailbox', data.workspace.label), label('Classifier', data.classifier), label('Last completed scan', timestamp(data.heartbeat)),
        label('Email bodies accessed', formatNumber(data.bodiesAccessed))),
      muted('The demo uses fictional mail and company services. Its clock affects this workspace only.'),
      el('div', { className: 'actions' }, action('Reset workspace', ctx.reset))),
    liveMailbox(ctx),
    card(heading('Connections'), muted('Gmail integration · Coming soon'),
      muted(data.liveMail?.configured ? 'AgentMail is configured for private review.' : 'AgentMail is unavailable in this workspace.')),
    card(heading('About GhostMe'), muted('Unsubscribe. Delete. Disappear.'),
      muted(data.liveDecisions ? formatNumber(data.liveDecisions) + ' live TypeSafeAI decisions recorded in this workspace.' :
        'This workspace has no verified live TypeSafeAI decisions. Local synthetic rules power the demo.'),
      el('div', { className: 'reference-links' }, el('a', { href: 'https://fly.io/sprites/' }, 'Fly.io Sprites'),
        el('a', { href: 'https://fly.io/sprites/jev/' }, 'TypeSafe AI'), el('a', { href: 'https://github.com/brendanboyle87/ghostme' }, 'GitHub')),
      data.workspace.ownerDiagnostics && action('Open owner diagnostics', () => ctx.open({ type: 'diagnostics' }))));
}

export function renderView(ctx, route) {
  return ({ '/app': home, '/app/activity': activity, '/app/needs-you': needsYou,
    '/app/subscriptions': subscriptions, '/app/privacy-cases': privacy, '/app/settings': settings })[route](ctx);
}

function liveInboxTotals(totals) {
  return facts(label('Automatic opt-outs submitted', totals.automaticSubmitted), label('Lists kept', totals.kept), label('Lists for review', totals.review));
}

function liveMailbox(ctx) {
  const mail = ctx.data.liveMail;
  if (!mail?.configured) return null;
  const dispatch = (actionType, details = {}) => ctx.mutate('/api/owner/agentmail', { action: actionType, ...details });
  const result = mail.lastResult;
  const health = mail.error ? 'Unavailable' : !result ? 'Awaiting first scan' : result.state === 'reachable' ? 'Mailbox reads verified' :
    [result.operation, result.status ? 'HTTP ' + result.status : 'Unavailable'].join(' · ');
  return card(heading('Private AgentMail workspace'),
    muted('Incoming mail is evaluated on real time. The fictional FitTrack case uses its own accelerated clock.'),
    facts(label('Connection', health), label('User mailbox', mail.userInbox), label('Business mailbox', mail.businessInbox),
      label('Last mailbox check', timestamp(mail.lastPoll)), label('Synthetic history', formatNumber(mail.historyCount ?? 0))),
    mail.activated && mail.totals && liveInboxTotals(mail.totals),
    muted('Remove allows verified marketing opt-outs from this inbox, including recent mail already here. Keep preserves a category. Review leaves the decision to you.'),
    mail.activated ? el('div', { className: 'preference-grid' }, Object.entries(mail.categoryRules ?? {}).map(([category, value]) =>
      el('label', {}, el('span', {}, categoryNames[category]), preferenceSelect(ctx, category, value, null, true)))) :
      muted('Default Remove categories are retail promotions, restaurant promotions and software marketing.'),
    el('div', { className: 'actions' }, !mail.activated ? [
      action('Start private mailbox review', () => dispatch('activate')),
      action('Start with automatic unsubscribe', () => dispatch('activate-with-preferences'), 'primary')
    ] : [!mail.paused && action('Check for mail', () => dispatch('poll')),
      (mail.autonomous || !mail.paused) && action(mail.autonomous ? 'Switch AgentMail to review first' : 'Enable automatic AgentMail unsubscribe',
        () => dispatch('live-autonomous', { enabled: !mail.autonomous })),
      action(mail.paused ? 'Resume private worker' : 'Pause private worker', () => dispatch(mail.paused ? 'resume' : 'pause'))]),
    mail.scanPending && muted('A mailbox scan is queued or in progress.'),
    mail.activated && el('p', {}, 'Fictional case day ' + mail.day + '. ', !mail.paused && mail.day < 28 &&
      action('Advance only the fictional case 7 days', () => dispatch('advance'))),
    (mail.newsletters ?? []).length > 0 && heading('Incoming external email'),
    (mail.newsletters ?? []).map(item => el('div', { className: 'timeline-entry' },
      el('strong', {}, item.sender), muted([item.category, item.mechanism, item.decision].join(' · ')),
      item.senderCategory && muted((categoryNames[item.senderCategory] ?? item.senderCategory) + ' · ' +
        (item.preference === 'keep' ? 'Keep' : item.preference === 'review' ? 'Review' : 'Remove')),
      item.accountEvidence && muted(item.accountEvidence),
      item.submissionSource === 'standing-preference' && muted('Automatic opt-out under your category preference.'),
      item.submittedAt && muted(item.postSubmission ? 'Later marketing observed after submission.' :
        item.monitored ? 'No further marketing observed during the monitoring period.' :
          item.oneClick?.state === 'submitted' ? 'Mailing list accepted the request. Monitoring for later marketing.' :
            'Request accepted for sending. Monitoring for later marketing.'),
      item.status === 'outcome-unconfirmed' && muted('Delivery outcome requires review.'),
      item.preference !== 'keep' && [liveOneClickControls(item, dispatch, mail.paused),
        liveEmailUnsubscribeControls(item, dispatch, mail.paused)])));
}

function liveEmailUnsubscribeControls(item, dispatch, paused) {
  if (item.authorization && !item.submittedAt) {
    return action('Revoke email approval', () => dispatch('revoke-unsubscribe', { id: item.id }));
  }
  if (item.emailCheck === 'queued') return muted('Checking this message’s email unsubscribe instructions.');
  if (item.canAuthorize && !paused && !['queued', 'approved'].includes(item.oneClick?.state)) {
    return el('details', {}, el('summary', {}, 'Review email unsubscribe'),
      muted('Send one opt-out email to ' + item.recipient + ' using the instructions from this message.'),
      action('Approve email unsubscribe', () => dispatch('unsubscribe', {
        id: item.id, destination: item.recipient, digest: item.emailDigest
      })));
  }
  if (item.canCheckEmail && !paused) return el('div', {}, item.emailReason && muted(item.emailReason),
    action('Check email unsubscribe', () => dispatch('check-email-unsubscribe', { id: item.id })));
  return item.emailReason && muted(item.emailReason);
}

function liveOneClickControls(item, dispatch, paused) {
  const review = item.oneClick;
  if (!review || item.authorization || item.submittedAt) return null;
  const request = (name, digest) => dispatch(name, { id: item.id, digest });
  if (review.state === 'queued') return muted('Checking the original email for a valid unsubscribe signature.');
  if (review.state === 'approved') return el('div', {}, muted('Approved. GhostMe will recheck the original before sending.'),
    action('Revoke one-click approval', () => request('revoke-one-click')));
  if (review.state === 'verified') return el('div', {},
    muted('Unsubscribe signature verified. You can approve one HTTPS request to ' + review.host + ' for this message.'),
    !paused && action('Approve one-click unsubscribe', () => request('approve-one-click', review.digest)));
  return el('div', {}, review.reason && muted(review.reason),
    ['available', 'blocked'].includes(review.state) && !paused &&
      action('Verify one-click headers', () => request('verify-one-click')));
}

function caseDetails(ctx, item) {
  const live = item.transport === 'agentmail-controlled';
  const decide = (actionType) => live ? ctx.mutate('/api/owner/agentmail', { action: actionType, id: item.id, digest: item.digest }) :
    ctx.mutate('/api/cases/' + actionType, { id: item.id, digest: item.digest });
  const pending = item.status === 'awaiting-approval';
  return el('div', { className: 'stack detail-content' },
    title(item.company, caseStates[item.status] ?? item.status), muted(item.nextAction),
    facts(label('Account evidence', (item.evidence ?? []).join(' ') || 'Pending'), label('Last contact', item.lastContact ? dayFormat.format(item.lastContact) : 'Unknown'),
      label('Confidence boundary', item.uncertainty),
      item.policy && label('Fictional research sources', (item.policy.sources ?? [item.policy.source]).filter(Boolean).join(' · ')),
      item.policy?.classification && label('Procedure classification', item.policy.classification),
      item.policy && label('Procedure', item.policy.instructions),
      item.policy?.consequences?.length && label('Potential consequences', item.policy.consequences.join(' · '))),
    !live && item.companyId === 'wander-club' && item.status === 'manual-intervention' &&
      action('Keep this account', () => ctx.mutate('/api/cases/keep', { id: item.id })),
    item.payload && card(heading('Personal data deletion request'), el('p', { className: 'email-text' }, item.payload.text),
      item.payload.subject && facts(label('Email subject', item.payload.subject), label('Transport', 'AgentMail · fictional company')),
      facts(label('Destination', item.payload.destination), label('Information disclosed', item.payload.identifiers.join(', ')),
        label('Authorized follow-ups', formatNumber(item.payload.authorizedFollowUp.maxAttempts))),
      item.payload.authorizedFollowUp.text && el('details', {}, el('summary', {}, 'Review the authorized follow-up email'),
        muted('Earliest after ' + item.payload.authorizedFollowUp.afterDays + ' fictional days.'), el('p', { className: 'email-text' }, item.payload.authorizedFollowUp.text)),
      pending && el('div', { className: 'actions' },
        action('Approve exact request', () => decide('approve'), 'primary'),
        action('Decline request', () => decide('decline')))),
    !live && (pending || item.status === 'manual-intervention') && action('Defer decision', () =>
      ctx.mutate('/api/decisions/defer', { kind: 'case', id: item.id, defer: true }, 'Deferred for three simulated days.')),
    item.submission && facts(label('Company reference', item.submission.reference), (item.followUpDay || item.submission.dueDay) && label('Follow-up due', 'Fictional day ' + (item.followUpDay ?? item.submission.dueDay))),
    item.response && muted(item.response.note),
    item.messages?.length > 0 && card(heading('Email correspondence'), item.messages.map(message => el('details', { className: 'timeline-entry' },
      el('summary', {}, (message.direction === 'inbound' ? 'Company response' : 'GhostMe sent') + ' · ' + timestamp(message.at)),
      muted((message.transport === 'agentmail-controlled' ? 'AgentMail · fictional company' : 'Simulated transport') +
        (message.source ? ' · ' + message.source : '')),
      el('p', { className: 'email-text' }, message.text)))),
    card(heading('Case timeline'), item.history.map(event => el('p', { className: 'timeline-entry' },
      el('strong', {}, caseStates[event.status] ?? event.status), el('small', {}, timestamp(event.at)), event.detail))));
}

function subscriptionDetails(ctx, profile, review) {
  const outcome = ctx.data.actions.find(item => item.id === profile.id);
  const state = subscriptionState(profile, outcome);
  const span = Math.max(1, (profile.last - profile.first) / 86_400_000);
  const related = ctx.data.events.filter(event => event.details?.subscriptionId === profile.id).slice(0, 6);
  const keep = () => ctx.mutate('/api/preferences', { kind: 'list', listId: profile.id, preference: 'keep' });
  return el('div', { className: 'stack detail-content' },
    title(profile.name, profile.description ?? profile.sender), pill(state[1], state[2]),
    review && muted((reviewNames[review.reviewKind] ?? 'Needs a decision') + ' · ' + review.reason),
    facts(label('Sender', profile.sender), label('Mailing list', profile.listIdentity ?? 'Sender group'),
      label('Communication type', profile.decision?.category),
      label('Historical volume', formatNumber(profile.messages) + ' messages'), label('Approximate frequency', (profile.messages * 30 / span).toFixed(1) + ' messages per 30 days'),
      label('Unread ratio', Math.round(profile.unreadRatio * 100) + '%'), label('Most recent contact', timestamp(profile.last)),
      label('Current preference', profile.preference), label('Agent decision', outcome?.reason ?? profile.reason)),
    review ? el('div', { className: 'actions' },
      review.eligible && action('Approve unsubscribe', () => ctx.mutate('/api/review', { id: review.id, allow: true }), 'primary'),
      action('Always keep', keep),
      action('Leave this list alone', () => ctx.mutate('/api/review', { id: review.id, allow: false })),
      action('Defer decision', () => ctx.mutate('/api/decisions/defer', { kind: 'review', id: review.id, defer: true }, 'Deferred for three simulated days.')),
      review.reviewKind === 'preference' && link('Change category preference', '/app/settings', 'quiet')) :
      !profile.protected && outcome?.status !== 'complete' && el('label', { className: 'record-preference' }, 'Mailing-list preference',
        preferenceSelect(ctx, profile.senderCategory, profile.preference, profile)),
    outcome?.status === 'complete' && muted('The company acknowledged the unsubscribe request. Existing messages remain in the inbox.'),
    related.length > 0 && card(heading('Decision history'), related.map(event => el('p', { className: 'timeline-entry' },
      el('small', {}, timestamp(event.created)), event.note))));
}

export function renderDetail(ctx, item) {
  if (item.type === 'activity') {
    const events = ctx.data.events.filter(event => item.ids.includes(event.id));
    const first = events[0];
    if (!first) return empty('This event has moved outside the recent history window.');
    const details = first.details ?? {};
    return el('div', { className: 'stack detail-content' }, title(eventKinds[first.kind][0], timestamp(first.created)),
      events.map(event => el('p', { className: 'timeline-entry' }, event.note)),
      facts(details.company && label('Company', details.company), details.reason && label('Why', details.reason),
        details.category && label('Communication type', categoryNames[details.category] ?? details.category),
        details.authorization && label('Authorization', details.authorization), details.messages && label('Messages processed', formatNumber(details.messages)),
        details.profiles && label('Sender groups evaluated', formatNumber(details.profiles)),
        details.day != null && label('Simulated day', details.day)),
      details.subscriptionId && action('Open subscription evidence', () => ctx.open({ type: 'subscription', id: details.subscriptionId })),
      details.caseId && action('Open privacy case', () => ctx.open({ type: 'case', id: details.caseId })));
  }
  if (item.type === 'diagnostics') {
    const value = item.values;
    const money = amount => Number.isFinite(amount) ? '$' + amount.toFixed(2) : 'Unavailable';
    return el('div', { className: 'stack' }, title('Owner diagnostics', 'Available to the authenticated owner.'),
      value ? facts(label('Runtime guard', value.guard.state), label('Budget reason', value.guard.reason ?? 'Within runtime limits'),
        value.deployed && label('Estimated gross Fly usage', money(value.guard.fly?.estimate)),
        value.deployed && label('Fly usage cutoff', money(value.guard.fly?.limit)),
        label('TypeSafeAI connector', value.connector),
        label('Reserved inference tokens', formatNumber(value.guard.usedTokens)), label('Deployment expiration', timestamp(value.expiresAt)),
        label('Hosted unattended scheduling', value.deployed ? 'Verify in the Codex lifecycle runbook' : 'Local workspace')) :
        muted(item.error ?? 'Loading'));
  }
  if (item.type === 'live-case') {
    const record = ctx.data.liveMail?.cases?.find(candidate => candidate.id === item.id);
    return record ? caseDetails(ctx, record) : empty('This private case is unavailable.');
  }
  if (item.type === 'case') {
    const record = ctx.data.cases.find(candidate => candidate.id === item.id);
    return record ? caseDetails(ctx, record) : empty('This case is unavailable.');
  }
  const profile = ctx.data.profiles.find(candidate => candidate.id === item.id);
  if (profile) return subscriptionDetails(ctx, profile, item.type === 'review' ? ctx.data.actions.find(candidate => candidate.id === item.id && candidate.status === 'review') : null);
  return empty('This subscription is unavailable.');
}
