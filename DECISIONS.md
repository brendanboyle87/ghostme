# GhostMe decisions

| Decision | Reason |
| --- | --- |
| Keep the v2.3 source byte-for-byte in Git | Sections 3.1–3.3 govern all deployment and runtime decisions. |
| Start with a private GitHub repository | Source can be made public following a review of the complete publishable history. The application has a separate owner-controlled gate. |
| Use a single Node service and SQLite in the initial implementation | The specification describes TypeScript, React, Vite, Tailwind, and Hono/Fastify as preferences. Node's native HTTP and SQLite allow the current implementation to run locally and on one Sprite without external services. Validate the application contract and choose further framework work on its merits. |
| Separate real UTC from the demo timeline | A demo advance or reset cannot extend deployment or reset spending counters. |
| Use live Jev only for synthetic profiles while Gmail/provider terms are unresolved | Keep Gmail-derived data out of external inference. The official connector retains the provider key. |
| Use short Tasks API holds only for work in progress | Sprite services may suspend when idle. The agent needs a verified scheduled or event-driven wake, with no keep-alive loop. |
| Pause and restrict access on stale billing evidence | A local estimate can stop app-controlled work, while Fly continues to control billing and storage. |
| Surface only review items with a decision or concrete safety or delivery concern | Lists without a supported one-click action stay visible in Subscriptions without filling the review queue. Hosting shutdown stays in the owner runbook and lifecycle tooling; the visitor sees an availability state. |
| Append the agent-first addendum to the original specification | Preserve the committed v2.3 source while recording the owner’s updated product and demo requirements. |
| Persist six playback checkpoints in the existing guard | Use the worker lease, simulated mailbox provider, case engine and action budget. Keep a bounded window for approval and follow-through. |
| Separate demo clock from workspace worker pause | Judges can hold simulated time and still act on current-day work. Agent pause holds all workspace execution. Replay changes generations without resetting counters. |
| Use six server-backed routes and record drawers | Home can summarize the mission while the audit, exception center, subscription evidence and consolidated Privacy Cases each have a dedicated destination. |
| Use AgentMail through its existing official gateway | The Sprite holds connector URLs and the two inbox identifiers. Fly keeps the API keys. The private runtime gates access and sending independently of the public demonstration. |
| Keep the two mail processors in one leased cycle with independent SQLite ledgers | A bounded incremental scan advances durable inbox windows. Case outcomes are derived from incoming correspondence. The responder has its own state and sends only to the private user inbox. |
| Use signed loopback access to fictional company documentation | The agent starts at the homepage, retrieves bounded same-site HTML and chooses relevant pages. It extracts mailto, time, and procedure evidence deterministically. External URL safety checks are unchanged. |
| Require agreement between policy evidence and a structured procedure or response decision | Uncertain Jev outputs create an exception. When inference is unavailable within quota, explicit local fallback decisions remain visible in case records. |
| Keep the AgentMail clock and fictional case clock distinct | Only the controlled case uses simulated days. External mail processing, authorization, transmission and monitoring operate on real time. |
| Bind email unsubscribe approval to one message and its precise envelope | Accept an authenticated sending domain or its dedicated `leave.` subdomain when the destination uses a supported `leave-` mailbox. Preserve the original token’s case. A missing List-ID is compatible with a one-message approval. |
| Bind HTTPS one-click approval to the exact message and URL | The local private worker verifies both DKIM-signed unsubscribe fields in a bounded original message. It can approve a request without List-ID, keeps the recipient URL in memory, and records the attempt before the POST. The hosted gateway returned HTTP 403 for original-message retrieval. |
| Record the owner’s $15 ceiling independently of the provider allowance | The effective stop point is the lower of the gross ceiling and the observed Free Plan allowance. The $30 Sprites trial credit is tracked separately. |
| Publish the reviewed source independently of the Sprite | Judges can inspect the TypeSafeAI and AgentMail code and run the synthetic demo locally. Anonymous access to the hosted app requires a separate owner decision. |
