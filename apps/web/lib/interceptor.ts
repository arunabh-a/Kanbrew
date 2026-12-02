
import { resetStoreAuth } from "@/store/useUserStore";

const API_BASE_URL = (
    process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"
).replace(/\/$/, "");

type RefreshResult = "refreshed" | "unauthorized" | "error";

/**
 * Shared in-flight refresh promise to deduplicate concurrent 401 responses
 * within the same tab so only a single POST /auth/refresh rotation runs.
 */
let refreshPromise: Promise<RefreshResult> | null = null;

/**
 * Timestamp of the most recent successful token refresh.
 * Allows requests that were already in-flight with an old token before the
 * refresh finished to retry directly with the updated cookie without triggering
 * a second unnecessary rotation.
 */
let lastRefreshedAt = 0;

/** Prevents duplicate logout redirects when multiple requests fail together. */
let isLoggingOut = false;

export const handleAutoLogout = async (
    reason: string = "Session expired",
    options: { skipServerLogout?: boolean } = {},
) => {
    if (isLoggingOut) return;
    isLoggingOut = true;

    console.warn(`Auto-logout triggered: ${reason}`);

    try {
        if (!options.skipServerLogout) {
            await fetch(`${API_BASE_URL}/auth/logout`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
            }).catch(() => {});
        }
    } finally {
        resetStoreAuth();

        if (
            typeof window !== "undefined" &&
            window.location.pathname !== "/login" &&
            window.location.pathname !== "/"
        ) {
            window.location.href = "/";
        } else {
            isLoggingOut = false;
        }
    }
};

/**
 * Enhanced fetch wrapper with automatic token refresh and logout.
 * The server uses httpOnly cookies for accessToken and refreshToken.
 * credentials: "include" is required on every request so the browser sends them.
 */
export const authFetch = async <T = unknown>(
    url: string,
    options: RequestInit = {},
): Promise<T> => {
    const fullUrl = url.startsWith("http") ? url : `${API_BASE_URL}${url}`;

    const isFormData = options.body instanceof FormData;

    const headers: Record<string, string> = {
        ...((options.headers as Record<string, string>) || {}),
    };

    // Only set Content-Type for JSON requests (not FormData)
    if (!isFormData && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
    }

    const requestStartedAt = Date.now();

    // credentials: "include" ensures the browser sends httpOnly cookies
    let response = await fetch(fullUrl, {
        ...options,
        headers,
        credentials: "include",
    });

    // On 401, attempt a deduplicated silent token refresh and retry once
    if (
        response.status === 401 &&
        !url.includes("/auth/refresh") &&
        !url.includes("/auth/login") &&
        !url.includes("/auth/logout")
    ) {
        // If another request already refreshed the cookies after this request started,
        // retry immediately with the updated cookie before starting a new refresh.
        if (lastRefreshedAt > requestStartedAt) {
            response = await fetch(fullUrl, {
                ...options,
                headers,
                credentials: "include",
            });
        }

        if (response.status === 401) {
            const refreshResult = await refreshTokens();
            if (refreshResult === "refreshed") {
                response = await fetch(fullUrl, {
                    ...options,
                    headers,
                    credentials: "include",
                });
            } else if (refreshResult === "unauthorized") {
                // Server already cleared cookies on invalid/expired refresh;
                // reset client auth state and redirect to landing page.
                await handleAutoLogout("Refresh token expired", {
                    skipServerLogout: true,
                });
                throw new Error("Authentication failed");
            } else {
                throw new Error("Unable to refresh session. Please try again.");
            }
        }
    }

    const body = await response.json().catch(() => null);

    if (
        !response.ok ||
        (body &&
            typeof body === "object" &&
            "success" in body &&
            body.success === false)
    ) {
        const message =
            (body &&
                typeof body === "object" &&
                "message" in body &&
                typeof body.message === "string" &&
                body.message) ||
            `Request failed with status ${response.status}`;
        throw new Error(message);
    }

    // Unwrap the Hono API response envelope: { success, status, message, data, meta }
    if (
        body &&
        typeof body === "object" &&
        "success" in body &&
        "data" in body
    ) {
        return body.data as T;
    }

    return body as T;
};

/**
 * Performs the actual POST /auth/refresh request.
 * The server reads the httpOnly refreshToken cookie (sent via credentials:include)
 * and sets new httpOnly accessToken + rotated refreshToken cookies via Set-Cookie.
 */
const performTokenRefresh = async (): Promise<RefreshResult> => {
    try {
        const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
        });

        if (response.ok) {
            lastRefreshedAt = Date.now();
            return "refreshed";
        }

        if (response.status === 401) {
            return "unauthorized";
        }

        console.error(`Token refresh failed with status: ${response.status}`);
        return "error";
    } catch (error) {
        console.error("Token refresh failed:", error);
        return "error";
    }
};

/**
 * Deduplicated wrapper around performTokenRefresh().
 * Concurrent 401 handlers await the same in-flight refresh promise and then
 * retry their requests once the browser cookie jar has the new tokens.
 */
const refreshTokens = async (): Promise<RefreshResult> => {
    if (!refreshPromise) {
        refreshPromise = performTokenRefresh().finally(() => {
            refreshPromise = null;
        });
    }
    return refreshPromise;
};
