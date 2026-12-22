// import { useEffect, useState } from 'react'
// import { fmt } from './derive.js'

// const BLANK = { mean: 0, sd: 0, shape: 0, scale: 0, min: 0, max: 0 }
// const DIST_TYPES = ['gamma', 'exponential', 'normal', 'uniform']
// const SERVICE_LABELS = {
//   Bike: 'Bike', Rickshaw: 'Rickshaw', CarPetrol: 'Car, petrol', CarHighOctane: 'Car, high octane',
// }
// const SCHEDULE_PRESETS = {
//   flat: { label: 'Flat rate (constant)', bands: null },
//   break: {
//     label: 'Real station break (12:59–13:30)',
//     bands: [{ startMin: 299, endMin: 330, multiplier: 0 }],
//   },
//   rushAndBreak: {
//     label: 'Rush hours + break (08:30–10:00, 12:59–13:30, 14:00–15:30)',
//     bands: [
//       { startMin: 30, endMin: 120, multiplier: 1.4 },
//       { startMin: 299, endMin: 330, multiplier: 0 },
//       { startMin: 360, endMin: 450, multiplier: 1.3 },
//     ],
//   },
// }
// function detectScheduleKey(schedule) {
//   if (!schedule || schedule.length === 0) return 'flat'
//   if (schedule.length === 1 && schedule[0].startMin === 299 && schedule[0].endMin === 330 && schedule[0].multiplier === 0) return 'break'
//   if (schedule.length === 3) return 'rushAndBreak'
//   return 'flat'
// }
// const r3 = (x) => Math.round(x * 1000) / 1000

// export function distMean(d) {
//   switch (d.type) {
//     case 'gamma': return d.shape * d.scale
//     case 'uniform': return (d.min + d.max) / 2
//     default: return d.mean
//   }
// }

// // Switch distribution type but keep (roughly) the same mean.
// function convertDist(d, type) {
//   const m = distMean(d) || 1
//   switch (type) {
//     case 'exponential': return { ...BLANK, type, mean: r3(m) }
//     case 'gamma': return { ...BLANK, type, shape: 4, scale: r3(m / 4) }
//     case 'normal': return { ...BLANK, type, mean: r3(m), sd: r3(m * 0.3) }
//     case 'uniform': return { ...BLANK, type, min: r3(m * 0.5), max: r3(m * 1.5) }
//     default: return d
//   }
// }

// function NumField({ label, value, onChange, step = 'any', min }) {
//   const [text, setText] = useState(String(value))
//   useEffect(() => {
//     if (parseFloat(text) !== value) setText(String(value))
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, [value])
//   return (
//     <label className="field">
//       <span>{label}</span>
//       <input
//         type="number" inputMode="decimal" step={step} min={min} value={text}
//         onChange={(e) => {
//           setText(e.target.value)
//           const n = parseFloat(e.target.value)
//           if (!Number.isNaN(n)) onChange(n)
//         }}
//       />
//     </label>
//   )
// }

// function DistEditor({ title, dist, onChange }) {
//   const set = (patch) => onChange({ ...dist, ...patch })
//   return (
//     <div className="dist">
//       <div className="dist-head">
//         <strong>{title}</strong>
//         <select value={dist.type} aria-label={`${title} distribution`} onChange={(e) => onChange(convertDist(dist, e.target.value))}>
//           {DIST_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
//         </select>
//         <span className="muted">average {fmt(distMean(dist))} min</span>
//       </div>
//       <div className="grid2">
//         {dist.type === 'exponential' && <NumField label="Mean (min)" value={dist.mean} onChange={(v) => set({ mean: v })} />}
//         {dist.type === 'gamma' && (<>
//           <NumField label="Shape" value={dist.shape} onChange={(v) => set({ shape: v })} />
//           <NumField label="Scale" value={dist.scale} onChange={(v) => set({ scale: v })} />
//         </>)}
//         {dist.type === 'normal' && (<>
//           <NumField label="Mean (min)" value={dist.mean} onChange={(v) => set({ mean: v })} />
//           <NumField label="Standard deviation" value={dist.sd} onChange={(v) => set({ sd: v })} />
//         </>)}
//         {dist.type === 'uniform' && (<>
//           <NumField label="Minimum" value={dist.min} onChange={(v) => set({ min: v })} />
//           <NumField label="Maximum" value={dist.max} onChange={(v) => set({ max: v })} />
//         </>)}
//       </div>
//     </div>
//   )
// }

// export function SettingsPanel({ config, setConfig, defaults, onApply, loading }) {
//   const set = (patch) => setConfig((c) => ({ ...c, ...patch }))
//   return (
//     <section className="panel settings" aria-label="Simulation settings">
//       <div className="settings-grid">
//         <fieldset>
//           <legend>Station</legend>
//           <div className="grid2">
//             <NumField label="Petrol pumps" value={config.petrolPumps} min={1} step={1} onChange={(v) => set({ petrolPumps: Math.round(v) })} />
//             <NumField label="High octane pumps" value={config.octanePumps} min={1} step={1} onChange={(v) => set({ octanePumps: Math.round(v) })} />
//             <NumField label="Day length (min)" value={config.runMinutes} min={1} onChange={(v) => set({ runMinutes: v })} />
//             <NumField label="Runs to average" value={config.replications} min={1} step={1} onChange={(v) => set({ replications: Math.round(v) })} />
//             <NumField label="Random seed" value={config.seed} step={1} onChange={(v) => set({ seed: Math.round(v) })} />
//             <NumField label="Chance a vehicle leaves when all pumps are busy" value={config.balkProbability} min={0} step={0.01} onChange={(v) => set({ balkProbability: v })} />
//             <NumField label="Hard queue cap (always leave)" value={config.balkLimit} min={0} step={1} onChange={(v) => set({ balkLimit: Math.round(v) })} />
//           </div>
//         </fieldset>

//                 <fieldset>
//           <legend>Station</legend>
//           <div className="grid2">
//             <NumField label="Petrol pumps" value={config.petrolPumps} min={1} step={1} onChange={(v) => set({ petrolPumps: Math.round(v) })} />
//             <NumField label="High octane pumps" value={config.octanePumps} min={1} step={1} onChange={(v) => set({ octanePumps: Math.round(v) })} />
//             <NumField label="Day length (min)" value={config.runMinutes} min={1} onChange={(v) => set({ runMinutes: v })} />
//             <NumField label="Runs to average" value={config.replications} min={1} step={1} onChange={(v) => set({ replications: Math.round(v) })} />
//             <NumField label="Random seed" value={config.seed} step={1} onChange={(v) => set({ seed: Math.round(v) })} />
//             <NumField label="Chance a vehicle leaves when all pumps are busy" value={config.balkProbability} min={0} step={0.01} onChange={(v) => set({ balkProbability: v })} />
//             <NumField label="Hard queue cap (always leave)" value={config.balkLimit} min={0} step={1} onChange={(v) => set({ balkLimit: Math.round(v) })} />
//             <label className="field"><span>Which pump a vehicle picks</span>
//               <select value={config.pumpSelection ?? 'priority'} onChange={(e) => setConfig({ ...config, pumpSelection: e.target.value })}>
//                 <option value="priority">Priority (top pump first)</option>
//                 <option value="random">No priority (any free pump)</option>
//               </select></label>
//             {(config.pumpSelection ?? 'priority') === 'priority' && (<>
//               <label className="field"><span>Top petrol pump</span>
//                 <select value={Math.min(config.topPetrolPump ?? 1, config.petrolPumps)}
//                   onChange={(e) => setConfig({ ...config, topPetrolPump: Number(e.target.value) })}>
//                   {Array.from({ length: config.petrolPumps }, (_, i) => <option key={i} value={i + 1}>Pump {i + 1}</option>)}
//                 </select></label>
//               <label className="field"><span>Top high octane pump</span>
//                 <select value={Math.min(config.topOctanePump ?? 1, config.octanePumps)}
//                   onChange={(e) => setConfig({ ...config, topOctanePump: Number(e.target.value) })}>
//                   {Array.from({ length: config.octanePumps }, (_, i) => <option key={i} value={i + 1}>Pump {i + 1}</option>)}
//                 </select></label>
//             </>)}
//           </div>
//         </fieldset>


//         <fieldset>
//           <legend>Arrivals</legend>
//           <label className="field" style={{ marginBottom: 10 }}>
//             <span>Time-of-day arrival pattern</span>
//             <select
//               value={detectScheduleKey(config.arrivalSchedule)}
//               onChange={(e) => set({ arrivalSchedule: SCHEDULE_PRESETS[e.target.value].bands })}
//               style={{ width: '100%' }}
//             >
//               {Object.entries(SCHEDULE_PRESETS).map(([k, v]) => (
//                 <option key={k} value={k}>{v.label}</option>
//               ))}
//             </select>
//           </label>
//           <DistEditor title="Gap between arrivals" dist={config.arrival} onChange={(d) => set({ arrival: d })} />
//           <p className="hint">Gamma with shape below 1 gives bursty arrivals (the logged data fits 0.57). Exponential gives Poisson arrivals.</p>
//           <div className="grid2">
//             {Object.entries(config.vehicleMix).map(([k, v]) => (
//               <NumField key={k} label={`${k} share`} value={v} min={0} step={0.01}
//                 onChange={(x) => set({ vehicleMix: { ...config.vehicleMix, [k]: x } })} />
//             ))}
//             <NumField label="Cars wanting high octane" value={config.highOctaneShareOfCars} min={0} step={0.01}
//               onChange={(v) => set({ highOctaneShareOfCars: v })} />
//           </div>
//         </fieldset>

//         <fieldset>
//           <legend>Service times</legend>
//           {Object.entries(config.service).map(([k, d]) => (
//             <DistEditor key={k} title={SERVICE_LABELS[k] ?? k} dist={d}
//               onChange={(nd) => set({ service: { ...config.service, [k]: nd } })} />
//           ))}
//         </fieldset>
//       </div>
//       <div className="settings-actions">
//         <button className="btn primary" onClick={onApply} disabled={loading}>{loading ? 'Running…' : 'Apply and run again'}</button>
//         <button className="btn" onClick={() => setConfig(defaults)}>Reset to fitted values</button>
//       </div>
//     </section>
//   )
// }


import { useEffect, useState } from 'react'
import { fmt } from './derive.js'

const BLANK = { mean: 0, sd: 0, shape: 0, scale: 0, min: 0, max: 0 }
const DIST_TYPES = ['gamma', 'exponential', 'normal', 'uniform']
const SERVICE_LABELS = {
  Bike: 'Bike', Rickshaw: 'Rickshaw', CarPetrol: 'Car, petrol', CarHighOctane: 'Car, high octane',
}
const SCHEDULE_PRESETS = {
  flat: { label: 'Flat rate (constant)', bands: null },
  break: {
    label: 'Real station break (12:59–13:30)',
    bands: [{ startMin: 299, endMin: 330, multiplier: 0 }],
  },
  rushAndBreak: {
    label: 'Rush hours + break (08:30–10:00, 12:59–13:30, 14:00–15:30)',
    bands: [
      { startMin: 30, endMin: 120, multiplier: 1.4 },
      { startMin: 299, endMin: 330, multiplier: 0 },
      { startMin: 360, endMin: 450, multiplier: 1.3 },
    ],
  },
}
function detectScheduleKey(schedule) {
  if (!schedule || schedule.length === 0) return 'flat'
  if (schedule.length === 1 && schedule[0].startMin === 299 && schedule[0].endMin === 330 && schedule[0].multiplier === 0) return 'break'
  if (schedule.length === 3) return 'rushAndBreak'
  return 'flat'
}
const r3 = (x) => Math.round(x * 1000) / 1000

export function distMean(d) {
  switch (d.type) {
    case 'gamma': return d.shape * d.scale
    case 'uniform': return (d.min + d.max) / 2
    default: return d.mean
  }
}

// Switch distribution type but keep (roughly) the same mean.
function convertDist(d, type) {
  const m = distMean(d) || 1
  switch (type) {
    case 'exponential': return { ...BLANK, type, mean: r3(m) }
    case 'gamma': return { ...BLANK, type, shape: 4, scale: r3(m / 4) }
    case 'normal': return { ...BLANK, type, mean: r3(m), sd: r3(m * 0.3) }
    case 'uniform': return { ...BLANK, type, min: r3(m * 0.5), max: r3(m * 1.5) }
    default: return d
  }
}

function NumField({ label, value, onChange, step = 'any', min }) {
  const [text, setText] = useState(String(value))
  useEffect(() => {
    if (parseFloat(text) !== value) setText(String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number" inputMode="decimal" step={step} min={min} value={text}
        onChange={(e) => {
          setText(e.target.value)
          const n = parseFloat(e.target.value)
          if (!Number.isNaN(n)) onChange(n)
        }}
      />
    </label>
  )
}

function DistEditor({ title, dist, onChange }) {
  const set = (patch) => onChange({ ...dist, ...patch })
  return (
    <div className="dist">
      <div className="dist-head">
        <strong>{title}</strong>
        <select value={dist.type} aria-label={`${title} distribution`} onChange={(e) => onChange(convertDist(dist, e.target.value))}>
          {DIST_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <span className="muted">average {fmt(distMean(dist))} min</span>
      </div>
      <div className="grid2">
        {dist.type === 'exponential' && <NumField label="Mean (min)" value={dist.mean} onChange={(v) => set({ mean: v })} />}
        {dist.type === 'gamma' && (<>
          <NumField label="Shape" value={dist.shape} onChange={(v) => set({ shape: v })} />
          <NumField label="Scale" value={dist.scale} onChange={(v) => set({ scale: v })} />
        </>)}
        {dist.type === 'normal' && (<>
          <NumField label="Mean (min)" value={dist.mean} onChange={(v) => set({ mean: v })} />
          <NumField label="Standard deviation" value={dist.sd} onChange={(v) => set({ sd: v })} />
        </>)}
        {dist.type === 'uniform' && (<>
          <NumField label="Minimum" value={dist.min} onChange={(v) => set({ min: v })} />
          <NumField label="Maximum" value={dist.max} onChange={(v) => set({ max: v })} />
        </>)}
      </div>
    </div>
  )
}

export function SettingsPanel({ config, setConfig, defaults, onApply, loading }) {
  const set = (patch) => setConfig((c) => ({ ...c, ...patch }))
  return (
    <section className="panel settings" aria-label="Simulation settings">
      <div className="settings-grid">
        <fieldset>
          <legend>Station</legend>
          <div className="grid2">
            <NumField label="Petrol pumps" value={config.petrolPumps} min={1} step={1} onChange={(v) => set({ petrolPumps: Math.round(v) })} />
            <NumField label="High octane pumps" value={config.octanePumps} min={1} step={1} onChange={(v) => set({ octanePumps: Math.round(v) })} />
            <NumField label="Day length (min)" value={config.runMinutes} min={1} onChange={(v) => set({ runMinutes: v })} />
            <NumField label="Runs to average" value={config.replications} min={1} step={1} onChange={(v) => set({ replications: Math.round(v) })} />
            <NumField label="Random seed" value={config.seed} step={1} onChange={(v) => set({ seed: Math.round(v) })} />
            <NumField label="Chance a vehicle leaves when all pumps are busy" value={config.balkProbability} min={0} step={0.01} onChange={(v) => set({ balkProbability: v })} />
            <NumField label="Hard queue cap (always leave)" value={config.balkLimit} min={0} step={1} onChange={(v) => set({ balkLimit: Math.round(v) })} />
            <label className="field"><span>Which pump a vehicle picks</span>
              <select value={config.pumpSelection ?? 'priority'} onChange={(e) => setConfig({ ...config, pumpSelection: e.target.value })}>
                <option value="priority">Priority</option>
                <option value="random">No priority</option>
              </select></label>
            {(config.pumpSelection ?? 'priority') === 'priority' && (<>
              <label className="field"><span>Top petrol pump</span>
                <select value={Math.min(config.topPetrolPump ?? 1, config.petrolPumps)}
                  onChange={(e) => setConfig({ ...config, topPetrolPump: Number(e.target.value) })}>
                  {Array.from({ length: config.petrolPumps }, (_, i) => <option key={i} value={i + 1}>Pump {i + 1}</option>)}
                </select></label>
              <label className="field"><span>Top high octane pump</span>
                <select value={Math.min(config.topOctanePump ?? 1, config.octanePumps)}
                  onChange={(e) => setConfig({ ...config, topOctanePump: Number(e.target.value) })}>
                  {Array.from({ length: config.octanePumps }, (_, i) => <option key={i} value={i + 1}>Pump {i + 1}</option>)}
                </select></label>
            </>)}
          </div>
        </fieldset>

        <fieldset>
          <legend>Arrivals</legend>
          <label className="field" style={{ marginBottom: 10 }}>
            <span>Time-of-day arrival pattern</span>
            <select
              value={detectScheduleKey(config.arrivalSchedule)}
              onChange={(e) => set({ arrivalSchedule: SCHEDULE_PRESETS[e.target.value].bands })}
              style={{ width: '100%' }}
            >
              {Object.entries(SCHEDULE_PRESETS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </label>
          <DistEditor title="Gap between arrivals" dist={config.arrival} onChange={(d) => set({ arrival: d })} />
          <p className="hint">Gamma with shape below 1 gives bursty arrivals (the logged data fits 0.57). Exponential gives Poisson arrivals.</p>
          <div className="grid2">
            {Object.entries(config.vehicleMix).map(([k, v]) => (
              <NumField key={k} label={`${k} share`} value={v} min={0} step={0.01}
                onChange={(x) => set({ vehicleMix: { ...config.vehicleMix, [k]: x } })} />
            ))}
            <NumField label="Cars wanting high octane" value={config.highOctaneShareOfCars} min={0} step={0.01}
              onChange={(v) => set({ highOctaneShareOfCars: v })} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Service times</legend>
          {Object.entries(config.service).map(([k, d]) => (
            <DistEditor key={k} title={SERVICE_LABELS[k] ?? k} dist={d}
              onChange={(nd) => set({ service: { ...config.service, [k]: nd } })} />
          ))}
        </fieldset>
      </div>
      <div className="settings-actions">
        <button className="btn primary" onClick={onApply} disabled={loading}>{loading ? 'Running…' : 'Apply and run again'}</button>
        <button className="btn" onClick={() => setConfig(defaults)}>Reset to fitted values</button>
      </div>
    </section>
  )
}
