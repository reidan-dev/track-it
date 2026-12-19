import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { Input, Label } from '@/components/shared/Input'
import { Button } from '@/components/shared/Button'

export default function Login() {
  const { isAuthenticated, login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  if (isAuthenticated) return <Navigate to="/dashboard" replace />

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await login(email.trim(), password)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      const status = err?.response?.status
      if (status === 401 || status === 400) {
        setError('Invalid email or password.')
      } else if (!err?.response) {
        setError('Cannot reach the server. Check your connection and try again.')
      } else {
        setError('Something went wrong signing in. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen-safe flex items-center justify-center bg-background fintech-ambient relative overflow-hidden px-4">
      <div
        aria-hidden
        className="absolute w-[520px] h-[520px] rounded-full opacity-20 blur-3xl pointer-events-none"
        style={{ background: 'radial-gradient(circle, hsl(var(--primary)) 0%, transparent 65%)' }}
      />
      <div className="w-full max-w-sm relative">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-3.5 rounded-2xl bg-primary/12 ring-1 ring-primary/25 flex items-center justify-center shadow-lg shadow-primary/20">
            <img src="/favicon.svg" alt="" className="w-11 h-11 rounded-xl" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">track.it</h1>
          <p className="text-muted-foreground mt-1 text-sm font-medium">Personal Finance Tracker</p>
        </div>
        <form onSubmit={handleSubmit} className="bg-card border border-border/70 rounded-2xl p-6 space-y-4 fintech-card">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full h-10" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </div>
    </div>
  )
}
