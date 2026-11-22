import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import {
    getDashboardSummary,
    getAssignedTasks,
    getOverdueTasks,
} from "../controllers/dashboard.controller.js";

const dashboardRoutes = new Hono();

// GET /api/dashboard/summary - Task counts grouped by status and overdue count
dashboardRoutes.get("/summary", requireAuth, getDashboardSummary);

// GET /api/dashboard/assigned - All tasks explicitly assigned to the current user
dashboardRoutes.get("/assigned", requireAuth, getAssignedTasks);

// GET /api/dashboard/overdue - All non-done tasks past their due date
dashboardRoutes.get("/overdue", requireAuth, getOverdueTasks);

export default dashboardRoutes;
