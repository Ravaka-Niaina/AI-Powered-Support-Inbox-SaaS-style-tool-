# New Ticket Page

Public ticket submission page. Collect customer details and issue information
and show clear validation and submission feedback.

Ticket creation, its initial pending AI run, and its `ticket.created` outbox
event are saved atomically. AI processing happens asynchronously in the
separate worker and never delays the submission response.
