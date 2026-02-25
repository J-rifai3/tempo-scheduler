import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiFetch } from '../api'
import { useAuth } from '../auth'

const todayString = () => new Date().toISOString().slice(0, 10)
const timeToMinutes = (value) => {
  const [hour, minute] = value.split(':').map(Number)
  return hour * 60 + minute
}
const addOneHour = (time) => {
  const [hour, minute] = time.split(':').map(Number)
  const base = new Date(
    `2020-01-01T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
  )
  base.setHours(base.getHours() + 1)
  return base.toTimeString().slice(0, 5)
}

export default function Tasks() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(todayString())
  const [time, setTime] = useState('09:00')
  const [endTime, setEndTime] = useState('')
  const [items, setItems] = useState([])
  const [existingTasks, setExistingTasks] = useState([])
  const [loadingExisting, setLoadingExisting] = useState(false)
  const [status, setStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState(null)

  const canAdd = useMemo(() => title.trim() && date && time, [title, date, time])

  useEffect(() => {
    if (date) {
      localStorage.setItem('sched_active_date', date)
    }
  }, [date])

  const handleAdd = () => {
    if (!canAdd) return
    const normalizedEnd =
      endTime && timeToMinutes(endTime) > timeToMinutes(time)
        ? endTime
        : addOneHour(time)
    setItems((prev) => [
      ...prev,
      {
        title: title.trim(),
        description: description.trim(),
        date,
        time,
        endTime: normalizedEnd,
      },
    ])
    setTitle('')
    setDescription('')
    setTime('09:00')
    setEndTime('')
  }

  const handleEditSave = async () => {
    if (!editingTaskId) return
    if (!canAdd) {
      setStatus('Title, date, and time are required.')
      return
    }
    const normalizedEnd =
      endTime && timeToMinutes(endTime) > timeToMinutes(time)
        ? endTime
        : addOneHour(time)
    setSaving(true)
    setStatus('')
    try {
      await apiFetch(`/api/tasks/${editingTaskId}`, {
        method: 'PUT',
        token,
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          date,
          time,
          endTime: normalizedEnd,
        }),
      })
      await loadExisting()
      setEditingTaskId(null)
      setTitle('')
      setDescription('')
      setTime('09:00')
      setEndTime('')
    } catch (error) {
      setStatus(error.message)
    } finally {
      setSaving(false)
    }
  }

  const handleEditStart = (task) => {
    setEditingTaskId(task.id)
    setTitle(task.title)
    setDescription(task.description || '')
    setDate(task.date)
    setTime(task.time)
    setEndTime(task.end_time || '')
  }

  const handleEditCancel = () => {
    setEditingTaskId(null)
    setTitle('')
    setDescription('')
    setTime('09:00')
    setEndTime('')
    setStatus('')
  }

  const handleDelete = async (taskId) => {
    setSaving(true)
    setStatus('')
    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: 'DELETE',
        token,
      })
      await loadExisting()
    } catch (error) {
      setStatus(error.message)
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveAll = async () => {
    if (!date) return
    setSaving(true)
    setStatus('')
    try {
      await apiFetch(`/api/tasks?date=${date}`, {
        method: 'DELETE',
        token,
      })
      await loadExisting()
    } catch (error) {
      setStatus(error.message)
    } finally {
      setSaving(false)
    }
  }

  const loadExisting = useCallback(async () => {
    if (!token || !date) return
    setLoadingExisting(true)
    try {
      const data = await apiFetch('/api/tasks', { token })
      setExistingTasks(data.tasks.filter((task) => task.date === date))
    } catch (error) {
      setExistingTasks([])
    } finally {
      setLoadingExisting(false)
    }
  }, [token, date])

  useEffect(() => {
    let active = true

    const run = async () => {
      if (!active) return
      await loadExisting()
    }

    run()
    return () => {
      active = false
    }
  }, [loadExisting])

  const handleSubmit = async () => {
    if (!items.length) {
      setStatus('Add at least one task before submitting.')
      return
    }
    setSaving(true)
    setStatus('')
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        token,
        body: JSON.stringify({ items }),
      })
      setItems([])
      await loadExisting()
      navigate('/schedule')
    } catch (error) {
      setStatus(error.message)
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = (index) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index))
  }

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <h2>Build your day</h2>
          <p className="muted">
            Add every task or event with the time it needs to happen.
          </p>
        </div>
        <div className="page-actions">
          <button
            className="button ghost"
            type="button"
            onClick={() => {
              setItems([])
              setStatus('')
              setTitle('')
              setDescription('')
              setTime('09:00')
              setEndTime('')
            }}
          >
            Clear list
          </button>
          <button className="button ghost" type="button" onClick={handleRemoveAll}>
            Remove all
          </button>
        </div>
      </div>
      <div className="panel">
        <div className="form-grid">
          <label>
            Task name
            <input
              type="text"
              placeholder="Standup meeting"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Description
            <input
              type="text"
              placeholder="Weekly sync with product team"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label>
            Date
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label>
            Time
            <input
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
          <label>
            End time
            <input
              type="time"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
            />
          </label>
          {editingTaskId ? (
            <>
              <button className="button primary" type="button" onClick={handleEditSave}>
                Save changes
              </button>
              <button className="button ghost" type="button" onClick={handleEditCancel}>
                Cancel
              </button>
            </>
          ) : (
            <button className="button primary" type="button" onClick={handleAdd}>
              Add task
            </button>
          )}
        </div>
        <div className="divider" />
        <div className="existing-section">
          <h3>Tasks already scheduled for {date}</h3>
          {loadingExisting ? (
            <p className="muted">Loading tasks...</p>
          ) : existingTasks.length ? (
            <div className="task-list">
              {existingTasks.map((task) => (
                <div className="task-item" key={`existing-${task.id}`}>
                  <div>
                    <strong>{task.title}</strong>
                    <div className="muted">
                      {task.date} · {task.time} - {task.end_time || addOneHour(task.time)}
                    </div>
                    {task.description ? (
                      <div className="muted">{task.description}</div>
                    ) : null}
                  </div>
                  <div className="task-actions">
                    <button
                      className="button ghost"
                      type="button"
                      onClick={() => handleEditStart(task)}
                    >
                      Edit
                    </button>
                    <button
                      className="button ghost"
                      type="button"
                      onClick={() => handleDelete(task.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No tasks for this day yet.</p>
          )}
        </div>
        <div className="divider" />
        {items.length ? (
          <div className="task-list">
            {items.map((item, index) => (
              <div className="task-item" key={`${item.title}-${index}`}>
                <div>
                  <strong>{item.title}</strong>
                  <div className="muted">
                    {item.date} · {item.time} - {item.endTime}
                  </div>
                  {item.description ? (
                    <div className="muted">{item.description}</div>
                  ) : null}
                </div>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => handleRemove(index)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Your tasks will show up here as you add them.</p>
        )}
        {status ? <div className="status error">{status}</div> : null}
        <button
          className="button primary full"
          type="button"
          onClick={handleSubmit}
          disabled={saving}
        >
          {saving ? 'Saving schedule...' : 'Publish schedule'}
        </button>
      </div>
    </section>
  )
}
