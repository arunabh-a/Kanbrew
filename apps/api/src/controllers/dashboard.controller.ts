import type { Context } from "hono";
import { ok, fail } from "../lib/response.js";
import { dashboardPrisma } from "../service/app.prisma.js";
import type { AuthUser } from "../middleware/auth.js";

/**
 * GET /api/dashboard/summary
 * Returns task counts grouped by status and overdue tasks count.
 */
export const getDashboardSummary = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const { todo, inProgress, done, overdue } =
            await dashboardPrisma.getTaskSummary(user.userId, new Date());

        return ok(
            c,
            {
                summary: {
                    TODO: todo,
                    IN_PROGRESS: inProgress,
                    DONE: done,
                },
                overdue,
                total: todo + inProgress + done,
            },
            { status: 200, message: "Dashboard summary retrieved successfully." },
        );
    } catch (error) {
        console.error("Error fetching dashboard summary:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * GET /api/dashboard/assigned
 * Returns all tasks explicitly assigned to the current user (across all projects).
 */
export const getAssignedTasks = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const tasks = await dashboardPrisma.findAssignedTasks(user.userId);

        return ok(c, tasks, {
            status: 200,
            message: "Assigned tasks retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching assigned tasks:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

/**
 * GET /api/dashboard/overdue
 * Returns all non-done tasks past their due date for the current user.
 */
export const getOverdueTasks = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const tasks = await dashboardPrisma.findOverdueTasks(
            user.userId,
            new Date(),
        );

        return ok(c, tasks, {
            status: 200,
            message: "Overdue tasks retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching overdue tasks:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};
