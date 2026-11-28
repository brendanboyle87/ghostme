# GhostMe status

## November 28, 2026 private sprint

| Capability | Evidence |
| --- | --- |
| Hosting and access | One owner-approved private Fly.io Sprite, zero Fly Machines. The app is installed as a Sprite Service. A read-only verification confirmed the service was running. Anonymous requests to the hosted landing page and API were denied. An authenticated loopback browser reached the private FitTrack case. The service was restarted and the case, worker checkpoint, and verified Jev records persisted. |
| Live AgentMail | The existing connector listed two inboxes and opened both. A controlled round trip verified sending, received metadata, message and header retrieval, thread retrieval, native reply, response retrieval, and thread correlation. The app’s private worker independently observed both inbound copies. |
| Live TypeSafe | The private worker recorded 3 Jev mailbox classifications on synthetic history and 7 structured research decisions. All three selected fixture profile labels matched. Jev `jev-1.14.0` returned in 118–641 ms across those 10 calls, with 4,941 input and 780 output tokens. This is a small production-path smoke sample. At the published price those owner-workspace calls cost about $0.00021 in estimated input charges. [TypeSafe pricing](https://help.typesafe.ai/articles/5187202169-how-much-does-jev-cost) |
| Controlled website research | FitTrack’s homepage led to its privacy procedure. GhostMe extracted the published inbox, account-name requirement and seven-day interval, then prepared an exact draft. Wander Club’s portal and rewards remained in owner review. |
| Private FitTrack case | The exact AgentMail request and follow-up scope await owner review and approval. |
| External newsletter | The live user inbox contained the controlled reply. No external newsletter was available for an authorized unsubscribe. |
| Local interactive demo | The local credential-free demo scans 3,849 historical messages, executes controlled HTTP unsubscribe, applies durable preferences, and follows an approved FitTrack case to a reported fictional outcome. On the private Sprite, a synthetic session started without a dashboard and reached day 30 with 3,876 total messages, 32 controlled opt-outs and its unapproved case still pending. Tests covered catalog isolation, restart, pause, replay, mobile navigation, and automatic work after the browser closed. |
| Automations | The two-hour watchdog, December 2 05:05 UTC shutdown and 14:00 UTC final verification are active as local Codex tasks. The actual scheduled runner completed a read-only Fly and billing preflight at 19:59 UTC. A second one-time run delivered the guarded worker wake at 20:08 UTC while the Sprite was warm-suspended and the dashboard was closed. The owner poll checkpoint advanced without reprocessing the canary. The temporary task is paused. Both shutdown commands returned not due before their UTC guards. |
| Release | Private owner review is available. Public access, the social announcement, and the entry await owner approval. Gmail remains Coming soon. |

## Measured local fixtures

| Measure | Result |
| --- | --- |
| Local mailbox classification | 116 / 144 dominant profile labels (80.6%), 3,849 messages |
| Acknowledged synthetic HTTP opt-outs | 32 / 32 matched fixture authorization, zero protected-category false positives |
| Local procedure and reply samples | 7 / 7 procedure samples and 10 / 10 reply samples matched. Samples exercise ambiguous and identity-dependent cases. |
| Discovery email bodies | 0 in synthetic evaluation |
| Automated checks | 47 Node tests, 3 Chromium browser journeys, 1 mobile WebKit journey, syntax and production archive checks |

The hosted Jev sample and the local fixture evaluation are separate measurements. [Evaluation command](README.md#verify)

## Spending and operational limits

The initial owner observation was recorded November 28 at 09:12 UTC for a Free plan with $0.00 gross usage and $5.00 remaining. The 20:10 UTC private deploy preflight estimated $2.31 gross exposure including conservative lag, a full active-use reserve and shutdown margin. That left about $0.69 to the $3 internal cutoff. This estimate is distinct from the eventual provider bill. Fly usage samples for CPU and reserved memory are separate. A new billing dashboard observation is needed before the conservative cutoff or the current observation’s expiry. Current TypeSafe prepaid balance, account-wide AgentMail usage, and final Fly gross charges were unavailable from the configured gateway endpoints. The public AgentMail Free plan documents 100 sends per day. GhostMe limits its own runtime to 18 attempted sends for the private mailbox worker. [Fly Free plan](https://docs.fly.io/about/free-plan) · [AgentMail limits](https://docs.agentmail.to/knowledge-base/rate-limits)

The real UTC expiration, single job lease, spend cutoff, persistent per-workspace and global quotas, and non-destructive shutdown remain in effect. Cold Sprite wake requires the bounded authenticated trigger. Storage can accrue after shutdown.

## Known limitations

- AgentMail provides sender authentication verdicts without exact signed-header coverage. External RFC 8058 one-click stays in review; the controlled HTTPS unsubscribe route and the owner-scoped AgentMail mailto fixture passed.
- External mailbox inference uses local rules. General external site research and authenticated account closure are deferred. The controlled HTML research covers FitTrack and Wander Club.
- Anonymous visitors use only the synthetic demo and simulated transport. The private AgentMail workspace is disabled in public-demo mode.

[Private access and deployment](docs/DEPLOYMENT.md) · [Interactive demo](docs/PRIVATE_REVIEW.md) · [Private AgentMail walkthrough](docs/AGENTMAIL.md) · [Submission draft](SUBMISSION.md)
