# Non-Functional Requirements: AI-Powered Support Inbox

**Conventions**
- Requirements are numbered NFR-001 onward and use "The system shall..." language, consistent with the functional requirements.
- All numeric targets are **proposed starting points** based on the assumed scale below. They should be validated with engineering and early customers.
- **[EXT]** marks requirements that depend on an external system, as before.

## Planning Assumptions

| Assumption | Value (to validate) |
|---|---|
| Typical team using the product | 2 to 10 agents |
| Tickets per team | 100 to 1,000 per month |
| Peak burst (incident, outage) | Up to 50 tickets in 10 minutes |
| Platform scale, year 1 | Tens of teams, up to a few hundred |
| Average ticket record (message, AI output, reply, log) | About 10 KB |
| Tenancy model | **Open decision:** single-tenant per deployment or multi-tenant SaaS. Requirements below are written to hold for multi-tenant. |

---

## 1. Performance

### Response time

- **NFR-001** The system shall respond to public form submissions in under 500 ms at p95 and under 1.5 s at p99, measured server-side, excluding AI processing.
- **NFR-002** The system shall load the agent ticket list in under 1 s at p95 with up to 10,000 tickets stored, and shall apply filter changes in under 500 ms at p95.
- **NFR-003** The system shall load a ticket detail view in under 1 s at p95.
- **NFR-004** The system shall save a status change, override, or log entry and reflect it in the interface in under 500 ms at p95.
- **NFR-005** [EXT: LLM provider] The system shall complete AI processing (classification, summary, draft) in under 60 s at p95 from ticket creation, under normal provider conditions. LLM latency is outside the system's direct control, so this is a target and not a guarantee.
- **NFR-006** The system shall deliver a high-priority notification within 2 minutes at p95 of ticket creation, including AI processing time. [EXT: email provider]

### Throughput and load

- **NFR-007** The system shall sustain 5 form submissions per second across the platform and handle a burst of 50 tickets in 10 minutes without losing any ticket.
- **NFR-008** The system shall queue AI processing so that a burst delays AI results but never delays or blocks ticket acceptance.
- **NFR-009** The system shall keep the public form usable on a slow mobile connection, with the form page under 200 KB transferred and interactive in under 3 s on a throttled 4G connection.

### Availability and recovery

- **NFR-010** The system shall meet 99.5% monthly availability for the public form and the dashboard in v1. A planned increase to 99.9% should be assessed for paid tiers.
- **NFR-011** The system shall degrade gracefully when the AI provider is down: the form and dashboard remain fully usable, and affected tickets are flagged for manual triage.
- **NFR-012** The system shall run automated daily backups with a recovery point objective (RPO) of 24 hours or less and a recovery time objective (RTO) of 4 hours or less. Backup restoration shall be tested at least quarterly.
- **NFR-013** The system shall expose health checks and alert on error rate, queue depth, AI failure rate, and email delivery failure rate.

---

## 2. Security

### Authentication

- **NFR-014** The system shall store agent passwords only as salted hashes using a current adaptive algorithm (Argon2id or bcrypt), and shall enforce a minimum password length of 12 characters.
- **NFR-015** The system shall protect sign-in with throttling and temporary lockout after repeated failed attempts.
- **NFR-016** The system shall issue session cookies with the `HttpOnly`, `Secure`, and `SameSite` attributes, and shall expire sessions after a configurable inactivity period (default: 8 hours) and on sign-out.
- **NFR-017** The system shall support multi-factor authentication for agents (P1), and shall allow it to be required by an administrator.

### Authorization

- **NFR-018** The system shall enforce authorization on the server for every dashboard and API request. Hiding controls in the interface is not sufficient.
- **NFR-019** The system shall, if multi-tenant, isolate each team's data so that no request can read or modify another team's tickets, replies, or logs, and shall verify this with automated tests.
- **NFR-020** The system shall limit the public surface to the submission endpoint and its confirmation, with no public read access to any ticket.

### Data handling and application security

- **NFR-021** The system shall encrypt all traffic with TLS 1.2 or higher and shall redirect plain HTTP to HTTPS.
- **NFR-022** The system shall encrypt stored data at rest, including database and backups.
- **NFR-023** The system shall protect against the OWASP Top 10 risks, including XSS (output escaping, Content Security Policy), CSRF (tokens or same-site enforcement), and injection (parameterized queries only).
- **NFR-024** The system shall apply standard security headers (CSP, HSTS, X-Content-Type-Options, frame protections).
- **NFR-025** The system shall keep secrets (API keys, webhook credentials) in a secrets manager or protected environment configuration, never in source control, client code, or logs.
- **NFR-026** The system shall exclude personal data and message content from application logs, or mask them, retaining only ticket references and technical metadata.
- **NFR-027** The system shall validate webhook destinations and block requests to private, loopback, and link-local addresses, to prevent server-side request forgery.
- **NFR-028** The system shall scan dependencies for known vulnerabilities in the build pipeline and shall patch critical findings within 7 days.
- **NFR-029** The system shall record an audit trail of authentication events and configuration changes, retained for at least 12 months.

### AI-specific security

- **NFR-030** The system shall defend against prompt injection by treating ticket text strictly as data, validating all model output against a schema, and never executing model output as code or instructions.
- **NFR-031** [EXT: LLM provider] The system shall use an LLM provider that contractually commits not to train on customer data and that offers a data processing agreement, with the shortest practical data retention.
- **NFR-032** The system shall send the LLM only the data needed for the task (ticket content), and shall not send agent credentials, internal notes, or unrelated customer records.

### Payment data and sensitive content

- **NFR-033** The system shall not be designed to store payment card data or credentials. The public form shall tell submitters not to include card numbers or passwords. Automatic detection and redaction of such content is a P2 consideration, since billing tickets make accidental disclosure likely.

---

## 3. Scalability

- **NFR-034** The system shall support, without architectural change, 10 times the assumed year-1 volume: up to 100,000 tickets stored per team and up to 1 million tickets platform-wide.
- **NFR-035** The system shall run the web application as stateless instances that can scale horizontally behind a load balancer.
- **NFR-036** The system shall run AI processing, email sending, and notifications as queued background jobs that scale independently of the web tier, with controlled concurrency to respect provider rate limits.
- **NFR-037** The system shall index the database for the primary access patterns (status, category, priority, creation date, ticket reference) so list performance in NFR-002 holds as volume grows.
- **NFR-038** The system shall estimate storage at about 10 KB per ticket (roughly 10 GB per million tickets) and shall alert when storage use reaches 80% of the provisioned capacity.
- **NFR-039** [EXT: LLM provider] The system shall limit tokens per ticket (including truncation of very long messages), track AI cost per ticket and per team, and alert when spend passes a configurable budget, so that growth or abuse cannot cause uncontrolled costs.
- **NFR-040** The system shall support an archival or retention policy for old resolved tickets, so the active working set stays small.

---

## 4. Accessibility

- **NFR-041** The system shall conform to **WCAG 2.2 Level AA** for the public form, the confirmation page, the agent dashboard, and the sign-in flow.
- **NFR-042** The system shall be fully operable by keyboard alone, with a visible focus indicator and a logical focus order, including filters, status changes, draft editing, and sending.
- **NFR-043** The system shall give every form field a programmatically associated label and shall identify errors in text, tied to the field, and announce them to assistive technology.
- **NFR-044** The system shall meet minimum contrast ratios of 4.5:1 for text and 3:1 for interface components, and shall not rely on color alone to convey priority, status, or category (badges shall carry text).
- **NFR-045** The system shall announce asynchronous changes (for example a ticket moving from "processing" to triaged, or a send failure) to screen readers through live regions.
- **NFR-046** The system shall remain usable at 200% zoom and at narrow widths without loss of content or horizontal scrolling, and shall provide touch targets of at least 24 by 24 CSS pixels.
- **NFR-047** The system shall use an authentication method that does not depend on a cognitive function test, and the bot protection on the public form shall not require visual puzzles or similar challenges.
- **NFR-048** The system shall verify accessibility through automated checks in the build pipeline plus a manual keyboard and screen reader review before release.
- **NFR-049** The system shall set the page language correctly (English and French) and shall send replies as plain-text-friendly email with a logical structure.

---

## 5. Compliance

*Applicability depends on where customers and submitters are located. The following is product planning, not legal advice, and should be confirmed with counsel.*

### GDPR (and similar data protection laws): applies if EU/EEA individuals' data is processed

- **NFR-050** The system shall define roles clearly: the customer team is the **controller** of its tickets and the product operator is the **processor**, with a data processing agreement available to every customer.
- **NFR-051** The system shall support data subject rights on request: access and export of a person's tickets, correction, and deletion or anonymization, including AI outputs and activity entries linked to them, within 30 days.
- **NFR-052** The system shall allow a configurable retention period per team (proposed default: 24 months after resolution), after which tickets are deleted or anonymized automatically.
- **NFR-053** The system shall show a link to a privacy notice on the public form, explaining what is collected, why, and that AI is used to process the request.
- **NFR-054** The system shall maintain a public, current list of sub-processors (hosting, LLM provider, email provider) and shall notify customers of changes.
- **NFR-055** [EXT: hosting, LLM, and email providers] The system shall keep personal data in an approved region where possible and shall use a lawful transfer mechanism (such as standard contractual clauses) where data leaves the EEA.
- **NFR-056** The system shall support breach detection and notification processes that allow customers to meet the 72-hour notification deadline.
- **NFR-057** The system shall collect only the data fields needed to handle a request (data minimization).
- **NFR-058** The system shall have its AI use reviewed for transparency obligations under applicable AI regulation (such as the EU AI Act). Agent review before sending is an existing safeguard, and the review should still confirm the required disclosures.
- Other regional data protection laws that apply depending on customer location should be identified before launch in those markets.

### SOC 2

- **NFR-059** SOC 2 certification is **not required for v1**. The system shall nevertheless be built with auditable controls (access logging per NFR-029, encryption per NFR-021 and NFR-022, backups per NFR-012, change management through reviewed deployments) so that a SOC 2 Type I audit can follow when customers, especially ESNs serving enterprise clients, require it (P2).

### HIPAA

- **NFR-060** HIPAA is **not applicable** to v1. The product shall not be marketed for, and its terms of use shall prohibit, the submission of protected health information. Serving healthcare customers would require a separate decision, including business associate agreements with every sub-processor, notably the LLM provider.

---

## Requirements Needing a Product or Legal Decision

| Topic | Question | Related |
|---|---|---|
| Tenancy | Single-tenant or multi-tenant? This drives isolation and scaling design. | NFR-019, NFR-034 |
| Availability | Is 99.5% acceptable, or do ESN customers need 99.9% or contractual SLAs? | NFR-010 |
| Data residency | Must EU customers' data stay in the EEA, including the LLM provider? | NFR-055 |
| Retention | Is 24 months the right default, and may customers shorten it? | NFR-052 |
| MFA | Required for all agents or optional in v1? | NFR-017 |
| AI regulation | What disclosures are needed on the public form and in sent replies? | NFR-053, NFR-058 |
| Certification | When does a customer demand SOC 2, and can that be a trigger for the audit? | NFR-059 |
