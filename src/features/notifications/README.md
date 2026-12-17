# Notifications Feature

High and urgent AI triage results, and agent priority escalations, enqueue
workspace notification digests. Tickets are grouped into one digest per UTC
hour and delivered to workspace members by the outbox worker, with
per-recipient idempotency, bounded retries, append-only activity, and a manual
retry action for failed digests.
