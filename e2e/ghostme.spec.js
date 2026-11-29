import { devices, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig, startApp } from '../src/server.js';
import { buildPanelFixtures } from '../src/email.js';

const seedCount = buildPanelFixtures().length;
const capture = process.env.GHOSTME_CAPTURE_SCREENSHOTS === '1';

async function runOnDisk({ env, ...options } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'ghostme-browser-'));
  let app = await startApp({ config: readConfig({ ...env, PORT: '0', GHOSTME_DATA_DIR: dir }), ...options });
  const port = app.server.address().port;
  return {
    url: 'http://127.0.0.1:' + port,
    async restart() {
      await app.close();
      app = await startApp({ config: readConfig({ ...env, PORT: String(port), GHOSTME_DATA_DIR: dir }), ...options });
    },
    async close() {
      try { await app.close(); } finally { await rm(dir, { recursive: true, force: true }); }
    }
  };
}

const nav = page => page.getByRole('navigation', { name: 'Workspace' });
const dialog = page => page.getByRole('dialog', { name: 'Record details' });
const day = page => page.getByTestId('demo-day');
const status = (origin, cookie) => fetch(origin + '/api/status', { headers: { cookie } }).then(response => response.json());

test('private AgentMail starts with category preferences and shows the automatic outcome', async ({ browser }) => {
  const user = 'user@agentmail.example';
  const password = 'fixture-owner-password';
  const message = {
    inbox_id: user, message_id: '<fixture@offers.example.com>', labels: ['received'], from: 'store@offers.example.com',
    timestamp: new Date(Date.now() - 60_000).toISOString(), subject: 'Sneakers on sale',
    authentication_results: { dkim: 'pass', dkim_domain: 'offers.example.com' },
    headers: { 'List-Unsubscribe': '<mailto:leave@offers.example.com>' }
  };
  const sent = [];
  const app = await runOnDisk({
    env: { GHOSTME_PASSWORD: password, GHOSTME_AGENTMAIL_USER_INBOX: user, GHOSTME_AGENTMAIL_BUSINESS_INBOX: 'business@agentmail.example' },
    mailProvider: {
      async listMessages({ inbox }) { return { messages: inbox === user ? [message] : [] }; },
      async getMessage() { return message; },
      async send({ to }) { sent.push(to); return { messageId: '<sent@example.com>', threadId: 'fixture-thread' }; }
    }
  });
  const context = await browser.newContext({ httpCredentials: { username: 'ghostme', password } });
  try {
    const page = await context.newPage();
    await page.goto(app.url);
    await page.getByRole('button', { name: 'Experience GhostMe' }).click();
    await nav(page).getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Start with automatic unsubscribe' }).click();
    await expect(page.getByRole('combobox', { name: 'AgentMail Retail promotions' })).toHaveValue('remove');
    await expect(page.getByText('Automatic opt-out under your category preference.')).toBeVisible();
    await nav(page).getByRole('link', { name: 'Activity', exact: true }).click();
    await expect(page.getByText('AgentMail accepted the email unsubscribe for sending')).toBeVisible();
    expect(sent).toEqual(['leave@offers.example.com']);
  } finally {
    await context.close();
    await app.close();
  }
});

test('the agent-first workspace handles routine work, decisions, privacy approval and replay', async ({ page, browser }) => {
  const app = await runOnDisk();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    if (capture) await page.setViewportSize({ width: 1280, height: 920 });
    await page.goto(app.url);
    await expect(page.getByRole('heading', { name: /Your digital life.*A little lighter/ })).toBeVisible();
    if (capture) await page.screenshot({ path: 'docs/ghostme-landing.png', fullPage: true });
    await page.getByRole('button', { name: 'Experience GhostMe' }).click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole('heading', { name: /I’ve handled 32 unwanted subscriptions/ })).toBeVisible();
    await page.getByRole('button', { name: 'Pause playback' }).click();
    await expect(page.getByText('Clock paused', { exact: true })).toBeVisible();

    await nav(page).getByRole('link', { name: 'Activity', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Unsubscribes', exact: true }).click();
    await page.getByRole('button', { name: /Peak Outfitters/ }).click();
    await expect(dialog(page).getByText('Authorization', { exact: true })).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Open subscription evidence' }).click();
    await expect(dialog(page).getByText('Historical volume', { exact: true })).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Close details' }).click();

    await nav(page).getByRole('link', { name: 'Needs You', exact: true }).click();
    await page.getByRole('button', { name: /Suspicious Sender/ }).click();
    await expect(dialog(page).getByText(/Safety check ·/)).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: 'Approve unsubscribe' })).toHaveCount(0);
    await dialog(page).getByRole('button', { name: 'Defer decision' }).click();
    await dialog(page).getByRole('button', { name: 'Close details' }).click();
    await expect(page.getByRole('heading', { name: 'Deferred decisions' })).toBeVisible();
    await page.getByRole('button', { name: 'Bring back' }).click();
    await page.getByRole('button', { name: /Suspicious Sender/ }).click();
    await dialog(page).getByRole('button', { name: 'Always keep' }).click();
    await dialog(page).getByRole('button', { name: 'Close details' }).click();
    await expect(page.getByRole('button', { name: /Suspicious Sender/ })).toHaveCount(0);
    await nav(page).getByRole('link', { name: 'Activity', exact: true }).click();
    await page.getByRole('button', { name: 'Decisions', exact: true }).click();
    await expect(page.getByRole('button', { name: /Suspicious Sender.*Preference set to keep/ })).toBeVisible();

    await nav(page).getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Pause agent' }).click();
    await expect(page.getByRole('button', { name: 'Resume agent' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume agent' }).click();
    await expect(page.getByText('Clock paused', { exact: true })).toBeVisible();
    await page.getByRole('combobox', { name: 'Retail promotions' }).selectOption('keep');
    await expect(page.getByRole('combobox', { name: 'Retail promotions' })).toHaveValue('keep');
    await expect(page.locator('#view').getByText('Gmail integration · Coming soon', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /Connect Gmail|owner diagnostics/ })).toHaveCount(0);

    await nav(page).getByRole('link', { name: 'Subscriptions', exact: true }).click();
    await page.getByRole('searchbox').pressSequentially('daily byte');
    const lists = page.getByRole('button', { name: /The Daily Byte/ });
    await expect(lists.first()).toBeVisible();
    await lists.first().click();
    await expect(dialog(page).getByText('Mailing list', { exact: true })).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Close details' }).click();

    const visitor = await browser.newContext();
    const stranger = await visitor.newPage();
    await stranger.goto(app.url + '/app/privacy-cases');
    await expect(stranger.getByRole('button', { name: 'Experience GhostMe' })).toBeVisible();
    await visitor.close();

    await nav(page).getByRole('link', { name: 'Privacy Cases', exact: true }).click();
    await page.getByRole('button', { name: 'Fast-forward' }).click();
    await expect(day(page)).toHaveText('Day 7 of 30');
    await page.getByRole('button', { name: /FitTrack/ }).click();
    await expect(dialog(page).getByText('privacy@fittrack.example', { exact: true })).toBeVisible();
    if (capture) await page.screenshot({ path: 'docs/ghostme-privacy-review.png' });
    await dialog(page).getByRole('button', { name: 'Approve exact request' }).click();
    await expect(dialog(page).getByText('Company acknowledged request', { exact: false }).first()).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Close details' }).click();
    await page.getByRole('button', { name: 'Fast-forward' }).click();
    await expect(day(page)).toHaveText('Day 14 of 30');
    await page.getByRole('button', { name: 'Resolved cases' }).click();
    await expect(page.getByRole('button', { name: /FitTrack.*Company reported completion/ })).toBeVisible();

    await app.restart();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Privacy Cases', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /FitTrack/ })).toBeVisible();
    await expect(page.getByText('Clock paused', { exact: true })).toBeVisible();
    await nav(page).getByRole('link', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Retail promotions' })).toHaveValue('keep');

    await page.getByRole('button', { name: 'Resume playback' }).click();
    await expect(page.getByText('Accelerated time', { exact: true })).toBeVisible();
    await page.getByText('Demo options', { exact: true }).click();
    await page.getByRole('button', { name: 'Advance 30 days' }).click();
    await expect(day(page)).toHaveText('Day 30 of 30');
    await nav(page).getByRole('link', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your demo summary' })).toBeVisible();
    expect(errors).toEqual([]);
    if (capture) await page.screenshot({ path: 'docs/ghostme-local.png' });
    page.once('dialog', prompt => prompt.accept());
    await page.getByRole('button', { name: 'Replay demo', exact: true }).first().click();
    await expect(day(page)).toHaveText('Day 0 of 30');
    await expect(page.getByText('Accelerated time', { exact: true })).toBeVisible();
  } finally {
    await app.close();
  }
});

test('automatic server playback continues with the browser closed and finishes without approving a request', async ({ browser }) => {
  const app = await runOnDisk({ playbackIntervalMs: 680 });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(app.url);
    await page.getByRole('button', { name: 'Experience GhostMe' }).click();
    await expect(day(page)).toBeVisible();
    const value = (await context.cookies()).find(item => item.name === 'ghostme').value;
    await context.close();
    const cookie = 'ghostme=' + value;
    await expect.poll(async () => (await status(app.url, cookie)).playback?.state, { timeout: 10_000 }).toBe('complete');
    const finished = await status(app.url, cookie);
    expect(finished.day).toBe(30);
    expect(finished.mailCount).toBeGreaterThan(seedCount);
    expect(finished.totals.complete).toBeGreaterThan(20);
    expect(finished.cases.find(item => item.company === 'FitTrack').status).toBe('awaiting-approval');
    expect(finished.nextDue).toBeNull();
    expect(finished.events.some(item => item.kind === 'monitoring')).toBe(true);
  } finally {
    await app.close();
  }
});

test('mobile navigation routes remain usable without horizontal scrolling', async ({ browser }) => {
  const app = await runOnDisk();
  const context = await browser.newContext(devices['iPhone 13']);
  try {
    const page = await context.newPage();
    await page.goto(app.url);
    await page.getByRole('button', { name: 'Experience GhostMe' }).tap();
    await expect(page.getByRole('heading', { name: /I’ve handled 32 unwanted subscriptions/ })).toBeVisible();
    if (capture) await page.screenshot({ path: 'docs/ghostme-mobile.png' });
    for (const [name, path] of Object.entries({ Activity: 'activity', 'Needs You': 'needs-you', Subscriptions: 'subscriptions', 'Privacy Cases': 'privacy-cases', Settings: 'settings' })) {
      await nav(page).getByRole('link', { name, exact: true }).tap();
      await expect(page).toHaveURL(new RegExp('/app/' + path + '$'));
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (capture && name === 'Needs You') await page.screenshot({ path: 'docs/ghostme-mobile-decisions.png' });
    }
    await page.reload();
    await expect(nav(page).getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page');
  } finally {
    await context.close();
    await app.close();
  }
});
