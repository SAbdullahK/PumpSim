// Pure helpers: turn the per-vehicle log into "what is happening at time t".

export const OPEN_MIN = 8 * 60 // the logged day starts at 08:00
const BALK_WINDOW = 1.2 // simulated minutes a turning-away vehicle stays visible
const LEAVE_WINDOW = 0.8 // simulated minutes a finished vehicle stays visible while driving off

export const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '–')
export const pct = (x) => `${(x * 100).toFixed(1)}%`

export function fmtClock(t) {
  const m = Math.floor(OPEN_MIN + t)
  const h = Math.floor(m / 60) % 24
  return `${String(h).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** State of the station at simulated minute t. `vehicles` must be in arrival order. */
export function snapshot(vehicles, t) {
  const waiting = { Petrol: [], 'High Octane': [] }
  const fueling = []
  const leaving = []
  const balking = []
  const byType = { Bike: 0, Car: 0, Rickshaw: 0 }
  let arrived = 0, served = 0, left = 0, started = 0, waitSum = 0

  for (const v of vehicles) {
    if (v.arrivalMin > t) break
    arrived++
    if (v.status.startsWith('Left')) {
      left++
      if (t - v.arrivalMin < BALK_WINDOW) balking.push(v)
      continue
    }
    if (v.startMin != null && v.startMin <= t) {
      started++
      waitSum += v.waitMin
      if (v.endMin != null && v.endMin <= t) {
        served++
        byType[v.vehicle] = (byType[v.vehicle] ?? 0) + 1
        if (t - v.endMin < LEAVE_WINDOW) leaving.push(v)
      } else {
        fueling.push(v)
      }
    } else {
      waiting[v.pool].push(v)
    }
  }
  return {
    waiting, fueling, leaving, balking, byType, arrived, served, left,
    avgWait: started ? waitSum / started : 0,
    waitingNow: waiting.Petrol.length + waiting['High Octane'].length,
  }
}

/** Vehicles finished per 30 minutes, counting only what has finished by time t. */
export function servedBuckets(vehicles, t, maxT) {
  const n = Math.ceil(maxT / 30)
  const out = Array.from({ length: n }, (_, i) => ({ label: fmtClock(i * 30), served: 0 }))
  for (const v of vehicles) {
    if (v.endMin != null && v.endMin <= t) {
      const b = Math.min(n - 1, Math.floor(v.endMin / 30))
      out[b].served++
    }
  }
  return out
}

/** Chronological story of the run: arrivals, fuelling starts, departures, turn-aways. */
export function buildEvents(vehicles) {
  const ev = []
  for (const v of vehicles) {
    const name = `${v.vehicle} #${v.id}`
    ev.push({ t: v.arrivalMin, o: 0, text: `${name} arrives at ${v.pool.toLowerCase()}` })
    if (v.status.startsWith('Left'))
      ev.push({ t: v.arrivalMin, o: 1, text: `${name} sees a long queue and leaves`, bad: true })
    if (v.startMin != null)
      ev.push({ t: v.startMin, o: 2, text: `${name} starts fuelling at pump ${v.pump} after ${fmt(v.waitMin, 1)} min` })
    if (v.endMin != null) ev.push({ t: v.endMin, o: 3, text: `${name} finishes and drives off` })
  }
  return ev.sort((a, b) => a.t - b.t || a.o - b.o)
}

export function downloadCsv(vehicles) {
  const cols = ['id', 'vehicle', 'fuel', 'pool', 'arrivalMin', 'pump', 'startMin', 'waitMin', 'endMin', 'status']
  const lines = [cols.join(',')]
  for (const v of vehicles) lines.push(cols.map((c) => v[c] ?? '').join(','))
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'simulated_vehicles.csv'
  a.click()
  URL.revokeObjectURL(url)
}
