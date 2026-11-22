const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

export function normalizeDisplayName(name?: string | null): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : "there";
}

export function sanitizeHref(url: string): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return "#";
}

interface EmailLayoutOptions {
  previewText: string;
  title: string;
  bodyHtml: string;
  footerNote?: string;
}

/** Wraps email body HTML in the shared Yohaku responsive layout. */
export function renderEmailLayout({
  previewText,
  title,
  bodyHtml,
  footerNote,
}: EmailLayoutOptions): string {
  const safePreview = escapeHtml(previewText);
  const safeTitle = escapeHtml(title);
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0d1320; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">
    ${safePreview}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #0d1320; padding: 40px 0;">
    <tr>
      <td align="center" style="padding: 0 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 480px;">
          <tr>
            <td align="center" style="padding-bottom: 32px;">
              <h1 style="color: #3b82f6; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; margin: 0;">
                Yohaku
              </h1>
            </td>
          </tr>
          <tr>
            <td style="background-color: #111b2e; border: 1px solid #1e2d45; border-radius: 12px; padding: 36px 32px;">
              ${bodyHtml}
              ${
                footerNote
                  ? `<p style="color: #4e5e78; font-size: 12px; line-height: 1.5; margin: 20px 0 0 0;">${escapeHtml(footerNote)}</p>`
                  : ""
              }
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-top: 24px;">
              <p style="color: #4e5e78; font-size: 12px; margin: 0;">
                &copy; ${year} Yohaku
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderActionButton(label: string, href: string): string {
  const safeLabel = escapeHtml(label);
  const safeHref = sanitizeHref(href);

  return `<div style="text-align: center; margin: 0 0 28px 0;">
  <a href="${safeHref}"
     style="background-color: #3b82f6; color: #ffffff; padding: 12px 32px;
            text-decoration: none; border-radius: 8px; font-weight: 600;
            font-size: 14px; display: inline-block; letter-spacing: 0.01em;">
    ${safeLabel}
  </a>
</div>`;
}

export function renderFallbackLink(url: string): string {
  const safeUrl = sanitizeHref(url);

  return `<div style="border-top: 1px solid #1e2d45; margin: 0 0 20px 0;"></div>
<p style="color: #4e5e78; font-size: 13px; line-height: 1.6; margin: 0 0 12px 0;">
  Or copy this link into your browser:
</p>
<p style="margin: 0;">
  <a href="${safeUrl}" style="color: #3b82f6; font-size: 13px; word-break: break-all; text-decoration: none;">
    ${safeUrl}
  </a>
</p>`;
}
