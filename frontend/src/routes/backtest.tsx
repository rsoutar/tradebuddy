import { Icon } from '@iconify/react'
import { createFileRoute } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type {
  BacktestEquityPoint,
  BacktestPricePoint,
  BacktestTradeMarker,
} from '../components/backtest-equity-chart'
import { ProtectedMenuButton, ProtectedShell } from '../components/protected-shell'
import { requireAuthenticatedViewer } from '../lib/protected-route'
import {
  getAiBotDraft,
  type BacktestTradeRecord,
  getDashboard,
  getStrategyComparison,
  runBacktest,
  type AiBotDraft,
  type DashboardState,
  type RecommendationCacheStatus,
  type StrategyComparisonResult,
  type StrategyKey,
} from '../lib/session'
import { useTheme } from '../lib/theme'
import { Route as RootRoute } from './__root'

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const numberFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const chartDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
})

export const Route = createFileRoute('/backtest')({
  beforeLoad: async () => {
    await requireAuthenticatedViewer()
  },
  staleTime: 60_000,
  preloadStaleTime: 60_000,
  shouldReload: false,
  loader: () => getDashboard(),
  component: BacktestPage,
})

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

function formatCurrency(value?: number) {
  return currencyFormatter.format(value ?? 0)
}

function formatSignedCurrency(value?: number) {
  const safe = value ?? 0
  const sign = safe > 0 ? '+' : safe < 0 ? '-' : ''
  return `${sign}${currencyFormatter.format(Math.abs(safe))}`
}

function formatPercent(value?: number, digits = 2, options?: { signed?: boolean }) {
  const safe = value ?? 0
  const sign = options?.signed === false ? '' : safe > 0 ? '+' : ''
  return `${sign}${safe.toFixed(digits)}%`
}

function formatPairedPnlCell(trade: BacktestTradeRecord) {
  if (trade.side === 'buy') {
    return 'Open leg'
  }
  if (trade.paired_pnl_usd != null) {
    return formatCurrency(trade.paired_pnl_usd)
  }
  return trade.paired_pnl_label ?? 'Unpaired'
}

function pairedPnlTone(trade: BacktestTradeRecord) {
  if (trade.paired_pnl_usd == null) {
    return 'text-zinc-500'
  }
  if (trade.paired_pnl_usd > 0) {
    return 'text-emerald-300'
  }
  if (trade.paired_pnl_usd < 0) {
    return 'text-rose-300'
  }
  return 'text-zinc-500'
}

function formatNumber(value?: number, digits = 2) {
  return (value ?? 0).toFixed(digits)
}

function formatBtcAmount(value?: number, digits = 6) {
  return (value ?? 0).toFixed(digits)
}

function formatDateTime(value?: string) {
  if (!value) return 'Not available'
  return dateTimeFormatter.format(new Date(value))
}

function toDateInputValue(value: Date) {
  return value.toISOString().slice(0, 10)
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function slugifyFilePart(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function getStrategyLabel(strategy: StrategyKey) {
  if (strategy === 'grid') return 'Grid'
  if (strategy === 'rebalance') return 'Rebalance'
  return 'Infinity Grid'
}

const BacktestEquityChart = lazy(async () => {
  const module = await import('../components/backtest-equity-chart')
  return { default: module.BacktestEquityChart }
})

function defaultBacktestWindow() {
  const end = new Date()
  const start = new Date(end)
  start.setDate(start.getDate() - 90)
  return {
    start: toDateInputValue(start),
    end: toDateInputValue(end),
  }
}

function buildGridPreviewLevels(
  lowerPrice: number,
  upperPrice: number,
  gridCount: number,
  spacingPct: number,
) {
  if (
    !Number.isFinite(lowerPrice) ||
    !Number.isFinite(upperPrice) ||
    !Number.isInteger(gridCount) ||
    gridCount < 2 ||
    !Number.isFinite(spacingPct) ||
    spacingPct <= 0 ||
    upperPrice <= lowerPrice
  ) {
    return []
  }

  const factor = 1 + spacingPct / 100
  const levels = [Number(lowerPrice.toFixed(2))]
  let currentLevel = lowerPrice

  for (let index = 1; index < gridCount; index += 1) {
    const nextLevel = currentLevel * factor
    const lastLevel = levels[levels.length - 1]

    if (nextLevel >= upperPrice) {
      const roundedUpper = Number(upperPrice.toFixed(2))
      if (roundedUpper > lastLevel) {
        levels.push(roundedUpper)
      }
      break
    }

    const roundedLevel = Number(nextLevel.toFixed(2))
    if (roundedLevel <= lastLevel) {
      break
    }

    levels.push(roundedLevel)
    currentLevel = nextLevel
  }

  return levels
}

function buildInfinityPreviewLevels(lowerStartPrice: number, spacingPct: number, maxActiveGrids: number) {
  if (
    !Number.isFinite(lowerStartPrice) ||
    lowerStartPrice <= 0 ||
    !Number.isFinite(spacingPct) ||
    spacingPct <= 0 ||
    !Number.isInteger(maxActiveGrids) ||
    maxActiveGrids < 2
  ) {
    return []
  }

  const spacingFactor = 1 + spacingPct / 100
  const levels: number[] = []
  let currentLevel = lowerStartPrice

  for (let index = 0; index < maxActiveGrids; index += 1) {
    levels.push(Number(currentLevel.toFixed(2)))
    currentLevel *= spacingFactor
  }

  return levels
}

function MetricCard({
  label,
  value,
  accent,
  detail,
  icon,
}: {
  label: string
  value: string
  accent?: 'positive' | 'negative' | 'neutral'
  detail: string
  icon: string
}) {
  return (
    <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/70 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-[0.22em] text-zinc-500">{label}</span>
        <Icon icon={icon} className="text-zinc-500" width={18} height={18} />
      </div>
      <div
        className={cx(
          'mt-4 text-3xl font-semibold tracking-tight',
          accent === 'positive'
            ? 'text-emerald-300'
            : accent === 'negative'
              ? 'text-rose-300'
              : 'text-zinc-100',
        )}
      >
        {value}
      </div>
      <p className="mt-2 text-sm leading-6 text-zinc-500">{detail}</p>
    </div>
  )
}

function BacktestPage() {
  const viewer = RootRoute.useLoaderData()
  const loaderData = Route.useLoaderData()
  const { effectiveTheme } = useTheme()
  const [dashboard, setDashboard] = useState<DashboardState>(loaderData.dashboard)
  const market = loaderData.market
  const initialWindow = defaultBacktestWindow()
  const [selectedStrategy, setSelectedStrategy] = useState<StrategyKey>(
    loaderData.dashboard.lastBacktest?.strategy ?? 'grid',
  )
  const [startDate, setStartDate] = useState(initialWindow.start)
  const [endDate, setEndDate] = useState(initialWindow.end)
  const [capitalUsd, setCapitalUsd] = useState('250')
  const [feeRate, setFeeRate] = useState('0.001')
  const [slippageRate, setSlippageRate] = useState('0.0005')
  const [lowerPrice, setLowerPrice] = useState('98000')
  const [upperPrice, setUpperPrice] = useState('112000')
  const [gridCount, setGridCount] = useState('6')
  const [spacingPct, setSpacingPct] = useState('2')
  const [stopAtUpperEnabled, setStopAtUpperEnabled] = useState(false)
  const [stopLossEnabled, setStopLossEnabled] = useState(false)
  const [stopLossPct, setStopLossPct] = useState('8')
  const [targetBtcRatio, setTargetBtcRatio] = useState('50')
  const [rebalanceThresholdPct, setRebalanceThresholdPct] = useState('5')
  const [intervalMinutes, setIntervalMinutes] = useState('60')
  const [infinityReferencePrice, setInfinityReferencePrice] = useState(() =>
    Math.round(loaderData.market.price).toString(),
  )
  const [infinitySpacingPct, setInfinitySpacingPct] = useState('1.5')
  const [infinityOrderSizeUsd, setInfinityOrderSizeUsd] = useState('100')
  const [infinityLevelsPerSide, setInfinityLevelsPerSide] = useState('6')
  const [isAiPilotEnabled, setIsAiPilotEnabled] = useState(true)
  const [isAiDraftLoading, setIsAiDraftLoading] = useState(false)
  const [aiDraft, setAiDraft] = useState<AiBotDraft>()
  const [aiDraftError, setAiDraftError] = useState<string>()
  const [recCacheStatus, setRecCacheStatus] = useState<RecommendationCacheStatus | null>(null)
  const [strategyComparison, setStrategyComparison] = useState<StrategyComparisonResult>()
  const [isComparingStrategies, setIsComparingStrategies] = useState(false)
  const [isRefreshingRec, setIsRefreshingRec] = useState(false)
  const [aiDraftRefreshKey, setAiDraftRefreshKey] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [formError, setFormError] = useState<string>()
  const [successNote, setSuccessNote] = useState<string>()
  const aiDraftRequestRef = useRef(0)

  const backtest = dashboard.lastBacktest
  const tradeLog = backtest?.tradeLog ?? []
  const showPairedPnl = backtest?.strategy === 'infinity-grid'
  const aiPilotStartAt = `${startDate}T00:00:00+00:00`
  const aiPilotEndAt = `${endDate}T00:00:00+00:00`

  function applyAiDraftToForm(draft: AiBotDraft) {
    setCapitalUsd(draft.budgetUsd.toFixed(2))

    if (draft.strategy === 'grid' && draft.gridConfig) {
      setLowerPrice(draft.gridConfig.lower_price.toFixed(2))
      setUpperPrice(draft.gridConfig.upper_price.toFixed(2))
      setGridCount(String(draft.gridConfig.grid_count))
      setSpacingPct(draft.gridConfig.spacing_pct.toFixed(1))
      setStopAtUpperEnabled(Boolean(draft.gridConfig.stop_at_upper_enabled))
      setStopLossEnabled(Boolean(draft.gridConfig.stop_loss_enabled))
      setStopLossPct(draft.gridConfig.stop_loss_pct?.toFixed(1) ?? '8')
      return
    }

    if (draft.strategy === 'rebalance' && draft.rebalanceConfig) {
      setTargetBtcRatio((draft.rebalanceConfig.target_btc_ratio * 100).toFixed(0))
      setRebalanceThresholdPct(draft.rebalanceConfig.rebalance_threshold_pct.toFixed(1))
      setIntervalMinutes(String(draft.rebalanceConfig.interval_minutes))
      return
    }

    if (draft.strategy === 'infinity-grid' && draft.infinityConfig) {
      setInfinityReferencePrice(draft.infinityConfig.reference_price.toFixed(2))
      setInfinitySpacingPct(draft.infinityConfig.spacing_pct.toFixed(1))
      setInfinityOrderSizeUsd(draft.infinityConfig.order_size_usd.toFixed(2))
      setInfinityLevelsPerSide(String(draft.infinityConfig.levels_per_side))
    }
  }

  const equityChartData = useMemo<BacktestEquityPoint[]>(() => {
    if (!backtest?.startEquityUsd) return []

    if (backtest.equityCurve?.length) {
      return backtest.equityCurve.map((point, index) => ({
        label: index === 0 ? 'Start' : chartDateFormatter.format(new Date(point.timestamp)),
        timestamp: point.timestamp,
        equity: point.equity,
      }))
    }

    let running = backtest.startEquityUsd
    const startTimestamp = backtest.startedAt ?? tradeLog[0]?.timestamp ?? backtest.completedAt
    const points: BacktestEquityPoint[] = [
      {
        label: 'Start',
        timestamp: startTimestamp,
        equity: running,
      },
    ]

    tradeLog.forEach((trade, index) => {
      running += trade.realized_pnl_usd ?? 0
      points.push({
        label: chartDateFormatter.format(new Date(trade.timestamp)),
        timestamp: trade.timestamp,
        equity: running,
        realizedPnl: trade.realized_pnl_usd ?? null,
        side: trade.side,
      })
    })

    return points
  }, [
    backtest?.completedAt,
    backtest?.equityCurve,
    backtest?.startEquityUsd,
    backtest?.startedAt,
    tradeLog,
  ])

  const priceChartData = useMemo<BacktestPricePoint[]>(() => {
    if (backtest?.priceCurve?.length) {
      return backtest.priceCurve
    }

    return tradeLog.map((trade) => ({
      timestamp: trade.timestamp,
      price: trade.execution_price,
    }))
  }, [backtest?.priceCurve, tradeLog])

  const tradeMarkers = useMemo<BacktestTradeMarker[]>(
    () =>
      tradeLog.map((trade) => ({
        timestamp: trade.timestamp,
        side: trade.side,
        executionPrice: trade.execution_price,
        realizedPnl: trade.realized_pnl_usd ?? null,
        level: trade.level,
      })),
    [tradeLog],
  )

  const openingAllocation = useMemo(() => {
    if (backtest?.strategy !== 'rebalance') {
      return null
    }

    const initialRatioPct = backtest.initialBtcRatioPct
    const openingPrice = backtest.priceCurve?.[0]?.price
    if (
      initialRatioPct == null ||
      !Number.isFinite(initialRatioPct) ||
      initialRatioPct <= 0 ||
      !Number.isFinite(backtest.startEquityUsd) ||
      !Number.isFinite(openingPrice) ||
      openingPrice <= 0
    ) {
      return null
    }

    const notionalUsd = backtest.startEquityUsd * (initialRatioPct / 100)
    if (!Number.isFinite(notionalUsd) || notionalUsd <= 0) {
      return null
    }

    return {
      btcAmount: notionalUsd / openingPrice,
      executionPrice: openingPrice,
      notionalUsd,
    }
  }, [
    backtest?.initialBtcRatioPct,
    backtest?.priceCurve,
    backtest?.startEquityUsd,
    backtest?.startedAt,
    backtest?.strategy,
  ])
  const openingAllocationTrade = useMemo<BacktestTradeRecord | null>(() => {
    if (!openingAllocation) {
      return null
    }

    return {
      timestamp: backtest?.startedAt ?? backtest?.priceCurve?.[0]?.timestamp ?? backtest?.completedAt ?? '',
      side: 'buy',
      level: openingAllocation.executionPrice,
      execution_price: openingAllocation.executionPrice,
      amount: openingAllocation.btcAmount,
      notional_usd: openingAllocation.notionalUsd,
      fee_usd: 0,
      realized_pnl_usd: null,
      reason: 'Opening rebalance allocation seeded the target BTC mix at replay start.',
    }
  }, [backtest?.priceCurve, backtest?.startedAt, openingAllocation])
  const ledgerTradeLog = useMemo(
    () => (openingAllocationTrade ? [openingAllocationTrade, ...tradeLog] : tradeLog),
    [openingAllocationTrade, tradeLog],
  )
  const ledgerBuyTradeCount = ledgerTradeLog.filter((trade) => trade.side === 'buy').length
  const ledgerSellTradeCount = ledgerTradeLog.filter((trade) => trade.side === 'sell').length
  const priceWindow = priceChartData.length
    ? {
        start: priceChartData[0]?.price ?? 0,
        end: priceChartData[priceChartData.length - 1]?.price ?? 0,
      }
    : null

  async function handleRefresh() {
    try {
      const nextDashboard = await getDashboard()
      setDashboard(nextDashboard.dashboard)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to refresh backtest state.')
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (isAiPilotEnabled) {
      if (isAiDraftLoading) {
        setFormError('AI Pilot is still preparing the replay setup. Give it a moment.')
        return
      }

      if (!aiDraft) {
        setFormError('Enter initial capital first so AI Pilot can build the replay parameters.')
        return
      }
    }

    const parsedCapital = Number.parseFloat(capitalUsd)
    const parsedFeeRate = Number.parseFloat(feeRate)
    const parsedSlippageRate = Number.parseFloat(slippageRate)
    const parsedLowerPrice = Number.parseFloat(lowerPrice)
    const parsedUpperPrice = Number.parseFloat(upperPrice)
    const parsedGridCount = Number.parseInt(gridCount, 10)
    const parsedSpacingPct = Number.parseFloat(spacingPct)
    const parsedStopLossPct = stopLossEnabled ? Number.parseFloat(stopLossPct) : undefined
    const parsedTargetRatio = Number.parseFloat(targetBtcRatio)
    const parsedThresholdPct = Number.parseFloat(rebalanceThresholdPct)
    const parsedIntervalMinutes = Number.parseInt(intervalMinutes, 10)
    const parsedInfinityReferencePrice = Number.parseFloat(infinityReferencePrice)
    const parsedInfinitySpacingPct = Number.parseFloat(infinitySpacingPct)
    const parsedInfinityOrderSizeUsd = Number.parseFloat(infinityOrderSizeUsd)
    const parsedInfinityLevelsPerSide = Number.parseInt(infinityLevelsPerSide, 10)

    if (!startDate || !endDate) {
      setFormError('Choose a backtest start and end date.')
      return
    }
    if (new Date(`${endDate}T00:00:00Z`) <= new Date(`${startDate}T00:00:00Z`)) {
      setFormError('End date must be after the start date.')
      return
    }
    if (!Number.isFinite(parsedCapital) || parsedCapital <= 0) {
      setFormError('Initial capital must be greater than 0.')
      return
    }
    if (!Number.isFinite(parsedFeeRate) || parsedFeeRate < 0) {
      setFormError('Fee rate must be 0 or greater.')
      return
    }
    if (!Number.isFinite(parsedSlippageRate) || parsedSlippageRate < 0) {
      setFormError('Slippage rate must be 0 or greater.')
      return
    }
    if (selectedStrategy === 'grid') {
      if (!Number.isFinite(parsedLowerPrice) || !Number.isFinite(parsedUpperPrice)) {
        setFormError('Enter both lower and upper grid bounds.')
        return
      }
      if (parsedUpperPrice <= parsedLowerPrice) {
        setFormError('Upper price must be greater than the lower price.')
        return
      }
      if (!Number.isInteger(parsedGridCount) || parsedGridCount < 2) {
        setFormError('Grid count must be a whole number greater than or equal to 2.')
        return
      }
      if (!Number.isFinite(parsedSpacingPct) || parsedSpacingPct <= 0) {
        setFormError('Spacing percentage must be greater than 0.')
        return
      }
      if (stopLossEnabled && (!Number.isFinite(parsedStopLossPct) || (parsedStopLossPct ?? 0) <= 0)) {
        setFormError('Stop-loss percentage must be greater than 0 when enabled.')
        return
      }
    } else if (selectedStrategy === 'rebalance') {
      if (!Number.isFinite(parsedTargetRatio) || parsedTargetRatio < 0 || parsedTargetRatio > 100) {
        setFormError('Target BTC allocation must be between 0% and 100%.')
        return
      }
      if (!Number.isFinite(parsedThresholdPct) || parsedThresholdPct <= 0) {
        setFormError('Drift threshold must be greater than 0.')
        return
      }
      if (!Number.isInteger(parsedIntervalMinutes) || parsedIntervalMinutes <= 0) {
        setFormError('Rebalance interval must be a whole number of minutes greater than 0.')
        return
      }
    } else {
      if (!Number.isFinite(parsedInfinityReferencePrice) || parsedInfinityReferencePrice <= 0) {
        setFormError('Infinity Grid reference price must be greater than 0.')
        return
      }
      if (!Number.isFinite(parsedInfinitySpacingPct) || parsedInfinitySpacingPct <= 0) {
        setFormError('Infinity Grid spacing must be greater than 0.')
        return
      }
      if (!Number.isFinite(parsedInfinityOrderSizeUsd) || parsedInfinityOrderSizeUsd <= 0) {
        setFormError('Infinity Grid order size must be greater than 0.')
        return
      }
      if (!Number.isInteger(parsedInfinityLevelsPerSide) || parsedInfinityLevelsPerSide < 1) {
        setFormError('Levels per side must be a whole number greater than or equal to 1.')
        return
      }
    }

    try {
      setIsRunning(true)
      setFormError(undefined)
      setSuccessNote(undefined)
      const nextDashboard = await runBacktest({
        // @ts-ignore
        data: {
          strategy: selectedStrategy,
          startAt: `${startDate}T00:00:00+00:00`,
          endAt: `${endDate}T00:00:00+00:00`,
          initialCapitalUsd: parsedCapital,
          feeRate: parsedFeeRate,
          slippageRate: parsedSlippageRate,
          gridConfig:
            selectedStrategy === 'grid'
              ? {
                  lowerPrice: parsedLowerPrice,
                  upperPrice: parsedUpperPrice,
                  gridCount: parsedGridCount,
                  spacingPct: parsedSpacingPct,
                  stopAtUpperEnabled,
                  stopLossEnabled,
                  stopLossPct: parsedStopLossPct,
                }
              : undefined,
          rebalanceConfig:
            selectedStrategy === 'rebalance'
              ? {
                  targetBtcRatio: parsedTargetRatio / 100,
                  rebalanceThresholdPct: parsedThresholdPct,
                  intervalMinutes: parsedIntervalMinutes,
                }
              : undefined,
          infinityConfig:
            selectedStrategy === 'infinity-grid'
              ? {
                  referencePrice: parsedInfinityReferencePrice,
                  spacingPct: parsedInfinitySpacingPct,
                  orderSizeUsd: parsedInfinityOrderSizeUsd,
                  levelsPerSide: parsedInfinityLevelsPerSide,
                }
              : undefined,
        },
      })
      setDashboard(nextDashboard)
      setSuccessNote(
        selectedStrategy === 'grid'
          ? 'Grid backtest completed with the latest historical replay from the backend.'
          : selectedStrategy === 'rebalance'
            ? 'Rebalance backtest completed with the latest historical replay from the backend.'
            : 'Infinity Grid backtest completed with the latest historical replay from the backend.',
      )
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to run the backtest right now.')
    } finally {
      setIsRunning(false)
    }
  }

  const resultAccent =
    (backtest?.roiPct ?? 0) > 0 ? 'positive' : (backtest?.roiPct ?? 0) < 0 ? 'negative' : 'neutral'
  const isLightTheme = effectiveTheme === 'light'
  const gainLossUsd = (backtest?.finalEquityUsd ?? 0) - (backtest?.startEquityUsd ?? 0)
  const parsedCapitalUsd = Number.parseFloat(capitalUsd)
  const parsedLowerPrice = Number.parseFloat(lowerPrice)
  const parsedUpperPrice = Number.parseFloat(upperPrice)
  const parsedGridCount = Number.parseInt(gridCount, 10)
  const parsedSpacingPct = Number.parseFloat(spacingPct)
  const parsedTargetRatio = Number.parseFloat(targetBtcRatio)
  const parsedThresholdPct = Number.parseFloat(rebalanceThresholdPct)
  const parsedIntervalMinutes = Number.parseInt(intervalMinutes, 10)
  const parsedInfinityReference = Number.parseFloat(infinityReferencePrice)
  const parsedInfinitySpacing = Number.parseFloat(infinitySpacingPct)
  const parsedInfinityOrderSize = Number.parseFloat(infinityOrderSizeUsd)
  const parsedInfinityGridCount = Number.parseInt(infinityLevelsPerSide, 10)
  const previewLevels = useMemo(
    () => buildGridPreviewLevels(parsedLowerPrice, parsedUpperPrice, parsedGridCount, parsedSpacingPct),
    [parsedGridCount, parsedLowerPrice, parsedSpacingPct, parsedUpperPrice],
  )
  const infinityPreviewLevels = useMemo(
    () =>
      buildInfinityPreviewLevels(
        parsedInfinityReference,
        parsedInfinitySpacing,
        parsedInfinityGridCount,
      ),
    [parsedInfinityGridCount, parsedInfinityReference, parsedInfinitySpacing],
  )
  const deployableCapitalUsd = Number.isFinite(parsedCapitalUsd) && parsedCapitalUsd > 0 ? parsedCapitalUsd * 0.9 : 0
  const estimatedLevelBudgetUsd =
    deployableCapitalUsd > 0 && previewLevels.length > 1 ? deployableCapitalUsd / (previewLevels.length - 1) : 0
  const targetAllocationUsd =
    Number.isFinite(parsedCapitalUsd) && Number.isFinite(parsedTargetRatio)
      ? parsedCapitalUsd * (parsedTargetRatio / 100)
      : 0
  const targetAllocationBtc =
    targetAllocationUsd > 0 && market.price > 0 ? targetAllocationUsd / market.price : 0
  const reportStrategy = backtest?.strategy ?? selectedStrategy
  const reportAssumptions = useMemo(() => {
    const rows = [
      {
        label: 'Date range',
        value: backtest?.periodLabel ?? `${startDate} to ${endDate}`,
      },
        {
          label: 'Initial capital',
          value: formatCurrency(backtest?.startEquityUsd ?? Number(capitalUsd)),
        },
        {
          label: 'Remaining BTC',
          value:
            backtest?.remainingBtc != null
              ? `${formatBtcAmount(backtest.remainingBtc)} BTC`
              : '--',
        },
        {
          label: 'Average price',
          value:
            backtest?.averageEntryPriceUsd != null
              ? formatCurrency(backtest.averageEntryPriceUsd)
              : '--',
        },
        {
          label: 'Fee rate',
          value: formatNumber(backtest?.feeRate ?? Number(feeRate), 4),
        },
      {
        label: 'Slippage rate',
        value: formatNumber(backtest?.slippageRate ?? Number(slippageRate), 4),
      },
    ]

    if (reportStrategy === 'grid') {
      rows.push(
        {
          label: 'Range',
          value: `${numberFormatter.format(Number(lowerPrice))} - ${numberFormatter.format(Number(upperPrice))}`,
        },
        { label: 'Grid count', value: gridCount },
        {
          label: 'Levels in range',
          value: previewLevels.length ? String(previewLevels.length) : '--',
        },
        { label: 'Spacing', value: `${spacingPct}%` },
        {
          label: 'Starting BTC allocation',
          value: `${formatNumber(backtest?.initialBtcRatioPct ?? 50, 1)}%`,
        },
        {
          label: 'Upper stop',
          value: stopAtUpperEnabled
            ? 'Enabled'
            : backtest?.upperPriceStopTriggered
              ? 'Triggered'
              : 'Disabled',
        },
        {
          label: 'Stop-loss',
          value: stopLossEnabled
            ? `${stopLossPct}%`
            : backtest?.stopLossTriggered
              ? 'Triggered'
              : 'Disabled',
        },
      )
      return rows
    }

    if (reportStrategy === 'rebalance') {
      rows.push(
        { label: 'Target BTC', value: `${targetBtcRatio}%` },
        { label: 'Drift threshold', value: `${rebalanceThresholdPct}%` },
        { label: 'Check interval', value: `${intervalMinutes} min` },
      )
      return rows
    }

    rows.push(
      { label: 'Reference price', value: numberFormatter.format(Number(infinityReferencePrice)) },
      { label: 'Spacing', value: `${infinitySpacingPct}%` },
      { label: 'Order size', value: formatCurrency(Number(infinityOrderSizeUsd)) },
      { label: 'Levels per side', value: infinityLevelsPerSide },
      {
        label: 'Live entry bands',
        value: infinityPreviewLevels.length ? String(infinityPreviewLevels.length) : '--',
      },
    )
    return rows
  }, [
    backtest?.feeRate,
    backtest?.initialBtcRatioPct,
    backtest?.periodLabel,
    backtest?.slippageRate,
    backtest?.startEquityUsd,
    backtest?.stopLossTriggered,
    backtest?.strategy,
    backtest?.upperPriceStopTriggered,
    capitalUsd,
    endDate,
    feeRate,
    gridCount,
    infinityLevelsPerSide,
    infinityOrderSizeUsd,
    infinityPreviewLevels.length,
    infinityReferencePrice,
    infinitySpacingPct,
    intervalMinutes,
    lowerPrice,
    previewLevels.length,
    rebalanceThresholdPct,
    reportStrategy,
    slippageRate,
    spacingPct,
    startDate,
    stopAtUpperEnabled,
    stopLossEnabled,
    stopLossPct,
    targetBtcRatio,
    upperPrice,
  ])
  const selectedStrategyComparison = useMemo(
    () => strategyComparison?.strategies.find((item) => item.strategy === selectedStrategy),
    [selectedStrategy, strategyComparison],
  )
  const aiDraftMetrics = useMemo(
    () => [
      {
        label: 'Recommended',
        value: strategyComparison ? getStrategyLabel(strategyComparison.recommendation) : 'Loading...',
      },
      {
        label: 'Live regime',
        value: aiDraft
          ? `${aiDraft.marketSnapshot.trend} · ${aiDraft.marketSnapshot.volatility24hPct.toFixed(1)}% vol`
          : `${market.trend} · ${market.volatility_24h_pct.toFixed(1)}% vol`,
      },
      {
        label: 'Budget floor',
        value: aiDraft ? formatCurrency(aiDraft.requiredBudgetUsd) : '--',
      },
      {
        label: 'Drafted setup',
        value: aiDraft?.strategyLabel ?? getStrategyLabel(selectedStrategy),
      },
    ],
    [aiDraft, market.trend, market.volatility_24h_pct, selectedStrategy, strategyComparison],
  )
  const strategyCopy =
    selectedStrategy === 'grid'
      ? {
          badge: 'Grid strategy live',
          title: 'Tune the grid, replay the regime, and inspect whether the ladder still earns its keep.',
          description:
            'This page is wired directly to the backend backtest runner. The form sends your grid range, capital, fees, slippage, and stop-loss assumptions to the API and stores the latest result in the dashboard state.',
          controlTitle: 'Configure grid inputs',
          tradesDetail: 'Filled buy and sell grid executions.',
        }
      : selectedStrategy === 'rebalance'
        ? {
          badge: 'Rebalance strategy live',
          title: 'Replay allocation drift, rebalance on schedule, and see how the portfolio held its shape.',
          description:
            'This path sends target allocation, drift threshold, interval cadence, capital, fees, and slippage assumptions to the backend rebalance runner and stores the latest replay summary in dashboard state.',
          controlTitle: 'Configure rebalance inputs',
          tradesDetail: 'Executed rebalance adjustments across the replay window.',
        }
        : {
            badge: 'Infinity Grid strategy live',
            title: 'Harvest the chop with a two-sided geometric ladder that keeps re-arming around price.',
            description:
              'This path sends your reference price, spacing, order size, levels-per-side, capital, fees, and slippage assumptions to the backend replay runner for a classic infinity grid replay.',
            controlTitle: 'Configure infinity grid inputs',
            tradesDetail: 'Filled geometric buy and sell ladder crossings.',
          }

  useEffect(() => {
    if (!isAiPilotEnabled) {
      return
    }

    let cancelled = false

    const loadAiPilotContext = async () => {
      setIsComparingStrategies(true)

      try {
        const comparison = await getStrategyComparison({
          // @ts-ignore
          data: {
            startAt: aiPilotStartAt,
            endAt: aiPilotEndAt,
          },
        })

        if (cancelled) return

        setStrategyComparison(comparison)
        setSelectedStrategy(comparison.recommendation)
        setRecCacheStatus(null)
      } catch {
        if (!cancelled) {
          setStrategyComparison(undefined)
          setRecCacheStatus(null)
        }
      } finally {
        if (!cancelled) {
          setIsComparingStrategies(false)
        }
      }
    }

    void loadAiPilotContext()

    return () => {
      cancelled = true
    }
  }, [aiPilotEndAt, aiPilotStartAt, isAiPilotEnabled])

  useEffect(() => {
    if (!isAiPilotEnabled) {
      setIsAiDraftLoading(false)
      return
    }

    if (!Number.isFinite(parsedCapitalUsd) || parsedCapitalUsd <= 0) {
      setAiDraft(undefined)
      setAiDraftError(undefined)
      setIsAiDraftLoading(false)
      return
    }

    const requestId = aiDraftRequestRef.current + 1
    aiDraftRequestRef.current = requestId
    setAiDraftError(undefined)

    const timeoutId = window.setTimeout(async () => {
      try {
        setIsAiDraftLoading(true)
        const draft = await getAiBotDraft({
          // @ts-ignore
          data: {
            strategy: selectedStrategy,
            budgetUsd: parsedCapitalUsd,
            startAt: aiPilotStartAt,
            endAt: aiPilotEndAt,
          },
        })

        if (aiDraftRequestRef.current !== requestId) return

        setAiDraft(draft)
        applyAiDraftToForm(draft)
        setFormError(undefined)
        setSuccessNote(undefined)

        if (aiDraftRequestRef.current === requestId) {
          setRecCacheStatus(null)
        }
      } catch (error) {
        if (aiDraftRequestRef.current !== requestId) return
        setAiDraft(undefined)
        setAiDraftError(
          error instanceof Error
            ? error.message
            : 'Unable to prepare an AI-managed backtest setup right now.',
        )
      } finally {
        if (aiDraftRequestRef.current === requestId) {
          setIsAiDraftLoading(false)
        }
      }
    }, 350)

    return () => window.clearTimeout(timeoutId)
  }, [aiDraftRefreshKey, aiPilotEndAt, aiPilotStartAt, isAiPilotEnabled, parsedCapitalUsd, selectedStrategy])

  function handleExportReport() {
    if (!backtest) {
      setFormError('Run a backtest first so there is a report to export.')
      return
    }

    const reportTitle = `${getStrategyLabel(backtest.strategy)} Backtest Report`
    const exportedAt = new Date()
    const warnings = backtest.warnings ?? []
    const reportHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(reportTitle)}</title>
    <style>
      :root {
        color-scheme: dark;
        --bg: #09090b;
        --panel: #18181b;
        --panel-2: #27272a;
        --text: #f4f4f5;
        --muted: #a1a1aa;
        --accent: #fbbf24;
        --positive: #6ee7b7;
        --negative: #fda4af;
        --warning: #fde68a;
        --border: rgba(255, 255, 255, 0.09);
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: linear-gradient(180deg, #111114 0%, var(--bg) 100%);
        color: var(--text);
        font-family: "SF Pro Text", "Segoe UI", sans-serif;
        line-height: 1.55;
      }
      main {
        max-width: 1100px;
        margin: 0 auto;
        padding: 40px 24px 56px;
      }
      h1, h2, h3, p { margin: 0; }
      .hero, .panel {
        border: 1px solid var(--border);
        border-radius: 24px;
        background: rgba(24, 24, 27, 0.88);
        backdrop-filter: blur(14px);
      }
      .hero {
        padding: 28px;
        background-image: linear-gradient(135deg, rgba(251, 191, 36, 0.16), rgba(24, 24, 27, 0.92) 56%);
      }
      .eyebrow {
        display: inline-flex;
        padding: 6px 10px;
        border-radius: 999px;
        border: 1px solid rgba(251, 191, 36, 0.24);
        color: var(--accent);
        font-size: 11px;
        letter-spacing: 0.18em;
        text-transform: uppercase;
      }
      .subtle {
        color: var(--muted);
        font-size: 14px;
      }
      .hero-grid, .metric-grid, .detail-grid {
        display: grid;
        gap: 16px;
      }
      .hero-grid {
        margin-top: 24px;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      }
      .metric-grid {
        margin-top: 28px;
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      }
      .detail-grid {
        margin-top: 24px;
        grid-template-columns: 1.05fr 0.95fr;
      }
      .card {
        padding: 18px;
        border-radius: 20px;
        border: 1px solid var(--border);
        background: rgba(39, 39, 42, 0.5);
      }
      .label {
        color: var(--muted);
        font-size: 11px;
        letter-spacing: 0.18em;
        text-transform: uppercase;
      }
      .value {
        margin-top: 10px;
        font-size: 28px;
        font-weight: 700;
        letter-spacing: -0.04em;
      }
      .value.positive { color: var(--positive); }
      .value.negative { color: var(--negative); }
      .section-title {
        margin-bottom: 18px;
        font-size: 22px;
        font-weight: 650;
        letter-spacing: -0.04em;
      }
      .panel {
        padding: 24px;
      }
      .panel + .panel {
        margin-top: 20px;
      }
      .assumptions, .warnings {
        display: grid;
        gap: 12px;
      }
      .assumption-row, .warning-row {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        padding: 14px 16px;
        border-radius: 16px;
        border: 1px solid var(--border);
        background: rgba(24, 24, 27, 0.84);
      }
      .warning-row {
        justify-content: flex-start;
        color: var(--warning);
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 20px;
        font-size: 14px;
      }
      th, td {
        padding: 12px 14px;
        border-bottom: 1px solid var(--border);
        text-align: left;
        vertical-align: top;
      }
      th {
        color: var(--muted);
        font-size: 11px;
        letter-spacing: 0.18em;
        text-transform: uppercase;
      }
      .pill {
        display: inline-flex;
        align-items: center;
        padding: 6px 10px;
        border-radius: 999px;
        border: 1px solid var(--border);
      }
      .pill.buy { color: var(--positive); }
      .pill.sell { color: var(--negative); }
      .muted { color: var(--muted); }
      @media (max-width: 860px) {
        .detail-grid {
          grid-template-columns: 1fr;
        }
        .assumption-row {
          flex-direction: column;
        }
        table, thead, tbody, th, td, tr {
          display: block;
        }
        thead {
          display: none;
        }
        tr {
          margin-bottom: 14px;
          border: 1px solid var(--border);
          border-radius: 18px;
          overflow: hidden;
          background: rgba(24, 24, 27, 0.84);
        }
        td {
          border-bottom: 1px solid var(--border);
        }
        td::before {
          content: attr(data-label);
          display: block;
          margin-bottom: 4px;
          color: var(--muted);
          font-size: 11px;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <section class="hero">
        <span class="eyebrow">Oscar Replay Report</span>
        <h1 style="margin-top: 16px; font-size: 42px; line-height: 1.05; letter-spacing: -0.05em;">${escapeHtml(reportTitle)}</h1>
        <p class="subtle" style="margin-top: 12px;">
          Exported ${escapeHtml(formatDateTime(exportedAt.toISOString()))} from the Backtesting page.
          This report includes the latest replay outcome, assumptions, warnings, and filled executions.
        </p>
        <div class="hero-grid">
          <div class="card">
            <div class="label">Strategy</div>
            <div class="value">${escapeHtml(getStrategyLabel(backtest.strategy))}</div>
          </div>
          <div class="card">
            <div class="label">Replay Window</div>
            <div class="value" style="font-size: 22px;">${escapeHtml(backtest.periodLabel)}</div>
          </div>
          <div class="card">
            <div class="label">Completed</div>
            <div class="value" style="font-size: 22px;">${escapeHtml(formatDateTime(backtest.completedAt))}</div>
          </div>
          <div class="card">
            <div class="label">Filled Executions</div>
            <div class="value">${escapeHtml(String(ledgerTradeLog.length))}</div>
          </div>
        </div>
      </section>

      <section class="metric-grid">
        <div class="card">
          <div class="label">ROI</div>
          <div class="value ${backtest.roiPct > 0 ? 'positive' : backtest.roiPct < 0 ? 'negative' : ''}">${escapeHtml(formatPercent(backtest.roiPct))}</div>
          <p class="subtle" style="margin-top: 10px;">Net return over the replay window.</p>
        </div>
        <div class="card">
          <div class="label">Gain / Loss</div>
          <div class="value ${gainLossUsd >= 0 ? 'positive' : 'negative'}">${escapeHtml(formatSignedCurrency(gainLossUsd))}</div>
          <p class="subtle" style="margin-top: 10px;">${escapeHtml(`${formatCurrency(backtest.startEquityUsd)} to ${formatCurrency(backtest.finalEquityUsd)}`)}</p>
        </div>
        <div class="card">
          <div class="label">Remaining BTC</div>
          <div class="value">${escapeHtml(`${formatBtcAmount(backtest.remainingBtc)} BTC`)}</div>
          <p class="subtle" style="margin-top: 10px;">${escapeHtml(
            backtest.averageEntryPriceUsd != null
              ? `Average price ${formatCurrency(backtest.averageEntryPriceUsd)}`
              : 'No BTC inventory remained at the end of the replay.',
          )}</p>
        </div>
        <div class="card">
          <div class="label">Max Drawdown</div>
          <div class="value negative">${escapeHtml(formatPercent(backtest.maxDrawdownPct, 2, { signed: false }))}</div>
          <p class="subtle" style="margin-top: 10px;">Peak-to-trough equity contraction.</p>
        </div>
        <div class="card">
          <div class="label">Win Rate</div>
          <div class="value">${escapeHtml(formatPercent(backtest.winRatePct, 1, { signed: false }))}</div>
          <p class="subtle" style="margin-top: 10px;">Closed winners over all closed trades.</p>
        </div>
        <div class="card">
          <div class="label">Profit Factor</div>
          <div class="value">${escapeHtml(formatNumber(backtest.profitFactor))}</div>
          <p class="subtle" style="margin-top: 10px;">Gross profit divided by gross loss.</p>
        </div>
        <div class="card">
          <div class="label">Annualized</div>
          <div class="value ${backtest.annualizedPct > 0 ? 'positive' : backtest.annualizedPct < 0 ? 'negative' : ''}">${escapeHtml(formatPercent(backtest.annualizedPct))}</div>
          <p class="subtle" style="margin-top: 10px;">Annualized rate implied by the replay.</p>
        </div>
      </section>

      <section class="detail-grid">
        <div class="panel">
          <h2 class="section-title">Replay Assumptions</h2>
          <div class="assumptions">
            ${reportAssumptions.map((item) => `
              <div class="assumption-row">
                <span class="muted">${escapeHtml(item.label)}</span>
                <strong>${escapeHtml(item.value)}</strong>
              </div>
            `).join('')}
          </div>
        </div>
        <div>
          <div class="panel">
            <h2 class="section-title">Diagnostics</h2>
            ${warnings.length
              ? `<div class="warnings">${warnings.map((warning) => `<div class="warning-row">${escapeHtml(warning)}</div>`).join('')}</div>`
              : '<p class="subtle">No warnings were returned for the latest replay.</p>'}
          </div>
          <div class="panel">
            <h2 class="section-title">Capital Snapshot</h2>
            <div class="assumptions">
              <div class="assumption-row">
                <span class="muted">Starting equity</span>
                <strong>${escapeHtml(formatCurrency(backtest.startEquityUsd))}</strong>
              </div>
              <div class="assumption-row">
                <span class="muted">Final equity</span>
                <strong>${escapeHtml(formatCurrency(backtest.finalEquityUsd))}</strong>
              </div>
              <div class="assumption-row">
                <span class="muted">Remaining BTC</span>
                <strong>${escapeHtml(`${formatBtcAmount(backtest.remainingBtc)} BTC`)}</strong>
              </div>
              <div class="assumption-row">
                <span class="muted">Average price</span>
                <strong>${escapeHtml(
                  backtest.averageEntryPriceUsd != null
                    ? formatCurrency(backtest.averageEntryPriceUsd)
                    : 'Not available',
                )}</strong>
              </div>
              <div class="assumption-row">
                <span class="muted">Trade count</span>
                <strong>${escapeHtml(String(ledgerTradeLog.length))}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="panel" style="margin-top: 24px;">
        <div style="display: flex; justify-content: space-between; gap: 16px; align-items: flex-start;">
          <div>
            <h2 class="section-title" style="margin-bottom: 8px;">Filled Executions</h2>
            <p class="subtle">${escapeHtml(
              showPairedPnl
                ? 'FIFO PnL reflects inventory accounting. Grid PnL reflects completed buy-to-sell rung pairs.'
                : backtest.strategy === 'rebalance'
                  ? 'The ledger below includes the opening allocation followed by each rebalance fill during the replay.'
                : 'Every filled execution returned in the latest backtest ledger.',
            )}</p>
          </div>
          <span class="eyebrow">${escapeHtml(`${ledgerTradeLog.length} rows`)}</span>
        </div>
        ${ledgerTradeLog.length
          ? `<table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Side</th>
                  <th>Level</th>
                  <th>Executed</th>
                  <th>Amount</th>
                  <th>Notional</th>
                  <th>${escapeHtml(showPairedPnl ? 'FIFO PnL' : 'PnL')}</th>
                  ${showPairedPnl ? '<th>Grid PnL</th>' : ''}
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                ${ledgerTradeLog.map((trade) => `
                  <tr>
                    <td data-label="Time">${escapeHtml(formatDateTime(trade.timestamp))}</td>
                    <td data-label="Side"><span class="pill ${trade.side === 'buy' ? 'buy' : 'sell'}">${escapeHtml(trade.side)}</span></td>
                    <td data-label="Level">${escapeHtml(formatCurrency(trade.level))}</td>
                    <td data-label="Executed">${escapeHtml(formatCurrency(trade.execution_price))}</td>
                    <td data-label="Amount">${escapeHtml(formatNumber(trade.amount, 6))}</td>
                    <td data-label="Notional">${escapeHtml(formatCurrency(trade.notional_usd))}</td>
                    <td data-label="${escapeHtml(showPairedPnl ? 'FIFO PnL' : 'PnL')}">${escapeHtml(trade.realized_pnl_usd == null ? 'Open leg' : formatCurrency(trade.realized_pnl_usd))}</td>
                    ${showPairedPnl ? `<td data-label="Grid PnL">${escapeHtml(formatPairedPnlCell(trade))}</td>` : ''}
                    <td data-label="Reason">${escapeHtml(trade.reason)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>`
          : '<p class="subtle" style="margin-top: 20px;">No filled executions were returned for this replay.</p>'}
      </section>
    </main>
  </body>
</html>`

    const filename = [
      'backtest-report',
      slugifyFilePart(backtest.strategy),
      slugifyFilePart(backtest.completedAt.slice(0, 10)),
    ]
      .filter(Boolean)
      .join('-')

    downloadTextFile(`${filename}.html`, reportHtml, 'text/html')
    setFormError(undefined)
    setSuccessNote('Backtest report downloaded with the latest trade results and filled executions.')
  }

  return (
    <ProtectedShell
      activeNavId="backtest"
      viewer={viewer.user!}
      header={({ openMenu }) => (
        <>
          <div className="flex items-center gap-4">
            <ProtectedMenuButton onClick={openMenu} />
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">Replay Lab</p>
              <h1 className="text-lg font-medium tracking-tight text-zinc-100">Backtesting</h1>
            </div>
          </div>
          <button
            className="inline-flex items-center gap-2 rounded-full border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
            type="button"
            onClick={() => {
              void handleRefresh()
            }}
          >
            <Icon icon="solar:refresh-linear" width={16} height={16} />
            Refresh state
          </button>
        </>
      )}
      contentClassName="space-y-6"
    >
      <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div
          className={cx(
            'overflow-hidden rounded-[28px] border p-7',
            isLightTheme
              ? 'border-amber-300/40 shadow-[0_24px_60px_rgba(180,83,9,0.10)]'
              : 'border-amber-400/20 shadow-[0_30px_80px_rgba(0,0,0,0.35)]',
          )}
          style={{
            backgroundImage: isLightTheme
              ? 'linear-gradient(135deg, rgba(251, 191, 36, 0.18), rgba(255, 251, 235, 0.96) 42%, rgba(245, 245, 244, 0.98) 100%)'
              : 'linear-gradient(135deg, rgba(245, 158, 11, 0.16), rgba(217, 119, 6, 0.04) 45%, rgba(9, 9, 11, 0.9) 80%)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cx(
                'rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em]',
                isLightTheme
                  ? 'border border-amber-500/30 bg-amber-100/90 text-amber-900'
                  : 'border border-amber-300/25 bg-amber-400/10 text-amber-200',
              )}
            >
              Historical Replay
            </span>
            <span
              className={cx(
                'rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.24em]',
                isLightTheme
                  ? 'border border-stone-300 bg-white/80 text-stone-600'
                  : 'border border-zinc-700 bg-zinc-950/50 text-zinc-400',
              )}
            >
              {strategyCopy.badge}
            </span>
          </div>
          <h2
            className={cx(
              'mt-4 max-w-2xl text-4xl font-semibold tracking-tight',
              isLightTheme ? 'text-stone-950' : 'text-zinc-50',
            )}
          >
            {strategyCopy.title}
          </h2>
          <p className={cx('mt-4 max-w-2xl text-sm leading-7', isLightTheme ? 'text-stone-600' : 'text-zinc-300/80')}>
            {strategyCopy.description}
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <MetricCard
              label="ROI"
              value={formatPercent(backtest?.roiPct)}
              accent={resultAccent}
              detail="Net return over the selected replay window."
              icon="solar:chart-square-linear"
            />
            <MetricCard
              label="Max Drawdown"
              value={formatPercent(backtest?.maxDrawdownPct, 2, { signed: false })}
              accent="negative"
              detail="Peak-to-trough equity contraction."
              icon="solar:graph-down-linear"
            />
            <MetricCard
              label="Trades"
              value={numberFormatter.format(backtest?.trades ?? 0)}
              detail={strategyCopy.tradesDetail}
              icon="solar:transfer-horizontal-linear"
            />
          </div>
        </div>

        <div className="rounded-[28px] border border-zinc-800/70 bg-zinc-950/80 p-6 shadow-[0_20px_60px_rgba(0,0,0,0.35)]">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">Run Control</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100">
                {strategyCopy.controlTitle}
              </h2>
            </div>
            <div className="flex items-center gap-3 self-start">
              <div className="rounded-full border border-zinc-800 bg-zinc-900/80 px-4 py-2 shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-zinc-300">AI Pilot</span>
                  <button
                    aria-checked={isAiPilotEnabled}
                    aria-label="Toggle AI Pilot"
                    className={cx(
                      'relative inline-flex h-6 w-11 rounded-full transition-colors focus:outline-none',
                      isAiPilotEnabled ? 'bg-amber-300' : 'bg-zinc-800',
                    )}
                    role="switch"
                    type="button"
                    onClick={() => {
                      setFormError(undefined)
                      setSuccessNote(undefined)
                      setAiDraftError(undefined)
                      setIsAiPilotEnabled((current) => !current)
                    }}
                  >
                    <span
                      className={cx(
                        'absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all',
                        isAiPilotEnabled ? 'left-[22px]' : 'left-0.5',
                      )}
                    />
                  </button>
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-amber-300/20 bg-amber-400/10 text-amber-200">
                <Icon
                  icon={isAiPilotEnabled ? 'solar:stars-line-duotone' : 'solar:sliders-minimalistic-linear'}
                  width={20}
                  height={20}
                />
              </div>
            </div>
          </div>

          <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
            <div className="grid gap-3 sm:grid-cols-2">
              {([
                ['grid', 'Grid', 'solar:widget-4-linear'],
                ['rebalance', 'Rebalance', 'solar:refresh-circle-linear'],
                ['infinity-grid', 'Infinity Grid', 'solar:maximize-square-linear'],
              ] as const).map(([key, label, icon]) => (
                (() => {
                  const comparisonItem = strategyComparison?.strategies.find((item) => item.strategy === key)
                  const isRecommended = comparisonItem?.recommended ?? false

                  return (
                    <button
                      key={key}
                      type="button"
                      className={cx(
                        'flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition',
                        selectedStrategy === key
                          ? 'border-amber-300/35 bg-amber-400/10 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200',
                      )}
                      onClick={() => {
                        aiDraftRequestRef.current += 1
                        setAiDraft(undefined)
                        setAiDraftError(undefined)
                        setFormError(undefined)
                        setSuccessNote(undefined)
                        setSelectedStrategy(key)
                      }}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-medium">{label}</p>
                          {isAiPilotEnabled && isRecommended ? (
                            <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-200">
                              Recommended
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          {comparisonItem?.summary
                            ?? (key === 'grid'
                              ? 'Range-based ladder replay'
                              : key === 'rebalance'
                                ? 'Allocation drift replay'
                                : 'Two-sided geometric ladder replay')}
                        </p>
                      </div>
                      <Icon icon={icon} width={18} height={18} />
                    </button>
                  )
                })()
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Initial capital (USD)">
                <input
                  inputMode="decimal"
                  value={capitalUsd}
                  onChange={(event) => setCapitalUsd(event.target.value)}
                  placeholder="250"
                />
              </Field>
              <Field label="Start date">
                <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
              </Field>
              <Field label="End date">
                <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
              </Field>
              <Field label="Fee rate">
                <input
                  inputMode="decimal"
                  value={feeRate}
                  onChange={(event) => setFeeRate(event.target.value)}
                  placeholder="0.001"
                />
              </Field>
              <Field label="Slippage rate">
                <input
                  inputMode="decimal"
                  value={slippageRate}
                  onChange={(event) => setSlippageRate(event.target.value)}
                  placeholder="0.0005"
                />
              </Field>
              {!isAiPilotEnabled && selectedStrategy === 'grid' ? (
                <>
                  <Field label="Grid count">
                    <input
                      inputMode="numeric"
                      value={gridCount}
                      onChange={(event) => setGridCount(event.target.value)}
                      placeholder="6"
                    />
                  </Field>
                  <Field label="Lower price">
                    <input
                      inputMode="decimal"
                      value={lowerPrice}
                      onChange={(event) => setLowerPrice(event.target.value)}
                      placeholder="98000"
                    />
                  </Field>
                  <Field label="Upper price">
                    <input
                      inputMode="decimal"
                      value={upperPrice}
                      onChange={(event) => setUpperPrice(event.target.value)}
                      placeholder="112000"
                    />
                  </Field>
                  <Field label="Spacing pct">
                    <input
                      inputMode="decimal"
                      value={spacingPct}
                      onChange={(event) => setSpacingPct(event.target.value)}
                      placeholder="2"
                    />
                  </Field>
                  <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/70 p-4">
                    <label className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-zinc-100">Stop when upper price is hit</p>
                        <p className="mt-1 text-xs leading-5 text-zinc-500">
                          End the backtest as soon as price touches the configured upper range.
                        </p>
                      </div>
                      <input
                        aria-label="Stop when upper price is hit"
                        checked={stopAtUpperEnabled}
                        className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-950 text-amber-400 focus:ring-amber-400"
                        type="checkbox"
                        onChange={(event) => setStopAtUpperEnabled(event.target.checked)}
                      />
                    </label>
                  </div>
                  <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/70 p-4">
                    <label className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-zinc-100">Stop-loss protection</p>
                        <p className="mt-1 text-xs leading-5 text-zinc-500">
                          Liquidate remaining BTC if price breaches the configured threshold.
                        </p>
                      </div>
                      <input
                        aria-label="Enable stop-loss protection"
                        checked={stopLossEnabled}
                        className="mt-1 h-4 w-4 rounded border-zinc-700 bg-zinc-950 text-amber-400 focus:ring-amber-400"
                        type="checkbox"
                        onChange={(event) => setStopLossEnabled(event.target.checked)}
                      />
                    </label>
                    <div className="mt-4">
                      <Field label="Stop-loss pct">
                        <input
                          disabled={!stopLossEnabled}
                          inputMode="decimal"
                          value={stopLossPct}
                          onChange={(event) => setStopLossPct(event.target.value)}
                          placeholder="8"
                        />
                      </Field>
                    </div>
                  </div>
                </>
              ) : !isAiPilotEnabled && selectedStrategy === 'rebalance' ? (
                <>
                  <Field label="Target BTC allocation (%)">
                    <input
                      inputMode="decimal"
                      value={targetBtcRatio}
                      onChange={(event) => setTargetBtcRatio(event.target.value)}
                      placeholder="50"
                    />
                  </Field>
                  <Field label="Drift threshold (%)">
                    <input
                      inputMode="decimal"
                      value={rebalanceThresholdPct}
                      onChange={(event) => setRebalanceThresholdPct(event.target.value)}
                      placeholder="5"
                    />
                  </Field>
                  <Field label="Check interval (minutes)">
                    <input
                      inputMode="numeric"
                      value={intervalMinutes}
                      onChange={(event) => setIntervalMinutes(event.target.value)}
                      placeholder="60"
                    />
                  </Field>
                </>
              ) : !isAiPilotEnabled ? (
                <>
                  <Field label="Reference price">
                    <input
                      inputMode="decimal"
                      value={infinityReferencePrice}
                      onChange={(event) => setInfinityReferencePrice(event.target.value)}
                      placeholder="102000"
                    />
                  </Field>
                  <Field label="Spacing pct">
                    <input
                      inputMode="decimal"
                      value={infinitySpacingPct}
                      onChange={(event) => setInfinitySpacingPct(event.target.value)}
                      placeholder="1.5"
                    />
                  </Field>
                  <Field label="Order size (USD)">
                    <input
                      inputMode="decimal"
                      value={infinityOrderSizeUsd}
                      onChange={(event) => setInfinityOrderSizeUsd(event.target.value)}
                      placeholder="100"
                    />
                  </Field>
                  <Field label="Levels per side">
                    <input
                      inputMode="numeric"
                      value={infinityLevelsPerSide}
                      onChange={(event) => setInfinityLevelsPerSide(event.target.value)}
                      placeholder="6"
                    />
                  </Field>
                </>
              ) : null}
            </div>

            {isAiPilotEnabled ? (
              <div className="flex flex-col gap-5">
                <div className="relative overflow-hidden rounded-[1.5rem] border border-amber-300/15 bg-[linear-gradient(135deg,rgba(245,158,11,0.16),rgba(217,119,6,0.05)_40%,rgba(9,9,11,0.94)_88%)] p-5 sm:p-6">
                  <div className="absolute left-0 right-0 top-0 h-px bg-gradient-to-r from-white/0 via-white/30 to-white/0" />
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-medium uppercase tracking-[0.28em] text-amber-200">
                          AI Pilot
                        </p>
                        {recCacheStatus ? (
                          <span className={cx(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide',
                            recCacheStatus.is_llm_generated && recCacheStatus.is_fresh
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : 'border-zinc-600/50 bg-zinc-800/50 text-zinc-400',
                          )}>
                            <span className={cx(
                              'h-1.5 w-1.5 rounded-full',
                              recCacheStatus.is_llm_generated && recCacheStatus.is_fresh ? 'bg-emerald-400' : 'bg-zinc-500',
                            )} />
                            {recCacheStatus.is_llm_generated
                              ? recCacheStatus.is_fresh ? 'LLM · Fresh' : 'LLM · Stale'
                              : 'Rule-based'}
                          </span>
                        ) : null}
                        {recCacheStatus?.generated_at ? (
                          <span className="text-[10px] text-zinc-500">
                            Generated {new Date(recCacheStatus.generated_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                          </span>
                        ) : null}
                        {isComparingStrategies ? (
                          <span className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                            Syncing strategy map...
                          </span>
                        ) : null}
                      </div>
                      <h4 className="mt-3 text-xl font-medium tracking-tight text-zinc-100 sm:text-2xl">
                        {Number.isFinite(parsedCapitalUsd) && parsedCapitalUsd > 0
                          ? aiDraft?.headline ?? 'Preparing the managed replay setup...'
                          : 'Enter initial capital and AI Pilot will draft the replay.'}
                      </h4>
                      <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-300/80">
                        {Number.isFinite(parsedCapitalUsd) && parsedCapitalUsd > 0
                          ? aiDraft?.rationale
                            ?? selectedStrategyComparison?.summary
                            ?? 'The analyst engine is reading the current BTC regime and preparing a replay-ready setup.'
                          : 'This mode uses the same recommendation engine as bot launch to pick the market-aware strategy and fill in the replay parameters.'}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-zinc-950/70 text-amber-200">
                        {isAiDraftLoading ? (
                          <Icon icon="solar:refresh-line-duotone" width={18} height={18} className="animate-spin" />
                        ) : (
                          <Icon icon="solar:stars-line-duotone" width={18} height={18} />
                        )}
                      </div>
                      <button
                        className="flex items-center gap-1 rounded-full border border-zinc-700/60 bg-zinc-900/80 px-2.5 py-1 text-[10px] font-medium text-zinc-400 transition-colors hover:border-zinc-600 hover:text-zinc-200"
                        title="Refresh AI recommendations"
                        type="button"
                        onClick={async () => {
                          setIsRefreshingRec(true)
                          setAiDraft(undefined)
                          setAiDraftError(undefined)
                          try {
                            const comparison = await getStrategyComparison({
                              // @ts-ignore
                              data: {
                                startAt: aiPilotStartAt,
                                endAt: aiPilotEndAt,
                              },
                            }).catch(() => undefined)
                            if (comparison) {
                              setStrategyComparison(comparison)
                              setSelectedStrategy(comparison.recommendation)
                            }
                            setRecCacheStatus(null)
                            setAiDraftRefreshKey((current) => current + 1)
                          } catch (error) {
                            setAiDraftError(
                              error instanceof Error
                                ? error.message
                                : 'Unable to refresh AI recommendations right now.',
                            )
                          } finally {
                            setIsRefreshingRec(false)
                          }
                        }}
                      >
                        <Icon icon="solar:refresh-line-duotone" width={10} height={10} className={isRefreshingRec ? 'animate-spin' : ''} />
                        Refresh
                      </button>
                    </div>
                  </div>

                  {strategyComparison && strategyComparison.recommendation !== selectedStrategy ? (
                    <div className="mt-5 rounded-[1rem] border border-amber-300/15 bg-zinc-950/45 px-4 py-3 text-sm text-zinc-300">
                      AI currently prefers <span className="font-medium text-zinc-100">{getStrategyLabel(strategyComparison.recommendation)}</span> for the live regime, but it will still draft a {getStrategyLabel(selectedStrategy)} replay if you want to test that path instead.
                    </div>
                  ) : null}

                  {aiDraft ? (
                    <>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {aiDraft.highlights.map((highlight) => (
                          <span
                            className="rounded-full border border-white/10 bg-zinc-950/60 px-3 py-1.5 text-xs text-zinc-300"
                            key={highlight}
                          >
                            {highlight}
                          </span>
                        ))}
                      </div>
                      <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        {aiDraftMetrics.map((item) => (
                          <div
                            className="rounded-[1rem] border border-zinc-800/70 bg-zinc-950/60 px-4 py-3"
                            key={item.label}
                          >
                            <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                              {item.label}
                            </p>
                            <p className="mt-2 text-sm font-medium text-zinc-100">{item.value}</p>
                          </div>
                        ))}
                      </div>
                      <div className="mt-5 rounded-[1rem] border border-zinc-800/70 bg-zinc-950/50 px-4 py-3 text-sm text-zinc-400">
                        <p className="font-medium text-zinc-100">Generated replay configuration</p>
                        <p className="mt-2 leading-6">{aiDraft.configSummary}</p>
                        <p className="mt-2 text-xs text-zinc-500">
                          Switch AI Pilot off if you want to tweak any of these strategy-specific values manually before running the replay.
                        </p>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div
              className={cx(
                'grid gap-3 rounded-[24px] border p-4 sm:grid-cols-3',
                isLightTheme
                  ? 'border-amber-300/40 bg-white/80'
                  : 'border-zinc-800/80 bg-zinc-900/65',
              )}
            >
              {selectedStrategy === 'grid' ? (
                <>
                  <DerivedMetric
                    label="Working Capital"
                    value={deployableCapitalUsd > 0 ? formatCurrency(deployableCapitalUsd) : '--'}
                    detail="Backtests deploy 90% of your capital into the grid ladder."
                    isLightTheme={isLightTheme}
                  />
                  <DerivedMetric
                    label="Levels In Range"
                    value={previewLevels.length ? numberFormatter.format(previewLevels.length) : '--'}
                    detail="Spacing, range, and grid count determine how many levels actually fit."
                    isLightTheme={isLightTheme}
                  />
                  <DerivedMetric
                    label="Est. Budget Per Level"
                    value={estimatedLevelBudgetUsd > 0 ? formatCurrency(estimatedLevelBudgetUsd) : '--'}
                    detail="Approximate capital allocated to each tradable gap between levels."
                    isLightTheme={isLightTheme}
                  />
                </>
              ) : selectedStrategy === 'rebalance' ? (
                <>
                  <DerivedMetric
                    label="Target BTC Value"
                    value={targetAllocationUsd > 0 ? formatCurrency(targetAllocationUsd) : '--'}
                    detail="The portfolio value the runner will try to keep in BTC."
                    isLightTheme={isLightTheme}
                  />
                  <DerivedMetric
                    label="Target BTC Size"
                    value={targetAllocationBtc > 0 ? formatNumber(targetAllocationBtc, 6) : '--'}
                    detail="Approximate BTC held at the current market reference price."
                    isLightTheme={isLightTheme}
                  />
                  <DerivedMetric
                    label="Rebalance Cadence"
                    value={Number.isInteger(parsedIntervalMinutes) ? `${parsedIntervalMinutes} min` : '--'}
                    detail={`Trades trigger only when drift exceeds ${Number.isFinite(parsedThresholdPct) ? formatPercent(parsedThresholdPct, 1) : '--'}.`}
                    isLightTheme={isLightTheme}
                  />
                </>
              ) : (
                <>
                  <DerivedMetric
                    label="Live Entry Bands"
                    value={infinityPreviewLevels.length ? String(infinityPreviewLevels.length) : '--'}
                    detail="Pending grid levels armed on one side of the market at any one time."
                    isLightTheme={isLightTheme}
                  />
                  <DerivedMetric
                    label="Configured Order Size"
                    value={Number.isFinite(parsedInfinityOrderSize) ? formatCurrency(parsedInfinityOrderSize) : '--'}
                    detail="Each grid crossing uses the same approximate notional size."
                    isLightTheme={isLightTheme}
                  />
                  <DerivedMetric
                    label="Reference Ladder"
                    value={Number.isFinite(parsedInfinityReference) ? formatCurrency(parsedInfinityReference) : '--'}
                    detail="The geometric grid is aligned around this base price, then extended above and below."
                    isLightTheme={isLightTheme}
                  />
                </>
              )}
            </div>

            {aiDraftError ? (
              <div className="rounded-2xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {aiDraftError}
              </div>
            ) : null}

            {formError ? (
              <div className="rounded-2xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {formError}
              </div>
            ) : null}

            {successNote ? (
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                {successNote}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <button
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-300 px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isRunning || (isAiPilotEnabled && (isAiDraftLoading || !aiDraft))}
                type="submit"
              >
                <Icon
                  icon={isRunning ? 'solar:refresh-bold-duotone' : 'solar:play-circle-bold-duotone'}
                  width={18}
                  height={18}
                />
                {isRunning ? 'Running backtest...' : 'Run backtest'}
              </button>
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500">
                {isAiPilotEnabled
                  ? 'AI Pilot keeps the replay inputs synced to the current capital and selected strategy.'
                  : 'Manual mode is on. The replay uses exactly the values shown in the form.'}
              </p>
            </div>
          </form>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="rounded-[28px] border border-zinc-800/70 bg-zinc-950/70 p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">Performance Strip</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100">
                  BTC history with execution overlay
                </h2>
              </div>
              <div className="rounded-full border border-zinc-800 bg-zinc-900/80 px-3 py-1 text-xs uppercase tracking-[0.18em] text-zinc-400">
                {backtest?.periodLabel ?? 'No run yet'}
              </div>
          </div>

          {backtest ? (
            <>
              <div
                className={cx(
                  'mt-6 rounded-[24px] border p-5',
                  isLightTheme ? 'border-amber-200/80' : 'border-zinc-800/80',
                )}
                style={{
                  backgroundImage: isLightTheme
                    ? 'radial-gradient(circle at top, rgba(251, 191, 36, 0.16), transparent 58%), linear-gradient(180deg, rgba(255, 251, 235, 0.98), rgba(250, 250, 249, 0.96))'
                    : 'radial-gradient(circle at top, rgba(245, 158, 11, 0.12), transparent 55%), linear-gradient(180deg, rgba(24, 24, 27, 0.95), rgba(9, 9, 11, 0.98))',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-zinc-400">BTC price path and fills</p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight text-zinc-100">
                      {priceWindow ? formatCurrency(priceWindow.end) : formatCurrency(backtest.finalEquityUsd)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-xs uppercase tracking-[0.16em] text-amber-100">
                      <span className="h-2 w-2 rounded-full bg-amber-300" />
                      BTC Price
                    </span>
                    <span className="inline-flex items-center gap-2 rounded-full border border-sky-400/20 bg-sky-400/10 px-3 py-1 text-xs uppercase tracking-[0.16em] text-sky-100">
                      <span className="h-2 w-2 rounded-full bg-sky-300" />
                      Equity
                    </span>
                    <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-xs uppercase tracking-[0.16em] text-emerald-200">
                      <span className="h-2 w-2 rounded-full bg-emerald-300" />
                      {ledgerBuyTradeCount} buys
                    </span>
                    <span className="inline-flex items-center gap-2 rounded-full border border-rose-400/20 bg-rose-500/10 px-3 py-1 text-xs uppercase tracking-[0.16em] text-rose-200">
                      <span className="h-2 w-2 rounded-full bg-rose-300" />
                      {ledgerSellTradeCount} sells
                    </span>
                  </div>
                </div>

                {priceWindow ? (
                  <div className="mt-4 grid gap-3 md:grid-cols-3">
                    <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/45 px-4 py-3">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-500">Window Open</p>
                      <p className="mt-2 text-sm font-medium text-zinc-100">{formatCurrency(priceWindow.start)}</p>
                    </div>
                    <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/45 px-4 py-3">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-500">Window Close</p>
                      <p className="mt-2 text-sm font-medium text-zinc-100">{formatCurrency(priceWindow.end)}</p>
                    </div>
                    <div className="rounded-2xl border border-zinc-800/70 bg-zinc-950/45 px-4 py-3">
                      <p className="text-[11px] uppercase tracking-[0.2em] text-zinc-500">Capital Finish</p>
                      <p className="mt-2 text-sm font-medium text-zinc-100">{formatCurrency(backtest.finalEquityUsd)}</p>
                    </div>
                  </div>
                ) : null}

                <div className="mt-6 overflow-hidden rounded-2xl border border-zinc-800/70 bg-zinc-950/70 p-4">
                  <Suspense
                    fallback={
                      <div className="flex h-72 items-center justify-center text-sm text-zinc-500">
                        Loading chart...
                      </div>
                    }
                  >
                    <BacktestEquityChart
                      baselineEquity={backtest.startEquityUsd}
                      className="h-72"
                      data={equityChartData}
                      isLightTheme={isLightTheme}
                      priceData={priceChartData}
                      tradeMarkers={tradeMarkers}
                    />
                  </Suspense>
                </div>
              </div>

              <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  label="Profit Factor"
                  value={formatNumber(backtest.profitFactor)}
                  detail="Gross profit divided by gross loss."
                  icon="solar:chart-linear"
                />
                <MetricCard
                  label="Win Rate"
                  value={formatPercent(backtest.winRatePct, 1, { signed: false })}
                  detail="Closed winners over all closed trades."
                  icon="solar:medal-ribbon-star-linear"
                />
                <MetricCard
                  label="Gain / Loss"
                  value={formatSignedCurrency(gainLossUsd)}
                  accent={gainLossUsd >= 0 ? 'positive' : 'negative'}
                  detail={`${formatCurrency(backtest.startEquityUsd)} to ${formatCurrency(backtest.finalEquityUsd)} (${formatPercent(backtest.roiPct)})`}
                  icon="solar:chart-2-linear"
                />
                <MetricCard
                  label="Remaining BTC"
                  value={`${formatBtcAmount(backtest.remainingBtc)} BTC`}
                  detail={
                    backtest.averageEntryPriceUsd != null
                      ? `Average price ${formatCurrency(backtest.averageEntryPriceUsd)}`
                      : 'No BTC inventory remained after the replay.'
                  }
                  icon="solar:bitcoin-circle-linear"
                />
                <MetricCard
                  label="Completed"
                  value={formatDateTime(backtest.completedAt)}
                  detail="Latest successful backend execution timestamp."
                  icon="solar:clock-circle-linear"
                />
              </div>
            </>
          ) : (
            <EmptyState
              icon="solar:chart-square-linear"
              title="No backtest run yet"
              body="Run the first grid replay from the control panel to populate performance metrics, trade fills, and assumptions."
            />
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-[28px] border border-zinc-800/70 bg-zinc-950/70 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">Assumptions</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100">
              Backend replay settings
            </h2>
            <div className="mt-5 space-y-3">
              {reportAssumptions.map((item) => (
                <AssumptionRow key={item.label} label={item.label} value={item.value} />
              ))}
            </div>
          </div>

          <div className="rounded-[28px] border border-zinc-800/70 bg-zinc-950/70 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">Diagnostics</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100">
              Warning surface
            </h2>
            {backtest?.warnings?.length ? (
              <div className="mt-5 space-y-3">
                {backtest.warnings.map((warning) => (
                  <div
                    key={warning}
                    className="rounded-2xl border border-amber-500/20 bg-amber-400/10 px-4 py-3 text-sm leading-6 text-amber-100"
                  >
                    {warning}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-5 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 px-4 py-4 text-sm leading-6 text-zinc-400">
                {backtest
                  ? 'No warnings were returned for the latest replay.'
                  : 'Warnings from the backend backtest runner will appear here.'}
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-[28px] border border-zinc-800/70 bg-zinc-950/70 p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-zinc-500">Trade Ledger</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100">
              {reportStrategy === 'grid'
                ? 'Filled grid executions'
                : reportStrategy === 'rebalance'
                  ? 'Filled rebalance executions'
                  : 'Filled infinity grid executions'}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <button
              className="inline-flex items-center gap-2 rounded-full border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!backtest}
              type="button"
              onClick={handleExportReport}
            >
              <Icon icon="solar:document-download-linear" width={16} height={16} />
              Export report
            </button>
            <div className="rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1 text-xs uppercase tracking-[0.18em] text-zinc-400">
              {ledgerTradeLog.length} rows
            </div>
          </div>
        </div>

        {ledgerTradeLog.length ? (
          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full border-separate border-spacing-y-2 text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-[0.18em] text-zinc-500">
                  <th className="px-4 py-2">Time</th>
                  <th className="px-4 py-2">Side</th>
                  <th className="px-4 py-2">Level</th>
                  <th className="px-4 py-2">Executed</th>
                  <th className="px-4 py-2">Amount</th>
                  <th className="px-4 py-2">Notional</th>
                  <th className="px-4 py-2">{showPairedPnl ? 'FIFO PnL' : 'PnL'}</th>
                  {showPairedPnl ? <th className="px-4 py-2">Grid PnL</th> : null}
                  <th className="px-4 py-2">Reason</th>
                </tr>
              </thead>
              <tbody>
                {ledgerTradeLog.map((trade) => (
                  <tr key={`${trade.timestamp}-${trade.side}-${trade.level}`} className="rounded-2xl bg-zinc-900/60">
                    <td className="rounded-l-2xl px-4 py-3 text-zinc-300">{formatDateTime(trade.timestamp)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cx(
                          'inline-flex rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em]',
                          trade.side === 'buy'
                            ? 'border-emerald-400/35 bg-emerald-500/18 text-emerald-600'
                            : 'border-rose-400/35 bg-rose-500/14 text-rose-500',
                        )}
                      >
                        {trade.side}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-200">{formatCurrency(trade.level)}</td>
                    <td className="px-4 py-3 text-zinc-200">{formatCurrency(trade.execution_price)}</td>
                    <td className="px-4 py-3 text-zinc-300">{formatNumber(trade.amount, 6)}</td>
                    <td className="px-4 py-3 text-zinc-200">{formatCurrency(trade.notional_usd)}</td>
                    <td
                      className={cx(
                        'px-4 py-3',
                        (trade.realized_pnl_usd ?? 0) > 0
                          ? 'text-emerald-300'
                          : (trade.realized_pnl_usd ?? 0) < 0
                            ? 'text-rose-300'
                            : 'text-zinc-500',
                      )}
                    >
                      {trade.realized_pnl_usd == null ? 'Open leg' : formatCurrency(trade.realized_pnl_usd)}
                    </td>
                    {showPairedPnl ? (
                      <td className={cx('px-4 py-3', pairedPnlTone(trade))}>{formatPairedPnlCell(trade)}</td>
                    ) : null}
                    <td className="rounded-r-2xl px-4 py-3 text-zinc-400">{trade.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon="solar:document-text-linear"
            title="No trade fills yet"
            body="Filled buys and sells from the latest backtest will appear here once the backend returns a trade log."
          />
        )}
      </section>
    </ProtectedShell>
  )
}

function Field({
  children,
  label,
}: {
  children: React.ReactNode
  label: string
}) {
  const { effectiveTheme } = useTheme()
  const isLightTheme = effectiveTheme === 'light'

  return (
    <label className="block">
      <span className="mb-2 block text-xs font-medium uppercase tracking-[0.18em] text-zinc-500">
        {label}
      </span>
      <div
        className={cx(
          'rounded-2xl border px-4 py-3 text-sm [&_input]:w-full [&_input]:border-none [&_input]:bg-transparent [&_input]:text-sm [&_input]:outline-none [&_input:disabled]:cursor-not-allowed',
          isLightTheme
            ? 'border-stone-300/80 bg-stone-50/90 text-stone-900 [&_input]:text-stone-900 [&_input]:placeholder:text-stone-400 [&_input:disabled]:text-stone-400'
            : 'border-zinc-800/80 bg-zinc-900/70 text-zinc-100 [&_input]:text-zinc-100 [&_input]:placeholder:text-zinc-600 [&_input:disabled]:text-zinc-600',
        )}
      >
        {children}
      </div>
    </label>
  )
}

function AssumptionRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 px-4 py-3">
      <span className="text-sm text-zinc-400">{label}</span>
      <strong className="text-sm font-medium text-zinc-100">{value}</strong>
    </div>
  )
}

function DerivedMetric({
  label,
  value,
  detail,
  isLightTheme,
}: {
  label: string
  value: string
  detail: string
  isLightTheme: boolean
}) {
  return (
    <div
      className={cx(
        'rounded-2xl border px-4 py-4',
        isLightTheme ? 'border-stone-200/80 bg-stone-50/85' : 'border-zinc-800/70 bg-zinc-950/60',
      )}
    >
      <p className={cx('text-[11px] uppercase tracking-[0.2em]', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
        {label}
      </p>
      <p className={cx('mt-2 text-2xl font-semibold tracking-tight', isLightTheme ? 'text-stone-950' : 'text-zinc-50')}>
        {value}
      </p>
      <p className={cx('mt-2 text-xs leading-5', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>{detail}</p>
    </div>
  )
}

function EmptyState({
  icon,
  title,
  body,
}: {
  icon: string
  title: string
  body: string
}) {
  return (
    <div className="mt-6 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-14 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-500">
        <Icon icon={icon} width={24} height={24} />
      </div>
      <h3 className="mt-5 text-2xl font-medium tracking-tight text-zinc-100">{title}</h3>
      <p className="mt-3 text-sm leading-6 text-zinc-500">{body}</p>
    </div>
  )
}
