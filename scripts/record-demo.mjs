import { chromium } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { readConfig, startApp } from '../src/server.js';

const dataDir = await mkdtemp(join(tmpdir(), 'ghostme-recording-'));
const destination = resolve('output/playwright/ghostme-agent-demo.webm');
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

  const navigation = page.getByRole('navigation', { name: 'Workspace' });
  const drawer = page.getByRole('dialog', { name: 'Record details' });
  const visit = name => navigation.getByRole('link', { name, exact: true }).click();
  const dismiss = () => drawer.getByRole('button', { name: 'Close details' }).click();
  await caption('Local demonstration · Fictional inbox and companies', 4500);
  await page.getByRole('button', { name: 'Experience GhostMe' }).click();
  await page.getByRole('heading', { name: /I’ve handled .* unwanted subscriptions/ }).waitFor();
  await caption('One standing mission. GhostMe reads metadata and acts on verified opt-outs.', 8500);
  await visit('Activity');
  await page.getByRole('button', { name: 'Unsubscribes', exact: true }).click();
  await page.getByRole('button', { name: /Peak Outfitters/ }).click();
  await caption('This record shows why GhostMe acted and which authorization it used.', 7000);
  await dismiss();
  await visit('Needs You');
  await page.getByRole('button', { name: /Suspicious Sender/ }).click();
  await caption('An unsafe destination needs a decision. GhostMe leaves the link untouched.', 7000);
  await drawer.getByRole('button', { name: 'Always keep' }).click();
  await dismiss();
  await page.getByText('Day 1 of 30', { exact: true }).waitFor({ timeout: 35_000 });
  await visit('Activity');
  await page.getByRole('button', { name: 'All activity', exact: true }).click();
  await caption('The server advances the timeline and processes new messages while you explore.', 10500);
  await visit('Subscriptions');
  await page.getByRole('searchbox').fill('daily byte');
  await page.getByRole('button', { name: /The Daily Byte/ }).first().click();
  await caption('Mailing-list evidence makes existing preferences easy to inspect and correct.', 10000);
  await dismiss();
  await visit('Privacy Cases');
  await page.getByText('Day 4 of 30', { exact: true }).waitFor({ timeout: 40_000 });
  await caption('GhostMe can investigate possible forgotten accounts within the standing mission.', 18000);
  await page.getByRole('button', { name: /FitTrack/ }).click({ timeout: 35_000 });
  await caption('Inspect the proposed request and exactly what information it would share.', 8000);
  await drawer.getByRole('button', { name: 'Approve exact request' }).click();
  await drawer.getByText('Company acknowledged request', { exact: true }).first().waitFor();
  await caption('GhostMe sends the approved request to the controlled company service.', 8000);
  await dismiss();
  await visit('Needs You');
  await page.getByRole('button', { name: /Wander Club/ }).click();
  await caption('Wander Club could hold rewards. Its decision stays open while routine work continues.', 8000);
  await dismiss();
  await visit('Privacy Cases');
  await page.getByRole('button', { name: 'Resolved cases' }).click();
  await page.getByRole('button', { name: /FitTrack.*Company reported completion/ }).click({ timeout: 55_000 });
  await caption('FitTrack reports completion. GhostMe records the company’s claim and the approval history.', 8000);
  await dismiss();
  await visit('Home');
  await page.getByRole('heading', { name: 'Your demo summary' }).waitFor({ timeout: 55_000 });
  await page.reload();
  await page.getByRole('heading', { name: 'Your demo summary' }).waitFor();
  await caption('The 30-day run is complete. Its results and outstanding decisions are saved for exploration.', 7000);
  await context.close();
  await video.saveAs(destination);
  console.log(destination);
} finally {
  await browser?.close();
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
}
