# GhostMe Hacksgiving submission draft

**Agent:** GhostMe

**Tagline:** Unsubscribe. Delete. Disappear.

**Pitch:** GhostMe is a persistent personal privacy agent that discovers unwanted subscriptions and forgotten accounts, researches how to exit them, and follows up on authorized cleanup.

## Form materials

| Field | Draft |
| --- | --- |
| Entrant name and email | Owner completes the form with the intended contact. |
| Agent | GhostMe |
| Description | GhostMe works toward a standing privacy mission using mailbox metadata. It unsubscribes from verified unwanted mailing lists, escalates uncertain cases, and tracks approved personal data deletion requests. |
| Official Sprites Connector | Official TypeSafeAI Jev and AgentMail connectors. The Sprite verified Jev classification, AgentMail headers and threads, and a complete approved FitTrack lifecycle with four actual emails between the controlled inboxes. |
| Code | [GhostMe repository](https://github.com/brendanboyle87/ghostme). Currently private. Verify reviewer access before submission. |
| Demo | Local demonstration verified. Add the approved synthetic recording URL or a separately authorized public demo URL. |
| Social post | Add the approved post URL after publication. |
| Additional context | Synthetic history provides volume. Controlled companies provide reproducible business outcomes, and private AgentMail correspondence travels over real email. Gmail is planned for existing personal inboxes. |

**Local evaluation.** 3,849 synthetic messages and 144 labeled profiles. Local rules matched 116 dominant categories (80.6%). All 32 acknowledged unsubscribes matched the labeled safe standing policy and zero hit protected profiles. Six items went to review and eight manual opt-outs stayed in Subscriptions. The baseline used zero live inference calls. See [STATUS.md](STATUS.md) for context.

**Private recording draft.** The agent-first walkthrough is at `output/playwright/ghostme-agent-demo.webm` in the local checkout. Run `node scripts/record-demo.mjs` after installing Playwright Chromium to regenerate it. Pair the synthetic walkthrough with the private case’s four message entries and its Jev decisions. Keep addresses and case references out of the shared footage.

## Two-to-three-minute recording script

| Time | Show |
| --- | --- |
| 0:00–0:25 | Start on the landing page, choose **Experience GhostMe**, and open the Peak Outfitters unsubscribe evidence. |
| 0:25–1:15 | Keep an unsafe sender via Needs You. Inspect The Daily Byte while the server processes later arrivals. |
| 1:15–1:45 | Open FitTrack in Privacy Cases and approve the exact request before GhostMe sends it. |
| 1:45–2:15 | Review Wander Club’s outstanding rewards decision and FitTrack’s provider-reported completion. |
| 2:15–2:45 | Show the day-30 summary or cut to the verified private AgentMail and Jev evidence. Hide inbox addresses and case references in shared footage. |

## Social draft

I built GhostMe for Hacksgiving, @flydotio. Give it a standing privacy mission and it handles verified unsubscribes, protects important mail, and asks before sending a deletion request. The demo follows a fictional inbox through 30 days of cleanup and shows what happens after a company receives an approved request. [Approved demo URL]

## Release checklist

- [x] Verify the private Fly.io Sprite, live TypeSafeAI connector, AgentMail round trip, and measured evidence.
- [x] Verify the owner-approved FitTrack case, actual AgentMail delivery, threaded follow-up, and Jev interpretation of both responses.
- [ ] Verify the submitted code and demo links are accessible to judges without exposing credentials or private integrations.
- [ ] Edit the recording and text to reflect verified behavior and obtain the owner's approval.
- [ ] Obtain authorization to publish a supported social post tagging `@flydotio`. Add the resulting link.
- [ ] Obtain separate approval to submit the entry. The official deadline is November 29, 2026 at 11:59 p.m. Pacific.

[Official Hacksgiving rules](https://fly.io/hacksgiving/) · [Official submission form](https://docs.google.com/forms/d/e/1FAIpQLSfZ_xearoDOSRXI3VjAbM4BJlObUdxSFO0SDwyZ8G6M2lapRQ/viewform)
