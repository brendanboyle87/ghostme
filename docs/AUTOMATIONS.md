# GhostMe deployment automations

The owner’s local Codex desktop app runs the three independent lifecycle tasks. The controller uses existing Fly CLI and Sprites CLI authorization and hands work only to the approved immutable Sprite ID. GhostMe itself holds no Fly management token. Keep the computer awake, connected to the internet, and running the desktop app until final verification. Local schedules are subject to availability, app settings, authentication and network access. [Codex Scheduled tasks](https://developers.openai.com/codex/app/automations)

| Standalone local task | Schedule in America/New_York | Command |
| --- | --- | --- |
| GhostMe Cost Watchdog | Every two hours from private deployment through final verification | `node scripts/lifecycle.mjs watchdog` |
| GhostMe Automatic Shutdown | December 2, 2026, 12:05 a.m. EST (05:05 UTC) | `node scripts/lifecycle.mjs shutdown` |
| GhostMe Final Verification | December 2, 2026, 9:00 a.m. EST (14:00 UTC) | `node scripts/lifecycle.mjs verify` |

The available desktop application tool supports standalone local recurring schedules. If it cannot save a single date, use daily schedules at the listed local times and verify their previews. The shutdown and verification commands check the real UTC date before contacting Fly, and state prevents rerunning verified shutdown operations. A delayed run on or after the guard time proceeds. Retire the schedules after verification succeeds or when the bounded recovery limit is exhausted. [Codex custom schedules](https://learn.chatgpt.com/docs/automations?surface=app)

## Owner-machine setup

1. Confirm the account-specific billing report and your explicit approval in [manual setup](../MANUAL_SETUP.md). The fixed workflow uses one GhostMe Sprite and zero conventional Machines. After approved provisioning, identify the exact resource through the scoped authenticated management client. The following is read-only. [Sprites resource metadata](https://docs.fly.io/sprites/api/sprites/get-a-sprite), [Sprites CLI](https://docs.fly.io/sprites/cli/commands)

   ```bash
   sprite api -o "$GHOSTME_SPRITE_ORG" "/v1/sprites/$GHOSTME_SPRITE_NAME" -- --fail --silent --show-error --max-time 15
   flyctl apps list -o "$GHOSTME_FLY_ORG" --json
   ```

2. In the canonical local checkout, create `.ghostme/lifecycle/` with mode `0700`. Store the owner-approved target as `.ghostme/lifecycle/target.json` and the dashboard record as `.ghostme/lifecycle/billing.json`, each with mode `0600`. Use a local editor or a secure local input. These paths are ignored by Git. Keep the values on the owner’s computer. In `target.json`, supply the CLI executable paths and exact resource baselines as observed before provisioning. A conventional app baseline maps each existing Fly app name to its existing Machine IDs. `baselineSpriteIds` contains any previously verified unrelated Sprite IDs. Review any other paid resources manually in the organization dashboard.

   ```json
   {
     "spriteOrg": "approved-sprites-org-slug",
     "flyOrg": "approved-fly-cli-org-alias",
     "spriteName": "ghostme-approved-name",
     "spriteId": "immutable-provider-id",
     "service": "ghostme",
     "remoteProjectDir": "/home/sprite/ghostme",
     "spriteBin": "/absolute/path/to/sprite",
     "flyBin": "/absolute/path/to/flyctl",
     "baselineSpriteIds": [],
     "baselineFlyApps": {},
     "allowManagement": false,
     "allowPublicDemo": false,
     "allowScheduledTick": false,
     "limitUsd": 3,
     "estimate": {
       "cpuCores": null,
       "ramGb": null,
       "storageGb": null,
       "bandwidthGbPerHour": null,
       "bandwidthUsdPerGb": null,
       "otherUsageUsdPerHour": null,
       "marginUsd": null,
       "billingLagHours": null
     }
   }
   ```

   Replace the `null` estimate values with upper bounds checked against the resource configuration and usage. The script reserves for elapsed time since the observation, estimated report lag, two hours until the next watchdog and five minutes for shutdown. It uses the active CPU, RAM and hot storage rate across the reserve interval, includes the bandwidth and other-resource bounds, and adds a margin of at least $0.10. `billingLagHours` defaults to four hours if the dashboard does not show a metering timestamp. Use a more conservative lag when indicated. Lower the cutoff if the available allowance calls for it, and keep it aligned with `FLY_ESTIMATED_USAGE_LIMIT_USD` in the deployment. [Fly Sprite rates](https://fly.io/sprites/), [Fly plan conversion](https://docs.fly.io/about/free-plan)

   Set `allowManagement` to `true` only after the exact target’s pause and non-destructive shutdown are approved. `allowPublicDemo` reflects separate release approval after the owner views the deployed demo. The lifecycle script only restricts URLs. `allowScheduledTick` is for a separately approved due-job trigger. The cost watchdog does not issue wake requests in a healthy run. If the owner authorizes automatic grant removal for a dedicated TypeSafeAI connector, add `connector` with `id`, `label`, and `removeGrant: true`. The label must start with `ghostme-` and the connector policy and authorized Sprite inventory must establish the grant’s scope. [Fly connector access policy](https://docs.fly.io/sprites/concepts/connectors)

3. Refresh the billing observation before deployment, before substantial cloud testing or release, and daily while active. From the approved Fly organization’s Billing and Cost Explorer pages, record `observedAt`, `cycleStart`, `cycleEnd` as UTC ISO strings, `plan`, `grossUsageUsd`, `remainingAllowanceUsd`, and optional `promotionalCreditsUsd` and `meteredThrough`. Use gross organization spend before credits. Write a complete replacement file before moving it over `billing.json` so a scheduled read cannot see an in-progress edit. If you cannot establish remaining allowance or data freshness, leave the observation absent and handle the resulting budget pause. The November observation becomes invalid at the billing-cycle boundary, even if less than 24 hours old. Check TypeSafe spend separately in [TypeSafe Console](https://console.typesafe.ai/) → **Settings → Usage**. [Fly Billing](https://docs.fly.io/about/billing), [organization CPU/RAM usage API](https://docs.fly.io/sprites/api/usage/read-organization-usage), [connector usage coverage](https://docs.fly.io/sprites/api/connectors/get-a-connectors-usage)

   The watchdog reports documented Sprites CPU and reserved memory usage when available. Those samples exclude billing totals, remaining allowance, bandwidth and storage. The Fly gateway spend endpoint covers provisioned and platform connectors. Check TypeSafe’s bring-your-own-key workspace billing separately. [Fly usage documentation](https://docs.fly.io/sprites/api/usage/read-organization-usage), [Fly connector usage documentation](https://docs.fly.io/sprites/api/connectors/get-a-connectors-usage)

4. In the selected local project, run `node scripts/lifecycle.mjs preflight` to read identity, Sprite URL access, resource inventory, and available metering. `preflight` performs no writes, scheduled dispatch, service introspection, or shutdown. Validate the available permissions with non-destructive tasks from the actual desktop automation environment before public release. Then run `node --test test/lifecycle.test.js` locally. Fixture tests cover UTC guards, exact target checks, private rollback, missing telemetry, bounded retry, partial failures, independent tick authorization and non-destructive idempotency.

## Install in the desktop app

1. Open the GhostMe local project folder in the desktop app. Open **Scheduled** in the sidebar. Create a **standalone** scheduled task for each of the prompts below. You can also ask from the project chat to create each as a standalone local scheduled task. Select the canonical local project checkout. A separately created worktree will not have the private `.ghostme/lifecycle/` configuration. [Codex project-scoped Scheduled tasks](https://learn.chatgpt.com/docs/automations?surface=app)
2. Use the existing three GhostMe tasks if they are visible. Create only a task that is missing. Set the schedule from the table. If the installed editor uses custom recurrence, select a two-hour interval for the watchdog and daily at the indicated time for date-guarded shutdown and verification. Confirm that the editor displays America/New_York local time and the correct next run. Use your default local permission profile if it allows the narrow project and provider access these tasks need unattended.
3. Before activating the management schedules, use the same local standalone task execution environment to run the following read-only preflight prompt. Create a temporary verification schedule if the desktop app has no manual run control. In the temporary task result, verify the actual project directory, Node, authorization, and identity. Retire the temporary task after verification.

   ```text
   In the selected local GhostMe project checkout, run node scripts/lifecycle.mjs preflight. Verify that the GhostMe Sprite identity, billing observation and read-only inventory were accessible. Do not call any other lifecycle command or make remote changes. Report the execution time and any required permission or owner action.
   ```

4. Confirm the names, schedules, execution environment, and read-only smoke-test result in **Scheduled**. In the deployment record, note the tested account, authorized controls, and any steps that still require manual review. If a fresh authenticated desktop run cannot complete the preflight, keep the deployment private and arrange the owner’s manual shutdown. The in-app expiry blocks work even if the host computer is asleep, while only Fly management can change the provider URL or stop its service externally.

### Authorized autonomous wake

Recurring mailbox wakes are currently disabled for private review. Owner checks run through the private app, and the budget and shutdown tasks remain active.

When approving a bounded recurring worker wake, set `allowScheduledTick` and add `workerWake` with an approved UTC `firstAt`, `everyHours: 6`, and `maxWakes: 16` in the ignored target record. The watchdog first checks billing, the authorization, the immutable target, and the inventory. It sends at most one authenticated wake for each eligible slot and persists its dispatch before issuing it. The app may sleep between jobs. A timed-out delivery is ambiguous and is left to the next slot. Verify a real wake with the private dashboard closed before claiming hosted autonomy.

### GhostMe Cost Watchdog prompt

```text
In the selected local GhostMe project checkout, run node scripts/lifecycle.mjs watchdog once. Report the result, billing data freshness, observed gross use, estimated gross use, resource changes, and any owner action. Distinguish Fly usage estimates and residual storage from any separate TypeSafe charges. Use only the script’s scoped shutdown action. If credentials or evidence are unavailable, report the gap and exact manual remediation from docs/AUTOMATIONS.md. Never restart, purchase, publish, create or destroy resources. Keep the task in place until successful final verification or the controller reports that bounded recovery is exhausted.
```

### GhostMe Automatic Shutdown prompt

```text
In the selected local GhostMe project checkout, run node scripts/lifecycle.mjs shutdown once. The script enforces the December 2, 2026 05:05 UTC start guard and performs a non-destructive shutdown on the approved immutable Sprite. Report whether the URL was restricted, the app marker and trigger lock were saved, services and sessions stopped, and whether any retained storage remains billable. Report incomplete steps and manual remediation from docs/AUTOMATIONS.md. Preserve required state and avoid destructive cleanup.
```

### GhostMe Final Verification prompt

```text
In the selected local GhostMe project checkout, run node scripts/lifecycle.mjs verify once. The script enforces the December 2, 2026 14:00 UTC start guard and retries only the approved non-destructive shutdown steps if needed. In the result, distinguish verified shutdown, unavailable observations, potential storage exposure and charges that may still be settling. If shutdown is verified and the three GhostMe schedule identities are available, pause the GhostMe Cost Watchdog, GhostMe Automatic Shutdown and GhostMe Final Verification tasks. If retiring them is unavailable, tell the owner which tasks to pause in Scheduled. If shutdown remains unverified, report the remaining bounded recovery or manual steps. Do not restart or destroy the Sprite.
```

## Shutdown verification and manual recovery

For an owner-initiated early shutdown, `node scripts/lifecycle.mjs emergency` uses the same non-destructive controller. It records a durable local trigger lock before remote changes, checks immutable identity, restricts the URL, runs the app-side checkpoint marker, stops the named service and terminates active GhostMe project sessions. It verifies the service status and reports other open sessions. If TypeSafe connector grant removal was approved and the scope can be verified, it removes that grant. Each transient operation gets at most three attempts inside a four-minute management window. Scheduled recovery is limited to four runs. Completed shutdown is verified from the recorded outcome and the current control-plane metadata when the same Sprite is warm or cold. [Sprite service lifecycle](https://docs.fly.io/sprites/concepts/services), [Sprite session lifecycle](https://docs.fly.io/sprites/api/exec/list-exec-sessions)

If a step fails, review `.ghostme/lifecycle/results.ndjson` for the exact operation. Confirm the immutable ID shown in the target record using the scoped read command above, then restrict the Sprite URL using the approved account. If a separate public service grant remains, restrict it from the Fly dashboard. Read service state and close remaining GhostMe terminal sessions and proxies. Retry the authorized `emergency` command when connectivity or authorization is restored. Remove a GhostMe-only TypeSafe connector grant in the dashboard if automated grant verification failed. Review the invoice preview and live resource inventory after billing data settles. The default leaves the Sprite filesystem and checkpoints intact, so storage can keep accruing. [Fly service status](https://docs.fly.io/sprites/api/services/get-service), [Fly access config](https://docs.fly.io/sprites/cli/commands#sprite-config-update), [Fly Sprite storage pricing](https://fly.io/sprites/)

## Deployment verification on November 28, 2026

The exact GhostMe Sprite is pinned. The shutdown and final verification tasks are active. The owner paused the watchdog and recurring mailbox wakes during private review. A temporary standalone local task completed the read-only preflight at 19:59 UTC. It verified the Mac runner, CLI authorization, immutable target, private provider access, resource inventory, and recorded billing observation. A second scheduled test delivered the allowlisted worker wake at 20:08 UTC from a warm-suspended Sprite with the dashboard closed. The owner worker ran and persisted a new poll checkpoint. A separately invoked authenticated cold trigger at 20:22 UTC processed a due poll and preserved the completed FitTrack timeline. The controller retries transient identity reads while issuing each authorized runtime call once. The temporary verification task was paused. The shutdown and final verification retain their real UTC guards, and both returned not due when exercised early. Keep Codex awake and authorized through final verification. Recheck the billing observation before the conservative watchdog reserve reaches the cutoff. [Current evidence](../STATUS.md)
