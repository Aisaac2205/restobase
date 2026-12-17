import { EmailDetailRow, renderEmailLayout } from './email-layout';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function buildUrl(appUrl: string | undefined, path: string): string | undefined {
  if (!appUrl) return undefined;
  const cleanBase = appUrl.replace(/\/+$/, '');
  return `${cleanBase}${path.startsWith('/') ? path : `/${path}`}`;
}

function formatTimestamp(date: Date): string {
  return date.toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
}

function renderPlainText(
  heading: string,
  paragraphs: string[],
  details: EmailDetailRow[] = [],
  ctaLabel?: string,
  ctaUrl?: string,
  preferencesUrl?: string,
): string {
  const lines: string[] = ['Restobase', '', heading, ''];
  for (const paragraph of paragraphs) {
    lines.push(paragraph, '');
  }
  if (details.length > 0) {
    for (const row of details) {
      lines.push(`${row.label}: ${row.value}`);
    }
    lines.push('');
  }
  if (ctaLabel && ctaUrl) {
    lines.push(`${ctaLabel}: ${ctaUrl}`, '');
  }
  lines.push('Regards,', 'Restobase');
  if (preferencesUrl) {
    lines.push('', `Manage notification preferences: ${preferencesUrl}`);
  }
  return lines.join('\n');
}

export function buildTestEmailTemplate(params: {
  triggeredBy: string;
  appUrl?: string;
  sentAt?: Date;
}): RenderedEmail {
  const sentAt = params.sentAt ?? new Date();
  const heading = 'Email notifications are working';
  const paragraphs = [
    'This is a test notification from your Restobase instance. Your email delivery configuration is active and ready to send operational alerts.',
  ];
  const details: EmailDetailRow[] = [
    { label: 'Triggered by', value: params.triggeredBy },
    { label: 'Timestamp', value: formatTimestamp(sentAt), mono: true },
  ];
  const ctaUrl = buildUrl(params.appUrl, '/settings?tab=notifications');
  const preferencesUrl = ctaUrl;

  return {
    subject: 'Restobase — Test email notification',
    html: renderEmailLayout({
      previewText: 'Your Restobase email notifications are configured and working.',
      heading,
      bodyParagraphs: paragraphs,
      details,
      ctaLabel: ctaUrl ? 'Open notification settings' : undefined,
      ctaUrl,
      preferencesUrl,
    }),
    text: renderPlainText(
      heading,
      paragraphs,
      details,
      ctaUrl ? 'Open notification settings' : undefined,
      ctaUrl,
      preferencesUrl,
    ),
  };
}

export function buildBackupFailedTemplate(params: {
  jobId: string;
  connectionName: string;
  environment: string;
  category: string;
  errorMessage: string;
  appUrl?: string;
  failedAt?: Date;
}): RenderedEmail {
  const failedAt = params.failedAt ?? new Date();
  const heading = `Backup failed for ${params.connectionName}`;
  const paragraphs = [
    'A database backup did not complete. Review the error details below and check your connection or storage configuration.',
  ];
  const details: EmailDetailRow[] = [
    { label: 'Connection', value: params.connectionName },
    { label: 'Environment', value: params.environment },
    { label: 'Category', value: params.category },
    { label: 'Job ID', value: params.jobId, mono: true },
    { label: 'Error', value: params.errorMessage, mono: true },
    { label: 'Timestamp', value: formatTimestamp(failedAt), mono: true },
  ];
  const ctaUrl = buildUrl(params.appUrl, '/dumps');
  const preferencesUrl = buildUrl(params.appUrl, '/settings?tab=notifications');

  return {
    subject: `Restobase — Backup failed: ${params.connectionName}`,
    html: renderEmailLayout({
      previewText: `Backup failed for ${params.connectionName}: ${params.errorMessage}`,
      heading,
      bodyParagraphs: paragraphs,
      details,
      ctaLabel: ctaUrl ? 'View backups' : undefined,
      ctaUrl,
      preferencesUrl,
    }),
    text: renderPlainText(
      heading,
      paragraphs,
      details,
      ctaUrl ? 'View backups' : undefined,
      ctaUrl,
      preferencesUrl,
    ),
  };
}

export function buildBackupDegradedTemplate(params: {
  jobId: string;
  connectionName: string;
  environment: string;
  category: string;
  failedReplicas: { path: string; error?: string }[];
  savedReplicas: number;
  totalReplicas: number;
  appUrl?: string;
  occurredAt?: Date;
}): RenderedEmail {
  const occurredAt = params.occurredAt ?? new Date();
  const heading = `Backup saved to ${params.savedReplicas} of ${params.totalReplicas} paths for ${params.connectionName}`;
  const paragraphs = [
    'The backup completed and can be restored, but some storage paths did not receive a copy. Check that the paths below are mounted and writable so the next backup is fully replicated.',
  ];
  const details: EmailDetailRow[] = [
    { label: 'Connection', value: params.connectionName },
    { label: 'Environment', value: params.environment },
    { label: 'Category', value: params.category },
    ...params.failedReplicas.map((replica) => ({
      label: 'Failed path',
      value: replica.error ? `${replica.path} (${replica.error})` : replica.path,
      mono: true,
    })),
    { label: 'Job ID', value: params.jobId, mono: true },
    { label: 'Timestamp', value: formatTimestamp(occurredAt), mono: true },
  ];
  const ctaUrl = buildUrl(params.appUrl, '/dumps');
  const preferencesUrl = buildUrl(params.appUrl, '/settings?tab=notifications');
  const failedPaths = params.failedReplicas.map((replica) => replica.path).join(', ');

  return {
    subject: `Restobase — Backup missing copies: ${params.connectionName}`,
    html: renderEmailLayout({
      previewText: `Backup for ${params.connectionName} was not saved to: ${failedPaths}`,
      heading,
      bodyParagraphs: paragraphs,
      details,
      ctaLabel: ctaUrl ? 'View backups' : undefined,
      ctaUrl,
      preferencesUrl,
    }),
    text: renderPlainText(
      heading,
      paragraphs,
      details,
      ctaUrl ? 'View backups' : undefined,
      ctaUrl,
      preferencesUrl,
    ),
  };
}

export function buildRestoreFailedTemplate(params: {
  jobId: string;
  connectionName: string;
  environment: string;
  errorMessage: string;
  appUrl?: string;
  failedAt?: Date;
}): RenderedEmail {
  const failedAt = params.failedAt ?? new Date();
  const heading = `Restore failed on ${params.connectionName}`;
  const paragraphs = [
    'A database restore job failed before completion. Review the error below to verify the target database state.',
  ];
  const details: EmailDetailRow[] = [
    { label: 'Target connection', value: params.connectionName },
    { label: 'Environment', value: params.environment },
    { label: 'Job ID', value: params.jobId, mono: true },
    { label: 'Error', value: params.errorMessage, mono: true },
    { label: 'Timestamp', value: formatTimestamp(failedAt), mono: true },
  ];
  const ctaUrl = buildUrl(params.appUrl, '/restore');
  const preferencesUrl = buildUrl(params.appUrl, '/settings?tab=notifications');

  return {
    subject: `Restobase — Restore failed: ${params.connectionName}`,
    html: renderEmailLayout({
      previewText: `Restore failed on ${params.connectionName}: ${params.errorMessage}`,
      heading,
      bodyParagraphs: paragraphs,
      details,
      ctaLabel: ctaUrl ? 'View restore history' : undefined,
      ctaUrl,
      preferencesUrl,
    }),
    text: renderPlainText(
      heading,
      paragraphs,
      details,
      ctaUrl ? 'View restore history' : undefined,
      ctaUrl,
      preferencesUrl,
    ),
  };
}

export function buildRestoreCompletedTemplate(params: {
  jobId: string;
  connectionName: string;
  environment: string;
  triggeredBy: string;
  appUrl?: string;
  completedAt?: Date;
}): RenderedEmail {
  const completedAt = params.completedAt ?? new Date();
  const heading = `Restore completed on ${params.connectionName}`;
  const paragraphs = [
    'A database restore job finished successfully on the target environment.',
  ];
  const details: EmailDetailRow[] = [
    { label: 'Target connection', value: params.connectionName },
    { label: 'Environment', value: params.environment },
    { label: 'Triggered by', value: params.triggeredBy },
    { label: 'Job ID', value: params.jobId, mono: true },
    { label: 'Timestamp', value: formatTimestamp(completedAt), mono: true },
  ];
  const ctaUrl = buildUrl(params.appUrl, '/restore');
  const preferencesUrl = buildUrl(params.appUrl, '/settings?tab=notifications');

  return {
    subject: `Restobase — Restore completed: ${params.connectionName}`,
    html: renderEmailLayout({
      previewText: `Restore completed on ${params.connectionName} (${params.environment}).`,
      heading,
      bodyParagraphs: paragraphs,
      details,
      ctaLabel: ctaUrl ? 'View restore history' : undefined,
      ctaUrl,
      preferencesUrl,
    }),
    text: renderPlainText(
      heading,
      paragraphs,
      details,
      ctaUrl ? 'View restore history' : undefined,
      ctaUrl,
      preferencesUrl,
    ),
  };
}

export function buildRetentionFailedTemplate(params: {
  connectionSlug: string;
  category: string;
  errorMessage: string;
  appUrl?: string;
  failedAt?: Date;
}): RenderedEmail {
  const failedAt = params.failedAt ?? new Date();
  const heading = `Retention cleanup failed for ${params.connectionSlug}`;
  const paragraphs = [
    'An automatic retention policy job failed. Old backups may not have been pruned from object storage.',
  ];
  const details: EmailDetailRow[] = [
    { label: 'Connection', value: params.connectionSlug },
    { label: 'Category', value: params.category },
    { label: 'Error', value: params.errorMessage, mono: true },
    { label: 'Timestamp', value: formatTimestamp(failedAt), mono: true },
  ];
  const ctaUrl = buildUrl(params.appUrl, '/cleanup');
  const preferencesUrl = buildUrl(params.appUrl, '/settings?tab=notifications');

  return {
    subject: `Restobase — Retention cleanup failed: ${params.connectionSlug}`,
    html: renderEmailLayout({
      previewText: `Retention cleanup failed for ${params.connectionSlug}.`,
      heading,
      bodyParagraphs: paragraphs,
      details,
      ctaLabel: ctaUrl ? 'Open cleanup' : undefined,
      ctaUrl,
      preferencesUrl,
    }),
    text: renderPlainText(
      heading,
      paragraphs,
      details,
      ctaUrl ? 'Open cleanup' : undefined,
      ctaUrl,
      preferencesUrl,
    ),
  };
}

export function buildHighSeverityAuditTemplate(params: {
  action: string;
  username: string;
  resourceType: string;
  resourceId: string;
  outcome: string;
  appUrl?: string;
  occurredAt?: Date;
}): RenderedEmail {
  const occurredAt = params.occurredAt ?? new Date();
  const heading = `High-severity security event: ${params.action}`;
  const paragraphs = [
    'A high-severity audit event was recorded in your Restobase instance. Review the audit trail if this action was unexpected.',
  ];
  const details: EmailDetailRow[] = [
    { label: 'Action', value: params.action, mono: true },
    { label: 'Actor', value: params.username },
    { label: 'Resource', value: `${params.resourceType} (${params.resourceId})`, mono: true },
    { label: 'Outcome', value: params.outcome },
    { label: 'Timestamp', value: formatTimestamp(occurredAt), mono: true },
  ];
  const ctaUrl = buildUrl(params.appUrl, '/audit');
  const preferencesUrl = buildUrl(params.appUrl, '/settings?tab=notifications');

  return {
    subject: `Restobase — Security alert: ${params.action}`,
    html: renderEmailLayout({
      previewText: `High-severity event ${params.action} by ${params.username}.`,
      heading,
      bodyParagraphs: paragraphs,
      details,
      ctaLabel: ctaUrl ? 'View audit log' : undefined,
      ctaUrl,
      preferencesUrl,
    }),
    text: renderPlainText(
      heading,
      paragraphs,
      details,
      ctaUrl ? 'View audit log' : undefined,
      ctaUrl,
      preferencesUrl,
    ),
  };
}
