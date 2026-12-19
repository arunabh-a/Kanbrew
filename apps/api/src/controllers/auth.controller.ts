import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { ok, fail } from "../lib/response.js";
import { hashPassword, verifyPassword } from "../lib/utils/passwordHash.js";
import { signAccessToken } from "../lib/utils/jwt.js";
import { authPrisma } from "../service/app.prisma.js";
import {
    generateVerificationToken,
    sendVerificationEmail,
} from "../lib/utils/emailService.js";
import * as crypto from "crypto";

// Verification Token
const TOKEN_EXPIRY_HOURS = 24;
const TOKEN_EXPIRY_MS = TOKEN_EXPIRY_HOURS * 60 * 60 * 1000; // 24 hours
const accessToken_ttl = Number(process.env.JWT_ACCESS_TTL_SECONDS)


const hashToken = (token: string): string =>
    crypto.createHash("sha256").update(token).digest("hex");

const isProduction = () => process.env.NODE_ENV === "production";

const getCookieDomain = (): string | undefined => {
    const domain = process.env.COOKIE_DOMAIN?.trim();
    // Never set Domain=localhost explicitly; browsers expect host-only cookies on localhost.
    if (!domain || domain === "localhost") return undefined;
    return domain;
};

const getBaseCookieOptions = () => {
    const domain = getCookieDomain();
    return {
        httpOnly: true,
        secure: isProduction(),
        sameSite: (isProduction() ? "None" : "Lax") as "None" | "Lax",
        path: "/",
        ...(domain ? { domain } : {}),
    };
};

const setAuthCookies = (
    c: Context,
    accessToken: string,
    refreshToken: string,
    refreshTTL: number,
) => {
    const base = getBaseCookieOptions();
    setCookie(c, "accessToken", accessToken, {
        ...base,
        maxAge: accessToken_ttl,
    });
    setCookie(c, "refreshToken", refreshToken, {
        ...base,
        maxAge: refreshTTL,
    });
};

const clearAuthCookies = (c: Context) => {
    const base = getBaseCookieOptions();
    deleteCookie(c, "accessToken", base);
    deleteCookie(c, "refreshToken", base);
};

const getClientIp = (c: Context): string | undefined =>
    c.req.header("x-forwarded-for") || c.req.header("x-real-ip") || undefined;

const dispatchVerificationEmail = async (
    email: string,
    name: string | null | undefined,
    token: string,
    isResend = false,
): Promise<boolean> => {
    try {
        const emailResult = await sendVerificationEmail(
            email,
            name,
            token,
            TOKEN_EXPIRY_HOURS,
        );
        console.log(
            isResend
                ? "Verification email resent successfully:"
                : "Verification email sent successfully:",
            emailResult.id,
        );
        return true;
    } catch (error) {
        console.error(
            isResend
                ? "Error resending verification email:"
                : "Error sending verification email:",
            error,
        );
        if (!isResend) {
            console.error(
                "Failed to send verification email, but user was created",
            );
        }
        return false;
    }
};

export const signup = async (c: Context) => {
    try {
        const body = await c.req.json().catch(() => ({}));
        const { email, password, name } = body;

        if (!email || !password || !name) {
            return fail(c, "Email, password, and name are required", {
                status: 400,
            });
        }

        const existing = await authPrisma.findUserByEmail(email);
        if (existing) {
            // If the user already exists but hasn't verified their email, regenerate
            // the verification token and resend the email instead of returning an error.
            if (!existing.emailVerifiedAt) {
                const newVerificationToken = generateVerificationToken();

                await authPrisma.replaceEmailVerificationToken(
                    existing.id,
                    hashToken(newVerificationToken),
                    new Date(Date.now() + TOKEN_EXPIRY_MS),
                );

                const emailSent = await dispatchVerificationEmail(
                    email,
                    existing.name || name,
                    newVerificationToken,
                    true,
                );

                if (!emailSent) {
                    return fail(
                        c,
                        "Failed to send verification email. Please try again later.",
                        { status: 502 },
                    );
                }

                return ok(
                    c,
                    {
                        user: {
                            id: existing.id,
                            email: existing.email,
                            name: existing.name,
                            emailVerified: Boolean(existing.emailVerifiedAt),
                            emailVerifiedAt: existing.emailVerifiedAt,
                        },
                    },
                    {
                        status: 200,
                        message:
                            "A new verification email has been sent. Please check your inbox to verify your account.",
                    },
                );
            }

            // User is already verified — let them know without leaking details
            return fail(
                c,
                "An account with this email already exists. Please log in.",
                { status: 409 },
            );
        }

        const hashedPassword = await hashPassword(password);
        const verificationToken = generateVerificationToken();

        const newUser = await authPrisma.createUserWithEmailAccount({
            email,
            name: name?.trim() || null,
            hashedPassword,
            verificationTokenHash: hashToken(verificationToken),
            verificationExpiresAt: new Date(Date.now() + TOKEN_EXPIRY_MS),
        });

        const emailSent = await dispatchVerificationEmail(
            email,
            newUser.name,
            verificationToken,
            false,
        );

        // Don't generate tokens immediately - user needs to verify email first
        return ok(
            c,
            {
                user: {
                    id: newUser.id,
                    email: newUser.email,
                    name: newUser.name,
                    emailVerified: Boolean(newUser.emailVerifiedAt),
                    emailVerifiedAt: newUser.emailVerifiedAt,
                },
            },
            {
                status: 201,
                message: emailSent
                    ? "Registration successful! Please check your email to verify your account before logging in."
                    : "Account created, but we could not send the verification email. Please try signing up again shortly to resend it.",
                ...(emailSent ? {} : { meta: { emailSent: false } }),
            },
        );
    } catch (error) {
        console.error("Error registering user:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

export const login = async (c: Context) => {
    try {
        const body = await c.req.json().catch(() => ({}));
        const { email, password } = body;

        if (!email || !password) {
            return fail(c, "Email and password are required", { status: 400 });
        }

        const user = await authPrisma.findUserForLogin(email);
        if (!user) {
            return fail(c, "Invalid email or password", { status: 401 });
        }

        const emailAccount = user.accounts[0];
        // Guard: user may have registered via OAuth and has no password set
        if (!emailAccount || !emailAccount.hashedPassword) {
            return fail(c, "Invalid email or password", { status: 401 });
        }

        const isPasswordValid = await verifyPassword(
            emailAccount.hashedPassword,
            password,
        );
        if (!isPasswordValid) {
            return fail(c, "Invalid email or password", { status: 401 });
        }

        // Check if email is verified
        if (!user.emailVerifiedAt) {
            return fail(
                c,
                "Please verify your email address before logging in. Check your email for the verification link.",
                {
                    status: 403,
                    meta: { emailVerified: false },
                },
            );
        }

        const accessToken = await signAccessToken(user.id, user.role);
        const refreshToken = crypto.randomBytes(40).toString("hex");
        const refreshTTL = Number(process.env.REFRESH_TOKEN_TTL_SECONDS);

        await authPrisma.createSession({
            userId: user.id,
            refreshTokenHash: hashToken(refreshToken),
            expiresAt: new Date(
                Date.now() + refreshTTL * 1000,
            ),
            ip: getClientIp(c),
            userAgent: c.req.header("user-agent") || undefined,
        });

        setAuthCookies(c, accessToken, refreshToken, refreshTTL);

        const now = new Date();
        await authPrisma.updateLastLogin(user.id, now);

        return ok(
            c,
            {
                accessToken, // Still return for compatibility
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    bio: user.profile?.bio ?? null,
                    emailVerified: Boolean(user.emailVerifiedAt),
                    emailVerifiedAt: user.emailVerifiedAt,
                    createdAt: user.createdAt,
                    updatedAt: user.updatedAt,
                    lastLoginAt: now,
                },
            },
            { status: 200, message: "Logged in successfully." },
        );
    } catch (error) {
        console.error("Error logging in user:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

export const refresh = async (c: Context) => {
    try {
        const rt = getCookie(c, "refreshToken");
        if (!rt) {
            clearAuthCookies(c);
            return fail(c, "No refresh token", { status: 401 });
        }

        const refreshTokenHash = hashToken(rt);
        const existing =
            await authPrisma.findActiveSessionByTokenHash(refreshTokenHash);

        if (!existing || !existing.user) {
            clearAuthCookies(c);
            return fail(c, "Invalid refresh token", { status: 401 });
        }

        if (existing.expiresAt.getTime() <= Date.now()) {
            await authPrisma.revokeSessionById(existing.id);
            clearAuthCookies(c);
            return fail(c, "Refresh token expired", { status: 401 });
        }

        // Rotate: update session with new hash
        const newRefreshToken = crypto.randomBytes(40).toString("hex");
        const refreshTTL = Number(process.env.REFRESH_TOKEN_TTL_SECONDS);

        const result = await authPrisma.rotateSessionToken({
            id: existing.id,
            previousTokenHash: refreshTokenHash,
            newTokenHash: hashToken(newRefreshToken),
            expiresAt: new Date(Date.now() + refreshTTL * 1000),
            ip: getClientIp(c),
            userAgent: c.req.header("user-agent") || undefined,
        });

        if (result.count === 0) {
            return fail(c, "Invalid or already rotated refresh token", {
                status: 401,
            });
        }

        const accessToken = await signAccessToken(
            existing.user.id,
            existing.user.role,
        );

        setAuthCookies(c, accessToken, newRefreshToken, refreshTTL);

        return ok(
            c,
            { accessToken },
            { status: 200, message: "Token refreshed." },
        );
    } catch (error) {
        console.error("Error refreshing token:", error);
        return fail(c, "Internal server error", { status: 500 });
    }
};

export const verifyToken = async (c: Context) => {
    const acceptHeader = c.req.header("accept") || "";
    const isApiRequest = acceptHeader.includes("application/json");
    const clientUrl = (
        process.env.CLIENT_URL ||
        process.env.APP_URL ||
        ""
    ).replace(/\/+$/, "");

    const failOrRedirect = (
        message: string,
        meta?: Record<string, unknown>,
    ) => {
        if (isApiRequest || !clientUrl) {
            return fail(c, message, { status: 400, meta });
        }
        return c.redirect(`${clientUrl}/verify-email?success=false`);
    };

    try {
        const token = c.req.query("token")?.trim();

        if (!token) {
            return failOrRedirect("Verification token is required");
        }

        const verificationRecord = await authPrisma.findVerificationToken(
            hashToken(token),
        );

        if (
            !verificationRecord ||
            verificationRecord.type !== "EMAIL_VERIFICATION" ||
            verificationRecord.user.emailVerifiedAt
        ) {
            return failOrRedirect("Invalid or expired verification token");
        }

        if (verificationRecord.expiresAt.getTime() < Date.now()) {
            await authPrisma.deleteVerificationToken(verificationRecord.id);
            return failOrRedirect(
                "Verification token has expired. Please request a new one.",
                { tokenExpired: true },
            );
        }

        await authPrisma.markEmailVerified(
            verificationRecord.userId,
            verificationRecord.id,
        );

        if (isApiRequest || !clientUrl) {
            return ok(
                c,
                { verified: true },
                {
                    status: 200,
                    message: "Email verified successfully! You can now log in.",
                },
            );
        }

        return c.redirect(`${clientUrl}/verify-email?success=true`);
    } catch (error) {
        console.error("Error verifying email:", error);

        return failOrRedirect(
            "Email verification failed. The token may be invalid or expired.",
        );
    }
};

export const logout = async (c: Context) => {
    try {
        const refresh_token = getCookie(c, "refreshToken");
        if (refresh_token) {
            await authPrisma.revokeSessionByTokenHash(
                hashToken(refresh_token),
            );
        }

        clearAuthCookies(c);

        return ok(c, null, { status: 200, message: "Logged out successfully" });
    } catch (error) {
        console.error("Error logging out:", error);
        clearAuthCookies(c);
        return fail(c, "Internal server error", { status: 500 });
    }
};
