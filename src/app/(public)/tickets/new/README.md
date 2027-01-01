# Ticket Creation Page

Authenticated workspace-member ticket creation page. The signed-in member's
name, email, and user ID are applied automatically; the form collects only the
issue information.

Ticket creation, its initial pending AI run, and its `ticket.created` outbox
event are saved atomically. AI processing happens asynchronously in the
separate worker and never delays the submission response.
