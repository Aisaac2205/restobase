import { RESTOBASE_LOGO_CID } from './brand-logo';

export interface EmailDetailRow {
  label: string;
  value: string;
  mono?: boolean;
}

export interface EmailLayoutOptions {
  previewText: string;
  heading: string;
  bodyParagraphs: string[];
  details?: EmailDetailRow[];
  ctaLabel?: string;
  ctaUrl?: string;
  preferencesUrl?: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderDetails(details: EmailDetailRow[]): string {
  if (details.length === 0) return '';

  const rows = details
    .map(
      (row) => `
      <tr>
        <td class="detail-label" style="padding: 9px 12px 9px 0; font-size: 13px; line-height: 20px; color: #64748b; vertical-align: top; white-space: nowrap; border-bottom: 1px solid #e5e7eb;">
          ${escapeHtml(row.label)}
        </td>
        <td class="detail-value" style="padding: 9px 0; font-size: 13px; line-height: 20px; color: #111827; vertical-align: top; word-break: break-word; border-bottom: 1px solid #e5e7eb;${row.mono ? " font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px;" : ''}">
          ${escapeHtml(row.value)}
        </td>
      </tr>`,
    )
    .join('');

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="detail-box" style="width: 100%; margin: 24px 0 0 0; border-collapse: collapse; border-top: 1px solid #e5e7eb;">
      <tbody>${rows}</tbody>
    </table>`;
}

/**
 * Clean, single-container monochrome transactional email layout that adapts to
 * light and dark mode clients and stays aligned on mobile without hardcoded domains.
 */
export function renderEmailLayout(options: EmailLayoutOptions): string {
  const paragraphsHtml = options.bodyParagraphs
    .map(
      (p) =>
        `<p class="body-text" style="margin: 0 0 16px 0; font-size: 15px; line-height: 24px; color: #374151;">${escapeHtml(p)}</p>`,
    )
    .join('');

  const detailsHtml = options.details ? renderDetails(options.details) : '';

  const ctaRowHtml =
    options.ctaLabel && options.ctaUrl
      ? `
        <tr>
          <td align="center" style="padding: 28px 24px 0 24px;">
            <table role="presentation" cellspacing="0" cellpadding="0" style="margin: 0 auto; border-collapse: collapse;">
              <tr>
                <td align="center" class="cta-cell" style="border-radius: 8px; background-color: #18181b;">
                  <a href="${escapeHtml(options.ctaUrl)}" target="_blank" rel="noopener noreferrer" class="cta-link" style="display: inline-block; padding: 12px 24px; font-size: 14px; font-weight: 600; line-height: 20px; color: #ffffff; text-decoration: none; border-radius: 8px;">
                    ${escapeHtml(options.ctaLabel)}
                  </a>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
      : '';

  const preferencesLinkHtml = options.preferencesUrl
    ? `<p style="margin: 0 0 8px 0; font-size: 13px; line-height: 20px;">
        <a href="${escapeHtml(options.preferencesUrl)}" class="footer-link" style="color: #4b5563; text-decoration: underline;">
          Manage notification preferences
        </a>
      </p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${escapeHtml(options.heading)}</title>
  <style>
    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }
    @media (prefers-color-scheme: dark) {
      body, .email-body {
        background-color: #09090b !important;
        color: #f4f4f5 !important;
      }
      .email-card {
        background-color: #111113 !important;
        border-color: #27272a !important;
      }
      .brand-name {
        color: #fafafa !important;
      }
      .heading-text {
        color: #fafafa !important;
      }
      .body-text {
        color: #d4d4d8 !important;
      }
      .detail-box {
        border-top-color: #27272a !important;
      }
      .detail-label {
        color: #a1a1aa !important;
        border-bottom-color: #27272a !important;
      }
      .detail-value {
        color: #f4f4f5 !important;
        border-bottom-color: #27272a !important;
      }
      .cta-cell {
        background-color: #f4f4f5 !important;
      }
      .cta-link {
        color: #09090b !important;
      }
      .signoff-text {
        color: #a1a1aa !important;
      }
      .email-footer {
        background-color: #18181b !important;
        border-top-color: #27272a !important;
      }
      .footer-link {
        color: #d4d4d8 !important;
      }
      .footer-meta {
        color: #71717a !important;
      }
    }
  </style>
</head>
<body class="email-body" style="margin: 0; padding: 0; background-color: #f4f4f5; color: #111827; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; mso-hide: all;">
    ${escapeHtml(options.previewText)}
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-body" style="width: 100%; background-color: #f4f4f5; border-collapse: collapse;">
    <tr>
      <td align="center" style="padding: 24px 12px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-card" style="width: 100%; max-width: 560px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e4e4e7; border-radius: 12px; overflow: hidden; border-collapse: separate;">
          <!-- Brand header -->
          <tr>
            <td align="center" style="padding: 32px 24px 24px 24px;">
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin: 0 auto; border-collapse: collapse;">
                <tr>
                  <td style="vertical-align: middle; padding-right: 10px;">
                    <img src="cid:${RESTOBASE_LOGO_CID}" alt="Restobase" width="28" height="28" style="display: block; width: 28px; height: 28px; border-radius: 6px; background-color: #ffffff; padding: 2px;" />
                  </td>
                  <td class="brand-name" style="vertical-align: middle; font-size: 22px; font-weight: 700; letter-spacing: -0.02em; color: #09090b;">
                    Restobase
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main content -->
          <tr>
            <td style="padding: 0 24px; text-align: left;">
              <h1 class="heading-text" style="margin: 0 0 14px 0; font-size: 20px; font-weight: 600; line-height: 28px; letter-spacing: -0.01em; color: #09090b;">
                ${escapeHtml(options.heading)}
              </h1>

              ${paragraphsHtml}
              ${detailsHtml}
            </td>
          </tr>

          ${ctaRowHtml}

          <!-- Signoff -->
          <tr>
            <td style="padding: 28px 24px 32px 24px; text-align: left;">
              <p class="signoff-text" style="margin: 0; font-size: 14px; line-height: 22px; color: #4b5563;">
                Regards,<br />
                Restobase
              </p>
            </td>
          </tr>

          <!-- Aligned footer inside the same card container -->
          <tr>
            <td align="center" class="email-footer" style="background-color: #fafafa; border-top: 1px solid #e4e4e7; padding: 20px 24px; text-align: center;">
              ${preferencesLinkHtml}
              <p class="footer-meta" style="margin: 0; font-size: 12px; line-height: 18px; color: #71717a;">
                Sent by your Restobase instance.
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
