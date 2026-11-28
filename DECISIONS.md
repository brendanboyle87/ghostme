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
