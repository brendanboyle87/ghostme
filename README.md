# GhostMe

**Unsubscribe. Delete. Disappear.**

GhostMe is an ongoing inbox and digital footprint agent. Give it a standing mission. It looks at mailbox metadata, acts on verified unwanted subscriptions, protects important mail, and asks about exceptions. Consequential actions such as sending a deletion request require separate approval.

![GhostMe Home after a 30-day synthetic run](docs/ghostme-local.png)

## Run the synthetic demo

Node.js 22.16 or newer is required. The demo needs no email account, provider key, or cloud resource.

```sh
npm ci
npm start
```

Open [localhost:3000](http://127.0.0.1:3000) and choose **Experience GhostMe**. Alex Morgan’s standing mission starts an isolated synthetic workspace. The backend advances 30 simulated days in about two and a half minutes. Browse Home, Activity, Needs You, Subscriptions, Privacy Cases, and Settings while the agent works. From day 7, open FitTrack to review and approve its exact deletion draft, then watch the case progress. The demo completes with outstanding decisions still available. [Private review and walkthrough](docs/PRIVATE_REVIEW.md)

Use `node --env-file-if-exists=.env src/server.js` to load private local configuration. For an undecorated run, the server listens on loopback. SQLite persists in the ignored `.ghostme/` directory. Each demo session gets its own expiring cookie and scoped database.

## How it works

```mermaid
flowchart LR
    E["Email provider"] --> O["Metadata and mailing-list profiles"]
    O --> C["Local rules or TypeSafeAI via the official Sprites Connector"]
    C --> P["Standing preferences and deterministic authorization"]
    P --> W["Leased worker"]
    W --> S["Controlled company HTTP service"]
    W --> D[("SQLite profiles, preferences, cases, and audit")]
    S --> D
    D --> UI["Activity, exceptions, and privacy cases"]
    B["Real UTC expiry and budget guard"] --> W
```

The synthetic provider contains 3,849 labeled historical messages from 73 fictional companies. An authenticated internal HTTP POST changes each simulated subscription. FitTrack returns a provider-reported deletion outcome. Wander Club is escalated because it may hold rewards. Production one-click validation remains separate from the simulated endpoints. The default demo completes 32 verified unsubscribes and surfaces six explicit review items. Lists without a supported automatic opt-out stay under **Manual opt-outs** in Subscriptions.

Gmail is marked **Coming soon**. The owner-only Gmail adapter requests `gmail.metadata` for a dedicated test mailbox. It uses local classification, an encrypted credential vault, and owner-only routes. Google metadata does not attest that the unsubscribe headers were covered by a verified DKIM signature, so Gmail-side network unsubscribe stays in review. See [Gmail setup](MANUAL_SETUP.md#optional-gmail-test-mailbox).

## Verify

```sh
npm run check
npm test
npx playwright install chromium
npm run test:e2e
node scripts/evaluate.mjs
node scripts/deploy-sprite.mjs package
```

The latest local baseline and any unresolved verification are recorded in [STATUS.md](STATUS.md). The browser journeys verify activation, persisted preferences, timeline controls, exact privacy approval, restart, replay, and mobile navigation. A separate journey closes the browser and verifies the backend completes the 30-day run with unapproved requests still pending. The evaluation reports fixture results separately from live inference.

## Fly.io deployment and emergency shutdown

Deployment uses one authenticated Sprite and the [official TypeSafeAI Connector](https://fly.io/sprites/jev/). Review [manual setup](MANUAL_SETUP.md), the [private deployment runbook](docs/DEPLOYMENT.md), and [native Codex automation setup](docs/AUTOMATIONS.md) before provisioning. Ask the owner to approve the actual billing preflight and the exact target. Use authenticated port forwarding for review. Public access requires a separate owner decision after reviewing the working Sprite.

The app stops accepting work at **December 2, 2026, 05:05 UTC**, or earlier if the budget breaker trips. In an emergency, use the approved local lifecycle record and run `node scripts/lifecycle.mjs emergency`. Disable external triggers, confirm the Sprite URL requires authentication, stop remaining GhostMe workloads, close proxies, and check billing. The emergency routine preserves the Sprite's data. Storage and usage already incurred can still be billed. The $3 gross-usage cutoff and credit balance do not cap Fly's eventual invoice.

## Current limitations

The local synthetic demo and controlled company workflows have been tested. Live Sprite access, Jev inference, scheduled Fly wake-up, and Gmail consent require account setup and live verification. The project is a Hacksgiving prototype. See [the build specification](GHOSTME_BUILD_SPEC.md), [release status](STATUS.md), and [submission draft](SUBMISSION.md).
