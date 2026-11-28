# GhostMe private review

GhostMe starts with Alex Morgan’s fictional inbox. Click **Experience GhostMe** to activate a predefined standing privacy mission. The workspace needs no email account or provider credential.

## Access

For a local review, run `npm ci` and `npm start` with Node.js 22.16 or newer, then open [localhost:3000](http://127.0.0.1:3000). A separate short-lived same-Wi‑Fi preview can be shared directly with the owner. Private Sprite review requires approval for one exact target, then authenticated port forwarding and owner access. [Deployment runbook](DEPLOYMENT.md)

[Landing page](ghostme-landing.png) · [Desktop Home](ghostme-local.png) · [Privacy request review](ghostme-privacy-review.png) · [Mobile Home](ghostme-mobile.png) · [Mobile Needs You](ghostme-mobile-decisions.png)

## Live walkthrough

Timing is approximate. Follow the days displayed in the toolbar and let playback advance automatically.

| Elapsed | Show |
| --- | --- |
| First 25 seconds | Click **Experience GhostMe**. Home shows the standing mission and the initial cleanup. In **Activity → Unsubscribes**, open a verified opt-out such as Peak Outfitters to see its reason and authorization. The local baseline scanned 3,849 messages and acknowledged 32 opt-outs. |
| Days 1–4, about 0:25–1:15 | In **Needs You**, open Suspicious Sender and choose **Always keep** if you want to demonstrate a durable decision. Open **Subscriptions** and search for The Daily Byte to inspect a preserved mailing list and its history. New mail is processed by the backend while you navigate. |
| Day 7, about 1:15 | Open FitTrack in **Privacy Cases** or **Needs You**. Read the evidence, source, destination, and information disclosure. Choose **Approve exact request** to send that particular draft to the simulated company. |
| Days 12–21, about 1:40–2:05 | Look for the company acknowledgment and the recorded timeline. An approval made on day 7 can reach **Company reported completion** at day 21. Wander Club stays open because closing it could affect rewards. Withhold FitTrack approval to see the demo finish with the request still pending. |
| Day 30, about 2:30 | Return to Home for the actual summary. Explore remaining decisions and resolved cases or choose **Replay demo** and confirm a fresh workspace. |

**Pause playback** holds the clock while preserving your decisions. **Pause agent** in Settings also holds the worker. Use **Fast-forward** or **Demo options** for manual review. A confirmed replay resets the demo generation and retains usage limits.

To regenerate the private recording, install Playwright Chromium and run `node scripts/record-demo.mjs`. The file is written to `output/playwright/ghostme-agent-demo.webm` and remains local.

## Evidence and release status

- The local browser journey covers dedicated routes, a protected unsubscribe destination, deferred and remembered preferences, pause and resume, fast-forward, exact case approval, company acknowledgment and completion, restart, replay, and isolated visitor state.
- The browser-closed playback test records new arrivals and a completed timeline. FitTrack stays pending when the user withholds approval, and the worker schedules no more automatic demo events. This verifies local backend progression. Hosted cold wakes and production scheduling still require a private Sprite test.
- Subscription discovery and case interactions used fictional metadata and controlled HTTP services. Fixture evaluation found 32 acknowledged opt-outs, zero protected-category false positives, six initial exceptions, and zero message bodies accessed.
See the latest review status for measured Jev and AgentMail results and pending release gates. [Status](../STATUS.md)

## Current private Sprite review

The deployed app is available through authenticated port forwarding. Use the exact approved Sprite with `sprite proxy -s ghostme 3001:8080`, then open `http://127.0.0.1:3001`. Use the account’s existing Sprite authorization and the application’s separate `ghostme` username and local review password. The password is in `.ghostme/lifecycle/deploy-password`. Close the proxy after review.

For a review of genuine email transport, use the private AgentMail workspace in Settings, then open its FitTrack entry under Privacy Cases. Keep the screenshot and recording audience limited to synthetic content and redacted live evidence. [Private AgentMail walkthrough](AGENTMAIL.md) · [Latest evidence](../STATUS.md)
