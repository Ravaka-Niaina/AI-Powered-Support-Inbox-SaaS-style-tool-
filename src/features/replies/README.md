# Replies Feature

Agents can edit an AI draft or write a reply, save it as a draft, and explicitly
queue it for email delivery. Reply text is stored separately from the immutable
AI-generated suggestion. The worker sends queued replies through the configured
email provider, records delivery state and activity, and retries transient
failures with bounded backoff. Failed replies can be retried from the ticket
detail view.
