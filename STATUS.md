# GhostMe status

## November 28, 2026 private sprint

| Capability | Evidence |
| --- | --- |
| Hosting and access | One owner-approved private Fly.io Sprite, zero Fly Machines. The app is installed as a Sprite Service. A read-only verification confirmed the service was running. Anonymous requests to the hosted landing page and API were denied. An authenticated loopback browser reached the private FitTrack case. The service was restarted and the case, worker checkpoint, and verified Jev records persisted. |
| Live AgentMail | The existing connector listed two inboxes and opened both. A controlled round trip verified sending, received metadata, message and header retrieval, thread retrieval, native reply, response retrieval, and thread correlation. The app’s private worker independently observed both inbound copies. |
| Live TypeSafe | The private worker recorded 3 Jev mailbox classifications on synthetic history, 7 structured research decisions, and 2 classifications of actual FitTrack replies. All three selected fixture profile labels matched. Jev `jev-1.14.0` returned in 109–641 ms across those 12 calls, with 6,089 input and 1,011 output tokens. This is a small production-path smoke sample. At the published price those owner-workspace calls cost about $0.00026 in estimated input charges. [TypeSafe pricing](https://help.typesafe.ai/articles/5187202169-how-much-does-jev-cost) |
| Controlled website research | FitTrack’s homepage led to its privacy procedure. GhostMe extracted the published inbox, account-name requirement and seven-day interval, then prepared an exact draft. Wander Club’s portal and rewards remained in owner review. |
| Private FitTrack case | The owner approved the exact draft and one seven-day fictional follow-up. GhostMe sent the request, received and classified the acknowledgment, sent a threaded follow-up when the fictional clock reached day 7, then received and classified FitTrack’s confirmation. SQLite recorded **Company reported completion** for the fictional business outcome. An ensuing service restart preserved the result and the four correspondence entries. |
| External newsletter | The first manual check evaluated six external messages across five sender records. The updated private worker subsequently sent one explicitly authorized email opt-out to Old Navy. AgentMail accepted it and GhostMe entered monitoring. [Live intake evidence](#private-external-inbox-evidence) |
| Local interactive demo | The local credential-free demo scans 3,849 historical messages, executes controlled HTTP unsubscribe, applies durable preferences, and follows an approved FitTrack case to a reported fictional outcome. On the private Sprite, a synthetic session started without a dashboard and reached day 30 with 3,876 total messages, 32 controlled opt-outs and its unapproved case still pending. Tests covered catalog isolation, restart, pause, replay, mobile navigation, and automatic work after the browser closed. |
| Automations | The December 2 05:05 UTC shutdown and 14:00 UTC final verification remain active as local Codex tasks. The scheduled runner completed a read-only Fly and billing preflight at 19:59 UTC. A one-time run delivered the guarded worker wake at 20:08 UTC while the Sprite was warm-suspended and the dashboard was closed. The owner poll checkpoint advanced without reprocessing the canary. A bounded authenticated cold trigger at 20:22 UTC also ran the due owner poll and preserved the completed case. Both shutdown commands returned not due before their UTC guards. |
| Release | The owner approved public release of the reviewed source code. The hosted Sprite is authenticated for private review. The owner handles the social announcement and entry. Gmail remains Coming soon. |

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

The HTTPS path lets the owner verify the selected original message and separately approve one exact POST. Synthetic DKIM fixtures exercised missing List-ID, a simulated HTTP 403, altered or unsigned headers, an unsafe DNS result, replacement of a reviewed URL, submission and restart deduplication. A local HTTPS fixture received one TLS-verified POST. Hosted original-message access and external HTTPS execution remain open.

The private Sprite update preserved the completed FitTrack case and submitted one real email opt-out for Old Navy at **23:32:37 UTC**. The authenticated sender supplied a dedicated branded `leave.` address with a dotted token and no List-ID. GhostMe rechecked the exact approved envelope. AgentMail returned message and thread identifiers, and SQLite recorded one attempt and the monitoring state. Retailer processing is pending confirmation.

The local category-preference test started with nine existing inbox messages across three AgentMail fixture pages. The normal worker accepted two email opt-outs and one verified one-click fixture submission under the default category rules. It preserved technology and transactional mail, held an unauthenticated message and an unsupported request, and left the FitTrack request awaiting approval. A preference change applied to already scanned mail. A restart picked up a new eligible message without an open dashboard, and an idle worker issued no scheduled polling requests. All 53 Node tests and four Chromium journeys passed, including private Settings activation and the live activity entry with fixture transport. These fixture checks ran before the live tests below.

The owner approved enabling the category rules as part of the private demo startup. The local deployment record binds that approval to the existing user inbox. A startup fixture sent an eligible opt-out before its first browser request. A later switch to review first persisted across restart.

On November 29 at 04:22 UTC the authorized private Sprite startup applied the category rules with no dashboard open. It processed four new external messages, submitted zero automatic requests and preserved the previous FitTrack and approved external unsubscribe records. The connector denied original-message retrieval with HTTP 403 for two newly received one-click candidates. Other mailto destinations or message classifications did not qualify. The private service was stopped after inspection. The Fly control plane reported zero active sessions; the local shutdown adapter now accepts the current session inventory format. [Fly session API](https://docs.fly.io/sprites/api/exec/list-exec-sessions)

A read-only retest at 04:37 UTC after the owner updated to a full-access AgentMail key returned 200 for normal reads of both messages. The built-in connector explicitly reported that it did not support the `/raw` endpoint, returning 403 before the signed-download step. The app service stayed stopped. The public-safe reproduction draft and private request references are kept in the ignored local lifecycle directory. [AgentMail original-message API](https://docs.agentmail.to/api-reference/inboxes/messages/get-raw)

On November 29 at 04:48 UTC the private Sprite scanned three new messages on startup before any browser activity. Authenticated Banana Republic and Athleta newsletter welcomes matched the owner’s standing **Retail promotions → Remove** rule. After original-message access blocked HTTPS one-click, GhostMe revalidated the branded email opt-out envelopes and submitted both requests. AgentMail accepted Banana Republic at 04:48:38.946 UTC and Athleta at 04:48:39.965 UTC. SQLite and the redacted walkthrough show both lists in monitoring. The retailer outcomes remain unconfirmed. The private service was stopped after capture. [Walkthrough draft and timings](SUBMISSION.md#two-to-three-minute-recording-script)

## Measured local fixtures

| Measure | Result |
| --- | --- |
| Local mailbox classification | 116 / 144 dominant profile labels (80.6%), 3,849 messages |
| Acknowledged synthetic HTTP opt-outs | 32 / 32 matched fixture authorization, zero protected-category false positives |
| Local procedure and reply samples | 7 / 7 procedure samples and 10 / 10 reply samples matched. Samples exercise ambiguous and identity-dependent cases. |
| Discovery email bodies | 0 in synthetic evaluation |
| Automated checks | 52 Node tests and three Chromium browser journeys passed on the email opt-out and budget revision. Syntax and production archive installation passed. The browser baseline also passed one mobile WebKit journey. |

The hosted Jev sample and the local fixture evaluation are separate measurements. [Evaluation command](README.md#verify)

## Spending and operational limits

The initial owner observation was recorded November 28 at 09:12 UTC for a Free Plan with $0.00 gross usage and $5.00 remaining. The owner’s later credits screenshot separately shows the $30 Sprites trial credit and the $5 Free Plan credit, both displaying $0.00 used. The screenshot shows credit use. The live test’s conservative preflight estimated $2.74 gross exposure including reporting lag, active-use reserve and shutdown margin. It verified the $15 approved project ceiling and the live $5 effective cutoff. The trial credit is separate from the verified automatic-conversion threshold. Current TypeSafe prepaid balance, account-wide AgentMail usage, and final Fly charges were unavailable from the configured gateway endpoints. The sprint verified six sends between the controlled inboxes and one approved external opt-out submission. GhostMe limits its runtime to 18 attempted sends for the private mailbox worker. [Fly Free Plan](https://docs.fly.io/about/free-plan) · [Sprites trial credit](https://fly.io/sprites/#faq) · [AgentMail limits](https://docs.agentmail.to/knowledge-base/rate-limits)

The real UTC expiration, single job lease, spend cutoff, persistent per-workspace and global quotas, and non-destructive shutdown remain in effect. Cold Sprite wake requires the bounded authenticated trigger. Storage can accrue after shutdown.

A read-only control-plane check at 23:34 UTC confirmed the Sprite was cold and private after recording the submitted state.

## Known limitations

- The hosted AgentMail connector rejected the documented `/raw` route with HTTP 403 and explicitly reported that the endpoint was unsupported. Normal message reads returned HTTP 200 for the same two messages, including after upgrading to a full-access key. Fly accepted the bug report through `fly feedback`. The local receipt retains the report ID. The verified live opt-outs used email. [AgentMail original-message API](https://docs.agentmail.to/api-reference/inboxes/messages/get-raw)
- External mailbox inference uses local rules. General external site research and authenticated account closure are deferred. The controlled HTML research covers FitTrack and Wander Club.
- Anonymous visitors use only the synthetic demo and simulated transport. The private AgentMail workspace is disabled in public-demo mode.

[Private access and deployment](docs/DEPLOYMENT.md) · [Interactive demo](docs/PRIVATE_REVIEW.md) · [Private AgentMail walkthrough](docs/AGENTMAIL.md) · [Submission draft](SUBMISSION.md)
