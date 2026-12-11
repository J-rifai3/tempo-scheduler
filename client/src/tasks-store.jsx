import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiFetch } from './api'
import { useAuth } from './auth'

const TasksContext = createContext(null)

export function TasksProvider({ children }) {
  const { token } = useAuth()
  const [tasks, setTasks] = useState([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const reload = useCallback(async () => {
    if (!token) {
      setTasks([])
      setReady(true)
      return
    }
    try {
      const data = await apiFetch('/api/tasks', { token })
      setTasks(data.tasks || [])
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setReady(true)
    }
  }, [token])

  useEffect(() => {
    let active = true
    setReady(false)
    async function load() {
      if (!token) {
        if (active) {
          setTasks([])
          setReady(true)
        }
        return
      }
      try {
        const data = await apiFetch('/api/tasks', { token })
        if (active) {
          setTasks(data.tasks || [])
          setError('')
        }
      } catch (requestError) {
        if (active) setError(requestError.message)
      } finally {
        if (active) setReady(true)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [token])

  const redoWeek = useCallback(
    async (weekStart) => {
      const data = await apiFetch('/api/schedule/redo', {
        method: 'POST',
        token,
        body: JSON.stringify({ weekStart, workStart: '09:00', workEnd: '17:00' }),
      })
      setTasks(data.tasks || [])
      setNotice(data.summary || '')
      setError('')
      return data
    },
    [token]
  )

  return (
    <TasksContext.Provider value={{ tasks, ready, error, notice, setNotice, reload, redoWeek }}>
      {children}
    </TasksContext.Provider>
  )
}

export function useTasks() {
  const context = useContext(TasksContext)
  if (!context) {
    throw new Error('useTasks must be used within TasksProvider')
  }
  return context
}
