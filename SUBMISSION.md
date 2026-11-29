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

**Private recording draft.** The 2:49 Qwen-narrated walkthrough is at `output/playwright/ghostme-hacksgiving-walkthrough.mp4` in the local checkout with selectable captions and a transcript. After the opening, it shows the private startup scan, the automatic Banana Republic and Athleta opt-outs, and FitTrack’s Jev-assisted correspondence. The synthetic demo follows. `node scripts/record-demo.mjs` regenerates the synthetic-only source after Playwright Chromium is installed. [Live intake evidence](STATUS.md#private-external-inbox-evidence)

**Hosted one-click limitation.** Fly’s built-in AgentMail connector returned HTTP 403 for the documented original-message route, even after the owner switched to a full-access AgentMail key. We reported the limitation to Fly. For Banana Republic and Athleta, GhostMe verified the branded email opt-out instructions and submitted both requests using email. [Live verification](STATUS.md#private-external-inbox-evidence) · [AgentMail original-message API](https://docs.agentmail.to/api-reference/inboxes/messages/get-raw)

## Two-to-three-minute recording script

| Time | Show |
| --- | --- |
| 0:00–0:23 | Explain how unwanted mail and unused accounts accumulate and what GhostMe can handle. |
| 0:23–0:47 | Show the private launch scan and two accepted email opt-outs under the standing retail preference. Explain the HTTPS connector limitation, then show Banana Republic and Athleta in monitoring. |
| 0:47–1:26 | Show Jev’s procedure decision and four actual emails for fictional FitTrack. Review the approved follow-up and company-reported outcome. |
| 1:26–2:00 | Show the synthetic inbox at scale, Peak Outfitters’ acknowledged opt-out, the unsafe destination held in review, and The Daily Byte’s keep preference. |
| 2:00–2:40 | Review and approve the exact synthetic FitTrack draft. Show why Wander Club stays open and review the synthetic summary. |
| 2:40–2:49 | Close with GhostMe’s standing privacy mission. |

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
