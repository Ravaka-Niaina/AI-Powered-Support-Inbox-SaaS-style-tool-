# Activity Feature

Ticket activity is appended transactionally when intake, AI triage, status
changes, and agent overrides occur. Agent-facing reads are tenant-scoped and
provide both ticket-specific history and the latest workspace events. No
activity update or delete endpoint is exposed.
