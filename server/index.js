require('dotenv').config()
const express = require('express')
const cors = require('cors')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const db = require('./db')

const app = express()
const PORT = process.env.PORT || 4000
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me'
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173'

app.use(cors({ origin: CLIENT_ORIGIN }))
app.use(express.json())

const now = () => new Date().toISOString()

const createToken = (user) =>
  jwt.sign({ userId: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' })

const addOneHour = (time) => {
  const [hour, minute] = time.split(':').map(Number)
  const base = new Date(
    `2020-01-01T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
  )
  base.setHours(base.getHours() + 1)
  return base.toTimeString().slice(0, 5)
}

const timeToMinutes = (time) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

const normalizeEndTime = (startTime, endTime) => {
  if (!endTime) {
    return addOneHour(startTime)
  }
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    return addOneHour(startTime)
  }
  return endTime
}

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

app.get('/api/health', (req, res) => {
  res.json({ ok: true })
})

app.post('/api/register', (req, res) => {
  const { email, password } = req.body || {}
  if (!email || !password || password.length < 6) {
    return res.status(400).json({ error: 'Email and password are required.' })
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (existing) {
    return res.status(400).json({ error: 'Account already exists.' })
  }

  const passwordHash = bcrypt.hashSync(password, 10)
  const result = db
    .prepare('INSERT INTO users (email, password_hash, created_at) VALUES (?, ?, ?)')
    .run(email, passwordHash, now())

  const user = { id: result.lastInsertRowid, email }
  const token = createToken(user)
  return res.json({ user, token })
})

app.post('/api/login', (req, res) => {
  const { email, password } = req.body || {}
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' })
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email)
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' })
  }

  const token = createToken(user)
  return res.json({ user: { id: user.id, email: user.email }, token })
})

app.get('/api/me', auth, (req, res) => {
  const user = db
    .prepare('SELECT id, email FROM users WHERE id = ?')
    .get(req.user.userId)
  if (!user) {
    return res.status(404).json({ error: 'User not found.' })
  }
  return res.json({ user })
})

app.post('/api/tasks', auth, (req, res) => {
  const { items } = req.body || {}
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Provide at least one task.' })
  }

  const insert = db.prepare(
    'INSERT INTO tasks (user_id, title, date, time, end_time, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  const transaction = db.transaction((rows) => {
    rows.forEach((item) => {
      if (!item.title || !item.date || !item.time) {
        throw new Error('Each task needs a title, date, and time.')
      }
      const endTime = normalizeEndTime(item.time, item.endTime)
      insert.run(
        req.user.userId,
        item.title,
        item.date,
        item.time,
        endTime,
        item.description || null,
        now()
      )
    })
  })

  try {
    transaction(items)
  } catch (error) {
    return res.status(400).json({ error: error.message })
  }

  return res.json({ ok: true })
})

app.put('/api/tasks/:id', auth, (req, res) => {
  const { id } = req.params
  const { title, description, date, time, endTime } = req.body || {}
  if (!title || !date || !time) {
    return res.status(400).json({ error: 'Title, date, and time are required.' })
  }

  const end_time = normalizeEndTime(time, endTime)
  const result = db
    .prepare(
      'UPDATE tasks SET title = ?, description = ?, date = ?, time = ?, end_time = ? WHERE id = ? AND user_id = ?'
    )
    .run(title, description || null, date, time, end_time, id, req.user.userId)

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Task not found.' })
  }

  return res.json({ ok: true })
})

app.delete('/api/tasks/:id', auth, (req, res) => {
  const { id } = req.params
  const result = db
    .prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?')
    .run(id, req.user.userId)

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Task not found.' })
  }

  return res.json({ ok: true })
})

app.delete('/api/tasks', auth, (req, res) => {
  const { date } = req.query
  if (!date) {
    return res.status(400).json({ error: 'Date is required.' })
  }

  db.prepare('DELETE FROM tasks WHERE date = ? AND user_id = ?').run(date, req.user.userId)
  return res.json({ ok: true })
})

app.get('/api/tasks', auth, (req, res) => {
  const tasks = db
    .prepare(
      'SELECT id, title, date, time, end_time, description FROM tasks WHERE user_id = ? ORDER BY date ASC, time ASC'
    )
    .all(req.user.userId)
    .map((task) => ({
      ...task,
      end_time: task.end_time || addOneHour(task.time),
    }))
  return res.json({ tasks })
})

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`)
})
