import { Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import { useCurrency } from '@/hooks/useCurrency'
import { PeriodProvider } from '@/contexts/PeriodContext'
import { getSettings } from '@/api/settings'
import { setGlobalCurrency } from '@/lib/utils'
import { Pages } from '@/lib/routes'
import Layout from '@/components/layout/Layout'
import { InstallPrompt } from '@/components/shared/InstallPrompt'
import { LockGate } from '@/components/shared/LockGate'
import { LoadingState, PageSkeleton } from '@/components/shared/Loading'

function CurrencySync() {
  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => getSettings().then((r) => r.data),
    staleTime: 10 * 60_000,
  })
  useEffect(() => {
    if (settings?.currency) setGlobalCurrency(settings.currency)
  }, [settings?.currency])
  return null
}

/**
 * Persistent shell layout route: Sidebar, BottomNav, and MonthNavigator stay
 * mounted across page switches while only the inner <Outlet /> suspends.
 */
function ProtectedLayout() {
  const { isAuthenticated } = useAuth()
  // Subscribe here so changing currency in Settings immediately re-renders formatted amounts.
  useCurrency()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return (
    <Layout>
      <Suspense fallback={<PageSkeleton />}>
        <Outlet />
      </Suspense>
      <InstallPrompt />
    </Layout>
  )
}

function AppRoutes() {
  const { isAuthenticated } = useAuth()
  return (
    <LockGate active={isAuthenticated}>
      {isAuthenticated && <CurrencySync />}
      <Routes>
        <Route
          path="/login"
          element={
            <Suspense fallback={<LoadingState className="min-h-screen" />}>
              <Pages.Login />
            </Suspense>
          }
        />
        <Route
          path="/shared/:token"
          element={
            <Suspense fallback={<LoadingState className="min-h-screen" />}>
              <Pages.PublicSharedTracker />
            </Suspense>
          }
        />
        <Route element={<ProtectedLayout />}>
          <Route path="/dashboard" element={<Pages.Dashboard />} />
          <Route path="/summary" element={<Navigate to="/dashboard?tab=balances" replace />} />
          <Route path="/expenses" element={<Pages.Expenses />} />
          <Route path="/bills" element={<Pages.Bills />} />
          <Route path="/installments" element={<Pages.Installments />} />
          <Route path="/loans" element={<Pages.Loans />} />
          <Route path="/income" element={<Pages.Income />} />
          <Route path="/calendar" element={<Pages.CalendarPage />} />
          <Route path="/settings" element={<Pages.Settings />} />
          <Route path="/shared-tracker" element={<Pages.SharedTracker />} />
        </Route>
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </LockGate>
  )
}

export default function App() {
  return (
    <PeriodProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </PeriodProvider>
  )
}
