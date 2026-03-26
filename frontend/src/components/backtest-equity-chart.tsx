import { useId, useMemo } from 'react'
import {
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const shortCurrencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
})

const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

const shortDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
})

const shortTimeFormatter = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
})

export type BacktestEquityPoint = {
  label: string
  timestamp?: string
  equity: number
  realizedPnl?: number | null
  side?: 'buy' | 'sell'
}

export type BacktestPricePoint = {
  timestamp: string
  price: number
}

export type BacktestTradeMarker = {
  timestamp: string
  side: 'buy' | 'sell'
  executionPrice: number
  realizedPnl?: number | null
  level?: number
}

type CombinedPoint = {
  label: string
  timestamp?: string
  timestampMs: number
  equity?: number
  price?: number
  buyMarkerPrice?: number | null
  sellMarkerPrice?: number | null
}

function formatCurrency(value?: number) {
  return currencyFormatter.format(value ?? 0)
}

function formatShortCurrency(value?: number) {
  return shortCurrencyFormatter.format(value ?? 0)
}

function formatDateTime(value?: string) {
  if (!value) return 'Not available'
  return dateTimeFormatter.format(new Date(value))
}

function formatDeltaCurrency(value: number) {
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${currencyFormatter.format(Math.abs(value))}`
}

function formatTimeTick(value: number, spanMs: number) {
  const date = new Date(value)
  if (spanMs <= 36 * 60 * 60 * 1000) {
    return shortTimeFormatter.format(date)
  }
  return shortDateFormatter.format(date)
}

function EquityTooltip({
  active,
  payload,
  isLightTheme,
}: {
  active?: boolean
  payload?: Array<{ payload: BacktestEquityPoint; value?: number }>
  isLightTheme: boolean
}) {
  if (!active || !payload?.length) return null

  const point = payload[0]?.payload
  if (!point) return null

  return (
    <div
      className={cx(
        'min-w-44 rounded-2xl border px-3 py-2 shadow-xl backdrop-blur-sm',
        isLightTheme
          ? 'border-stone-200 bg-white/95 text-stone-700'
          : 'border-zinc-800 bg-zinc-950/95 text-zinc-300',
      )}
    >
      <p className={cx('text-xs uppercase tracking-[0.18em]', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
        {point.label}
      </p>
      <p className={cx('mt-2 text-lg font-semibold', isLightTheme ? 'text-stone-950' : 'text-zinc-100')}>
        {formatCurrency(point.equity)}
      </p>
      {point.timestamp ? (
        <p className={cx('mt-1 text-xs', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
          {formatDateTime(point.timestamp)}
        </p>
      ) : null}
      {point.realizedPnl != null ? (
        <p
          className={cx(
            'mt-2 text-xs font-medium',
            point.realizedPnl > 0
              ? 'text-emerald-400'
              : point.realizedPnl < 0
                ? 'text-rose-400'
                : isLightTheme
                  ? 'text-stone-500'
                  : 'text-zinc-500',
          )}
        >
          Realized PnL {point.realizedPnl > 0 ? '+' : ''}
          {formatCurrency(point.realizedPnl)}
        </p>
      ) : null}
    </div>
  )
}

function MarketTooltip({
  active,
  payload,
  isLightTheme,
  markersByTimestamp,
}: {
  active?: boolean
  payload?: Array<{ payload: CombinedPoint }>
  isLightTheme: boolean
  markersByTimestamp: Map<number, BacktestTradeMarker[]>
}) {
  if (!active || !payload?.length) return null

  const point = payload[0]?.payload
  if (!point) return null

  const markers = markersByTimestamp.get(point.timestampMs) ?? []

  return (
    <div
      className={cx(
        'min-w-56 rounded-2xl border px-3 py-3 shadow-xl backdrop-blur-sm',
        isLightTheme
          ? 'border-stone-200 bg-white/95 text-stone-700'
          : 'border-zinc-800 bg-zinc-950/95 text-zinc-300',
      )}
    >
      <p className={cx('text-xs uppercase tracking-[0.18em]', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
        Market Snapshot
      </p>
      <p className={cx('mt-2 text-sm', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
        {formatDateTime(point.timestamp)}
      </p>
      {point.price != null ? (
        <div className="mt-3 flex items-center justify-between gap-4">
          <span className={cx('text-xs uppercase tracking-[0.18em]', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
            BTC Price
          </span>
          <span className={cx('text-sm font-semibold', isLightTheme ? 'text-stone-950' : 'text-zinc-100')}>
            {formatCurrency(point.price)}
          </span>
        </div>
      ) : null}
      {point.equity != null ? (
        <div className="mt-2 flex items-center justify-between gap-4">
          <span className={cx('text-xs uppercase tracking-[0.18em]', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
            Equity
          </span>
          <span className={cx('text-sm font-semibold', isLightTheme ? 'text-stone-950' : 'text-zinc-100')}>
            {formatCurrency(point.equity)}
          </span>
        </div>
      ) : null}
      {markers.length ? (
        <div className="mt-3 border-t border-white/10 pt-3">
          <p className={cx('text-xs uppercase tracking-[0.18em]', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
            Fills
          </p>
            <div className="mt-2 space-y-2">
            {markers.slice(0, 4).map((marker) => (
              <div
                className="flex items-center justify-between gap-4 text-xs"
                key={`${marker.timestamp}-${marker.side}-${marker.executionPrice}-${marker.level ?? 'market'}`}
              >
                <span className={marker.side === 'buy' ? 'text-emerald-400' : 'text-rose-400'}>
                  {marker.side.toUpperCase()}
                </span>
                <span className={isLightTheme ? 'text-stone-700' : 'text-zinc-200'}>
                  {formatCurrency(marker.executionPrice)}
                </span>
              </div>
            ))}
            {markers.length > 4 ? (
              <p className={cx('text-[11px]', isLightTheme ? 'text-stone-500' : 'text-zinc-500')}>
                +{markers.length - 4} more fills at this timestamp
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function TradeMarkerShape(props: {
  cx?: number
  cy?: number
  payload?: {
    side: 'buy' | 'sell'
  }
}) {
  const { cx, cy, payload } = props
  if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) return null

  const isBuy = payload.side === 'buy'
  const stroke = isBuy ? '#34d399' : '#fb7185'
  const fill = isBuy ? 'rgba(16, 185, 129, 0.25)' : 'rgba(244, 63, 94, 0.22)'
  const triangle = isBuy
    ? `${cx} ${cy - 8} ${cx + 7} ${cy + 4} ${cx - 7} ${cy + 4}`
    : `${cx} ${cy + 8} ${cx + 7} ${cy - 4} ${cx - 7} ${cy - 4}`

  return (
    <g>
      <circle cx={cx} cy={cy} fill={fill} r={10} stroke={stroke} strokeWidth={1.5} />
      <polygon fill={stroke} points={triangle} />
    </g>
  )
}

function TradeDot({
  cx,
  cy,
  value,
  side,
}: {
  cx?: number
  cy?: number
  value?: number | null
  side: 'buy' | 'sell'
}) {
  if (value == null) return null
  return <TradeMarkerShape cx={cx} cy={cy} payload={{ side }} />
}

export function BacktestEquityChart({
  data,
  isLightTheme,
  className,
  baselineEquity,
  priceData,
  tradeMarkers,
}: {
  data: BacktestEquityPoint[]
  isLightTheme: boolean
  className?: string
  baselineEquity?: number
  priceData?: BacktestPricePoint[]
  tradeMarkers?: BacktestTradeMarker[]
}) {
  const chartId = useId().replace(/:/g, '')
  const positiveLineId = `${chartId}-positive-line`
  const positiveGlowId = `${chartId}-positive-glow`
  const negativeGlowId = `${chartId}-negative-glow`
  const priceLineId = `${chartId}-price-line`
  const priceGlowId = `${chartId}-price-glow`
  const equityLineId = `${chartId}-equity-line`
  const comparisonBaseline = baselineEquity ?? data[0]?.equity ?? 0

  const hasPriceData = Boolean(priceData?.length)

  const mergedMarketData = useMemo<CombinedPoint[]>(() => {
    if (!priceData?.length) return []

    const points = new Map<number, CombinedPoint>()

    priceData.forEach((point, index) => {
      const timestampMs = new Date(point.timestamp).getTime()
      if (!Number.isFinite(timestampMs)) return
      points.set(timestampMs, {
        label: index === 0 ? 'Start' : shortDateFormatter.format(new Date(point.timestamp)),
        timestamp: point.timestamp,
        timestampMs,
        price: point.price,
        buyMarkerPrice: null,
        sellMarkerPrice: null,
      })
    })

    data.forEach((point, index) => {
      const fallbackTimestamp = index
      const timestampMs = point.timestamp ? new Date(point.timestamp).getTime() : fallbackTimestamp
      if (!Number.isFinite(timestampMs)) return
      const existing = points.get(timestampMs)
      points.set(timestampMs, {
        label: point.label || existing?.label || 'Point',
        timestamp: point.timestamp ?? existing?.timestamp,
        timestampMs,
        price: existing?.price,
        equity: point.equity,
        buyMarkerPrice: existing?.buyMarkerPrice ?? null,
        sellMarkerPrice: existing?.sellMarkerPrice ?? null,
      })
    })

    ;(tradeMarkers ?? []).forEach((marker) => {
      const timestampMs = new Date(marker.timestamp).getTime()
      if (!Number.isFinite(timestampMs)) return
      const existing = points.get(timestampMs)
      if (!existing) return

      points.set(timestampMs, {
        ...existing,
        buyMarkerPrice: marker.side === 'buy' ? marker.executionPrice : existing.buyMarkerPrice ?? null,
        sellMarkerPrice: marker.side === 'sell' ? marker.executionPrice : existing.sellMarkerPrice ?? null,
      })
    })

    return Array.from(points.values()).sort((left, right) => left.timestampMs - right.timestampMs)
  }, [data, priceData, tradeMarkers])

  const mergedTradeMarkers = useMemo(
    () =>
      (tradeMarkers ?? [])
        .map((marker) => ({
          ...marker,
          timestampMs: new Date(marker.timestamp).getTime(),
          price: marker.executionPrice,
        }))
        .filter((marker) => Number.isFinite(marker.timestampMs)),
    [tradeMarkers],
  )

  const markersByTimestamp = useMemo(() => {
    const grouped = new Map<number, BacktestTradeMarker[]>()
    mergedTradeMarkers.forEach((marker) => {
      const items = grouped.get(marker.timestampMs) ?? []
      items.push(marker)
      grouped.set(marker.timestampMs, items)
    })
    return grouped
  }, [mergedTradeMarkers])

  const marketSpanMs = useMemo(() => {
    if (mergedMarketData.length < 2) return 0
    return mergedMarketData[mergedMarketData.length - 1].timestampMs - mergedMarketData[0].timestampMs
  }, [mergedMarketData])

  const segmentedData = data.reduce<Array<BacktestEquityPoint & { positiveEquity: number | null; negativeEquity: number | null }>>(
    (points, point, index) => {
      const isPositive = point.equity >= comparisonBaseline
      const currentPoint = {
        ...point,
        positiveEquity: isPositive ? point.equity : null,
        negativeEquity: isPositive ? null : point.equity,
      }

      if (index === 0) {
        points.push(currentPoint)
        return points
      }

      const previousPoint = data[index - 1]
      const previousPositive = previousPoint.equity >= comparisonBaseline

      if (previousPositive !== isPositive) {
        const distance = point.equity - previousPoint.equity
        const ratio =
          distance === 0 ? 0 : (comparisonBaseline - previousPoint.equity) / distance
        const crossoverPoint = {
          label: '',
          timestamp: point.timestamp,
          equity: comparisonBaseline,
          realizedPnl: 0,
          side: point.side,
          positiveEquity: comparisonBaseline,
          negativeEquity: comparisonBaseline,
        }

        if (ratio >= 0 && ratio <= 1) {
          points.push(crossoverPoint)
        }
      }

      points.push(currentPoint)
      return points
    },
    [],
  )

  if (hasPriceData) {
    return (
      <div className={cx('w-full', className ?? 'h-72')}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            accessibilityLayer
            data={mergedMarketData}
            margin={{ top: 10, right: 10, left: 6, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke={isLightTheme ? 'rgba(214, 211, 209, 0.7)' : 'rgba(63, 63, 70, 0.45)'}
              strokeDasharray="3 4"
            />
            <XAxis
              axisLine={false}
              dataKey="timestampMs"
              domain={['dataMin', 'dataMax']}
              minTickGap={24}
              scale="time"
              tick={{ fill: isLightTheme ? '#78716c' : '#a1a1aa', fontSize: 12 }}
              tickFormatter={(value: number) => formatTimeTick(value, marketSpanMs)}
              tickLine={false}
              tickMargin={10}
              type="number"
            />
            <YAxis
              axisLine={false}
              dataKey="price"
              domain={['dataMin - 250', 'dataMax + 250']}
              tick={{ fill: isLightTheme ? '#78716c' : '#a1a1aa', fontSize: 12 }}
              tickFormatter={(value: number) => formatShortCurrency(value)}
              tickLine={false}
              tickMargin={8}
              width={70}
            />
            <YAxis
              axisLine={false}
              dataKey="equity"
              domain={['auto', 'auto']}
              orientation="right"
              tick={{ fill: isLightTheme ? '#78716c' : '#a1a1aa', fontSize: 12 }}
              tickFormatter={(value: number) => formatShortCurrency(value)}
              tickLine={false}
              tickMargin={8}
              width={70}
              yAxisId="equity"
            />
            <Tooltip
              content={<MarketTooltip isLightTheme={isLightTheme} markersByTimestamp={markersByTimestamp} />}
              cursor={{
                stroke: isLightTheme ? 'rgba(168, 162, 158, 0.45)' : 'rgba(113, 113, 122, 0.45)',
                strokeDasharray: '4 4',
              }}
            />
            {baselineEquity != null ? (
              <ReferenceLine
                key="market-baseline"
                stroke={isLightTheme ? 'rgba(168, 162, 158, 0.65)' : 'rgba(113, 113, 122, 0.55)'}
                strokeDasharray="4 4"
                y={baselineEquity}
                yAxisId="equity"
              />
            ) : null}
            <Line
              key="market-price-line"
              dataKey="price"
              dot={false}
              filter={`url(#${priceGlowId})`}
              isAnimationActive={false}
              stroke={`url(#${priceLineId})`}
              strokeWidth={3}
              type="monotone"
            />
            <Line
              key="market-equity-line"
              dataKey="equity"
              dot={false}
              isAnimationActive={false}
              stroke={`url(#${equityLineId})`}
              strokeDasharray="6 6"
              strokeWidth={2}
              type="monotone"
              yAxisId="equity"
            />
            <Line
              key="market-buy-markers"
              activeDot={false}
              connectNulls={false}
              dataKey="buyMarkerPrice"
              dot={(props) => <TradeDot cx={props.cx} cy={props.cy} side="buy" value={props.value as number | null | undefined} />}
              isAnimationActive={false}
              stroke="transparent"
              strokeWidth={0}
              type="linear"
            />
            <Line
              key="market-sell-markers"
              activeDot={false}
              connectNulls={false}
              dataKey="sellMarkerPrice"
              dot={(props) => <TradeDot cx={props.cx} cy={props.cy} side="sell" value={props.value as number | null | undefined} />}
              isAnimationActive={false}
              stroke="transparent"
              strokeWidth={0}
              type="linear"
            />
            <defs>
              <linearGradient id={priceLineId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#fde68a" stopOpacity={0.8} />
                <stop offset="35%" stopColor="#f59e0b" stopOpacity={0.96} />
                <stop offset="100%" stopColor="#f97316" stopOpacity={0.98} />
              </linearGradient>
              <linearGradient id={equityLineId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#93c5fd" stopOpacity={0.55} />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.9} />
              </linearGradient>
              <filter id={priceGlowId} x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur result="blur" stdDeviation="8" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    )
  }

  return (
    <div className={cx('w-full', className ?? 'h-48')}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          accessibilityLayer
          data={segmentedData}
          margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
        >
          <CartesianGrid
            vertical={false}
            stroke={isLightTheme ? 'rgba(214, 211, 209, 0.7)' : 'rgba(63, 63, 70, 0.45)'}
            strokeDasharray="3 4"
          />
          <XAxis
            axisLine={false}
            dataKey="label"
            minTickGap={24}
            tick={{ fill: isLightTheme ? '#78716c' : '#a1a1aa', fontSize: 12 }}
            tickLine={false}
            tickMargin={10}
          />
          <YAxis
            axisLine={false}
            domain={['dataMin - 25', 'dataMax + 25']}
            orientation="right"
            tick={{ fill: isLightTheme ? '#78716c' : '#a1a1aa', fontSize: 12 }}
            tickFormatter={(value: number) => formatDeltaCurrency(value - comparisonBaseline)}
            tickLine={false}
            tickMargin={8}
            width={80}
          />
          <ReferenceLine
            key="equity-baseline"
            stroke={isLightTheme ? 'rgba(168, 162, 158, 0.65)' : 'rgba(113, 113, 122, 0.55)'}
            strokeDasharray="4 4"
            y={comparisonBaseline}
          />
          <Tooltip
            content={<EquityTooltip isLightTheme={isLightTheme} />}
            cursor={{
              stroke: isLightTheme ? 'rgba(168, 162, 158, 0.45)' : 'rgba(113, 113, 122, 0.45)',
              strokeDasharray: '4 4',
            }}
          />
          <Line
            key="equity-positive-line"
            dataKey="positiveEquity"
            type="linear"
            stroke={`url(#${positiveLineId})`}
            connectNulls={false}
            dot={false}
            filter={`url(#${positiveGlowId})`}
            isAnimationActive={false}
            strokeWidth={3}
          />
          <Line
            key="equity-negative-line"
            dataKey="negativeEquity"
            type="linear"
            stroke="#dc2626"
            connectNulls={false}
            dot={false}
            filter={`url(#${negativeGlowId})`}
            isAnimationActive={false}
            strokeWidth={3}
          />
          <defs>
            <linearGradient id={positiveLineId} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#86efac" stopOpacity={0.95} />
              <stop offset="45%" stopColor="#4ade80" stopOpacity={0.96} />
              <stop offset="100%" stopColor="#15803d" stopOpacity={0.98} />
            </linearGradient>
            <filter id={positiveGlowId} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur result="blur" stdDeviation="8" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
            <filter id={negativeGlowId} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur result="blur" stdDeviation="8" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
