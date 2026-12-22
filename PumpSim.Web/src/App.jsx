import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import QueueModels from './QueueModels.jsx'
import PumpUsage from './PumpUsage.jsx'
import Forecourt from './Forecourt.jsx'
import { SettingsPanel } from './inputs.jsx'
import TestsPage from './TestsPage.jsx'
import ComparePage from './ComparePage.jsx'
import InsightsPage from './InsightsPage.jsx'
import {
  buildEvents, downloadCsv, fmt, fmtClock, pct, servedBuckets, snapshot,
} from './derive.js'

const SPEEDS = [1, 5, 20, 60] // simulated minutes per real second

// ---------- playback ----------

function usePlayback(maxT) {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(5)
  const tRef = useRef(0)

  const go = useCallback((nt) => { tRef.current = nt; setT(nt) }, [])

  useEffect(() => {
    if (!playing) return undefined
    let id
    let last = performance.now()
    let acc = 0
    const tick = (now) => {
      acc += (now - last) / 1000
      last = now
      if (acc >= 0.05) { // about 20 updates a second is plenty and keeps charts cheap
        const nt = Math.min(maxT, tRef.current + acc * speed)
        acc = 0
        go(nt)
        if (nt >= maxT) { setPlaying(false); return }
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, speed, maxT, go])

  const toggle = () => {
    if (!playing && tRef.current >= maxT) go(0)
    setPlaying((p) => !p)
  }
  const reset = () => { setPlaying(false); go(0) }
  return { t, go, playing, setPlaying, speed, setSpeed, toggle, reset }
}

function useCompact() {
  const q = '(max-width: 560px)'
  const [c, setC] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const f = () => setC(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return c
}

// ---------- pieces ----------

function Transport({ pb, maxT }) {
  const { t, playing, speed } = pb
  const status = playing ? `Playing at ${speed}×` : t >= maxT ? 'Day finished' : t > 0 ? 'Paused' : 'Ready'
  return (
    <div className="transport" role="group" aria-label="Playback controls">
      <button className="btn primary play" onClick={pb.toggle} aria-label={playing ? 'Pause' : 'Play'}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          {playing ? <path d="M6 5h4v14H6zM14 5h4v14h-4z" /> : <path d="M7 4.5v15l12-7.5z" />}
        </svg>
        <span>{playing ? 'Pause' : t >= maxT ? 'Replay' : 'Play'}</span>
      </button>
      <button className="btn" onClick={pb.reset} disabled={t === 0 && !playing}>Restart</button>
      <div className="speeds" role="radiogroup" aria-label="Playback speed">
        {SPEEDS.map((s) => (
          <button key={s} role="radio" aria-checked={speed === s} className={speed === s ? 'on' : ''}
            onClick={() => pb.setSpeed(s)} title={`${s} simulated minute${s > 1 ? 's' : ''} per second`}>{s}×</button>
        ))}
      </div>
      <input className="scrub" type="range" min="0" max={maxT} step="0.1" value={t}
        aria-label="Time of day" aria-valuetext={fmtClock(t)}
        onChange={(e) => pb.go(parseFloat(e.target.value))} />
      <div className="clock" aria-live="off">
        <span className="time">{fmtClock(t)}</span>
        <span className="status">{status}</span>
      </div>
    </div>
  )
}

function Figure({ label, value, note }) {
  return (
    <div className="figure">
      <dt>{label}</dt>
      <dd><span className="big">{value}</span><span className="note">{note}</span></dd>
    </div>
  )
}

function RightNow({ snap }) {
  const { byType } = snap
  return (
    <dl className="now" aria-label="Right now">
      <Figure label="Waiting now" value={snap.waitingNow}
        note={`${snap.waiting.Petrol.length} for petrol, ${snap.waiting['High Octane'].length} for high octane`} />
      <Figure label="Vehicles served" value={snap.served}
        note={`${byType.Bike} bikes, ${byType.Car} cars, ${byType.Rickshaw} rickshaws`} />
      <Figure label="Average wait" value={`${fmt(snap.avgWait, 1)} min`}
        note="before fuelling started" />
      <Figure label="Left without fuel" value={snap.left}
        note={snap.arrived ? `${pct(snap.left / snap.arrived)} of vehicles that arrived` : 'nobody has arrived yet'} />
    </dl>
  )
}

const hourTicks = (maxT) => Array.from({ length: Math.floor(maxT / 60) + 1 }, (_, i) => i * 60)
const axisTick = { fill: 'var(--muted)', fontSize: 12 }
const tipStyle = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--ink)' }

function QueueChart({ timeline, realTimeline, showReal, onToggleReal, t, maxT }) {
  const data = useMemo(() => {
    if (!showReal || !realTimeline?.length) return timeline
    const byMin = new Map(realTimeline.map((p) => [p.minute, p]))
    return timeline.map((p) => {
      const rp = byMin.get(p.minute)
      return rp ? { ...p, realPetrolQueue: rp.petrolQueue, realOctaneQueue: rp.octaneQueue } : p
    })
  }, [timeline, realTimeline, showReal])

  return (
    <section className="panel">
      <div className="panel-head-row">
        <div>
          <h2>Queue length through the day</h2>
          <p className="sub">Vehicles waiting, not counting the ones at a pump. The line marks the clock above.</p>
        </div>
        {realTimeline && (
          <label className="check-label">
            <input type="checkbox" checked={showReal} onChange={(e) => onToggleReal(e.target.checked)} />
            <span>Overlay real log</span>
          </label>
        )}
      </div>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 14, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="minute" type="number" domain={[0, maxT]} ticks={hourTicks(maxT)} tickFormatter={fmtClock} tick={axisTick} stroke="var(--line)" />
            <YAxis allowDecimals={false} tick={axisTick} width={30} stroke="var(--line)" />
            <Tooltip contentStyle={tipStyle} labelFormatter={(m) => `Clock ${fmtClock(m)}`} />
            <Legend verticalAlign="top" height={28} iconType="plainline" />
            <ReferenceLine x={Math.floor(t)} stroke="var(--ink)" strokeWidth={1.5} />
            <Line type="stepAfter" dataKey="petrolQueue" name="Petrol (sim)" stroke="var(--petrol)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="octaneQueue" name="High octane (sim)" stroke="var(--octane)" strokeWidth={2} dot={false} isAnimationActive={false} />
            {showReal && realTimeline && (
              <>
                <Line type="stepAfter" dataKey="realPetrolQueue" name="Petrol (real)" stroke="var(--petrol)" strokeDasharray="5 4" strokeOpacity={0.75} strokeWidth={1.7} dot={false} isAnimationActive={false} />
                <Line type="stepAfter" dataKey="realOctaneQueue" name="High octane (real)" stroke="var(--octane)" strokeDasharray="5 4" strokeOpacity={0.75} strokeWidth={1.7} dot={false} isAnimationActive={false} />
              </>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

function TheoryAndValidationPanel({ result, validation }) {
  const ana = result?.analytical
  if (!ana && !validation) return null
  return (
    <div className="two">
      {ana && (
        <section className="panel">
          <h2>Theory vs simulation (Wq, min)</h2>
          <p className="sub">Analytical Erlang-C (M/M/c) &amp; Allen–Cunneen (G/G/c) assume no balking.</p>
          <div className="table-wrap">
            <table className="dense">
              <thead>
                <tr>
                  <th>Pool</th>
                  <th className="num">Sim G/G/c</th>
                  <th className="num">Erlang-C (M/M/c)</th>
                  <th className="num">Allen–Cunneen (G/G/c)</th>
                  <th className="num">Theory ρ</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { key: 'petrol', label: 'Petrol', sim: result.petrol, a: ana.petrol },
                  { key: 'octane', label: 'High octane', sim: result.highOctane, a: ana.highOctane },
                ].map(({ key, label, sim, a }) => (
                  <tr key={key}>
                    <td><strong>{label}</strong> ({a.pumps})</td>
                    <td className="num">{fmt(sim.avgWaitMin.mean)} <span className="muted">±{fmt(sim.avgWaitMin.ci95)}</span></td>
                    <td className="num">{a.stable ? fmt(a.mmcWqMin) : 'Unstable'}</td>
                    <td className="num">{a.stable ? fmt(a.ggcWqMin) : 'Unstable'}</td>
                    <td className="num">{pct(a.utilization)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {validation?.comparisons && (
        <section className="panel">
          <h2>Real log validation ({validation.withinCiCount}/{validation.totalCompared} in 95% CI)</h2>
          <p className="sub">Comparing your simulated averages against reconstructed <code>{validation.source}</code>.</p>
          <div className="table-wrap scroll" style={{ maxHeight: 220 }}>
            <table className="dense">
              <thead>
                <tr><th>Pool</th><th>Metric</th><th className="num">Real</th><th className="num">Sim (95% CI)</th><th>Match</th></tr>
              </thead>
              <tbody>
                {validation.comparisons.map((c, i) => (
                  <tr key={i}>
                    <td>{c.pool}</td>
                    <td>{c.metric}</td>
                    <td className="num">{c.unit === 'ratio' ? pct(c.realValue) : fmt(c.realValue, 2)}</td>
                    <td className="num">{c.unit === 'ratio' ? `${pct(c.simMean)} ±${pct(c.simCi95)}` : `${fmt(c.simMean, 2)} ±${fmt(c.simCi95, 2)}`}</td>
                    <td><span className={`pill ${c.withinCi95 ? 'pass' : 'reject'}`}>{c.withinCi95 ? 'Match' : 'Diff'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

function ServedChart({ vehicles, t, maxT }) {
  const data = useMemo(() => servedBuckets(vehicles, t, maxT), [vehicles, t, maxT])
  const top = useMemo(() => Math.ceil(Math.max(5, ...servedBuckets(vehicles, maxT, maxT).map((b) => b.served)) / 5) * 5, [vehicles, maxT])
  const now = Math.floor(t / 30)
  return (
    <section className="panel">
      <h2>Vehicles served every half hour</h2>
      <p className="sub">Fills in as the day plays. Each bar counts vehicles that finished fuelling in that half hour.</p>
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="label" tick={axisTick} stroke="var(--line)" interval={1} />
            <YAxis allowDecimals={false} domain={[0, top]} ticks={Array.from({ length: top / 5 + 1 }, (_, i) => i * 5)} tick={axisTick} width={30} stroke="var(--line)" />
            <Tooltip contentStyle={tipStyle} cursor={{ fill: 'var(--grid)' }} formatter={(v) => [v, 'Served']} labelFormatter={(l) => `From ${l}`} />
            <Bar dataKey="served" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {data.map((_, i) => <Cell key={i} fill="var(--neutral-series)" fillOpacity={i <= now ? 1 : 0.35} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

const METRICS = [
  ['arrived', 'Vehicles arriving per day', (m) => fmt(m.mean, 1), 'Vehicles that reached this pool'],
  ['balked', 'Vehicles that left', (m) => fmt(m.mean, 1), 'Left because every pump was busy and they chose not to wait'],
  ['balkRate', 'Share that left', (m) => pct(m.mean), 'Left divided by arrivals'],
  ['avgWaitMin', 'Average wait (min)', (m) => fmt(m.mean), 'Time before fuelling starts. Written Wq in queueing theory'],
  ['avgSystemMin', 'Average time at the station (min)', (m) => fmt(m.mean), 'Waiting plus fuelling. Written W'],
  ['avgQueueLength', 'Average queue length', (m) => fmt(m.mean), 'Average number waiting, weighted by time. Written Lq'],
  ['utilization', 'Pumps in use', (m) => pct(m.mean), 'Share of pump time spent fuelling'],
]
const ci = (key, m) => (key === 'balkRate' || key === 'utilization' ? `±${pct(m.ci95)}` : `±${fmt(m.ci95)}`)

function Summary({ result }) {
  const { petrol, highOctane } = result
  return (
    <section className="panel">
      <h2>Average over {result.replications} simulated days</h2>
      <p className="sub">Each figure is the mean of {result.replications} runs, with the 95% confidence interval after ±. Hover a row for what it means.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col"><span className="visually-hidden">Measure</span></th>
              <th scope="col" className="num"><span className="swatch petrol" />Petrol, {petrol.pumps} pumps</th>
              <th scope="col" className="num"><span className="swatch octane" />High octane, {highOctane.pumps} pump{highOctane.pumps > 1 ? 's' : ''}</th>
            </tr>
          </thead>
          <tbody>
            {METRICS.map(([key, label, f, tip]) => (
              <tr key={key}>
                <th scope="row" title={tip}>{label}</th>
                <td className="num">{f(petrol[key])} <span className="muted">{ci(key, petrol[key])}</span></td>
                <td className="num">{f(highOctane[key])} <span className="muted">{ci(key, highOctane[key])}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function LogPanel({ vehicles, t }) {
  const [tab, setTab] = useState('log')
  const events = useMemo(() => buildEvents(vehicles), [vehicles])
  const minute = Math.floor(t)
  const [newestFirst, setNewestFirst] = useState(false)
  const rows = useMemo(() => {
    const done = vehicles.filter((v) => (v.status.startsWith('Left') ? v.arrivalMin <= minute : v.endMin != null && v.endMin <= minute))
    const when = (v) => v.endMin ?? v.arrivalMin
    return done.sort((a, b) => (newestFirst ? when(b) - when(a) : when(a) - when(b)))
  }, [vehicles, minute, newestFirst])
  const feed = useMemo(() => events.filter((e) => e.t <= minute).slice(-80).reverse(), [events, minute])
  return (
    <section className="panel">
      <div className="log-head">
        <h2>Vehicle log <span className="muted count">{tab === 'log' ? `${rows.length} so far` : 'latest 80 events'}</span></h2>
        <button className="btn" onClick={() => downloadCsv(vehicles)}>Download CSV</button>
      </div>
      <div className="tabs" role="tablist" aria-label="Log view">
        <button role="tab" aria-selected={tab === 'log'} onClick={() => setTab('log')}>Finished vehicles</button>
        <button role="tab" aria-selected={tab === 'feed'} onClick={() => setTab('feed')}>Live feed</button>
        {tab === 'log' && (
          <select value={newestFirst ? 'new' : 'old'} onChange={(e) => setNewestFirst(e.target.value === 'new')} aria-label="Sort order" className="sort">
            <option value="old">Oldest first</option>
            <option value="new">Newest first</option>
          </select>
        )}
      </div>
      {tab === 'log' ? (
        <div className="table-wrap scroll">
          <table className="dense">
            <thead><tr><th>Clock</th><th>Vehicle</th><th>Pool</th><th>Pump</th><th className="num">Wait (min)</th><th className="num">Fuelling (min)</th><th>Outcome</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan="7" className="muted">Nothing has finished yet. Press play.</td></tr>}
              {rows.map((v) => (
                <tr key={v.id} className={v.status.startsWith('Left') ? 'bad' : ''}>
                  <td className="num">{fmtClock(v.endMin ?? v.arrivalMin)}</td>
                  <td>{v.vehicle} #{v.id}</td><td>{v.pool}</td><td>{v.pump ?? ''}</td>
                  <td className="num">{v.waitMin != null ? fmt(v.waitMin, 1) : ''}</td>
                  <td className="num">{v.endMin != null ? fmt(v.endMin - v.startMin, 1) : ''}</td>
                  <td>{v.status.startsWith('Left') ? 'Left, queue too long' : 'Served'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ol className="events scroll">
          {feed.length === 0 && <li className="muted">Nothing yet. Press play.</li>}
          {feed.map((e, i) => (
            <li key={`${e.t}-${e.o}-${i}`} className={e.bad ? 'bad' : ''}><span className="t">{fmtClock(e.t)}</span>{e.text}</li>
          ))}
        </ol>
      )}
    </section>
  )
}

// ---------- app ----------

function pathToRoute(path) {
  if (path === '/tests') return 'tests'
  if (path === '/compare') return 'compare'
  if (path === '/insights') return 'insights'
  if (path === '/queue-models') return 'queue'
  return 'sim'
}
function routeToPath(r) {
  if (r === 'tests') return '/tests'
  if (r === 'compare') return '/compare'
  if (r === 'insights') return '/insights'
  if (r === 'queue') return '/queue-models'
  return '/'
}

export default function App() {
  const [route, setRoute] = useState(() => pathToRoute(window.location.pathname))
  const [defaults, setDefaults] = useState(null)
  const [config, setConfig] = useState(null)
  const [result, setResult] = useState(null)
  const [validation, setValidation] = useState(null)
  const [showReal, setShowReal] = useState(true)
  const [lastGoF, setLastGoF] = useState(null)
  const [lastComparison, setLastComparison] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)

  const navigate = useCallback((next) => {
    const path = routeToPath(next)
    if (window.location.pathname !== path) window.history.pushState({}, '', path)
    setRoute(next)
  }, [])

  useEffect(() => {
    const onPop = () => setRoute(pathToRoute(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const maxT = config ? config.runMinutes : 450
  const compact = useCompact()
  const pb = usePlayback(result ? result.runMinutes ?? maxT : maxT)
  const { go, setPlaying } = pb

  const run = useCallback(async (cfg) => {
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/simulate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.petrol || !data?.highOctane) {
        throw new Error(data?.error || `The simulator returned an error (${res.status}).`)
      }
      setResult({ ...data, runMinutes: cfg.runMinutes, cfg })
      setPlaying(false); go(0)
      fetch('/api/validation', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => { if (v) setValidation(v) })
        .catch(() => {})
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [go, setPlaying])

  useEffect(() => {
    fetch('/api/defaults')
      .then((r) => { if (!r.ok) throw new Error(); return r.json() })
      .then((d) => { setDefaults(d); setConfig(d); run(d) })
      .catch(() => setError("Can't reach the simulator. Start it with `dotnet run` in the PumpSim.Api folder, then reload this page."))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const vehicles = result?.vehicles
  const snap = useMemo(() => (vehicles ? { ...snapshot(vehicles, pb.t), t: pb.t } : null), [vehicles, pb.t])

  const applyFittedToSimulator = useCallback((patch) => {
    if (!config) return
    const next = {
      ...config,
      ...patch,
      service: patch.service ? { ...config.service, ...patch.service } : config.service,
    }
    setConfig(next)
    run(next)
    navigate('sim')
  }, [config, run, navigate])

  const model = useMemo(() => {
    const c = result?.cfg
    if (!c) return ''
    const a = c.arrival.type === 'exponential' ? 'M' : 'G'
    const s = Object.values(c.service).every((d) => d.type === 'exponential') ? 'M' : 'G'
    return `${a}/${s}/c`
  }, [result])

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Petrol Pump Simulator</h1>
          <p className="lede">
            {route === 'tests'
              ? 'Chi-Square and Kolmogorov-Smirnov goodness-of-fit tests on the station log (Exponential vs Gamma, Normal, Uniform).'
              : route === 'compare'
                ? 'Compare pump counts, M/M/c vs G/G/c assumptions, and optimize daily net profit.'
                : route === 'queue'
                ? 'Closed-form M/M/c, M/G/c and G/G/c results for any arrival and service distribution.'
                : route === 'insights'
                  ? 'Grounded AI summary combining your simulation, goodness-of-fit tests, validation, and scenario lab.'
                  : result
                    ? `A simulated day at a station with ${result.petrol.pumps} petrol pumps and ${result.highOctane.pumps} high octane pump${result.highOctane.pumps > 1 ? 's' : ''}. Watch it play, then compare the averages over ${result.replications} runs.`
                    : 'A simulated day at a petrol station, built from a real 300-vehicle log.'}
          </p>
        </div>
        <div className="top-actions no-print">
          <nav className="route-nav" aria-label="Primary">
            <a href="/" className={route === 'sim' ? 'on' : ''} onClick={(e) => { e.preventDefault(); navigate('sim') }}>Simulator</a>
            <a href="/compare" className={route === 'compare' ? 'on' : ''} onClick={(e) => { e.preventDefault(); navigate('compare') }}>Compare</a>
            <a href="/tests" className={route === 'tests' ? 'on' : ''} onClick={(e) => { e.preventDefault(); navigate('tests') }}>Tests</a>
            <a href="/queue-models" className={route === 'queue' ? 'on' : ''} onClick={(e) => { e.preventDefault(); navigate('queue') }}>Queue models</a>
            <a href="/insights" className={route === 'insights' ? 'on' : ''} onClick={(e) => { e.preventDefault(); navigate('insights') }}>AI Summary</a>
          </nav>
          {route === 'sim' && model && <span className="badge" title="Arrivals, service times, number of pumps">{model}</span>}
          {route === 'sim' && (
            <button className="btn" onClick={() => setSettingsOpen((o) => !o)} aria-expanded={settingsOpen} disabled={!config}>
              Settings
            </button>
          )}
        </div>
      </header>

      {route === 'tests' ? (
        <TestsPage
          lastSimResult={result}
          canApplyToSim={Boolean(config)}
          onApplyToSimulator={applyFittedToSimulator}
          onReportChange={setLastGoF}
        />
      ) : route === 'compare' ? (
        <ComparePage baseConfig={config} onComparisonChange={setLastComparison} />
      ) : route === 'queue' ? (
        <QueueModels onSimulate={applyFittedToSimulator} />
      ): route === 'insights' ? (
        <InsightsPage
          lastSimResult={result}
          lastGoF={lastGoF}
          lastValidation={validation}
          lastComparison={lastComparison}
          baseConfig={config}
        />
      ) : (<>
      {error && <p className="error" role="alert">{error}</p>}
      {settingsOpen && config && (
        <SettingsPanel config={config} setConfig={setConfig} defaults={defaults} loading={loading}
          onApply={() => run(config)} />
      )}

      {!result && !error && <p className="muted loading">Running the first simulation…</p>}

      {result && snap && (<>
        <Transport pb={pb} maxT={result.runMinutes} />
        <section className="stage">
          <Forecourt compact={compact} snap={snap} petrolPumps={result.petrol.pumps} octanePumps={result.highOctane.pumps}
            hint={pb.t === 0 && !pb.playing ? 'Press play to watch the day' : ''} />
          <RightNow snap={snap} />
        </section>
        <p className="caption">
          Vehicles join the queue in arrival order and take the first free pump. Some drive off when every pump is busy.
          Petrol vehicles share one queue. High octane has its own pump and queue.
        </p>
        <div className="two">
          <QueueChart
            timeline={result.timeline}
            realTimeline={validation?.realTimeline}
            showReal={showReal}
            onToggleReal={setShowReal}
            t={pb.t}
            maxT={result.runMinutes}
          />
          <ServedChart vehicles={vehicles} t={pb.t} maxT={result.runMinutes} />
        </div>
        <Summary result={result} />
        <PumpUsage result={result} />
        <TheoryAndValidationPanel result={result} validation={validation} />
        <LogPanel vehicles={vehicles} t={pb.t} />
      </>)}
      </>)}
    </div>
  )
}
