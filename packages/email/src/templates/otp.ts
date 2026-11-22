import type { RenderedEmail } from "../types.js";
import {
  escapeHtml,
  normalizeDisplayName,
  renderEmailLayout,
} from "./layout.js";

export interface OtpEmailProps {
  name?: string | null;
  code: string;
  expiresInMinutes?: number;
}

/** Build raw HTML and plain-text email content for a one-time passcode. */
export function renderOtpEmail({
  name,
  code,
  expiresInMinutes = 10,
}: OtpEmailProps): RenderedEmail {
  const displayName = normalizeDisplayName(name);
  const safeName = escapeHtml(displayName);
  const safeCode = escapeHtml(code);
  const expiryText = `This code expires in ${expiresInMinutes} ${expiresInMinutes === 1 ? "minute" : "minutes"}. If you didn't request this, you can safely ignore this email.`;

  const bodyHtml = `
<h2 style="color: #f8fafc; font-size: 22px; font-weight: 600; margin: 0 0 8px 0; letter-spacing: -0.02em;">
  Your verification code
</h2>
<p style="color: #7b8ba5; font-size: 15px; line-height: 1.6; margin: 0 0 24px 0;">
  Hi ${safeName}, use the code below to continue signing in to Yohaku:
</p>
<div style="background-color: #0d1320; border: 1px solid #1e2d45; border-radius: 8px; padding: 18px 24px; text-align: center; margin: 0 0 24px 0;">
  <span style="color: #f8fafc; font-size: 28px; font-weight: 700; letter-spacing: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">
    ${safeCode}
  </span>
</div>`;

  const html = renderEmailLayout({
    previewText: `Your Yohaku verification code is ${code}`,
    title: "Verification code - Yohaku",
    bodyHtml,
    footerNote: expiryText,
  });

  const text = [
    `Hi ${displayName},`,
    "",
    `Your Yohaku verification code is: ${code}`,
    "",
    expiryText,
  ].join("\n");

  return { html, text };
}
