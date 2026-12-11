import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import './App.css'
import { AuthProvider, useAuth } from './auth'
import Logo from './components/Logo'
import { TasksProvider } from './tasks-store'
import Home from './pages/Home'
import Login from './pages/Login'
import Schedule from './pages/Schedule'
import Tasks from './pages/Tasks'

function AppLayout({ children }) {
  const { user, token, setToken, setUser } = useAuth()

  const handleLogout = () => {
    localStorage.removeItem('sched_token')
    setToken('')
    setUser(null)
  }

  return (
    <div className="app">
      <header className="header">
        <Link className="logo-link" to="/">
          <Logo />
        </Link>
        <nav className="nav">
          <Link to="/" className="nav-link">
            Home
          </Link>
          <Link to="/tasks" className="nav-link">
            Plan
          </Link>
          <Link to="/schedule" className="nav-link">
            Schedule
          </Link>
        </nav>
        <div className="nav-actions">
          {token ? (
            <>
              <span className="nav-user">Hi, {user?.email ?? 'there'}</span>
              <button className="button ghost" onClick={handleLogout}>
                Logout
              </button>
            </>
          ) : (
            <Link className="button primary" to="/login">
              Login
            </Link>
          )}
        </div>
      </header>
      <main className="main">{children}</main>
    </div>
  )
}

function RequireAuth({ children }) {
  const { token, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="panel center">
        <div className="loader" />
        <p>Loading your workspace...</p>
      </div>
    )
  }

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return children
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/tasks"
        element={
          <RequireAuth>
            <Tasks />
          </RequireAuth>
        }
      />
      <Route
        path="/schedule"
        element={
          <RequireAuth>
            <Schedule />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <TasksProvider>
          <AppLayout>
            <AppRoutes />
          </AppLayout>
        </TasksProvider>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
