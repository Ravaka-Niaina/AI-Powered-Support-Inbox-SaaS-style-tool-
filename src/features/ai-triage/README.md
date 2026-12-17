# AI Triage Feature

The worker sends each new ticket to the local node-llama-cpp model for
classification, prioritization, summarization, and reply drafting. The
customer-provided fields are passed as untrusted data. All generated fields
must pass `aiTriageResultSchema` before any AI result is persisted.

The configured schema uses the ticket table's category and priority enums.
Invalid JSON and schema-invalid output are retried just like provider errors;
no partial AI result is saved.
