import type { Context } from "hono";
import { ok, fail } from "../lib/response.js";
import {
    projectPrisma,
    taskPrisma,
    taskStatusPrisma,
} from "../service/app.prisma.js";
import { Priority } from "../generated/prisma/enums.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { AuthUser } from "../middleware/auth.js";

const isValidPriority = (value: unknown): value is Priority =>
    typeof value === "string" &&
    Object.values(Priority).includes(value as Priority);

const isNonEmptyString = (value: unknown): value is string =>
    typeof value === "string" && value.trim().length > 0;

const isUserProjectAdmin = async (
    projectId: string | null,
    userId: string,
): Promise<boolean> => {
    if (!projectId) return false;
    const membership = await projectPrisma.findMember(projectId, userId);
    return membership?.role === "ADMIN";
};

// GET /api/tasks — Get all tasks (created by or assigned to current user)
// Optional query params: status, priority, search, projectId
export const getTasks = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const status = c.req.query("status");
        const search = c.req.query("search");
        const priority = c.req.query("priority");
        const projectId = c.req.query("projectId");

        const parsedPriority = priority
            ? isValidPriority(priority)
                ? priority
                : null
            : undefined;
        if (parsedPriority === null) {
            return fail(
                c,
                "Invalid priority value. Must be LOW, MEDIUM, or HIGH",
                { status: 400 },
            );
        }

        const parsedStatus = status?.trim() || undefined;

        const tasks = await taskPrisma.findUserTasks({
            userId: user.userId,
            projectId,
            status: parsedStatus,
            priority: parsedPriority,
            search,
        });

        return ok(c, tasks, {
            status: 200,
            message: "Tasks retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching tasks:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

// POST /api/tasks — Create a new task
export const createTask = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const body = await c.req.json().catch(() => ({}));
        const {
            title,
            description,
            dueDate,
            priority,
            status,
            projectId,
            assigneeId,
        } = body;

        if (!title || typeof title !== "string" || title.trim() === "") {
            return fail(c, "Title is required", { status: 400 });
        }

        if (priority && !isValidPriority(priority)) {
            return fail(
                c,
                "Invalid priority value. Must be LOW, MEDIUM, or HIGH",
                { status: 400 },
            );
        }

        if (status !== undefined && !isNonEmptyString(status)) {
            return fail(
                c,
                "Invalid status value. Must be a valid TaskStatus ID or title",
                { status: 400 },
            );
        }

        const resolvedStatusId = await taskStatusPrisma.resolveStatusId(
            user.userId,
            status,
        );
        if (!resolvedStatusId) {
            return fail(c, "Task status not found", { status: 400 });
        }

        // If projectId provided, verify user is a member of that project
        if (projectId) {
            const membership = await projectPrisma.findMember(
                projectId,
                user.userId,
            );
            if (!membership) {
                return fail(c, "You are not a member of this project", {
                    status: 403,
                });
            }
        }

        const newTask = await taskPrisma.create({
            userId: user.userId,
            title: title.trim(),
            description: description?.trim() || null,
            dueDate: dueDate ? new Date(dueDate) : null,
            priority: priority || Priority.LOW,
            status: resolvedStatusId,
            projectId: projectId || null,
            assigneeId: assigneeId || null,
        });

        return ok(c, newTask, {
            status: 201,
            message: "Task created successfully.",
        });
    } catch (error) {
        console.error("Error creating task:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

// PUT /api/tasks/:id — Update an existing task
export const updateTask = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const taskId = c.req.param("id");
        if (!taskId) {
            return fail(c, "Task ID is required", { status: 400 });
        }

        const body = await c.req.json().catch(() => ({}));
        const { title, description, dueDate, priority, status, assigneeId } =
            body;

        const existingTask = await taskPrisma.findById(taskId);
        if (!existingTask) {
            return fail(c, "Task not found", { status: 404 });
        }

        // Authorization: must be creator, assignee, or a project admin
        const isCreator = existingTask.userId === user.userId;
        const isAssignee = existingTask.assigneeId === user.userId;
        const isProjectAdmin = await isUserProjectAdmin(
            existingTask.projectId,
            user.userId,
        );

        if (!isCreator && !isAssignee && !isProjectAdmin) {
            return fail(c, "Not authorized to update this task", {
                status: 403,
            });
        }

        if (priority && !isValidPriority(priority)) {
            return fail(
                c,
                "Invalid priority value. Must be LOW, MEDIUM, or HIGH",
                { status: 400 },
            );
        }

        let resolvedStatusId: string | undefined;
        if (status !== undefined) {
            if (!isNonEmptyString(status)) {
                return fail(
                    c,
                    "Invalid status value. Must be a valid TaskStatus ID or title",
                    { status: 400 },
                );
            }
            const resolved = await taskStatusPrisma.resolveStatusId(
                existingTask.userId,
                status,
            );
            if (!resolved) {
                return fail(c, "Task status not found", { status: 400 });
            }
            resolvedStatusId = resolved;
        }

        const updateData: Prisma.TaskUncheckedUpdateInput = {};
        if (title !== undefined) updateData.title = title.trim();
        if (description !== undefined)
            updateData.description = description?.trim() || null;
        if (dueDate !== undefined)
            updateData.dueDate = dueDate ? new Date(dueDate) : null;
        if (priority !== undefined) updateData.priority = priority;
        if (resolvedStatusId !== undefined)
            updateData.status = resolvedStatusId;
        // Only project admin or creator can reassign
        if (assigneeId !== undefined && (isCreator || isProjectAdmin)) {
            updateData.assigneeId = assigneeId || null;
        }

        const updatedTask = await taskPrisma.update(taskId, updateData);

        return ok(c, updatedTask, {
            status: 200,
            message: "Task updated successfully.",
        });
    } catch (error) {
        console.error("Error updating task:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

// DELETE /api/tasks/:id — Delete a task
export const deleteTask = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const taskId = c.req.param("id");
        if (!taskId) {
            return fail(c, "Task ID is required", { status: 400 });
        }

        const existingTask = await taskPrisma.findById(taskId);
        if (!existingTask) {
            return fail(c, "Task not found", { status: 404 });
        }

        // Authorization: must be creator or a project admin
        const isCreator = existingTask.userId === user.userId;
        const isProjectAdmin = await isUserProjectAdmin(
            existingTask.projectId,
            user.userId,
        );

        if (!isCreator && !isProjectAdmin) {
            return fail(c, "Not authorized to delete this task", {
                status: 403,
            });
        }

        await taskPrisma.delete(taskId);

        return ok(
            c,
            { id: taskId },
            { status: 200, message: "Task deleted successfully" },
        );
    } catch (error) {
        console.error("Error deleting task:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};
