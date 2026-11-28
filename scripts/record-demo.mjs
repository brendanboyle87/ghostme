import { chromium } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { readConfig, startApp } from '../src/server.js';

const dataDir = await mkdtemp(join(tmpdir(), 'ghostme-recording-'));
const destination = resolve('output/playwright/ghostme-demo-local.webm');
await mkdir(resolve('output/playwright'), { recursive: true });
const app = await startApp({ config: readConfig({ PORT: '0', GHOSTME_DATA_DIR: dataDir }) });
let browser;
try {
  browser = await chromium.launch();
  const viewport = { width: 1280, height: 920 };
  const context = await browser.newContext({ viewport, recordVideo: { dir: dataDir, size: viewport } });
  const page = await context.newPage();
  const video = page.video();
  await page.goto(`http://127.0.0.1:${app.server.address().port}`);

  async function caption(text, milliseconds) {
    await page.evaluate(message => {
      let element = document.getElementById('recording-caption');
      if (!element) {
        element = document.createElement('div');
        element.id = 'recording-caption';
        Object.assign(element.style, {
          position: 'fixed', bottom: '18px', left: '50%', transform: 'translateX(-50%)',
          padding: '11px 20px', maxWidth: '90vw', borderRadius: '9px', backgroundColor: '#2e2541',
          color: '#fff', font: '600 17px/1.4 system-ui', boxShadow: '0 5px 22px #0008',
          zIndex: '1000', pointerEvents: 'none', textAlign: 'center'
        });
        document.body.appendChild(element);
      }
      element.textContent = message;
    }, text);
    await wait(milliseconds);
  }

  await page.getByRole('button', { name: 'Activate demo agent' }).waitFor();
  await caption('GhostMe · Local Hacksgiving demo · Fictional inbox and companies', 9000);
  await caption('Alex delegates a standing privacy mission once.', 8500);
  await page.getByRole('button', { name: 'Activate demo agent' }).click();
  await page.waitForFunction(() => Number(document.querySelector('#metric-complete').textContent) > 0);
  await caption('GhostMe scans metadata and takes authorized actions without individual approvals.', 13000);
  await page.getByRole('link', { name: 'Subscriptions' }).click();
  await caption('Verified one-click requests receive actual HTTP acknowledgments from simulated companies.', 10500);
  await page.getByRole('heading', { name: 'Needs review', exact: true }).scrollIntoViewIfNeeded();
  const unsafe = page.getByRole('button', { name: 'Always keep Suspicious Sender' });
  await unsafe.scrollIntoViewIfNeeded();
  await caption('An unsafe sender goes to the exception center. GhostMe does not visit its URL.', 10500);
  await unsafe.click();
  await page.locator('#timeline-heading').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Advance 24 hours' }).click();
  await page.waitForFunction(() => document.querySelector('#timeline-day').textContent === 'Day 1');
  await caption('Advance the synthetic clock to introduce new messages. Existing preferences still apply.', 10500);

  const fitTrack = page.locator('#case-list article', { has: page.getByRole('heading', { name: 'FitTrack' }) });
  await fitTrack.getByText('Review the deletion request', { exact: true }).click();
  await fitTrack.getByRole('button', { name: 'Approve deletion request for FitTrack' }).scrollIntoViewIfNeeded();
  await caption('GhostMe researched a possible forgotten account. Alex reviews the exact destination and information shared.', 14000);
  await fitTrack.getByRole('button', { name: 'Approve deletion request for FitTrack' }).click();
  await fitTrack.getByText('Awaiting company response', { exact: true }).waitFor();
  await caption('GhostMe submits the approved draft over HTTP and tracks the simulated response.', 10000);
  await page.locator('#timeline-heading').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'Advance 7 days' }).click();
  await fitTrack.getByText('Company reported completion', { exact: true }).waitFor();
  await fitTrack.scrollIntoViewIfNeeded();
  await caption('FitTrack reports completion. Wander Club stays open so Alex can review its rewards.', 13500);
  await page.reload();
  await fitTrack.getByText('Company reported completion', { exact: true }).waitFor();
  await caption('Preferences, actions, and the finished case are durable. This recording uses local synthetic rules.', 14500);
  await context.close();
  await video.saveAs(destination);
  console.log(destination);
} finally {
  await browser?.close();
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
}
