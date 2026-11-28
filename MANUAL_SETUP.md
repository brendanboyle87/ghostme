# GhostMe manual setup and owner review

## Current setup

One private `ghostme` Sprite is deployed in the existing Fly Free-plan organization. The immutable resource pin, owner approval, local review password, and last billing observation are kept in the ignored `.ghostme/lifecycle/` directory. The existing TypeSafe and AgentMail connectors are restricted to this Sprite. The AgentMail connector reuses two verified inboxes. [Deployment evidence](STATUS.md)

| When | Owner action |
| --- | --- |
| Private review | Open an authenticated loopback proxy and use the review password stored locally. Try the synthetic demo and the private AgentMail case. |
| Completed | The owner approved FitTrack’s exact draft and one timed follow-up on November 28. The later private check evaluated six actual external emails. The app held all resulting records from external action. [Observed results](STATUS.md#private-external-inbox-evidence) |
| Before further hosted testing or the budget cutoff | Check the Fly billing dashboard for gross organization usage, cycle, remaining allowance, and credit details. Confirm TypeSafe prepaid balance and AgentMail daily allowance in their consoles. |
| Through December 2 verification | Keep the Mac awake, online and running Codex. The owner paused the cost watchdog during private review. |
| Before sharing | Approve any public app access, social announcement, and entry separately. Verify the code and demo links from a reviewer account. |

## Private access

Run an authenticated proxy from this checkout.

```bash
sprite proxy -s ghostme 3001:8080
```

Open `http://127.0.0.1:3001` with username `ghostme` and the password stored in `.ghostme/lifecycle/deploy-password`. Close the proxy when finished. The hosted URL requires platform authentication. [Private review](docs/PRIVATE_REVIEW.md) · [AgentMail walkthrough](docs/AGENTMAIL.md)

## Billing and connector observations

The last owner dashboard snapshot was a Free plan with $0.00 gross use and $5.00 remaining at 09:12 UTC on November 28. The later lifecycle preflight reserves active compute, reporting lag, and shutdown margin against the $3 estimated gross limit. A refresh in the dashboard is needed before that reserve reaches the cutoff. Store the updated observation using the schema in the automation runbook. The November observation expires at rollover, and the shutdown latch persists across cycles. [Current estimates](STATUS.md) · [Fly billing](https://docs.fly.io/about/billing) · [Automation setup](docs/AUTOMATIONS.md)

Use the existing TypeSafe prepaid balance. The gateway does not expose workspace billing. AgentMail’s two inboxes are reachable using the existing key. Its Free plan documentation lists 100 sends per day, while the actual workspace-wide use belongs in the AgentMail console. Keep keys in the providers’ configured connector secrets and avoid including real inbox IDs in Git, terminal output, or shared screenshots. [TypeSafe console](https://console.typesafe.ai/) · [AgentMail console](https://console.agentmail.to/)

No additional Gmail setup is needed for the sprint. The UI marks Gmail **Coming soon**.

## Emergency shutdown

Use the pinned local controller from the canonical checkout.

```bash
node scripts/lifecycle.mjs emergency
```

The controller locks the trigger, restricts the URL, checkpoints the app, and stops the verified service and scoped sessions. Verify the recorded result, remaining usage and any retained storage. Destructive cleanup requires separate authorization for the exact Sprite and a verified backup. [Lifecycle runbook](docs/AUTOMATIONS.md)

The **December 2 05:05 UTC** shutdown and **14:00 UTC** final verification are active. The two-hour watchdog and recurring mailbox wakes are paused for private review. Local execution depends on the Mac, Codex and Fly authorization remaining available. The app independently blocks work at the real UTC expiry. The application cutoff and credits cannot cap Fly’s final invoice.

## Hacksgiving entry

The published deadline is November 29 at midnight Pacific. The owner reviews the private demo and the proposed links before authorizing external publication. [Submission draft](SUBMISSION.md) · [Official rules](https://fly.io/hacksgiving/)
