import type { RenderedEmail } from "../types.js";
import {
  escapeHtml,
  normalizeDisplayName,
  renderActionButton,
  renderEmailLayout,
} from "./layout.js";

export interface WelcomeEmailProps {
  name?: string | null;
  appUrl?: string;
}

/** Build raw HTML and plain-text email content for post-signup welcome. */
export function renderWelcomeEmail({
  name,
  appUrl,
}: WelcomeEmailProps): RenderedEmail {
  const displayName = normalizeDisplayName(name);
  const safeName = escapeHtml(displayName);

  const bodyHtml = `
<h2 style="color: #f8fafc; font-size: 22px; font-weight: 600; margin: 0 0 8px 0; letter-spacing: -0.02em;">
  Welcome to Yohaku, ${safeName}
</h2>
<p style="color: #7b8ba5; font-size: 15px; line-height: 1.6; margin: 0 0 28px 0;">
  Your email is verified and your workspace is ready. Start organizing your projects and tasks.
</p>
${appUrl ? renderActionButton("Open Yohaku", appUrl) : ""}`;

  const html = renderEmailLayout({
    previewText: "Welcome to Yohaku",
    title: "Welcome to Yohaku",
    bodyHtml,
  });

  const text = [
    `Welcome to Yohaku, ${displayName}!`,
    "",
    "Your email is verified and your workspace is ready.",
    ...(appUrl ? ["", `Open Yohaku: ${appUrl}`] : []),
  ].join("\n");

  return { html, text };
}
