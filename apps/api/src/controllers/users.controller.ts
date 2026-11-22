import type { Context } from "hono";
import { ok, fail } from "../lib/response.js";
import { userPrisma } from "../service/app.prisma.js";
import type { AuthUser } from "../middleware/auth.js";

const formatUserProfile = (user: {
    id: string;
    email: string;
    name: string | null;
    emailVerifiedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    lastLoginAt: Date | null;
    profile?: { bio: string | null } | null;
}) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    bio: user.profile?.bio ?? null,
    emailVerified: Boolean(user.emailVerifiedAt),
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
});

// GET /user - Get user by query id (restricted to own profile)
export const getUserById = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const userId = c.req.query("userId");

        if (!userId) {
            return fail(c, "userId query parameter is required", {
                status: 400,
            });
        }

        // Prevent IDOR: users may only fetch their own record via this endpoint
        if (userId !== user.userId) {
            return fail(
                c,
                "Forbidden: you may only access your own profile",
                { status: 403 },
            );
        }

        const foundUser = await userPrisma.findById(userId);
        if (!foundUser) {
            return fail(c, "User not found", { status: 404 });
        }

        return ok(c, formatUserProfile(foundUser), {
            status: 200,
            message: "User retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching user:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

// GET /me - Get current user's profile
export const getMe = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const me = await userPrisma.findById(user.userId);

        if (!me) {
            return fail(c, "User not found", { status: 404 });
        }

        return ok(c, formatUserProfile(me), {
            status: 200,
            message: "Profile retrieved successfully.",
        });
    } catch (error) {
        console.error("Error fetching current user:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

// PUT /me - Update current user's profile
export const updateMe = async (c: Context) => {
    try {
        const user = c.get("user") as AuthUser;
        const body = await c.req.json().catch(() => ({}));
        const { name, bio } = body;

        // Basic input validation
        if (
            name !== undefined &&
            (typeof name !== "string" ||
                name.trim().length === 0 ||
                name.length > 100)
        ) {
            return fail(
                c,
                "Name must be a non-empty string of at most 100 characters",
                { status: 400 },
            );
        }
        if (bio !== undefined && (typeof bio !== "string" || bio.length > 500)) {
            return fail(
                c,
                "Bio must be a string of at most 500 characters",
                { status: 400 },
            );
        }

        const updatedUser = await userPrisma.updateProfile(user.userId, {
            name: name !== undefined ? name.trim() : undefined,
            bio,
        });

        return ok(c, formatUserProfile(updatedUser), {
            status: 200,
            message: "Profile updated successfully.",
        });
    } catch (error) {
        console.error("Error updating user profile:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};
