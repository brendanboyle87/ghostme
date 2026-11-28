import { devices, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readConfig, startApp } from '../src/server.js';
import { buildPanelFixtures } from '../src/email.js';

const seedCount = buildPanelFixtures().length;

async function runOnDisk(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'ghostme-browser-'));
  let app = await startApp({ config: readConfig({ PORT: '0', GHOSTME_DATA_DIR: dir }), ...options });
  const port = app.server.address().port;
  return {
    url: `http://127.0.0.1:${port}`,
    async restart() {
      await app.close();
      app = await startApp({ config: readConfig({ PORT: String(port), GHOSTME_DATA_DIR: dir }), ...options });
    },
    async close() {
      try { await app.close(); } finally { await rm(dir, { recursive: true, force: true }); }
    }
  };
}

test('Alex activates an ongoing mission, reviews exceptions and confirms a durable privacy case', async ({ page, browser }, t) => {
  const app = await runOnDisk(t);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(app.url);
    await expect(page.getByRole('heading', { name: 'Your digital life accumulates. GhostMe quietly cleans it up.' })).toBeVisible();
    await page.getByRole('button', { name: 'Activate demo agent' }).click();
    await expect(page.locator('#metric-scanned')).toHaveText(seedCount.toLocaleString('en-US'));
    await expect.poll(async () => Number(await page.locator('#metric-complete').textContent())).toBeGreaterThan(0);
    await expect(page.locator('#review-list').getByRole('heading', { name: 'Suspicious Sender' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve Suspicious Sender' })).toHaveCount(0);
    await expect(page.locator('#bodies')).toHaveText('0');

    await page.getByRole('button', { name: 'Always keep Suspicious Sender' }).click();
    await expect(page.locator('#review-list').getByRole('heading', { name: 'Suspicious Sender' })).toHaveCount(0);
    await page.getByText('Category preferences', { exact: true }).click();
    await page.getByRole('combobox', { name: 'Retail promotions' }).selectOption('keep');
    await expect(page.getByRole('combobox', { name: 'Retail promotions' })).toHaveValue('keep');
    await page.getByRole('button', { name: 'Advance 24 hours' }).click();
    await expect(page.locator('#timeline-day')).toHaveText('Day 1');

    const isolated = await browser.newContext();
    const stranger = await isolated.newPage();
    await stranger.goto(app.url);
    await expect(stranger.getByRole('button', { name: 'Activate demo agent' })).toBeVisible();
    await isolated.close();

    const fitTrack = page.locator('#case-list article', { has: page.getByRole('heading', { name: 'FitTrack' }) });
    await expect(fitTrack.getByText('Awaiting approval', { exact: true })).toBeVisible();
    await fitTrack.getByText('Review the deletion request', { exact: true }).click();
    await expect(fitTrack.getByText(/Simulated destination https:\/\/fittrack.example/)).toBeVisible();
    await fitTrack.getByRole('button', { name: 'Approve deletion request for FitTrack' }).click();
    await expect(fitTrack.getByText('Awaiting company response', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Advance 7 days' }).click();
    await expect(fitTrack.getByText('Company reported completion', { exact: true })).toBeVisible();
    await expect(page.locator('#case-list').getByRole('heading', { name: 'Wander Club' })).toBeVisible();

    const completed = await page.locator('#metric-complete').textContent();
    await app.restart();
    await page.reload();
    await expect(page.locator('#metric-complete')).toHaveText(completed);
    await expect(fitTrack.getByText('Company reported completion', { exact: true })).toBeVisible();
    await page.getByText('Category preferences', { exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Retail promotions' })).toHaveValue('keep');
    expect(errors).toEqual([]);
    if (process.env.GHOSTME_CAPTURE_SCREENSHOTS === '1') {
      await page.screenshot({ path: 'docs/ghostme-local.png', fullPage: false });
    }
  } finally {
    await app.close();
  }
});

test('a real local timer processes new work after the dashboard is closed', async ({ browser }, t) => {
  const app = await runOnDisk(t, { followupMs: 950 });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(app.url);
    await page.getByRole('button', { name: 'Activate demo agent' }).click();
    await expect(page.locator('#timeline-day')).toHaveText('Day 0');
    const cookie = (await context.cookies()).find(item => item.name === 'ghostme');
    await context.close();
    await expect.poll(async () => {
      const state = await fetch(app.url + '/api/status', { headers: { cookie: `ghostme=${cookie.value}` } }).then(r => r.json());
      return state.day === 1 && state.mailCount > seedCount;
    }).toBe(true);
  } finally {
    await app.close();
  }
});

test('mobile jump links focus the right section and review reasons describe the available decisions', async ({ browser }, t) => {
  const app = await runOnDisk(t);
  const context = await browser.newContext(devices['iPhone 13']);
  try {
    const page = await context.newPage();
    await page.goto(app.url);
    await page.getByRole('button', { name: 'Activate demo agent' }).tap();
    const nav = page.getByRole('navigation', { name: 'Dashboard sections' });
    for (const [name, destination] of Object.entries({
      Activity: 'activity-heading', Exceptions: 'review-heading', Subscriptions: 'subscriptions-heading',
      'Footprint & cases': 'cases-heading', Preferences: 'preferences-heading'
    })) {
      const link = nav.getByRole('link', { name, exact: true });
      await link.tap();
      await expect(page).toHaveURL(new RegExp(`#${destination}$`));
      await expect(link).toHaveAttribute('aria-current', 'location');
      const heading = page.locator(`#${destination}`);
      await expect(heading).toBeFocused();
      await expect.poll(() => heading.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        return bounds.top >= document.querySelector('.sections').getBoundingClientRect().bottom &&
          bounds.bottom <= innerHeight;
      })).toBe(true);
    }
    await page.reload();
    await expect(page.locator('#preferences-heading')).toBeFocused();

    await nav.getByRole('link', { name: 'Exceptions', exact: true }).tap();
    const unsafe = page.locator('#review-list article', { has: page.getByRole('heading', { name: 'Suspicious Sender' }) });
    await expect(unsafe.getByText('Safety check', { exact: true })).toBeVisible();
    await expect(unsafe.getByRole('button', { name: /Unsubscribe/i })).toHaveCount(0);
    await page.getByText('Why these need you', { exact: true }).tap();
    await expect(page.getByText('The sender or link could not be verified.', { exact: false })).toBeVisible();

    await nav.getByRole('link', { name: 'Subscriptions', exact: true }).tap();
    await page.getByText(/Manual opt-outs \(\d+\)/).tap();
    await expect(page.locator('#manual-list').getByRole('heading', { name: 'Studio Notes' })).toBeVisible();
    await expect(page.getByText('Reserved tokens', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Expires', { exact: true })).toHaveCount(0);
  } finally {
    await context.close();
    await app.close();
  }
});
