import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import {
    requireProjectAdmin,
    requireProjectMember,
} from "../middleware/rbac.js";
import {
    createProject,
    getProjects,
    getProjectById,
    updateProject,
    deleteProject,
    getProjectMembers,
    addProjectMember,
    updateProjectMemberRole,
    removeProjectMember,
} from "../controllers/project.controller.js";

const projectRoutes = new Hono();

// ─── Project CRUD ──────────────────────────────────────────────────────────

// POST /api/projects - Create a new project
projectRoutes.post("/", requireAuth, createProject);

// GET /api/projects - List all projects the current user is a member of
projectRoutes.get("/", requireAuth, getProjects);

// GET /api/projects/:projectId - Get details of a single project
projectRoutes.get(
    "/:projectId",
    requireAuth,
    requireProjectMember,
    getProjectById,
);

// PUT /api/projects/:projectId - Update project name or description
projectRoutes.put(
    "/:projectId",
    requireAuth,
    requireProjectAdmin,
    updateProject,
);

// DELETE /api/projects/:projectId - Delete a project
projectRoutes.delete(
    "/:projectId",
    requireAuth,
    requireProjectAdmin,
    deleteProject,
);

// ─── Member Management ─────────────────────────────────────────────────────

// GET /api/projects/:projectId/members - List all members of the project
projectRoutes.get(
    "/:projectId/members",
    requireAuth,
    requireProjectMember,
    getProjectMembers,
);

// POST /api/projects/:projectId/members - Add a user to the project by email
projectRoutes.post(
    "/:projectId/members",
    requireAuth,
    requireProjectAdmin,
    addProjectMember,
);

// PUT /api/projects/:projectId/members/:userId - Change a member's role
projectRoutes.put(
    "/:projectId/members/:userId",
    requireAuth,
    requireProjectAdmin,
    updateProjectMemberRole,
);

// DELETE /api/projects/:projectId/members/:userId - Remove a member
projectRoutes.delete(
    "/:projectId/members/:userId",
    requireAuth,
    requireProjectAdmin,
    removeProjectMember,
);

export default projectRoutes;
