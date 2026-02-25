import { Link } from 'react-router-dom'
import { useAuth } from '../auth'

export default function Home() {
  const { token } = useAuth()

  return (
    <section className="page hero">
      <div className="hero-content">
        <span className="chip">Focus by design</span>
        <h1>
          Turn your day into a <span className="accent">precise schedule</span>
        </h1>
        <p>
          Tempo keeps your tasks, meetings, and errands locked into the right time
          so you can move fast without losing clarity.
        </p>
        <div className="hero-actions">
          <Link className="button primary" to={token ? '/tasks' : '/login'}>
            {token ? 'Plan your day' : 'Get started'}
          </Link>
          <Link className="button ghost" to="/schedule">
            View schedule
          </Link>
        </div>
      </div>
      <div className="hero-panel">
        <div className="panel">
          <h3>Today at a glance</h3>
          <ul className="timeline">
            <li>
              <span>09:00</span>
              <span>Team sync</span>
            </li>
            <li>
              <span>11:30</span>
              <span>Design review</span>
            </li>
            <li>
              <span>14:15</span>
              <span>Deep work block</span>
            </li>
            <li>
              <span>17:00</span>
              <span>Wrap + plan tomorrow</span>
            </li>
          </ul>
          <p className="muted">Add your own tasks and keep momentum.</p>
        </div>
      </div>
    </section>
  )
}
