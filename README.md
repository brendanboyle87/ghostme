# GhostMe

**Unsubscribe. Delete. Disappear.**

GhostMe is a persistent personal privacy agent. It discovers unwanted subscriptions and forgotten accounts, researches how to exit them, and follows up on authorized requests. It protects important mail and brings consequential decisions to the owner.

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
    W --> S["Controlled company sites and opt-out service"]
    W --> M["Private AgentMail user and business inboxes"]
    W --> D[("SQLite profiles, preferences, cases, and audit")]
    S --> D
    M --> D
    D --> UI["Activity, exceptions, and privacy cases"]
    B["Real UTC expiry and budget guard"] --> W
```

The historical provider contains 3,849 synthetic messages from 73 fictional companies. The interactive demo executes authenticated one-click HTTP requests against controlled subscription state. GhostMe retrieves FitTrack’s fictional privacy website, extracts its published email procedure, and prepares an exact draft for approval. The simulated demo uses controlled transport. The separate private AgentMail workspace uses genuine email for the fictional company’s correspondence and keeps external mail on real time. [AgentMail architecture and walkthrough](docs/AGENTMAIL.md)

Gmail remains **Coming soon**. The existing metadata-only adapter and provider interface are available for future consent and verification. This sprint uses AgentMail for live transport.

### Background email checks

The Hacksgiving deployment uses scheduled wakeups so the Sprite can sleep between checks. The local Codex watchdog checks the budget every two hours and can wake the Sprite once per six-hour window. GhostMe runs the mailbox check on the Sprite and saves its progress in SQLite. AgentMail continues to receive mail between runs. **Check for mail** runs an on-demand check from the private workspace. The synthetic demo advances on its own clock after activation. [Automation runbook](docs/AUTOMATIONS.md)

Continuous mailbox monitoring is a production goal. A production deployment would use an inbox event or a durable hosted schedule to trigger the same worker. On the demo deployment, fewer wakeups reduce active CPU and memory usage. Retained storage remains metered while the Sprite sleeps. [Fly Sprite pricing](https://fly.io/sprites/#pricing)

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

GhostMe uses one authenticated Fly.io Sprite and the official TypeSafeAI and AgentMail connectors. Use authenticated port forwarding for review. Public access requires a separate owner decision after private review. [Manual setup](MANUAL_SETUP.md) · [Private deployment](docs/DEPLOYMENT.md) · [Native Codex automation](docs/AUTOMATIONS.md)

The app stops accepting work at **December 2, 2026, 05:05 UTC**, or earlier if the budget breaker trips. In an emergency, use the approved local lifecycle record and run `node scripts/lifecycle.mjs emergency`. Disable external triggers, confirm the Sprite URL requires authentication, stop remaining GhostMe workloads, close proxies, and check billing. The emergency routine preserves the Sprite's data. Storage and usage already incurred can still be billed. The $3 gross-usage cutoff and credit balance do not cap Fly's eventual invoice.

## Current limitations

The AgentMail connector supports real sending and reading. External one-click requires attestation that the exact opt-out headers were signed. Unknown procedures and sensitive actions require owner review. See the measured local and deployed evidence and current release gates. [Build specification](GHOSTME_BUILD_SPEC.md) · [Status](STATUS.md) · [Submission draft](SUBMISSION.md)
