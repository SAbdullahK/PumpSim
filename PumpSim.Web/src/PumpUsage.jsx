import { fmt, pct } from './derive.js'

export default function PumpUsage({ result }) {
  const T = result.runMinutes
  const rows = {}
  for (const v of result.vehicles) {
    if (v.pump == null || v.endMin == null) continue
    const k = `${v.pool}|${v.pump}`
    rows[k] ??= { pool: v.pool, pump: v.pump, n: 0, busy: 0 }
    rows[k].n++; rows[k].busy += v.endMin - v.startMin
  }
  const list = Object.values(rows).sort((a, b) => a.pool.localeCompare(b.pool) || a.pump - b.pump)
  return (
    <section className="panel">
      <h2>Use of each pump</h2>
      <p className="sub">From the first simulated day. With priority on, the top pump works hardest and the last one gets the leftovers.</p>
      <div className="table-wrap"><table className="dense">
        <thead><tr><th>Pool</th><th>Pump</th><th className="num">Vehicles served</th><th className="num">Busy share of the day</th></tr></thead>
        <tbody>{list.map((r) => (
          <tr key={`${r.pool}${r.pump}`}><td>{r.pool}</td><td>{r.pump}</td><td className="num">{r.n}</td><td className="num">{pct(r.busy / T)}</td></tr>
        ))}</tbody>
      </table></div>
    </section>
  )
}