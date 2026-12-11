import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { apiFetch } from '../api'
import { useAuth } from '../auth'

export default function Login() {
  const { token, setToken, setUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const destination =
    location.state?.from && location.state.from !== '/login' ? location.state.from : '/tasks'
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    if (token) {
      navigate(destination, { replace: true })
    }
  }, [token, navigate, destination])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setStatus('')

    try {
      const data = await apiFetch(`/api/${mode === 'login' ? 'login' : 'register'}`, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      localStorage.setItem('sched_token', data.token)
      setToken(data.token)
      setUser(data.user)
      navigate(destination)
    } catch (error) {
      setStatus(error.message)
    }
  }

  return (
    <section className="page">
      <div className="panel form-panel">
        <div className="form-header">
          <div>
            <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <p className="muted">
              {mode === 'login'
                ? 'Log in to continue planning your schedule.'
                : 'Set up a secure account in seconds.'}
            </p>
          </div>
          <div className="auth-actions">
            <button
              className={`button ghost ${mode === 'login' ? 'active' : ''}`}
              type="button"
              onClick={() => {
                setMode('login')
                setStatus('')
              }}
            >
              Login
            </button>
            <button
              className={`button ghost ${mode === 'register' ? 'active' : ''}`}
              type="button"
              onClick={() => {
                setMode('register')
                setStatus('')
              }}
            >
              Sign up
            </button>
          </div>
        </div>
        <form className="form" onSubmit={handleSubmit}>
          <label>
            Email
            <input
              type="email"
              placeholder="you@tempo.app"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={6}
              required
            />
          </label>
          {status ? <div className="status error">{status}</div> : null}
          <button className="button primary full" type="submit">
            {mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>
        <p className="muted">
          Need a refresher? <Link to="/">Visit the homepage</Link>.
        </p>
      </div>
    </section>
  )
}
