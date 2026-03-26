import { useEffect, useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { MarketConnectionBadge } from '../components/market-connection-badge'
import { ProtectedMenuButton, ProtectedShell } from '../components/protected-shell'
import { createCurrencyFormatter, createDateFormatter, formatRelativeTime } from '../lib/locale'
import { requireAuthenticatedViewer } from '../lib/protected-route'
import { getConnectionStatus, getTradeHistory } from '../lib/session'
import type { PaperTrade, StrategyKey, TradeHistoryState } from '../lib/session'
import { Route as RootRoute } from './__root'

export const Route = createFileRoute('/history')({
  beforeLoad: async () => {
    await requireAuthenticatedViewer()
  },
  staleTime: 60_000,
  preloadStaleTime: 60_000,
  shouldReload: false,
  loader: async () => ({
    history: await getTradeHistory(),
    connection: await getConnectionStatus(),
  }),
  component: TradeHistoryPage,
})

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

function formatCurrency(value: number, currencyFormatter: Intl.NumberFormat) {
  return currencyFormatter.format(value)
}

function formatDateTime(
  timestamp: string | undefined,
  dateTimeFormatter: Intl.DateTimeFormat,
  emptyLabel: string,
) {
  if (!timestamp) return emptyLabel
  return dateTimeFormatter.format(new Date(timestamp))
}

function formatAmount(value: number) {
  return value.toFixed(value < 1 ? 6 : 4)
}

function formatTradeStatus(
  status: PaperTrade['status'],
  labels: { pending: string; filled: string; defaultPrefix: string },
) {
  if (status === 'pending') return labels.pending
  if (status === 'filled') return labels.filled
  return status
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ')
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

function summarizeConfig(
  trade: PaperTrade,
  currencyFormatter: Intl.NumberFormat,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  if (trade.strategy !== 'grid') return trade.strategyLabel

  const lowerPrice = Number(trade.config.lower_price)
  const upperPrice = Number(trade.config.upper_price)
  const gridCount = Number(trade.config.grid_count)
  const stopLossEnabled = Boolean(trade.config.stop_loss_enabled)
  const stopLossPct = Number(trade.config.stop_loss_pct)

  const stopLossLabel =
    stopLossEnabled && Number.isFinite(stopLossPct)
      ? t('history.table.stopLossEnabled', { value: stopLossPct.toFixed(1) })
      : t('history.table.stopLossOff')

  return `${gridCount} ${t('history.table.levels')} • ${formatCurrency(lowerPrice, currencyFormatter)}-${formatCurrency(upperPrice, currencyFormatter)} • ${stopLossLabel}`
}

function SummaryCard({
  label,
  value,
  detail,
  icon,
  accent,
}: {
  label: string
  value: string
  detail: string
  icon: string
  accent?: 'positive' | 'negative'
}) {
  return (
    <div className="rounded-xl border border-zinc-800/60 bg-zinc-900/40 p-5">
      <div className="mb-4 flex items-center justify-between text-zinc-400">
        <span className="text-sm">{label}</span>
        <Icon icon={icon} width={18} height={18} />
      </div>
      <div
        className={cx(
          'text-2xl font-medium tracking-tight',
          accent === 'positive'
            ? 'text-emerald-400'
            : accent === 'negative'
              ? 'text-rose-400'
              : 'text-zinc-100',
        )}
      >
        {value}
      </div>
      <p className="mt-2 text-sm leading-6 text-zinc-500">{detail}</p>
    </div>
  )
}

function TradeHistoryPage() {
  const { t, i18n } = useTranslation()
  const loaderData = Route.useLoaderData() as {
    history: TradeHistoryState
    connection: Awaited<ReturnType<typeof getConnectionStatus>>
  }
  const history = loaderData.history
  const viewer = RootRoute.useLoaderData()
  const [searchValue, setSearchValue] = useState('')
  const [strategyFilter, setStrategyFilter] = useState<'all' | StrategyKey>('all')
  const [sideFilter, setSideFilter] = useState<'all' | 'buy' | 'sell'>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | PaperTrade['status']>('all')
  const [botFilter, setBotFilter] = useState<'all' | string>('all')
  const [page, setPage] = useState(1)
  const pageSize = 20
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
  const tradeStatusLabels = useMemo(
    () => ({
      pending: t('history.status.pending'),
      filled: t('history.status.filled'),
      defaultPrefix: t('history.status.defaultPrefix'),
    }),
    [t],
  )

  const strategyOptions = useMemo(
    () => Array.from(new Set(history.trades.map((trade) => trade.strategy))),
    [history.trades],
  )
  const statusOptions = useMemo(
    () => Array.from(new Set(history.trades.map((trade) => trade.status))),
    [history.trades],
  )
  const botOptions = useMemo(
    () => Array.from(new Set(history.trades.map((trade) => trade.botName))),
    [history.trades],
  )

  const filteredTrades = useMemo(() => {
    const needle = searchValue.trim().toLowerCase()
    return history.trades.filter((trade) => {
      if (strategyFilter !== 'all' && trade.strategy !== strategyFilter) return false
      if (sideFilter !== 'all' && trade.side !== sideFilter) return false
      if (statusFilter !== 'all' && trade.status !== statusFilter) return false
      if (botFilter !== 'all' && trade.botName !== botFilter) return false
      if (!needle) return true

      return `${trade.botName} ${trade.strategyLabel} ${trade.rationale} ${trade.symbol} ${trade.side} ${trade.status}`
        .toLowerCase()
        .includes(needle)
    })
  }, [botFilter, history.trades, searchValue, sideFilter, statusFilter, strategyFilter])

  useEffect(() => {
    setPage(1)
  }, [searchValue, strategyFilter, sideFilter, statusFilter, botFilter])

  const totalPages = Math.max(1, Math.ceil(filteredTrades.length / pageSize))

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages)
    }
  }, [page, totalPages])

  const paginatedTrades = useMemo(() => {
    const startIndex = (page - 1) * pageSize
    return filteredTrades.slice(startIndex, startIndex + pageSize)
  }, [filteredTrades, page])

  const visibleRangeStart = filteredTrades.length ? (page - 1) * pageSize + 1 : 0
  const visibleRangeEnd = filteredTrades.length ? visibleRangeStart + paginatedTrades.length - 1 : 0

  return (
    <ProtectedShell
      activeNavId="history"
      viewer={viewer.user!}
      header={({ openMenu }) => (
        <>
          <div className="flex items-center gap-4">
            <ProtectedMenuButton onClick={openMenu} />
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('history.header.eyebrow')}</p>
              <h1 className="text-lg font-medium tracking-tight text-zinc-100">
                {t('history.header.title')}
              </h1>
            </div>
          </div>
          <MarketConnectionBadge
            connection={loaderData.connection.connection}
            market={loaderData.connection.market}
          />
        </>
      )}
    >
      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-xl border border-zinc-800/60 bg-zinc-900/40 p-6">
          <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('history.overview.eyebrow')}</p>
          <h2 className="mt-3 text-3xl font-medium tracking-tight text-zinc-100">
            {t('history.overview.title')}
          </h2>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-zinc-400">
            {t('history.overview.description')}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-800/60 bg-zinc-900/40 p-6">
          <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('history.latest.eyebrow')}</p>
          <div className="mt-3 text-3xl font-medium tracking-tight text-zinc-100">
            {formatDateTime(history.summary.latestTradeAt, dateTimeFormatter, t('history.latest.empty'))}
          </div>
          <div className="mt-5 space-y-3 text-sm text-zinc-400">
            <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3">
              <span>{t('history.latest.activeBots')}</span>
              <strong className="text-zinc-100">{history.summary.activeBotCount}</strong>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3">
              <span>{t('history.latest.paperRuns')}</span>
              <strong className="text-zinc-100">{history.summary.paperRunCount}</strong>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3">
              <span>{t('history.latest.pendingTrades')}</span>
              <strong className="text-zinc-100">{history.summary.pendingTrades}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          detail={t('history.cards.totalTradesDetail')}
          icon="solar:document-text-linear"
          label={t('history.cards.totalTrades')}
          value={String(history.summary.totalTrades)}
        />
        <SummaryCard
          detail={t('history.cards.totalNotionalDetail')}
          icon="solar:wallet-money-linear"
          label={t('history.cards.totalNotional')}
          value={formatCurrency(history.summary.totalNotionalUsd, currencyFormatter)}
        />
        <SummaryCard
          detail={t('history.cards.splitDetail')}
          icon="solar:sort-by-alphabet-linear"
          label={t('history.cards.split')}
          value={`${history.summary.buyTrades} / ${history.summary.sellTrades}`}
        />
        <SummaryCard
          accent={filteredTrades.length ? 'positive' : 'negative'}
          detail={t('history.cards.filteredDetail')}
          icon="solar:filter-linear"
          label={t('history.cards.filtered')}
          value={String(filteredTrades.length)}
        />
      </div>

      <div className="rounded-xl border border-zinc-800/60 bg-zinc-900/40 p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">{t('history.filters.eyebrow')}</p>
            <h2 className="mt-2 text-2xl font-medium tracking-tight text-zinc-100">
              {t('history.filters.title')}
            </h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            <label className="flex flex-col gap-2 text-sm text-zinc-500">
              {t('history.filters.search')}
              <input
                className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600"
                placeholder={t('history.filters.searchPlaceholder')}
                type="text"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-2 text-sm text-zinc-500">
              {t('history.filters.strategy')}
              <select
                className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-zinc-100 outline-none transition focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600"
                value={strategyFilter}
                onChange={(event) => setStrategyFilter(event.target.value as 'all' | StrategyKey)}
              >
                <option value="all">{t('history.filters.allStrategies')}</option>
                {strategyOptions.map((strategy) => (
                  <option key={strategy} value={strategy}>
                    {strategy}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm text-zinc-500">
              {t('history.filters.side')}
              <select
                className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-zinc-100 outline-none transition focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600"
                value={sideFilter}
                onChange={(event) => setSideFilter(event.target.value as 'all' | 'buy' | 'sell')}
              >
                <option value="all">{t('history.filters.allSides')}</option>
                <option value="buy">{t('history.side.buy')}</option>
                <option value="sell">{t('history.side.sell')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm text-zinc-500">
              {t('history.filters.status')}
              <select
                className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-zinc-100 outline-none transition focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as 'all' | PaperTrade['status'])}
              >
                <option value="all">{t('history.filters.allStatuses')}</option>
                {statusOptions.map((status) => (
                  <option key={status} value={status}>
                    {formatTradeStatus(status, tradeStatusLabels)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm text-zinc-500">
              {t('history.filters.bot')}
              <select
                className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-4 py-3 text-zinc-100 outline-none transition focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600"
                value={botFilter}
                onChange={(event) => setBotFilter(event.target.value)}
              >
                <option value="all">{t('history.filters.allBots')}</option>
                {botOptions.map((bot) => (
                  <option key={bot} value={bot}>
                    {bot}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 border-b border-zinc-800/40 px-1 pb-4 text-sm text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {t('history.pagination.showing', {
              start: visibleRangeStart,
              end: visibleRangeEnd,
              count: filteredTrades.length,
            })}
          </div>
          <div className="flex items-center gap-2">
            <button
              className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={page <= 1}
              onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
              type="button"
            >
              {t('common.actions.previous')}
            </button>
            <span className="rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2 text-zinc-200">
              {t('history.pagination.page', { page, total: totalPages })}
            </span>
            <button
              className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-zinc-300 transition hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
              disabled={page >= totalPages}
              onClick={() => setPage((currentPage) => Math.min(totalPages, currentPage + 1))}
              type="button"
            >
              {t('common.actions.next')}
            </button>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-xl border border-zinc-800/60 bg-zinc-950/40">
          {filteredTrades.length ? (
            <div className="overflow-x-auto">
              <table className="min-w-full whitespace-nowrap text-left text-sm">
                <thead className="border-b border-zinc-800/50 bg-zinc-900/20 text-xs uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-5 py-3">{t('history.table.time')}</th>
                    <th className="px-5 py-3">{t('history.table.botConfig')}</th>
                    <th className="px-5 py-3">{t('history.table.side')}</th>
                    <th className="px-5 py-3">{t('history.table.order')}</th>
                    <th className="px-5 py-3">{t('history.table.price')}</th>
                    <th className="px-5 py-3">{t('history.table.amount')}</th>
                    <th className="px-5 py-3">{t('history.table.notional')}</th>
                    <th className="px-5 py-3">{t('history.table.rationale')}</th>
                    <th className="px-5 py-3">{t('history.table.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedTrades.map((trade, index) => (
                    <tr
                      className={cx(
                        'border-t border-zinc-800/30 align-top',
                        index % 2 === 0 ? 'bg-zinc-950/40' : 'bg-zinc-900/20',
                      )}
                      key={trade.id}
                    >
                      <td className="px-5 py-4 text-zinc-500">
                        <div>{formatDateTime(trade.createdAt, dateTimeFormatter, t('history.latest.empty'))}</div>
                        <div className="mt-1 text-xs uppercase tracking-[0.18em] text-zinc-600">
                          {formatTimeAgo(
                            trade.createdAt,
                            language,
                            t('common.never'),
                            { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-medium text-zinc-100">{trade.botName}</div>
                        <div className="mt-1 max-w-xs text-xs leading-5 text-zinc-500">
                          {summarizeConfig(trade, currencyFormatter, t)}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={cx(
                            'inline-flex rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em]',
                            trade.side === 'buy'
                              ? 'bg-emerald-500/12 text-emerald-300'
                              : 'bg-rose-500/12 text-rose-300',
                          )}
                        >
                          {trade.side === 'buy' ? t('history.side.buy') : t('history.side.sell')}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-zinc-400">
                        <div className="font-medium text-zinc-100">{trade.strategyLabel}</div>
                        <div className="mt-1 text-xs uppercase tracking-[0.16em] text-zinc-600">
                          {trade.orderType} • {trade.symbol}
                        </div>
                      </td>
                      <td className="px-5 py-4 font-medium text-zinc-100">
                        {formatCurrency(trade.price, currencyFormatter)}
                      </td>
                      <td className="px-5 py-4 text-zinc-400">{formatAmount(trade.amount)}</td>
                      <td className="px-5 py-4 font-medium text-zinc-100">
                        {formatCurrency(trade.notionalUsd, currencyFormatter)}
                      </td>
                      <td className="px-5 py-4">
                        <div className="max-w-md whitespace-normal leading-6 text-zinc-400">
                          {trade.rationale}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={cx(
                            'inline-flex rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em]',
                            trade.status === 'filled'
                              ? 'bg-emerald-500/12 text-emerald-300'
                              : 'bg-amber-500/12 text-amber-200',
                          )}
                        >
                          {formatTradeStatus(trade.status, tradeStatusLabels)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-500">
                <Icon icon="solar:history-linear" width={24} height={24} />
              </div>
              <h3 className="mt-5 text-2xl font-medium tracking-tight text-zinc-100">
                {t('history.empty.title')}
              </h3>
              <p className="mt-3 text-sm leading-6 text-zinc-500">
                {t('history.empty.description')}
              </p>
            </div>
          )}
        </div>
      </div>
    </ProtectedShell>
  )
}
