# Private Sprite deployment

Run the deployment from the canonical GhostMe checkout. The commands use the registered Fly and Sprites CLIs and keep account credentials outside GhostMe. The application installs to `/home/sprite/ghostme` with the persistent SQLite and control files in `/home/sprite/ghostme-runtime`. No Fly Machines or auxiliary services are required.

1. Verify the owner-approved billing baseline and the exact organization in [manual setup](../MANUAL_SETUP.md). Establish the GhostMe target file and billing observation described in [AUTOMATIONS.md](AUTOMATIONS.md). Before creating the resource, leave `spriteId` unset and record the verified predeployment inventories.
2. Once the owner explicitly approves the residual billing risk, securely complete Sprites authentication, then create `.ghostme/lifecycle/deploy-approval.json` with mode `0600`. Use the approved values and timestamp. For example:

   ```json
   {
     "privateProvisioningApproved": true,
     "billingRiskAccepted": true,
     "spriteOrg": "<verified-sprite-org>",
     "flyOrg": "<verified-fly-org>",
     "spriteName": "ghostme",
     "limitUsd": 3.0,
     "approvedAt": "<approval-time-in-UTC>",
     "typeSafeApproved": false
   }
   ```

   Only set `typeSafeApproved` to `true` when the owner has approved the inference use and completed the official connector. Add `typeSafeEndpoint` with the connector's credential-free gateway base. The TypeSafe API key belongs in the Fly connector UI. Keep auto-recharge off unless the owner explicitly approves funding behavior.

3. Generate a private review credential on the owner host. The deployment uses the HTTP Basic username `ghostme` with this password. It is separate from the platform restriction.

   ```sh
   umask 077
   mkdir -p .ghostme/lifecycle
   node --input-type=module -e "import {randomBytes} from 'node:crypto'; console.log(randomBytes(32).toString('base64url'))" > .ghostme/lifecycle/deploy-password
   ```

4. Package and inspect locally. The allowlist excludes Git history, private data and configuration, tests, and development artifacts.

   ```sh
   npm run check
   npm test
   npm run test:e2e
   node scripts/deploy-sprite.mjs package
   node scripts/deploy-sprite.mjs preflight
   ```

5. With explicit approval and a fresh billing observation, create one Sprite, pin its immutable ID, and verify the provider URL is private. If creation is interrupted, inspect the actual inventory and reconcile the recorded attempt before taking another action.

   ```sh
   node scripts/deploy-sprite.mjs create
   ```

6. Grant the dedicated TypeSafeAI connection access only to the approved Sprite using the GhostMe name prefix and project label. Complete its approval and gateway entry. Install the exact package and inspect the private app.

   ```sh
   node scripts/deploy-sprite.mjs install
   node scripts/deploy-sprite.mjs verify
   sprite proxy -o <verified-sprite-org> -s ghostme 3001:8080
   ```

7. Open `http://127.0.0.1:3001`, authenticate using the local review password, and activate the synthetic mission. Record a successful Jev decision from the hosted application, gateway identity, model, typed result, token counters and latency without exposing the password or gateway connection ID. A successful models-list read alone does not verify inference. Repeat after a confirmed restart and test a due job through the authorized management trigger after closing dashboard tabs and unused sessions.
8. Verify the three native Codex tasks from the actual local scheduler using the read-only preflight, then enable them for the approved resource. See [AUTOMATIONS.md](AUTOMATIONS.md). Leave the Sprite authenticated until the owner reviews the actual demonstration and expressly approves public synthetic access.

At the budget guard or expiry, the in-app runtime blocks new work and stops asking for a Sprite Tasks hold. Use the preapproved external shutdown routine to also disable the trigger and service. It preserves the Sprite and its data. Existing storage and already accrued usage can remain billable. Full resource destruction requires separate approval for the exact resource and a verified backup.

If the owner later approves public synthetic access, record that decision separately. Refresh billing, verify the scheduled shutdown and public quotas, stage the synthetic-only runtime with `GHOSTME_PUBLIC_DEMO=1` while the provider URL remains authenticated, and confirm that owner operations are unavailable on the hosted hostname. After that preflight, apply the documented public URL setting and exercise the anonymous workflow. If a check fails, restore `sprite` URL auth and pause work. See the [Sprite CLI access settings](https://docs.fly.io/sprites/cli/commands#sprite-config-update).

## Final sprint setup

The live transport uses the two selected inboxes from the existing AgentMail connector. In the ignored deployment approval record add `agentMailEndpoint`, `agentMailUserInbox`, and `agentMailBusinessInbox` together. Keep the provider key in Fly's connector configuration. The deployment validates the private Sprite origin, confirmed gateway host, and distinct inbox identifiers before copying the allowlisted app and private environment. [AgentMail runtime and review](AGENTMAIL.md)

For the owner-approved automatic launch demo, `agentMailAutoUnsubscribeInbox` in the private approval record must exactly match `agentMailUserInbox`. The runtime reads the same value through `GHOSTME_AGENTMAIL_AUTO_UNSUBSCRIBE_INBOX`. An update of the existing private service must apply the allowlisted package and that owner-only environment together after the owner clears launch. The setting activates the private standing preference before the first scan and preserves later changes made in Settings. [Startup verification](../STATUS.md#private-external-inbox-evidence)
