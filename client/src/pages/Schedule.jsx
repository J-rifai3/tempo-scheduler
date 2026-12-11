import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../api'
import { useAuth } from '../auth'
import { useTasks } from '../tasks-store'
import {
  addDays,
  describeConflict,
  findConflicts,
  layoutDayTasks,
  normalizeEndTime,
  parseISODate,
  startOfWeek,
  todayLocal,
  toISODate,
} from '../time'

const formatDate = (value) => {
  const [year, month, day] = value.split('-')
  return new Date(`${year}-${month}-${day}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}

const formatDayHeader = (value) => {
  const [year, month, day] = value.split('-')
  return new Date(`${year}-${month}-${day}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

const formatHour = (hour) =>
  new Date(`2020-01-01T${String(hour).padStart(2, '0')}:00:00`).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })

const formatWeekRange = (startDate) => {
  const endDate = addDays(startDate, 6)
  const options = { month: 'short', day: 'numeric' }
  return `${startDate.toLocaleDateString(undefined, options)} – ${endDate.toLocaleDateString(undefined, options)}`
}

const timeToMinutes = (time) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

export default function Schedule() {
  const { token } = useAuth()
  const { tasks: allTasks, ready, error, notice, redoWeek, reload } = useTasks()
  const [status, setStatus] = useState('')
  const [redoing, setRedoing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [weekStart, setWeekStart] = useState(() => {
    const stored = localStorage.getItem('sched_active_date')
    const baseDate = stored ? parseISODate(stored) : new Date()
    return startOfWeek(baseDate)
  })

  const weekKey = toISODate(weekStart)
  const today = todayLocal()
  const selected = allTasks.find((task) => task.id === selectedId) || null

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, index) => toISODate(addDays(weekStart, index))),
    [weekStart]
  )
  const planDate = weekDates.includes(today) ? today : weekKey

  useEffect(() => {
    const stored = localStorage.getItem('sched_active_date')
    if (stored && weekDates.includes(stored)) return
    localStorage.setItem('sched_active_date', planDate)
  }, [planDate, weekDates])

  const tasks = useMemo(
    () => allTasks.filter((task) => weekDates.includes(task.date)),
    [allTasks, weekDates]
  )

  const conflicts = useMemo(() => findConflicts(tasks), [tasks])

  const grouped = useMemo(() => {
    const map = {}
    weekDates.forEach((date) => {
      map[date] = []
    })
    tasks.forEach((task) => {
      if (map[task.date]) map[task.date].push(task)
    })
    return map
  }, [tasks, weekDates])

  const timeRange = useMemo(() => {
    if (!tasks.length) return { start: 8, end: 18 }
    const starts = tasks.map((task) => timeToMinutes(task.time))
    const ends = tasks.map((task) => timeToMinutes(normalizeEndTime(task.time, task.end_time)))
    const min = Math.min(...starts, 8 * 60)
    const max = Math.max(...ends, 18 * 60)
    return {
      start: Math.max(0, Math.floor(min / 60)),
      end: Math.min(24, Math.ceil(max / 60)),
    }
  }, [tasks])

  const hours = useMemo(() => {
    const slots = []
    const lastHour = Math.min(23, timeRange.end)
    for (let hour = timeRange.start; hour <= lastHour; hour += 1) {
      slots.push(hour)
    }
    return slots
  }, [timeRange])

  const conflictIds = useMemo(() => {
    const ids = new Set()
    conflicts.forEach((conflict) => {
      if (conflict.a.id != null) ids.add(conflict.a.id)
      if (conflict.b.id != null) ids.add(conflict.b.id)
    })
    return ids
  }, [conflicts])

  const selectedConflicts = selected
    ? conflicts.filter((conflict) => conflict.a.id === selected.id || conflict.b.id === selected.id)
    : []

  const hourHeight = 48
  const startMinutes = timeRange.start * 60

  const handleRemove = async () => {
    if (!selected) return
    setRemoving(true)
    setStatus('')
    try {
      await apiFetch(`/api/tasks/${selected.id}`, {
        method: 'DELETE',
        token,
      })
      setSelectedId(null)
      await reload()
    } catch (requestError) {
      setStatus(requestError.message)
    } finally {
      setRemoving(false)
    }
  }

  const handleRedo = async () => {
    setRedoing(true)
    setStatus('')
    try {
      await redoWeek(weekKey)
      setSelectedId(null)
    } catch (requestError) {
      setStatus(requestError.message)
    } finally {
      setRedoing(false)
    }
  }

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <h2>Your week</h2>
          <p className="muted">Week of {formatWeekRange(weekStart)}</p>
        </div>
        <div className="week-controls">
          <div className="week-nav">
            <button className="button ghost" type="button" onClick={() => setWeekStart(addDays(weekStart, -7))}>
              Previous
            </button>
            <button className="button ghost" type="button" onClick={() => setWeekStart(startOfWeek(new Date()))}>
              This week
            </button>
            <button className="button ghost" type="button" onClick={() => setWeekStart(addDays(weekStart, 7))}>
              Next
            </button>
          </div>
          <button
            className="button primary"
            type="button"
            onClick={handleRedo}
            disabled={redoing || !tasks.length}
          >
            {redoing ? 'Asking Groq...' : 'Redo'}
          </button>
          <Link className="button ghost" to={`/tasks?date=${planDate}`}>
            Add tasks
          </Link>
        </div>
      </div>
      <div className="panel">
        {!ready ? (
          <div className="center">
            <div className="loader" />
            <p>Loading schedule...</p>
          </div>
        ) : !tasks.length ? (
          <div className="empty-state">
            <h3>No tasks this week</h3>
            <p className="muted">Add tasks, or let the scheduler place a list for you.</p>
            <Link className="button primary" to={`/tasks?date=${planDate}`}>
              Plan the week
            </Link>
          </div>
        ) : (
          <>
            {status || error ? <div className="status error">{status || error}</div> : null}
            {notice ? <p className="redo-note">{notice}</p> : null}
            {conflicts.length ? (
              <div className="status warning">
                {conflicts.length === 1 ? '1 overlap this week. ' : `${conflicts.length} overlaps this week. `}
                {conflicts
                  .slice(0, 3)
                  .map((conflict) => describeConflict(conflict))
                  .join(' · ')}
              </div>
            ) : (
              <p className="live-clear">No overlapping events this week.</p>
            )}
            <div className="calendar-wrapper">
              <div className="calendar">
                <div className="calendar-header">
                  <div className="calendar-time-header">Time</div>
                  {weekDates.map((date) => (
                    <Link
                      className={`calendar-day-header${date === today ? ' today' : ''}`}
                      key={`header-${date}`}
                      to={`/tasks?date=${date}`}
                    >
                      {formatDayHeader(date)}
                    </Link>
                  ))}
                </div>
                <div className="calendar-body">
                  <div className="calendar-times">
                    {hours.map((hour) => (
                      <div className="calendar-time" key={`time-${hour}`}>
                        {formatHour(hour)}
                      </div>
                    ))}
                  </div>
                  {weekDates.map((date) => (
                    <div className="calendar-day-column" key={`col-${date}`}>
                      <div className="calendar-day-grid" style={{ height: `${hours.length * hourHeight}px` }}>
                        {hours.map((hour) => (
                          <div className="calendar-hour-row" key={`row-${date}-${hour}`} />
                        ))}
                        {layoutDayTasks(grouped[date]).map((entry) => {
                          const { task, start, end, column, columns } = entry
                          const top = ((start - startMinutes) / 60) * hourHeight
                          const height = Math.max(24, ((end - start) / 60) * hourHeight - 4)
                          const width = `calc(${100 / columns}% - 12px)`
                          const left = `calc(${(100 / columns) * column}% + 6px)`
                          const conflicting = conflictIds.has(task.id)
                          return (
                            <button
                              className={`calendar-event${conflicting ? ' conflict' : ''}`}
                              key={task.id}
                              type="button"
                              style={{ top: `${top}px`, height: `${height}px`, width, left, right: 'auto' }}
                              onClick={() => setSelectedId(task.id)}
                            >
                              <span className="event-title">{task.title}</span>
                              <span className="event-time">{task.time}</span>
                              {task.description ? <span className="event-desc">{task.description}</span> : null}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {selected ? (
              <div className="modal-backdrop" onClick={() => setSelectedId(null)}>
                <div className="modal" onClick={(event) => event.stopPropagation()}>
                  <div className="modal-header">
                    <h3>Event details</h3>
                    <button className="button ghost" type="button" onClick={() => setSelectedId(null)}>
                      Close
                    </button>
                  </div>
                  <div className="modal-body">
                    <div>
                      <span className="muted">Title</span>
                      <p>{selected.title}</p>
                    </div>
                    <div>
                      <span className="muted">Date</span>
                      <p>{formatDate(selected.date)}</p>
                    </div>
                    <div>
                      <span className="muted">Time</span>
                      <p>
                        {selected.time}–{normalizeEndTime(selected.time, selected.end_time)}
                      </p>
                    </div>
                    <div>
                      <span className="muted">Description</span>
                      <p>{selected.description || 'No description provided.'}</p>
                    </div>
                    {selectedConflicts.length ? (
                      <div className="status warning">
                        {selectedConflicts.map((conflict) => describeConflict(conflict, selected.id)).join(' ')}
                      </div>
                    ) : (
                      <p className="live-clear">No overlap with another event.</p>
                    )}
                    <button
                      className="button primary"
                      type="button"
                      onClick={handleRemove}
                      disabled={removing}
                    >
                      {removing ? 'Removing...' : 'Remove'}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  )
}
