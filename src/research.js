import { timingSafeEqual } from 'node:crypto';
import { emailAddress, stableId } from './agentmail.js';

const root = '/internal/sites/';
export const companySites = Object.freeze({
  fittrack: { name: 'FitTrack', domain: 'fittrack.example' },
  'wander-club': { name: 'Wander Club', domain: 'wander-club.example' }
});
const procedureCriteria = {
  email: 'A published email address accepts personal data deletion requests.',
  form: 'A web form is required to submit the request.',
  portal: 'The owner must sign into an account portal.',
  verification: 'The owner must pass identity verification before submission.',
  manual: 'Contact support directly for instructions.',
  unknown: 'The available evidence does not establish the procedure.'
};
const linkCriteria = {
  privacy: 'Privacy, data rights, and deletion procedures.',
  help: 'Help center, account management, or data rights support.',
  unrelated: 'Other documentation or insufficient evidence.'
};
const responseCriteria = {
  'unsubscribe-acknowledged': 'The company acknowledges the unsubscribe request.',
  'unsubscribe-completed': 'The company reports removal from a mailing list.',
  'privacy-acknowledged': 'The company acknowledges receiving the deletion request.',
  processing: 'The request is still being processed.',
  'information-required': 'The company asks for additional information.',
  'identity-required': 'The company requests identity verification.',
  rejected: 'The company explicitly rejects the request.',
  'deletion-reported': 'The company reports completing deletion.',
  ambiguous: 'Evidence conflicts or the outcome is unclear.',
  unrelated: 'The content is unrelated to the request.'
};

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function controlledPage(pathname, businessInbox) {
  const match = /^\/internal\/sites\/(fittrack|wander-club)(\/|\/privacy|\/help|\/account|\/contact)$/.exec(pathname);
  if (!match) return null;
  const [, company, path] = match;
  const site = companySites[company];
  const email = emailAddress(businessInbox) ?? 'privacy@fittrack.example';
  const pages = company === 'fittrack' ? {
    '/': '<p>Workout tracking and training plans.</p><nav><a href="help">Help center</a> <a href="account">Account settings</a> <a href="privacy">Privacy policy and data rights</a></nav>',
    '/help': '<p>For personal data rights and deletion requests, see our privacy policy.</p><a href="privacy">Privacy and data rights</a>',
    '/account': '<p>Manage workouts, device connections and your profile from account settings.</p>',
    '/privacy': `<h2>Personal data deletion</h2>
      <p>To request deletion of your personal data, email our privacy team at <a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a> from the address registered to the account.</p>
      <p>Include your account name. We typically respond within <time datetime="P7D">7 days</time>.</p>
      <p class="consequence">Saved workout history is removed in the simulation.</p>
      <p class="consequence">Account closure requires a separate request.</p>`
  } : {
    '/': '<p>Bookings and membership rewards for frequent travelers.</p><nav><a href="help">Help center</a> <a href="account">Account and rewards</a> <a href="privacy">Privacy policy</a></nav>',
    '/help': '<p>Manage reservations through the membership portal.</p><a href="privacy">Privacy requests</a>',
    '/account': '<p>Sign in to see your member rewards.</p>',
    '/privacy': '<h2>Personal data deletion</h2><p>Sign in to the authenticated account portal, then open Settings → Personal Data → Request deletion. Identity verification may be requested after submission.</p><p class="consequence">Rewards and reservations may be affected when a membership closes.</p><a href="account">Membership portal instructions</a>'
  };
  const page = pages[path];
  if (!page) return null;
  return `<!doctype html><meta charset="utf-8"><title>${site.name}</title><main><h1>${site.name}</h1>${page}</main>`;
}

export function serveCompanySite(req, res, url, actionToken, businessInbox) {
  if (!url.pathname.startsWith(root)) return false;
  const received = stableId(String(req.headers['x-ghostme-research'] ?? ''));
  const expected = stableId(actionToken);
  const page = req.method === 'GET' && !url.search &&
    timingSafeEqual(Buffer.from(received), Buffer.from(expected)) && controlledPage(url.pathname, businessInbox);
  res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(page || '');
  return true;
}

function plain(html) {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function linksFrom(html, url, start) {
  const links = new Map();
  for (const [, href, label] of html.matchAll(/<a href="([^"]{1,128})">([^<]{1,180})<\/a>/gi)) {
    const link = URL.parse(href, url);
    if (!link || link.origin !== start.origin || link.search || link.hash || link.username || link.password ||
        !link.pathname.startsWith(start.pathname) || link.href === start.href ||
        !/^(?:privacy|help|account|contact)$/.test(link.pathname.slice(start.pathname.length))) continue;
    links.set(link.href, { link, label: plain(label) });
  }
  return [...links.values()].slice(0, 4);
}

async function retrieve(url, actionToken, signal) {
  const timeout = AbortSignal.timeout(3000);
  const response = await fetch(url, { redirect: 'error',
    headers: { 'x-ghostme-research': actionToken }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) {
    await response.body?.cancel();
    throw new Error('Controlled documentation unavailable');
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size).toString('utf8');
      size += value.length;
      if (size > 24_000) throw new Error('Research response exceeds limit');
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function procedureFrom(html) {
  const text = plain(html);
  const emails = [...new Set([...html.matchAll(/href="mailto:([^"]+)"/gi)].map(match => emailAddress(match[1])).filter(Boolean))];
  const days = [...html.matchAll(/<time datetime="P([1-9]\d?)D">\1 days?<\/time>/gi)];
  const features = {
    deletion: /personal data deletion|deletion of your personal data/i.test(text),
    publishedEmail: emails.length === 1 && /email (?:our|the) privacy team/i.test(text),
    portal: /sign in to (?:the|your) authenticated account portal/i.test(text),
    identity: /must (?:pass|complete) identity verification before/i.test(text),
    form: /(?:submit|complete|fill out) (?:the|our) (?:privacy |deletion )?(?:web )?form/i.test(text),
    manual: /contact support (?:directly )?for instructions/i.test(text),
    accountName: /include your account name/i.test(text),
    registeredAddress: /from the address registered to the account/i.test(text)
  };
  const mechanisms = ['portal', 'identity', 'form', 'manual'].filter(name => features[name])
    .map(name => name === 'identity' ? 'verification' : name);
  if (features.publishedEmail) mechanisms.push('email');
  return {
    features,
    choice: features.deletion && mechanisms.length === 1 ? mechanisms[0] : 'unknown',
    email: emails.length === 1 ? emails[0] : null,
    days: days.length === 1 ? Number(days[0][1]) : null,
    consequences: [...html.matchAll(/<p class="consequence">([^<]{1,300})<\/p>/gi)].map(match => match[1]),
    instructions: text.slice(0, 1400)
  };
}

export function decisionRunner({ classifier, guard, owner, signal, now, record }) {
  const cache = new Map();
  return async (state, criteria, instructions, fallback) => {
    signal?.throwIfAborted();
    if (guard.stopped()) throw new Error('Work stopped before research decision');
    const key = stableId(JSON.stringify([state, criteria, instructions]));
    if (cache.has(key)) return cache.get(key);
    let decision = { choice: fallback, confidence: null, source: 'local-rules' };
    const reserved = 2048;
    if (classifier && guard.connectorAvailable() && guard.reserve(owner, { inferences: 1, tokens: reserved })) {
      try {
        decision = await classifier.choose(state, criteria, instructions, { signal });
        const extra = decision.usage.inputTokens - reserved;
        if (extra > 0 && !guard.reserve(owner, { tokens: extra })) guard.pause('TypeSafe token estimate exceeded its limit');
        record?.(decision);
      } catch (error) {
        signal?.throwIfAborted();
        if ([401, 402, 403].includes(error.status)) guard.pause('TypeSafe connector authorization or prepaid credit unavailable');
        if (error.retryable) guard.deferConnector(now() + Math.max(60_000, error.retryAfterMs ?? 0));
      }
    }
    if (guard.stopped()) throw new Error('Work stopped during research decision');
    cache.set(key, decision);
    return decision;
  };
}

export async function investigateCompany({ companyId, baseUrl, actionToken, signal, choose, check = () => {} }) {
  const site = Object.hasOwn(companySites, companyId) && companySites[companyId];
  const base = URL.parse(baseUrl);
  if (!site || base?.protocol !== 'http:' || base.hostname !== '127.0.0.1' || !base.port || base.origin !== baseUrl) return null;
  const start = new URL(root + companyId + '/', base);
  check();
  const home = await retrieve(start, actionToken, signal);
  const ranked = [];
  for (const { link, label } of linksFrom(home, start, start)) {
    const fallback = /privacy|data rights/i.test(label) ? 'privacy' : /help|account/i.test(label) ? 'help' : 'unrelated';
    // The homepage is the controlled fictional site. Only bounded navigation labels leave the process.
    const decision = choose && await choose({ label }, linkCriteria,
      'Classify this fictional site navigation label by relevance to data deletion.', fallback);
    const relevance = Math.max(fallback === 'privacy' ? 2 : Number(fallback === 'help'),
      decision?.choice === 'privacy' ? 2 : Number(decision?.choice === 'help'));
    if (relevance) ranked.push({ link, relevance, source: decision?.source ?? 'local-rules' });
  }
  ranked.sort((a, b) => b.relevance - a.relevance);
  const sources = [`https://${site.domain}/`];
  let result;
  let source;
  for (const { link } of ranked.slice(0, 3)) {
    check();
    const html = await retrieve(link, actionToken, signal);
    const parsed = procedureFrom(html);
    const publicSource = `https://${site.domain}/${link.pathname.slice(start.pathname.length)}`;
    sources.push(publicSource);
    if (parsed.features.deletion && (!result || result.choice === 'unknown')) {
      result = parsed;
      source = publicSource;
    }
    if (result && result.choice !== 'unknown') break;
  }
  if (!result) return { company: site.name, mechanism: 'unknown', sources, classification: 'local-rules' };
  const decision = choose && await choose(result.features, procedureCriteria,
    'Classify the documented personal data deletion procedure. Choose unknown if evidence is conflicting or incomplete.', result.choice);
  const mechanism = !decision || (decision.choice === result.choice && (decision.confidence === null || decision.confidence >= 0.7))
    ? result.choice : 'unknown';
  return {
    company: site.name, mechanism, sources, source,
    instructions: result.instructions, destination: mechanism === 'email' ? result.email : null,
    identifiers: result.features.accountName && result.features.registeredAddress ? ['Alex Morgan', 'Registered sender address'] : [],
    consequences: result.consequences, processingDays: result.days,
    classification: decision?.source ?? 'local-rules',
    linkClassification: [...new Set(ranked.map(item => item.source))]
  };
}

export async function interpretReply(text, choose) {
  const message = String(text ?? '').slice(0, 3000);
  const features = {
    'unsubscribe-acknowledged': /received your unsubscribe request/i.test(message),
    'unsubscribe-completed': /(?:removed you from|unsubscribed you from) (?:our|the) mailing list/i.test(message),
    'privacy-acknowledged': /received your (?:personal data )?deletion request/i.test(message),
    processing: /(?:still processing|request is being processed)/i.test(message),
    'information-required': /(?:need additional information|provide (?:additional|more) information)/i.test(message),
    'identity-required': /(?:verify your identity|identity verification required)/i.test(message),
    rejected: /(?:we (?:denied|rejected)|unable to fulfill) your (?:personal data )?deletion request/i.test(message),
    'deletion-reported': /(?:completed deletion of|removed) the (?:simulated )?account.s (?:stored )?personal data/i.test(message)
  };
  const options = Object.keys(features).filter(key => features[key]);
  const fallback = options.length === 1 ? options[0] : options.length ? 'ambiguous' : 'unrelated';
  const decision = choose && await choose(features, responseCriteria,
    'Classify this response from the supplied local evidence flags. Conflicting or unclear responses should be escalated.', fallback);
  return {
    category: !decision || (decision.choice === fallback && (decision.confidence === null || decision.confidence >= 0.7)) ?
      fallback : 'ambiguous',
    source: decision?.source ?? 'local-rules',
    references: [...new Set(message.match(/\bGM-[A-F0-9]{20}\b/g) ?? [])],
    processingDays: Number(/\b(?:within|in) ([1-9]\d?) days?\b/i.exec(message)?.[1]) || null,
  };
}
