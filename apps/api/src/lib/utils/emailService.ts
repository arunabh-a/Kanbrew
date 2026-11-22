import * as crypto from "crypto";
import {
    sendVerificationEmail as sendResendVerificationEmail,
    type SendEmailResult,
} from "@yohaku/email";

const getClientBaseUrl = (): string => {
    const rawUrl = process.env.CLIENT_URL || process.env.APP_URL;
    if (!rawUrl) {
        throw new Error("CLIENT_URL (or APP_URL) is not configured");
    }
    return rawUrl.replace(/\/+$/, "");
};

export const generateVerificationToken = (): string => {
    return crypto.randomBytes(32).toString("hex");
};

export const buildVerificationUrl = (verificationToken: string): string => {
    const baseUrl = getClientBaseUrl();
    return `${baseUrl}/verify-token?token=${encodeURIComponent(verificationToken)}`;
};

export const sendVerificationEmail = async (
    email: string,
    name: string | null | undefined,
    verificationToken: string,
    expiresInHours = 24,
): Promise<SendEmailResult> => {
    const verificationUrl = buildVerificationUrl(verificationToken);

    const result = await sendResendVerificationEmail({
        to: email,
        name,
        verificationUrl,
        expiresInHours,
    });

    console.log("Verification email sent via Resend:", result.id);
    return result;
};
