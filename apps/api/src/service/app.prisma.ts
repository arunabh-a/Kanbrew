import { prisma } from "../lib/prisma.js";
import type {
    MemberRole,
    Priority,
    Prisma,
} from "../generated/prisma/client.js";

// ─── Shared Projections & Filters ──────────────────────────────────────────

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_TASK_STATUS_TITLES = [
    "To Do",
    "In Progress",
    "Done",
] as const;

const LEGACY_STATUS_TITLE_MAP: Record<string, string> = {
    TODO: "To Do",
    IN_PROGRESS: "In Progress",
    DONE: "Done",
};

export const normalizeStatusTitle = (status: string): string => {
    const trimmed = status.trim();
    return LEGACY_STATUS_TITLE_MAP[trimmed.toUpperCase()] ?? trimmed;
};

export const isUuid = (value: string): boolean => UUID_REGEX.test(value);

const userBriefSelect = {
    id: true,
    name: true,
    email: true,
} as const;

const projectBriefSelect = {
    id: true,
    name: true,
} as const;

const taskStatusBriefSelect = {
    id: true,
    title: true,
} as const;

const userProfileSelect = {
    id: true,
    email: true,
    name: true,
    emailVerifiedAt: true,
    createdAt: true,
    updatedAt: true,
    lastLoginAt: true,
    profile: {
        select: { bio: true },
    },
} as const;

const taskWithRelationsInclude = {
    assignee: { select: userBriefSelect },
    project: { select: projectBriefSelect },
    taskStatus: { select: taskStatusBriefSelect },
} as const;

const projectWithMembersInclude = {
    members: {
        include: {
            user: { select: userBriefSelect },
        },
    },
    _count: { select: { tasks: true } },
} as const;

const userTaskCondition = (userId: string): Prisma.TaskWhereInput => ({
    OR: [{ userId }, { assigneeId: userId }],
});

// ─── Auth & Session Operations ─────────────────────────────────────────────

export const authPrisma = {
    /** Look up a user record by email. */
    findUserByEmail: (email: string) =>
        prisma.user.findUnique({ where: { email } }),

    /** Look up a user with their email provider account and profile for login. */
    findUserForLogin: (email: string) =>
        prisma.user.findUnique({
            where: { email },
            include: {
                accounts: { where: { provider: "email" } },
                profile: true,
            },
        }),

    /** Replace any prior email verification token for a user within a transaction. */
    replaceEmailVerificationToken: (
        userId: string,
        tokenHash: string,
        expiresAt: Date,
    ) =>
        prisma.$transaction([
            prisma.verificationToken.deleteMany({
                where: { userId, type: "EMAIL_VERIFICATION" },
            }),
            prisma.verificationToken.create({
                data: {
                    userId,
                    tokenHash,
                    type: "EMAIL_VERIFICATION",
                    expiresAt,
                },
            }),
        ]),

    /** Create a new user alongside their email Account and initial VerificationToken. */
    createUserWithEmailAccount: (input: {
        email: string;
        name: string | null;
        hashedPassword: string;
        verificationTokenHash: string;
        verificationExpiresAt: Date;
    }) =>
        prisma.user.create({
            data: {
                email: input.email,
                name: input.name,
                accounts: {
                    create: {
                        provider: "email",
                        providerUserId: input.email,
                        hashedPassword: input.hashedPassword,
                    },
                },
                verificationTokens: {
                    create: {
                        tokenHash: input.verificationTokenHash,
                        type: "EMAIL_VERIFICATION",
                        expiresAt: input.verificationExpiresAt,
                    },
                },
                taskStatuses: {
                    create: DEFAULT_TASK_STATUS_TITLES.map((title) => ({
                        title,
                    })),
                },
            },
        }),

    /** Create a persisted refresh-token session row. */
    createSession: (input: {
        userId: string;
        refreshTokenHash: string;
        expiresAt: Date;
        ip?: string;
        userAgent?: string;
    }) =>
        prisma.sessions.create({
            data: {
                refreshTokenHash: input.refreshTokenHash,
                userId: input.userId,
                expiresAt: input.expiresAt,
                ip: input.ip,
                userAgent: input.userAgent,
            },
        }),

    /** Update a user's lastLoginAt timestamp. */
    updateLastLogin: (userId: string, lastLoginAt: Date) =>
        prisma.user.update({
            where: { id: userId },
            data: { lastLoginAt },
        }),

    /** Find an active (non-revoked) session by hashed refresh token. */
    findActiveSessionByTokenHash: (refreshTokenHash: string) =>
        prisma.sessions.findFirst({
            where: { refreshTokenHash, revoked: false },
            include: { user: true },
        }),

    /** Revoke a single session by its ID. */
    revokeSessionById: (id: string) =>
        prisma.sessions.update({
            where: { id },
            data: { revoked: true },
        }),

    /** Atomically rotate a session's refresh token hash if it matches and is active. */
    rotateSessionToken: (input: {
        id: string;
        previousTokenHash: string;
        newTokenHash: string;
        expiresAt: Date;
        ip?: string;
        userAgent?: string;
    }) =>
        prisma.sessions.updateMany({
            where: {
                id: input.id,
                refreshTokenHash: input.previousTokenHash,
                revoked: false,
            },
            data: {
                refreshTokenHash: input.newTokenHash,
                expiresAt: input.expiresAt,
                ip: input.ip,
                userAgent: input.userAgent,
            },
        }),

    /** Look up a verification token record along with its associated user. */
    findVerificationToken: (tokenHash: string) =>
        prisma.verificationToken.findUnique({
            where: { tokenHash },
            include: { user: true },
        }),

    /** Delete a verification token by ID. */
    deleteVerificationToken: (id: string) =>
        prisma.verificationToken.delete({ where: { id } }),

    /** Mark a user's email verified and remove the consumed token atomically. */
    markEmailVerified: (userId: string, tokenId: string) =>
        prisma.$transaction([
            prisma.user.update({
                where: { id: userId },
                data: { emailVerifiedAt: new Date() },
            }),
            prisma.verificationToken.delete({
                where: { id: tokenId },
            }),
        ]),

    /** Revoke active session(s) matching a hashed refresh token. */
    revokeSessionByTokenHash: (refreshTokenHash: string) =>
        prisma.sessions.updateMany({
            where: { refreshTokenHash, revoked: false },
            data: { revoked: true },
        }),
};

// ─── User Operations ───────────────────────────────────────────────────────

export const userPrisma = {
    /** Fetch a user's profile summary by ID. */
    findById: (userId: string) =>
        prisma.user.findUnique({
            where: { id: userId },
            select: userProfileSelect,
        }),

    /** Fetch a user record by email. */
    findByEmail: (email: string) =>
        prisma.user.findUnique({ where: { email } }),

    /** Update the current user's name and/or extended profile bio. */
    updateProfile: (
        userId: string,
        input: { name?: string; bio?: string },
    ) =>
        prisma.user.update({
            where: { id: userId },
            data: {
                ...(input.name !== undefined ? { name: input.name } : {}),
                ...(input.bio !== undefined
                    ? {
                          profile: {
                              upsert: {
                                  create: { bio: input.bio },
                                  update: { bio: input.bio },
                              },
                          },
                      }
                    : {}),
            },
            select: userProfileSelect,
        }),
};

// ─── Task Status Operations ────────────────────────────────────────────────

export const taskStatusPrisma = {
    /** List all task statuses belonging to a user. */
    findUserStatuses: (userId: string) =>
        prisma.taskStatus.findMany({
            where: { userId },
            orderBy: { createdAt: "asc" },
        }),

    /** Look up a single task status by UUID. */
    findById: (id: string) =>
        prisma.taskStatus.findUnique({ where: { id } }),

    /**
     * Resolve a status input (TaskStatus UUID, legacy key like TODO/IN_PROGRESS/DONE,
     * or status title) to a valid TaskStatus.id UUID. Seeds default statuses if missing.
     */
    resolveStatusId: async (
        userId: string,
        statusInput?: string,
    ): Promise<string | null> => {
        if (statusInput && isUuid(statusInput.trim())) {
            const found = await prisma.taskStatus.findUnique({
                where: { id: statusInput.trim() },
                select: { id: true },
            });
            return found?.id ?? null;
        }

        const targetTitle = statusInput
            ? normalizeStatusTitle(statusInput)
            : "To Do";

        const existing = await prisma.taskStatus.findFirst({
            where: {
                userId,
                title: { equals: targetTitle, mode: "insensitive" },
            },
            select: { id: true },
        });
        if (existing) return existing.id;

        // Auto-seed default statuses if this user doesn't have the requested default yet
        const matchedDefault = DEFAULT_TASK_STATUS_TITLES.find(
            (t) => t.toLowerCase() === targetTitle.toLowerCase(),
        );
        if (matchedDefault) {
            const created = await prisma.taskStatus.create({
                data: { userId, title: matchedDefault },
                select: { id: true },
            });
            return created.id;
        }

        return null;
    },
};

// ─── Task Operations ───────────────────────────────────────────────────────

export const taskPrisma = {
    /** Fetch tasks created by or assigned to a user with optional filters. */
    findUserTasks: (filters: {
        userId: string;
        projectId?: string;
        status?: string;
        priority?: Priority;
        search?: string;
    }) => {
        const statusFilter: Prisma.TaskWhereInput = filters.status
            ? isUuid(filters.status.trim())
                ? { status: filters.status.trim() }
                : {
                      taskStatus: {
                          title: {
                              equals: normalizeStatusTitle(filters.status),
                              mode: "insensitive",
                          },
                      },
                  }
            : {};

        const where: Prisma.TaskWhereInput = {
            ...userTaskCondition(filters.userId),
            ...(filters.projectId ? { projectId: filters.projectId } : {}),
            ...statusFilter,
            ...(filters.priority ? { priority: filters.priority } : {}),
            ...(filters.search
                ? {
                      AND: [
                          {
                              OR: [
                                  {
                                      title: {
                                          contains: filters.search,
                                          mode: "insensitive",
                                      },
                                  },
                                  {
                                      description: {
                                          contains: filters.search,
                                          mode: "insensitive",
                                      },
                                  },
                              ],
                          },
                      ],
                  }
                : {}),
        };

        return prisma.task.findMany({
            where,
            orderBy: { createdAt: "desc" },
            include: taskWithRelationsInclude,
        });
    },

    /** Fetch a single task by ID. */
    findById: (taskId: string) =>
        prisma.task.findUnique({ where: { id: taskId } }),

    /** Create a new task and return it with assignee, project, and status summaries. */
    create: (input: {
        userId: string;
        title: string;
        description: string | null;
        dueDate: Date | null;
        priority: Priority;
        status: string;
        projectId: string | null;
        assigneeId: string | null;
    }) =>
        prisma.task.create({
            data: input,
            include: taskWithRelationsInclude,
        }),

    /** Update an existing task and return it with assignee and project summaries. */
    update: (taskId: string, data: Prisma.TaskUncheckedUpdateInput) =>
        prisma.task.update({
            where: { id: taskId },
            data,
            include: taskWithRelationsInclude,
        }),

    /** Delete a task by ID. */
    delete: (taskId: string) =>
        prisma.task.delete({ where: { id: taskId } }),
};

// ─── Project & Membership Operations ───────────────────────────────────────

export const projectPrisma = {
    /** Find a specific project membership record. */
    findMember: (projectId: string, userId: string) =>
        prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId } },
        }),

    /** Create a project and enroll its owner as ADMIN. */
    create: (input: {
        name: string;
        description: string | null;
        ownerId: string;
    }) =>
        prisma.project.create({
            data: {
                name: input.name,
                description: input.description,
                ownerId: input.ownerId,
                members: {
                    create: { userId: input.ownerId, role: "ADMIN" },
                },
            },
            include: projectWithMembersInclude,
        }),

    /** List all projects that a user belongs to. */
    findUserProjects: (userId: string) =>
        prisma.project.findMany({
            where: {
                members: { some: { userId } },
            },
            include: projectWithMembersInclude,
            orderBy: { createdAt: "desc" },
        }),

    /** Get a single project by ID with ordered members and task count. */
    findById: (projectId: string) =>
        prisma.project.findUnique({
            where: { id: projectId },
            include: {
                members: {
                    include: { user: { select: userBriefSelect } },
                    orderBy: { joinedAt: "asc" },
                },
                _count: { select: { tasks: true } },
            },
        }),

    /** Update a project's name or description. */
    update: (
        projectId: string,
        data: { name: string; description?: string },
    ) =>
        prisma.project.update({
            where: { id: projectId },
            data,
            include: {
                _count: { select: { tasks: true } },
            },
        }),

    /** Delete a project by ID. */
    delete: (projectId: string) =>
        prisma.project.delete({ where: { id: projectId } }),

    /** List all members of a project ordered by join date. */
    findMembers: (projectId: string) =>
        prisma.projectMember.findMany({
            where: { projectId },
            include: { user: { select: userBriefSelect } },
            orderBy: { joinedAt: "asc" },
        }),

    /** Add a user to a project or update their role if already a member. */
    upsertMember: (projectId: string, userId: string, role: MemberRole) =>
        prisma.projectMember.upsert({
            where: { projectId_userId: { projectId, userId } },
            update: { role },
            create: { projectId, userId, role },
            include: { user: { select: userBriefSelect } },
        }),

    /** Count how many ADMIN members exist in a project. */
    countAdmins: (projectId: string) =>
        prisma.projectMember.count({
            where: { projectId, role: "ADMIN" },
        }),

    /** Update a project member's role. */
    updateMemberRole: (
        projectId: string,
        userId: string,
        role: MemberRole,
    ) =>
        prisma.projectMember.update({
            where: { projectId_userId: { projectId, userId } },
            data: { role },
            include: { user: { select: userBriefSelect } },
        }),

    /** Remove a member from a project. */
    deleteMember: (projectId: string, userId: string) =>
        prisma.projectMember.delete({
            where: { projectId_userId: { projectId, userId } },
        }),
};

// ─── Dashboard Operations ──────────────────────────────────────────────────

export const dashboardPrisma = {
    /** Count tasks by status and overdue tasks visible to a user. */
    getTaskSummary: async (userId: string, now: Date) => {
        const baseCondition = userTaskCondition(userId);
        const [todo, inProgress, done, overdue] = await Promise.all([
            prisma.task.count({
                where: {
                    ...baseCondition,
                    taskStatus: {
                        title: { equals: "To Do", mode: "insensitive" },
                    },
                },
            }),
            prisma.task.count({
                where: {
                    ...baseCondition,
                    taskStatus: {
                        title: { equals: "In Progress", mode: "insensitive" },
                    },
                },
            }),
            prisma.task.count({
                where: {
                    ...baseCondition,
                    taskStatus: {
                        title: { equals: "Done", mode: "insensitive" },
                    },
                },
            }),
            prisma.task.count({
                where: {
                    ...baseCondition,
                    dueDate: { lt: now },
                    NOT: {
                        taskStatus: {
                            title: { equals: "Done", mode: "insensitive" },
                        },
                    },
                },
            }),
        ]);

        return { todo, inProgress, done, overdue };
    },

    /** Fetch all tasks explicitly assigned to a user. */
    findAssignedTasks: (userId: string) =>
        prisma.task.findMany({
            where: { assigneeId: userId },
            orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
            include: {
                project: { select: projectBriefSelect },
                user: { select: userBriefSelect },
                taskStatus: { select: taskStatusBriefSelect },
            },
        }),

    /** Fetch all incomplete tasks past their due date visible to a user. */
    findOverdueTasks: (userId: string, now: Date) =>
        prisma.task.findMany({
            where: {
                ...userTaskCondition(userId),
                dueDate: { lt: now },
                NOT: {
                    taskStatus: {
                        title: { equals: "Done", mode: "insensitive" },
                    },
                },
            },
            orderBy: { dueDate: "asc" },
            include: {
                project: { select: projectBriefSelect },
                assignee: { select: userBriefSelect },
                taskStatus: { select: taskStatusBriefSelect },
            },
        }),
};

export const appPrisma = {
    auth: authPrisma,
    user: userPrisma,
    task: taskPrisma,
    taskStatus: taskStatusPrisma,
    project: projectPrisma,
    dashboard: dashboardPrisma,
};
