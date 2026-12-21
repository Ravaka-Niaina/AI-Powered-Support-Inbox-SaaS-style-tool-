# Authentication and authorization

Agent sign-in uses GitHub OAuth or invitation credentials through Auth.js.
Sessions are JWT-backed and last eight hours. The cookie is `HttpOnly`,
`SameSite=Lax`, and `Secure` in production. Existing database sessions expire
with the authentication change; users need to sign in again after deployment.

Configure `AUTH_SECRET`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, and
`DATABASE_URL` from `.env.example`. The Auth.js endpoints are mounted at
`/api/auth/*`. Set the GitHub OAuth app callback URL to
`http://localhost:3000/api/auth/callback/github` for local development and the
equivalent HTTPS URL for deployment.

Authentication does not create tenant membership. Creating a workspace grants
its creator the administrator role; existing workspaces promote their earliest
member to administrator when the role migration is applied. Administrators can
provision existing GitHub accounts from the workspace's Manage team page. An
agent must sign in once before an administrator can add that account. The
invitation form saves a seven-day pending invitation with a scrypt password
hash; invitations are not emailed automatically. On first sign-in with the
invited email and password, the account and agent membership are created and
the invitation is accepted. Later sign-ins use the stored password hash.
Signing in alone never grants access to a workspace.

Use `requireTenantAdmin(tenantId)` for team-management operations. It verifies
the current session and administrator membership on the server; hiding the
Manage team link is only a user-interface affordance, not an authorization
check.

Every protected server action, route handler, or data operation must call
`requireTenantMembership(tenantId)` and use the returned `tenantId` in every
tenant-owned query. It throws `AuthenticationRequiredError` when there is no
valid session and `TenantAccessDeniedError` when the user is not a member.
`requireTenantAdmin(tenantId)` additionally throws `TenantAdminRequiredError`
for agent members. Convert those errors to an HTTP 401/403 or a sign-in
redirect at the relevant server boundary; do not rely on hidden UI controls
for authorization.
