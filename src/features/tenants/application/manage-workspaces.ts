import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/server/db";
import { memberships, tenants } from "@/server/db/schema";

export type WorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  role: "admin" | "agent" | "tenant";
};

export async function getWorkspacesForUser(
  userId: string,
): Promise<WorkspaceSummary[]> {
  return db
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, userId));
}
