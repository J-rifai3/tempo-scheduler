import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { apiFetch } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('sched_token') || '')
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true

    async function loadSession() {
      if (!token) {
        if (active) {
          setUser(null)
          setLoading(false)
        }
        return
      }

      try {
        const data = await apiFetch('/api/me', { token })
        if (active) {
          setUser(data.user)
        }
      } catch (error) {
        if (active) {
          setUser(null)
          setToken('')
          localStorage.removeItem('sched_token')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadSession()
    return () => {
      active = false
    }
  }, [token])

  const value = useMemo(
    () => ({ token, user, setToken, setUser, loading }),
    [token, user, loading]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
