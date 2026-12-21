import { useCallback, useEffect, useState } from 'react'

function buildMarkdownReport({ summary, sim, gof, validation, comparison }) {
  const lines = [
    '# PumpSim Analysis Report',
    `_Generated: ${new Date().toISOString()}_`,
    '',
  ]
  if (summary) {
    lines.push(`## ${summary.headline}`, '', summary.summary, '')
    lines.push(`_Engine: ${summary.mode} (${summary.model})_`, '')
    if (summary.keyFindings?.length) {
      lines.push('### Key Findings', ...summary.keyFindings.map((x) => `- ${x}`), '')
    }
    if (summary.recommendations?.length) {
      lines.push('### Recommendations', ...summary.recommendations.map((x) => `- ${x}`), '')
    }
    if (summary.warnings?.length) {
      lines.push('### Caveats & Warnings', ...summary.warnings.map((x) => `- ${x}`), '')
    }
  }
  if (sim) {
    lines.push(
      '## Simulation Summary',
      `| Pool | Pumps | Avg Wait (Wq) | Avg System (W) | Avg Queue (Lq) | Utilization | Balk Rate |`,
      `| --- | ---: | ---: | ---: | ---: | ---: | ---: |`,
      `| Petrol | ${sim.petrol.pumps} | ${sim.petrol.avgWaitMin.mean.toFixed(2)} ± ${sim.petrol.avgWaitMin.ci95.toFixed(2)} | ${sim.petrol.avgSystemMin.mean.toFixed(2)} | ${sim.petrol.avgQueueLength.mean.toFixed(2)} | ${(sim.petrol.utilization.mean * 100).toFixed(1)}% | ${(sim.petrol.balkRate.mean * 100).toFixed(1)}% |`,
      `| High Octane | ${sim.highOctane.pumps} | ${sim.highOctane.avgWaitMin.mean.toFixed(2)} ± ${sim.highOctane.avgWaitMin.ci95.toFixed(2)} | ${sim.highOctane.avgSystemMin.mean.toFixed(2)} | ${sim.highOctane.avgQueueLength.mean.toFixed(2)} | ${(sim.highOctane.utilization.mean * 100).toFixed(1)}% | ${(sim.highOctane.balkRate.mean * 100).toFixed(1)}% |`,
      '',
    )
  }
  if (validation?.comparisons?.length) {
    lines.push(`## Real-vs-Simulated Validation (${validation.withinCiCount}/${validation.totalCompared} within 95% CI)`, '')
    lines.push('| Pool | Metric | Real | Simulated (95% CI) | Match |', '| --- | --- | ---: | ---: | :---: |')
    for (const c of validation.comparisons) {
      lines.push(`| ${c.pool} | ${c.metric} | ${c.realValue} | ${c.simMean} ± ${c.simCi95} | ${c.withinCi95 ? 'Yes' : 'No'} |`)
    }
    lines.push('')
  }
  if (gof?.series?.length) {
    lines.push('## Goodness-of-Fit Verdicts', '')
    for (const s of gof.series) lines.push(`- **${s.label}** (n=${s.stats.count}): ${s.verdict}`)
    lines.push('')
  }
  if (comparison?.scenarios?.length) {
    lines.push(`## Scenario Comparison (Best wait: ${comparison.bestByWait}; Best profit: ${comparison.bestByProfit})`, '')
    lines.push('| Scenario | Model | Petrol Wq | Octane Wq | Balked/day | Net Profit |', '| --- | --- | ---: | ---: | ---: | ---: |')
    for (const s of comparison.scenarios) {
      lines.push(`| ${s.name} | ${s.modelNotation} | ${s.petrol.avgWaitMin.mean.toFixed(2)} | ${s.highOctane.avgWaitMin.mean.toFixed(2)} | ${s.economics.balkedPerDay.toFixed(1)} | ${Math.round(s.economics.netProfit)} ${comparison.economics.currency} |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

function downloadText(text, filename, mime = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function InsightsPage({ lastSimResult, lastGoF, lastValidation, lastComparison, baseConfig }) {
  const [question, setQuestion] = useState('')
  const [summary, setSummary] = useState(null)
  const [gofData, setGofData] = useState(lastGoF)
  const [valData, setValData] = useState(lastValidation)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const generate = useCallback(async (q) => {
    setLoading(true); setError('')
    try {
      let g = gofData
      if (!g) {
        const r = await fetch('/api/tests')
        if (r.ok) { g = await r.json(); setGofData(g) }
      }
      let v = valData
      if (!v && baseConfig) {
        const r = await fetch('/api/validation', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(baseConfig),
        })
        if (r.ok) { v = await r.json(); setValData(v) }
      }
      const simPayload = lastSimResult
        ? {
            replications: lastSimResult.replications,
            config: lastSimResult.cfg,
            petrol: lastSimResult.petrol,
            highOctane: lastSimResult.highOctane,
            analytical: lastSimResult.analytical,
          }
        : null

      const res = await fetch('/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q?.trim() || null,
          simulation: simPayload,
          goodnessOfFit: g || null,
          validation: v || null,
          comparison: lastComparison || null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `Summarize API error (${res.status})`)
      setSummary(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [gofData, valData, baseConfig, lastSimResult, lastComparison])

  useEffect(() => {
    generate('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const exportMd = () => {
    const md = buildMarkdownReport({
      summary, sim: lastSimResult, gof: gofData, validation: valData, comparison: lastComparison,
    })
    downloadText(md, 'pumpsim_report.md', 'text/markdown')
  }

  return (
    <div className="tests-page">
      <section className="panel controls-bar" aria-label="AI summary controls">
        <input
          className="question-input"
          type="text"
          placeholder="Optional question, e.g. 'Should we add a 4th petrol pump or a 2nd high octane pump?'"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') generate(question) }}
        />
        <div className="ctrl-actions">
          <button className="btn primary" onClick={() => generate(question)} disabled={loading}>
            {loading ? 'Analyzing…' : 'Generate summary'}
          </button>
          <button className="btn" onClick={exportMd} disabled={!summary}>Export Markdown</button>
          <button className="btn no-print" onClick={() => window.print()}>Print / PDF</button>
        </div>
      </section>

      {error && <p className="error" role="alert">{error}</p>}
      {loading && !summary && <p className="muted loading">Building grounded summary from simulation and test results…</p>}

      {summary && (<>
        <section className="panel verdict-card">
          <div className="verdict-head">
            <div>
              <h2>{summary.headline}</h2>
              <p className="verdict-text" style={{ fontWeight: 400 }}>{summary.summary}</p>
            </div>
            <span className="badge" title="Active summarization engine">
              {summary.mode === 'local-analytical' ? 'Local Analytical' : `${summary.mode} · ${summary.model}`}
            </span>
          </div>
          {summary.mode === 'local-analytical' && (
            <p className="hint" style={{ marginBottom: 0 }}>
              Running in zero-key <strong>Local Analytical</strong> mode. Set <code>GEMINI_API_KEY</code> or <code>OPENAI_API_KEY</code> (plus optional <code>OPENAI_BASE_URL</code> for Ollama/Groq) before running <code>dotnet run</code> to switch to live LLM summaries &amp; Q&amp;A.
            </p>
          )}
        </section>

        <div className="two">
          <section className="panel">
            <h2>Key findings</h2>
            <ul className="insight-list">
              {summary.keyFindings.map((f, i) => <li key={i}>{f}</li>)}
              {summary.keyFindings.length === 0 && <li className="muted">No findings returned.</li>}
            </ul>
          </section>
          <section className="panel">
            <h2>Recommendations</h2>
            <ul className="insight-list rec">
              {summary.recommendations.map((r, i) => <li key={i}>{r}</li>)}
              {summary.recommendations.length === 0 && <li className="muted">No recommendations returned.</li>}
            </ul>
          </section>
        </div>

        {summary.warnings?.length > 0 && (
          <section className="panel">
            <h2>Data &amp; method caveats</h2>
            <ul className="note-list">
              {summary.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          </section>
        )}

        <section className="panel">
          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Inspect grounded LLM prompt payload</summary>
            <pre className="prompt-pre">{summary.promptPreview}</pre>
          </details>
        </section>
      </>)}
    </div>
  )
}
