# Agent Inbox

The authenticated workspace inbox loads persisted tickets and AI triage results
through tenant-authorized ticket endpoints. Search, status/category/priority
filters (including uncategorized), pagination, and filter state in the URL are
available to workspace agents.

Agents can change ticket status and set or clear category and priority
overrides. Each change is written with its before/after values and actor to the
append-only activity event table. The dashboard shows ticket and workspace
activity directly from that table. Reply sending and notification delivery
remain separate integrations and are not represented as working controls here.

Workspace administrators can open Manage team to provision an agent account
that has signed in with GitHub at least once. The server verifies the
administrator membership before adding the agent; sign-in alone never grants
workspace access.
