import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { fmt, pct } from './derive.js'
import { distMean } from './inputs.jsx'

const axisTick = { fill: 'var(--muted)', fontSize: 12 }
const tipStyle = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--ink)' }

function toExponentialSameMean(dist) {
  const m = distMean(dist) || 1
  return { type: 'exponential', mean: Math.round(m * 1000) / 1000, sd: 0, shape: 0, scale: 0, min: 0, max: 0 }
}

function buildPresets(baseCfg) {
  const makeMmc = (cfg) => ({
    ...cfg,
    arrival: toExponentialSameMean(cfg.arrival),
    service: Object.fromEntries(Object.entries(cfg.service).map(([k, d]) => [k, toExponentialSameMean(d)])),
  })
  return [
    {
      name: `Current (${baseCfg.petrolPumps}P / ${baseCfg.octanePumps}O)`,
      description: 'Your active Simulator configuration',
      config: baseCfg,
    },
    {
      name: `+1 Petrol (${baseCfg.petrolPumps + 1}P / ${baseCfg.octanePumps}O)`,
      description: 'Add one pump to the shared Petrol pool',
      config: { ...baseCfg, petrolPumps: baseCfg.petrolPumps + 1 },
    },
    {
      name: `+1 High Octane (${baseCfg.petrolPumps}P / ${baseCfg.octanePumps + 1}O)`,
      description: 'Add one pump to the High Octane pool',
      config: { ...baseCfg, octanePumps: baseCfg.octanePumps + 1 },
    },
    {
      name: `M/M/c baseline (${baseCfg.petrolPumps}P / ${baseCfg.octanePumps}O)`,
      description: 'Same means, all Exponential (shows textbook assumption gap)',
      config: makeMmc(baseCfg),
    },
  ]
}

export default function ComparePage({ baseConfig, onComparisonChange }) {
  const [econ, setEcon] = useState({
    profitPerServed: 120,
    lossPerBalked: 120,
    pumpCostPerDay: 1500,
    currency: 'PKR',
  })
  const [comparison, setComparison] = useState(null)
  const [optResult, setOptResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [optLoading, setOptLoading] = useState(false)
  const [error, setError] = useState('')

  const runCompare = useCallback(async (customEcon) => {
    if (!baseConfig) return
    const ec = customEcon ?? econ
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarios: buildPresets(baseConfig), economics: ec }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Compare API error (${res.status})`)
      setComparison(data)
      onComparisonChange?.(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [baseConfig, econ, onComparisonChange])

  const runOptimize = useCallback(async () => {
    if (!baseConfig) return
    setOptLoading(true); setError('')
    try {
      const res = await fetch('/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseConfig,
          economics: econ,
          minPetrol: 1, maxPetrol: 6,
          minOctane: 1, maxOctane: 3,
          replications: 15,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Optimize API error (${res.status})`)
      setOptResult(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setOptLoading(false)
    }
  }, [baseConfig, econ])

  useEffect(() => {
    if (baseConfig && !comparison) runCompare()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseConfig])

  const waitChart = useMemo(
    () => (comparison?.scenarios ?? []).map((s) => ({
      name: s.name.split(' (')[0],
      petrolWait: Number(s.petrol.avgWaitMin.mean.toFixed(2)),
      octaneWait: Number(s.highOctane.avgWaitMin.mean.toFixed(2)),
    })),
    [comparison],
  )
  const profitChart = useMemo(
    () => (comparison?.scenarios ?? []).map((s) => ({
      name: s.name.split(' (')[0],
      netProfit: Math.round(s.economics.netProfit),
      pumpCost: Math.round(s.economics.pumpCost),
      balkLoss: Math.round(s.economics.balkLoss),
    })),
    [comparison],
  )

  return (
    <div className="tests-page">
      <section className="panel controls-bar" aria-label="Economic assumptions">
        <div className="ctrl-group">
          <label className="ctrl-label">Profit / served</label>
          <input className="mini-num" type="number" value={econ.profitPerServed}
            onChange={(e) => setEcon((c) => ({ ...c, profitPerServed: parseFloat(e.target.value) || 0 }))} />
        </div>
        <div className="ctrl-group">
          <label className="ctrl-label">Loss / balked</label>
          <input className="mini-num" type="number" value={econ.lossPerBalked}
            onChange={(e) => setEcon((c) => ({ ...c, lossPerBalked: parseFloat(e.target.value) || 0 }))} />
        </div>
        <div className="ctrl-group">
          <label className="ctrl-label">Pump cost / day</label>
          <input className="mini-num" type="number" value={econ.pumpCostPerDay}
            onChange={(e) => setEcon((c) => ({ ...c, pumpCostPerDay: parseFloat(e.target.value) || 0 }))} />
        </div>
        <div className="ctrl-group">
          <label className="ctrl-label">Unit</label>
          <input className="mini-num" type="text" style={{ width: 68 }} value={econ.currency}
            onChange={(e) => setEcon((c) => ({ ...c, currency: e.target.value }))} />
        </div>
        <div className="ctrl-actions">
          <button className="btn primary" onClick={() => runCompare()} disabled={loading || !baseConfig}>
            {loading ? 'Comparing…' : 'Run scenarios'}
          </button>
          <button className="btn" onClick={runOptimize} disabled={optLoading || !baseConfig}>
            {optLoading ? 'Sweeping 18 configs…' : 'Find optimal pumps'}
          </button>
        </div>
      </section>

      {error && <p className="error" role="alert">{error}</p>}
      {loading && !comparison && <p className="muted loading">Running scenario comparisons…</p>}

      {comparison && (<>
        <div className="two">
          <section className="panel">
            <h2>Average wait time by scenario (Wq, min)</h2>
            <p className="sub">Lower is better. Compare adding pumps or switching to textbook M/M/c Exponential assumptions.</p>
            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={waitChart} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} stroke="var(--line)" />
                  <YAxis tick={axisTick} width={34} stroke="var(--line)" />
                  <Tooltip contentStyle={tipStyle} />
                  <Legend verticalAlign="top" height={28} />
                  <Bar dataKey="petrolWait" name="Petrol Wq (min)" fill="var(--petrol)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="octaneWait" name="High octane Wq (min)" fill="var(--octane)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="panel">
            <h2>Daily profit vs cost ({comparison.economics.currency})</h2>
            <p className="sub">Net profit = (Served × profit) − (Balked × loss) − (Total pumps × daily cost).</p>
            <div className="chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={profitChart} margin={{ top: 6, right: 10, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="var(--grid)" vertical={false} />
                  <XAxis dataKey="name" tick={axisTick} stroke="var(--line)" />
                  <YAxis tick={axisTick} width={54} stroke="var(--line)" />
                  <Tooltip contentStyle={tipStyle} />
                  <Legend verticalAlign="top" height={28} />
                  <Bar dataKey="netProfit" name="Net profit" fill="var(--petrol)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="pumpCost" name="Pump cost" fill="var(--neutral-series)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="balkLoss" name="Balk loss" fill="var(--bad)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>

        <section className="panel">
          <h2>Scenario comparison scorecard</h2>
          <p className="sub">Best wait: <strong>{comparison.bestByWait}</strong> · Best net profit: <strong>{comparison.bestByProfit}</strong>.</p>
          <div className="table-wrap">
            <table className="dense">
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Model</th>
                  <th className="num">Petrol Wq</th>
                  <th className="num">Petrol ρ</th>
                  <th className="num">Octane Wq</th>
                  <th className="num">Balked/day</th>
                  <th className="num">M/M/c Petrol Wq</th>
                  <th className="num">G/G/c Petrol Wq</th>
                  <th className="num">Net profit ({comparison.economics.currency})</th>
                </tr>
              </thead>
              <tbody>
                {comparison.scenarios.map((s) => (
                  <tr key={s.name}>
                    <td>
                      <strong>{s.name}</strong>
                      {s.name === comparison.bestByWait && <span className="rec-tag">Fastest</span>}
                      {s.name === comparison.bestByProfit && <span className="pill pass" style={{ marginLeft: 6 }}>Top profit</span>}
                    </td>
                    <td className="mono">{s.modelNotation}</td>
                    <td className="num">{fmt(s.petrol.avgWaitMin.mean)} <span className="muted">±{fmt(s.petrol.avgWaitMin.ci95, 1)}</span></td>
                    <td className="num">{pct(s.petrol.utilization.mean)}</td>
                    <td className="num">{fmt(s.highOctane.avgWaitMin.mean)} <span className="muted">±{fmt(s.highOctane.avgWaitMin.ci95, 1)}</span></td>
                    <td className="num">{fmt(s.economics.balkedPerDay, 1)}</td>
                    <td className="num muted">{s.analytical.petrol.stable ? fmt(s.analytical.petrol.mmcWqMin) : 'Unstable'}</td>
                    <td className="num muted">{s.analytical.petrol.stable ? fmt(s.analytical.petrol.ggcWqMin) : 'Unstable'}</td>
                    <td className="num"><strong>{Math.round(s.economics.netProfit).toLocaleString()}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </>)}

      {optResult && (
        <section className="panel">
          <h2>Pump cost optimizer (1–6 Petrol × 1–3 High Octane)</h2>
          <p className="sub">
            Best profit: <strong>{optResult.bestByProfit.petrolPumps} Petrol / {optResult.bestByProfit.octanePumps} High Octane</strong>{' '}
            ({Math.round(optResult.bestByProfit.netProfit).toLocaleString()} {optResult.economics.currency}/day, wait {fmt(optResult.bestByProfit.combinedWaitMin)} min)
            {' · '}Smallest setup with ≤ 2 min wait: <strong>{optResult.bestUnder2MinWait.petrolPumps}P / {optResult.bestUnder2MinWait.octanePumps}O</strong>.
          </p>
          <div className="table-wrap">
            <table className="dense">
              <thead>
                <tr>
                  <th>Petrol</th>
                  <th>High Octane</th>
                  <th className="num">Petrol Wq (min)</th>
                  <th className="num">Octane Wq (min)</th>
                  <th className="num">Combined Wq</th>
                  <th className="num">Balked/day</th>
                  <th className="num">Petrol ρ</th>
                  <th className="num">Net profit ({optResult.economics.currency})</th>
                </tr>
              </thead>
              <tbody>
                {[...optResult.grid].sort((a, b) => b.netProfit - a.netProfit).map((c) => {
                  const isBest = c.petrolPumps === optResult.bestByProfit.petrolPumps && c.octanePumps === optResult.bestByProfit.octanePumps
                  return (
                    <tr key={`${c.petrolPumps}-${c.octanePumps}`} className={isBest ? 'selected-row' : ''}>
                      <td>{c.petrolPumps}</td>
                      <td>{c.octanePumps}</td>
                      <td className="num">{fmt(c.petrolWaitMin)}</td>
                      <td className="num">{fmt(c.octaneWaitMin)}</td>
                      <td className="num">{fmt(c.combinedWaitMin)}</td>
                      <td className="num">{fmt(c.totalBalked, 1)}</td>
                      <td className="num">{pct(c.petrolUtil)}</td>
                      <td className="num">
                        <strong>{Math.round(c.netProfit).toLocaleString()}</strong>
                        {isBest && <span className="rec-tag">Optimal</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
