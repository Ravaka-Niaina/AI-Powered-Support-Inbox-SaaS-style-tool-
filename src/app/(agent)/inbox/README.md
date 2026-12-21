# Agent Inbox

The authenticated workspace inbox loads persisted tickets and AI triage results
through tenant-authorized ticket endpoints. Search, status/category/priority
filters (including uncategorized), pagination, and filter state in the URL are
available to workspace agents.

Agents can change ticket status and set or clear category and priority
overrides. Each change is written with its before/after values and actor to the
append-only activity event table. The dashboard shows ticket and workspace
activity directly from that table. Agents can review and edit an AI-generated
reply, save drafts, and explicitly queue customer email. High-priority ticket
alerts are delivered separately to workspace members, with delivery state and
manual retry controls available in the ticket detail panel.

Workspace administrators can open Manage team to provision an agent account
that already has a password credential, or save a seven-day pending
invitation. Invitation passwords are stored as scrypt hashes and are not
emailed automatically. The invited team member can sign in with that email and
password; their account and invited workspace role are created on first
successful sign-in. The platform administrator can also save administrator
invitations across workspaces. Workspace administrators and the platform
administrator can change member roles or remove members. The platform super
admin cannot be removed or have their role changed, and a workspace must retain
at least one administrator or platform super admin member. The server verifies
authorization before these operations; sign-in alone never grants workspace
access.
