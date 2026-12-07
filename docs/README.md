1. AI-Powered Support Inbox (SaaS-style tool)

What it is: A small helpdesk where customers submit tickets through a public form. An AI workflow classifies each ticket (billing, bug, feature request), sets a priority, summarizes it, and drafts a reply. A staff dashboard lets an agent review, edit, and send.

Stack: Next.js (App Router), TypeScript, Tailwind, PostgreSQL (Prisma or Drizzle), NextAuth, an LLM API, a background job for AI processing.

Features to build

Public ticket form with validation (Zod) and rate limiting
Authenticated agent dashboard with filters (status, category, priority)
AI pipeline: classify, summarize, draft reply, with structured JSON output validated before saving
Ticket status workflow (new, in progress, resolved) and an activity log
Email or webhook notification when a high-priority ticket arrives

Skills it proves: auth and roles, relational schema design, server actions or API routes, async AI workflows with error handling, input validation, and deployment (Vercel plus Neon or Supabase).

Make it stand out: Add an "AI confidence" flag so low-confidence tickets are routed to a human. Include a short README section on how you handle bad or malicious AI output. This is the kind of thing clients care about.
