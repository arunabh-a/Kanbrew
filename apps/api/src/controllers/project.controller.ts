import type { Context } from "hono";
import { ok, fail } from "../lib/response.js";
import { projectPrisma, userPrisma } from "../service/app.prisma.js";
import type { MemberRole } from "../generated/prisma/client.js";
import type { AuthUser } from "../middleware/auth.js";

const isValidMemberRole = (value: unknown): value is MemberRole =>
    value === "ADMIN" || value === "MEMBER";

// ─── Project CRUD ──────────────────────────────────────────────────────────

/**
 * POST /api/projects
 * Create a new project. The creator is automatically added as ADMIN.
 */
export const createProject = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const body = await c.req.json().catch(() => ({}));
        const { name, description } = body;

        if (!name || typeof name !== "string" || !name.trim()) {
            return fail(c, "Project name is required", { status: 400 });
        }

        const project = await projectPrisma.create({
            name: name.trim(),
            description: description?.trim() || null,
            ownerId: user.userId,
        });

        return ok(c, project, {
            status: 201,
            message: "Project created successfully.",
        });
    } catch (error) {
        console.error("Error creating project:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * GET /api/projects
 * List all projects the current user is a member of.
 */
export const getProjects = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const projects = await projectPrisma.findUserProjects(user.userId);

        return ok(c, projects, {
            status: 200,
            message: "Projects retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching projects:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * GET /api/projects/:projectId
 * Get details of a single project including members and task count.
 * Requires membership.
 */
export const getProjectById = async (c: Context) => {
    try {
        const projectId = c.req.param("projectId");
        if (!projectId) {
            return fail(c, "projectId param is required", { status: 400 });
        }

        const project = await projectPrisma.findById(projectId);
        if (!project) {
            return fail(c, "Project not found", { status: 404 });
        }

        return ok(c, project, {
            status: 200,
            message: "Project retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching project:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * PUT /api/projects/:projectId
 * Update project name or description.
 * Requires ADMIN role.
 */
export const updateProject = async (c: Context) => {
    try {
        const projectId = c.req.param("projectId");
        if (!projectId) {
            return fail(c, "projectId param is required", { status: 400 });
        }

        const body = await c.req.json().catch(() => ({}));
        const { name, description } = body;

        if (!name || typeof name !== "string" || !name.trim()) {
            return fail(c, "Project name is required", { status: 400 });
        }

        const updated = await projectPrisma.update(projectId, {
            name: name.trim(),
            description: description?.trim() ?? undefined,
        });

        return ok(c, updated, {
            status: 200,
            message: "Project updated successfully.",
        });
    } catch (error) {
        console.error("Error updating project:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * DELETE /api/projects/:projectId
 * Delete a project (cascades to tasks and members).
 * Requires ADMIN role.
 */
export const deleteProject = async (c: Context) => {
    try {
        const projectId = c.req.param("projectId");
        if (!projectId) {
            return fail(c, "projectId param is required", { status: 400 });
        }

        await projectPrisma.delete(projectId);

        return ok(
            c,
            { id: projectId },
            { status: 200, message: "Project deleted successfully" },
        );
    } catch (error) {
        console.error("Error deleting project:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

// ─── Member Management ─────────────────────────────────────────────────────

/**
 * GET /api/projects/:projectId/members
 * List all members of the project with their roles.
 * Requires membership.
 */
export const getProjectMembers = async (c: Context) => {
    try {
        const projectId = c.req.param("projectId");
        if (!projectId) {
            return fail(c, "projectId param is required", { status: 400 });
        }

        const members = await projectPrisma.findMembers(projectId);

        return ok(c, members, {
            status: 200,
            message: "Project members retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching project members:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * POST /api/projects/:projectId/members
 * Add a user to the project by email. Defaults to MEMBER role.
 * Requires ADMIN role.
 *
 * Body: { email: string, role?: 'ADMIN' | 'MEMBER' }
 */
export const addProjectMember = async (c: Context) => {
    try {
        const projectId = c.req.param("projectId");
        if (!projectId) {
            return fail(c, "projectId param is required", { status: 400 });
        }

        const body = await c.req.json().catch(() => ({}));
        const { email, role = "MEMBER" } = body;

        if (!email || typeof email !== "string") {
            return fail(c, "Email is required", { status: 400 });
        }

        if (!isValidMemberRole(role)) {
            return fail(c, "Role must be ADMIN or MEMBER", { status: 400 });
        }

        const targetUser = await userPrisma.findByEmail(
            email.toLowerCase().trim(),
        );
        if (!targetUser) {
            return fail(c, `No user found with email: ${email}`, {
                status: 404,
            });
        }

        const member = await projectPrisma.upsertMember(
            projectId,
            targetUser.id,
            role,
        );

        return ok(c, member, {
            status: 201,
            message: "Project member added successfully.",
        });
    } catch (error) {
        console.error("Error adding project member:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * PUT /api/projects/:projectId/members/:userId
 * Change a member's role in the project.
 * Requires ADMIN role. Cannot demote yourself if you're the only admin.
 *
 * Body: { role: 'ADMIN' | 'MEMBER' }
 */
export const updateProjectMemberRole = async (c: Context) => {
    try {
        const projectId = c.req.param("projectId");
        const userId = c.req.param("userId");
        if (!projectId || !userId) {
            return fail(c, "projectId and userId params are required", {
                status: 400,
            });
        }

        const body = await c.req.json().catch(() => ({}));
        const { role } = body;
        const user = c.get("user") as AuthUser;

        if (!isValidMemberRole(role)) {
            return fail(c, "Role must be ADMIN or MEMBER", { status: 400 });
        }

        // Prevent sole admin from demoting themselves
        if (userId === user.userId && role === "MEMBER") {
            const adminCount = await projectPrisma.countAdmins(projectId);
            if (adminCount <= 1) {
                return fail(
                    c,
                    "Cannot demote yourself — you are the only admin",
                    { status: 400 },
                );
            }
        }

        const membership = await projectPrisma.findMember(projectId, userId);
        if (!membership) {
            return fail(c, "Member not found in this project", { status: 404 });
        }

        const updated = await projectPrisma.updateMemberRole(
            projectId,
            userId,
            role,
        );

        return ok(c, updated, {
            status: 200,
            message: "Member role updated successfully.",
        });
    } catch (error) {
        console.error("Error updating member role:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * DELETE /api/projects/:projectId/members/:userId
 * Remove a member from the project.
 * Requires ADMIN role. Cannot remove the last admin.
 */
export const removeProjectMember = async (c: Context) => {
    try {
        const projectId = c.req.param("projectId");
        const userId = c.req.param("userId");
        if (!projectId || !userId) {
            return fail(c, "projectId and userId params are required", {
                status: 400,
            });
        }

        const membership = await projectPrisma.findMember(projectId, userId);
        if (!membership) {
            return fail(c, "Member not found in this project", { status: 404 });
        }

        // Prevent removing the last admin
        if (membership.role === "ADMIN") {
            const adminCount = await projectPrisma.countAdmins(projectId);
            if (adminCount <= 1) {
                return fail(
                    c,
                    "Cannot remove the last admin from the project",
                    { status: 400 },
                );
            }
        }

        await projectPrisma.deleteMember(projectId, userId);

        return ok(
            c,
            { userId },
            { status: 200, message: "Member removed successfully" },
        );
    } catch (error) {
        console.error("Error removing project member:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};
