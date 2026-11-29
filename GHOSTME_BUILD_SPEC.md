# GhostMe — Hacksgiving master build specification

**Version 2.3 — Approved build brief with private-by-default deployment, spending protection and automatic expiration**  
**Competition:** Fly.io Hacksgiving 2026  
**Build window:** November 23–29, 2026  
**Submission deadline:** Midnight Pacific, Sunday, November 29, 2026 (confirm the official submission cutoff during preflight).

**Unsubscribe. Delete. Disappear.**

This document consolidates the original build specification, persistent-autonomy amendment, and mandatory infrastructure and spending protections, native Codex Automations for deployment expiration, and private-by-default application access with an owner-controlled release gate. Sections 3.1, 3.2 and 3.3 govern every deployment and runtime decision; they take precedence over conflicting instructions. No cost target in this document constitutes permission to spend. It is the governing implementation brief for Codex and includes the owner's manual setup checklist, launch prompt, acceptance criteria, demo plan and submission materials.

## Quick start for the owner

1. Put this file in the root of a new `ghostme` repository. Keep the filename `GHOSTME_BUILD_SPEC.md`.
2. Start Codex in that directory. Use Goal mode if available, with the following command. Otherwise, submit the same instructions as a normal Codex prompt.
3. Complete the account and access checklist in Part II while Codex works on unblocked implementation tasks.

```text
/goal Build, test, deploy, and prepare GhostMe for Hacksgiving according to GHOSTME_BUILD_SPEC.md v2.3.

Prioritize shipping a genuinely persistent autonomous unsubscribe agent running on a real Fly.io Sprite with verified TypeSafe AI connector usage, a credential-free synthetic demo, durable preferences, autonomous action execution, and exception-based supervision.

After the core agent is deployed and verified, implement real Gmail metadata-only connectivity, forgotten account discovery, and a complete personal data deletion request lifecycle.

Inspect the environment and consolidate all required manual account setup and authentication steps immediately. Continue implementing around credential blockers rather than stopping all work.

Execute the implementation, run the tests, exercise the deployed product, fix defects, maintain progress documentation, and prepare submission materials.

Continue until the mandatory acceptance criteria and as many target acceptance criteria as possible are satisfied, or a genuine external blocker prevents further meaningful progress.

Before provisioning anything, complete the billing preflight in Section 3.1. Use at most one Sprite, zero conventional Fly Machines, local development, a conservative $3 estimated Fly.io usage cutoff, and tested budget circuit breakers. Obtain owner approval of the billing preflight before private deployment. Keep the Sprite authenticated and private until the owner reviews the actual demo and separately authorizes public synthetic-only access under Section 3.3. Do not incur unapproved charges, expose credentials, fabricate results, or publish the hackathon submission without authorization.

Configure and test native Codex Automations for the two-hour cost watchdog, December 2 automatic shutdown, and final verification described in Section 3.2. Reuse existing Fly.io authorization; no GitHub Actions or paid scheduling services. Implement the application-level expiration fallback before public exposure. Do not destroy the Sprite automatically unless I separately authorize the exact target and verified backup.

A public GitHub source repository is permitted from the start after a secret and private-data review; this does not authorize public application access or publication of the hackathon submission.

Build the product, not just the plan.
```

## Key decisions

| Decision | Direction |
|---|---|
| Product philosophy | Delegate an objective, not individual tasks |
| Agent autonomy | Default experience after initial authorization |
| Persistent operation | Mandatory |
| Runtime intelligence | TypeSafe AI / Jev |
| Development intelligence | Codex |
| Email provider | Agnostic, with synthetic and Gmail implementations |
| Public demonstration | Synthetic data, real agent execution; private until owner review and explicit release approval |
| Source repository | Public permitted from the start after secret/privacy checks; independent of application access |
| Real Gmail integration | High priority |
| Data deletion requests | High priority |
| Account closure | Stretch goal |
| Human interaction | Exception-based supervision |
| Additional AI subscriptions | Not required |
| Infrastructure | Maximum one Sprite with persistent SQLite; zero conventional Fly Machines |
| Spending protection | P0; $3 conservative gross usage cutoff, global quotas, owner-controlled shutdown; no provider-enforced cap assumed |
| Deployment expiration | December 2, 2026, 12:05 AM EST (05:05 UTC); earlier shutdown at budget cutoff |
| Lifecycle management | Native Codex Automations on owner’s awake computer; existing Fly MCP/CLI; no GitHub Actions |
| Target | Grand Prize — $2,500 |

---

# Part I — Master Codex prompt

## 1. Mission and execution objective

Build, test, deploy, and prepare GhostMe for submission to Fly.io Hacksgiving 2026.

Act as the founding engineer, product designer, security engineer, QA engineer, and deployment engineer.

You have substantial autonomy over implementation decisions. Optimize for delivering a working, polished, differentiated product within the hackathon deadline.

Do not stop at planning, architecture diagrams, scaffolding, mockups, or recommendations.

Implement the application, execute its workflows, test its behavior, inspect the results, fix defects, and deploy it to a real Fly.io Sprite.

The minimum acceptable outcome is a genuinely persistent autonomous unsubscribe agent. The target outcome additionally includes real Gmail connectivity, forgotten account discovery, personal data deletion requests, and persistent privacy case management.

Continue working until the acceptance criteria are satisfied or a genuine external blocker prevents further meaningful progress.

## 2. Product vision

**Product name:** GhostMe  
**Tagline:** Unsubscribe. Delete. Disappear.  
**Product category:** Autonomous personal digital footprint guardian.

**Core value proposition:** Most unsubscribe tools help users clean their inboxes. GhostMe helps users clean their digital lives.

GhostMe continuously discovers unwanted relationships with companies, removes unwanted subscriptions, identifies forgotten accounts, investigates data deletion procedures, and manages authorized privacy cleanup activities.

The user delegates an ongoing objective rather than manually reviewing and executing hundreds of individual tasks.

**Product promise:** Set it up once. GhostMe handles the rest.

**Privacy promise:** An agent that helps erase your digital footprint without creating another one.

GhostMe is not a chatbot, email client, static recommendation engine, or traditional unsubscribe dashboard. It is a persistent personal agent that observes, evaluates, acts, verifies, learns, and continues working toward its owner's objective.

## 3. Hackathon requirements and constraints

Competition: Fly.io Hacksgiving 2026. Build period: November 23–29, 2026. Submission deadline: Midnight Pacific on November 29, 2026, subject to confirmation against the official instructions.

Mandatory requirements:

- The agent must actually run on a Fly.io Sprite.
- The running agent must meaningfully use at least one official Sprites Connector.
- The submission must include a code link, demonstration, and short product description.
- The project must be built during Hacksgiving.

Our primary runtime connector is TypeSafe AI's Jev decision model. Our development agent is Codex.

Do not assume availability of a separately billed OpenAI API account, Ollama Cloud subscription, AgentMail account, or other paid AI provider.

Target Fly.io's Free plan and minimal inference expenditure. Do not purchase subscriptions, add paid infrastructure, fund accounts, or incur unapproved charges. Do not sacrifice the working core product to implement unnecessary integrations.

Official references:

- https://fly.io/hacksgiving/
- https://fly.io/sprites/jev/
- https://fly.io/sprites/ecosystem/
- https://fly.io/connectors/
- https://fly.io/mcp/
- https://fly.io/run-agent-code/
- https://docs.sprites.dev/

Read current official documentation before implementing integrations. Verify actual SDK interfaces, API contracts, connector configuration, service management, pricing constraints, and deployment mechanisms. Do not invent endpoints, connector capabilities, or CLI commands.

## 3.1. P0 — Mandatory infrastructure and spending protection

**This section supersedes any conflicting implementation, deployment, or availability instructions.** The owner's target is zero additional Fly.io charges. Persistent autonomy must be bounded and event-driven, not an excuse to keep compute running indefinitely.

### Billing risk and preflight

The Free plan terms discussed on November 27, 2026 are that an eligible organization with a payment card receives $5 of monthly included usage, then automatically converts to uncapped Pay As You Go when the allowance is exhausted. The entire month's usage may become billable on conversion, rather than only the excess. The plan does not automatically shut resources down at the threshold. The previously identified $1 one-time trial credit (without a card, expiring after seven days), possible additional $30 promotional Sprites credit for eligible new organizations with a card, three-Sprite/three-Machine plan limits, and warning at $1 remaining are account- and policy-dependent; verify all details in the current documentation and the owner's dashboard. Do not assume promotional credits prevent conversion or constitute a hard cap.

References to verify before provisioning:

- https://docs.fly.io/about/free-plan
- https://fly.io/dashboard/
- https://docs.sprites.dev/
- https://fly.io/hacksgiving/

Before deploying or making the Sprite public, provide an owner-readable preflight report in `MANUAL_SETUP.md` and `STATUS.md`:

- Current organization, billing plan, cycle dates, gross accumulated usage, and remaining allowance.
- Promotional credits, eligibility, expiration, restrictions, and whether they affect the conversion threshold. Report credits separately from gross usage.
- Inventory of existing resources and other organization-wide usage.
- Estimated incremental deployment and demo costs, including storage, bandwidth, and independent connector charges.
- Verified billing/usage monitoring capabilities and the freshness of the data. Investigate documented APIs; do not invent endpoints. If programmatic billing information is unavailable, require a manual dashboard check and use conservative estimates.
- Configured limits, circuit breaker test results, scheduling behavior, emergency shutdown instructions, and Section 3.2 Codex automation/expiration preflight and required owner permissions.

Obtain explicit owner authorization before creating the private Sprite, after explaining that zero charges cannot be guaranteed. Obtain separate explicit public-release approval after demo review under Section 3.3. Build locally while awaiting authorization. A deployment that would exceed the configured safety budget must remain blocked until the owner explicitly approves a revised budget; do not automatically change plans or authorize spending.

### Infrastructure constraints

- Use the existing designated personal Free-plan organization. Do not create additional organizations without authorization.
- Provision at most one Sprite and zero conventional Fly Machines. Do not enable autoscaling.
- Use SQLite on the Sprite; no managed database, paid extension, dedicated IP, external storage, or other paid infrastructure without separate approval.
- Do not change the billing plan, purchase credits, use agent payment capabilities, or fund accounts without explicit approval.
- Develop, build, seed fixtures, and run automated tests locally wherever practical. Deploy only for real integration verification and the demonstration.
- Keep Fly management credentials in the authorized development/owner environment, never in the GhostMe runtime. Scope access to this project's resources where supported.

### Budget constraints

- Default `FLY_ESTIMATED_USAGE_LIMIT_USD=3.00` (proposed application-side gross usage cutoff for the billing cycle, not a hard provider limit or authorization to incur charges). Include existing organization-wide gross usage, not only GhostMe's incremental estimate. Reserve a conservative margin for reporting delays, shutdown, storage and other charges. Use a lower cutoff if available allowance is smaller.
- Check current billing and credits before deploying, before substantial cloud testing or opening the public demo, and daily during the hackathon. If billing information cannot be checked reliably, do not assume unused allowance.
- Meter or conservatively estimate CPU, RAM, hot/cold storage and bandwidth. Track live TypeSafe usage separately; require owner approval for funding and set explicit global and per-session request/token/spend limits. A Fly credit does not necessarily cover third-party inference.
- Use published rates checked during preflight. Illustrative rates from the preceding discussion: CPU $0.0385/CPU-hour; RAM $0.021875/GB-hour; hot storage $0.000683/GB-hour; cold storage $0.000027/GB-hour. For active hours H in a 24-hour period, average active CPU C, RAM R and storage S, illustrative daily gross resource cost = H × (C × 0.0385 + R × 0.021875 + S × 0.000683) + (24 − H) × S × 0.000027. This is not a bill prediction, excludes bandwidth and other services, and must be revised if metering assumptions differ.
- Stop nonessential cloud work and additional deployments before the budget threshold is reached. Treat missing/stale budget telemetry as a reason to pause expensive actions until a fresh conservative assessment is available.
- Never represent a local circuit breaker, a credit balance, payment card limit, or a billing notification as a provider-enforced hard cap. A payment decline does not erase charges already incurred.

### Runtime cost protection

- Use bounded event-driven or scheduled execution; permit the Sprite to sleep when idle. Do not use continuous keep-alive requests, high-frequency polling, or an always-on scheduler merely to keep the Sprite awake.
- Verify the actual service restart and wake-up mechanisms. Use an authenticated, bounded external trigger only if supported, necessary and within approved cost limits. Do not assume timers run during suspension.
- Close unused terminal sessions and network connections. Default to one concurrent agent job globally, with a maximum five-minute execution window per cycle and durable checkpointing. Bound retry counts, request timeouts, and per-cycle work.
- Cache TypeSafe classifications and avoid repeating inference for unchanged profiles. Limit calls for evaluation, test runs, and demo advances as well as normal jobs.
- Set persistent global and per-session quotas for public demo sessions, request rate, dataset size, simulated time advancement, active jobs, storage, and inference. Enforce global limits server-side so opening a new session or restarting cannot bypass them. Set expirations and cleanup for demo data without deleting required owner data.
- Remember that anonymous HTTP traffic may wake a sleeping public Sprite before application rate limiting can run. Use provider-side access restrictions or other verified free controls when available. Disable public access if costs or traffic become unsafe; do not rely solely on an in-app pause.

### Durable budget circuit breaker

Implement a persistent budget state checked before dispatching new work, calling inference, or processing expensive demo requests. Include both a conservative cost estimate and hard application quotas (requests, time, concurrency, storage). Update counters atomically; reserve budget for pending operations to avoid concurrent overshoot. On budget exhaustion or unreliable budget state:

1. Pause autonomous processing and prevent new inference or expensive demo operations.
2. Checkpoint pending tasks and preserve preferences, cases, and history.
3. Show a truthful `budget-paused` state and reason, last successful run, relevant usage estimates, and remaining configured limits.
4. Do not automatically resume at restart, on a new visitor session, or on a new billing cycle. Require explicit owner authorization after reviewing actual usage and credits.
5. Disable scheduled triggers and restrict public access via an authorized external owner/management mechanism where supported. The app must not hold privileged Fly management credentials to perform this step.

The circuit breaker does not eliminate charges from public wake-ups, active work already in progress, bandwidth, retained storage, or delayed metering. Document these limitations. Preserve the owner's ability to pause or revoke autonomy immediately.

### Emergency shutdown and acceptance criteria

Provide a documented owner-controlled shutdown procedure in `MANUAL_SETUP.md` and the README: disable all external triggers; restrict public access; stop active workloads and close sessions using documented tooling; revoke unnecessary deployment credentials; preserve/export required state; inspect remaining billable resources. Provide a distinct destructive cleanup procedure for deleting the Sprite only after explicit owner confirmation and backup verification. Never automatically destroy project data unless the owner has separately and explicitly authorized scheduled destruction of the exact Sprite after verified backup; the default is non-destructive shutdown.

Verify the budget circuit breaker, global quotas, one-job concurrency, timeouts, persistence after restart, and budget-paused behavior with local automated tests before public deployment. Verify actual billing status and emergency access controls during deployment preflight. If limits cannot be tested or cost exposure cannot be bounded acceptably, continue local development and report the deployment blocker rather than ignoring it.

## 3.2. P0 — Native Codex Automations and automatic deployment expiration

**This section supersedes conflicting availability, scheduling, and cleanup instructions.** GhostMe is a temporary Hacksgiving deployment. Winners are expected to be announced December 1. The owner is comfortable leaving their computer and Codex desktop app running to manage the deployment. Do not introduce GitHub Actions, another paid scheduler, or a separate cloud management service for this purpose. GitHub remains the source-code repository.

### Fixed expiration and precedence

- Default `DEPLOYMENT_EXPIRES_AT=2026-12-02T05:05:00Z` (December 2, 2026 at 12:05 AM America/New_York, EST).
- The Section 3.1 conservative $3 estimated gross Fly.io usage threshold takes precedence: shut down earlier if reached, or pause when usage cannot be safely assessed. The monthly billing-cycle rollover must not reset a tripped breaker or extend the deployment.
- Expiration and budget shutdown override public availability, judging, and the autonomous cleanup mission.
- No automatic restart, redeployment, or resource recreation after a budget shutdown or expiration. Extending the date requires explicit owner approval, fresh billing preflight, and synchronized updates to application configuration and all automations.
- Default to non-destructive shutdown. Automatic permanent Sprite destruction is **disabled** unless separately authorized by the owner for the exact GhostMe Sprite, after successful secure backup verification. Approval to deploy or shut down does not authorize destruction.

### Management architecture and preflight

Use native Codex Automations in the owner's desktop app and the already-authorized Fly.io MCP or Sprite CLI integration. The management automation must run independently of the Sprite and of GhostMe's own task loop. Keep management credentials out of the deployed application. Use the narrowest available authorization and verify the designated organization and immutable resource identifier before every mutation. Do not operate on unrelated resources.

Reference: https://developers.openai.com/codex/app/automations (verify current product behavior, scheduling and permissions before use).

Determine whether the installed Codex version supports programmatic creation of local automations, one-time schedules, local project execution, the required Fly MCP/CLI tools, notifications and permitted unattended execution. Configure these directly if supported. If an owner UI step is necessary, provide exact click-by-click instructions and ready-to-paste automation prompts; do not invent an automation API or claim the schedules are installed before verifying them. If one-time scheduling is unavailable, use the supported recurring cadence with a persisted UTC not-before guard and idempotent completion marker; disable the recurring automation when its purpose is complete. Account for schedule delays, app restarts, worktree behavior and authentication expiry. Use stable absolute paths or the correct project context; do not store credentials in source control.

Before enabling public exposure, run non-destructive end-to-end preflight tests from the actual automation execution environment, confirming project access, target identity, Fly read access, scheduling configuration and availability of the authorized management operations without an interactive prompt. Review the intended shutdown commands and permissions with the owner. Test state transitions against fixtures; do not destroy a live Sprite or disrupt unrelated infrastructure to test. If the automation cannot run unattended, keep the deployment private or local until the owner explicitly accepts a documented alternative/manual shutdown plan. Do not silently fall back to GitHub Actions.

### Automation 1 — GhostMe Cost Watchdog

Schedule every two hours from deployment through December 2, 2026 (America/New_York). Stop after successful shutdown/final verification; if shutdown fails, retain only the bounded recovery checks and notify the owner. The watchdog should query management/billing data without waking the Sprite whenever possible; never keep the Sprite alive merely to monitor it.

At each run:

1. Inspect available Fly.io billing, gross usage, credits, plan, data freshness and resource inventory using documented interfaces. Include other organization usage in the budget assessment without modifying unrelated resources.
2. Confirm no more than the authorized GhostMe Sprite and no new conventional Machines or paid resources have been provisioned by this project.
3. Check the application budget state and conservative cost estimate if obtainable without unnecessary compute. Use the documented resource rates and include storage, bandwidth and reporting lag. Do not infer that missing or stale billing data means zero spending.
4. If the $3 estimated gross usage cutoff (or the lower configured threshold) is reached, invoke the authorized non-destructive shutdown immediately. If exposure cannot be assessed safely, pause expensive activity and restrict public access; report the missing data and require owner review before resuming.
5. Report unexpected costs, changed plans, missing telemetry, authentication failures, or unexpected resources in the automation result; request owner attention as appropriate. Never purchase credits, upgrade plans, or create resources.
6. Persist a concise timestamped result and next action, without credentials or mailbox contents. Do not reset the breaker or restart an expired deployment.

### Automation 2 — GhostMe Automatic Shutdown

Schedule for December 2, 2026 at **12:05 AM EST / 05:05 UTC**. Run immediately if a delayed invocation occurs after that time. The same idempotent shutdown routine must also support an early budget-triggered shutdown or an owner-initiated emergency run.

1. Verify the designated organization and exact GhostMe Sprite identifier; refuse ambiguous targets. Persist the expired/shutdown state, and disable autonomous dispatch, demo mutation and TypeSafe inference.
2. Disable scheduled agent wake-up triggers. Restrict the public Sprite URL using documented management controls. Do not delay public access restriction or workload shutdown indefinitely because a backup is unavailable.
3. Checkpoint in-flight work within a bounded timeout; preserve necessary source code in the repository and export required application state securely if feasible. Never commit OAuth tokens, secrets, or real mailbox data to GitHub. Verify any required backup before destructive cleanup.
4. Stop registered Sprite services and terminate remaining active workloads and sessions using documented controls. If a management operation must briefly wake the Sprite, minimize that work and verify it can sleep again. Prevent new inference and unnecessary connector access; revoke project-specific credentials or disable connector grants only when authorized and without affecting unrelated projects.
5. Verify public access is restricted, scheduled triggers are disabled, services are stopped where observable, and the resource inventory is correct. Record the actual result and any remaining billable storage/resources. A successful app pause alone is not proof of infrastructure shutdown.
6. Retry transient failures with a bounded attempt count and backoff; report persistent failures to the owner with exact manual remediation. If already shut down, do not recreate, restart or otherwise wake the Sprite unnecessarily.
7. Only if the owner has explicitly preauthorized permanent destruction of this exact Sprite and required backup integrity has been verified, execute the separately documented destructive teardown and verify resource removal. If backup or authorization is missing, retain the stopped/private Sprite and report ongoing storage exposure.

### Automation 3 — GhostMe Final Verification

Schedule for December 2, 2026 at **9:00 AM EST / 14:00 UTC**.

- Verify that the expiration shutdown occurred and that public access, scheduled triggers, and application processing are disabled.
- Inspect Fly.io inventory, billing plan, accumulated charges, remaining resources and possible storage costs. Do not assume charges are final if metering is delayed.
- Retry only authorized shutdown operations if needed; never redeploy or broaden permissions. Report unresolved failures and manual steps to the owner.
- Disable or retire the project-specific watchdog and one-time shutdown/verification schedules when their work is complete. If a failure remains, give a clear bounded recovery plan and owner follow-up; do not silently leave perpetual automations running.

### Independent application-level expiration fallback

The deployed GhostMe application must check real UTC time against `DEPLOYMENT_EXPIRES_AT` on startup, worker dispatch, before external actions/inference, before expensive public/demo requests and periodically during an active cycle. After expiration, persist an `expired` state, reject new work, cancel/checkpoint pending tasks safely and expose only a lightweight status response where appropriate. The synthetic clock must never extend or override real expiration. An application restart or demo reset cannot clear the expired state. Keep the existing durable budget breaker and global quotas; expiration adds an independent time guard, not a replacement.

The in-app fallback does not revoke the provider URL, prevent every public wake-up, stop charges for retained storage, or guarantee service termination while the Sprite is suspended. Do not embed Fly management tokens to compensate. External Codex management and owner verification remain necessary.

### Owner requirements and limitations

Keep the computer plugged in, awake (not merely screen-on), connected to the internet, and the Codex desktop app running until final verification. Keep Fly authentication valid and ensure permitted actions do not require an interactive approval at the scheduled time. Confirm automation schedules and results in Codex. Local automations may fail or be delayed because of power loss, sleep, lost connectivity, expired auth, sandbox/approval requirements, app crashes, scheduling delays or Codex usage limits. Verify schedule semantics rather than promising execution at the exact minute. Schedule a separate owner calendar reminder for December 2 if desired; do not assume a reminder itself performs shutdown.

Document setup, manual emergency instructions, automation names, schedules, project/target identifiers, test results, last runs, outstanding permissions and known limitations in `MANUAL_SETUP.md`, `STATUS.md` and README. Never describe these safeguards as a guaranteed provider-enforced hard spending cap.

## 3.3. P0 — Private-by-default deployment and owner release approval

**This section overrides any instruction to expose the application publicly before owner review.** A public source repository does not imply a public application. Keep the deployed Sprite private throughout development, integration testing, deployment verification and owner demo review. Private deployment approval is not public-release approval.

### Private deployment and review

- Configure and verify authenticated Sprite URL access before serving the app; do not temporarily enable anonymous access for testing, OAuth setup, screenshots or convenience.
- Use authenticated local port forwarding or another documented authenticated access mechanism for owner review and automated tests. Verify the actual Sprite CLI commands, service port and access mode against current documentation. Close unused proxy sessions to allow sleep.
- For example, if the verified Sprite name is `ghostme` and the service listens on port 8080, confirm the following commands against the installed CLI before using them:

```bash
sprite use ghostme
sprite config update --url-auth sprite
sprite proxy 8080
```

- Open `http://localhost:8080` (or the verified forwarded address) to review the real deployed app. Keep the proxy bound to a local interface; do not open a public tunnel. For Gmail OAuth, use a documented private/local callback arrangement that satisfies Google's requirements; if unavailable, continue with the synthetic provider rather than make the app public prematurely.
- Verify anonymous requests cannot access the deployed application or its APIs. Keep Gmail and owner-only operations separately authenticated, including after public release.
- The GitHub source repository may be public from the start; no private-repository requirement or separate routine source-publication gate is needed for this project. Before any public push, review committed files and history for secrets, private data and sensitive configuration; use `.gitignore`, `.env.example` with placeholders, and secret scanning. Never commit OAuth credentials, tokens, API keys, real mailbox metadata, SQLite databases, private exports, owner-only URLs or access instructions containing credentials. Do not publish unrelated repositories or private materials.

### Owner review gate

Before changing Sprite URL access to public, present a review package containing:

- Private access instructions and a working demo walkthrough, screenshots and feature inventory.
- Automated test results, live TypeSafe connector verification, Gmail integration status and known limitations.
- Current billing, gross usage, credits and updated cost estimates; tested global quotas and budget circuit breaker.
- Verified native Codex Automation schedules and execution tests, expiration guard, shutdown instructions and residual cost risks.
- Security checks confirming isolated synthetic sessions and protection of private Gmail data, credentials and owner controls.
- Draft submission materials reflecting actual verified capabilities.

Ask for explicit approval to release the synthetic demo publicly. While awaiting approval, continue unblocked implementation, private testing, defect fixes and documentation. Do not interpret approval of the design, source repository, private deployment or billing preflight as approval to publish the app. If approval is absent or withheld, leave the app private and report the release gate as pending rather than claiming a public demo is live.

### Public release and rollback

After explicit owner authorization, and only while the approved cost budget and expiration permit:

1. Recheck billing, quotas, circuit breaker, native Codex watchdog and shutdown automations, application expiration, and emergency shutdown procedure.
2. Confirm that only the isolated synthetic experience will be anonymously accessible; deny access to real Gmail data, OAuth credentials, owner controls, private logs and management routes.
3. Enable public Sprite access using documented tools and test the actual anonymous demo and authorization boundaries. Record the owner approval, release time, public URL and verification results in `STATUS.md`.
4. If security, privacy, cost or expiration checks fail, restore authenticated access, pause work as appropriate and notify the owner. Do not automatically reopen public access without renewed authorization.

The $3 estimated usage circuit breaker and December 2, 2026, 12:05 AM EST expiration remain in force. Public release does not authorize extending the deployment, recreating resources or submitting the competition entry. Keep the final social post and official submission subject to separate owner approval.

## 4. Autonomous development instructions

Begin with environment inspection and integration preflight.

Inspect:

- Current repository and working directory.
- Available development tools, Codex capabilities and permissions.
- GitHub authentication.
- Fly.io authentication and Sprite management capabilities.
- Available MCP integrations.
- TypeSafe connector availability.
- Existing environment configuration and deployment options.

Create and maintain:

- `AGENTS.md` — durable project and engineering instructions.
- `BUILD_PLAN.md` — prioritized milestones and acceptance criteria.
- `MANUAL_SETUP.md` — actions requiring human intervention.
- `STATUS.md` — verified progress, blockers, assumptions, and next actions.
- `DECISIONS.md` — important architectural decisions.
- `SUBMISSION.md` — hackathon submission materials.

Immediately identify anticipated external account, authentication, authorization, credential, and billing requirements. Present them to me in one consolidated setup checklist.

For each manual step, specify:

1. The service and exact setup URL.
2. The action I must perform.
3. Why the action is needed.
4. Whether it is mandatory or optional.
5. Any known costs.
6. How credentials should be configured securely.
7. How you will verify successful setup.

Minimize interruptions. Only interrupt me when human participation is genuinely necessary, such as account registration, authentication, consent, billing approval, publishing, or consequential external actions. Do not ask me to paste passwords, keys, or OAuth tokens into chat.

If an integration is blocked by credentials, implement its documented interface, build tests using fixtures, and continue with other work. Do not allow Gmail authorization or another external dependency to block the synthetic demonstration. Return to blocked integrations once the necessary access becomes available.

Never claim an integration works unless it has actually been exercised successfully. Maintain incremental commits and a functioning application at each major milestone. Use parallel agents or independent workstreams where available and beneficial, but avoid introducing unnecessary coordination complexity. Prioritize completion and verification over architectural perfection.

## 5. Product philosophy — persistent autonomy

The primary product interaction is delegation of a standing mission.

> Continuously reduce my digital footprint. Remove unwanted marketing subscriptions, preserve newsletters about technology and travel, protect important accounts, investigate forgotten services, and manage my authorized privacy cleanup activities. Escalate uncertain or consequential decisions.

After initial authorization, GhostMe must independently:

- Observe new email metadata and relevant events.
- Identify new mailing lists and company relationships.
- Classify incoming communication.
- Apply standing user preferences.
- Unsubscribe from eligible unwanted mailing lists.
- Preserve wanted and protected communications.
- Monitor whether unwanted marketing returns.
- Discover potentially forgotten accounts.
- Investigate privacy and account deletion procedures.
- Prepare data deletion requests.
- Monitor previously authorized privacy cases.
- Schedule follow-ups.
- Incorporate explicit user feedback.
- Escalate exceptions.

The user should not need to approve every routine unsubscribe action. Autonomy must operate within explicitly authorized boundaries. The agent must never treat model confidence as authorization.

The public demo persona should have a predefined standing authorization policy so judges can experience autonomous behavior immediately. For real connected mailboxes, require explicit activation of autonomous capabilities before taking external actions.

## 6. Technical architecture

Preferred implementation:

- TypeScript throughout.
- React and Vite frontend.
- Tailwind CSS.
- Accessible, mature UI components where appropriate.
- Hono or Fastify backend.
- SQLite persistent database.
- Zod or equivalent runtime validation.
- Vitest unit and integration tests.
- Playwright end-to-end tests.
- Fly.io Sprite hosting.
- TypeSafe AI Jev runtime classification.

Prefer a single deployable application serving the frontend, API, agent worker, and simulated company services. Use a simple repository structure. Avoid unnecessary microservices, Redis, external databases, complicated orchestration, or infrastructure that increases cost and operational risk. Use mature dependencies and commit the lockfile.

### 6.1. Provider abstractions

Application logic must remain independent of mailbox and model providers.

Implement an `EmailProvider` abstraction supporting:

- Provider connection status.
- Paginated message enumeration.
- Metadata retrieval.
- Incremental synchronization where available.
- Provider capability discovery.
- Optional authorized email sending.
- Disconnect and credential revocation.

Initial implementations: `SyntheticEmailProvider` and `GmailEmailProvider`.

Potential future implementations: AgentMail, Outlook, and IMAP-compatible services. Do not implement additional providers unless the core application is complete.

Implement a `ClassificationProvider` abstraction supporting `TypeSafeClassificationProvider`, `RuleBasedClassificationProvider`, and test fixture implementations.

TypeSafe is the preferred runtime classifier. Fallback behavior must be explicitly identified in the UI and logs. Never present simulated or rule-based output as actual TypeSafe inference.

Keep classification, policy enforcement, execution, and persistent state separate.

## 7. P0 — Persistent agent engine

Implement a durable agent loop:

**Observe → Evaluate → Decide → Act → Verify → Learn → Schedule.**

The agent must progress independently of frontend interactions.

Persist the following in SQLite:

- Standing mission and authorization policy version.
- User preferences, protected senders, and mailing-list overrides.
- Known companies and mailing-list profiles.
- Observed events, pending tasks, and scheduled jobs.
- Recommendations, executed actions, and action outcomes.
- Outstanding exceptions and privacy cases.
- Audit history and provider synchronization cursors.

Implement durable task execution, resumable jobs, task leasing or equivalent concurrency protection, idempotency, bounded retries, backoff, error classification, cancellation, pause and resume, recovery from interrupted execution, and prevention of duplicate external actions.

Use efficient event-driven or scheduled execution rather than continuously invoking AI models. Apply Section 3.1 cost controls at every dispatch; a budget pause overrides the standing mission, scheduler, and demo clock.

### 7.1. Real autonomous operation

Support recurring agent execution independently of browser sessions.

Investigate documented Sprite lifecycle, service startup, scheduling, and wake-up capabilities during preflight. Implement and verify a reliable trigger mechanism that fits the available free resource allowance. If Sprites cannot reliably wake themselves for scheduled work, investigate a lightweight external authenticated scheduler or event-trigger mechanism. Do not introduce paid infrastructure without approval. Do not assume that in-process timers continue running while a Sprite is suspended.

Demonstrate:

- The application can process new work without the dashboard being open.
- Pending work survives application restart.
- Previously completed actions are not repeated.
- The agent resumes using persisted preferences and task state.
- Scheduled jobs are executed when their trigger becomes available.

If unattended wake-up cannot be verified, disclose the limitation prominently. Do not claim continuous or unattended monitoring based solely on a simulated clock.

## 8. P0 — Privacy-first email discovery

Scan mailboxes using metadata only wherever possible. Do not retrieve email bodies or attachments during initial discovery.

Normalize relevant metadata:

- Message identifier.
- Sender address and domain.
- Subject when necessary.
- Message date.
- Labels and folders.
- Current read/unread state.
- Starred or important state.
- List-ID.
- List-Unsubscribe.
- List-Unsubscribe-Post.
- Available sender authentication information.
- Account registration indicators.
- Transactional indicators.

Aggregate messages into mailing-list profiles rather than processing every email individually through an AI model. Preserve distinctions between marketing subscriptions, newsletters, account notifications, receipts, shipping notifications, security alerts, and personal correspondence. Do not assume all messages from one company belong to the same mailing list.

For each mailing-list profile, calculate relevant evidence:

- Historical email volume and frequency of contact.
- First and most recent contact.
- Current unread ratio and starred message count.
- Unsubscribe availability.
- Likely communication category.
- Evidence of an existing account.
- Evidence of recent transactions or active relationships.

Treat these as imperfect signals. Read/unread state does not prove engagement or lack of engagement. Lack of recent emails does not establish that an account is abandoned. Do not infer account deletion eligibility solely from communication frequency. Minimize retained raw metadata after aggregate profiles have been generated.

## 9. P0 — TypeSafe AI intelligence

Use TypeSafe AI's Jev decision model through the official Sprites Connector: https://fly.io/sprites/jev/.

Use documented TypeSafe SDKs and typed decision operations. Do not treat Jev as a general-purpose text generation model.

Use Jev for:

- Communication classification and mailing-list categorization.
- Assessing likely user preference and whether marketing is unwanted.
- Identifying account registration evidence and potential dormant accounts.
- Recognizing ambiguous cases and assessing whether additional review is required.
- Classifying privacy case responses where suitable.

Provide compact, sanitized profiles rather than sending entire messages.

An illustrative classifier input might contain:

```json
{
  "sender_category": "outdoor retail",
  "historical_messages": 342,
  "current_unread_ratio": 0.98,
  "starred_messages": 0,
  "recent_purchase_evidence": false,
  "unsubscribe_mechanism_present": true,
  "retail_promotions_preference": "remove",
  "explicit_mailing_list_override": null
}
```

This is a conceptual normalized input, not a claimed Jev API schema.

The classifier should return structured decisions using supported Jev operations. Do not fabricate model confidence or probabilities. Use actual model responses and distinguish model output from deterministic policy decisions.

Keep the real TypeSafe API key in Fly.io's connector configuration. Configure the SDK using the documented connector gateway URL. Do not place the real TypeSafe API key inside the Sprite if the connector provides credential injection.

Implement request and response validation, bounded retries, rate-limit handling, classification caching, stable profile fingerprints, provider health reporting, inference request counters, latency measurement, and usage and cost estimation where supported.

Do not send raw email bodies, personal identifiers, account identifiers, credentials, or unsubscribe tokens to TypeSafe.

Before processing real Gmail-derived information externally, verify applicable Google API data policies and TypeSafe's processing and retention terms. If compliance cannot be established, use local classification for Gmail and demonstrate live TypeSafe inference using synthetic profiles.

The deployed product must execute at least one verified live classification through the official Sprites Connector.

## 10. P0 — User preferences and standing authorization

Distinguish between communication classification and user preference. A marketing email is not necessarily unwanted. A newsletter is not necessarily wanted.

Support a compact preference model covering retail promotions, technology newsletters, travel deals, financial newsletters, restaurant promotions, job alerts, software marketing, social media notifications, and other subscriptions.

Each category supports **Keep**, **Review**, or **Remove**.

Also support explicit mailing-list overrides, protected senders, standing authorization for routine unsubscribe actions, approved exceptions, and autonomous operation pause and revocation.

User decisions override inferred preferences. When the user corrects a recommendation, persist the explicit preference and use it during future evaluations. Do not require model fine-tuning. Do not silently broaden standing authorization based on inferred preferences.

For the hackathon, prioritize a simple mission activation experience rather than elaborate onboarding. The synthetic persona should begin with clear preferences and authorized routine cleanup rules.

## 11. P0 — Deterministic action policy

Every external action must pass a deterministic policy engine. The AI classifier recommends actions. Application code determines whether they are allowed.

### Automatically permitted after standing authorization

- Metadata scanning, classification, aggregation, and preference application.
- Supported unsubscribe actions matching explicitly authorized rules.
- Monitoring previously unsubscribed mailing lists.
- Public research into account deletion procedures.
- Preparation of privacy request drafts.
- Monitoring approved privacy cases.
- Follow-ups within a previously approved scope.

### Require separate approval

- Initial submission of a personal data deletion request.
- Permanent account closure.
- Disclosure of sensitive personal information.
- Sending correspondence outside approved scope.
- Actions with meaningful financial consequences.
- New or expanded OAuth permissions.

### Protected or escalated by default

- Financial, healthcare, government, and employment-related communications.
- Security alerts, receipts, and delivery notifications.
- Personal correspondence.
- Accounts with unresolved financial or contractual obligations.
- Accounts with potentially valuable rewards, credits, or stored content.
- Suspicious or unverifiable senders.
- Conflicting user preferences.

A model's confidence cannot override a protected category or authorization boundary. Record the policy decision and relevant reasons for every action. Bind individual approvals to the exact action, target, and relevant request payload.

Revoking autonomy must prevent new autonomous actions and cancel pending actions that are no longer authorized.

## 12. P0 — Autonomous unsubscribe execution

Implement working unsubscribe functionality. Support standards-based unsubscribe mechanisms where safe and authorized.

Reference: https://www.rfc-editor.org/rfc/rfc8058.html.

Use RFC 8058 one-click unsubscribe POST when supported and appropriately authenticated. Use deterministic application code.

Implement:

- Validation of unsubscribe headers and sender authentication requirements.
- HTTPS destination validation.
- SSRF protection, DNS and destination IP validation, including protection against private, loopback, and reserved IP access.
- Redirect restrictions, timeouts, bounded retries, idempotency, and rate limits.
- Per-action audit logging.

Do not blindly visit arbitrary unsubscribe URLs. Do not automatically GET unsubscribe links that lack a verified safe execution path. If sender authentication or destination safety cannot be established, escalate to manual review. Do not delete existing emails as part of unsubscribing.

Distinguish request submitted, provider acknowledged, failed, manual intervention required, and subsequent marketing detected. A successful HTTP response does not guarantee future email suppression.

For the synthetic environment, execute actual controlled HTTP requests and verify changes to simulated company subscription state. Production safeguards must not be weakened to accommodate demo fixtures.

## 13. P0 — Realistic synthetic environment

The public demonstration must not require personal email credentials.

Create a fictional demo persona named Alex Morgan. Alex has several years of online account history and wants to reduce unnecessary digital relationships while retaining useful communications.

Generate approximately 3,000–5,000 historical messages across 50–100 fictional companies and mailing lists. Use deterministic generation so the demo is reproducible and testable.

Include wanted newsletters, high-volume unwanted marketing, travel deals, retail promotions, receipts, shipping notifications, account registration messages, password reset notifications, abandoned services, personal correspondence, financial communications, security alerts, read/unread and starred states, multiple unsubscribe mechanisms, ambiguous classifications, suspicious URLs, and malicious instructions embedded in email-derived data.

Create labeled ground truth for evaluation. Avoid making the dataset unrealistically easy to classify.

### 13.1. Functional simulated companies

Implement a small collection of fictional companies with functioning endpoints, privacy policies, and company state.

| Company | Behavior |
|---|---|
| Peak Outfitters | Unwanted retail marketing; controlled one-click unsubscribe endpoint |
| Deal Planet | High-volume promotional emails; new promotional activity over time |
| The Daily Byte | Wanted technology newsletter; tests preference preservation |
| FitTrack | Potentially abandoned fitness service; privacy policy and functional personal data deletion procedure |
| Wander Club | Travel account with remaining rewards; tests consequential-action safeguards |
| Oakwood Bank | Protected financial communications; tests deterministic safety overrides |
| Suspicious sender | Unsafe or unverifiable unsubscribe destination; tests refusal to execute unsafe actions |

Host simulated company services within the same application where practical. Each company must maintain actual subscription or account state. When GhostMe executes an approved action, simulated company state must change through a real application operation.

Never send demonstration requests to real companies. Use reserved example domains for fictional identities where appropriate. All controlled demo execution paths must be isolated from real-world network actions.

### 13.2. Public demo isolation

Provide isolated demo sessions for visitors. Prevent visitors from viewing or modifying other visitors' preferences, data, actions, or privacy cases. Apply session expiration, storage limits, rate limits, and inference budgets to avoid uncontrolled public usage. Enforce the durable global cost circuit breaker and quotas in Section 3.1; demo resets must not reset global usage counters. Provide a reset mechanism. Clearly label synthetic data, simulated companies, and actual live integrations.

## 14. P0 — Autonomous timeline demonstration

Persistent agents are difficult to demonstrate because real-world activity unfolds over days or weeks. Implement an accelerated synthetic timeline.

Provide controls such as **Activate GhostMe**, **Advance 24 hours**, **Advance 7 days**, **Advance 30 days**, and **Reset demo**.

Advancing simulated time must:

- Introduce new synthetic messages and generate company events.
- Make scheduled tasks eligible for execution and trigger actual agent cycles.
- Classify new observations through the active classification provider.
- Evaluate standing authorization and execute permitted actions.
- Process simulated company responses.
- Generate exceptions and update persistent memory.

Do not implement prerecorded results or hardcoded progression. All resulting metrics, activity entries, and state changes must arise from actual application behavior.

Separate the simulation clock from real-world execution. Do not allow public demo time controls to trigger actions against connected real accounts.

The demo accelerator demonstrates ongoing decision-making and state transitions. It must not be presented as proof of unattended real-world scheduling.

## 15. P1 — Real Gmail integration

Real Gmail connectivity is a major differentiator and a high-priority target. Implement the Gmail adapter early enough to discover authentication blockers, but do not allow it to prevent completion of the synthetic MVP.

Use official Gmail APIs and Google OAuth.

References:

- https://developers.google.com/workspace/gmail/api/auth/scopes
- https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list
- https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get
- https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/insert
- https://developers.google.com/identity/protocols/oauth2/web-server

Request the narrow `gmail.metadata` scope initially.

Implement OAuth authorization, secure callback handling, CSRF protection, secure OAuth state, token refresh, secure token storage, disconnect and revocation, paginated enumeration, bounded concurrency, rate-limit handling, metadata-only retrieval, partial response field selection, synchronization progress, and incremental synchronization where practical.

Do not use Gmail's advanced `q` search parameter with metadata-only authorization. Use supported label filters and pagination. Do not retrieve snippets, bodies, or attachments during metadata-only discovery. Do not silently escalate permissions.

### 15.1. Dedicated Gmail demo account

Do not use my personal Gmail account. Use a newly created Gmail account exclusively for GhostMe development and demonstration.

Create a separate seeding utility that generates RFC-compliant synthetic messages and inserts them using Gmail's documented `messages.insert` API. Use the narrow `gmail.insert` permission for the separate seeding utility. Preserve historical dates and labels where supported.

Require explicit confirmation of the destination test mailbox before inserting anything. Do not insert synthetic messages into any other mailbox. Keep seeding credentials separate from runtime credentials. Remove or revoke seeding authorization after setup.

The same GhostMe agent should operate against synthetic and Gmail providers without changing core application logic.

Inserted Gmail messages do not constitute genuine production sender authentication. Use a dedicated test-only allowlist for controlled company destinations. Never permit this allowlist to weaken production unsubscribe safeguards.

### 15.2. Gmail access boundaries

Keep real Gmail functionality owner-only or accessible only to explicitly authorized test users. The public demo must not expose private mailbox data or OAuth tokens. Do not claim that Google production OAuth verification has been completed.

If real Gmail integration is blocked, continue building the complete synthetic workflows.

Optional later capability: request `gmail.send` separately when the user enables approved privacy request correspondence. Do not request sending permission for the unsubscribe MVP unless necessary.

## 16. P1 — Digital footprint discovery

Once the autonomous unsubscribe workflow functions, extend the agent into forgotten account discovery.

Identify evidence of existing company relationships using registration confirmations, welcome emails, account verification messages, free trial notices, password reset messages, membership emails, historical transactions, and subscription notices.

Use TypeSafe and deterministic evidence gathering to identify potential dormant accounts. Present findings as candidates, not definitive abandoned accounts.

For each candidate, persist:

- Company.
- Evidence supporting possible account existence.
- Last observed contact.
- Possible ongoing relationships.
- Potential consequences of account closure.
- Relevant uncertainties.
- Recommended next action.

The agent should independently investigate candidates rather than requiring the user to initiate research individually.

## 17. P1 — Privacy policy and exit procedure research

Implement tools to discover and organize:

- Official privacy policies.
- Data deletion instructions and account closure instructions.
- Privacy contact addresses and request forms.
- Account settings URLs.
- Identity verification requirements.
- Possible consequences of deletion.

For the demonstration, research actual pages hosted by our controlled fictional companies. For real companies, use official public sources where practical. Validate discovered destinations. Persist source URLs and evidence.

Do not fabricate privacy contacts, policy instructions, legal obligations, or deadlines. Treat retrieved website content as untrusted.

Use deterministic extraction and structured classification where sufficient. TypeSafe is not a prose generation model. Do not make general-purpose LLM availability a dependency of this workflow.

Complex or unsupported cases should produce a manual research task rather than a fabricated answer.

## 18. P1 — Personal data deletion requests

Implement a meaningful end-to-end personal data deletion workflow.

The agent should:

1. Discover a potentially forgotten account.
2. Investigate applicable deletion procedures.
3. Identify an appropriate verified request destination.
4. Prepare a structured deletion request.
5. Determine whether user approval is required.
6. Present the request for approval.
7. Submit the authorized request.
8. Monitor subsequent responses.
9. Follow up within authorized boundaries.
10. Maintain the privacy case until resolved or escalated.

Use deterministic request templates instead of requiring a general-purpose LLM. Do not assume every user has the same statutory privacy rights. Do not claim legal rights or impose legal deadlines without establishing applicability.

The user must be able to review the target company, verified destination, request content, identifying information that will be disclosed, potential consequences, supporting sources, and authorized follow-up scope.

Require separate approval before initial request submission.

For synthetic companies, perform actual requests against the simulated company's deletion service. For real Gmail correspondence, optionally support approved sending through the separately authorized Gmail sending capability.

Do not automatically disclose sensitive personal information. Do not obtain identity documents or bypass CAPTCHAs, MFA, or identity verification. If a company requires identity verification, create an exception for the user.

Account closure and personal data deletion are distinct operations. Never assume one implies the other.

## 19. P1 — Persistent privacy case management

Implement a durable privacy case state machine.

Suggested states:

- Candidate identified.
- Research pending.
- Research completed.
- Awaiting approval.
- Request submitted.
- Awaiting response.
- Identity verification required.
- Follow-up due.
- Provider reports completion.
- Rejected.
- Manual intervention required.

Persist case history, research evidence, request payloads, approvals, authorized follow-up scope, submission dates, responses, scheduled tasks, and outcome evidence.

GhostMe should monitor existing cases without the user repeatedly requesting status updates. Permit autonomous follow-ups only within an approved scope. Prevent duplicate or excessive correspondence. Use bounded follow-up frequency and a maximum attempt count.

Never mark personal data as deleted merely because a request was sent. Distinguish provider-reported completion from independently verified deletion.

Implement at least one complete simulated company deletion lifecycle, including response processing and persistent case state.

For metadata-only real Gmail access, do not imply that the agent can interpret full response contents. Request additional authorization or human input if necessary.

## 20. User experience and design

Create a polished consumer privacy product. Avoid generic enterprise dashboard aesthetics, excessive settings, and chatbot-wrapper interfaces.

**Brand:** GhostMe.  
**Tagline:** Unsubscribe. Delete. Disappear.  
**Visual direction:** Minimalist, modern, trustworthy, and quietly distinctive.

Use charcoal, off-white, and restrained violet accents. Use accessible contrast, clear typography, responsive layouts, and consistent interaction patterns. Create a simple original ghost-inspired mark if helpful.

### 20.1. Landing page

Primary message: "Your digital life accumulates. GhostMe quietly cleans it up."

Explain autonomous cleanup and privacy-first discovery. Primary CTA: **Activate demo agent**. Secondary CTA: **Connect Gmail**. Distinguish available functionality from experimental capabilities.

### 20.2. Mission activation

Present a concise standing mission and authorized actions. For the synthetic persona, provide a predefined policy that visitors can activate immediately. For real users, explicitly confirm permitted autonomous actions. Avoid a lengthy onboarding questionnaire.

### 20.3. Agent-first overview

The main dashboard must communicate:

- Current mission and agent status.
- Last successful run and next scheduled task.
- Emails analyzed.
- Autonomous actions completed.
- Unwanted subscriptions addressed.
- Protected communications.
- Potential forgotten accounts.
- Open privacy cases.
- Exceptions requiring attention.
- Email bodies accessed during discovery.
- Active email provider and active classification provider.

Generate metrics from actual stored state. Any estimate of future email reduction must be clearly labeled as an estimate.

### 20.4. Activity feed

Make the activity feed the hero feature. Use a chronological account of real agent events.

Example entries:

- Unsubscribed from Deal Planet under your standing marketing policy.
- Preserved The Daily Byte because it matches your interests.
- Detected a possible dormant FitTrack account.
- Researched FitTrack's privacy request procedure.
- Submitted an approved deletion request.
- Processed a simulated company response.
- Scheduled an authorized follow-up.
- Paused Wander Club account closure because rewards may be affected.

Explain why each action was taken or escalated. Do not hardcode successful activity entries.

### 20.5. Exception center

Present only decisions requiring human involvement. Allow the user to approve, decline, keep permanently, change a preference, request additional investigation, or defer a decision. Persist all relevant feedback.

### 20.6. Subscription explorer

Provide a secondary view for inspecting known mailing lists, classification evidence, past actions, and preferences. The user should not need to operate this page for the agent to work.

### 20.7. Digital footprint view

Show potential accounts, research evidence, privacy options, and cleanup status. Clearly distinguish suspected accounts from confirmed accounts.

### 20.8. Privacy case center

Show research, requests, approvals, responses, scheduled follow-ups, and outcomes.

### 20.9. Agent controls

Provide pause agent, resume agent, modify standing mission, revoke autonomous authorization, disconnect Gmail, and delete locally stored user data. Ensure controls change actual application behavior.

## 21. Security and privacy

This is a privacy product. Security is part of the core functionality.

Implement safeguards appropriate for the hackathon prototype:

- Least-privilege OAuth scopes.
- No secrets in source control.
- No raw email bodies or attachments during discovery.
- No sensitive email content in logs.
- No credential-bearing URLs sent to external classifiers.
- Minimized metadata retention.
- Secure session cookies.
- CSRF protection.
- Server-side authorization.
- Session isolation.
- Encrypted credential storage where appropriate.
- Safe URL and network handling.
- SSRF protection.
- Strict approval enforcement.
- Idempotent external operations.
- Inference and resource limits, including global cost circuit breaker, persistent usage quotas, and separate owner-only deployment controls.
- Bounded retries.
- Auditable actions.
- Separate simulated and real-world execution environments.

Treat all emails, websites, API responses, and model outputs as untrusted input. Do not execute arbitrary instructions derived from email or website content. Do not allow the model to dynamically grant itself new tools or permissions. Keep secrets and executable action parameters outside model context. Use a deterministic policy engine as the authorization boundary.

Consider Sprite network restrictions where compatible with required integrations. Keep the deployed application private until explicit owner release approval under Section 3.3. After release, make anonymous access synthetic-demo-only; use separately authenticated access for real Gmail functionality.

Document unresolved production privacy, security, OAuth verification, and compliance requirements. Do not present the hackathon prototype as a fully audited production service.

## 22. Testing and evaluation

In addition to existing tests, cover UTC expiration at and after the deadline, startup after expiration, demo-clock/reset isolation, budget breaker precedence across month rollover, rejection of post-expiration external calls, idempotent shutdown, bounded retries, exact target validation, backup failure preventing destructive cleanup, and schedule/date guard behavior. Test native Codex automation access and scheduling non-destructively from the actual local execution environment; distinguish simulated tests from verified management operations. See Section 3.2.

Create meaningful automated tests covering:

- Provider normalization and pagination.
- Gmail metadata-only retrieval.
- Mailing-list aggregation.
- Separation of promotional and transactional communication.
- Preference persistence and explicit preference overrides.
- TypeSafe provider selection.
- Classification failure and fallback behavior.
- Standing authorization and protected sender enforcement.
- Autonomous unsubscribe eligibility and approval enforcement.
- Unsafe URL rejection, redirect and SSRF protection.
- Prompt injection resistance at the action layer.
- Task leasing, duplicate action prevention, and interrupted task recovery.
- Pause and resume, and authorization revocation.
- Unsubscribe execution and privacy request submission.
- Case state transitions and follow-up scheduling.
- Session isolation and demo reset.
- Persistence across process restarts.
- Budget threshold and stale telemetry handling, global and per-session quotas, cached inference, job concurrency, five-minute bounded execution, and persistent budget pause across restarts and demo resets.
- Owner-only resume after budget review; no automatic resumption or destructive cleanup.

Use Playwright to exercise the complete user journey.

### Required demonstration test

1. Open the application through authenticated private access for pre-release tests; repeat the synthetic journey anonymously only after explicit public-release approval.
2. Activate the synthetic agent.
3. Confirm the standing mission.
4. Observe autonomous mailbox discovery.
5. Observe actual classification decisions.
6. Verify unwanted subscriptions are removed without individual approval.
7. Verify wanted newsletters and protected communications remain untouched.
8. Verify an unsafe destination is rejected.
9. Correct one user preference.
10. Advance simulated time.
11. Verify the agent remembers the correction.
12. Discover a potentially forgotten account.
13. Research its privacy procedure.
14. Approve a prepared deletion request.
15. Verify request submission changes controlled company state.
16. Process a simulated response.
17. Verify the privacy case updates.
18. Restart the agent.
19. Verify state persists and pending work resumes without duplicating completed actions.

For real unattended operation, also test a new event or scheduled task while the frontend is closed.

Evaluate TypeSafe against labeled synthetic ground truth. Report measured classification accuracy, unsubscribe recommendation precision, protected-category false positives, inference latency, inference request count, fallback frequency, email bodies accessed during discovery, and clearly labeled estimated inference cost.

Keep evaluation fixtures separate from hand-authored classification rules where practical. Do not invent performance metrics.

Run type checking, linting, unit tests, integration tests, production builds, and end-to-end tests. Fix failures before delivery. Run the tests relevant to the mandatory MVP first; report any deferred target tests accurately.

## 23. Fly.io Sprite deployment

Deploy GhostMe privately to a real Fly.io Sprite only after the Section 3.1 cost preflight and explicit owner approval. Follow Section 3.3 for authenticated review and separate public-release approval. Maximum one Sprite, zero conventional Fly Machines. Do not substitute a conventional Fly Machine or local-only deployment for the competition requirement.

Use official Fly tooling, Sprite CLI, or available Fly MCP capabilities.

References:

- https://fly.io/mcp/
- https://fly.io/run-agent-code/
- https://docs.sprites.dev/

Configure persistent storage for SQLite and necessary application state. Configure documented service startup and HTTP exposure. Configure the TypeSafeAI connector for the target Sprite only. Verify the real connector from inside the deployed application.

The deployed application must demonstrate:

- Authenticated private demo access and working API; anonymous access denied until owner release approval, then verified synthetic-only public access.
- Actual TypeSafe inference through the Sprite gateway.
- Durable autonomous agent state.
- Controlled unsubscribe execution.
- Agent activity reporting and persistent preferences.
- Session isolation.
- Recovery after process restart.
- Real unattended execution where supported by the verified scheduling mechanism.

Verify Sprite suspension and wake-up behavior where practical. Use conservative resource limits. Do not unnecessarily keep compute active when there is no work. Do not expose private credentials or real mailbox routes publicly.

Provide reproducible deployment and emergency shutdown instructions. Configure and verify the three native Codex Automations and application expiration fallback in Section 3.2 before public exposure. Keep the application private until Section 3.3 review and release approval. Keep the deployed MVP operational only while within the approved cost controls and before the expiration date; pause or restrict access when necessary. Do not keep compute awake to preserve availability.

## 24. P2 — Stretch functionality

Only implement stretch functionality after the core agent is deployed and verified.

Potential additions:

- Browser-assisted account closure.
- AgentMail correspondence.
- Additional email providers.
- Optional runtime Codex or another general-purpose reasoning provider.
- Natural language mission editing.
- More extensive real company research.
- Additional data deletion mechanisms.
- Notifications and periodic summaries.
- Advanced preference modeling.

Do not allow stretch functionality to jeopardize the hackathon submission. One excellent autonomous unsubscribe workflow and one convincing privacy deletion lifecycle are preferable to numerous incomplete integrations.

## 25. Hackathon submission preparation

Prepare a repository suitable for public inspection. A public repository from the start is permitted, subject to secret and private-data checks in Section 3.3; this does not authorize public app access or competition submission.

Include a compelling README, product explanation, architecture diagram, screenshots, local development instructions, public demo instructions, Gmail setup instructions, TypeSafe connector configuration, Sprite deployment instructions, testing and evaluation instructions, privacy and security architecture, known limitations, license, and `.env.example` without secrets.

Create `SUBMISSION.md` containing product name, one-sentence pitch, short hackathon description, repository URL, deployed demo URL, verified Sprites Connectors, measured evaluation results, demo script, social announcement draft, and final submission checklist.

Prepare a compelling two-to-three-minute demonstration.

Suggested narrative:

- Alex has accumulated thousands of unwanted emails and dozens of forgotten relationships with companies.
- Alex activates GhostMe and delegates a standing mission.
- GhostMe scans the inbox without accessing email bodies.
- It independently unsubscribes from unwanted promotions while preserving wanted newsletters, transactional messages, and sensitive communications.
- Alex closes the dashboard. New work arrives, and the agent processes it through its verified execution mechanism.
- The dashboard is reopened to show what GhostMe accomplished independently.
- A preference correction is remembered during subsequent processing.
- GhostMe discovers an old FitTrack account, researches its privacy procedure, and prepares a personal data deletion request.
- Alex approves the consequential action. GhostMe submits the request and tracks the simulated company's response.
- The agent escalates a Wander Club account closure because valuable rewards could be lost.
- Demonstrate durable state and ongoing task management.
- Show the real Sprite deployment and actual TypeSafe connector usage.
- If Gmail integration is working, briefly demonstrate the same agent operating against the dedicated real Gmail test mailbox.

Clearly distinguish actual integration, simulated data, accelerated time, and verified real-world behavior.

Prepare the social post and official submission, but do not publish or submit them without my explicit authorization.

## 26. Implementation sequence

Execute in priority order.

### Milestone A — Foundation and integration preflight

- Inspect environment and identify manual setup requirements.
- Initialize repository.
- Create provider abstractions.
- Implement database schema and initial agent loop.
- Verify TypeSafe and Fly.io prerequisites, including billing status, credits, gross usage, and current rates.
- Implement and test cost circuit breaker, global quotas and UTC expiration fallback locally before provisioning; present preflight to the owner.
- Inspect native Codex Automations support and existing Fly authorization; prepare the three lifecycle schedules and identify any required owner setup.
- Start Gmail OAuth preflight.

### Milestone B — Autonomous unsubscribe MVP

- Generate synthetic mailbox and implement controlled company endpoints.
- Aggregate mailing-list profiles.
- Integrate live TypeSafe classification.
- Implement standing authorization and deterministic safeguards.
- Execute autonomous unsubscribe actions.
- Persist preferences and task history.

### Milestone C — Persistent deployed agent (mandatory)

- Build agent-first dashboard, activity feed, and exception handling.
- Implement accelerated timeline.
- Configure recurring or event-driven execution.
- Obtain owner approval of billing preflight, then deploy privately to one real Sprite and verify the TypeSafe connector; confirm anonymous access is denied.
- Verify runtime quotas, budget pause, sleep behavior, and emergency shutdown instructions before opening public access.
- Configure native Codex watchdog, December 2 shutdown and final verification; test their actual execution environment non-destructively and verify the application expiration fallback. No GitHub Actions.
- Verify persistent state and unattended execution.
- Exercise the demo privately, provide owner review instructions, and keep the Sprite private. Only exercise public access after explicit owner release approval under Section 3.3.

### Milestone D — Real Gmail integration

- Complete OAuth.
- Seed the dedicated test mailbox.
- Verify actual metadata retrieval.
- Run the same agent against Gmail.
- Demonstrate safe controlled unsubscribe behavior.

Time-box troubleshooting. If blocked, move directly to Milestone E.

### Milestone E — Digital footprint cleanup

- Discover potential forgotten accounts.
- Research privacy procedures.
- Generate structured deletion requests and implement individual approval.
- Submit controlled requests.
- Process simulated company responses.
- Persist cases and authorized follow-ups.

### Milestone F — Final verification and submission

- Run evaluation and fix defects.
- Review security and verify deployed workflows.
- Polish the user experience.
- Prepare README, screenshots, and demo materials.
- Complete submission checklist.

Preserve a stable, deployable product at every stage.

## 27. Definition of done

### Mandatory hackathon MVP

- [ ] A functioning GhostMe application deployed on a real Fly.io Sprite.
- [ ] At least one verified runtime Sprites Connector, preferably TypeSafeAI.
- [ ] A working synthetic demo requiring no mailbox credentials, verified privately; public access only after explicit owner review and release approval. If approval is pending, report the public-release gate as pending.
- [ ] A persistent agent with a standing mission.
- [ ] Durable user preferences.
- [ ] Autonomous unsubscribe execution within explicitly authorized boundaries.
- [ ] Protected communication safeguards.
- [ ] Exception-based supervision.
- [ ] Actual simulated company state changes.
- [ ] Agent activity reporting.
- [ ] An accelerated synthetic timeline.
- [ ] Demonstrated persistent state and recovery after process restart.
- [ ] Verified frontend-independent execution.
- [ ] Passing core automated tests.
- [ ] Reproducible setup and deployment instructions.
- [ ] Submission-ready documentation.
- [ ] Verified cost preflight and explicit owner approval before private deployment; separately recorded owner review and public-release authorization before opening anonymous access.
- [ ] Verified authenticated-only access before release, private owner review walkthrough, synthetic-only anonymous access after approval, and tested rollback to private access.
- [ ] Repository reviewed for secrets and private data before public pushes; public source visibility is independent of app visibility.
- [ ] At most one Sprite, zero Fly Machines, persistent budget circuit breaker, tested global quotas and emergency shutdown procedure.
- [ ] Clear disclosure that application-level spending protection is not a guaranteed Fly.io billing cap.
- [ ] Native Codex Automations configured and verified: two-hour watchdog, December 2 05:05 UTC shutdown, December 2 14:00 UTC final verification; any manual authorization and local computer prerequisites documented.
- [ ] Tested independent UTC expiration fallback, idempotent non-destructive shutdown, bounded failure/retry handling, and no automatic restart or destruction without separate owner approval.
- [ ] Owner-approved residual risk and shutdown plan; no GitHub Actions or new paid scheduling service.

### Target hackathon product

- [ ] Real Gmail metadata-only integration using a dedicated test mailbox.
- [ ] Forgotten account discovery.
- [ ] Privacy policy research.
- [ ] Functional personal data deletion requests.
- [ ] Persistent privacy case tracking.
- [ ] Authorized follow-up behavior.
- [ ] Measured classification evaluation.
- [ ] Polished consumer product design.

### Stop conditions

Do not stop merely because an optional integration is blocked. If the public-release gate is pending, keep the Sprite private, continue unblocked work, and report the verified private MVP and pending approval accurately. If time or resources become constrained, preserve the autonomous unsubscribe MVP and prioritize the complete privacy deletion lifecycle. Cost protection and expiration override availability: if the budget is exhausted or cannot be assessed, pause cloud activity, restrict public access where supported, and continue locally until the owner authorizes resumption. After expiration, never automatically resume or redeploy; require explicit extension and fresh billing preflight.

If a mandatory requirement cannot be completed, identify the precise blocker, provide the remaining manual action, and distinguish verified functionality from incomplete work. Do not declare success when mandatory integration or deployment criteria remain unverified.

## 28. Final delivery

At completion, provide:

- What was built, what is deployed, and what was actually verified.
- Repository URL and public demo URL.
- Verified connector details.
- Test results and classification evaluation results.
- Measured or estimated costs, clearly distinguished; current gross usage, credits, billing plan, separate inference costs, configured limits, remaining billable resources, and shutdown instructions.
- Native Codex automation configuration and verification results, shutdown/expiration schedule, owner computer requirements, residual storage exposure and any unverified management steps.
- Remaining limitations.
- Outstanding manual actions.
- Recommended submission steps.

Update `STATUS.md`, `MANUAL_SETUP.md`, and `SUBMISSION.md` with the final state.

The finished product should demonstrate an agent that can be entrusted with an ongoing objective, rather than an application that continuously demands user attention.

**Build a personal agent that works for its owner, not another application its owner has to work.**

Begin immediately.

---

# Part II — Owner manual setup

The intention is for the owner to handle accounts, authentication, and permissions while Codex handles engineering. Codex should use this checklist as a starting point, inspect the available environment, and identify exact steps, current documentation, and blockers during preflight. URLs, costs, CLI commands, and provider requirements must be checked before use; no new charges are authorized by this document.

## Account and access checklist

- [ ] Fly.io account and suitable organization — required.
- [ ] Review actual plan, monthly usage, credits, and automatic conversion risk; approve cost preflight before creating the Sprite.
- [ ] Review circuit breaker and emergency shutdown procedure before enabling public access.
- [ ] Review the actual deployed app through authenticated private access; explicitly authorize public synthetic demo access only when satisfied.
- [ ] Verify repository secret/privacy checks; public GitHub is permitted and does not grant public app access.
- [ ] Check billing daily while the demo is active and review the two-hour watchdog results.
- [ ] Confirm native Codex Automations are installed, schedules and permissions verified, and the application expiration is set to December 2 at 12:05 AM EST.
- [ ] Keep the computer awake and Codex running through December 2 final verification; review the result and remaining billable resources.
- [ ] Decide separately whether to authorize automatic destruction after backup verification (default: no).
- [ ] Fly.io authentication for Codex — required for the proposed workflow (MCP or supported alternative).
- [ ] TypeSafe AI account and API key — required for preferred connector.
- [ ] TypeSafe Sprites Connector configuration — required for preferred connector.
- [ ] GitHub repository and authorized access — required for the proposed workflow.
- [ ] Dedicated Gmail test account — high priority.
- [ ] Google Cloud project and Gmail API — high priority.
- [ ] Google OAuth consent and clients — high priority.
- [ ] Gmail seeding authorization — high priority.
- [ ] Final social post and submission — required; owner approval.

Do not create AgentMail or Ollama accounts at this stage.

## Step 1. Create a Fly.io account

**Priority: Required**

Go to https://fly.io/ or https://fly.io/hacksgiving/.

1. Create or sign in to your Fly.io account.
2. Select the Free plan if available.
3. Verify your email address if requested.
4. Confirm you have an organization in which Codex can create a Sprite.

You do not need to manually create the Sprite yet. Codex should handle supported infrastructure creation and configuration once authenticated.

Expected cost target: $0 additional charges within the allowance, **not a guarantee**. The Free plan can automatically convert to uncapped Pay As You Go. Do not approve a paid plan automatically. Complete Step 1A before allowing provisioning.

## Step 1A. Review billing and protect your account

**Priority: Required before deployment**

Open https://fly.io/dashboard/ and inspect the designated organization's billing page. Check the current [Free plan documentation](https://docs.fly.io/about/free-plan).

- [ ] Confirm the current plan and accumulated gross usage for this billing cycle, including resources unrelated to GhostMe.
- [ ] Confirm the remaining included allowance, any promotional Sprites credits (including the possible $30 credit), eligibility and expiry dates. Do not assume those credits prevent automatic conversion.
- [ ] Read the automatic conversion and full-month billing terms. The discussed $5 monthly allowance is not a hard cap.
- [ ] Verify your billing contact and warning emails. Do not rely on a warning arriving in time; general configurable billing alerts may not be available.
- [ ] Confirm the one-Sprite, zero-Machine resource limit and the default conservative $3 estimated gross monthly usage cutoff. Reduce it if available allowance is lower. This is an application policy, not a Fly-enforced limit.
- [ ] Ask Codex for its cost preflight report and tested limits. Explicitly approve private provisioning only if the residual billing risk is acceptable. Separately approve public access after the actual demo review and refreshed cost/security checks.
- [ ] Review billing daily while the demo is active and after the hackathon. Restrict the public URL when not needed, especially after judging. Confirm the December 2 shutdown and morning verification are scheduled in Codex; see Step 2A.

If absolute financial protection is required, ask Fly.io whether it offers a provider-enforced hard cap, opt-out from automatic conversion, or automatic suspension at credit exhaustion. Until confirmed, assume it does not. A low-limit or prepaid card is not a reliable spending cap and does not extinguish charges incurred.

### Optional billing support message

Send through the current official support/billing contact listed in your Fly.io account (the previously discussed address was `billing@fly.io`; verify before sending). Do not share payment details or API credentials.

**Subject:** Hacksgiving Free plan — spending protection

> Hi Fly.io team,
>
> I'm participating in Hacksgiving and planning to deploy a personal agent using one Sprite and a Sprites Connector.
>
> I noticed that the new Free plan automatically converts to Pay As You Go when its allowance is exhausted.
>
> Is there any way to configure a hard spending cap, disable automatic conversion, or automatically suspend resources when credits are exhausted?
>
> I'd also appreciate clarification on whether the additional $30 Sprites credit applies to new Hacksgiving accounts and whether there is a supported API for monitoring remaining credits and accumulated usage.
>
> Thanks!

### Emergency shutdown — keep this handy

If usage rises unexpectedly or the budget breaker activates:

1. Pause the agent and disable scheduled/external triggers. Do not resume until billing has been reviewed.
2. Restrict the public URL via the owner dashboard or documented CLI. For a Sprite named `ghostme`, the previously discussed commands are below; verify against the current CLI help/docs and select the correct organization and Sprite first.

   ```bash
   sprite use ghostme
   sprite config update --url-auth sprite
   ```

3. Confirm anonymous HTTP access is blocked, stop active workloads as supported, and close unused terminal/network sessions. Restricting the URL alone does not stop active workloads or eliminate storage charges.
4. Review usage and resource inventory. Revoke unnecessary deployment credentials, and export the database and any required project state.
5. After judging, remove unneeded resources. If retaining the Sprite, understand ongoing storage costs and check billing again. If you no longer need it, verify the backup and explicitly confirm permanent destruction before running the documented deletion command:

   ```bash
   sprite destroy -s ghostme
   ```

   **Destructive:** this permanently removes the Sprite and its stored state/checkpoints. Verify the target and syntax. Never allow the runtime to run this. Codex may execute it automatically only under the separate explicit owner authorization and verified backup requirements in Section 3.2; otherwise confirm manually. Check the final billing/resource inventory afterward; deletion does not undo accrued charges.

## Step 2. Connect Codex to Fly.io

**Priority: Required for the preferred management workflow**

Fly.io offers an official MCP integration. From your terminal, the proposed commands are:

```bash
codex mcp add fly-mcp --url https://mcp.fly.io
codex mcp login fly-mcp
codex mcp list
```

Verify the commands against your installed Codex version and current [Fly MCP documentation](https://mcp.fly.io/). If the integration is already configured, do not add it again. If MCP is unavailable, Codex should identify supported Sprite CLI or other official authentication alternatives.

Authorize the Fly.io organization intended for GhostMe in the browser. Prefer access limited to this project's resources, where supported.

Codex should then inspect its available capabilities and verify that it can manage the target Sprite.

## Step 2A. Set up native Codex Automations for cost monitoring and expiration

**Priority: Required before enabling public access.** No GitHub Actions setup is needed. Let Codex handle configuration through supported features; if your version requires UI interaction, follow the exact instructions Codex generates in preflight. Open the [Codex Automations documentation](https://developers.openai.com/codex/app/automations) and verify current requirements.

Ask Codex to implement Section 3.2 using the existing Fly MCP or CLI authentication and to create these three automations:

| Automation | Schedule (Eastern) | Purpose |
|---|---|---|
| GhostMe Cost Watchdog | Every 2 hours until shutdown/final verification | Check billing/resources and initiate early shutdown at the configured budget threshold |
| GhostMe Automatic Shutdown | December 2, 2026, 12:05 AM EST (05:05 UTC) | Restrict public access, stop workloads and disable inference/triggers; preserve state |
| GhostMe Final Verification | December 2, 2026, 9:00 AM EST (14:00 UTC) | Verify shutdown, retry authorized cleanup if needed, report remaining charges/resources |

Owner checklist:

- [ ] Confirm all three automations are visible in Codex and their schedules are correct. If only recurring schedules are available, verify date guards and retirement behavior.
- [ ] Approve narrowly scoped management access and the exact GhostMe target. Confirm unattended operations do not require interactive approval. Do not give the deployed application Fly management credentials.
- [ ] Review Codex's non-destructive test run and emergency shutdown instructions; do not assume a created schedule will successfully execute.
- [ ] Confirm the real application expiration is `2026-12-02T05:05:00Z`, separate from demo time.
- [ ] Keep the computer plugged in, awake and internet-connected; keep the Codex desktop app running and Fly authentication valid until final verification. Check sleep settings and avoid unattended restarts where practical.
- [ ] Decide whether to separately authorize automatic permanent destruction of the exact Sprite after verified backup. Default is non-destructive shutdown and possible residual storage costs.
- [ ] Review the December 2 morning result and billing dashboard; follow the emergency procedure if shutdown failed. Retire completed automations and revoke unneeded access when appropriate.

If Codex cannot create or verify the automations, have it give you ready-to-paste prompts and exact UI steps or a documented manual alternative. Do not add another scheduling service without approval. A local scheduler may fail due to sleep, power/network loss, expired credentials, application crashes, usage limits or approval requirements. The application's expiration and cost breaker are a fallback, not a provider spending cap.

## Step 3. Create a TypeSafe AI account

**Priority: Required for the preferred runtime connector**

Go to https://typesafe.ai/.

Create an account, inspect the billing section, and generate an API key. Verify the current usage-based pricing, minimum initial funding, and any available credits. Approve any required funding explicitly.

Official pricing reference: https://help.typesafe.ai/articles/5187202169-how-much-does-jev-cost.

Enable zero data retention if available and appropriate. Codex must verify data processing terms before any real Gmail-derived data is processed externally.

Do not send the API key to ChatGPT or Codex in chat. Configure it securely in the Fly.io connector instead.

## Step 4. Configure the TypeSafe Sprites Connector

**Priority: Required for the preferred runtime connector**

Go to https://fly.io/dashboard/.

Within the target Fly.io organization:

1. Locate the Connectors section.
2. Add a TypeSafeAI connector, following the current official instructions.
3. Enter your TypeSafe API key securely.
4. Grant access to the GhostMe Sprite once Codex creates it.
5. Have Codex test the connection from inside that Sprite.

Codex should determine and configure the precise gateway URL and SDK environment settings. The real provider key should stay in Fly.io's connector configuration rather than being exposed inside the Sprite, where supported.

Official reference: https://fly.io/sprites/jev/.

Verification: a real Jev inference request made by the deployed application through the configured connector, with provider and result recorded without secrets.

## Step 5. Create the GitHub repository

**Priority: Required for our workflow**

Go to https://github.com/new, or let Codex create the repository if it has authorized GitHub access.

| Setting | Suggested value |
|---|---|
| Repository name | `ghostme` |
| Description | Autonomous personal digital footprint guardian |
| Visibility | Public permitted from the start after secret/privacy checks |
| README | Let Codex create it |
| License | MIT, subject to owner approval |
| Default branch | `main` |

The GitHub repository may be public from the start. Review all files and commit history for secrets and private information before any public push. Keep live credentials, real mailbox data, databases and private exports out of Git. Public source visibility does not make the deployed app public. Before submitting, ensure judges can access the repository.

If developing locally, confirm GitHub CLI authentication:

```bash
gh auth status
# If authentication is required:
gh auth login
```

Codex can then commit and push through the authorized environment after the required secret/privacy review. No separate routine GitHub source-publication approval is required for GhostMe; the public app release and final competition submission still require explicit owner authorization.

## Step 6. Create a dedicated Gmail account

**Priority: High**

Go to https://accounts.google.com/signup.

Create a Gmail account exclusively for GhostMe development. Suggested names, subject to availability: `ghostme.demo`, `ghostme.hacksgiving`, or `ghostme.test.inbox`.

Do not use your personal mailbox. Do not spend time subscribing this account to real newsletters; Codex will generate realistic historical messages and insert them programmatically.

The mailbox will contain synthetic data, but the Gmail account, OAuth authentication, metadata retrieval, and provider integration will be real.

## Step 7. Create a Google Cloud project

**Priority: High**

Go to https://console.cloud.google.com/.

Create a new project named `GhostMe Hacksgiving`, or another clearly recognizable name.

Enable the Gmail API at https://console.cloud.google.com/apis/library/gmail.googleapis.com. Confirm the correct project is selected.

A paid Google Workspace subscription should not be necessary for the dedicated consumer Gmail account. Verify current quotas and terms. Do not enable paid Google Cloud resources unless Codex identifies a specific requirement and the owner approves it.

## Step 8. Configure the OAuth consent screen

**Priority: High**

Open https://console.cloud.google.com/auth/overview in the project.

| Setting | Suggested value |
|---|---|
| Application name | GhostMe |
| User type | External |
| Publishing status | Testing |
| Support email | Chosen development email |
| Test users | Dedicated GhostMe Gmail account |
| Initial permission | Gmail metadata |

Initial runtime scope:

```text
https://www.googleapis.com/auth/gmail.metadata
```

This permits metadata access without granting access to complete email bodies.

Google classifies metadata access as restricted; production deployment may require verification and additional data handling safeguards. For Hacksgiving, use authorized test accounts only. Testing-mode refresh tokens generally expire after seven days for this type of permission; confirm current rules. This is not a permanent production solution.

## Step 9. Create Gmail OAuth clients

**Priority: High — wait for Codex's exact configuration details**

Open https://console.cloud.google.com/auth/clients.

We will likely need two separate clients:

| Client | Purpose | Authorization |
|---|---|---|
| GhostMe Web Application | Runtime mailbox discovery | `gmail.metadata` |
| GhostMe Mailbox Seeder | Insert synthetic historical messages | `gmail.insert` |

For the web application, Codex must provide the precise authorized redirect URI after establishing the application's local or deployed URL.

Illustrative callback only (do not register this placeholder literally):

```text
https://<ghostme-host>/api/auth/google/callback
```

The seeding utility may use a separate Desktop OAuth client and local authorization flow. Its intended insertion-only scope is:

```text
https://www.googleapis.com/auth/gmail.insert
```

Verify against the official Gmail API documentation before configuring clients. Securely configure OAuth client credentials through the environment or a secure local configuration file specified by Codex. Do not paste secrets into chat, commit them, or include them in frontend code. The runtime OAuth application must never inherit the seeding utility's write access.

Optional later sending permission, only when required and separately authorized:

```text
https://www.googleapis.com/auth/gmail.send
```

## Step 10. Seed the Gmail test mailbox

**Priority: High — Codex implements the utility**

Once Codex has built the synthetic dataset, it should provide the exact command to populate the dedicated Gmail account.

1. Run Codex's mailbox seeding utility.
2. Authorize the dedicated Gmail account.
3. Confirm the destination mailbox explicitly.
4. Begin with a small test batch; verify timestamps, headers, labels, read/unread state, and quota usage.
5. Insert the remaining synthetic historical messages if the test succeeds.
6. Revoke the separate seeding authorization and remove write credentials.
7. Connect GhostMe using metadata-only access.

Codex should verify that the correct test account was seeded and that GhostMe's runtime token does not have insertion permissions. Do not populate a personal mailbox.

## Step 11. Review and submit

**Priority: Required at the end**

Review the actual private deployed demo through authenticated port forwarding, security notes, repository contents, evaluation results, spending safeguards, shutdown automation tests and submission copy. Confirm secrets and private data are excluded from GitHub. Explicitly authorize public synthetic demo access separately from private deployment approval. If not approved, leave the app private and continue fixes. After approval, Codex verifies anonymous access and private route isolation before submission.

Record or review the demo video. Review the current official Hacksgiving rules at https://fly.io/hacksgiving/ for exact submission requirements. The proposed submission involves sharing the agent on a supported social platform, tagging `@flydotio`, and submitting the code link, demo, and short description through the official form. Confirm the current instructions and deadline before publishing.

Codex prepares the materials; the owner authorizes and completes public posting and submission.

---

# Part III — Execution and product reference

## Responsibility matrix

| Task | Owner | Codex |
|---|:---:|:---:|
| Create Fly.io account | ✓ | |
| Authorize Fly.io access | ✓ | |
| Approve billing preflight and residual risk | ✓ | Prepare |
| Create private Sprite (after billing approval) | | ✓ |
| Verify private app and present demo review package | Review | ✓ |
| Authorize public synthetic demo access | Explicit approval | Execute only after approval |
| Implement and test cost circuit breaker | | ✓ |
| Check actual billing and approve budget changes | ✓ | Assist |
| Configure and test native Codex lifecycle automations | Authorize access as needed | ✓ |
| Keep computer awake and Codex app running through final verification | ✓ | |
| Emergency shutdown / December 2 shutdown and verification | Authorize scope; verify results | Execute through automations |
| Permanent Sprite destruction after verified backup | Separate explicit authorization | Execute only if authorized |
| Create TypeSafe account | ✓ | |
| Approve TypeSafe funding if necessary | ✓ | |
| Securely configure connector key | ✓ | Assist |
| Integrate TypeSafe SDK | | ✓ |
| Create public GitHub repository (after secret/privacy review) | Authorize GitHub access | ✓ |
| Build application | | ✓ |
| Create dedicated Gmail account | ✓ | |
| Configure Google Cloud OAuth | ✓ | Guide |
| Generate synthetic mailbox | | ✓ |
| Authorize mailbox seeding | ✓ | |
| Insert synthetic messages | | ✓ |
| Implement autonomous agent | | ✓ |
| Configure persistent execution | | ✓ |
| Implement privacy workflows | | ✓ |
| Test and deploy application privately | | ✓ |
| Prepare demo materials | | ✓ |
| Review and record final demo | ✓ | Assist |
| Publish hackathon social post | ✓ | Draft |
| Submit hackathon entry | ✓ | Prepare |

## Dashboard concept

The activity feed takes priority over a traditional subscription management table. The first thing users see is what the agent has done for them. The example below illustrates information hierarchy and copy, not actual results or an instruction to hardcode metrics.

```text
ghostme.                                 Agent active
Unsubscribe. Delete. Disappear.

Overview | Subscriptions | Footprint | Cases | Settings

A smaller digital footprint.
Your agent is quietly taking care of the relationships
 you no longer need.

YOUR STANDING MISSION
Remove unwanted marketing, preserve my interests,
and investigate forgotten accounts.
Autonomous cleanup authorized — Pause anytime

47 subscriptions removed    284 estimated fewer emails/month
18 potential old accounts   4 open privacy cases

WHILE YOU WERE AWAY
10:42 AM  Unsubscribed from Peak Outfitters
          Matched your standing retail marketing rule.
10:41 AM  Preserved The Daily Byte
          Matches your technology interests.
10:39 AM  Discovered an old FitTrack account
          Found registration evidence and researched deletion options.
 9:15 AM  Received a deletion response
          The simulated company reported completion.

ONE DECISION NEEDS YOU
Wander Club: closing this account may result in losing
loyalty rewards. I've paused the action until you decide.
[Keep account] [Review options]

0 email bodies accessed during discovery
Persistent Sprite | TypeSafe AI
```

The actual application must compute all metrics from stored state. Provider and agent status indicators must represent verified status rather than decorative badges. Estimates must be labeled as estimates.

## Build timeline

These are execution priorities and planning targets, not guaranteed completion times.

| Window | Target |
|---|---|
| Friday evening, November 27 | Account setup, repository, provider abstractions, database, persistent agent loop, synthetic inbox, and TypeSafe integration |
| Saturday morning, November 28 | Standing authorization, autonomous actions, exception handling, activity feed, time accelerator, and real private Sprite deployment |
| Saturday afternoon/evening, November 28 | Real Gmail integration, forgotten account discovery, privacy research, deletion requests, and persistent case management |
| Sunday, November 29 | Testing, classification evaluation, UI polish, security review, demo recording, README, private owner demo review, separately approved public release, social announcement, and official submission |
| December 1 | Expected winner announcement; review billing and decide whether to request an explicit extension |
| December 2, 12:05 AM EST | Automatic shutdown (unless already shut down for cost or explicitly extended) |
| December 2, 9 AM EST | Codex final verification and owner billing review |

## Scope protection

| Feature | Willing to sacrifice? |
|---|---|
| Cost protection and owner-approved spending boundaries | No; override deployment availability |
| Automatic expiration and verified Codex lifecycle automations | No; owner-approved alternative only if blocked |
| Real Sprite deployment | No, unless blocked by cost or access |
| Live TypeSafe connector | No, unless replaced by another verified official connector with owner approval |
| Persistent agent state | No |
| Autonomous unsubscribe | No |
| Private-by-default deployment and explicit release gate | No |
| Public synthetic demo | Target after owner approval; stay private if withheld |
| Activity feed | No |
| Accelerated timeline | No |
| Exception-based supervision | No |
| Personal data deletion lifecycle | Strongly prefer to retain |
| Real Gmail connectivity | Only if blocked |
| Real company deletion research | Yes |
| Advanced onboarding | Yes |
| AgentMail | Yes |
| Runtime general-purpose LLM | Yes |
| Universal account closure | Yes |
| Browser automation | Yes |

The goal is not to ship the most features. It is to ship the most convincing autonomous personal agent.

## Estimated hackathon budget

These are planning estimates from the approved brief, not confirmed current account quotes or authorization to spend.

| Service | Expected additional cost |
|---|---|
| Codex | Covered by existing subscription, subject to limits |
| Fly.io Sprite | Target $0 additional charges; allowance is not a hard cap and automatic conversion can make usage billable |
| GitHub | $0 |
| Dedicated Gmail account | $0 |
| Gmail API | $0 within applicable quotas |
| TypeSafe inference | Likely under $1 for expected usage; excludes potential initial funding |
| AgentMail | Not needed |
| Ollama Cloud | Not needed |
| Browserbase | Not needed |
| Custom domain | Not needed |

**Fly.io cost policy:** Maximum one Sprite, zero conventional Fly Machines, local development first, conservative $3 gross estimated monthly usage cutoff, tested circuit breaker, two-hour native Codex watchdog, and daily owner billing review. Automatic expiration is December 2 at 12:05 AM EST, with final verification at 9 AM EST; no GitHub Actions or additional scheduling charges are authorized. The $5 Free allowance and any promotional credits do not constitute a verified provider-enforced hard cap. Automatic conversion and full-month billing may apply. See Section 3.1 and owner Step 1A.

**Suggested contingency budget: $10.** Primarily for TypeSafe funding or unexpected requirements, not authorization to spend or an increase to the Fly.io cutoff. Verify actual pricing, minimum top-ups, quotas, and caps during preflight. The unresolved cost questions are TypeSafe minimum funding, account-specific credits and billing telemetry, reliable low-cost wake-up scheduling, and actual unattended Codex automation permissions and execution. Persistent storage and public wake-ups may continue generating usage after application-level processing is paused.

## Proposed hackathon submission copy

**GhostMe — Unsubscribe. Delete. Disappear.**

GhostMe is a persistent, autonomous personal agent that quietly reduces your digital footprint.

It discovers unwanted subscriptions, learns which companies you want to hear from, identifies forgotten accounts, and manages personal data deletion requests.

Running on Fly.io Sprites and powered by TypeSafe AI, GhostMe works continuously toward your standing privacy objectives, escalating only decisions that genuinely need your attention.

Most unsubscribe tools clean your inbox.

GhostMe cleans your digital life.

**Publication note:** This is intended submission copy, not a claim of completed development. Adjust any claims about continuous operation, integrations, deletion functionality, and privacy guarantees to match verified implementation before publishing.

## Proposed demo narrative

| Time | Scene |
|---|---|
| 0:00–0:15 | Introduce the digital footprint problem |
| 0:15–0:30 | Activate GhostMe's standing mission |
| 0:30–0:50 | Discover and classify thousands of emails |
| 0:50–1:10 | Automatically unsubscribe from unwanted promotions |
| 1:10–1:25 | Preserve wanted and protected communications |
| 1:25–1:40 | Advance time and demonstrate persistent preferences |
| 1:40–2:00 | Discover and investigate a forgotten account |
| 2:00–2:20 | Approve and submit a data deletion request |
| 2:20–2:35 | Process a response and update the privacy case |
| 2:35–2:50 | Show actual Gmail connectivity, if working |
| 2:50–3:00 | Show live Sprite, TypeSafe integration, and closing pitch |

Also demonstrate frontend-independent execution using an actual verified trigger and distinguish that behavior from accelerated simulation. If needed, replace an optional scene to fit the time limit. Show actual results, not fabricated successes.

Official submission instructions: https://fly.io/hacksgiving/.

## Longer-term product opportunity (not an immediate build requirement)

1. **Inbox cleanup:** Autonomous unsubscribe and preference management.
2. **Account cleanup:** Identify forgotten accounts and help users close unnecessary relationships.
3. **Privacy management:** Persistent personal data deletion requests, follow-ups, and evidence tracking.
4. **Digital footprint guardian:** Ongoing discovery of new digital relationships, privacy exposures, unnecessary accounts, and opportunities for cleanup.
5. **Proactive privacy agent:** Help prevent unnecessary digital footprint accumulation in the first place.

Unsubscribing is the acquisition feature. Persistent privacy management is the potential long-term product.

## Final design decisions

- **Autonomy is P0.** Users delegate a mission once instead of approving routine unsubscribe actions individually.
- **TypeSafe is the only mandatory runtime AI provider in the preferred architecture.** Avoid unnecessary subscriptions and use deterministic templates for deletion requests.
- **Gmail and synthetic data are equally valid inputs to the same agent.** The product is provider-agnostic from day one.
- **Data deletion is the primary differentiator after unsubscribe.** Prioritize one complete deletion lifecycle over universal account closure.
- **Persistence must be real.** The accelerated demo makes it easy to demonstrate, but cannot substitute for durable state and verified frontend-independent execution.
- **Cost protection is P0.** Bounded execution, global quotas and an owner-controlled shutdown are mandatory. Budget limits override autonomous operation and public availability; no unapproved spending or automatic resource destruction without separate explicit authorization.
- **Private by default is P0.** The deployed app stays authenticated until owner demo review and explicit public-release approval. A public GitHub source repository is allowed from the start after secret/privacy checks.
- **Automatic expiration is P0.** Native Codex Automations reuse existing Fly access for cost monitoring, December 2 shutdown and final verification. A real UTC application expiration guard provides a fallback. The owner keeps the local computer awake; no GitHub Actions are required. Default shutdown is non-destructive and can leave storage charges.

---

**North star: Set it up once. GhostMe handles the rest.**

## Agent-first application and interactive demonstration addendum

This addendum governs the product experience and synthetic demonstration sequence. The original v2.3 text above remains part of the specification. Sections 3.1–3.3 remain authoritative for deployment, spending, expiration, and private access.

- Open on a minimal landing page with **Experience GhostMe** as the primary action. A single click authorizes the predefined fictional mission and starts an isolated, expiring workspace without email access or registration.
- Use dedicated Home, Activity, Needs You, Subscriptions, Privacy Cases, and Settings routes in a responsive application shell. Home leads with the mission, actual agent status, completed work, and exception previews. Account discovery, research, requests, and follow-through live together under Privacy Cases.
- Default to server-driven accelerated playback. The worker advances deterministic synthetic inputs through days 1, 4, 7, 12, 21, and 30, with a nominal 25 seconds between checkpoints. The interface reads persisted state and actual event outcomes. The demo can continue while the browser is closed and stops creating automatic work when the timeline ends.
- Use compact persistent clock controls for pause, resume, fast-forward, and confirmed reset. Pausing the clock leaves the agent available to act on approved current-day work. Pausing the agent in Settings holds its work independently. Completion preserves the workspace, case history, decisions, and replay.
- Show evidence and authorization for actions. Wait for explicit approval of the exact draft before sending an initial deletion request. Continue unrelated work while approvals are pending. Distinguish acknowledgment, provider-reported completion, and independently verified deletion.
- Keep Gmail labeled Coming soon until real OAuth and metadata retrieval have been verified against a dedicated synthetic test mailbox. Gmail does not block release of the complete synthetic experience. Future Gmail onboarding separates connection, preference setup, and standing authorization. It uses real time and separate credentials, decisions, and action state. An approved private recording may demonstrate a verified Gmail integration without asking judges to connect their accounts.
- Keep owner diagnostics behind owner access. Preserve one private Sprite maximum, the $3 or lower gross usage cutoff, the TypeSafe budget and job bounds, real UTC deployment expiry, and the existing native Codex watchdog and shutdown design. Evidence from the accelerated timeline and a locally running worker is distinct from verification of a hosted wake or the live TypeSafeAI connector.

## Final implementation and real-world execution addendum

This sprint supersedes earlier Gmail and correspondence priorities. The original brief and its appendices are preserved for reference. Sections 3.1–3.3 continue to govern spending, private access, and shutdown.

- Use the historical synthetic mailbox for scale, account evidence, and reproducible accelerated demonstrations. Keep the redesigned six-route application. Keep Gmail **Coming soon** and retain its provider abstraction.
- Use Jev through the official TypeSafeAI Sprites Connector for structured mailbox, research, and reply decisions. Send bounded fictional text or minimized feature flags. Keep private external messages, addresses, response bodies, credentials, and unsubscribe tokens outside inference. Record model decisions and local fallback accurately.
- Use the official AgentMail Connector with exactly two existing Free-plan inboxes. The user inbox handles both directions of private correspondence. An isolated deterministic business responder uses the second inbox for fictional companies. Verify actual list, read, header, thread, send, and reply capabilities from the authorized Sprite.
- Keep private and public state and transports separate. Anonymous sessions use simulated transport and an isolated clock. Private AgentMail work can pair synthetic history with real email. Only approved fictional case deadlines can use an accelerated clock. External subscriptions always use real time and separate standing authorization.
- Follow the full lifecycle from observing to following through. Prioritize one controlled privacy case from actual website research through exact owner approval, AgentMail transmission, acknowledgment, an authorized follow-up, and a provider-reported completion. The simulated business outcome and actual transport must be labeled independently.
- Start research from a trusted company site, retrieve bounded documentation, rank navigation and classify procedures with Jev, extract exact values deterministically, preserve sources, and escalate conflicting, unsupported, consequential, or identity-dependent steps.
- Use verified RFC 8058 HTTPS POST where the necessary signature coverage is available. Fall back to a supported and independently authorized email opt-out with a validated destination. Track the transmission outcome separately from marketing observed after submission. Research alternatives only where a trusted source and a supported safe action are available.
- Use durable SQLite jobs, bounded polling, idempotency, restricted business reply destinations, and persisted evidence. Verify hosted processing with the dashboard closed. Keep the one-Sprite, zero-Machine limit, the $3 or lower estimated gross cutoff, prepaid TypeSafe approval, and the native two-hour watchdog and December 2 shutdown and verification. Keep the deployment private until separately approved for public release.
- Report synthetic evaluation separately from live traces. Attempt a genuine external unsubscribe only if supported incoming mail and owner authorization are available. Never submit a fictional privacy request to an external company. Keep the recording and submission as review materials until the owner authorizes publication.

## November 28 owner budget revision

The owner approved a $15 gross Fly usage ceiling for the existing private Sprite. The effective circuit breaker uses the lower of the approved ceiling and the verified Free Plan allowance. Keep $3 as the default for configurations without a separately approved ceiling. Track the separately displayed $30 Sprites trial credit without applying it to the Free Plan conversion threshold. Preserve privacy, resource count, expiry, and shutdown controls.

## Private launch and category preferences addendum

The private AgentMail demo applies the same Keep, Review, and Remove categories as the synthetic demo. The owner activates standing authorization for the private inbox once. Ignore synthetic workspace preferences when deciding real actions. On activation or service startup, scan eligible existing mail and act on verified marketing that matches Remove. Preserve protected and Keep correspondence. Present unclear or unsupported actions for review. Private mailbox checks run at startup and on demand during the review period. Leave recurring wakes paused unless separately authorized. Keep the Sprite off while the owner adds demo email.
