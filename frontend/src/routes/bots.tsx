import { Icon } from '@iconify/react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BotControlModal } from '../components/bot-control-modal'
import { MarketConnectionBadge } from '../components/market-connection-badge'
import { ProtectedMenuButton, ProtectedShell } from '../components/protected-shell'
import { createCurrencyFormatter, createDateFormatter, formatRelativeTime } from '../lib/locale'
import { requireAuthenticatedViewer } from '../lib/protected-route'
import { getBotActivity, getConnectionStatus, stopBot } from '../lib/session'
import type { BotActivityState, BotRun, StrategyKey } from '../lib/session'
import { Route as RootRoute } from './__root'

const strategyMeta: Record<
  StrategyKey,
  { icon: string; labelKey: string; tone: string; chip: string; ring: string }
> = {
  grid: {
    icon: 'solar:widget-4-linear',
    labelKey: 'bots.card.strategy.sideways',
    tone: 'text-emerald-300',
    chip: 'bg-emerald-500/12 text-emerald-300',
    ring: 'border-emerald-500/25 bg-emerald-500/10',
  },
  rebalance: {
    icon: 'solar:refresh-circle-linear',
    labelKey: 'bots.card.strategy.steady',
    tone: 'text-amber-300',
    chip: 'bg-amber-500/12 text-amber-300',
    ring: 'border-amber-500/25 bg-amber-500/10',
  },
  'infinity-grid': {
    icon: 'solar:maximize-square-linear',
    labelKey: 'bots.card.strategy.trend',
    tone: 'text-sky-300',
    chip: 'bg-sky-500/12 text-sky-300',
    ring: 'border-sky-500/25 bg-sky-500/10',
  },
}

export const Route = createFileRoute('/bots')({
  beforeLoad: async () => {
    await requireAuthenticatedViewer()
  },
  staleTime: 60_000,
  preloadStaleTime: 60_000,
  shouldReload: false,
  loader: async () => ({
    activity: await getBotActivity(),
    connection: await getConnectionStatus(),
  }),
  component: BotsPage,
})

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

function formatCurrency(value: number, currencyFormatter: Intl.NumberFormat) {
  return currencyFormatter.format(value)
}

function formatDateTime(
  value: string | undefined,
  dateTimeFormatter: Intl.DateTimeFormat,
  emptyLabel: string,
) {
  if (!value) return emptyLabel
  return dateTimeFormatter.format(new Date(value))
}

function formatPercent(value: number) {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

function formatTimeAgo(
  timestamp: string | undefined,
  language: string | undefined,
  emptyLabel: string,
  absoluteFormat: Intl.DateTimeFormatOptions,
) {
  if (!timestamp) return emptyLabel
  return formatRelativeTime(timestamp, language, {
    absoluteFormat,
  })
}

function getCrashReason(bot: BotRun, fallback: string) {
  if (bot.status !== 'crashed') return undefined
  return bot.lastError?.trim() || fallback
}

function BotCard({
  bot,
  mode,
  onInspect,
}: {
  bot: BotRun
  mode: 'active' | 'previous'
  onInspect?: (bot: BotRun) => void
}) {
  const { t, i18n } = useTranslation()
  const meta = strategyMeta[bot.strategy]
  const isActive = mode === 'active'
  const isStopping = isActive && bot.desiredStatus === 'stopped'
  const isInteractive = typeof onInspect === 'function'
  const language = i18n.resolvedLanguage
  const currencyFormatter = useMemo(() => createCurrencyFormatter(language), [language])
  const dateTimeFormatter = useMemo(
    () =>
      createDateFormatter(language, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
    [language],
  )
  const crashReason = getCrashReason(bot, t('bots.card.noCrashReason'))
  const rootClassName = cx(
    'rounded-2xl border border-zinc-800/60 bg-zinc-900/40 p-6',
    isInteractive && 'w-full text-left transition hover:border-zinc-700 hover:bg-zinc-900/60 focus:outline-none focus:ring-2 focus:ring-emerald-400/40',
  )

  const statusChipClassName = isActive
    ? isStopping
      ? 'bg-amber-500/12 text-amber-300'
      : 'bg-emerald-500/12 text-emerald-300'
    : bot.status === 'crashed'
      ? 'bg-rose-500/12 text-rose-300'
      : 'bg-zinc-800 text-zinc-300'

  const statusLabel = isActive
    ? isStopping
      ? t('bots.card.status.stopPending')
      : t('bots.card.status.activeNow')
    : bot.status === 'crashed'
      ? t('bots.card.status.crashed')
      : t('bots.card.status.stopped')

  const cardContent = (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${meta.chip}`}
            >
              {t(meta.labelKey)}
            </span>
            <span
              className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${statusChipClassName}`}
            >
              {statusLabel}
            </span>
          </div>
          <h3 className="mt-4 text-2xl font-medium tracking-tight text-zinc-100">{bot.name}</h3>
          <p className="mt-2 text-sm leading-6 text-zinc-400">{bot.configSummary}</p>
        </div>
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${meta.ring}`}
        >
          <Icon className={meta.tone} icon={meta.icon} width={22} height={22} />
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{t('bots.card.labels.pair')}</p>
          <p className="mt-2 text-sm font-medium text-zinc-100">
            {bot.symbol} • {bot.exchange}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{t('bots.card.labels.trades')}</p>
          <p className="mt-2 text-sm font-medium text-zinc-100">{bot.tradeCount}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{t('bots.card.labels.budget')}</p>
          <p className="mt-2 text-sm font-medium text-zinc-100">{formatCurrency(bot.budgetUsd, currencyFormatter)}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{t('bots.card.labels.currentEquity')}</p>
          <p className="mt-2 text-sm font-medium text-zinc-100">
            {formatCurrency(bot.currentEquityUsd, currencyFormatter)}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{t('bots.card.labels.unrealizedPnl')}</p>
          <p
            className={cx(
              'mt-2 text-sm font-medium',
              bot.unrealizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300',
            )}
          >
            {bot.unrealizedPnlUsd >= 0 ? '+' : ''}
            {formatCurrency(bot.unrealizedPnlUsd, currencyFormatter)} ({formatPercent(bot.unrealizedPnlPct)})
          </p>
        </div>
      </div>

      <div className="mt-6 grid gap-3 text-sm text-zinc-400 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-800/70 bg-zinc-950/50 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{t('bots.card.labels.started')}</p>
          <p className="mt-2 text-zinc-100">{formatDateTime(bot.startedAt, dateTimeFormatter, t('common.noTimestampYet'))}</p>
        </div>
        <div className="rounded-xl border border-zinc-800/70 bg-zinc-950/50 px-4 py-3">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">
            {isActive
              ? isStopping
                ? t('bots.card.labels.requestedStop')
                : t('bots.card.labels.lastTrade')
              : t('bots.card.labels.stopped')}
          </p>
          <p className="mt-2 text-zinc-100">
            {isActive
              ? isStopping
                ? formatTimeAgo(
                    bot.updatedAt,
                    language,
                    t('common.never'),
                    { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
                  )
                : formatTimeAgo(
                    bot.lastTradeAt,
                    language,
                    t('common.never'),
                    { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
                  )
              : formatDateTime(bot.stoppedAt, dateTimeFormatter, t('common.noTimestampYet'))}
          </p>
        </div>
      </div>

      {crashReason ? (
        <div className="mt-6 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm">
          <p className="text-xs uppercase tracking-[0.18em] text-rose-200/80">{t('bots.card.labels.crashReason')}</p>
          <p className="mt-2 break-words leading-6 text-rose-100">{crashReason}</p>
        </div>
      ) : null}

      {isInteractive ? (
        <div className="mt-6 flex items-center justify-between rounded-xl border border-zinc-800/70 bg-zinc-950/40 px-4 py-3 text-sm text-zinc-400">
          <span>
            {isActive
              ? isStopping
                ? t('bots.card.messages.stopMonitor')
                : t('bots.card.messages.openNav')
              : t('bots.card.messages.openDetails')}
          </span>
          <span className="inline-flex items-center gap-2 font-medium text-zinc-200">
            {isActive ? t('bots.card.actions.inspect') : t('bots.card.actions.details')}
            <Icon icon="solar:alt-arrow-right-linear" width={16} height={16} />
          </span>
        </div>
      ) : null}
    </>
  )

  if (isInteractive) {
    return (
      <button aria-haspopup="dialog" className={rootClassName} type="button" onClick={() => onInspect?.(bot)}>
        {cardContent}
      </button>
    )
  }

  return <article className={rootClassName}>{cardContent}</article>
}

function BotsPage() {
  const { t, i18n } = useTranslation()
  const viewer = RootRoute.useLoaderData()
  const loaderData = Route.useLoaderData() as {
    activity: BotActivityState
    connection: Awaited<ReturnType<typeof getConnectionStatus>>
  }
  const [activity, setActivity] = useState(loaderData.activity)
  const [selectedBotId, setSelectedBotId] = useState<string>()
  const [isStoppingBot, setIsStoppingBot] = useState(false)
  const [stopFeedback, setStopFeedback] = useState<string>()
  const [stopError, setStopError] = useState<string>()
  const language = i18n.resolvedLanguage
  const dateTimeFormatter = useMemo(
    () =>
      createDateFormatter(language, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
    [language],
  )

  const hasActiveBots = activity.activeBots.length > 0
  const allBots = useMemo(() => [...activity.activeBots, ...activity.previousBots], [activity.activeBots, activity.previousBots])
  const selectedBot = useMemo(() => allBots.find((bot) => bot.id === selectedBotId), [allBots, selectedBotId])

  async function handleStopBot() {
    if (!selectedBot) return

    try {
      setIsStoppingBot(true)
      setStopError(undefined)
      setStopFeedback(undefined)
      const nextActivity = await stopBot({
        // @ts-ignore
        data: { botId: selectedBot.id },
      })
      setActivity(nextActivity)
      setStopFeedback(
        t('bots.feedback.stopRequested', { name: selectedBot.name }),
      )
    } catch (error) {
      setStopError(error instanceof Error ? error.message : t('bots.feedback.stopError'))
    } finally {
      setIsStoppingBot(false)
    }
  }

  return (
    <>
      <ProtectedShell
        activeNavId="bots"
        viewer={viewer.user!}
        header={({ openMenu }) => (
          <>
            <div className="flex items-center gap-4">
            <ProtectedMenuButton onClick={openMenu} />
            <div>
                <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('bots.header.eyebrow')}</p>
                <h1 className="text-lg font-medium tracking-tight text-zinc-100">{t('bots.header.title')}</h1>
            </div>
          </div>
            <MarketConnectionBadge
              connection={loaderData.connection.connection}
              market={loaderData.connection.market}
            />
          </>
        )}
      >
        <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-xl border border-zinc-800/60 bg-zinc-900/40 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('bots.overview.eyebrow')}</p>
            <h2 className="mt-3 text-3xl font-medium tracking-tight text-zinc-100">
              {hasActiveBots
                ? t('bots.overview.activeHeading', { count: activity.summary.activeBotCount })
                : t('bots.overview.emptyHeading')}
            </h2>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-zinc-400">
              {t('bots.overview.description')}
            </p>
            {stopFeedback ? (
              <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                {stopFeedback}
              </div>
            ) : null}
            {!hasActiveBots ? (
              <div className="mt-6">
                <Link
                  className="inline-flex items-center rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
                  to="/dashboard"
                >
                  {t('bots.overview.startButton')}
                </Link>
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-zinc-800/60 bg-zinc-900/40 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('bots.summary.eyebrow')}</p>
            <div className="mt-5 space-y-3 text-sm text-zinc-400">
              <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <span>{t('bots.summary.activeBots')}</span>
                <strong className="text-zinc-100">{activity.summary.activeBotCount}</strong>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <span>{t('bots.summary.previousBots')}</span>
                <strong className="text-zinc-100">{activity.summary.previousBotCount}</strong>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <span>{t('bots.summary.totalRuns')}</span>
                <strong className="text-zinc-100">{activity.summary.totalBots}</strong>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3">
                <p className="text-xs uppercase tracking-[0.18em] text-zinc-500">{t('bots.summary.lastStarted')}</p>
                <p className="mt-2 text-sm text-zinc-100">{formatDateTime(activity.summary.lastStartedAt, dateTimeFormatter, t('common.noTimestampYet'))}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('bots.sections.active.eyebrow')}</p>
              <h2 className="mt-2 text-2xl font-medium tracking-tight text-zinc-100">{t('bots.sections.active.title')}</h2>
            </div>
          </div>

          {hasActiveBots ? (
            <div className="grid gap-4 xl:grid-cols-2">
              {activity.activeBots.map((bot) => (
                <BotCard bot={bot} key={bot.id} mode="active" onInspect={(nextBot) => {
                  setStopError(undefined)
                  setStopFeedback(undefined)
                  setSelectedBotId(nextBot.id)
                }} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-500">
                <Icon icon="solar:cpu-bolt-linear" width={24} height={24} />
              </div>
              <h3 className="mt-5 text-2xl font-medium tracking-tight text-zinc-100">{t('bots.sections.active.emptyTitle')}</h3>
              <p className="mt-3 text-sm leading-6 text-zinc-500">
                {t('bots.sections.active.emptyDescription')}
              </p>
            </div>
          )}
        </section>

        <section className="space-y-4">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('bots.sections.previous.eyebrow')}</p>
            <h2 className="mt-2 text-2xl font-medium tracking-tight text-zinc-100">{t('bots.sections.previous.title')}</h2>
          </div>

          {activity.previousBots.length ? (
            <div className="grid gap-4 xl:grid-cols-2">
              {activity.previousBots.map((bot) => (
                <BotCard bot={bot} key={bot.id} mode="previous" onInspect={(nextBot) => {
                  setStopError(undefined)
                  setStopFeedback(undefined)
                  setSelectedBotId(nextBot.id)
                }} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-12 text-center">
              <p className="text-sm leading-6 text-zinc-500">
                {t('bots.sections.previous.emptyDescription')}
              </p>
            </div>
          )}
        </section>
      </ProtectedShell>

      <BotControlModal
        bot={selectedBot}
        error={stopError}
        feedback={stopFeedback}
        isStopping={isStoppingBot}
        onClose={() => setSelectedBotId(undefined)}
        onStop={handleStopBot}
      />
    </>
  )
}
