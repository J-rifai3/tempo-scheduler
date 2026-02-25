import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../api'
import { useAuth } from '../auth'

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
  new Date(`2020-01-01T${String(hour).padStart(2, '0')}:00:00`).toLocaleTimeString(
    undefined,
    { hour: 'numeric', minute: '2-digit' }
  )

const toISODate = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const parseISODate = (value) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

const addDays = (date, amount) => {
  const next = new Date(date)
  next.setDate(next.getDate() + amount)
  return next
}

const startOfWeek = (date) => {
  const current = new Date(date)
  const day = current.getDay()
  const diff = (day + 6) % 7
  current.setDate(current.getDate() - diff)
  current.setHours(0, 0, 0, 0)
  return current
}

const formatWeekRange = (startDate) => {
  const endDate = addDays(startDate, 6)
  const options = { month: 'short', day: 'numeric' }
  const startLabel = startDate.toLocaleDateString(undefined, options)
  const endLabel = endDate.toLocaleDateString(undefined, options)
  return `${startLabel} - ${endLabel}`
}

const timeToMinutes = (time) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

const addOneHour = (time) => {
  const [hour, minute] = time.split(':').map(Number)
  const base = new Date(
    `2020-01-01T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
  )
  base.setHours(base.getHours() + 1)
  return base.toTimeString().slice(0, 5)
}

const normalizeEndTime = (task) => {
  const endTime = task.end_time || task.endTime
  if (!endTime) return addOneHour(task.time)
  const start = timeToMinutes(task.time)
  const end = timeToMinutes(endTime)
  if (end <= start) return addOneHour(task.time)
  return endTime
}

const layoutDayTasks = (tasks) => {
  const sorted = [...tasks].sort((a, b) => a.time.localeCompare(b.time))
  const active = []
  const positioned = []

  sorted.forEach((task) => {
    const start = timeToMinutes(task.time)
    const end = timeToMinutes(normalizeEndTime(task))

    active.forEach((item) => {
      if (item.end <= start) {
        item.done = true
      }
    })
    const available = active.filter((item) => !item.done)
    active.splice(0, active.length, ...available)

    const usedColumns = new Set(active.map((item) => item.column))
    let column = 0
    while (usedColumns.has(column)) column += 1

    const entry = {
      task,
      start,
      end,
      column,
      overlapGroup: new Set([column]),
    }

    active.forEach((item) => {
      item.overlapGroup.add(column)
      entry.overlapGroup.add(item.column)
    })

    active.push(entry)
    positioned.push(entry)
  })

  return positioned.map((entry) => ({
    ...entry,
    columns: Math.max(...[...entry.overlapGroup]) + 1,
  }))
}

export default function Schedule() {
  const { token } = useAuth()
  const [tasks, setTasks] = useState([])
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [weekStart, setWeekStart] = useState(() => {
    const stored = localStorage.getItem('sched_active_date')
    const baseDate = stored ? parseISODate(stored) : new Date()
    return startOfWeek(baseDate)
  })

  useEffect(() => {
    let active = true

    async function loadTasks() {
      setLoading(true)
      setStatus('')
      try {
        const data = await apiFetch('/api/tasks', { token })
        if (active) {
          setTasks(data.tasks)
        }
      } catch (error) {
        if (active) {
          setStatus(error.message)
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadTasks()
    return () => {
      active = false
    }
  }, [token])

  const weekDates = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => toISODate(addDays(weekStart, index)))
  }, [weekStart])

  const tasksInWeek = useMemo(() => {
    const weekSet = new Set(weekDates)
    return tasks.filter((task) => weekSet.has(task.date))
  }, [tasks, weekDates])

  const grouped = useMemo(() => {
    const map = {}
    weekDates.forEach((date) => {
      map[date] = []
    })
    tasksInWeek.forEach((task) => {
      map[task.date].push(task)
    })
    return map
  }, [tasksInWeek, weekDates])

  const timeRange = useMemo(() => {
    if (!tasksInWeek.length) {
      return { start: 8, end: 18 }
    }
    const starts = tasksInWeek.map((task) => timeToMinutes(task.time))
    const ends = tasksInWeek.map((task) => timeToMinutes(normalizeEndTime(task)))
    const min = Math.min(...starts, 6 * 60)
    const max = Math.max(...ends, 20 * 60)
    return {
      start: Math.floor(min / 60),
      end: Math.ceil(max / 60) + 1,
    }
  }, [tasksInWeek])

  const hours = useMemo(() => {
    const slots = []
    for (let hour = timeRange.start; hour <= timeRange.end; hour += 1) {
      slots.push(hour)
    }
    return slots
  }, [timeRange])

  const hourHeight = 64
  const minBlockHeight = 44
  const startMinutes = timeRange.start * 60

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <h2>Your schedule</h2>
          <p className="muted">Week of {formatWeekRange(weekStart)}</p>
        </div>
        <div className="week-controls">
          <button
            className="button ghost"
            type="button"
            onClick={() => setWeekStart(addDays(weekStart, -7))}
          >
            Previous
          </button>
          <button
            className="button ghost"
            type="button"
            onClick={() => setWeekStart(startOfWeek(new Date()))}
          >
            This week
          </button>
          <button
            className="button ghost"
            type="button"
            onClick={() => setWeekStart(addDays(weekStart, 7))}
          >
            Next
          </button>
          <Link className="button primary" to="/tasks">
            Add tasks
          </Link>
        </div>
      </div>
      <div className="panel">
        {loading ? (
          <div className="center">
            <div className="loader" />
            <p>Loading schedule...</p>
          </div>
        ) : status ? (
          <div className="status error">{status}</div>
        ) : !tasksInWeek.length ? (
          <div className="empty-state">
            <h3>No tasks this week</h3>
            <p className="muted">
              Start by adding tasks and they will show up here.
            </p>
            <Link className="button primary" to="/tasks">
              Create schedule
            </Link>
          </div>
        ) : (
          <>
            <div className="calendar-wrapper">
              <div className="calendar">
                <div className="calendar-header">
                  <div className="calendar-time-header">Time</div>
                  {weekDates.map((date) => (
                    <div
                      className={`calendar-day-header${
                        localStorage.getItem('sched_active_date') === date
                          ? ' active'
                          : ''
                      }`}
                      key={`header-${date}`}
                    >
                      {formatDayHeader(date)}
                    </div>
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
                      <div
                        className="calendar-day-grid"
                        style={{ height: `${hours.length * hourHeight}px` }}
                      >
                        {hours.map((hour) => (
                          <div className="calendar-hour-row" key={`row-${date}-${hour}`} />
                        ))}
                        {layoutDayTasks(grouped[date]).map((entry) => {
                            const { task, start, end, column, columns } = entry
                            const top = ((start - startMinutes) / 60) * hourHeight
                            const duration = Math.max(30, end - start)
                            const height = Math.max(
                              minBlockHeight,
                              (duration / 60) * hourHeight - 6
                            )
                            const width = `calc(${100 / columns}% - 12px)`
                            const left = `calc(${(100 / columns) * column}% + 6px)`
                            return (
                              <button
                                className="calendar-event"
                                key={task.id}
                                type="button"
                                style={{
                                  top: `${top}px`,
                                  height: `${height}px`,
                                  width,
                                  left,
                                  right: 'auto',
                                }}
                                onClick={() => setSelected(task)}
                              >
                                <span className="event-time">{task.time}</span>
                                <span className="event-title">{task.title}</span>
                                {task.description ? (
                                  <span className="event-desc">{task.description}</span>
                                ) : null}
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
              <div className="modal-backdrop" onClick={() => setSelected(null)}>
                <div className="modal" onClick={(event) => event.stopPropagation()}>
                  <div className="modal-header">
                    <h3>Event details</h3>
                    <button
                      className="button ghost"
                      type="button"
                      onClick={() => setSelected(null)}
                    >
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
                        {selected.time} - {normalizeEndTime(selected)}
                      </p>
                    </div>
                    <div>
                      <span className="muted">Description</span>
                      <p>{selected.description || 'No description provided.'}</p>
                    </div>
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
