import { lazyWithRetry } from '@/lib/lazyWithRetry'
import { queryClient } from '@/lib/queryClient'
import { getDashboardSummary } from '@/api/dashboard'
import { getExpenses } from '@/api/expenses'
import { getBills } from '@/api/bills'
import { getInstallments } from '@/api/installments'
import { getLoans } from '@/api/loans'
import { getIncome } from '@/api/income'
import { getCalendarEvents } from '@/api/dashboard'
import { getSharedTracker } from '@/api/sharedTracker'
import { getSettings } from '@/api/settings'

export const routeLoaders = {
  '/login': () => import('@/pages/Login'),
  '/dashboard': () => import('@/pages/Dashboard'),
  '/expenses': () => import('@/pages/Expenses'),
  '/bills': () => import('@/pages/Bills'),
  '/installments': () => import('@/pages/Installments'),
  '/loans': () => import('@/pages/Loans'),
  '/income': () => import('@/pages/Income'),
  '/calendar': () => import('@/pages/Calendar'),
  '/settings': () => import('@/pages/Settings'),
  '/shared-tracker': () => import('@/pages/SharedTracker'),
  '/shared': () => import('@/pages/PublicSharedTracker'),
}

export const Pages = {
  Login: lazyWithRetry(routeLoaders['/login']),
  Dashboard: lazyWithRetry(routeLoaders['/dashboard']),
  Expenses: lazyWithRetry(routeLoaders['/expenses']),
  Bills: lazyWithRetry(routeLoaders['/bills']),
  Installments: lazyWithRetry(routeLoaders['/installments']),
  Loans: lazyWithRetry(routeLoaders['/loans']),
  Income: lazyWithRetry(routeLoaders['/income']),
  CalendarPage: lazyWithRetry(routeLoaders['/calendar']),
  Settings: lazyWithRetry(routeLoaders['/settings']),
  SharedTracker: lazyWithRetry(routeLoaders['/shared-tracker']),
  PublicSharedTracker: lazyWithRetry(routeLoaders['/shared']),
}

const prefetchedChunks = new Set()

/** Preload a route's JS chunk and warm its primary query cache on hover/focus. */
export function prefetchRoute(path, { month, year } = {}) {
  const loader = routeLoaders[path]
  if (loader && !prefetchedChunks.has(path)) {
    prefetchedChunks.add(path)
    loader().catch(() => prefetchedChunks.delete(path))
  }
  if (!month || !year) return

  switch (path) {
    case '/dashboard':
      queryClient.prefetchQuery({
        queryKey: ['dashboard', month, year],
        queryFn: () => getDashboardSummary(month, year).then((r) => r.data),
      })
      break
    case '/expenses':
      queryClient.prefetchQuery({
        queryKey: ['expenses', month, year, null],
        queryFn: () => getExpenses({ month, year }).then((r) => r.data),
      })
      break
    case '/bills':
      queryClient.prefetchQuery({
        queryKey: ['bills'],
        queryFn: () => getBills().then((r) => r.data),
      })
      break
    case '/installments':
      queryClient.prefetchQuery({
        queryKey: ['installments'],
        queryFn: () => getInstallments().then((r) => r.data),
      })
      break
    case '/loans':
      queryClient.prefetchQuery({
        queryKey: ['loans'],
        queryFn: () => getLoans().then((r) => r.data),
      })
      break
    case '/income':
      queryClient.prefetchQuery({
        queryKey: ['income', month, year],
        queryFn: () => getIncome({ month, year }).then((r) => r.data),
      })
      break
    case '/calendar':
      queryClient.prefetchQuery({
        queryKey: ['calendar', month, year],
        queryFn: () => getCalendarEvents(month, year).then((r) => r.data),
      })
      break
    case '/shared-tracker':
      queryClient.prefetchQuery({
        queryKey: ['shared-tracker', month, year],
        queryFn: () => getSharedTracker(month, year).then((r) => r.data),
      })
      break
    case '/settings':
      queryClient.prefetchQuery({
        queryKey: ['settings'],
        queryFn: () => getSettings().then((r) => r.data),
      })
      break
    default:
      break
  }
}
