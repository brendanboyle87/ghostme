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
| Official Sprites Connectors | **TypeSafeAI Jev** for mailbox triage, research decisions, and reply interpretation. **AgentMail** for four actual FitTrack case emails and two automatic retail opt-out submissions under the owner’s standing preference. [Verified evidence](STATUS.md) |
| Code | [GhostMe repository](https://github.com/brendanboyle87/ghostme) |
| Demo | Add the approved walkthrough URL and verify it in a signed-out window. An unlisted video is suitable for link-based review. |
| Social post | Add the approved post URL after publication. |
| Additional context | Synthetic history provides volume. Controlled companies provide reproducible business outcomes, and private AgentMail correspondence travels over real email. Gmail is planned for existing personal inboxes. |

**Local evaluation.** 3,849 synthetic messages and 144 labeled profiles. Local rules matched 116 dominant categories (80.6%). All 32 acknowledged unsubscribes matched the labeled safe standing policy and zero hit protected profiles. Six items went to review and eight manual opt-outs stayed in Subscriptions. The baseline used zero live inference calls. See [STATUS.md](STATUS.md) for context.

**Walkthrough draft.** The 2:22 Qwen-narrated walkthrough is at `output/playwright/ghostme-hacksgiving-walkthrough.mp4` in the local checkout with selectable captions and a transcript. Full app views show two automatic retail opt-outs and monitoring in the live inbox. The simulated inbox shows thirty days of unsubscribing, keeping wanted mail, and following one FitTrack data deletion case from review and approval through the company’s reported outcome. `node scripts/record-demo.mjs` records the synthetic demo after Playwright Chromium is installed. [Live intake evidence](STATUS.md#private-external-inbox-evidence)

**Hosted one-click limitation.** Fly’s built-in AgentMail connector returned HTTP 403 for the documented original-message route, even after the owner switched to a full-access AgentMail key. We reported the limitation to Fly. For Banana Republic and Athleta, GhostMe verified the branded email opt-out instructions and submitted both requests using email. [Live verification](STATUS.md#private-external-inbox-evidence) · [AgentMail original-message API](https://docs.agentmail.to/api-reference/inboxes/messages/get-raw)

## Walkthrough timing

| Time | Show |
| --- | --- |
| 0:00–0:35 | Introduce unsubscribe, monitoring, account closure and data deletion. Set up the live and simulated inboxes. |
| 0:35–1:04 | Show Banana Republic and Athleta in the live inbox. One-click unsubscribe fails, so GhostMe sends both email opt-outs. Hold on AgentMail’s acceptance and the monitoring status. |
| 1:04–1:36 | Show the simulated inbox across thirty days. Hold on the dashboard, the unsubscribe record, and The Daily Byte before reviewing an unsafe opt-out. |
| 1:36–2:05 | Follow FitTrack from discovery and research through the approval click, company acknowledgment, and reported deletion. |
| 2:05–2:17 | Show why Wander Club needs a decision and where to see what GhostMe handled. |
| 2:17–2:22 | Close on the GhostMe logo. “The cleanup I used to put off now happens in the background.” |

## Social draft

I built GhostMe for Hacksgiving, @flydotio. Give it a standing privacy mission and it handles verified unsubscribes, protects important mail, and asks before sending a deletion request. The demo follows a fictional inbox through 30 days of cleanup and shows what happens after a company receives an approved request. [Approved demo URL]

## Release checklist

- [x] Verify the private Fly.io Sprite, live TypeSafeAI connector, AgentMail round trip, and measured evidence.
- [x] Verify the owner-approved FitTrack case, actual AgentMail delivery, threaded follow-up, and Jev interpretation of both responses.
- [ ] Verify the submitted code and demo links are accessible to judges without exposing credentials or private integrations.
- [ ] Edit the recording and text to reflect verified behavior and obtain the owner's approval.
- [ ] Owner publishes a supported social post tagging `@flydotio` and adds its link.
- [ ] Owner submits the entry. The official deadline is November 29, 2026 at 11:59 p.m. Pacific.

[Official Hacksgiving rules](https://fly.io/hacksgiving/) · [Official submission form](https://docs.google.com/forms/d/e/1FAIpQLSfZ_xearoDOSRXI3VjAbM4BJlObUdxSFO0SDwyZ8G6M2lapRQ/viewform)
