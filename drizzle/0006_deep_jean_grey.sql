ALTER TYPE "public"."member_role" RENAME TO "member_role_old";
CREATE TYPE "public"."member_role" AS ENUM ('agent', 'admin');
ALTER TABLE "memberships" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "memberships"
  ALTER COLUMN "role" TYPE "public"."member_role"
  USING "role"::text::"public"."member_role";
ALTER TABLE "memberships" ALTER COLUMN "role" SET DEFAULT 'agent';
DROP TYPE "public"."member_role_old";

WITH earliest_memberships AS (
  SELECT
    "tenant_id",
    "user_id",
    ROW_NUMBER() OVER (
      PARTITION BY "tenant_id"
      ORDER BY "created_at" ASC, "user_id" ASC
    ) AS membership_rank
  FROM "memberships"
)
UPDATE "memberships"
SET "role" = 'admin'
FROM earliest_memberships
WHERE "memberships"."tenant_id" = earliest_memberships."tenant_id"
  AND "memberships"."user_id" = earliest_memberships."user_id"
  AND earliest_memberships.membership_rank = 1;