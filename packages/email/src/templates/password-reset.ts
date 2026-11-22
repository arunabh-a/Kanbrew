import type { RenderedEmail } from "../types.js";
import {
  escapeHtml,
  normalizeDisplayName,
  renderActionButton,
  renderEmailLayout,
  renderFallbackLink,
} from "./layout.js";

export interface PasswordResetEmailProps {
  name?: string | null;
  resetUrl: string;
  expiresInMinutes?: number;
}

/** Build raw HTML and plain-text email content for password resets. */
export function renderPasswordResetEmail({
  name,
  resetUrl,
  expiresInMinutes = 30,
}: PasswordResetEmailProps): RenderedEmail {
  const displayName = normalizeDisplayName(name);
  const safeName = escapeHtml(displayName);
  const expiryText = `This link expires in ${expiresInMinutes} ${expiresInMinutes === 1 ? "minute" : "minutes"}. If you didn't request a password reset, you can safely ignore this email.`;

  const bodyHtml = `
<h2 style="color: #f8fafc; font-size: 22px; font-weight: 600; margin: 0 0 8px 0; letter-spacing: -0.02em;">
  Reset your password
</h2>
<p style="color: #7b8ba5; font-size: 15px; line-height: 1.6; margin: 0 0 28px 0;">
  Hi ${safeName}, we received a request to reset your Yohaku password. Click below to choose a new password.
</p>
${renderActionButton("Reset Password", resetUrl)}
${renderFallbackLink(resetUrl)}`;

  const html = renderEmailLayout({
    previewText: "Reset your Yohaku password",
    title: "Reset your password - Yohaku",
    bodyHtml,
    footerNote: expiryText,
  });

  const text = [
    `Hi ${displayName},`,
    "",
    "We received a request to reset your Yohaku password. Use the link below to choose a new password:",
    resetUrl,
    "",
    expiryText,
  ].join("\n");

  return { html, text };
}
