import { createHmac, timingSafeEqual } from 'node:crypto';
import { request } from 'node:http';
import { serveCompanySite } from './research.js';

export const ONE_CLICK = 'List-Unsubscribe=One-Click';
const COMPANY_PATH = '/internal/company/unsubscribe';
const PRIVACY_PATHS = Object.freeze({
  policy: '/internal/company/privacy/policy',
  submit: '/internal/company/privacy/delete',
  status: '/internal/company/privacy/status',
});
const ACTION_FIELDS = ['sessionId', 'generation', 'companyId', 'listKey', 'operationId', 'day'];
const PRIVACY_FIELDS = ['sessionId', 'generation', 'companyId', 'caseId', 'digest', 'day'];
const OPAQUE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const MAX_DAY = 3650;

const featured = [
  { id: 'peak-outfitters', name: 'Peak Outfitters', category: 'retail', description: 'Hiking and camping gear', history: 238, method: 'one-click' },
  { id: 'deal-planet', name: 'Deal Planet', category: 'retail', description: 'Daily deals marketplace', history: 302, method: 'one-click', ignoresSuppression: true },
  { id: 'the-daily-byte', name: 'The Daily Byte', category: 'technology', description: 'Independent technology news', history: 126, method: 'one-click', liked: true },
  { id: 'fittrack', name: 'FitTrack', category: 'software', description: 'Workout tracking app', history: 24, method: 'landing', dormant: true },
  { id: 'wander-club', name: 'Wander Club', category: 'travel', description: 'Hotel rewards membership', history: 67, method: 'one-click', rewards: true },
  { id: 'oakwood-bank', name: 'Oakwood Bank', category: 'finance', description: 'Checking and savings accounts', history: 45, method: 'none', protected: true },
  { id: 'suspicious-sender', name: 'Suspicious Sender', category: 'other', description: 'Unsolicited giveaway mail', history: 18, method: 'unsafe' },
  { id: 'studio-notes', name: 'Studio Notes', category: 'other', description: 'Neighborhood art classes', history: 19, method: 'mailto' },
  { id: 'mystery-deals', name: 'Mystery Deals', category: 'retail', description: 'Discount alerts from an unverified sender', history: 22, method: 'unverified' },
];

const directory = {
  retail: [
    ['Morrow & Loom', 'Bedding and bath retailer', 126],
    ['Cardinal Type', 'Screen-printed clothes', 74],
    ['Trailspun', 'Merino hiking apparel', 92],
    ['Little Lantern Books', 'Independent bookstore', 91, { liked: true }],
    ['Kindlewick', 'Hand-poured candles', 39],
    ['Linden Record Shop', 'Vinyl records and turntables', 64],
    ['Fieldnote Gear', 'Everyday bags and travel packs', 49],
    ['Sable & Stem', 'Seasonal flower delivery', 31],
    ['Boxcar Bikes', 'Bicycle shop and repair', 39],
    ['Nectar Studio', 'Ceramics and housewares', 37, { method: 'landing' }],
    ['Milltown Supply', 'Workwear and tools', 28],
    ['Roomtone', 'Headphones and audio equipment', 27],
    ['Bright Pollen', 'Gardening supplies', 71],
    ['Parchment Press', 'Stationery and notebooks', 59],
    ['Aster Kicks', 'Running shoes', 84],
    ['Gripline', 'Climbing gear', 56],
    ['Dawnwell', 'Skin care products', 43],
    ['Juniper Cat Co.', 'Cat food and accessories', 32],
    ['Fable Thread', 'Sewing patterns and fabric', 61],
    ['Paper Finch', 'Greeting cards and gifts', 54, { method: 'mailto' }],
  ],
  restaurant: [
    ['Salt Wharf', 'Seafood restaurant', 41],
    ['Biscuit Monday', 'Breakfast counter', 66],
    ['Goldfinch Coffee', 'Coffee roaster', 34],
    ['Mesa Sombra', 'Neighborhood taqueria', 21],
    ['Piazza Rosa', 'Pizza delivery', 38],
    ['Saffron Alley', 'Indian takeout', 29],
    ['Bento Orbit', 'Japanese lunch spot', 30],
    ['Nightjar Noodles', 'Ramen bar', 15, { method: 'no-header' }],
  ],
  software: [
    ['FormSprig', 'Online forms and surveys', 95],
    ['Dovetail Desk', 'Project planning app', 44],
    ['Invoice Lantern', 'Freelancer invoicing tool', 64],
    ['TempoCrate', 'Audio samples and music tools', 59],
    ['CloudFolio', 'Portfolio website builder', 66],
    ['Little Loop', 'Team scheduling app', 80],
    ['Focus Pantry', 'Habit and focus tracker', 23, { dormant: true }],
    ['Draft Harbor', 'Collaborative writing tool', 26, { method: 'landing' }],
  ],
  technology: [
    ['Stack Signal', 'Developer tools newsletter', 88, { liked: true }],
    ['The Browser Ledger', 'Web standards and browsers', 55],
    ['Packet Notes', 'Network engineering digest', 52],
    ['Silicon Orchard', 'Consumer hardware reviews', 39],
    ['Darkroom.dev', 'Creative coding tutorials', 30],
    ['Patchwork Weekly', 'Open-source release news', 32],
  ],
  travel: [
    ['Railrook', 'Train fares and timetables', 73],
    ['Ternstay', 'Independent hotels', 48],
    ['Marshlight Cabins', 'Cabin rentals', 37],
    ['Redeye Atlas', 'Flight deals newsletter', 31],
    ['Fjordline Ferries', 'Passenger ferry routes', 19],
    ['Wayfarer Mile', 'Travel photography and guides', 41, { liked: true }],
  ],
  finance: [
    ['Crownline Credit Union', 'Member banking', 21, { protected: true, method: 'none' }],
    ['Clearallow', 'Budget statements', 36, { protected: true, method: 'none' }],
    ['Mosaic Mutual', 'Insurance policy notices', 31, { protected: true, method: 'none' }],
    ['Ledger Letter', 'Personal finance newsletter', 21],
  ],
  jobs: [
    ['HireMap', 'Job search alerts', 76],
    ['Bridgework Talent', 'Recruiting agency', 45],
    ['LabPath', 'Science and engineering roles', 33],
    ['Shift Finch', 'Hourly job listings', 21],
  ],
  social: [
    ['Tabletop Town', 'Board-game community', 47],
    ['Afterbell', 'Local events and invitations', 20],
    ['Folkspeak', 'Neighborhood discussion board', 25, { method: 'landing' }],
    ['Marigold Circle', 'Community garden notices', 33, { liked: true }],
  ],
  other: [
    ['Soundwell Theatre', 'Community theatre announcements', 20],
    ['Civic Ink', 'Local arts and culture newsletter', 51],
    ['Raincheck Reads', 'Book club events', 38, { liked: true }],
    ['Open Door Museum', 'Museum membership updates', 23, { method: 'no-header' }],
  ],
};
const generated = Object.entries(directory).flatMap(([category, entries]) =>
  entries.map(([name, description, history, options]) => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
    name, description, category, history, method: 'one-click', ...options,
  })));

export const DEMO_COMPANIES = Object.freeze([...featured, ...generated].map(entry => {
  const domain = `${entry.id}.example`;
  const listId = `campaigns.${domain}`;
  return Object.freeze({ ...entry, domain, listId, listKey: `list:${domain}:${listId}` });
}));

const companiesById = new Map(DEMO_COMPANIES.map(company => [company.id, company]));

function cleanAction(values) {
  if (typeof values.sessionId !== 'string' || !OPAQUE_ID.test(values.sessionId) ||
      typeof values.operationId !== 'string' || !OPAQUE_ID.test(values.operationId) ||
      !/^(?:0|[1-9][0-9]{0,8})$/.test(values.generation) || !/^(?:0|[1-9][0-9]{0,3})$/.test(values.day) ||
      Number(values.day) > MAX_DAY) return null;
  const company = companiesById.get(values.companyId);
  if (company?.method !== 'one-click' || company.listKey !== values.listKey) return null;
  return { ...values, generation: Number(values.generation), day: Number(values.day) };
}

function signatureFor(actionToken, values, fields = ACTION_FIELDS, operation = 'unsubscribe') {
  const payload = [operation, ...fields.map(field => String(values[field]))];
  return createHmac('sha256', actionToken).update(JSON.stringify(payload)).digest();
}

function signatureMatches(provided, expected) {
  return SHA256.test(provided ?? '') && timingSafeEqual(Buffer.from(provided, 'hex'), expected);
}

async function hasOneClickBody(req) {
  if (req.headers['content-type'] !== 'application/x-www-form-urlencoded' ||
      req.headers['content-length'] !== String(Buffer.byteLength(ONE_CLICK))) return false;
  let body = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    body += chunk;
    if (body.length > ONE_CLICK.length) return false;
  }
  return body === ONE_CLICK;
}

function reply(res, code, status, data) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify({ status, data }));
}

function cleanPrivacyOperation(operation, values) {
  if (!Object.hasOwn(PRIVACY_PATHS, operation) ||
      typeof values.sessionId !== 'string' || !OPAQUE_ID.test(values.sessionId) ||
      typeof values.caseId !== 'string' || !OPAQUE_ID.test(values.caseId) ||
      !/^(?:0|[1-9][0-9]{0,8})$/.test(values.generation) || !/^(?:0|[1-9][0-9]{0,3})$/.test(values.day) ||
      Number(values.day) > MAX_DAY || !['fittrack', 'wander-club'].includes(values.companyId) ||
      (operation === 'policy' ? values.digest !== '-' : !SHA256.test(values.digest ?? ''))) return null;
  return { ...values, operation, generation: Number(values.generation), day: Number(values.day) };
}

async function readJson(stream, limit = 8192) {
  let body = '';
  stream.setEncoding('utf8');
  for await (const chunk of stream) {
    body += chunk;
    if (Buffer.byteLength(body) > limit) throw new Error('Simulated company message exceeds its limit');
  }
  return JSON.parse(body);
}

async function privacyRoute(req, res, url, actionToken, managePrivacy) {
  const operation = Object.keys(PRIVACY_PATHS).find(key => PRIVACY_PATHS[key] === url.pathname);
  if (!operation || typeof managePrivacy !== 'function') return reply(res, 404, 'not-found');
  if (req.method !== (operation === 'submit' ? 'POST' : 'GET')) return reply(res, 405, 'method-not-allowed');
  const action = cleanPrivacyOperation(operation, Object.fromEntries(PRIVACY_FIELDS.map(field => [field, url.searchParams.get(field)])));
  const provided = url.searchParams.get('signature');
  if (!action || !signatureMatches(provided, signatureFor(actionToken, action, PRIVACY_FIELDS, operation))) {
    return reply(res, 403, 'invalid-action');
  }
  if (operation === 'submit') {
    if (req.headers['content-type'] !== 'application/json') return reply(res, 422, 'invalid-payload');
    try {
      action.payload = await readJson(req);
    } catch {
      return reply(res, 422, 'invalid-payload');
    }
  }
  const result = await managePrivacy(action);
  if (['policy', 'received', 'pending', 'reported-complete'].includes(result?.status)) {
    return reply(res, 200, result.status, result.data);
  }
  return reply(res, 409, 'unavailable');
}

export function createCompanyHandler({ actionToken, recordUnsubscribe, managePrivacy, businessInbox }) {
  if (!actionToken || typeof recordUnsubscribe !== 'function') throw new TypeError('Company action configuration is incomplete');
  return async (req, res) => {
    try {
      const url = URL.parse(req.url, 'http://127.0.0.1');
      if (!url) return reply(res, 404, 'not-found');
      if (serveCompanySite(req, res, url, actionToken, businessInbox)) return;
      if (url.pathname !== COMPANY_PATH) return await privacyRoute(req, res, url, actionToken, managePrivacy);
      if (req.method !== 'POST') return reply(res, 405, 'method-not-allowed');
      const provided = url.searchParams.get('signature');
      const action = cleanAction(Object.fromEntries(ACTION_FIELDS.map(field => [field, url.searchParams.get(field)])));
      if (!action || !signatureMatches(provided, signatureFor(actionToken, action))) {
        return reply(res, 403, 'invalid-action');
      }
      if (!await hasOneClickBody(req)) return reply(res, 422, 'invalid-one-click-form');
      const { status } = await recordUnsubscribe(action);
      if (status === 'acknowledged' || status === 'already-unsubscribed') return reply(res, 200, status);
      if (status === 'inactive-session' || status === 'operation-conflict') return reply(res, 409, status);
      return reply(res, 500, 'state-unconfirmed');
    } catch {
      if (!res.headersSent) reply(res, 500, 'state-unconfirmed');
    }
  };
}

function loopbackOrigin(baseUrl) {
  const base = URL.parse(baseUrl ?? '');
  if (base?.protocol !== 'http:' || base.hostname !== '127.0.0.1' || !base.port ||
      base.pathname !== '/' || base.username || base.password || base.search || base.hash) return null;
  return base;
}

export function companyActionUrl(baseUrl, actionToken, values) {
  const base = loopbackOrigin(baseUrl);
  if (!base || !actionToken) return null;
  const action = cleanAction(values);
  if (!action) return null;
  const url = new URL(COMPANY_PATH, base);
  for (const field of ACTION_FIELDS) url.searchParams.set(field, String(action[field]));
  url.searchParams.set('signature', signatureFor(actionToken, action).toString('hex'));
  return url;
}

export async function requestPrivacyOperation({ baseUrl, actionToken, operation, payload, signal, ...values }) {
  const base = loopbackOrigin(baseUrl);
  const action = cleanPrivacyOperation(operation, values);
  const unavailable = { status: 'unavailable' };
  if (!base || !actionToken || !action) return unavailable;
  const url = new URL(PRIVACY_PATHS[operation], base);
  for (const field of PRIVACY_FIELDS) url.searchParams.set(field, String(action[field]));
  url.searchParams.set('signature', signatureFor(actionToken, action, PRIVACY_FIELDS, operation).toString('hex'));
  const body = operation === 'submit' ? JSON.stringify(payload) : undefined;
  const deadline = AbortSignal.timeout(4000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  return new Promise(resolve => {
    const outgoing = request(url, {
      method: body ? 'POST' : 'GET', signal: requestSignal, agent: false,
      headers: body && { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
    }, async incoming => {
      try {
        const response = await readJson(incoming);
        resolve(incoming.statusCode === 200 ? response : unavailable);
      } catch {
        resolve(unavailable);
      }
    });
    outgoing.on('error', () => resolve(unavailable));
    outgoing.end(body);
  });
}

export async function requestCompanyAction(url, { signal } = {}) {
  if (!(url instanceof URL) || url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port ||
      url.pathname !== COMPANY_PATH || url.username || url.password || url.hash) {
    return { status: 'needs_review', reason: 'Simulated company endpoint is unavailable' };
  }
  const deadline = AbortSignal.timeout(4000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const unknown = { status: 'unknown', reason: 'Simulated company did not confirm the unsubscribe outcome' };
  return new Promise(resolve => {
    const outgoing = request(url, {
      method: 'POST', signal: requestSignal, agent: false,
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(ONE_CLICK) },
    }, async incoming => {
      let body = '';
      try {
        incoming.setEncoding('utf8');
        for await (const chunk of incoming) {
          body += chunk;
          if (body.length > 256) return resolve(unknown);
        }
        const { status } = JSON.parse(body);
        if (incoming.statusCode === 200 && (status === 'acknowledged' || status === 'already-unsubscribed')) {
          return resolve({ status: 'completed', acknowledgement: status, reason: 'Simulated company confirmed the one-click unsubscribe' });
        }
        if (incoming.statusCode >= 400 && incoming.statusCode < 500) {
          return resolve({ status: 'needs_review', reason: 'Simulated company action could not be authorized' });
        }
      } catch {
        return resolve(unknown);
      }
      return resolve(unknown);
    });
    outgoing.on('error', () => resolve(unknown));
    outgoing.end(ONE_CLICK);
  });
}
