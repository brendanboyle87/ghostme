import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preferenceDefaults } from './store.js';
import { openGuard, deploymentExpiration, defaultFlyUsageLimit, maximumFlyUsageLimit, liveOwnerId } from './guard.js';
import { createCompanyHandler } from './companies.js';
import { createGmailOwner } from './gmail-owner.js';
import { TypeSafeClassifier } from './classifier.js';
import { createAgent } from './agent.js';
import { AgentMailProvider, emailAddress } from './agentmail.js';
import { createLiveRuntime } from './live.js';
import { createSpriteHold } from './sprite-hold.js';

const staticRoot = new URL('../public/', import.meta.url);
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/views.js', ['views.js', 'text/javascript; charset=utf-8']]
]);
const applicationRoutes = new Set(['/app', '/app/activity', '/app/needs-you', '/app/subscriptions', '/app/privacy-cases', '/app/settings']);
const digest = value => createHash('sha256').update(value).digest();

function integer(value, fallback, lower, upper) {
  const result = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(result) || result < lower || result > upper) {
    throw new Error('Invalid numerical configuration');
  }
  return result;
}

export function readConfig(env = process.env) {
  const deployed = env.GHOSTME_SPRITE === '1';
  const publicDemo = env.GHOSTME_PUBLIC_DEMO === '1';
  const endpoint = env.GHOSTME_TYPESAFE_ENDPOINT ?? '';
  const mailEndpoint = env.GHOSTME_AGENTMAIL_ENDPOINT ?? '';
  const userInbox = env.GHOSTME_AGENTMAIL_USER_INBOX ?? '';
  const businessInbox = env.GHOSTME_AGENTMAIL_BUSINESS_INBOX ?? '';
  const password = env.GHOSTME_PASSWORD ?? '';
  const launchUnsubscribeInbox = env.GHOSTME_AGENTMAIL_AUTO_UNSUBSCRIBE_INBOX ?? '';
  const date = env.DEPLOYMENT_EXPIRES_AT ?? (deployed ? deploymentExpiration : null);
  const expiresAt = date ? Date.parse(date) : Infinity;
  const flyLimit = Number(env.FLY_ESTIMATED_USAGE_LIMIT_USD ?? defaultFlyUsageLimit);
  if ((date && !Number.isFinite(expiresAt)) || !Number.isFinite(flyLimit) || flyLimit <= 0 || flyLimit > maximumFlyUsageLimit) {
    throw new Error('Invalid expiration or Fly spending cutoff');
  }
  if (endpoint && (!deployed || !Number.isFinite(expiresAt))) throw new Error('Use the live connector from an expiring Sprite');
  if (deployed && (password.length < 24 || !Number.isFinite(expiresAt))) {
    throw new Error('Private Sprite deployments require an access password and expiration');
  }
  if (mailEndpoint && (!deployed || publicDemo || emailAddress(userInbox) !== userInbox ||
      emailAddress(businessInbox) !== businessInbox || userInbox === businessInbox)) {
    throw new Error('AgentMail requires an expiring private Sprite and two distinct inboxes');
  }
  if (launchUnsubscribeInbox && (publicDemo || !password || launchUnsubscribeInbox !== userInbox || emailAddress(userInbox) !== userInbox)) {
    throw new Error('Automatic unsubscribe must match the private AgentMail user inbox');
  }
  const origins = new Set();
  if (env.GHOSTME_ORIGIN) {
    const origin = new URL(env.GHOSTME_ORIGIN);
    if (origin.protocol !== 'https:' || origin.origin !== env.GHOSTME_ORIGIN) throw new Error('Expected an HTTPS origin');
    origins.add(origin.origin);
  }
  if (publicDemo && (!deployed || !origins.size)) throw new Error('A public demo requires an explicit hosted origin');
  const runtimeDir = deployed ? (env.GHOSTME_RUNTIME_DIR ?? join(homedir(), 'ghostme-runtime')) : null;
  return {
    deployed, publicDemo, endpoint, mailEndpoint, userInbox, businessInbox, launchUnsubscribeInbox, password, origins, expiresAt, flyLimit, runtimeDir,
    port: integer(env.PORT, deployed ? 8080 : 3000, 0, 65535),
    dataDir: env.GHOSTME_DATA_DIR ?? (runtimeDir ?? fileURLToPath(new URL('../.ghostme/', import.meta.url)))
  };
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function jsonBody(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Expected an application/json body');
  }
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 4096) throw new RequestError(413, 'Request is too large');
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new RequestError(400, 'Invalid JSON body');
  }
}

function preferenceValue(kind, value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized.length > 254) return null;
  const address = normalized.split('@');
  const domain = address.at(-1);
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain)) return null;
  if (kind === 'domain' && address.length === 1) return normalized;
  if (kind === 'sender' && address.length === 2 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(address[0])) return normalized;
  return null;
}

export async function startApp({ config = readConfig(), hold, now = Date.now, followupMs, playbackIntervalMs,
  ownerEnv = process.env, mailProvider, oneClick } = {}) {
  const classifier = config.endpoint ? new TypeSafeClassifier({ endpoint: config.endpoint }) : null;
  const guard = openGuard(join(config.dataDir, 'guard.sqlite'), config.runtimeDir ?
    { now, expiresAt: config.expiresAt, flyLimit: config.flyLimit, runtimeDir: config.runtimeDir, followupMs, playbackIntervalMs } :
    { now, expiresAt: config.expiresAt, flyLimit: config.flyLimit, followupMs, playbackIntervalMs });
  guard.stopped();

  const auth = config.password ? digest(`Basic ${Buffer.from(`ghostme:${config.password}`).toString('base64')}`) : null;
  const provider = mailProvider ?? (config.mailEndpoint ? new AgentMailProvider({ endpoint: config.mailEndpoint }) : null);
  const live = provider && auth && !config.publicDemo ? createLiveRuntime({
    dataDir: config.dataDir, provider, userInbox: config.userInbox, businessInbox: config.businessInbox, guard, now, oneClick
  }) : null;
  const gmailOwner = auth ? createGmailOwner({ env: ownerEnv, now, guard, dataDir: config.dataDir }) : null;
  const actionToken = randomBytes(32).toString('base64url');
  const tickToken = randomBytes(32).toString('base64url');
  if (config.runtimeDir) {
    mkdirSync(config.runtimeDir, { recursive: true, mode: 0o700 });
    writeFileSync(join(config.runtimeDir, 'tick.secret'), tickToken, { mode: 0o600 });
  }
  let agent;
  const companyServer = createServer(createCompanyHandler({
    actionToken,
    recordUnsubscribe: event => agent.unsubscribe(event),
    managePrivacy: event => agent.companyPrivacy(event)
  }));
  await listen(companyServer, 0, '127.0.0.1');
  const liveCompanyServer = live && createServer(createCompanyHandler({
    actionToken, recordUnsubscribe: () => ({ status: 'inactive-session' }), businessInbox: live.businessInbox
  }));
  if (liveCompanyServer) await listen(liveCompanyServer, 0, '127.0.0.1');
  agent = createAgent({
    guard, dataDir: join(config.dataDir, 'sessions'), classifier, live, deployed: config.deployed, now,
    companies: { actionToken, liveBaseUrl: liveCompanyServer && `http://127.0.0.1:${liveCompanyServer.address().port}`, baseUrl: `http://127.0.0.1:${companyServer.address().port}` },
    hold: hold ?? (config.deployed ? createSpriteHold() : null),
    onError: error => console.error(`GhostMe worker: ${error.name}`)
  });

  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
    const json = (status, payload) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(payload));
    };

    try {
      const host = request.headers.host ?? '';
      const isLocal = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host);
      if (!isLocal && !config.origins.has(`https://${host}`)) throw new RequestError(403, 'Host is unavailable');
      const path = new URL(request.url, 'http://localhost').pathname;
      if (path === '/internal/tick' && request.method === 'POST') {
        if (!isLocal || request.socket.remoteAddress !== '127.0.0.1' ||
            !timingSafeEqual(digest(request.headers['x-ghostme-tick'] ?? ''), digest(tickToken))) {
          throw new RequestError(404, 'Page unavailable');
        }
        if (!guard.stopped()) await agent.tick();
        return json(200, { ...guard.snapshot(), nextDue: guard.nextDue() });
      }

      const authorized = auth !== null && timingSafeEqual(digest(request.headers.authorization ?? ''), auth);
      const ownerDiagnostics = authorized && (!config.publicDemo || isLocal);
      if (auth && !config.publicDemo && !authorized) {
        response.setHeader('WWW-Authenticate', 'Basic realm="GhostMe", charset="UTF-8"');
        throw new RequestError(401, 'Private GhostMe dashboard');
      }
      const gate = { state: guard.snapshot().state };
      if (gate.state === 'expired') {
        if (request.method === 'GET' && path === '/api/status') return json(410, { gate });
        throw new RequestError(410, 'This demo is no longer available');
      }
      if (request.method === 'GET' && path === '/api/owner/diagnostics' && ownerDiagnostics) {
        return json(200, { guard: guard.snapshot(), deployed: config.deployed,
          connector: !classifier ? 'Not configured' : guard.connectorAvailable() ? 'Configured' : 'Temporarily cooling down',
          expiresAt: Number.isFinite(config.expiresAt) ? config.expiresAt : null });
      }
      const origin = request.headers.origin;
      const originAllowed = (isLocal && origin === `http://${host}`) || (origin === `https://${host}` && config.origins.has(origin));
      if (path.startsWith('/api/owner/agentmail')) {
        if (!ownerDiagnostics || config.publicDemo) throw new RequestError(404, 'Page unavailable');
        if (request.method === 'GET' && path === '/api/owner/agentmail') {
          if (!live) return json(200, { configured: false });
          const owner = guard.visit(liveOwnerId);
          const store = owner && agent.storeFor(owner);
          const history = store?.snapshot();
          return json(200, { ...live.status(store), activated: Boolean(owner), day: owner?.day ?? 0,
            paused: Boolean(owner?.agent_paused), phase: owner ? agent.phaseFor(owner) : 'idle', nextDue: owner?.due || null, cases: owner ? agent.casesFor(owner).list() : [],
            historyCount: history?.mailCount ?? 0, events: (history?.events ?? []).filter(event =>
              ['classifier', 'discovery', 'privacy', 'unsubscribe', 'review'].includes(event.kind)).slice(0, 12) });
        }
        if (!live || request.method !== 'POST' || path !== '/api/owner/agentmail' || !originAllowed ||
            request.headers['sec-fetch-site'] === 'cross-site') throw new RequestError(404, 'Page unavailable');
        if (gate.state !== 'active') throw new RequestError(409, 'GhostMe is temporarily paused');
        const body = await jsonBody(request);
        const activating = ['activate', 'activate-with-preferences'].includes(body?.action);
        let owner = guard.visit(liveOwnerId);
        if (!owner && (!activating || !guard.enableLiveOwner())) throw new RequestError(409, 'Activate the private mailbox first');
        owner = guard.visit(liveOwnerId);
        if (body.action === 'pause' || body.action === 'resume') {
          if (!guard.changeAgentPause(liveOwnerId, body.action === 'pause')) throw new RequestError(409, 'Agent state could not change');
          if (body.action === 'pause') return json(202, { saved: true });
        } else if (body.action === 'live-autonomous' || body.action === 'activate-with-preferences') {
          const enabled = activating ? true : body.enabled;
          if (typeof enabled !== 'boolean') throw new RequestError(400, 'Invalid automatic unsubscribe setting');
          if (enabled && owner.agent_paused) throw new RequestError(409, 'The private worker is paused');
          live.setAutonomous(agent.storeFor(owner), enabled);
          if (!enabled) return json(202, { saved: true });
        } else if (body.action === 'live-category-preference') {
          if (!Object.hasOwn(preferenceDefaults, body.category) || !['keep', 'review', 'remove'].includes(body.preference)) {
            throw new RequestError(400, 'Invalid category preference');
          }
          agent.storeFor(owner).setRule('category', body.category, body.preference);
        } else if (body.action === 'approve' || body.action === 'decline') {
          const caseStore = agent.casesFor(owner);
          const id = typeof body.id === 'string' ? body.id : '';
          const accepted = body.action === 'approve' ? caseStore.approve(id, body.digest).status === 'approved' : caseStore.decline(id, body.digest);
          if (!accepted) throw new RequestError(409, 'This exact request is unavailable');
        } else if (body.action === 'unsubscribe' || body.action === 'revoke-unsubscribe') {
          const allow = body.action === 'unsubscribe';
          if (allow && owner.agent_paused) throw new RequestError(409, 'The private worker is paused');
          if (!live.unsubscribePreference(body.id, body.destination, body.digest, allow)) {
            throw new RequestError(409, 'The message or email instructions no longer match the reviewed action');
          }
          if (!allow) return json(202, { saved: true });
        } else if (body.action === 'check-email-unsubscribe') {
          if (owner.agent_paused || !live.checkEmailUnsubscribe(body.id)) {
            throw new RequestError(409, 'This email unsubscribe cannot be checked right now');
          }
        } else if (['verify-one-click', 'approve-one-click', 'revoke-one-click'].includes(body.action)) {
          const revoking = body.action === 'revoke-one-click';
          if (owner.agent_paused && !revoking) throw new RequestError(409, 'The private worker is paused');
          if (!live.oneClickDecision(body.id, body.action, body.digest)) {
            throw new RequestError(409, 'This one-click request is unavailable or has changed');
          }
          if (revoking) return json(202, { saved: true });
        } else if (!['activate', 'poll', 'advance'].includes(body.action)) {
          throw new RequestError(400, 'Unknown AgentMail control');
        }
        const days = body.action === 'advance' ? 7 : 0;
        const scanning = activating || body.action === 'poll';
        if (scanning) {
          if (owner.agent_paused) throw new RequestError(409, 'The private worker is paused');
          live.requestScan();
        }
        const earliest = scanning ? live.nextPoll() : now();
        if (days && !guard.requestLiveCycle({ days, earliest })) throw new RequestError(409, 'The controlled clock is paused or has reached its limit');
        if (!days) guard.requestLiveCycle({ earliest });
        void agent.tick();
        return json(202, { saved: true });
      }
      const cookie = /(?:^|;\s*)ghostme=([a-zA-Z0-9_-]{32})(?=;|$)/.exec(request.headers.cookie ?? '')?.[1];
      const visit = guard.visit(cookie);
      if (config.publicDemo && !isLocal && !guard.allowPublicRequest(visit?.id)) {
        throw new RequestError(429, 'The demo is temporarily rate limited');
      }
      if (gmailOwner && (!config.publicDemo || isLocal) && await gmailOwner.handle(request, response, {
        path, readJson: jsonBody, json, authorized, originAllowed
      })) return;
      if (request.method === 'GET' && (assets.has(path) || applicationRoutes.has(path))) {
        const [filename, mime] = assets.get(applicationRoutes.has(path) ? '/' : path);
        const content = readFileSync(new URL(filename, staticRoot));
        response.writeHead(200, { 'Content-Type': mime });
        return response.end(content);
      }
      if (request.method === 'GET' && path === '/favicon.ico') return response.writeHead(204).end();
      if (request.method === 'GET' && path === '/api/status') {
        if (!visit) return json(200, { activated: false, gate });
        const data = agent.storeFor(visit).snapshot();
        delete data.spentUnits;
        delete data.stopped;
        const liveDecisions = data.profiles.filter(profile => profile.decision.source === 'typesafe-sprites-connector');
        return json(200, {
          ...data, gate, day: visit.day, nextDue: [visit.due, visit.followup].filter(value => value > 0).sort()[0] ?? null,
          activated: true, provider: 'synthetic', bodiesAccessed: 0,
          classifier: liveDecisions.length ? 'TypeSafeAI via Sprites' : 'Synthetic rules',
          liveDecisions: liveDecisions.length, liveConfigured: Boolean(classifier),
          workspace: { name: 'Alex Morgan', label: 'Synthetic workspace', simulation: true, ownerDiagnostics, liveMail: Boolean(live && ownerDiagnostics) },
          playback: guard.playback(visit.id), agentPhase: agent.phaseFor(visit),
          cases: agent.casesFor(visit).list()
        });
      }
      if (request.method !== 'POST' || !path.startsWith('/api/')) throw new RequestError(404, 'Page unavailable');
      if (request.headers['sec-fetch-site'] === 'cross-site' ||
          (origin && !originAllowed)) {
        throw new RequestError(403, 'Cross-site changes are blocked');
      }
      if (gate.state !== 'active') throw new RequestError(409, 'GhostMe is temporarily paused');
      const body = await jsonBody(request);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new RequestError(400, 'Invalid request');
      if (path === '/api/activate') {
        if (body.authorize !== true) throw new RequestError(400, 'Approve the standing mission to activate');
        const id = visit?.id ?? guard.openVisit({ playback: body.playback === true });
        if (!id) throw new RequestError(429, 'The demo session limit has been reached');
        response.setHeader('Set-Cookie', `ghostme=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${isLocal ? '' : '; Secure'}`);
        void agent.tick();
        return json(202, { saved: true });
      }
      if (!visit) throw new RequestError(403, 'Activate the demo agent first');
      const { id } = visit;
      if (path === '/api/playback') {
        if (!['pause', 'resume'].includes(body.action)) throw new RequestError(400, 'Unknown playback control');
        if (!guard.changePlayback(id, body.action)) throw new RequestError(409, 'Playback is already in a different state');
        void agent.tick();
        return json(200, { saved: true });
      }
      if (path === '/api/timeline') {
        if (![1, 7, 30].includes(body.days)) throw new RequestError(400, 'Choose a supported time advance');
        if (!guard.advance(id, body.days)) throw new RequestError(429, 'Time advance limit reached');
        void agent.tick();
        return json(202, { saved: true });
      }
      if (path === '/api/reset') {
        if (body.confirm !== true) throw new RequestError(400, 'Confirm the synthetic reset');
        if (!guard.reset(id, { playback: body.playback === true })) throw new RequestError(429, 'The reset limit has been reached');
        agent.dispose(visit);
        void agent.tick();
        return json(202, { saved: true });
      }
      if (!guard.reserve(id, { requests: 1 })) throw new RequestError(429, 'The session request limit has been reached');
      const store = agent.storeFor(visit);
      if (path === '/api/decisions/defer') {
        const { kind, id: entity, defer } = body;
        const exists = typeof entity === 'string' && (kind === 'review' && store.actionStatus(entity) === 'review' ||
          kind === 'case' && agent.casesFor(visit).list().some(item => item.id === entity &&
            ['awaiting-approval', 'manual-intervention'].includes(item.status)));
        if (!exists || typeof defer !== 'boolean') throw new RequestError(409, 'This decision is unavailable');
        store.deferDecision(kind, entity, defer ? visit.day + 3 : null);
        return json(200, { saved: true });
      }
      if (path === '/api/agent') {
        if (!['pause', 'resume'].includes(body.action)) throw new RequestError(400, 'Unknown agent control');
        const paused = body.action === 'pause';
        if (!guard.changeAgentPause(id, paused)) throw new RequestError(409, 'The agent cannot change state now');
        store.record('preference', paused ? 'You paused the agent' : 'You resumed the agent', { authorization: 'Your decision' });
        if (!paused) guard.makeDue(id);
        void agent.tick();
        return json(200, { saved: true });
      }
      if (path === '/api/cases/keep') {
        const caseStore = agent.casesFor(visit);
        if (typeof body.id !== 'string' || !caseStore.keepAccount(body.id)) throw new RequestError(409, 'This account is not awaiting a decision');
        const item = caseStore.list().find(candidate => candidate.id === body.id);
        store.record('privacy', item.company + ' · You chose to keep the account', { caseId: item.id, company: item.company, status: 'kept', authorization: 'Your decision' });
        return json(200, { saved: true });
      }
      if (path === '/api/cases/approve' || path === '/api/cases/decline') {
        if (typeof body.id !== 'string' || !/^[a-f0-9]{64}$/.test(body.digest ?? '')) {
          throw new RequestError(400, 'Review the current request before deciding');
        }
        const caseStore = agent.casesFor(visit);
        const approved = path.endsWith('/approve');
        if (!(approved ? caseStore.approve(body.id, body.digest).status === 'approved' : caseStore.decline(body.id, body.digest))) {
          throw new RequestError(409, 'This request is no longer awaiting approval');
        }
        const item = caseStore.list().find(item => item.id === body.id);
        store.record('privacy', `${item.company} · ${approved ? 'You approved the deletion request' : 'You declined the deletion request'}`,
          { caseId: item.id, company: item.company, status: item.status, authorization: 'Your decision' });
        if (approved) {
          guard.makeDue(id);
          void agent.tick();
        }
        return json(202, { saved: true });
      }
      if (path === '/api/preferences') {
        if (typeof body.autonomous === 'boolean') {
          store.setAutonomous(body.autonomous);
        } else if (['category', 'list'].includes(body.kind)) {
          const key = body.kind === 'category' ? body.value : body.listId;
          const supported = body.kind === 'category' ? Object.hasOwn(preferenceDefaults, key) :
            typeof key === 'string' && /^[a-f0-9]{64}$/.test(key) && store.getProfile(key);
          if (!supported || !['keep', 'review', 'remove'].includes(body.preference)) throw new RequestError(400, 'Invalid preference');
          store.setRule(body.kind, key, body.preference);
        } else {
          const value = preferenceValue(body.kind, body.value);
          if (!value || typeof body.enabled !== 'boolean') throw new RequestError(400, 'Enter a valid sender or domain');
          store.setPreference(body.kind, value, body.enabled);
        }
        guard.makeDue(id);
        void agent.tick();
        return json(200, { saved: true });
      }
      if (path === '/api/review') {
        if (!/^[a-f0-9]{64}$/.test(body.id ?? '') || typeof body.allow !== 'boolean') throw new RequestError(400, 'Invalid review decision');
        if (!store.decide(body.id, body.allow)) throw new RequestError(409, 'This action cannot be changed');
        if (body.allow) {
          guard.makeDue(id);
          void agent.tick();
        }
        return json(200, { saved: true });
      }
      throw new RequestError(404, 'Page unavailable');
    } catch (error) {
      if (error instanceof RequestError) {
        if (!response.destroyed) json(error.status, { error: error.message });
      } else {
        console.error(`GhostMe request: ${error.name}`);
        if (!response.destroyed) json(500, { error: 'GhostMe could not complete the request' });
      }
    }
  });

  try {
    await listen(server, config.port, config.deployed ? '0.0.0.0' : '127.0.0.1');
  } catch (error) {
    await closeServer(companyServer);
    if (liveCompanyServer) await closeServer(liveCompanyServer);
    await agent.stop();
    live?.close();
    await gmailOwner?.close();
    guard.close();
    throw error;
  }
  let owner = live && guard.visit(liveOwnerId);
  if (live && config.launchUnsubscribeInbox === live.userInbox && !guard.stopped()) {
    if (!owner && guard.enableLiveOwner()) owner = guard.visit(liveOwnerId);
    if (owner) live.enableForLaunch(agent.storeFor(owner));
  }
  if (owner && !owner.agent_paused && !guard.stopped()) {
    live.requestScan();
    guard.requestLiveCycle({ earliest: live.nextPoll() });
  }
  void agent.tick();
  return {
    server, guard, agent,
    async close() {
      const ownerStopped = gmailOwner?.close();
      await closeServer(server);
      await agent.stop();
      await ownerStopped;
      await closeServer(companyServer);
      if (liveCompanyServer) await closeServer(liveCompanyServer);
      live?.close();
      guard.close();
    }
  };
}

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
}

function closeServer(server) {
  return new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  const app = await startApp();
  console.log(`GhostMe is running on port ${app.server.address().port}`);
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => void app.close());
}
