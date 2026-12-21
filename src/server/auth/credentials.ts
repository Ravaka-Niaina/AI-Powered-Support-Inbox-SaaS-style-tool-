import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { agentEmailSchema } from "@/features/tenants/schemas";
import { db } from "@/server/db";
import { memberships, teamInvitations, users } from "@/server/db/schema";

import { verifyPassword } from "./password";

const credentialsSchema = z.object({
  email: agentEmailSchema,
  password: z.string().min(1).max(128),
});

export async function authorizeInvitationCredentials(input: unknown) {
  const parsedCredentials = credentialsSchema.safeParse(input);
  if (!parsedCredentials.success) {
    return null;
  }

  const { email, password } = parsedCredentials.data;
  const pendingInvitations = await db
    .select({
      id: teamInvitations.id,
      tenantId: teamInvitations.tenantId,
      passwordHash: teamInvitations.passwordHash,
    })
    .from(teamInvitations)
    .where(
      and(
        eq(teamInvitations.email, email),
        eq(teamInvitations.status, "pending"),
        gt(teamInvitations.expiresAt, new Date()),
      ),
    );

  const matchingIds: string[] = [];
  for (const invitation of pendingInvitations) {
    if (await verifyPassword(password, invitation.passwordHash)) {
      matchingIds.push(invitation.id);
    }
  }

  if (matchingIds.length > 0) {
    return db.transaction(async (transaction) => {
      const invitations = await transaction
        .select({
          id: teamInvitations.id,
          tenantId: teamInvitations.tenantId,
          passwordHash: teamInvitations.passwordHash,
        })
        .from(teamInvitations)
        .where(
          and(
            inArray(teamInvitations.id, matchingIds),
            eq(teamInvitations.status, "pending"),
            gt(teamInvitations.expiresAt, new Date()),
          ),
        )
        .for("update");

      const validInvitations = [];
      for (const invitation of invitations) {
        if (await verifyPassword(password, invitation.passwordHash)) {
          validInvitations.push(invitation);
        }
      }
      if (validInvitations.length === 0) {
        return null;
      }

      const passwordHash = validInvitations[0].passwordHash;
      const [existingUser] = await transaction
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
        })
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1)
        .for("update");

      let account = existingUser;
      if (!account) {
        [account] = await transaction
          .insert(users)
          .values({
            id: randomUUID(),
            name: email.slice(0, email.indexOf("@")),
            email,
            passwordHash,
          })
          .onConflictDoNothing({ target: users.email })
          .returning({
            id: users.id,
            name: users.name,
            email: users.email,
          });
      }

      if (!account) {
        [account] = await transaction
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
          })
          .from(users)
          .where(sql`lower(${users.email}) = ${email}`)
          .limit(1)
          .for("update");
      }
      if (!account) {
        throw new Error("Unable to create the invited account.");
      }

      await transaction
        .update(users)
        .set({ passwordHash })
        .where(eq(users.id, account.id));

      await transaction
        .insert(memberships)
        .values(
          validInvitations.map((invitation) => ({
            tenantId: invitation.tenantId,
            userId: account.id,
            role: "agent" as const,
          })),
        )
        .onConflictDoNothing();

      await transaction
        .update(teamInvitations)
        .set({ status: "accepted" })
        .where(
          inArray(
            teamInvitations.id,
            validInvitations.map((invitation) => invitation.id),
          ),
        );

      return account;
    });
  }

  const [account] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);

  if (!account?.passwordHash || !(await verifyPassword(password, account.passwordHash))) {
    return null;
  }

  return { id: account.id, name: account.name, email: account.email };
}
