// import { useState } from 'react'
// import { fmt } from './derive.js'

// const TO_MIN = { seconds: 1 / 60, minutes: 1, hours: 60 }
// const TYPES = ['exponential', 'gamma', 'normal', 'uniform', 'deterministic']
// const blank = (x) => ({ type: 'exponential', mode: 'mean', x, sd: '1', shape: '2', scale: '1', min: '1', max: '3' })

// function DistInput({ title, d, set }) {
//   const up = (k) => (e) => set({ ...d, [k]: e.target.value })
//   const num = (k, label) => (
//     <label className="field"><span>{label}</span>
//       <input type="number" step="any" min="0" value={d[k]} onChange={up(k)} /></label>
//   )
//   const meanBased = ['exponential', 'normal', 'deterministic'].includes(d.type)
//   return (
//     <fieldset className="panel">
//       <legend>{title}</legend>
//       <div className="grid4">
//         <label className="field"><span>Distribution</span>
//           <select value={d.type} onChange={up('type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
//         {meanBased && (
//           <label className="field"><span>Given as</span>
//             <select value={d.mode} onChange={up('mode')}>
//               <option value="mean">Mean time</option><option value="rate">Rate (per unit time)</option></select></label>
//         )}
//         {meanBased && num('x', d.mode === 'rate' ? 'Rate' : 'Mean time')}
//         {d.type === 'normal' && num('sd', 'Standard deviation')}
//         {d.type === 'gamma' && <>{num('shape', 'Shape')}{num('scale', 'Scale (time)')}</>}
//         {d.type === 'uniform' && <>{num('min', 'Minimum')}{num('max', 'Maximum')}</>}
//       </div>
//     </fieldset>
//   )
// }

// export default function QueueModels() {
//   const [c, setC] = useState('3')
//   const [arr, setArr] = useState(blank('2'))
//   const [svc, setSvc] = useState(blank('5'))
//   const [inU, setInU] = useState('minutes')
//   const [outU, setOutU] = useState('minutes')
//   const [res, setRes] = useState(null)
//   const [err, setErr] = useState('')
//   const [info, setInfo] = useState(false)

//   const toQ = (d) => {
//     const f = TO_MIN[inU]
//     const mean = d.mode === 'rate' ? 1 / Number(d.x) : Number(d.x)
//     return { type: d.type, mean: mean * f, sd: Number(d.sd) * f, shape: Number(d.shape),
//       scale: Number(d.scale) * f, min: Number(d.min) * f, max: Number(d.max) * f }
//   }
//   const run = async () => {
//     setErr('')
//     try {
//       const r = await fetch('/api/queue-models', { method: 'POST', headers: { 'Content-Type': 'application/json' },
//         body: JSON.stringify({ servers: Number(c), arrival: toQ(arr), service: toQ(svc) }) })
//       const d = await r.json().catch(() => ({}))
//       if (!r.ok) throw new Error(d.error || `Server error (${r.status}).`)
//       setRes(d)
//     } catch (e) { setErr(e.message); setRes(null) }
//   }
//   const preset = () => {
//     setC('3'); setInU('minutes'); setOutU('minutes')
//     setArr({ ...blank('2.43'), type: 'gamma', shape: '0.57', scale: '2.43' })
//     setSvc({ ...blank('5.7'), type: 'gamma', shape: '9.7', scale: '0.592' })
//   }

//   const t = (v) => v / TO_MIN[outU]      // minutes -> chosen output unit
//   const rows = res && [
//     ['Model', res.model, 'Arrival / service / servers.'],
//     ['Arrival rate λ', `${fmt(res.lambda * TO_MIN[outU], 4)} per ${outU.slice(0, -1)}`, 'Average arrivals per unit time.'],
//     ['Service rate μ', `${fmt(res.mu * TO_MIN[outU], 4)} per ${outU.slice(0, -1)}`, 'Average completions per busy server.'],
//     ['Utilisation ρ', fmt(res.rho, 4), 'Share of time each server is busy.'],
//     ['Arrival variance', fmt(t(t(res.arrivalVariance)), 4), 'Spread of the gaps between arrivals.'],
//     ['Service variance', fmt(t(t(res.serviceVariance)), 4), 'Spread of the service times.'],
//     ['Ca², Cs²', `${fmt(res.ca2, 3)}, ${fmt(res.cs2, 3)}`, 'Squared coefficients of variation (variance ÷ mean²).'],
//     ['P0 (system empty)', fmt(res.p0, 4), 'Probability nobody is in the system.'],
//     ['P(wait)', fmt(res.pWait, 4), 'Probability an arrival has to queue (Erlang C).'],
//     ['Lq', fmt(res.lq, 4), 'Average number waiting in the queue.'],
//     ['L', fmt(res.l, 4), 'Average number in the system.'],
//     ['Wq', `${fmt(t(res.wq), 4)} ${outU}`, 'Average wait before service starts.'],
//     ['W', `${fmt(t(res.w), 4)} ${outU}`, 'Average time in the system.'],
//     ['Server idle time', fmt(res.serverIdle, 4), 'Share of time a server is idle (1 − ρ).'],
//   ]

//   return (
//     <div className="check">
//       <header className="top"><div>
//         <h1>Queue models</h1>
//         <p className="lede">Closed-form results for M/M/c, M/G/c and G/G/c queues. The model is picked from the distributions you choose.</p>
//       </div></header>
//       <section className="panel">
//         <div className="grid4">
//           <label className="field"><span>Servers (c)</span>
//             <input type="number" min="1" step="1" value={c} onChange={(e) => setC(e.target.value)} /></label>
//           <label className="field"><span>Input time unit</span>
//             <select value={inU} onChange={(e) => setInU(e.target.value)}>{Object.keys(TO_MIN).map((u) => <option key={u}>{u}</option>)}</select></label>
//           <label className="field"><span>Show results in</span>
//             <select value={outU} onChange={(e) => setOutU(e.target.value)}>{Object.keys(TO_MIN).map((u) => <option key={u}>{u}</option>)}</select></label>
//         </div>
//       </section>
//       <div className="two">
//         <DistInput title="Arrivals (time between vehicles)" d={arr} set={setArr} />
//         <DistInput title="Service (time at the pump)" d={svc} set={setSvc} />
//       </div>
//       <div className="settings-actions">
//         <button className="btn primary" onClick={run}>Calculate</button>
//         <button className="btn" onClick={preset}>Use the petrol pool from the log</button>
//       </div>
//       {err && <p className="error" role="alert">{err}</p>}
//       {res && (
//         <section className="panel">
//           <div className="log-head"><h2>{res.model}</h2>
//             <button className="btn" aria-expanded={info} onClick={() => setInfo(!info)}>{info ? 'Hide meanings' : 'Show meanings'}</button></div>
//           <p className="sub">{res.note}</p>
//           <div className="table-wrap"><table className="dense"><tbody>
//             {rows.map(([k, v, m]) => (
//               <tr key={k}><th scope="row">{k}</th><td className="num">{v}</td>{info && <td className="muted">{m}</td>}</tr>
//             ))}
//           </tbody></table></div>
//         </section>
//       )}
//     </div>
//   )
// }

import { useState } from 'react'
import { fmt } from './derive.js'

const TO_MIN = { seconds: 1 / 60, minutes: 1, hours: 60 }
const TYPES = ['exponential', 'gamma', 'normal', 'uniform', 'deterministic']
const blank = (x) => ({ type: 'exponential', mode: 'mean', x, sd: '1', shape: '2', scale: '1', min: '1', max: '3' })

function DistInput({ title, d, set }) {
  const up = (k) => (e) => set({ ...d, [k]: e.target.value })
  const num = (k, label) => (
    <label className="field"><span>{label}</span>
      <input type="number" step="any" min="0" value={d[k]} onChange={up(k)} /></label>
  )
  const meanBased = ['exponential', 'normal', 'deterministic'].includes(d.type)
  return (
    <section className="panel">
      <h2>{title}</h2>
      <div className="grid4">
        <label className="field"><span>Distribution</span>
          <select value={d.type} onChange={up('type')}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        {meanBased && (
          <label className="field"><span>Given as</span>
            <select value={d.mode} onChange={up('mode')}>
              <option value="mean">Mean time</option><option value="rate">Rate (per unit time)</option></select></label>
        )}
        {meanBased && num('x', d.mode === 'rate' ? 'Rate' : 'Mean time')}
        {d.type === 'normal' && num('sd', 'Standard deviation')}
        {d.type === 'gamma' && <>{num('shape', 'Shape')}{num('scale', 'Scale (time)')}</>}
        {d.type === 'uniform' && <>{num('min', 'Minimum')}{num('max', 'Maximum')}</>}
      </div>
    </section>
  )
}

export default function QueueModels({ onSimulate }) {
  const [c, setC] = useState('3')
  const [arr, setArr] = useState(blank('2'))
  const [svc, setSvc] = useState(blank('5'))
  const [inU, setInU] = useState('minutes')
  const [outU, setOutU] = useState('minutes')
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [info, setInfo] = useState(false)

  const toQ = (d) => {
    const f = TO_MIN[inU]
    const mean = d.mode === 'rate' ? 1 / Number(d.x) : Number(d.x)
    return { type: d.type, mean: mean * f, sd: Number(d.sd) * f, shape: Number(d.shape),
      scale: Number(d.scale) * f, min: Number(d.min) * f, max: Number(d.max) * f }
  }
  const run = async () => {
    setErr('')
    try {
      const r = await fetch('/api/queue-models', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ servers: Number(c), arrival: toQ(arr), service: toQ(svc) }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || `Server error (${r.status}).`)
      setRes(d)
    } catch (e) { setErr(e.message); setRes(null) }
  }

  const simulate = () => {
  const a = toQ(arr), s = toQ(svc)
  if (a.type === 'deterministic' || s.type === 'deterministic')
    return setErr('The simulator has no deterministic times. Use a normal with a very small standard deviation instead.')
  const d = (q) => ({ type: q.type, mean: q.mean, sd: q.sd, shape: q.shape, scale: q.scale, min: q.min, max: q.max })
  onSimulate({
    arrival: d(a), petrolPumps: Number(c), octanePumps: 1,
    highOctaneShareOfCars: 0, balkProbability: 0, balkLimit: 100000,
    service: { Bike: d(s), Rickshaw: d(s), CarPetrol: d(s), CarHighOctane: d(s) },
  })
}

  const preset = () => {
    setC('3'); setInU('minutes'); setOutU('minutes')
    setArr({ ...blank('2.43'), type: 'gamma', shape: '0.57', scale: '2.43' })
    setSvc({ ...blank('5.7'), type: 'gamma', shape: '9.7', scale: '0.592' })
  }

  const t = (v) => v / TO_MIN[outU]      // minutes -> chosen output unit
  const rows = res && [
    ['Model', res.model, 'Arrival / service / servers.'],
    ['Arrival rate λ', `${fmt(res.lambda * TO_MIN[outU], 4)} per ${outU.slice(0, -1)}`, 'Average arrivals per unit time.'],
    ['Service rate μ', `${fmt(res.mu * TO_MIN[outU], 4)} per ${outU.slice(0, -1)}`, 'Average completions per busy server.'],
    ['Utilisation ρ', fmt(res.rho, 4), 'Share of time each server is busy.'],
    ['Arrival variance', fmt(t(t(res.arrivalVariance)), 4), 'Spread of the gaps between arrivals.'],
    ['Service variance', fmt(t(t(res.serviceVariance)), 4), 'Spread of the service times.'],
    ['Ca², Cs²', `${fmt(res.ca2, 3)}, ${fmt(res.cs2, 3)}`, 'Squared coefficients of variation (variance ÷ mean²).'],
    ['P0 (system empty)', fmt(res.p0, 4), 'Probability nobody is in the system.'],
    ['P(wait)', fmt(res.pWait, 4), 'Probability an arrival has to queue (Erlang C).'],
    ['Lq', fmt(res.lq, 4), 'Average number waiting in the queue.'],
    ['L', fmt(res.l, 4), 'Average number in the system.'],
    ['Wq', `${fmt(t(res.wq), 4)} ${outU}`, 'Average wait before service starts.'],
    ['W', `${fmt(t(res.w), 4)} ${outU}`, 'Average time in the system.'],
    ['Server idle time', fmt(res.serverIdle, 4), 'Share of time a server is idle (1 − ρ).'],
  ]

  return (
    <div className="check">
      <header className="top"><div>
        <h1>Queue models</h1>
        <p className="lede">Closed-form results for M/M/c, M/G/c and G/G/c queues. The model is picked from the distributions you choose.</p>
      </div></header>
      <section className="panel">
        <div className="grid4">
          <label className="field"><span>Servers (c)</span>
            <input type="number" min="1" step="1" value={c} onChange={(e) => setC(e.target.value)} /></label>
          <label className="field"><span>Input time unit</span>
            <select value={inU} onChange={(e) => setInU(e.target.value)}>{Object.keys(TO_MIN).map((u) => <option key={u}>{u}</option>)}</select></label>
          <label className="field"><span>Show results in</span>
            <select value={outU} onChange={(e) => setOutU(e.target.value)}>{Object.keys(TO_MIN).map((u) => <option key={u}>{u}</option>)}</select></label>
        </div>
      </section>
      <div className="two dist-row">
        <DistInput title="Arrivals (time between vehicles)" d={arr} set={setArr} />
        <DistInput title="Service (time at the pump)" d={svc} set={setSvc} />
      </div>
      <div className="settings-actions">
        <button className="btn primary" onClick={run}>Calculate</button>
        <button className="btn" onClick={preset}>Use the petrol pool from the log</button>
        {onSimulate && <button className="btn" onClick={simulate}>Simulate this model</button>}
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      {res && (
        <section className="panel">
          <div className="log-head"><h2>{res.model}</h2>
            <button className="btn" aria-expanded={info} onClick={() => setInfo(!info)}>{info ? 'Hide meanings' : 'Show meanings'}</button></div>
          <p className="sub">{res.note}</p>
          <div className="table-wrap"><table className="dense"><tbody>
            {rows.map(([k, v, m]) => (
              <tr key={k}><th scope="row">{k}</th><td className="num">{v}</td>{info && <td className="muted">{m}</td>}</tr>
            ))}
          </tbody></table></div>
        </section>
      )}
    </div>
  )
}
