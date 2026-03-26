import type { TFunction } from 'i18next'
import { redirect } from '@tanstack/react-router'
import { getViewer, type LineUserProfile } from './session'

export type ProtectedNavId = 'dashboard' | 'bots' | 'backtest' | 'history' | 'ai' | 'logs' | 'settings'

export const protectedNavigationItems: Array<{
  id: ProtectedNavId
  labelKey: string
  icon: string
  to?: string
}> = [
  { id: 'dashboard', labelKey: 'shell.nav.dashboard', icon: 'solar:widget-5-linear', to: '/dashboard' },
  { id: 'bots', labelKey: 'shell.nav.bots', icon: 'solar:cpu-linear', to: '/bots' },
  { id: 'backtest', labelKey: 'shell.nav.backtest', icon: 'solar:chart-square-linear', to: '/backtest' },
  { id: 'history', labelKey: 'shell.nav.history', icon: 'solar:history-linear', to: '/history' },
  { id: 'ai', labelKey: 'shell.nav.ai', icon: 'solar:stars-line-duotone', to: '/ai' },
]

export const protectedConnectionItems = [
  { id: 'exchanges', label: 'Exchanges', icon: 'solar:wallet-money-linear' },
  { id: 'api', label: 'API Keys', icon: 'solar:key-square-linear' },
]

export const protectedSystemItems = [
  { id: 'logs', labelKey: 'shell.nav.logs', icon: 'solar:document-text-linear', to: '/logs' },
  { id: 'settings', labelKey: 'shell.nav.settings', icon: 'solar:settings-linear', to: '/settings' },
]

const protectedRoutePaths = new Set(['/dashboard', '/backtest', '/history', '/bots', '/ai', '/logs', '/settings'])

export function isProtectedPathname(pathname: string) {
  return protectedRoutePaths.has(pathname)
}

export function getViewerSubtitle(viewer: LineUserProfile) {
  return viewer.statusMessage || `@${viewer.userId.slice(0, 10)}`
}

export function translateProtectedNavItems(t: TFunction) {
  return protectedNavigationItems.map((item) => ({
    ...item,
    label: t(item.labelKey),
  }))
}

export function translateProtectedSystemItems(t: TFunction) {
  return protectedSystemItems.map((item) => ({
    ...item,
    label: t(item.labelKey),
  }))
}

export async function requireAuthenticatedViewer() {
  const viewer = await getViewer()

  if (!viewer.authenticated || !viewer.user) {
    // @ts-expect-error - Router type issue
    throw redirect({ to: '/' })
  }

  return viewer.user
}
