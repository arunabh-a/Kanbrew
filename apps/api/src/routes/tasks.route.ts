import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import {
    getTasks,
    createTask,
    updateTask,
    deleteTask,
} from "../controllers/tasks.controller.js";

const taskRoutes = new Hono();

// GET /api/tasks — Get all tasks (created by or assigned to current user)
taskRoutes.get("/", requireAuth, getTasks);

// POST /api/tasks — Create a new task
taskRoutes.post("/", requireAuth, createTask);

// PUT /api/tasks/:id — Update an existing task
taskRoutes.put("/:id", requireAuth, updateTask);

// DELETE /api/tasks/:id — Delete a task
taskRoutes.delete("/:id", requireAuth, deleteTask);

export default taskRoutes;
