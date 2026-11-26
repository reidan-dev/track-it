import { Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import { PeriodProvider } from '@/contexts/PeriodContext'
import { getSettings } from '@/api/settings'
import { setGlobalCurrency } from '@/lib/utils'
import { lazyWithRetry } from '@/lib/lazyWithRetry'
import Layout from '@/components/layout/Layout'
import { InstallPrompt } from '@/components/shared/InstallPrompt'
import { LockGate } from '@/components/shared/LockGate'
import { LoadingState } from '@/components/shared/Loading'

// Lazy-loaded so each page's own dependencies (recharts, emoji-mart,
// react-colorful, ...) only ship to whoever actually opens that page,
// instead of every page's code landing in one bundle. lazyWithRetry recovers
// from a stale chunk reference (a deploy rolled out while this tab was open)
// by reloading once instead of leaving a blank Suspense boundary.
const Login = lazyWithRetry(() => import('@/pages/Login'))
const Dashboard = lazyWithRetry(() => import('@/pages/Dashboard'))
const Summary = lazyWithRetry(() => import('@/pages/Summary'))
const Expenses = lazyWithRetry(() => import('@/pages/Expenses'))
const Bills = lazyWithRetry(() => import('@/pages/Bills'))
const Installments = lazyWithRetry(() => import('@/pages/Installments'))
const Loans = lazyWithRetry(() => import('@/pages/Loans'))
const Income = lazyWithRetry(() => import('@/pages/Income'))
const CalendarPage = lazyWithRetry(() => import('@/pages/Calendar'))
const Settings = lazyWithRetry(() => import('@/pages/Settings'))
const SharedTracker = lazyWithRetry(() => import('@/pages/SharedTracker'))
const PublicSharedTracker = lazyWithRetry(() => import('@/pages/PublicSharedTracker'))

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
