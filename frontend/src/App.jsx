import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import { PeriodProvider } from '@/contexts/PeriodContext'
import { getSettings } from '@/api/settings'
import { setGlobalCurrency } from '@/lib/utils'
import Layout from '@/components/layout/Layout'
import { InstallPrompt } from '@/components/shared/InstallPrompt'
import { LockGate } from '@/components/shared/LockGate'
import { LoadingState } from '@/components/shared/Loading'

// Lazy-loaded so each page's own dependencies (recharts, emoji-mart,
// react-colorful, ...) only ship to whoever actually opens that page,
// instead of every page's code landing in one bundle.
const Login = lazy(() => import('@/pages/Login'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Summary = lazy(() => import('@/pages/Summary'))
const Expenses = lazy(() => import('@/pages/Expenses'))
const Bills = lazy(() => import('@/pages/Bills'))
const Installments = lazy(() => import('@/pages/Installments'))
const Loans = lazy(() => import('@/pages/Loans'))
const Income = lazy(() => import('@/pages/Income'))
const CalendarPage = lazy(() => import('@/pages/Calendar'))
const Settings = lazy(() => import('@/pages/Settings'))
const SharedTracker = lazy(() => import('@/pages/SharedTracker'))
const PublicSharedTracker = lazy(() => import('@/pages/PublicSharedTracker'))

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth()
  return isAuthenticated ? <Layout>{children}<InstallPrompt /></Layout> : <Navigate to="/login" replace />
}

function CurrencySync() {
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: () => getSettings().then(r => r.data) })
  useEffect(() => { setGlobalCurrency(settings?.currency) }, [settings?.currency])
  return null
}

function AppRoutes() {
  const { isAuthenticated } = useAuth()
  return (
    <LockGate active={isAuthenticated}>
      {isAuthenticated && <CurrencySync />}
      <Suspense fallback={<LoadingState />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/shared/:token" element={<PublicSharedTracker />} />
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/summary" element={<ProtectedRoute><Summary /></ProtectedRoute>} />
          <Route path="/expenses" element={<ProtectedRoute><Expenses /></ProtectedRoute>} />
          <Route path="/bills" element={<ProtectedRoute><Bills /></ProtectedRoute>} />
          <Route path="/installments" element={<ProtectedRoute><Installments /></ProtectedRoute>} />
          <Route path="/loans" element={<ProtectedRoute><Loans /></ProtectedRoute>} />
          <Route path="/income" element={<ProtectedRoute><Income /></ProtectedRoute>} />
          <Route path="/calendar" element={<ProtectedRoute><CalendarPage /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="/shared-tracker" element={<ProtectedRoute><SharedTracker /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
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
