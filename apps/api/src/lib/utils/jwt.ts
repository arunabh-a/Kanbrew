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

const accessToken_ttl = Number(process.env.JWT_ACCESS_TTL_SECONDS)

/** Sign a short-lived HS256 access token using hono/jwt. */
export const signAccessToken = async (
    userId: string,
    role: string,
): Promise<string> => {
    const now = Math.floor(Date.now() / 1000);
    const ttl = accessToken_ttl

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
