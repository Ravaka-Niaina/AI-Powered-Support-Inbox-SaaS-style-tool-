# Job Handlers

`process-ticket-created.ts` handles durable `ticket.created` outbox events:
it validates the event payload, loads the tenant-owned ticket, validates the
complete AI result, and records completion, retry, or manual-triage outcomes.
Provider errors and invalid model output never block ticket intake.
