# GhostMe Hacksgiving submission draft

**Agent:** GhostMe

**Tagline:** Unsubscribe. Delete. Disappear.

**Pitch:** GhostMe quietly reduces your digital footprint. It autonomously removes unwanted subscriptions, protects important mail, and brings consequential privacy decisions to you.

## Form materials

| Field | Draft |
| --- | --- |
| Entrant name and email | Owner completes the form with the intended contact. |
| Agent | GhostMe |
| Description | GhostMe works toward a standing privacy mission using mailbox metadata. It unsubscribes from verified unwanted mailing lists, escalates uncertain cases, and tracks approved personal data deletion requests. |
| Official Sprites Connector | TypeSafeAI Jev. SDK and gateway contract tested with fixtures. Record actual Sprite-backed inference and model details before submitting. |
| Code | [GhostMe repository](https://github.com/brendanboyle87/ghostme). Currently private. Verify reviewer access before submission. |
| Demo | Local demonstration verified. Add the approved synthetic recording URL or a separately authorized public demo URL. |
| Social post | Add the approved post URL after publication. |
| Additional context | Synthetic company endpoints change actual simulated subscription and privacy state. Discovery reads zero message bodies. Real Gmail and live connector verification must be described according to the final test evidence. |

**Local evaluation.** 3,849 synthetic messages and 144 labeled profiles. Local rules matched 116 dominant categories (80.6%). All 32 acknowledged unsubscribes matched the labeled safe standing policy and zero hit protected profiles. Six items went to review and eight manual opt-outs stayed in Subscriptions. The baseline used zero live inference calls. See [STATUS.md](STATUS.md) for context.

**Private recording draft.** The agent-first walkthrough is at `output/playwright/ghostme-agent-demo.webm` in the local checkout. Run `node scripts/record-demo.mjs` after installing Playwright Chromium to regenerate it. Supplement the local footage with verified Sprite and Jev evidence when available.

## Two-to-three-minute recording script

| Time | Show |
| --- | --- |
| 0:00–0:25 | Start on the landing page, choose **Experience GhostMe**, and open the Peak Outfitters unsubscribe evidence. |
| 0:25–1:15 | Keep an unsafe sender via Needs You. Inspect The Daily Byte while the server processes later arrivals. |
| 1:15–1:45 | Open FitTrack in Privacy Cases and approve the exact request before GhostMe sends it. |
| 1:45–2:15 | Review Wander Club’s outstanding rewards decision and FitTrack’s provider-reported completion. |
| 2:15–2:45 | Show the day-30 summary, reload to confirm it persists, and explain which outcomes used synthetic data. |

## Social draft

I built GhostMe for Hacksgiving, @flydotio. Give it a standing privacy mission and it handles verified unsubscribes, protects important mail, and asks before sending a deletion request. The demo follows a fictional inbox through 30 simulated days of cleanup. [Approved demo URL]

## Release checklist

- [ ] Verify the actual private Fly.io Sprite, live TypeSafeAI connector, and measured evidence.
- [ ] Verify the submitted code and demo links are accessible to judges without exposing credentials or private integrations.
- [ ] Edit the recording and text to reflect verified behavior and obtain the owner's approval.
- [ ] Obtain authorization to publish a supported social post tagging `@flydotio`. Add the resulting link.
- [ ] Obtain separate approval to submit the entry. The official deadline is November 29, 2026 at 11:59 p.m. Pacific.

[Official Hacksgiving rules](https://fly.io/hacksgiving/) · [Official submission form](https://docs.google.com/forms/d/e/1FAIpQLSfZ_xearoDOSRXI3VjAbM4BJlObUdxSFO0SDwyZ8G6M2lapRQ/viewform)
