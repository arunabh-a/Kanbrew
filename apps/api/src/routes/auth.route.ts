import { Hono } from "hono";
import {
    signup,
    login,
    refresh,
    verifyToken,
    logout,
} from "../controllers/auth.controller.js";

const authRoutes = new Hono();

// POST /auth/register - Register a new user
authRoutes.post("/register", signup);

// POST /auth/login - Authenticate a user
authRoutes.post("/login", login);

// POST /auth/refresh - Rotate refresh token and issue new access token
authRoutes.post("/refresh", refresh);

// GET /auth/verify - Email verification route
authRoutes.get("/verify", verifyToken);

// POST /auth/logout - Logout
authRoutes.post("/logout", logout);

export default authRoutes;
