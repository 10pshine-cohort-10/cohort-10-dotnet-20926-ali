// The signed-in session is held in memory, so requests never wait on storage.
// localStorage is only touched on load, sign-in, sign-out and cross-tab changes.
const STORAGE_KEY = 'tm_session'
const listeners = new Set()

const isLive = (session) => Boolean(session?.token && session.user) && Date.parse(session.expiresAt) > Date.now()

function readStored() {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return isLive(session) ? session : null
  } catch {
    return null
  }
}

let current = readStored()

function update(session) {
  current = session
  listeners.forEach((listener) => listener())
}

export const getSession = () => current

function forget() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage may be blocked; the session in memory is what counts.
  }
}

export function saveSession({ token, expiresAt, userId, fullName, email, role }) {
  const session = { token, expiresAt, user: { id: userId, fullName, email, role } }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Storage may be full or blocked; the sign-in still lasts until the page is closed.
    forget()
  }
  update(session)
}

export function clearSession() {
  forget()
  update(null)
}

// Ends the session of an expired or rejected token. Another tab may have stored a newer one
// whose storage event has not arrived yet; that one is picked up instead of being deleted.
export function endSession(token) {
  const stored = readStored()
  if (stored && stored.token !== token) update(stored)
  else clearSession()
}

export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Another tab signed in or out.
window.addEventListener('storage', (event) => {
  if (event.key === null || event.key === STORAGE_KEY) update(readStored())
})
