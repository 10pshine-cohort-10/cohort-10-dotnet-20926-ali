import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { getSession } from '../auth/session'

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''

/** Calls onChange when tasks change on the server. Returns a function that disconnects. */
export function connectTaskUpdates(onChange) {
  if (!getSession()) return () => {}

  const connection = new HubConnectionBuilder()
    .withUrl(`${BASE_URL}/hubs/tasks`, {
      accessTokenFactory: () => getSession()?.token ?? '',
      withCredentials: false,
    })
    .withAutomaticReconnect()
    .configureLogging(LogLevel.None)
    .build()
  connection.on('tasksChanged', onChange)
  // Changes made while disconnected were missed, so reload after reconnecting.
  connection.onreconnected(onChange)
  // Automatic reconnect does not cover a first attempt that fails, so retry it, waiting longer each time.
  let stopped = false
  let retry
  let delay = 2000
  const start = () =>
    connection.start().then(
      () => {
        // What changed before the connection was up was missed too.
        if (!stopped) onChange()
      },
      () => {
        // Live updates are a convenience: the screens work without them.
        if (stopped) return
        retry = setTimeout(() => {
          started = start()
        }, delay)
        delay = Math.min(delay * 2, 30_000)
      },
    )
  let started = start()

  return () => {
    stopped = true
    clearTimeout(retry)
    void started.then(() => connection.stop())
  }
}
