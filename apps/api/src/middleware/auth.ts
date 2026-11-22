import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import {
    verifyAccessToken,
    type AccessTokenPayload,
} from "../lib/utils/jwt.js";
import { fail } from "../lib/response.js";

export type AuthUser = AccessTokenPayload;

export const requireAuth = async (c: Context, next: Next) => {
    // Try to get token from Authorization header first, then from cookies
    const authHeader = c.req.header("authorization");
    let token: string | undefined;

    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else {
        token = getCookie(c, "accessToken");
    }

    if (!token) {
        return fail(c, "No token provided", { status: 401 });
    }

    try {
        const decoded = await verifyAccessToken(token);
        if (!decoded) {
            return fail(c, "Invalid or expired token", { status: 401 });
        }
        c.set("user", decoded);
        await next();
    } catch {
        return fail(c, "Invalid or expired token", { status: 401 });
    }
};
