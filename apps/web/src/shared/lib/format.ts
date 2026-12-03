import i18n from '@/i18n'

const getLocale = (): string | undefined => i18n.resolvedLanguage ?? i18n.language ?? undefined

type DateInput = Date | string | number | null | undefined

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDate(date: DateInput, options?: Intl.DateTimeFormatOptions): string {
  const value = toDate(date)
  if (!value) return '-'
  return new Intl.DateTimeFormat(getLocale(), options ?? { dateStyle: 'medium' }).format(value)
}

export function formatDateTime(date: DateInput): string {
  const value = toDate(date)
  if (!value) return '-'
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(value)
}

export function formatDateTimeShort(date: DateInput): string {
  const value = toDate(date)
  if (!value) return '-'
  return new Intl.DateTimeFormat(getLocale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(value)
}

export function formatRelativeTime(date: DateInput): string {
  const target = toDate(date)
  if (!target) return '-'
  const diff = target.getTime() - Date.now()
  const sign = diff < 0 ? -1 : 1
  const elapsed = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' })
  if (elapsed < 60000) return rtf.format(sign * Math.floor(elapsed / 1000), 'second')
  if (elapsed < 3600000) return rtf.format(sign * Math.floor(elapsed / 60000), 'minute')
  if (elapsed < 86400000) return rtf.format(sign * Math.floor(elapsed / 3600000), 'hour')
  return rtf.format(sign * Math.floor(elapsed / 86400000), 'day')
}

export function formatUpcomingTime(isoDate: string): string {
  const now = new Date()
  const date = toDate(isoDate)
  if (!date) return '-'
  const diffMs = date.getTime() - now.getTime()
  const diffMin = Math.round(diffMs / 60000)
  const diffHr = Math.round(diffMin / 60)
  const diffDay = Math.round(diffHr / 24)

  if (diffMin <= 0) return i18n.t('time.now', { ns: 'common' })

  const locale = getLocale()

  if (diffMin < 60) return `${i18n.t('time.in', { ns: 'common' })} ${diffMin}m`
  if (diffHr < 24) return `${i18n.t('time.in', { ns: 'common' })} ${diffHr}h`

  const sameYear = date.getFullYear() === now.getFullYear()
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)

  if (diffDay === 1) return `${i18n.t('time.tomorrow', { ns: 'common' })} ${time}`
  if (diffDay < 7) {
    const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date)
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${time}`
  }
  const formatted = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
  return formatted + (sameYear ? '' : ` ${date.getFullYear()}`)
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!bytes) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`
}

export function formatNumber(n: number): string {
  return n.toLocaleString(getLocale())
}

export function shortId(id: string): string {
  return id.slice(0, 8)
}

export function nextRunParts(isoDate: string | null | undefined): { value: string; unit: string } {
  const target = toDate(isoDate)
  if (!target) return { value: '-', unit: '' }
  const diffMs = target.getTime() - Date.now()
  if (diffMs <= 0) return { value: i18n.t('time.now', { ns: 'common' }), unit: '' }
  const min = Math.round(diffMs / 60_000)
  if (min < 60) return { value: String(min), unit: 'min' }
  const h = Math.round(min / 60)
  if (h < 24) return { value: String(h), unit: 'h' }
  const d = Math.round(h / 24)
  return { value: String(d), unit: 'd' }
}

export function formatEnvironment(env: string | null | undefined): string {
  if (!env) return '-'
  const normalized = env.toLowerCase().trim()
  if (normalized === 'prod' || normalized === 'production') {
    return i18n.t('env.prod', { ns: 'common', defaultValue: 'Producción' })
  }
  if (normalized === 'dev' || normalized === 'development') {
    return i18n.t('env.dev', { ns: 'common', defaultValue: 'Desarrollo' })
  }
  if (normalized === 'qa') {
    return i18n.t('env.qa', { ns: 'common', defaultValue: 'QA' })
  }
  if (normalized === 'staging') {
    return i18n.t('env.staging', { ns: 'common', defaultValue: 'Staging' })
  }
  if (normalized === 'test' || normalized === 'testing') {
    return i18n.t('env.test', { ns: 'common', defaultValue: 'Test' })
  }
  const key = `env.${normalized}`
  return i18n.exists(key, { ns: 'common' })
    ? i18n.t(key, { ns: 'common' })
    : env.charAt(0).toUpperCase() + env.slice(1).toLowerCase()
}

export function formatSize(bytes: number): string {
  const kb = bytes / 1024;
  if (kb < 1) return `${bytes} B`;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatSizeMb(mb: number): string {
  if (mb < 1) return `${(mb * 1024).toFixed(0)} KB`;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}
