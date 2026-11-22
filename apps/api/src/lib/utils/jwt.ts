import { sign, verify } from "hono/jwt";

export type AccessTokenPayload = {
    userId: string;
    role: string;
    iat: number;
    exp: number;
};

const getAccessTokenSecret = (): string => {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("Missing environment variable: JWT_SECRET");
    }
    return secret;
};

const UNIT_TO_SECONDS: Record<string, number> = {
    ms: 0.001,
    s: 1,
    m: 60,
    h: 3600,
    d: 86400,
    w: 604800,
    y: 31536000,
};

const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const getAccessTokenTtlSeconds = (): number => {
    const raw = process.env.JWT_ACCESS_EXP?.trim();
    if (!raw) return DEFAULT_ACCESS_TOKEN_TTL_SECONDS;

    const numeric = Number(raw);
    if (!Number.isNaN(numeric) && numeric > 0) {
        return Math.floor(numeric);
    }

    const match = raw.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|y)$/i);
    if (match) {
        const [, amountStr, unitStr] = match;
        if (amountStr && unitStr) {
            const multiplier = UNIT_TO_SECONDS[unitStr.toLowerCase()] ?? 1;
            return Math.max(1, Math.floor(Number(amountStr) * multiplier));
        }
    }

    return DEFAULT_ACCESS_TOKEN_TTL_SECONDS;
};

/** Sign a short-lived HS256 access token using hono/jwt. */
export const signAccessToken = async (
    userId: string,
    role: string,
): Promise<string> => {
    const now = Math.floor(Date.now() / 1000);
    const ttl = getAccessTokenTtlSeconds();

    return await sign(
        {
            userId,
            role,
            iat: now,
            exp: now + ttl,
        },
        getAccessTokenSecret(),
        "HS256",
    );
};

/** Verify an HS256 access token using hono/jwt and return its typed payload or null. */
export const verifyAccessToken = async (
    token: string,
): Promise<AccessTokenPayload | null> => {
    try {
        const payload = await verify(token, getAccessTokenSecret(), "HS256");
        if (
            typeof payload.userId !== "string" ||
            typeof payload.role !== "string"
        ) {
            return null;
        }
        return {
            userId: payload.userId,
            role: payload.role,
            iat: typeof payload.iat === "number" ? payload.iat : 0,
            exp: typeof payload.exp === "number" ? payload.exp : 0,
        };
    } catch {
        return null;
    }
};
