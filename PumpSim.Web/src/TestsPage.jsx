import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { fmt } from './derive.js'

const ALPHAS = [0.01, 0.05, 0.10]
const axisTick = { fill: 'var(--muted)', fontSize: 12 }
const tipStyle = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--ink)' }

const fmtP = (p) => (p < 0.0001 ? '< 0.0001' : p.toFixed(4))
const fmtBin = (b) => {
  if (b.lower == null && b.upper != null) return `< ${fmt(b.upper, 2)}`
  if (b.lower != null && b.upper == null) return `≥ ${fmt(b.lower, 2)}`
  return `${fmt(b.lower, 2)}–${fmt(b.upper, 2)}`
}
const fmtParams = (d) =>
  Object.entries(d.params)
    .map(([k, v]) => `${k}=${fmt(v, 3)}`)
    .join(', ')

function downloadJson(obj, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function StatusPill({ reject, unavailable }) {
  if (unavailable) return <span className="pill neutral">N/A</span>
  return <span className={`pill ${reject ? 'reject' : 'pass'}`}>{reject ? 'Reject' : 'Pass'}</span>
}

function DataQualityBar({ dq }) {
  if (!dq) return null
  return (
    <dl className="dq-strip" aria-label="Dataset summary">
      <div className="dq-item"><dt>Source</dt><dd>{dq.source}</dd></div>
      <div className="dq-item"><dt>Rows</dt><dd>{dq.totalRows} <span className="muted">({dq.servedCount} served, {dq.balkedCount} left)</span></dd></div>
      <div className="dq-item"><dt>Missing values</dt><dd>{dq.missingVehicleCount} vehicle, {dq.missingServiceCount} service</dd></div>
      <div className="dq-item"><dt>Zero arrival gaps</dt><dd>{dq.zeroInterArrivalGaps} / {dq.totalInterArrivalGaps} <span className="muted">(integer minutes)</span></dd></div>
      <div className="dq-item"><dt>Break filter</dt><dd>{dq.breakExcluded ? `Excluded ${dq.excludedGapCount} gap (${dq.excludedGapMinutes} min)` : 'Included all gaps'}</dd></div>
    </dl>
  )
}

function toDistSpec(fitted) {
  if (!fitted) return null
  const p = fitted.params
  const blank = { mean: 0, sd: 0, shape: 0, scale: 0, min: 0, max: 0 }
  switch (fitted.type) {
    case 'exponential': return { ...blank, type: 'exponential', mean: p.mean }
    case 'gamma': return { ...blank, type: 'gamma', shape: p.shape, scale: p.scale }
    case 'normal': return { ...blank, type: 'normal', mean: p.mean, sd: p.sd }
    case 'uniform': return { ...blank, type: 'uniform', min: p.min, max: p.max }
    default: return null
  }
}

export default function TestsPage({ lastSimResult, canApplyToSim, onApplyToSimulator, onReportChange }) {
  const [alpha, setAlpha] = useState(0.05)
  const [excludeBreak, setExcludeBreak] = useState(true)
  const [bins, setBins] = useState(0)
  const [customOpen, setCustomOpen] = useState(false)
  const [customLabel, setCustomLabel] = useState('Custom sample')
  const [customText, setCustomText] = useState('')
  const [uploadedName, setUploadedName] = useState('')
  const [uploadedCsv, setUploadedCsv] = useState(null)

  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedSeriesKey, setSelectedSeriesKey] = useState('interArrival')
  const [selectedDistType, setSelectedDistType] = useState('gamma')

  const runTests = useCallback(async (opts = {}) => {
    const a = opts.alpha ?? alpha
    const eb = opts.excludeBreak ?? excludeBreak
    const b = opts.bins ?? bins
    const csv = opts.csv !== undefined ? opts.csv : uploadedCsv
    const rawValues = opts.customValues

    setLoading(true); setError('')
    try {
      let res
      if (csv || (rawValues && rawValues.length > 0)) {
        res = await fetch('/api/tests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            alpha: a,
            excludeBreak: eb,
            breakThresholdMin: 20,
            bins: b,
            csvContent: csv || null,
            customLabel: rawValues?.length ? customLabel : null,
            customValues: rawValues?.length ? rawValues : null,
          }),
        })
      } else {
        const params = new URLSearchParams({ alpha: String(a), excludeBreak: String(eb), bins: String(b) })
        res = await fetch(`/api/tests?${params.toString()}`)
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Tests API returned an error (${res.status}).`)
      setReport(data)
      onReportChange?.(data)
      if (data.series?.length) {
        const keep = data.series.find((s) => s.key === (rawValues?.length ? 'custom' : selectedSeriesKey))
        const nextSeries = keep ?? data.series[0]
        setSelectedSeriesKey(nextSeries.key)
        setSelectedDistType((cur) =>
          nextSeries.distributions.some((d) => d.distribution.type === cur)
            ? cur
            : nextSeries.recommendedDistribution,
        )
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alpha, excludeBreak, bins, uploadedCsv, customLabel, selectedSeriesKey])

  useEffect(() => {
    runTests()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const series = useMemo(
    () => report?.series?.find((s) => s.key === selectedSeriesKey) ?? report?.series?.[0] ?? null,
    [report, selectedSeriesKey],
  )
  const activeDist = useMemo(
    () => series?.distributions?.find((d) => d.distribution.type === selectedDistType)
      ?? series?.distributions?.[0] ?? null,
    [series, selectedDistType],
  )

  const binChartData = useMemo(
    () => (activeDist?.chiSquare?.bins ?? []).map((b) => ({
      label: fmtBin(b),
      observed: b.observed,
      expected: Number(b.expected.toFixed(2)),
    })),
    [activeDist],
  )

  const handleFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setUploadedName(file.name)
    setUploadedCsv(text)
    runTests({ csv: text })
  }

  const handleRunCustomValues = () => {
    const vals = customText
      .split(/[\s,;]+/)
      .map((s) => parseFloat(s))
      .filter((n) => Number.isFinite(n))
    if (vals.length < 5) {
      setError('Enter at least 5 numeric values separated by commas, spaces, or newlines.')
      return
    }
    runTests({ customValues: vals })
  }

  const canApply = Boolean(
    canApplyToSim &&
    report?.series?.some((s) => ['interArrival', 'bikeService', 'rickshawService', 'carPetrolService', 'carHighOctaneService'].includes(s.key)),
  )

  const handleApplyToSim = () => {
    if (!report || !onApplyToSimulator) return
    const keyMap = {
      bikeService: 'Bike',
      rickshawService: 'Rickshaw',
      carPetrolService: 'CarPetrol',
      carHighOctaneService: 'CarHighOctane',
    }
    const patch = {}
    const pickBest = (s) => s.distributions.find((d) => d.distribution.type === s.recommendedDistribution)?.distribution

    const arrSeries = report.series.find((s) => s.key === 'interArrival')
    if (arrSeries) {
      const spec = toDistSpec(pickBest(arrSeries))
      if (spec) patch.arrival = spec
    }

    const servicePatch = {}
    for (const s of report.series) {
      const target = keyMap[s.key]
      if (!target) continue
      const spec = toDistSpec(pickBest(s))
      if (spec) servicePatch[target] = spec
    }
    if (Object.keys(servicePatch).length > 0) patch.service = servicePatch

    const dq = report.dataQuality
    if (dq?.vehicleMix && Object.values(dq.vehicleMix).reduce((a, b) => a + b, 0) > 0) {
      patch.vehicleMix = dq.vehicleMix
    }
    if (dq && Number.isFinite(dq.highOctaneShareOfCars)) {
      patch.highOctaneShareOfCars = dq.highOctaneShareOfCars
    }

    onApplyToSimulator(patch)
  }

  const handleExportBundle = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      purpose: 'Structured payload for AI summarization of PumpSim queueing results and goodness-of-fit tests',
      goodnessOfFit: report,
      simulation: lastSimResult
        ? {
            replications: lastSimResult.replications,
            runMinutes: lastSimResult.runMinutes,
            config: lastSimResult.cfg,
            petrol: lastSimResult.petrol,
            highOctane: lastSimResult.highOctane,
          }
        : null,
    }
    downloadJson(payload, 'pumpsim_analysis_bundle.json')
  }

  return (
    <div className="tests-page">
      <section className="panel controls-bar" aria-label="Test settings">
        <div className="ctrl-group">
          <label className="ctrl-label" htmlFor="alpha-select">Significance (α)</label>
          <select id="alpha-select" value={alpha} onChange={(e) => {
            const v = parseFloat(e.target.value); setAlpha(v); runTests({ alpha: v })
          }}>
            {ALPHAS.map((a) => <option key={a} value={a}>{a.toFixed(2)}</option>)}
          </select>
        </div>
        <div className="ctrl-group">
          <label className="ctrl-label" htmlFor="bins-select">Chi-Square bins</label>
          <select id="bins-select" value={bins} onChange={(e) => {
            const v = parseInt(e.target.value, 10); setBins(v); runTests({ bins: v })
          }}>
            <option value={0}>Auto</option>
            {[5, 6, 7, 8, 10, 12].map((b) => <option key={b} value={b}>{b} bins</option>)}
          </select>
        </div>
        <label className="check-label">
          <input type="checkbox" checked={excludeBreak} onChange={(e) => {
            setExcludeBreak(e.target.checked); runTests({ excludeBreak: e.target.checked })
          }} />
          <span>Exclude break gaps (≥ 20 min)</span>
        </label>
        <div className="ctrl-actions">
          <label className="btn file-btn">
            <span>{uploadedName ? `CSV: ${uploadedName}` : 'Upload CSV'}</span>
            <input type="file" accept=".csv,text/csv" onChange={handleFile} hidden />
          </label>
          {uploadedCsv && (
            <button className="btn" onClick={() => { setUploadedCsv(null); setUploadedName(''); runTests({ csv: null }) }}>
              Use default
            </button>
          )}
          <button className="btn" onClick={() => setCustomOpen((o) => !o)} aria-expanded={customOpen}>
            Test custom values
          </button>
          <button
            className="btn"
            onClick={handleApplyToSim}
            disabled={!canApply}
            title="Apply each series' best-fit distribution, vehicle mix, and high-octane share to the Simulator and run it (keeps your current balk probability)."
          >
            Use in Simulator
          </button>
          <button className="btn primary" onClick={handleExportBundle} disabled={!report}>
            Export AI JSON
          </button>
        </div>
      </section>

      {customOpen && (
        <section className="panel" aria-label="Custom numeric series">
          <h2>Test your own values</h2>
          <p className="sub">Paste at least 5 numbers (comma, space, or newline separated) to run Chi-Square and KS tests against Exponential, Gamma, Normal, and Uniform.</p>
          <div className="custom-grid">
            <label className="field">
              <span>Series name</span>
              <input type="text" value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} />
            </label>
            <label className="field">
              <span>Values</span>
              <textarea rows={3} placeholder="e.g. 1.2, 0.4, 3.1, 2.0, 0.8, 1.5, ..." value={customText} onChange={(e) => setCustomText(e.target.value)} />
            </label>
          </div>
          <div className="settings-actions">
            <button className="btn primary" onClick={handleRunCustomValues} disabled={loading}>Run tests on values</button>
          </div>
        </section>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {loading && !report && <p className="muted loading">Running Chi-Square and Kolmogorov-Smirnov tests…</p>}

      {report && (<>
        <DataQualityBar dq={report.dataQuality} />

        <div className="tabs wrap" role="tablist" aria-label="Series to inspect">
          {report.series.map((s) => (
            <button key={s.key} role="tab" aria-selected={series?.key === s.key}
              onClick={() => { setSelectedSeriesKey(s.key); setSelectedDistType(s.recommendedDistribution) }}>
              {s.label} <span className="tab-n">n={s.stats.count}</span>
            </button>
          ))}
        </div>

        {series && (<>
          <section className="panel verdict-card">
            <div className="verdict-head">
              <div>
                <h2>{series.label}</h2>
                <p className="verdict-text">{series.verdict}</p>
              </div>
              <span className="badge">{series.role === 'arrival' ? 'Arrival process' : series.role === 'service' ? 'Service time' : 'Custom'}</span>
            </div>
            <dl className="stats-row">
              <div><dt>Count</dt><dd>{series.stats.count}</dd></div>
              <div><dt>Mean</dt><dd>{fmt(series.stats.mean, 3)} {series.unit}</dd></div>
              <div><dt>Std dev</dt><dd>{fmt(series.stats.std, 3)} {series.unit}</dd></div>
              <div><dt>CV (sd/mean)</dt><dd>{fmt(series.stats.cv, 3)}</dd></div>
              <div><dt>Min / Median / Max</dt><dd>{fmt(series.stats.min, 2)} / {fmt(series.stats.median, 2)} / {fmt(series.stats.max, 2)}</dd></div>
              <div><dt>Unique / Zeros</dt><dd>{series.stats.uniqueCount} / {series.stats.zeroCount}</dd></div>
            </dl>
            {series.notes.length > 0 && (
              <ul className="note-list">
                {series.notes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            )}
          </section>

          <section className="panel">
            <h2>Distribution goodness-of-fit comparison (α = {report.alpha.toFixed(2)})</h2>
            <p className="sub">Click any row to inspect its Chi-Square bins and KS cumulative curve below. Exponential corresponds to Markovian (M); Gamma/Normal/Uniform correspond to General (G).</p>
            <div className="table-wrap">
              <table className="dense">
                <thead>
                  <tr>
                    <th>Distribution</th>
                    <th>Fitted parameters</th>
                    <th className="num">χ² stat</th>
                    <th className="num">df</th>
                    <th className="num">χ² crit</th>
                    <th className="num">χ² p-value</th>
                    <th>χ² test</th>
                    <th className="num">KS D</th>
                    <th className="num">KS crit</th>
                    <th className="num">KS p-value</th>
                    <th>KS test</th>
                  </tr>
                </thead>
                <tbody>
                  {series.distributions.map((d) => {
                    const selected = activeDist?.distribution.type === d.distribution.type
                    const isBest = series.recommendedDistribution === d.distribution.type
                    return (
                      <tr key={d.distribution.type}
                        className={`clickable ${selected ? 'selected-row' : ''}`}
                        onClick={() => setSelectedDistType(d.distribution.type)}>
                        <td>
                          <strong>{d.distribution.label}</strong>
                          {isBest && <span className="rec-tag">Best</span>}
                        </td>
                        <td className="muted mono">{fmtParams(d.distribution)}</td>
                        <td className="num">{d.chiSquare.available ? fmt(d.chiSquare.statistic, 2) : '–'}</td>
                        <td className="num">{d.chiSquare.available ? d.chiSquare.degreesOfFreedom : '–'}</td>
                        <td className="num">{d.chiSquare.available ? fmt(d.chiSquare.criticalValue, 2) : '–'}</td>
                        <td className="num">{d.chiSquare.available ? fmtP(d.chiSquare.pValue) : '–'}</td>
                        <td><StatusPill reject={d.chiSquare.rejectNull} unavailable={!d.chiSquare.available} /></td>
                        <td className="num">{fmt(d.ks.statistic, 4)}</td>
                        <td className="num">{fmt(d.ks.criticalValue, 4)}</td>
                        <td className="num">{fmtP(d.ks.pValue)}</td>
                        <td><StatusPill reject={d.ks.rejectNull} /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {activeDist && (
            <div className="two">
              <section className="panel">
                <h2>Chi-Square: Observed vs Expected ({activeDist.distribution.label})</h2>
                <p className="sub">
                  {activeDist.chiSquare.available
                    ? `${activeDist.chiSquare.conclusion} — χ² = ${fmt(activeDist.chiSquare.statistic, 2)}, df = ${activeDist.chiSquare.degreesOfFreedom}, crit = ${fmt(activeDist.chiSquare.criticalValue, 2)}.`
                    : activeDist.chiSquare.unavailableReason}
                </p>
                <div className="chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={binChartData} margin={{ top: 6, right: 8, bottom: 18, left: 0 }}>
                      <CartesianGrid stroke="var(--grid)" vertical={false} />
                      <XAxis dataKey="label" tick={axisTick} stroke="var(--line)" angle={-20} textAnchor="end" interval={0} height={50} />
                      <YAxis allowDecimals={false} tick={axisTick} width={32} stroke="var(--line)" />
                      <Tooltip contentStyle={tipStyle} />
                      <Legend verticalAlign="top" height={28} />
                      <Bar dataKey="observed" name="Observed" fill="var(--petrol)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      <Bar dataKey="expected" name="Expected" fill="var(--octane)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="panel">
                <h2>KS Test: Empirical vs Theoretical CDF ({activeDist.distribution.label})</h2>
                <p className="sub">
                  {activeDist.ks.conclusion} — largest gap D = {fmt(activeDist.ks.statistic, 4)} at x = {fmt(activeDist.ks.maxGapAtX, 2)} {series.unit}.
                </p>
                <div className="chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={activeDist.ks.curve} margin={{ top: 6, right: 14, bottom: 6, left: 0 }}>
                      <CartesianGrid stroke="var(--grid)" vertical={false} />
                      <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tick={axisTick} stroke="var(--line)" />
                      <YAxis domain={[0, 1]} tick={axisTick} width={34} stroke="var(--line)" />
                      <Tooltip contentStyle={tipStyle} labelFormatter={(x) => `x = ${fmt(Number(x), 2)} ${series.unit}`} />
                      <Legend verticalAlign="top" height={28} />
                      <ReferenceLine x={activeDist.ks.maxGapAtX} stroke="var(--bad)" strokeDasharray="4 4" label={{ value: 'max D', position: 'insideTopRight', fill: 'var(--bad)', fontSize: 11 }} />
                      <Line type="stepAfter" dataKey="empirical" name="Empirical CDF" stroke="var(--petrol)" strokeWidth={2} dot={false} isAnimationActive={false} />
                      <Line type="monotone" dataKey="theoretical" name={`${activeDist.distribution.label} CDF`} stroke="var(--octane)" strokeWidth={2} dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
            </div>
          )}

          {activeDist && (
            <section className="panel">
              <h2>Chi-Square bin breakdown ({activeDist.distribution.label})</h2>
              <p className="sub">Bins with expected count &lt; 5 are merged automatically (Cochran rule).</p>
              <div className="table-wrap">
                <table className="dense">
                  <thead>
                    <tr>
                      <th>Interval ({series.unit})</th>
                      <th className="num">Observed (O)</th>
                      <th className="num">Expected (E)</th>
                      <th className="num">O − E</th>
                      <th className="num">(O − E)² / E</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeDist.chiSquare.bins.map((b, i) => (
                      <tr key={i}>
                        <td className="mono">{fmtBin(b)}</td>
                        <td className="num">{b.observed}</td>
                        <td className="num">{fmt(b.expected, 2)}</td>
                        <td className="num">{fmt(b.observed - b.expected, 2)}</td>
                        <td className="num">{fmt(b.contribution, 3)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>)}

        <section className="panel">
          <h2>Method notes</h2>
          <ul className="note-list">
            {report.methodNotes.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
          <p className="hint">
            Tip: Click <strong>Export AI JSON</strong> above to download a single structured JSON bundle combining both these goodness-of-fit test results and your latest simulation run — ready for a future AI summary endpoint.
          </p>
        </section>
      </>)}
    </div>
  )
}
