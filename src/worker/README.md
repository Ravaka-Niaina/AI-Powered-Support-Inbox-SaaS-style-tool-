# Background Worker

Run the durable ticket-triage and email-delivery worker separately from the web app with
`npm run worker:ai`. It polls the PostgreSQL outbox, claims one available
`ticket.created`, `reply.send`, or `ticket.high_priority_digest` event
using a row lock and lease. It calls the AI feature or configured email
provider as appropriate. It loads `.env.local` for local development; production environments
can provide configuration directly. Start it after applying the migrations.

Set `AI_MODEL` to the local GGUF model path. It defaults to
`./models/hf_bartowski_Llama-3.2-1B-Instruct-Q4_K_M.gguf`. `AI_MAX_RETRIES` defaults to 2 retries after the initial
attempt (3 total attempts); retry delays use exponential backoff and can be
configured with `AI_RETRY_BASE_DELAY_MS` and `AI_RETRY_MAX_DELAY_MS`.
`OUTBOX_LEASE_MS` controls recovery of jobs left processing after a worker
crash, and `WORKER_POLL_INTERVAL_MS` controls idle polling.

Configure `RESEND_API_KEY` and `EMAIL_FROM` for reply email and high-priority
workspace alerts. Replies require an explicit agent send action. High and
urgent triage results and agent escalations are batched into one digest per
workspace per UTC hour. Delivery uses provider idempotency keys, bounded
retries, and append-only activity events; failed deliveries can be retried from
the ticket detail view.

Successful results are stored only after complete schema validation. Once
attempts are exhausted, the outbox event and AI run are marked failed, the
ticket is flagged for manual triage, and an activity event is recorded. The
ticket remains in its existing `new` status.
