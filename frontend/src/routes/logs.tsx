import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { MarketConnectionBadge } from '../components/market-connection-badge'
import { ProtectedMenuButton, ProtectedShell } from '../components/protected-shell'
import { requireAuthenticatedViewer } from '../lib/protected-route'
import { getConnectionStatus, getDashboard } from '../lib/session'
import type { ActivityEvent, DashboardState } from '../lib/session'
import { Route as RootRoute } from './__root'

export const Route = createFileRoute('/logs')({
  beforeLoad: async () => {
    await requireAuthenticatedViewer()
  },
  staleTime: 60_000,
  preloadStaleTime: 60_000,
  shouldReload: false,
  loader: async () => ({
    dashboard: await getDashboard(),
    connection: await getConnectionStatus(),
  }),
  component: SystemLogsPage,
})

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

function formatToneLabel(
  tone: ActivityEvent['tone'],
  labels: Record<ActivityEvent['tone'], string>,
) {
  return labels[tone]
}

function toneMeta(tone: ActivityEvent['tone']) {
  if (tone === 'positive') {
    return {
      badge: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300',
      icon: 'solar:check-circle-linear',
      iconColor: 'text-emerald-400',
    }
  }

  if (tone === 'warning') {
    return {
      badge: 'border-rose-500/20 bg-rose-500/10 text-rose-300',
      icon: 'solar:danger-triangle-linear',
      iconColor: 'text-rose-400',
    }
  }

  return {
    badge: 'border-sky-500/20 bg-sky-500/10 text-sky-300',
    icon: 'solar:info-circle-linear',
    iconColor: 'text-sky-400',
  }
}

function StatCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string
  value: string
  detail: string
  icon: string
}) {
  return (
    <div className="rounded-2xl border border-zinc-800/70 bg-zinc-900/40 p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{label}</p>
        <Icon className="text-zinc-500" icon={icon} width={18} height={18} />
      </div>
      <p className="mt-4 text-3xl font-semibold tracking-tight text-zinc-100">{value}</p>
      <p className="mt-2 text-sm leading-6 text-zinc-500">{detail}</p>
    </div>
  )
}

function SystemLogsPage() {
  const { t } = useTranslation()
  const viewer = RootRoute.useLoaderData()
  const loaderData = Route.useLoaderData() as {
    dashboard: {
      dashboard: DashboardState
    }
    connection: Awaited<ReturnType<typeof getConnectionStatus>>
  }
  const dashboard = loaderData.dashboard.dashboard
  const [searchValue, setSearchValue] = useState('')
  const [toneFilter, setToneFilter] = useState<'all' | ActivityEvent['tone']>('all')

  const logs = useMemo(
    () =>
      dashboard.events.map((event) => ({
        ...event,
        ...toneMeta(event.tone),
      })),
    [dashboard.events],
  )

  const filteredLogs = useMemo(() => {
    const needle = searchValue.trim().toLowerCase()

    return logs.filter((event) => {
      if (toneFilter !== 'all' && event.tone !== toneFilter) {
        return false
      }

      if (!needle) {
        return true
      }

      return `${event.title} ${event.detail} ${event.timeLabel}`.toLowerCase().includes(needle)
    })
  }, [logs, searchValue, toneFilter])

  const warningCount = logs.filter((event) => event.tone === 'warning').length
  const positiveCount = logs.filter((event) => event.tone === 'positive').length
  const infoCount = logs.filter((event) => event.tone === 'neutral').length
  const toneLabels: Record<ActivityEvent['tone'], string> = {
    positive: t('logs.tones.success'),
    warning: t('logs.tones.warning'),
    neutral: t('logs.tones.info'),
  }

  return (
    <ProtectedShell
      activeNavId="logs"
      viewer={viewer.user!}
      header={({ openMenu }) => (
        <>
          <div className="flex items-center gap-4">
            <ProtectedMenuButton onClick={openMenu} />
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('logs.header.eyebrow')}</p>
              <h1 className="text-lg font-medium tracking-tight text-zinc-100">{t('logs.header.title')}</h1>
            </div>
          </div>
          <MarketConnectionBadge
            connection={loaderData.connection.connection}
            market={loaderData.connection.market}
          />
        </>
      )}
    >
      <section className="grid gap-4 md:grid-cols-3">
        <StatCard
          label={t('logs.stats.visible')}
          value={String(filteredLogs.length)}
          detail={t('logs.stats.visibleDetail')}
          icon="solar:list-linear"
        />
        <StatCard
          label={t('logs.stats.warnings')}
          value={String(warningCount)}
          detail={t('logs.stats.warningsDetail')}
          icon="solar:danger-triangle-linear"
        />
        <StatCard
          label={t('logs.stats.healthy')}
          value={String(positiveCount + infoCount)}
          detail={t('logs.stats.healthyDetail')}
          icon="solar:shield-check-linear"
        />
      </section>

      <section className="rounded-[28px] border border-zinc-800/70 bg-zinc-950/70 p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('logs.stream.eyebrow')}</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100">{t('logs.stream.title')}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
              {t('logs.stream.description')}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative">
              <Icon
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                icon="solar:magnifer-linear"
                width={16}
                height={16}
              />
              <input
                aria-label={t('logs.filters.searchAria')}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900/50 py-2 pl-9 pr-3 text-sm text-zinc-200 outline-none transition focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600 sm:w-72"
                placeholder={t('logs.filters.searchPlaceholder')}
                type="text"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
              />
            </div>
            <select
              aria-label={t('logs.filters.severityAria')}
              className="rounded-xl border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-sm text-zinc-200 outline-none transition focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600"
              value={toneFilter}
              onChange={(event) => setToneFilter(event.target.value as 'all' | ActivityEvent['tone'])}
            >
              <option value="all">{t('logs.filters.allSeverities')}</option>
              <option value="warning">{t('logs.tones.warning')}</option>
              <option value="positive">{t('logs.tones.success')}</option>
              <option value="neutral">{t('logs.tones.info')}</option>
            </select>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {filteredLogs.length ? (
            filteredLogs.map((event) => (
              <article
                key={event.id}
                className="rounded-2xl border border-zinc-800/70 bg-zinc-900/40 p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div className={cx('mt-0.5', event.iconColor)}>
                      <Icon icon={event.icon} width={18} height={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold tracking-tight text-zinc-100">{event.title}</h3>
                        <span className={cx('rounded-full border px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.16em]', event.badge)}>
                          {formatToneLabel(event.tone, toneLabels)}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-zinc-400">{event.detail}</p>
                    </div>
                  </div>
                  <p className="shrink-0 text-xs uppercase tracking-[0.16em] text-zinc-500">{event.timeLabel}</p>
                </div>
              </article>
            ))
          ) : (
            <div className="rounded-2xl border border-zinc-800/70 bg-zinc-900/30 px-5 py-10 text-center">
              <Icon className="mx-auto text-zinc-500" icon="solar:document-text-linear" width={24} height={24} />
              <p className="mt-4 text-base font-medium text-zinc-100">{t('logs.empty.title')}</p>
              <p className="mt-2 text-sm text-zinc-500">
                {t('logs.empty.description')}
              </p>
            </div>
          )}
        </div>
      </section>
    </ProtectedShell>
  )
}
