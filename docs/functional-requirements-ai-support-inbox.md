# Functional Requirements: AI-Powered Support Inbox

**Conventions**
- Requirements use "The system shall..." language and are numbered FR-001 onward.
- **[EXT]** marks a requirement that depends on an external system. The dependency is named in brackets, for example [EXT: LLM provider].
- Each group references the user stories it traces to.
- "Agent" means an authenticated staff user (Sam). "Submitter" means the person using the public form (Dana).

---

## 1. Public Ticket Intake
*Traces to Story 1.1*

- **FR-001** The system shall provide a public web form, accessible without authentication, for submitting a support request.
- **FR-002** The system shall collect from the submitter: name, email address, subject, and message. The system shall not ask the submitter for a category or priority.
- **FR-003** The system shall validate every submission against a single shared schema (Zod) on both the client and the server, and the server-side validation shall be authoritative.
- **FR-004** The system shall enforce length limits on each field, including a message length between 10 and 5,000 characters (configurable), and shall show these limits in the form.
- **FR-005** The system shall display field-level error messages that identify the invalid field and the reason, and shall preserve the submitter's entered data after a failed submission.
- **FR-006** The system shall store every accepted submission as a ticket with status `new`, a unique ticket reference, and a creation timestamp.
- **FR-007** The system shall show the submitter a confirmation containing the ticket reference after a successful submission.
- **FR-008** The system shall prevent duplicate ticket creation from repeated submissions of the same request (for example a double-click or retry).
- **FR-009** The system shall store submitted content as plain text and shall escape it wherever it is rendered, so that submitted content is never executed as markup or script.
- **FR-010** The system shall save the ticket before the AI pipeline starts, so that a pipeline failure never causes a submission to be lost.

## 2. Abuse Protection
*Traces to Story 1.2*

- **FR-011** The system shall limit public submissions by client IP within configurable one-second, one-minute, one-hour, and one-day windows. The system shall check the limit before parsing or resolving submission data. Default limits are 5, 30, 100, and 500 requests respectively.
- **FR-012** The system shall maintain rate-limit counters in process memory. Limits are per application instance and reset when that instance restarts; deployments requiring cross-instance consistency shall use a shared rate-limit store.
- **FR-013** The system shall respond to rate-limited requests with HTTP 429 and a message that tells the submitter when to retry.
- **FR-014** The system shall include a bot-detection mechanism that does not require a visible challenge (for example a honeypot field) and shall reject submissions that trip it.
- **FR-015** The system shall not send rejected, invalid, or rate-limited submissions to the AI pipeline.

## 3. Authentication and Access Control
*Traces to Stories 2.1, 3.2, 4.1*

- **FR-016** [EXT: authentication provider or session store, if not built in-house] The system shall require authentication for the agent dashboard and for all ticket-reading, ticket-editing, and reply-sending endpoints.
- **FR-017** The system shall return an authentication error (HTTP 401) or redirect to sign-in when an unauthenticated request targets a protected route.
- **FR-018** The system shall support a single agent role in v1, in which every authenticated agent has the same permissions.
- **FR-019** The system shall not expose AI output, internal fields, or the activity log through any public endpoint.

## 4. Agent Dashboard and Filtering
*Traces to Stories 2.1, 2.2*

- **FR-020** The system shall display all tickets to authenticated agents in a list showing subject, category, priority, status, summary snippet, and time since submission.
- **FR-021** The system shall sort the list by priority (high first) and then by creation time (oldest first) by default.
- **FR-022** The system shall paginate or incrementally load the ticket list.
- **FR-023** The system shall let agents open a ticket detail view that shows the original message, submitter details, AI summary, AI category and priority, draft reply, status, and activity log.
- **FR-024** The system shall let agents filter the list by status, category, and priority.
- **FR-025** The system shall combine different filters with AND logic and multiple values within one filter with OR logic.
- **FR-026** The system shall represent the active filter state in the page URL, so that a filtered view can be bookmarked and shared.
- **FR-027** The system shall let agents clear all active filters in a single action.
- **FR-028** The system shall provide an explicit "Uncategorized" filter value for tickets without a valid category.
- **FR-029** The system shall show a "processing" indicator for tickets whose AI pipeline has not completed, and a "needs manual triage" indicator for tickets whose pipeline failed.
- **FR-030** The system shall display an empty-state message when no tickets match the active filters.

## 5. AI Pipeline: Classification, Summarization, Drafting
*Traces to Stories 3.1, 3.2*

- **FR-031** The system shall start the AI pipeline asynchronously after a ticket is saved, so that the submitter's request never waits for AI processing.
- **FR-032** [EXT: LLM provider API] The system shall send the ticket content to an LLM and request, as structured JSON: a category, a priority, a summary, and a draft reply.
- **FR-033** The system shall validate the AI response against a defined schema before saving any of it, including: required fields present, category limited to `billing`, `bug`, or `feature_request`, priority limited to `low`, `medium`, or `high`, and length limits on the summary and draft.
- **FR-034** The system shall save AI output only when the whole response passes validation, and shall never save partial or malformed output.
- **FR-035** The system shall retry a failed or invalid AI response a limited, configurable number of times (default: 2).
- **FR-036** The system shall, after retries are exhausted, mark the ticket as AI-failed, keep it visible in the dashboard, and make it available for manual triage and manual reply writing.
- **FR-037** The system shall treat ticket text as untrusted data in the AI request, and shall ensure that instructions contained in a ticket cannot change the output schema, the allowed values, or system behavior.
- **FR-038** The system shall process tickets written in English and French, and shall record the language used for the generated summary and draft [language rule to be confirmed].
- **FR-039** The system shall constrain draft replies so that they do not state unverified specifics (refund amounts, fix dates, account details) and instead acknowledge receipt and state that the team is investigating when the information is not available.
- **FR-040** The system shall record, for each AI run, the model identifier, timestamp, outcome (success or failure), and the number of attempts.
- **FR-041** [EXT: LLM provider API] The system shall apply timeouts to LLM calls and shall handle provider errors, rate limits, and outages without losing or blocking tickets.

## 6. Agent Review and Overrides
*Traces to Stories 3.1, 3.2*

- **FR-042** The system shall label the category, priority, summary, and draft reply as AI-generated wherever they are displayed.
- **FR-043** The system shall let an agent override the AI category and priority, and shall store the override separately from the original AI value.
- **FR-044** The system shall let an agent edit the draft reply, and shall preserve the original AI draft unchanged and viewable.
- **FR-045** The system shall never send a reply automatically. A reply shall be sent only after an explicit agent action.
- **FR-046** [EXT: transactional email provider] The system shall send the agent-approved reply by email to the submitter's address.
- **FR-047** The system shall record each sent reply, including final text, timestamp, and sending agent.
- **FR-048** The system shall show the agent an error when email delivery fails, shall not mark the reply as sent, and shall not advance the ticket status as a result of the failed send.
- **FR-049** The system shall prevent a reply from being sent when its content is empty or exceeds the maximum length.

## 7. Ticket Status Workflow
*Traces to Story 4.1*

- **FR-050** The system shall support exactly three ticket statuses in v1: `new`, `in_progress`, and `resolved`.
- **FR-051** The system shall assign status `new` to every ticket at creation.
- **FR-052** The system shall let an agent change a ticket's status from both the list view and the detail view.
- **FR-053** The system shall let an agent reopen a `resolved` ticket by setting it to `in_progress`.
- **FR-054** The system shall prompt the agent to update the status after a reply is sent, and shall not change the status without agent confirmation.
- **FR-055** The system shall persist status changes immediately and shall show the updated status in the list without a manual page refresh.
- **FR-056** The system shall resolve concurrent edits to the same ticket by applying last-write-wins and shall record each change in the activity log.

## 8. Activity Log
*Traces to Story 4.2*

- **FR-057** The system shall record an activity entry for each of the following events: ticket creation, AI run outcome (including failures and retries), category or priority override, draft edit, reply sent, status change, and notification attempt.
- **FR-058** The system shall record for each entry the event type, actor (agent identity, "AI", or "System"), timestamp, and relevant before and after values.
- **FR-059** The system shall make activity entries append-only, with no edit or delete capability for agents.
- **FR-060** The system shall display a ticket's activity log in chronological order on its detail view.

## 9. High-Priority Notifications
*Traces to Story 5.1*

- **FR-061** The system shall trigger a notification when a ticket is assigned high priority by the AI pipeline.
- **FR-062** [EXT: transactional email provider] The system shall deliver the notification by email to a configured agent address or list.
- **FR-063** [EXT: customer-configured webhook endpoint] The system shall, when a webhook URL is configured, send an HTTP POST with a JSON payload that follows a documented, versioned schema (P2).
- **FR-064** The system shall include in each notification the ticket reference, subject, category, AI summary, and a direct link to the ticket detail view.
- **FR-065** The system shall send at most one high-priority notification per ticket, regardless of AI retries or reprocessing.
- **FR-066** The system shall retry failed notification deliveries a limited number of times, then record the failure in the activity log without blocking ticket creation or processing.
- **FR-067** The system shall not send a notification for tickets whose priority could not be determined.
- **FR-068** The system shall limit notification volume with a configurable cap (default: 20 per hour) or batching, to avoid flooding recipients during an incident [exact behavior to be confirmed].
- **FR-069** The system shall not allow webhook URLs that target private or internal network addresses [security requirement for server-side requests].

## 10. Data Handling
*Cross-cutting*

- **FR-070** [EXT: primary database] The system shall persist tickets, AI outputs, overrides, replies, status history, and activity entries durably.
- **FR-071** The system shall not send submitter personal data to external services beyond what each is needed for (LLM provider: ticket content; email provider: recipient address and message).
- **FR-072** The system shall not store secrets (API keys, webhook credentials) in client-side code or in logs.

---

## External Dependency Summary

| Dependency | Used by | Risk if unavailable | Needed behavior |
|---|---|---|---|
| LLM provider API | FR-032, FR-041 | No triage or drafts | Ticket stays saved, flagged for manual triage (FR-036) |
| Transactional email provider | FR-046, FR-062 | Replies and alerts not delivered | Visible error, no false "sent" state (FR-048), logged retries (FR-066) |
| Customer-configured webhook endpoint | FR-063 | Missed alerts | Limited retries, failure logged (FR-066) |
| Rate-limit store (Redis or database) | FR-012 | Abuse protection fails | Decide whether to fail open or closed, to be confirmed |
| Authentication provider or session store | FR-016 | Agents cannot sign in | Standard sign-in error handling |
| Primary database | FR-070 | Total outage | Standard availability expectations |

## Requirements Needing a Product Decision

- **FR-038:** Which language should summaries and drafts use for French tickets?
- **FR-068:** What notification cap or batching rule is acceptable?
- **FR-012:** Should rate limiting fail open (allow submissions) or fail closed (block them) if its store is down?
- **Not covered here, flagged from earlier open decisions:** a confirmation email to the submitter, and customer replies flowing back into the system. Both would add requirements under Intake and Email.
