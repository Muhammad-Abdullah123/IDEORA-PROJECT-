import nodemailer from 'nodemailer';

export interface EmailDispatchResult {
  delivered: boolean;
  mode: 'smtp' | 'preview_outbox';
  messageId: string;
  previewLink?: string;
  error?: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function getSenderAddress(): string {
  return process.env.SMTP_FROM?.trim() || 'IDEORA Security <no-reply@ideora.techdastak.example>';
}

function createTransporter() {
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  return nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
    tls: {
      minVersion: 'TLSv1.2',
    },
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBrandEmail(params: {
  recipientName: string;
  heading: string;
  bodyParagraphs: string[];
  actionLabel?: string;
  actionUrl?: string;
  expiryNotice?: string;
}): string {
  const paragraphsHtml = params.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;color:#CBD5E1;font-size:15px;line-height:1.6;">${escapeHtml(p)}</p>`
    )
    .join('');

  const buttonHtml =
    params.actionLabel && params.actionUrl
      ? `<div style="margin:24px 0;">
          <a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;background:#FF762E;color:#090B10;font-weight:700;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:14px;">
            ${escapeHtml(params.actionLabel)}
          </a>
        </div>`
      : '';

  const expiryHtml = params.expiryNotice
    ? `<p style="margin:0 0 12px;color:#A5B0C0;font-size:13px;">${escapeHtml(params.expiryNotice)}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#090B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
      <div style="background:#111722;border:1px solid #293548;border-radius:12px;padding:32px;">
        <div style="margin-bottom:24px;border-bottom:1px solid #293548;padding-bottom:16px;">
          <span style="color:#F5F7FA;font-size:18px;font-weight:700;letter-spacing:-0.02em;">IDEORA</span>
          <span style="color:#A5B0C0;font-size:12px;margin-left:10px;">Tech Dastak</span>
        </div>
        <h1 style="margin:0 0 16px;color:#F5F7FA;font-size:20px;font-weight:700;">${escapeHtml(params.heading)}</h1>
        <p style="margin:0 0 14px;color:#F5F7FA;font-size:15px;">Hello ${escapeHtml(params.recipientName)},</p>
        ${paragraphsHtml}
        ${buttonHtml}
        ${expiryHtml}
        <div style="margin-top:24px;padding-top:16px;border-top:1px solid #293548;color:#7C8AA0;font-size:12px;line-height:1.5;">
          <p style="margin:0 0 6px;">Security Notice: IDEORA never sends passwords, session cookies, or administrative secrets via email.</p>
          <p style="margin:0;">If you did not initiate this request, contact Tech Dastak Security Operations immediately.</p>
        </div>
      </div>
    </div>
  </body>
</html>`;
}

async function dispatchEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  previewLink?: string;
}): Promise<EmailDispatchResult> {
  if (!isSmtpConfigured()) {
    // Honest fallback when external SMTP credentials are not configured in runtime secrets
    return {
      // A preview URL is not an email delivery. Keep this false so callers
      // and audit logs do not report SMTP success when no message was sent.
      delivered: false,
      mode: 'preview_outbox',
      messageId: '',
      previewLink: process.env.NODE_ENV === 'production' ? undefined : params.previewLink,
    };
  }

  try {
    const transporter = createTransporter();
    const info = await transporter.sendMail({
      from: getSenderAddress(),
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    return {
      delivered: true,
      mode: 'smtp',
      messageId: info.messageId,
    };
  } catch (err) {
    return {
      delivered: false,
      mode: 'smtp',
      messageId: '',
      error: err instanceof Error ? err.message : 'SMTP delivery failed',
    };
  }
}

export async function sendVerificationEmail(params: {
  to: string;
  recipientName: string;
  verificationUrl: string;
  previewPath: string;
}): Promise<EmailDispatchResult> {
  const html = renderBrandEmail({
    recipientName: params.recipientName,
    heading: 'Verify your official email address',
    bodyParagraphs: [
      'Thank you for registering with IDEORA by Tech Dastak. To verify ownership of your official email address, confirm using the secure single-use link below.',
      'After your email is verified, your request will enter the Administrator Approval Queue for independent review before account activation.',
    ],
    actionLabel: 'Verify Email Address',
    actionUrl: params.verificationUrl,
    expiryNotice: 'This single-use link expires in 15 minutes and will be invalidated immediately after use.',
  });

  const text = `Hello ${params.recipientName},\n\nVerify your IDEORA email address using this single-use link (expires in 15 minutes):\n${params.verificationUrl}\n\nAfter verification, an administrator will review and approve your account.`;

  return dispatchEmail({
    to: params.to,
    subject: 'Verify your IDEORA account email',
    html,
    text,
    previewLink: params.previewPath,
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  recipientName: string;
  resetUrl: string;
  previewPath: string;
}): Promise<EmailDispatchResult> {
  const html = renderBrandEmail({
    recipientName: params.recipientName,
    heading: 'Reset your IDEORA password',
    bodyParagraphs: [
      'A password reset was requested for your IDEORA account. Use the secure link below to choose a new passphrase (12 to 128 characters).',
      'Resetting your password will automatically revoke all existing active sessions across devices.',
    ],
    actionLabel: 'Reset Password',
    actionUrl: params.resetUrl,
    expiryNotice: 'This single-use reset link expires in 15 minutes.',
  });

  const text = `Hello ${params.recipientName},\n\nReset your IDEORA password using this single-use link (expires in 15 minutes):\n${params.resetUrl}\n\nAll active sessions will be revoked after completion.`;

  return dispatchEmail({
    to: params.to,
    subject: 'Reset your IDEORA password',
    html,
    text,
    previewLink: params.previewPath,
  });
}

export async function sendAccountDecisionEmail(params: {
  to: string;
  recipientName: string;
  decision: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';
  assignedRole?: string;
  reason?: string;
  signInUrl?: string;
}): Promise<EmailDispatchResult> {
  const headingMap = {
    APPROVED: 'Your IDEORA account has been approved',
    REJECTED: 'Update on your IDEORA access request',
    INFO_REQUESTED: 'Additional information requested for your IDEORA account',
  };

  const bodyMap = {
    APPROVED: [
      `An authorized Tech Dastak administrator has approved and activated your account with the assigned role: ${params.assignedRole || 'MEMBER'}.`,
      'You may now sign in using your verified email and passphrase.',
    ],
    REJECTED: [
      'After review, an administrator did not approve your IDEORA access request at this time.',
      params.reason ? `Notes from review: ${params.reason}` : 'Contact your department administrator for clarification.',
    ],
    INFO_REQUESTED: [
      'An administrator requested additional details before finalizing approval for your account.',
      params.reason ? `Requested details: ${params.reason}` : 'Reply to your department administrator with supporting context.',
    ],
  };

  const html = renderBrandEmail({
    recipientName: params.recipientName,
    heading: headingMap[params.decision],
    bodyParagraphs: bodyMap[params.decision],
    actionLabel: params.decision === 'APPROVED' && params.signInUrl ? 'Sign In to IDEORA' : undefined,
    actionUrl: params.decision === 'APPROVED' ? params.signInUrl : undefined,
  });

  return dispatchEmail({
    to: params.to,
    subject: headingMap[params.decision],
    html,
    text: bodyMap[params.decision].join('\n\n'),
  });
}
