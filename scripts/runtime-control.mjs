import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { usableObservation } from '../src/guard.js';

const directory = process.env.GHOSTME_RUNTIME_DIR ?? join(homedir(), 'ghostme-runtime');
const reasons = new Set([
  'expired', 'owner-emergency', 'billing-unverified', 'billing-plan-changed',
  'budget-limit', 'inventory-unverified', 'public-access-unapproved'
]);

async function store(name, value) {
  await mkdir(directory, { mode: 0o700, recursive: true });
  const stage = join(directory, `.${name}.${randomUUID()}`);
  await writeFile(stage, JSON.stringify(value) + '\n', { mode: 0o600, flag: 'wx' });
  await rename(stage, join(directory, name));
}

async function main() {
  const [command, argument] = process.argv.slice(2);
  if (command === 'observation') {
    if (!argument || argument.length > 2048) throw new Error('Missing billing observation');
    const value = JSON.parse(argument);
    if (!usableObservation(value, Date.now())) throw new Error('Billing observation is stale or invalid');
    const { observedAt, grossUsageUsd, remainingAllowanceUsd, plan, cycleEnd } = value;
    await store('billing.json', { observedAt, grossUsageUsd, remainingAllowanceUsd, plan, cycleEnd });
    console.log(JSON.stringify({ acknowledged: true }));
    return;
  }
  if (command === 'shutdown' && reasons.has(argument)) {
    let existing;
    try {
      existing = JSON.parse(await readFile(join(directory, 'shutdown.json'), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (!existing) await store('shutdown.json', { reason: argument, at: new Date().toISOString() });
    console.log(JSON.stringify({ acknowledged: true, alreadyStopped: Boolean(existing) }));
    return;
  }
  if (command === 'tick') {
    const token = (await readFile(join(directory, 'tick.secret'), 'utf8')).trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Runtime trigger is unavailable');
    const configuredPort = Number(process.env.PORT ?? 8080);
    if (!Number.isSafeInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) {
      throw new Error('Invalid runtime port');
    }
    const response = await fetch(`http://127.0.0.1:${configuredPort}/internal/tick`, {
      method: 'POST', headers: { 'X-GhostMe-Tick': token }, redirect: 'error',
      signal: AbortSignal.timeout(295_000)
    });
    if (!response.ok) throw new Error(`Runtime rejected the trigger (HTTP ${response.status})`);
    const { state, reason, nextDue } = await response.json();
    console.log(JSON.stringify({ acknowledged: true, state, reason, nextDue }));
    return;
  }
  throw new Error('Usage: node scripts/runtime-control.mjs observation|shutdown|tick');
}

main().catch(error => {
  console.error(`GhostMe runtime control: ${error instanceof SyntaxError ? 'Invalid JSON' : error.message}`);
  process.exitCode = 1;
});
