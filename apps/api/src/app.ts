import { Hono } from "hono";
import authRoutes from "./routes/auth.route.js";
import userRoutes from "./routes/users.route.js";
import taskRoutes from "./routes/tasks.route.js";
import projectRoutes from "./routes/projects.route.js";
import dashboardRoutes from "./routes/dashboard.route.js";

const routes = new Hono();

routes.route("/auth", authRoutes);
routes.route("/users", userRoutes);
routes.route("/tasks", taskRoutes);
routes.route("/projects", projectRoutes);
routes.route("/dashboard", dashboardRoutes);

export default routes;
