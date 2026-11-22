import type { Context, Next } from "hono";
import { fail } from "../lib/response.js";
import { projectPrisma } from "../service/app.prisma.js";
import type { AuthUser } from "./auth.js";

const requireMembership = async (
    c: Context,
    next: Next,
    requireAdmin: boolean,
) => {
    const user = c.get("user") as AuthUser;
    const projectId = c.req.param("projectId");

    if (!projectId) {
        return fail(c, "projectId param is required", { status: 400 });
    }

    try {
        const membership = await projectPrisma.findMember(
            projectId,
            user.userId,
        );

        if (!membership) {
            return fail(
                c,
                requireAdmin
                    ? "Admin access required for this action"
                    : "You are not a member of this project",
                { status: 403 },
            );
        }

        if (requireAdmin && membership.role !== "ADMIN") {
            return fail(c, "Admin access required for this action", {
                status: 403,
            });
        }

        c.set("membership", membership);
        await next();
    } catch (error) {
        console.error(
            requireAdmin
                ? "Error checking project admin role:"
                : "Error checking project membership:",
            error,
        );
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * Requires the authenticated user to be a member (any role) of the project
 * identified by c.req.param('projectId'). Attaches the membership to context.
 */
export const requireProjectMember = (c: Context, next: Next) =>
    requireMembership(c, next, false);

/**
 * Requires the authenticated user to be an ADMIN of the project
 * identified by c.req.param('projectId').
 */
export const requireProjectAdmin = (c: Context, next: Next) =>
    requireMembership(c, next, true);
