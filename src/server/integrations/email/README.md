# Email Integration

The email worker uses the Resend HTTP API through a replaceable provider
interface. Configure `RESEND_API_KEY` and `EMAIL_FROM` before starting
`npm run worker:ai`. Keep email sending in the worker; ticket and reply APIs
only persist outbox events and never send email synchronously.

Replies are sent only after an agent explicitly selects **Send reply**.
Provider idempotency keys protect retries against duplicate delivery.
Temporary provider/network failures use bounded retries; configuration and
other permanent errors are surfaced as failed delivery state in the inbox.
Do not log recipient addresses, reply bodies, credentials, or provider
responses.
