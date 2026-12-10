# Background Worker

Run the durable ticket-triage worker separately from the web app with
`npm run worker:ai`. It polls the PostgreSQL outbox, claims one available
`ticket.created` event using a row lock and lease, and calls the AI triage
feature. It loads `.env.local` for local development; production environments
can provide configuration directly. Start it after applying the migrations.

Set `OPENAI_API_KEY` to enable provider calls. `AI_MODEL` defaults to
`gpt-4o-mini`. `AI_MAX_RETRIES` defaults to 2 retries after the initial
attempt (3 total attempts); retry delays use exponential backoff and can be
configured with `AI_RETRY_BASE_DELAY_MS` and `AI_RETRY_MAX_DELAY_MS`.
`OUTBOX_LEASE_MS` controls recovery of jobs left processing after a worker
crash, and `WORKER_POLL_INTERVAL_MS` controls idle polling.

Successful results are stored only after complete schema validation. Once
attempts are exhausted, the outbox event and AI run are marked failed, the
ticket is flagged for manual triage, and an activity event is recorded. The
ticket remains in its existing `new` status.
