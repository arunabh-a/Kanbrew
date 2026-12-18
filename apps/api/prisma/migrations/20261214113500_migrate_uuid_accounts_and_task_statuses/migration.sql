-- Data-preserving production migration:
--   1. Casts existing TEXT UUIDs/FKs to native PostgreSQL UUID in place (zero ID changes)
--   2. Normalizes User auth/profile fields into Account, Profile, VerificationToken, and Sessions
--   3. Migrates RefreshToken rows into Sessions
--   4. Replaces enum TaskStatus (TODO / IN_PROGRESS / DONE) with per-user TaskStatus table rows
--      and remaps existing Task.status values to the corresponding TaskStatus.id UUID

-- ============================================================================
-- 0. Pre-flight check: abort cleanly if any existing ID is not a valid UUID
-- ============================================================================
DO $$
DECLARE
    invalid_count INTEGER;
    uuid_pattern CONSTANT TEXT := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
BEGIN
    SELECT
        (SELECT COUNT(*) FROM "User" WHERE "id" !~ uuid_pattern)
      + (SELECT COUNT(*) FROM "Task" WHERE "id" !~ uuid_pattern OR "userId" !~ uuid_pattern OR ("assigneeId" IS NOT NULL AND "assigneeId" !~ uuid_pattern) OR ("projectId" IS NOT NULL AND "projectId" !~ uuid_pattern))
      + (SELECT COUNT(*) FROM "Project" WHERE "id" !~ uuid_pattern OR "ownerId" !~ uuid_pattern)
      + (SELECT COUNT(*) FROM "ProjectMember" WHERE "id" !~ uuid_pattern OR "projectId" !~ uuid_pattern OR "userId" !~ uuid_pattern)
      + (SELECT COUNT(*) FROM "RefreshToken" WHERE "id" !~ uuid_pattern OR "userId" !~ uuid_pattern)
    INTO invalid_count;

    IF invalid_count > 0 THEN
        RAISE EXCEPTION 'Migration aborted: found % non-UUID ID/FK values in existing tables.', invalid_count;
    END IF;
END $$;

-- ============================================================================
-- 1. Drop existing foreign keys prior to TEXT -> UUID column conversions
-- ============================================================================
ALTER TABLE "RefreshToken" DROP CONSTRAINT "RefreshToken_userId_fkey";
ALTER TABLE "Task" DROP CONSTRAINT "Task_userId_fkey";
ALTER TABLE "Task" DROP CONSTRAINT "Task_assigneeId_fkey";
ALTER TABLE "Task" DROP CONSTRAINT "Task_projectId_fkey";
ALTER TABLE "Project" DROP CONSTRAINT "Project_ownerId_fkey";
ALTER TABLE "ProjectMember" DROP CONSTRAINT "ProjectMember_projectId_fkey";
ALTER TABLE "ProjectMember" DROP CONSTRAINT "ProjectMember_userId_fkey";

-- ============================================================================
-- 2. Create new enums & rename old TaskStatus enum (frees name for TaskStatus table)
-- ============================================================================
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DELETED');
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');
CREATE TYPE "VerificationType" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET');

ALTER TYPE "TaskStatus" RENAME TO "TaskStatus_old";

-- ============================================================================
-- 3. Convert TEXT primary keys and foreign keys to native UUID in place
-- ============================================================================
ALTER TABLE "User"
    ALTER COLUMN "id" TYPE UUID USING "id"::uuid;

ALTER TABLE "Project"
    ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
    ALTER COLUMN "ownerId" TYPE UUID USING "ownerId"::uuid;

ALTER TABLE "ProjectMember"
    ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
    ALTER COLUMN "projectId" TYPE UUID USING "projectId"::uuid,
    ALTER COLUMN "userId" TYPE UUID USING "userId"::uuid;

ALTER TABLE "Task"
    ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
    ALTER COLUMN "userId" TYPE UUID USING "userId"::uuid,
    ALTER COLUMN "assigneeId" TYPE UUID USING "assigneeId"::uuid,
    ALTER COLUMN "projectId" TYPE UUID USING "projectId"::uuid;

ALTER TABLE "RefreshToken"
    ALTER COLUMN "id" TYPE UUID USING "id"::uuid,
    ALTER COLUMN "userId" TYPE UUID USING "userId"::uuid;

-- ============================================================================
-- 4. Add new columns to User and backfill emailVerifiedAt
-- ============================================================================
ALTER TABLE "User"
    ADD COLUMN "username" TEXT,
    ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
    ADD COLUMN "onboardingCompletedAt" TIMESTAMP(3),
    ADD COLUMN "deletedAt" TIMESTAMP(3),
    ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'en',
    ADD COLUMN "timezone" TEXT NOT NULL DEFAULT 'UTC',
    ADD COLUMN "role" "Role" NOT NULL DEFAULT 'USER',
    ADD COLUMN "metadata" JSONB;

UPDATE "User"
SET "emailVerifiedAt" = COALESCE("lastLoginAt", "updatedAt", "createdAt", CURRENT_TIMESTAMP)
WHERE "emailVerified" = true;

-- ============================================================================
-- 5. Create normalized auth/profile tables and migrate existing data
-- ============================================================================
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "hashedPassword" TEXT,
    "provider" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Account" ("id", "userId", "hashedPassword", "provider", "providerUserId", "createdAt")
SELECT gen_random_uuid(), "id", "hashedPassword", 'email', "email", "createdAt"
FROM "User";

CREATE TABLE "VerificationToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "type" "VerificationType" NOT NULL DEFAULT 'EMAIL_VERIFICATION',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Profile" (
    "userId" UUID NOT NULL,
    "bio" TEXT,
    "website" TEXT,
    "company" TEXT,
    "jobTitle" TEXT,
    "country" TEXT,

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("userId")
);

INSERT INTO "Profile" ("userId", "bio")
SELECT "id", "bio"
FROM "User"
WHERE "bio" IS NOT NULL;

CREATE TABLE "Sessions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "device" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "ip" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "Sessions_pkey" PRIMARY KEY ("id")
);

INSERT INTO "Sessions" ("id", "userId", "refreshTokenHash", "createdAt", "expiresAt", "revoked", "ip", "userAgent")
SELECT "id", "userId", "tokenHash", "createdAt", "expiresAt", "revoked", "ip", "userAgent"
FROM "RefreshToken";

DROP TABLE "RefreshToken";

-- ============================================================================
-- 6. Create TaskStatus table, seed default statuses per user, and remap Task.status
-- ============================================================================
CREATE TABLE "TaskStatus" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaskStatus_pkey" PRIMARY KEY ("id")
);

INSERT INTO "TaskStatus" ("id", "title", "userId", "createdAt", "updatedAt")
SELECT gen_random_uuid(), defaults."title", u."id", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "User" u
CROSS JOIN (VALUES ('To Do'), ('In Progress'), ('Done')) AS defaults("title");

ALTER TABLE "Task" ADD COLUMN "status_new" UUID;

UPDATE "Task" t
SET "status_new" = ts."id"
FROM "TaskStatus" ts
WHERE ts."userId" = t."userId"
  AND ts."title" = CASE t."status"::text
      WHEN 'TODO' THEN 'To Do'
      WHEN 'IN_PROGRESS' THEN 'In Progress'
      WHEN 'DONE' THEN 'Done'
  END;

ALTER TABLE "Task" ALTER COLUMN "status_new" SET NOT NULL;

DROP INDEX "Task_status_idx";
ALTER TABLE "Task" DROP COLUMN "status";
ALTER TABLE "Task" RENAME COLUMN "status_new" TO "status";

DROP TYPE "TaskStatus_old";

-- ============================================================================
-- 7. Drop deprecated columns and index from User
-- ============================================================================
DROP INDEX IF EXISTS "User_emailVerificationToken_key";

ALTER TABLE "User"
    DROP COLUMN "emailVerified",
    DROP COLUMN "emailVerificationToken",
    DROP COLUMN "hashedPassword",
    DROP COLUMN "bio";

-- ============================================================================
-- 8. Create new / recreated indexes
-- ============================================================================
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE INDEX "User_status_idx" ON "User"("status");
CREATE INDEX "User_deletedAt_idx" ON "User"("deletedAt");

CREATE UNIQUE INDEX "Account_provider_providerUserId_key" ON "Account"("provider", "providerUserId");

CREATE UNIQUE INDEX "VerificationToken_tokenHash_key" ON "VerificationToken"("tokenHash");
CREATE INDEX "VerificationToken_userId_type_idx" ON "VerificationToken"("userId", "type");

CREATE INDEX "Sessions_userId_idx" ON "Sessions"("userId");

CREATE INDEX "Task_status_idx" ON "Task"("status");

CREATE INDEX "TaskStatus_userId_idx" ON "TaskStatus"("userId");

-- ============================================================================
-- 9. Re-create all foreign keys matching schema.prisma
-- ============================================================================
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VerificationToken" ADD CONSTRAINT "VerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Profile" ADD CONSTRAINT "Profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Sessions" ADD CONSTRAINT "Sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Task" ADD CONSTRAINT "Task_status_fkey" FOREIGN KEY ("status") REFERENCES "TaskStatus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "TaskStatus" ADD CONSTRAINT "TaskStatus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Project" ADD CONSTRAINT "Project_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectMember" ADD CONSTRAINT "ProjectMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
