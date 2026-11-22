import { Hono } from "hono";
import { requireAuth } from "../middleware/auth.js";
import {
    getUserById,
    getMe,
    updateMe,
} from "../controllers/users.controller.js";

const userRoutes = new Hono();

// GET /user - Get user by query id (restricted to own profile)
userRoutes.get("/user", requireAuth, getUserById);

// GET /me - Get current user's profile
userRoutes.get("/me", requireAuth, getMe);

// PUT /me - Update current user's profile
userRoutes.put("/me", requireAuth, updateMe);

export default userRoutes;
