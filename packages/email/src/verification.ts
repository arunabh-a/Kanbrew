import { sendEmail } from "./send-email.js";
import type { SendEmailResult } from "./types.js";
import { renderVerificationEmail } from "./templates/verification.js";

export interface SendVerificationEmailParams {
  to: string;
  name?: string | null;
  verificationUrl: string;
  expiresInHours?: number;
}

/** Send an account verification email using the verification template. */
export async function sendVerificationEmail({
  to,
  name,
  verificationUrl,
  expiresInHours,
}: SendVerificationEmailParams): Promise<SendEmailResult> {
  const { html, text } = renderVerificationEmail({
    name,
    verificationUrl,
    expiresInHours,
  });

  return sendEmail({
    to,
    subject: "Yohaku – Verify your email address",
    html,
    text,
  });
}
