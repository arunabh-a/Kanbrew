import type { RenderedEmail } from "../types.js";
import {
  escapeHtml,
  normalizeDisplayName,
  renderActionButton,
  renderEmailLayout,
  renderFallbackLink,
} from "./layout.js";

export interface VerificationEmailProps {
  name?: string | null;
  verificationUrl: string;
  expiresInHours?: number;
}

/** Build raw HTML and plain-text email content for account verification. */
export function renderVerificationEmail({
  name,
  verificationUrl,
  expiresInHours = 24,
}: VerificationEmailProps): RenderedEmail {
  const displayName = normalizeDisplayName(name);
  const safeName = escapeHtml(displayName);
  const expiryText = `This link expires in ${expiresInHours} ${expiresInHours === 1 ? "hour" : "hours"}. If you didn't create this account, you can safely ignore this email.`;

  const bodyHtml = `
<h2 style="color: #f8fafc; font-size: 22px; font-weight: 600; margin: 0 0 8px 0; letter-spacing: -0.02em;">
  Welcome, ${safeName}
</h2>
<p style="color: #7b8ba5; font-size: 15px; line-height: 1.6; margin: 0 0 28px 0;">
  Verify your email to finish setting up your account.
</p>
${renderActionButton("Verify Email", verificationUrl)}
${renderFallbackLink(verificationUrl)}`;

  const html = renderEmailLayout({
    previewText: "Verify your email address",
    title: "Verify your email - Yohaku",
    bodyHtml,
    footerNote: expiryText,
  });

  const text = [
    `Welcome, ${displayName}`,
    "",
    "Verify your email to finish setting up your account:",
    verificationUrl,
    "",
    expiryText,
  ].join("\n");

  return { html, text };
}
