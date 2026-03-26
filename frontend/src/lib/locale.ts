const localeMap = {
  en: 'en-US',
  th: 'th-TH',
} as const

export function getLocale(language?: string) {
  const baseLanguage = language?.split('-')[0] as keyof typeof localeMap | undefined
  return (baseLanguage && localeMap[baseLanguage]) || localeMap.en
}

export function createCurrencyFormatter(
  language: string | undefined,
  options?: Intl.NumberFormatOptions,
) {
  return new Intl.NumberFormat(getLocale(language), {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options,
  })
}

export function createNumberFormatter(
  language: string | undefined,
  options?: Intl.NumberFormatOptions,
) {
  return new Intl.NumberFormat(getLocale(language), options)
}

export function createDateFormatter(
  language: string | undefined,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(getLocale(language), options)
}

export function formatRelativeTime(
  timestamp: string,
  language?: string,
  options?: {
    absoluteFormat?: Intl.DateTimeFormatOptions
    maxRelativeDays?: number
    style?: 'long' | 'short' | 'narrow'
  },
) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const locale = getLocale(language)
  const diffMs = date.getTime() - Date.now()
  const absMs = Math.abs(diffMs)
  const maxRelativeDays = options?.maxRelativeDays ?? 7
  const rtf = new Intl.RelativeTimeFormat(locale, {
    numeric: 'auto',
    style: options?.style ?? 'long',
  })

  if (absMs < 60_000) {
    return rtf.format(0, 'minute')
  }

  if (absMs < 3_600_000) {
    return rtf.format(Math.round(diffMs / 60_000), 'minute')
  }

  if (absMs < 86_400_000) {
    return rtf.format(Math.round(diffMs / 3_600_000), 'hour')
  }

  if (absMs < maxRelativeDays * 86_400_000) {
    return rtf.format(Math.round(diffMs / 86_400_000), 'day')
  }

  return new Intl.DateTimeFormat(locale, options?.absoluteFormat ?? { month: 'short', day: 'numeric' }).format(date)
}
