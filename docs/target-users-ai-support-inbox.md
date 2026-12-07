# Target Users

*Personas are hypotheses based on the product description and should be validated through discovery interviews.*

## Primary Persona: "Part-Time Support Handler" (Sam)

**Role:** Founder, developer, project lead, or part-time support hire at a small tech startup (5-30 people) or ESN (IT services firm). Support is one of several hats, not the full job.

**Goals**

- Clear the support queue quickly without losing a day of focused work
- Make sure urgent or blocking issues are seen first
- Send replies that are accurate, polite, and consistent in tone
- Keep a simple record of what was asked and answered, for handoffs and for client reporting (especially in an ESN)

**Constraints**

- Little time: support work happens in short windows between development, delivery, or meetings
- No dedicated support operations, no helpdesk admin, no QA process
- Limited budget and low tolerance for tool setup or per-seat pricing
- Accountable for what is sent, so they will not send a reply they have not read (a wrong answer to a client damages the relationship)
- Often handles tickets across several customers or projects, which means frequent context switching

**Technical proficiency:** High. Comfortable with APIs, logs, and configuration, and able to judge whether a bug report is plausible. They expect the tool to be fast and keyboard-friendly. They are skeptical of AI output until they see it behave correctly, but are not intimidated by it.

## Secondary Persona: "Ticket Submitter" (Dana)

**Role:** Customer or end user of the startup's product, or a client contact at a company served by the ESN. They reach support through a public form.

**Goals**

- Describe a problem or request once and get a useful answer quickly
- Know the request was received and understood
- Get an honest sense of when to expect a response

**Constraints**

- Only a few minutes to write the request, and no patience for long forms
- Varying technical level: some are developers who paste logs, others are non-technical staff who describe symptoms vaguely
- Cannot see internal context, priorities, or workload
- Often writes while frustrated (a blocked workflow, a billing error)

**Technical proficiency:** Low to high, and unpredictable. The product cannot assume any particular level.

## Segment Variation Within the Primary Persona

| | Small tech startup | ESN |
|---|---|---|
| Typical handler | Founder or engineer | Project lead, account manager, or delivery manager |
| Ticket sources | Product users (many, mostly self-serve) | Clients (fewer, higher-value, contractual) |
| Typical categories | Bugs, feature requests, billing | Change requests, incidents, billing/invoicing |
| Response expectations | Informal, speed-driven | Often tied to service commitments |
| Cost sensitivity | Very high | High, but justified by billable time saved |

## Key Behavioral Differences That Affect Product Decisions

| Dimension | Handler (Sam) | Submitter (Dana) | Product implication |
|---|---|---|---|
| Relationship to the product | Repeated daily or weekly use, builds expertise | One-off, occasional, no learning curve tolerated | Handler needs speed and depth; submitter needs near-zero friction |
| Tolerance for effort | Will invest minutes to review and edit | Will abandon a long or confusing form | Intake must be short; review can be richer |
| Trust in AI | Evaluates AI output critically before sending | May not know AI is involved; cares only about correct, human-sounding answers | Human review before sending is a requirement of the handler's trust, not an optional feature |
| Cost of error | Reputational risk if a wrong reply goes out | Wasted time, lost confidence in the vendor | Accuracy matters more than automation rate |
| Information quality | Wants structured, concise context | Provides messy, incomplete, unstructured text | The product must bridge unstructured input and structured agent needs |
| Success signal | Fewer hours on support, no missed urgent tickets | Fast, clear answer | Measure both handling time and customer-perceived response quality |
| Visibility needs | Needs status, history, and handoff context | Needs confirmation and expectation of timing | Two separate information needs, not one shared view |

## Decision Guidance

- **Design priority:** The handler is the primary buyer and daily user, so the dashboard experience takes precedence when trade-offs arise. The submitter's experience must still be frictionless, since poor input quality undermines everything downstream.
- **Out of scope (for now):** Dedicated support teams at larger companies (20+ agents), who need routing rules, SLAs by plan, and workforce management.
