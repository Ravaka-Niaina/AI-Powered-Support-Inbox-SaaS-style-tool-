# Authentication and authorization

Agent sign-in uses GitHub OAuth through Auth.js and PostgreSQL-backed sessions.
The session lifetime is eight hours; the cookie is `HttpOnly`, `SameSite=Lax`,
and `Secure` in production.

Configure `AUTH_SECRET`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, and
`DATABASE_URL` from `.env.example`. The Auth.js endpoints are mounted at
`/api/auth/*`. Set the GitHub OAuth app callback URL to
`http://localhost:3000/api/auth/callback/github` for local development and the
equivalent HTTPS URL for deployment.

Authentication does not create tenant membership. Provision a tenant and add a
membership through a trusted administrative process before an agent can access
its data. This prevents a newly authenticated but unprovisioned account from
gaining access by choosing a tenant ID.

Every protected server action, route handler, or data operation must call
`requireTenantMembership(tenantId)` and use the returned `tenantId` in every
tenant-owned query. It throws `AuthenticationRequiredError` when there is no
valid session and `TenantAccessDeniedError` when the user is not a member.
Convert those errors to an HTTP 401/403 or a sign-in redirect at the relevant
server boundary; do not rely on hidden UI controls for authorization.
