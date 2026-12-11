import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../api'
import { useAuth } from '../auth'
import AiPlanner from '../components/AiPlanner'
import { useTasks } from '../tasks-store'
import {
  conflictsFor,
  describeConflict,
  findConflicts,
  slotEnd,
  todayLocal,
} from '../time'

const readPlanDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return ''
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(year, month - 1, day)
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return ''
  }
  return value
}

export default function Tasks() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(
    () =>
      readPlanDate(new URLSearchParams(window.location.search).get('date')) ||
      readPlanDate(localStorage.getItem('sched_active_date')) ||
      todayLocal()
  )
  const [time, setTime] = useState('09:00')
  const [endTime, setEndTime] = useState('')
  const [items, setItems] = useState([])
  const {
    tasks: allTasks,
    ready: tasksReady,
    error: loadError,
    reload: loadTasks,
  } = useTasks()
  const loadingExisting = !tasksReady
  const [status, setStatus] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState(null)
  const [serverConflicts, setServerConflicts] = useState(null)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const previewEnd = slotEnd(time, endTime)
  const canAdd = Boolean(title.trim() && date && previewEnd)

  useEffect(() => {
    const requested = readPlanDate(searchParams.get('date'))
    if (requested) setDate(requested)
  }, [searchParams])

  useEffect(() => {
    if (date) {
      localStorage.setItem('sched_active_date', date)
    }
  }, [date])

  const savedPool = useMemo(
    () => allTasks.filter((task) => String(task.id) !== String(editingTaskId || '')),
    [allTasks, editingTaskId]
  )

  const draftTasks = useMemo(
    () =>
      items.map((item, index) => ({
        key: `draft-${index}`,
        title: item.title,
        date: item.date,
        time: item.time,
        end_time: item.endTime,
      })),
    [items]
  )

  const candidate = useMemo(() => {
    if (!previewEnd || !date || !title.trim()) return null
    return {
      key: 'candidate',
      title: title.trim(),
      date,
      time,
      end_time: previewEnd,
    }
  }, [date, previewEnd, time, title])

  const localCandidateConflicts = useMemo(
    () => (candidate ? conflictsFor(candidate, [...savedPool, ...draftTasks]) : []),
    [candidate, draftTasks, savedPool]
  )

  const rowConflicts = useMemo(
    () =>
      findConflicts([
        ...savedPool,
        ...draftTasks,
        ...(candidate && title.trim() ? [candidate] : []),
      ]),
    [candidate, draftTasks, savedPool, title]
  )

  const conflictedIds = useMemo(() => {
    const ids = new Set()
    rowConflicts.forEach((conflict) => {
      if (conflict.a.id != null) ids.add(conflict.a.id)
      if (conflict.b.id != null) ids.add(conflict.b.id)
    })
    return ids
  }, [rowConflicts])

  const conflictedDrafts = useMemo(() => {
    const keys = new Set()
    rowConflicts.forEach((conflict) => {
      if (conflict.a.key?.startsWith('draft-')) keys.add(conflict.a.key)
      if (conflict.b.key?.startsWith('draft-')) keys.add(conflict.b.key)
    })
    return keys
  }, [rowConflicts])

  const shownConflicts = serverConflicts ?? localCandidateConflicts
  const existingTasks = allTasks.filter((task) => task.date === date)

  useEffect(() => {
    setConfirmPublish(false)
  }, [items])

  useEffect(() => {
    setConfirmClear(false)
  }, [date])

  useEffect(() => {
    if (!token || !previewEnd || !title.trim()) {
      setServerConflicts(null)
      return undefined
    }

    let active = true
    setServerConflicts(null)
    const handle = setTimeout(async () => {
      try {
        const data = await apiFetch('/api/conflicts/check', {
          method: 'POST',
          token,
          body: JSON.stringify({
            candidate: {
              title: title.trim(),
              description,
              date,
              time,
              endTime: previewEnd,
              ignoreId: editingTaskId,
            },
            drafts: items,
          }),
        })
        if (active) setServerConflicts(data.conflicts)
      } catch (error) {
        if (active) setServerConflicts(null)
      }
    }, 200)

    return () => {
      active = false
      clearTimeout(handle)
    }
  }, [token, title, description, date, time, previewEnd, items, editingTaskId])

  const resetForm = () => {
    setEditingTaskId(null)
    setTitle('')
    setDescription('')
    setTime('09:00')
    setEndTime('')
    setStatus('')
  }

  const handleAdd = () => {
    if (!canAdd) {
      setStatus(
        previewEnd
          ? 'Title, date, and time are required.'
          : 'Choose a start time that leaves room later the same day.'
      )
      return
    }
    setItems((prev) => [
      ...prev,
      {
        title: title.trim(),
        description: description.trim(),
        date,
        time,
        endTime: previewEnd,
      },
    ])
    setTitle('')
    setDescription('')
    setTime('09:00')
    setEndTime('')
    setStatus('')
  }

  const handleEditSave = async () => {
    if (!editingTaskId) return
    if (!canAdd) {
      setStatus(
        previewEnd
          ? 'Title, date, and time are required.'
          : 'Choose a start time that leaves room later the same day.'
      )
      return
    }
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
          endTime: previewEnd,
        }),
      })
      await loadTasks()
      resetForm()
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
      if (editingTaskId === taskId) resetForm()
      await loadTasks()
    } catch (error) {
      setStatus(error.message)
    } finally {
      setSaving(false)
    }
  }

  const handleRemoveAll = async () => {
    if (!date) return
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    setSaving(true)
    setStatus('')
    try {
      await apiFetch(`/api/tasks?date=${date}`, {
        method: 'DELETE',
        token,
      })
      setConfirmClear(false)
      await loadTasks()
    } catch (error) {
      setStatus(error.message)
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async () => {
    if (!items.length) {
      setStatus('Add at least one task before submitting.')
      setConfirmPublish(false)
      return
    }
    const merged = [
      ...allTasks,
      ...items.map((item, index) => ({
        key: `new-${index}`,
        title: item.title,
        date: item.date,
        time: item.time,
        end_time: item.endTime,
      })),
    ]
    const newConflicts = findConflicts(merged).filter(
      (conflict) => conflict.a.key?.startsWith('new-') || conflict.b.key?.startsWith('new-')
    )
    if (newConflicts.length && !confirmPublish) {
      setConfirmPublish(true)
      return
    }
    setConfirmPublish(false)

    setPublishing(true)
    setStatus('')
    try {
      await apiFetch('/api/tasks', {
        method: 'POST',
        token,
        body: JSON.stringify({ items }),
      })
      setItems([])
      await loadTasks()
      navigate('/schedule')
    } catch (error) {
      setStatus(error.message)
    } finally {
      setPublishing(false)
    }
  }

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <h2>Plan the week</h2>
          <p className="muted">
            Add a task with a time. Overlaps show up immediately, before you publish.
          </p>
        </div>
        <div className="page-actions">
          <button
            className="button ghost"
            type="button"
            onClick={() => {
              setItems([])
              setConfirmPublish(false)
            }}
          >
            Clear drafts
          </button>
          <button className="button ghost" type="button" onClick={handleRemoveAll} disabled={saving}>
            {confirmClear ? `Delete saved tasks on ${date}` : 'Remove saved day'}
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
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label>
            Time
            <input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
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
              <button className="button primary" type="button" onClick={handleEditSave} disabled={saving}>
                Save changes
              </button>
              <button className="button ghost" type="button" onClick={resetForm}>
                Cancel
              </button>
            </>
          ) : (
            <button className="button primary" type="button" onClick={handleAdd}>
              Add task
            </button>
          )}
        </div>
        {previewEnd ? (
          shownConflicts.length ? (
            <div className="status warning">
              {shownConflicts.map((conflict) => describeConflict(conflict, 'candidate')).join(' · ')}
            </div>
          ) : title.trim() ? (
            <p className="live-clear">No overlap at {time}–{previewEnd}.</p>
          ) : (
            <p className="muted">Ends at {previewEnd} if you leave the end time blank.</p>
          )
        ) : (
          <div className="status warning">
            Choose a start time that leaves room later the same day.
          </div>
        )}
        <div className="divider" />
        <div className="existing-section">
          <h3>Saved on {date}</h3>
          {loadingExisting ? (
            <p className="muted">Loading tasks...</p>
          ) : existingTasks.length ? (
            <div className="task-list">
              {existingTasks.map((task) => (
                <div
                  className={`task-item${conflictedIds.has(task.id) ? ' conflict' : ''}`}
                  key={`existing-${task.id}`}
                >
                  <div>
                    <strong>{task.title}</strong>
                    <div className="muted">
                      {task.date} · {task.time}–{task.end_time}
                    </div>
                    {task.description ? <div className="muted">{task.description}</div> : null}
                    {conflictedIds.has(task.id) ? (
                      <div className="conflict-label">Overlap</div>
                    ) : null}
                  </div>
                  <div className="task-actions">
                    <button className="button ghost" type="button" onClick={() => handleEditStart(task)}>
                      Edit
                    </button>
                    <button
                      className="button ghost"
                      type="button"
                      onClick={() => handleDelete(task.id)}
                      disabled={saving}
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
              <div
                className={`task-item${conflictedDrafts.has(`draft-${index}`) ? ' conflict' : ''}`}
                key={`draft-${item.title}-${item.date}-${item.time}-${index}`}
              >
                <div>
                  <strong>{item.title}</strong>
                  <div className="muted">
                    {item.date} · {item.time}–{item.endTime}
                  </div>
                  {item.description ? <div className="muted">{item.description}</div> : null}
                  {conflictedDrafts.has(`draft-${index}`) ? (
                    <div className="conflict-label">Overlap</div>
                  ) : null}
                </div>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== index))}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Draft tasks show up here before you publish them.</p>
        )}
        {confirmPublish ? (
          <div className="status warning">
            These drafts overlap other events. Publish anyway, or change the times first.
          </div>
        ) : null}
        {loadError ? <div className="status error">{loadError}</div> : null}
        {status ? <div className="status error">{status}</div> : null}
        <button
          className="button primary full"
          type="button"
          onClick={handleSubmit}
          disabled={publishing}
        >
          {publishing ? 'Saving schedule...' : confirmPublish ? 'Publish anyway' : 'Publish schedule'}
        </button>
      </div>
      <AiPlanner
        token={token}
        date={date}
        blocked={items}
        onApply={(suggestions) => {
          setItems(suggestions)
          setStatus('')
        }}
      />
    </section>
  )
}
