# Authentication and authorization

Sign-in uses email and password credentials through Auth.js.
Sessions are JWT-backed and last eight hours. The cookie is `HttpOnly`,
`SameSite=Lax`, and `Secure` in production. Existing database sessions expire
with the authentication change; users need to sign in again after deployment.

Configure `AUTH_SECRET` and `DATABASE_URL` from `.env.example`. Set
`SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` in `.env.local` or the deployment
environment. Use a unique password of at least 12 characters. The development
example designates `ratefyniaina@gmail.com`. The super admin can sign in with
these credentials without an invitation; the password is never stored in the
database. The Auth.js endpoints are mounted at `/api/auth/*`.

Authentication does not create tenant membership. Creating a workspace grants
its creator the administrator role; existing workspaces promote their earliest
member to administrator when the role migration is applied. Administrators can
provision existing accounts from the workspace's Manage team page. The
invitation form saves a seven-day pending invitation with a scrypt password
hash; invitations are not emailed automatically. On first sign-in with the
invited email and password, the account and the invited membership role are
created and the invitation is accepted. Later sign-ins use the stored password
hash. Signing in alone never grants access to a workspace.

The configured platform administrator can view every workspace's team page and
create administrator invitations there. Workspace administrators can continue
to invite agents. The invited membership role is applied when the invitation is
accepted. Platform administrator access is separate from workspace membership
and does not grant access to workspace ticket data.

Use `requireTenantAdmin(tenantId)` for workspace administrator operations and
`requireTenantAdminOrSuperAdmin(tenantId)` when platform administrators need
cross-workspace management access. `requireSuperAdmin()` protects actions such
as creating administrator invitations. Hiding the Manage team link is only a
user-interface affordance, not an authorization check.

Every protected server action, route handler, or data operation must call
`requireTenantMembership(tenantId)` and use the returned `tenantId` in every
tenant-owned query. It throws `AuthenticationRequiredError` when there is no
valid session and `TenantAccessDeniedError` when the user is not a member.
`requireTenantAdmin(tenantId)` additionally throws `TenantAdminRequiredError`
for agent members. Convert those errors to an HTTP 401/403 or a sign-in
redirect at the relevant server boundary; do not rely on hidden UI controls
for authorization.
