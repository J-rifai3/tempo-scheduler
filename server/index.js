require('dotenv').config()
const express = require('express')
const cors = require('cors')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const db = require('./db')
const { conflictsInvolving, findConflicts } = require('./conflicts')
const { suggestSchedule } = require('./suggest')
const { normalizeEmail, normalizeEndTime, parseDate, parseTime, weekDatesFrom } = require('./time')

const durationMinutes = (task) => {
  const start = parseTime(task.time)
  const end = parseTime(task.end_time || '')
  if (!start || !end) return 60
  return Math.max(15, Math.min(240, end.minutes - start.minutes))
}

const redoSummary = (plan, before) => {
  const previous = new Map(before.map((task) => [String(task.id), task]))
  const moved = plan.suggestions.filter((item) => {
    const prior = previous.get(String(item.id))
    return prior && (prior.date !== item.date || prior.time !== item.time)
  }).length
  const actor = plan.source === 'groq' ? 'Groq' : 'The built-in planner'
  const action = moved
    ? `${actor} moved ${moved} ${moved === 1 ? 'event' : 'events'}.`
    : `${actor} kept this week. Those times were already the best fit.`
  if (plan.warning === 'GROQ_API_KEY is not set.') {
    return `${action} Set GROQ_API_KEY on the server to let Groq choose the times.`
  }
  if (plan.source !== 'groq' && plan.warning) {
    return `${action} Groq could not answer, so the built-in planner did.`
  }
  return action
}

const app = express()
const PORT = process.env.PORT || 4000
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me'
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173'

app.use(cors({ origin: CLIENT_ORIGIN }))
app.use(express.json())

const now = () => new Date().toISOString()

const createToken = (user) =>
  jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' })

const auth = (req, res, next) => {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) {
    return res.status(401).json({ error: 'Missing token' })
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET)
    return next()
  } catch (error) {
    return res.status(401).json({ error: 'Invalid token' })
  }
}

const readSlot = (item) => {
  const date = parseDate(item?.date || '')
  const time = parseTime(item?.time || '')
  if (!date || !time) {
    return { error: 'Each task needs a valid date and time.' }
  }
  const endTime = normalizeEndTime(time.label, item?.endTime || item?.end_time)
  const end = parseTime(endTime || '')
  if (!end || end.minutes <= time.minutes) {
    return { error: 'Choose a start time that leaves room later the same day.' }
  }
  const title = typeof item?.title === 'string' ? item.title.trim().slice(0, 200) : ''
  const description =
    typeof item?.description === 'string' ? item.description.trim().slice(0, 2000) : ''
  return {
    value: {
      title,
      description,
      date,
      time: time.label,
      endTime: end.label,
    },
  }
}

const readTaskInput = (item) => {
  const slot = readSlot(item)
  if (slot.error) return slot
  if (!slot.value.title) {
    return { error: 'Each task needs a title, date, and time.' }
  }
  return slot
}

const mapTask = (task) => ({
  id: Number(task.id),
  title: task.title,
  date: task.date,
  time: parseTime(task.time)?.label || task.time,
  end_time: normalizeEndTime(task.time, task.end_time),
  description: task.description,
})

const listTasks = (userId, { date, from, to } = {}) => {
  let query =
    'SELECT id, title, date, time, end_time, description FROM tasks WHERE user_id = ?'
  const params = [userId]
  if (date) {
    query += ' AND date = ?'
    params.push(date)
  } else if (from && to) {
    query += ' AND date >= ? AND date <= ?'
    params.push(from, to)
  }
  query += ' ORDER BY date ASC, time ASC'
  return db
    .prepare(query)
    .all(...params)
    .map(mapTask)
}

const readDrafts = (drafts) => {
  if (!Array.isArray(drafts)) return []
  return drafts
    .slice(0, 50)
    .map((draft, index) => {
      const parsed = readSlot(draft)
      if (parsed.error) return null
      return {
        id: null,
        key: `draft-${index}`,
        title: parsed.value.title || 'Draft',
        date: parsed.value.date,
        time: parsed.value.time,
        end_time: parsed.value.endTime,
      }
    })
    .filter(Boolean)
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'TempoScheduler', storage: 'sqlite' })
})

app.post('/api/register', (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' })
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Enter a valid email address.' })
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' })
  }

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email)
  if (existing) {
    return res.status(400).json({ error: 'Account already exists.' })
  }

  const passwordHash = bcrypt.hashSync(password, 10)
  const result = db
    .prepare('INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)')
    .run(email, passwordHash, now())

  const user = { id: Number(result.lastInsertRowid), email }
  const token = createToken(user)
  return res.json({ user, token })
})

app.post('/api/login', (req, res) => {
  const email = normalizeEmail(req.body?.email)
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' })
  }

  const user = db
    .prepare('SELECT * FROM users WHERE lower(email) = ? ORDER BY id ASC')
    .get(email)
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' })
  }

  const token = createToken({ id: user.id, email: user.email })
  return res.json({ user: { id: Number(user.id), email: user.email }, token })
})

app.get('/api/me', auth, (req, res) => {
  const user = db
    .prepare('SELECT id, email FROM users WHERE id = ?')
    .get(req.user.userId)
  if (!user) {
    return res.status(404).json({ error: 'User not found.' })
  }
  return res.json({ user: { id: Number(user.id), email: user.email } })
})

app.get('/api/tasks', auth, (req, res) => {
  const date = parseDate(req.query.date || '')
  const from = parseDate(req.query.from || '')
  const to = parseDate(req.query.to || '')
  const tasks = listTasks(
    req.user.userId,
    date ? { date } : from && to ? { from, to } : {}
  )
  return res.json({ tasks, conflicts: findConflicts(tasks) })
})

app.get('/api/tasks/:id', auth, (req, res) => {
  const task = db
    .prepare(
      'SELECT id, title, date, time, end_time, description FROM tasks WHERE id = ? AND user_id = ?'
    )
    .get(req.params.id, req.user.userId)
  if (!task) {
    return res.status(404).json({ error: 'Task not found.' })
  }
  return res.json({ task: mapTask(task) })
})

app.post('/api/tasks', auth, (req, res) => {
  const { items } = req.body || {}
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Provide at least one task.' })
  }

  const parsed = items.map(readTaskInput)
  const invalid = parsed.find((item) => item.error)
  if (invalid) {
    return res.status(400).json({ error: invalid.error })
  }

  const insert = db.prepare(
    'INSERT INTO tasks (user_id, title, date, time, end_time, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  const transaction = db.transaction((rows) => {
    rows.forEach((item) => {
      insert.run(
        req.user.userId,
        item.title,
        item.date,
        item.time,
        item.endTime,
        item.description || null,
        now()
      )
    })
  })

  transaction(parsed.map((item) => item.value))
  const tasks = listTasks(req.user.userId)
  return res.json({ ok: true, conflicts: findConflicts(tasks) })
})

app.put('/api/tasks/:id', auth, (req, res) => {
  const parsed = readTaskInput(req.body || {})
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error })
  }

  const { title, description, date, time, endTime } = parsed.value
  const result = db
    .prepare(
      'UPDATE tasks SET title = ?, description = ?, date = ?, time = ?, end_time = ? WHERE id = ? AND user_id = ?'
    )
    .run(title, description || null, date, time, endTime, req.params.id, req.user.userId)

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Task not found.' })
  }

  const tasks = listTasks(req.user.userId)
  return res.json({ ok: true, conflicts: findConflicts(tasks) })
})

app.delete('/api/tasks/:id', auth, (req, res) => {
  const result = db
    .prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.userId)

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Task not found.' })
  }

  return res.json({ ok: true, conflicts: findConflicts(listTasks(req.user.userId)) })
})

app.delete('/api/tasks', auth, (req, res) => {
  const date = parseDate(req.query.date || '')
  if (!date) {
    return res.status(400).json({ error: 'A valid date is required.' })
  }

  db.prepare('DELETE FROM tasks WHERE date = ? AND user_id = ?').run(date, req.user.userId)
  return res.json({ ok: true })
})

app.get('/api/week', auth, (req, res) => {
  const dates = weekDatesFrom(req.query.start)
  const tasks = listTasks(req.user.userId, { from: dates[0], to: dates[6] })
  return res.json({
    start: dates[0],
    end: dates[6],
    tasks,
    conflicts: findConflicts(tasks),
  })
})

app.get('/api/conflicts', auth, (req, res) => {
  const date = parseDate(req.query.date || '')
  const from = parseDate(req.query.from || '')
  const to = parseDate(req.query.to || '')
  const tasks = listTasks(req.user.userId, date ? { date } : from && to ? { from, to } : {})
  return res.json({ conflicts: findConflicts(tasks) })
})

app.post('/api/conflicts/check', auth, (req, res) => {
  const { candidate, drafts } = req.body || {}
  const stored = listTasks(req.user.userId)
  const draftTasks = readDrafts(drafts)
  const ignoreId = candidate?.ignoreId
  const pool = stored.filter((task) => String(task.id) !== String(ignoreId ?? ''))

  if (candidate) {
    const parsed = readSlot(candidate)
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error })
    }
    const conflicts = conflictsInvolving(
      {
        key: 'candidate',
        title: parsed.value.title || 'New task',
        date: parsed.value.date,
        time: parsed.value.time,
        end_time: parsed.value.endTime,
      },
      [...pool, ...draftTasks]
    )
    return res.json({ conflicts })
  }

  return res.json({ conflicts: findConflicts([...pool, ...draftTasks]) })
})

app.post('/api/schedule/redo', auth, async (req, res) => {
  try {
    const dates = weekDatesFrom(req.body?.weekStart)
    const weekTasks = listTasks(req.user.userId, { from: dates[0], to: dates[6] })
    if (!weekTasks.length) {
      return res.status(400).json({ error: 'Nothing on this week to redo.' })
    }

    const plan = await suggestSchedule({
      mode: 'redo',
      weekStart: dates[0],
      workStart: req.body?.workStart,
      workEnd: req.body?.workEnd,
      existing: [],
      tasks: weekTasks.map((task) => ({
        id: String(task.id),
        title: task.title,
        description: task.description || '',
        durationMinutes: durationMinutes(task),
        preferredDate: task.date,
        currentDate: task.date,
        currentTime: task.time,
      })),
    })

    const update = db.prepare(
      'UPDATE tasks SET date = ?, time = ?, end_time = ? WHERE id = ? AND user_id = ?'
    )
    const apply = db.transaction((rows) => {
      rows.forEach((row) => {
        update.run(row.date, row.time, row.endTime, Number(row.id), req.user.userId)
      })
    })
    apply(plan.suggestions)

    const tasks = listTasks(req.user.userId)
    const week = tasks.filter((task) => task.date >= dates[0] && task.date <= dates[6])
    return res.json({
      source: plan.source,
      warning: plan.warning || '',
      summary: redoSummary(plan, weekTasks),
      tasks,
      week,
      conflicts: findConflicts(week),
    })
  } catch (error) {
    const status = error.status || 500
    return res.status(status).json({ error: error.message || 'Could not redo this week.' })
  }
})

app.post('/api/schedule/suggest', auth, async (req, res) => {
  try {
    const existing = listTasks(req.user.userId)
    const result = await suggestSchedule({
      tasks: req.body?.tasks,
      blocked: req.body?.blocked,
      weekStart: req.body?.weekStart,
      workStart: req.body?.workStart,
      workEnd: req.body?.workEnd,
      existing,
    })
    return res.json(result)
  } catch (error) {
    const status = error.status || 500
    return res.status(status).json({ error: error.message || 'Could not build a schedule.' })
  }
})

app.use((error, req, res, next) => {
  console.error(error)
  res.status(500).json({ error: 'Something went wrong.' })
})

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`)
})
