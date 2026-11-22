import { ensureEmailEnv } from "./env.js";
import { sendEmail } from "./send-email.js";
import type { SendEmailResult } from "./types.js";
import { renderOtpEmail } from "./templates/otp.js";
import { renderPasswordResetEmail } from "./templates/password-reset.js";
import { renderWelcomeEmail } from "./templates/welcome.js";

export interface SendWelcomeEmailParams {
  to: string;
  name?: string | null;
  appUrl?: string;
}

/** Send a post-verification welcome email. */
export async function sendWelcomeEmail({
  to,
  name,
  appUrl,
}: SendWelcomeEmailParams): Promise<SendEmailResult> {
  ensureEmailEnv();
  const { html, text } = renderWelcomeEmail({
    name,
    appUrl: appUrl ?? process.env.APP_URL,
  });

  return sendEmail({
    to,
    subject: "Welcome to Yohaku",
    html,
    text,
  });
}

export interface SendOtpEmailParams {
  to: string;
  name?: string | null;
  code: string;
  expiresInMinutes?: number;
}

/** Send a one-time passcode email. */
export async function sendOtpEmail({
  to,
  name,
  code,
  expiresInMinutes,
}: SendOtpEmailParams): Promise<SendEmailResult> {
  const { html, text } = renderOtpEmail({
    name,
    code,
    expiresInMinutes,
  });

  return sendEmail({
    to,
    subject: "Yohaku – Your verification code",
    html,
    text,
  });
}

export interface SendPasswordResetEmailParams {
  to: string;
  name?: string | null;
  resetUrl: string;
  expiresInMinutes?: number;
}

/** Send a password reset link email. */
export async function sendPasswordResetEmail({
  to,
  name,
  resetUrl,
  expiresInMinutes,
}: SendPasswordResetEmailParams): Promise<SendEmailResult> {
  const { html, text } = renderPasswordResetEmail({
    name,
    resetUrl,
    expiresInMinutes,
  });

  return sendEmail({
    to,
    subject: "Yohaku – Reset your password",
    html,
    text,
  });
}
