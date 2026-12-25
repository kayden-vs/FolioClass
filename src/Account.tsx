import { useState } from 'react'
import {
  GraduationCap,
  School,
  ArrowRight,
  LogOut,
  ChevronDown,
  Check,
  RefreshCw,
} from 'lucide-react'
import { db, demoUsers, type Profile } from './data'

export const Brand = () => (
  <span className="brand">
    <img src="./logo.svg" alt="" />
    Folio<span>Class</span>
  </span>
)

export function Login({
  login,
  initialError,
}: {
  login: () => Promise<void>
  initialError: string
}) {
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)
  const [role, setRole] = useState('student')
  return (
    <main className="signin">
      <div className="panel loginPanel">
        <div className="welcomeArt">
          <Brand />
          <img className="loginBot" src="./companion.svg" alt="" />
          <h2>
            Find the answer.
            <br />
            Read the source.
          </h2>
          <p>Explore your books with a question, then jump straight to the page.</p>
        </div>
        <div className="credentials">
          <Brand />
          <h1>Sign in</h1>
          <p>Use your student or teacher account.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const fields = new FormData(e.currentTarget)
              setError('')
              setBusy(true)
              try {
                if (db) {
                  const { error } = await db.auth.signInWithPassword({
                    email: String(fields.get('email')).trim(),
                    password: String(fields.get('password')),
                  })
                  if (error) throw error
                } else localStorage.setItem('fc:user', demoUsers.find((u) => u.role === role)!.id)
                await login()
              } catch (err) {
                setError((err as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            {db ? (
              <>
                <label>
                  Email
                  <input name="email" type="email" autoComplete="email" required />
                </label>
                <label>
                  Password
                  <input name="password" type="password" autoComplete="current-password" required />
                </label>
              </>
            ) : (
              <>
                <small>Local demo account</small>
                <div className="toggle">
                  <button
                    type="button"
                    aria-pressed={role === 'student'}
                    onClick={() => setRole('student')}
                  >
                    <GraduationCap />
                    Student
                  </button>
                  <button
                    type="button"
                    aria-pressed={role === 'teacher'}
                    onClick={() => setRole('teacher')}
                  >
                    <School />
                    Teacher
                  </button>
                </div>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {busy ? 'Signing in…' : db ? 'Sign in' : 'Enter demo'}
              <ArrowRight size={18} />
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}

export function Account({
  user,
  refresh,
  signOut,
}: {
  user: Profile
  refresh: () => void
  signOut: () => void
}) {
  const [menu, setMenu] = useState(false)
  return (
    <div
      className="account"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setMenu(false)
      }}
    >
      <button aria-label="Account menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        <span className="avatar">
          {user.name
            .split(' ')
            .slice(0, 2)
            .map((w) => w.charAt(0).toUpperCase())}
        </span>
        <span>
          <b>{user.name}</b>
          <small>{user.role}</small>
        </span>
        <ChevronDown size={16} />
      </button>
      {menu && (
        <>
          <div className="dismiss" onClick={() => setMenu(false)} />
          <div className="menu panel">
            {!db && (
              <>
                <small>Switch demo account</small>
                {demoUsers.map((u) => (
                  <button
                    key={u.id}
                    onClick={() => {
                      localStorage.setItem('fc:user', u.id)
                      location.reload()
                    }}
                  >
                    {u.role === 'teacher' ? <School size={18} /> : <GraduationCap size={18} />}
                    {u.role}
                    {u.id === user.id && <Check size={16} />}
                  </button>
                ))}
              </>
            )}
            <button
              onClick={() => {
                refresh()
                setMenu(false)
              }}
            >
              <RefreshCw size={16} />
              Refresh library
            </button>
            <button onClick={signOut}>
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  )
}
