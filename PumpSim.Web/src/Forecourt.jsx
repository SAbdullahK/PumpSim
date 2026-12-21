// Top-down plan of the station. Everything here is derived from the snapshot at time t.
// `compact` (phones) uses a narrower plan with fewer visible queue columns so labels stay readable.

const ROW = 76
const PETROL_TOP = 44
const SPEC = { Bike: { len: 40, w: 14 }, Rickshaw: { len: 52, w: 28 }, Car: { len: 66, w: 32 } }

function Shape({ type }) {
  if (type === 'Bike')
    return (
      <>
        <rect className="frame" x="-20" y="-2.5" width="40" height="5" rx="2.5" />
        <rect className="frame" x="11" y="-9" width="3.5" height="18" rx="1.7" />
        <ellipse className="paint" cx="-2" cy="0" rx="9" ry="6.5" />
      </>
    )
  if (type === 'Rickshaw')
    return (
      <>
        <rect className="paint" x="-26" y="-14" width="52" height="28" rx="11" />
        <rect className="glass" x="-19" y="-11" width="28" height="22" rx="5" opacity="0.7" />
        <rect className="glass" x="13" y="-5.5" width="9" height="11" rx="3" />
      </>
    )
  return (
    <>
      <rect className="paint" x="-33" y="-16" width="66" height="32" rx="10" />
      <rect className="glass" x="5" y="-12" width="15" height="24" rx="4" />
      <rect className="glass" x="-23" y="-12" width="13" height="24" rx="4" opacity="0.6" />
    </>
  )
}

const fmt1 = (x) => x.toFixed(1)

export default function Forecourt({ snap, petrolPumps, octanePumps, hint, compact }) {
  const W = compact ? 560 : 960
  const maxCols = compact ? 3 : 8
  const xBay = W - 168 // centre of a vehicle while fuelling
  const xDisp = W - 94 // left edge of the pump unit
  const xAway = W + 90 // where finished vehicles drive to
  const slotX = (col) => W - 270 - col * 78

  const petrolBottom = PETROL_TOP + petrolPumps * ROW
  const octTop = petrolBottom + 48
  const H = octTop + octanePumps * ROW + 14
  const geo = {
    Petrol: { rows: petrolPumps, top: PETROL_TOP },
    'High Octane': { rows: octanePumps, top: octTop },
  }
  const rowY = (pool, i) => geo[pool].top + i * ROW + ROW / 2

  const items = []
  const hidden = { Petrol: 0, 'High Octane': 0 }
  for (const pool of Object.keys(geo)) {
    const { rows } = geo[pool]
    snap.waiting[pool].forEach((v, k) => {
      const col = Math.floor(k / rows)
      if (col >= maxCols) { hidden[pool]++; return }
      items.push({ v, state: 'waiting', x: slotX(col), y: rowY(pool, k % rows) })
    })
  }
  for (const v of snap.fueling)
    items.push({ v, state: 'fueling', x: xBay, y: rowY(v.pool, v.pump - 1) })
  for (const v of snap.leaving)
    items.push({ v, state: 'leaving', x: xAway, y: rowY(v.pool, v.pump - 1) })
  for (const v of snap.balking) {
    const { rows } = geo[v.pool]
    const k = snap.waiting[v.pool].length
    items.push({
      v, state: 'balking',
      x: slotX(Math.min(Math.floor(k / rows), maxCols - 1)), y: rowY(v.pool, k % rows),
    })
  }

  const pumps = []
  for (const pool of Object.keys(geo))
    for (let i = 0; i < geo[pool].rows; i++) pumps.push({ pool, i, y: rowY(pool, i) })
  const busy = new Set(snap.fueling.map((v) => `${v.pool}:${v.pump - 1}`))
  const laneLines = []
  for (const pool of Object.keys(geo))
    for (let i = 1; i < geo[pool].rows; i++) laneLines.push(geo[pool].top + i * ROW)

  return (
    <div className="plan">
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Plan view of the station with ${petrolPumps} petrol pumps and ${octanePumps} high octane pumps`}>
        <rect className="tarmac" x="0" y="0" width={W} height={H} rx="18" />

        <text className="zone" x="26" y="28"><tspan className="dot petrol">● </tspan>Petrol, {petrolPumps} pump{petrolPumps > 1 ? 's' : ''}</text>
        <line className="divider" x1="26" x2={W - 26} y1={petrolBottom + 14} y2={petrolBottom + 14} />
        <text className="zone" x="26" y={octTop - 10}><tspan className="dot octane">● </tspan>High octane, {octanePumps} pump{octanePumps > 1 ? 's' : ''}</text>

        {laneLines.map((y) => <line key={y} className="lane" x1="26" x2={xDisp - 8} y1={y} y2={y} />)}

        {pumps.map(({ pool, i, y }) => {
          const on = busy.has(`${pool}:${i}`)
          const cls = pool === 'Petrol' ? 'petrol' : 'octane'
          return (
            <g key={`${pool}${i}`} className={`pump ${cls} ${on ? 'on' : ''}`} transform={`translate(${xDisp} ${y})`}>
              <rect className="unit" x="0" y="-27" width="34" height="54" rx="8" />
              <rect className="screen" x="6" y="-20" width="22" height="11" rx="3" />
              <text className="num" x="17" y="14" textAnchor="middle">{i + 1}</text>
            </g>
          )
        })}

        {snap.fueling.map((v) => (
          <line key={`h${v.id}`} className={`hose ${v.pool === 'Petrol' ? 'petrol' : 'octane'}`}
            x1={xBay + SPEC[v.vehicle].len / 2} x2={xDisp} y1={rowY(v.pool, v.pump - 1)} y2={rowY(v.pool, v.pump - 1)} />
        ))}

        {items.map(({ v, state, x, y }) => {
          const spec = SPEC[v.vehicle] ?? SPEC.Car
          const cls = v.pool === 'Petrol' ? 'petrol' : 'octane'
          const progress = state === 'fueling' && v.endMin != null ? Math.min(1, (snap.t - v.startMin) / (v.endMin - v.startMin)) : 0
          return (
            <g key={v.id} className={`veh ${state}`} style={{ transform: `translate(${x}px, ${y}px)`, opacity: state === 'leaving' ? 0 : 1 }}>
              <g className={state === 'balking' ? 'balk' : 'enter'}>
                <title>{`${v.vehicle} #${v.id}, ${v.pool.toLowerCase()}${v.waitMin != null ? `, waited ${fmt1(v.waitMin)} min` : ''}`}</title>
                <g className={`body ${cls}`}><Shape type={v.vehicle} /></g>
                {state === 'fueling' && (
                  <g transform={`translate(${-spec.len / 2} ${spec.w / 2 + 5})`}>
                    <rect className="track" width={spec.len} height="4" rx="2" />
                    <rect className={`fill ${cls}`} width={spec.len * progress} height="4" rx="2" />
                  </g>
                )}
                {state === 'balking' && <text className="turn" x="0" y="-22" textAnchor="middle">leaves</text>}
              </g>
            </g>
          )
        })}

        {['Petrol', 'High Octane'].map((pool) => hidden[pool] > 0 && (
          <g key={`more${pool}`} transform={`translate(24 ${geo[pool].top + (geo[pool].rows * ROW) / 2})`}>
            <rect className="more" x="0" y="-14" width="72" height="28" rx="14" />
            <text className="more-text" x="36" y="5" textAnchor="middle">+{hidden[pool]} more</text>
          </g>
        ))}
      </svg>
      {hint && <div className="hint-chip">{hint}</div>}
    </div>
  )
}
