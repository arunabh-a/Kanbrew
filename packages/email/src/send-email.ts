import { getResendClient } from "./client.js";
import { ensureEmailEnv } from "./env.js";
import type { SendEmailOptions, SendEmailResult } from "./types.js";

export async function sendEmail({
    to,
    subject,
    html,
    text,
    from: fromOverride,
    replyTo,
}: SendEmailOptions): Promise<SendEmailResult> {
    ensureEmailEnv();

    const resend = getResendClient();
    const from = fromOverride ?? process.env.EMAIL_FROM;

    if (!from) {
        throw new Error("EMAIL_FROM is not configured");
    }

    const { data, error } = await resend.emails.send({
        from,
        to,
        subject,
        html,
        ...(text ? { text } : {}),
        ...(replyTo ? { replyTo } : {}),
    });

    if (error) {
        throw new Error(`Email delivery request failed: ${error.message}`);
    }

    return {
        success: true,
        id: data?.id,
    };
}
