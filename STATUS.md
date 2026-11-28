# GhostMe status

## November 28, 2026 private sprint

| Capability | Evidence |
| --- | --- |
| Hosting and access | One owner-approved private Fly.io Sprite, zero Fly Machines. The app is installed as a Sprite Service. A read-only verification confirmed the service was running. Anonymous requests to the hosted landing page and API were denied. An authenticated loopback browser reached the private FitTrack case. The service was restarted and the case, worker checkpoint, and verified Jev records persisted. |
| Live AgentMail | The existing connector listed two inboxes and opened both. A controlled round trip verified sending, received metadata, message and header retrieval, thread retrieval, native reply, response retrieval, and thread correlation. The app’s private worker independently observed both inbound copies. |
| Live TypeSafe | The private worker recorded 3 Jev mailbox classifications on synthetic history, 7 structured research decisions, and 2 classifications of actual FitTrack replies. All three selected fixture profile labels matched. Jev `jev-1.14.0` returned in 109–641 ms across those 12 calls, with 6,089 input and 1,011 output tokens. This is a small production-path smoke sample. At the published price those owner-workspace calls cost about $0.00026 in estimated input charges. [TypeSafe pricing](https://help.typesafe.ai/articles/5187202169-how-much-does-jev-cost) |
| Controlled website research | FitTrack’s homepage led to its privacy procedure. GhostMe extracted the published inbox, account-name requirement and seven-day interval, then prepared an exact draft. Wander Club’s portal and rewards remained in owner review. |
| Private FitTrack case | The owner approved the exact draft and one seven-day fictional follow-up. GhostMe sent the request, received and classified the acknowledgment, sent a threaded follow-up when the fictional clock reached day 7, then received and classified FitTrack’s confirmation. SQLite recorded **Company reported completion** for the fictional business outcome. An ensuing service restart preserved the result and the four correspondence entries. |
| External newsletter | A manual check at 21:49 UTC evaluated six external AgentMail messages across five sender records. Local rules classified two records as marketing and held three as uncertain. No external unsubscribe qualified. [Live intake evidence](#private-external-inbox-evidence) |
| Local interactive demo | The local credential-free demo scans 3,849 historical messages, executes controlled HTTP unsubscribe, applies durable preferences, and follows an approved FitTrack case to a reported fictional outcome. On the private Sprite, a synthetic session started without a dashboard and reached day 30 with 3,876 total messages, 32 controlled opt-outs and its unapproved case still pending. Tests covered catalog isolation, restart, pause, replay, mobile navigation, and automatic work after the browser closed. |
| Automations | The December 2 05:05 UTC shutdown and 14:00 UTC final verification remain active as local Codex tasks. The scheduled runner completed a read-only Fly and billing preflight at 19:59 UTC. A one-time run delivered the guarded worker wake at 20:08 UTC while the Sprite was warm-suspended and the dashboard was closed. The owner poll checkpoint advanced without reprocessing the canary. A bounded authenticated cold trigger at 20:22 UTC also ran the due owner poll and preserved the completed case. Both shutdown commands returned not due before their UTC guards. |
| Release | Private owner review is available. Public access, the social announcement, and the entry await owner approval. Gmail remains Coming soon. |

The owner paused recurring mailbox wakes and the cost watchdog for private review. The saved watchdog configuration passed a dry run with zero Sprite runtime calls. The private workspace can check due mail on service startup and through **Check for mail**.

## Private FitTrack evidence

| UTC on November 28 | Persisted event |
| --- | --- |
| 20:14:14 | AgentMail accepted the owner-approved initial request. |
| 20:14:49 | The worker received the acknowledgment. Jev classified it as `privacy-acknowledged` and the case recorded the seven-day processing window. |
| 20:16:07 | The worker sent the authorized follow-up using AgentMail’s native reply on fictional day 7. |
| 20:16:38 | The worker received and classified the completion reply as `deletion-reported`. FitTrack is fictional. The recorded outcome is its claim about a simulated account. |

## Private external inbox evidence

The owner supplied a mixed test inbox and authorized one qualifying opt-out. The deployed worker evaluated six actual emails through AgentMail using metadata and local rules. It retained five sender records, two classified as marketing and three uncertain. The owner’s completed FitTrack case was still present.

Four messages supplied both HTTPS one-click and mailto instructions. None of the six exposed List-ID, and none of the mailto instructions passed the existing envelope validator. The AgentMail gateway returned HTTP 403 for the documented raw-message route on the promotional one-click candidate, so signed-header coverage could not be established. The result was zero external requests. The redacted local walkthrough shows the intake and review outcome. [Get Raw Message](https://docs.agentmail.to/api-reference/inboxes/messages/get-raw) · [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.html)

The subsequent local implementation lets the owner verify the selected original message and separately approve one exact HTTPS POST. Synthetic DKIM fixtures exercised missing List-ID, a simulated HTTP 403, altered or unsigned headers, an unsafe DNS result, replacement of a reviewed URL, submission and restart deduplication. A separate local HTTPS fixture received one TLS-verified POST. The app records an accepted HTTP outcome as submitted and monitors later mail. This revision is local only. Hosted original-message access and external unsubscribe delivery remain open.

## Measured local fixtures

| Measure | Result |
| --- | --- |
| Local mailbox classification | 116 / 144 dominant profile labels (80.6%), 3,849 messages |
| Acknowledged synthetic HTTP opt-outs | 32 / 32 matched fixture authorization, zero protected-category false positives |
| Local procedure and reply samples | 7 / 7 procedure samples and 10 / 10 reply samples matched. Samples exercise ambiguous and identity-dependent cases. |
| Discovery email bodies | 0 in synthetic evaluation |
| Automated checks | 51 Node tests and 3 Chromium browser journeys passed on the local one-click revision. Syntax and offline production archive installation passed. The earlier baseline also passed 1 mobile WebKit journey. |

The hosted Jev sample and the local fixture evaluation are separate measurements. [Evaluation command](README.md#verify)

## Spending and operational limits

The initial owner observation was recorded November 28 at 09:12 UTC for a Free plan with $0.00 gross usage and $5.00 remaining. The 21:53 UTC lifecycle preflight saw the Sprite cold and estimated $2.53 gross exposure including conservative lag, active-use reserve and shutdown margin. That left about $0.47 to the $3 internal cutoff. The available Fly CPU and reserved-memory sample was stamped 21:48 UTC and excludes storage, bandwidth and billed totals. A fresh billing observation is needed before the conservative cutoff or the current observation’s expiry. Current TypeSafe prepaid balance, account-wide AgentMail usage, and final Fly gross charges were unavailable from the configured gateway endpoints. The public AgentMail Free plan documents 100 sends per day. The sprint verified six actual sends between the two controlled inboxes, including two canary sends and four case emails. GhostMe limits its runtime to 18 attempted sends for the private mailbox worker. [Fly Free plan](https://docs.fly.io/about/free-plan) · [AgentMail limits](https://docs.agentmail.to/knowledge-base/rate-limits)

The real UTC expiration, single job lease, spend cutoff, persistent per-workspace and global quotas, and non-destructive shutdown remain in effect. Cold Sprite wake requires the bounded authenticated trigger. Storage can accrue after shutdown.

## Known limitations

- AgentMail list metadata lacks exact signed-header coverage. The deployed build holds external one-click for review. The local path uses the original message when available; the existing gateway denied that endpoint during the live probe.
- External mailbox inference uses local rules. General external site research and authenticated account closure are deferred. The controlled HTML research covers FitTrack and Wander Club.
- Anonymous visitors use only the synthetic demo and simulated transport. The private AgentMail workspace is disabled in public-demo mode.

[Private access and deployment](docs/DEPLOYMENT.md) · [Interactive demo](docs/PRIVATE_REVIEW.md) · [Private AgentMail walkthrough](docs/AGENTMAIL.md) · [Submission draft](SUBMISSION.md)
