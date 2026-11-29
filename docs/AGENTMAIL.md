# Private AgentMail workflow

GhostMe uses the official Fly AgentMail connector with the two existing inboxes. The user mailbox sends and receives. The second inbox handles controlled fictional-company responses. Keep the API key in the Fly connector. Configure only the gateway base URL and two inbox IDs in the mode-0600 deployment record. [Fly connector guide](https://fly.io/sprites/ecosystem/#use-sprites-with-agentmail) · [AgentMail permissions](https://docs.agentmail.to/permissions)

## Runtime boundaries

| Path | Inputs and actions | Clock |
| --- | --- | --- |
| Anonymous-ready demo | Synthetic history, controlled company HTTP requests, fictional correspondence and isolated preferences | Demo days |
| Private FitTrack case | Synthetic account evidence, controlled HTTP research, actual AgentMail messages and owner-approved follow-up | Fictional processing days. Calls, polling and delivery retry limits use real time. |
| Private external mail | AgentMail message-list metadata, local classification, explicit authorization for eligible unsubscribe | Real UTC |

The shared worker takes a single durable lease and reserves inference and AgentMail work in the application guard. Each inbox has a durable overlapping time window, bounded page size and a deduplication ledger. The fictional responder has its own SQLite state. A response can change an agent case only when an approved case has been submitted and correlated with mail received from the configured business inbox. AgentMail replies use its native reply endpoint, with a case-reference-correlated new email only after definitive connector rejection of that reply route. Provider requests use stable idempotency keys. An ambiguous result is held for review once the bounded recovery window ends.

Jev receives compact structured evidence through the official TypeSafe gateway. External mail subject text, addresses, headers, bodies, and unsubscribe parameters stay outside external inference. For approved controlled correspondence, the response decision uses local evidence flags and keeps the extracted case reference and processing interval in the application. AgentMail list metadata provides aggregate DKIM and DMARC verdicts. The one-click path verifies both unsubscribe fields in the original message in memory after the owner selects **Verify one-click headers**. A separate approval binds the exact message and endpoint before the POST. The owner sees the host. GhostMe keeps the recipient-specific URL in memory. The email fallback accepts the authenticated sender domain or its dedicated `leave.` subdomain with a validated `leave-` mailbox. Approval binds the exact message, recipient, subject, and body. A one-message approval works without List-ID. [TypeSafe data use](https://help.typesafe.ai/articles/5974925716) · [AgentMail original message](https://docs.agentmail.to/api-reference/inboxes/messages/get-raw) · [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058.html)

The official Fly AgentMail connector is designed for polling. GhostMe caps each request and checks its global expiry and budget before dispatch. Scheduled jobs remain durable while the Sprite sleeps. A hosted wake requires the approved native Codex trigger. [Fly AgentMail connector](https://fly.io/sprites/ecosystem/#use-sprites-with-agentmail) · [AgentMail rate limits](https://docs.agentmail.to/knowledge-base/rate-limits)

## Private review

1. Run authenticated port forwarding using the approved Sprite. Open the loopback address with username `ghostme` and the password stored locally in `.ghostme/lifecycle/deploy-password`. Close the proxy after the review so the Sprite can suspend.
2. Activate the synthetic experience, open **Settings**, and choose **Start private mailbox review**. The private card reports live inbox access, any external lists and the fictional case clock. Use **Check for mail** when a run is due.
3. Open **Privacy Cases → Private AgentMail cases → FitTrack**. Check the published procedure, exact recipient and content, and the single authorized follow-up before approving.
4. Use **Check for mail** to process business inbox receipt, then check again to receive the acknowledgment. Once the case has a follow-up date, advance only the fictional case by seven days. A further bounded cycle processes the follow-up at the business inbox, and the next cycle receives the company’s completion reply.
5. Expand **Email correspondence** to trace the submitted request, provider reply, follow-up and final response. The reported deletion concerns the fictional FitTrack account. Keep mailbox identifiers and local credentials out of shared recordings.

The November 28 run completed with four actual emails and a Jev decision for each inbound response. To re-record the completed timeline, open the existing case and expand its correspondence entries. Use a new approved case for any new transmission. [Observed private run](../STATUS.md#private-fittrack-evidence) [Private access and deployment](DEPLOYMENT.md)

The first external manual check received six actual messages and held all five sender records from external action. In **Settings → Private AgentMail workspace**, select **Check email unsubscribe** to review a previously observed marketing message. Confirm the exact recipient and select **Approve email unsubscribe** for a supported envelope. The worker revalidates it before sending. AgentMail acceptance means submitted, and later marketing appears in monitoring. [Live intake evidence](../STATUS.md#private-external-inbox-evidence)

### Category preferences at launch

The private workspace uses the same Keep, Review and Remove categories as the synthetic demo. On first activation choose **Start with automatic unsubscribe**, or open the existing private workspace preferences and select **Enable automatic AgentMail unsubscribe**. After activation, an owner can change individual categories or switch the inbox back to review first. Default Remove categories are retail, restaurant and software marketing. The scan checks recent existing mail as well as later arrivals. Review Home for submission and preservation counts, and inspect Activity for the recorded authorization and each accepted action.

The worker finishes its requested scan before evaluating automatic actions. It requires authenticated marketing, prefers verified HTTPS, validates the exact email fallback, and limits automatic mailto content to routine opt-out language. Keep, protected and uncertain mail remain intact. The initial window is seven days and later scans use the saved cursor. A service start or the **Check for mail** button requests a scan. Fictional clock changes and other operations do not initiate recurring polling. In the private hosted test, AgentMail accepted two opt-out emails under the owner’s standing retail preference. GhostMe entered monitoring for each list. [Hosted results](../STATUS.md#private-external-inbox-evidence)

The owner can also authorize automatic unsubscribe in the private deployment record for the exact user inbox. The next launch then scans and acts before a browser connects. A saved switch to review first survives restarts. [Private startup configuration](DEPLOYMENT.md#final-sprint-setup)

Run `node --test test/one-click.test.js` for the local signed-message and approval workflow. The hosted gateway returned HTTP 403 for the original-message route during the private inbox test. A live one-click request still requires successful original-message retrieval and signature verification. [Live intake evidence](../STATUS.md#private-external-inbox-evidence)
