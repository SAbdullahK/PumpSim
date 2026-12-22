using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace PumpSim.Engine;

public sealed record SummarizeRequest(
    string? Question,
    JsonElement? Simulation,
    JsonElement? GoodnessOfFit,
    JsonElement? Validation,
    JsonElement? Comparison);

public sealed record SummarizeResponse(
    string Mode,                // "gemini" | "openai-compatible" | "local-analytical"
    string Model,
    string Headline,
    string Summary,
    List<string> KeyFindings,
    List<string> Recommendations,
    List<string> Warnings,
    string PromptPreview);

/// <summary>
/// Generates grounded natural-language summaries of PumpSim results.
/// Uses GEMINI_API_KEY or OPENAI_API_KEY (+ optional OPENAI_BASE_URL for Groq/Ollama) when set;
/// otherwise produces a deterministic, data-grounded analytical report with zero external calls.
/// </summary>
public static class AiSummarizer
{
        private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(45) };

    public static async Task<SummarizeResponse> SummarizeAsync(SummarizeRequest req, CancellationToken ct)
    {
        string prompt = BuildPrompt(req);

        string? geminiKey = Environment.GetEnvironmentVariable("GEMINI_API_KEY")?.Trim();
        if (!string.IsNullOrWhiteSpace(geminiKey))
        {
            string primary = (Environment.GetEnvironmentVariable("AI_MODEL") ?? "gemini-3-flash-preview").Trim();
            string[] candidates = new[]
            {
                primary,
                "gemini-3-flash-preview",
                "gemini-3-pro-preview",
                "gemini-3.1-flash-lite"
            }.Distinct().ToArray();

            Exception? lastEx = null;
            foreach (var model in candidates)
            {
                try
                {
                    using var perModelCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    perModelCts.CancelAfter(TimeSpan.FromSeconds(20));
                    string text = await CallGeminiAsync(geminiKey, model, prompt, perModelCts.Token);
                    return ParseOrWrapLlm("gemini", model, text, prompt);
                }
                catch (Exception ex)
                {
                    lastEx = ex;
                    Console.WriteLine($"[ai] {model} failed ({ex.Message}), trying next...");
                }
            }

            var fallback = BuildLocalSummary(req, prompt);
            fallback.Warnings.Add($"All Gemini models unavailable ({lastEx?.Message}); showing local analytical summary instead.");
            return fallback;
        }



        string? openaiKey = Environment.GetEnvironmentVariable("OPENAI_API_KEY");
        string? baseUrl = Environment.GetEnvironmentVariable("OPENAI_BASE_URL");
        if (!string.IsNullOrWhiteSpace(openaiKey) || !string.IsNullOrWhiteSpace(baseUrl))
        {
            string model = Environment.GetEnvironmentVariable("AI_MODEL") ?? "gpt-4o-mini";
            string endpoint = string.IsNullOrWhiteSpace(baseUrl)
                ? "https://api.openai.com/v1/chat/completions"
                : $"{baseUrl.TrimEnd('/')}/chat/completions";
            try
            {
                string text = await CallOpenAiCompatibleAsync(endpoint, openaiKey, model, prompt, ct);
                return ParseOrWrapLlm("openai-compatible", model, text, prompt);
            }
            catch (Exception ex)
            {
                var fallback = BuildLocalSummary(req, prompt);
                fallback.Warnings.Add($"LLM endpoint call failed ({ex.Message}); showing local analytical summary instead.");
                return fallback;
            }
        }

        return BuildLocalSummary(req, prompt);
    }

    private static string BuildPrompt(SummarizeRequest req)
    {
        var sb = new StringBuilder();
        sb.AppendLine("You are an operations research analyst summarizing petrol station queueing simulation results.");
        sb.AppendLine("Use ONLY the JSON numbers provided below. Do not invent metrics. Cite exact values.");
        sb.AppendLine("Return JSON with keys: headline (string), summary (string), keyFindings (string[]), recommendations (string[]), warnings (string[]).");
        if (!string.IsNullOrWhiteSpace(req.Question))
            sb.AppendLine($"Also specifically answer this user question inside summary/recommendations: {req.Question.Trim()}");

        if (req.Simulation.HasValue)
        {
            sb.AppendLine("\n## Simulation");
            sb.AppendLine(CompactJson(req.Simulation.Value));
        }
        if (req.GoodnessOfFit.HasValue)
        {
            sb.AppendLine("\n## Goodness-of-Fit Tests");
            sb.AppendLine(CompactJson(req.GoodnessOfFit.Value));
        }
        if (req.Validation.HasValue)
        {
            sb.AppendLine("\n## Real-vs-Simulated Validation");
            sb.AppendLine(CompactJson(req.Validation.Value));
        }
        if (req.Comparison.HasValue)
        {
            sb.AppendLine("\n## Scenario Comparison");
            sb.AppendLine(CompactJson(req.Comparison.Value));
        }
        return sb.ToString();
    }

    private static string CompactJson(JsonElement el)
    {
        string raw = el.GetRawText();
        return raw.Length > 12000 ? raw[..12000] + "... (truncated)" : raw;
    }

        private static async Task<string> CallGeminiAsync(string apiKey, string model, string prompt, CancellationToken ct)
    {
            string url = $"https://generativelanguage.googleapis.com/v1beta/models/{Uri.EscapeDataString(model)}:generateContent?key={Uri.EscapeDataString(apiKey)}";
        var body = new
        {
            contents = new[] { new { parts = new[] { new { text = prompt } } } },
            generationConfig = new
            {
                temperature = 0.2,
                responseMimeType = "application/json",
                thinkingConfig = new { thinkingBudget = 0 }
            }
        };
        using var resp = await Http.PostAsync(url,
            new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json"), ct);
        string rawResp = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
            throw new HttpRequestException($"{(int)resp.StatusCode} {resp.ReasonPhrase}: {rawResp}");
        using var doc = JsonDocument.Parse(rawResp);

        return doc.RootElement
            .GetProperty("candidates")[0]
            .GetProperty("content")
            .GetProperty("parts")[0]
            .GetProperty("text")
            .GetString() ?? "";
    }



    private static async Task<string> CallOpenAiCompatibleAsync(
        string endpoint, string? apiKey, string model, string prompt, CancellationToken ct)
    {
        using var msg = new HttpRequestMessage(HttpMethod.Post, endpoint);
        if (!string.IsNullOrWhiteSpace(apiKey))
            msg.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);

        var body = new
        {
            model,
            temperature = 0.2,
            messages = new[]
            {
                new { role = "system", content = "You are a concise operations research analyst. Reply with valid JSON only." },
                new { role = "user", content = prompt }
            }
        };
        msg.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
        using var resp = await Http.SendAsync(msg, ct);
        resp.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await resp.Content.ReadAsStringAsync(ct));
        return doc.RootElement
            .GetProperty("choices")[0]
            .GetProperty("message")
            .GetProperty("content")
            .GetString() ?? "";
    }

    private static SummarizeResponse ParseOrWrapLlm(string mode, string model, string rawText, string prompt)
    {
        try
        {
            string cleaned = rawText.Trim();
            if (cleaned.StartsWith("```"))
            {
                int firstNl = cleaned.IndexOf('\n');
                int lastFence = cleaned.LastIndexOf("```", StringComparison.Ordinal);
                if (firstNl > 0 && lastFence > firstNl)
                    cleaned = cleaned[(firstNl + 1)..lastFence].Trim();
            }
            using var doc = JsonDocument.Parse(cleaned);
            var root = doc.RootElement;
            List<string> ReadList(string name) =>
                root.TryGetProperty(name, out var arr) && arr.ValueKind == JsonValueKind.Array
                    ? arr.EnumerateArray().Select(x => x.GetString() ?? "").Where(s => s.Length > 0).ToList()
                    : [];

            return new SummarizeResponse(
                mode, model,
                root.TryGetProperty("headline", out var h) ? h.GetString() ?? "AI Summary" : "AI Summary",
                root.TryGetProperty("summary", out var s) ? s.GetString() ?? rawText : rawText,
                ReadList("keyFindings"), ReadList("recommendations"), ReadList("warnings"), prompt);
        }
        catch
        {
            return new SummarizeResponse(mode, model, "AI Summary", rawText, [], [], [], prompt);
        }
    }

    private static SummarizeResponse BuildLocalSummary(SummarizeRequest req, string prompt)
    {
        var findings = new List<string>();
        var recs = new List<string>();
        var warnings = new List<string>();
        string headline = "Station Queueing & Goodness-of-Fit Analysis";
        var summaryParts = new List<string>();

        if (req.Simulation.HasValue && req.Simulation.Value.ValueKind == JsonValueKind.Object)
        {
            var sim = req.Simulation.Value;
            if (sim.TryGetProperty("petrol", out var p) && sim.TryGetProperty("highOctane", out var o))
            {
                double pw = GetNum(p, "avgWaitMin", "mean");
                double pu = GetNum(p, "utilization", "mean");
                double pb = GetNum(p, "balkRate", "mean");
                int pp = (int)GetNum(p, "pumps");

                double ow = GetNum(o, "avgWaitMin", "mean");
                double ou = GetNum(o, "utilization", "mean");
                double ob = GetNum(o, "balkRate", "mean");
                int op = (int)GetNum(o, "pumps");

                string bottleneck = pw >= ow ? "Petrol" : "High Octane";
                headline = $"{bottleneck} pool is the primary bottleneck (Petrol Wq = {pw:F2} min, High Octane Wq = {ow:F2} min)";
                summaryParts.Add($"Across simulated runs, the Petrol pool ({pp} pump{(pp > 1 ? "s" : "")}) averages {pw:F2} min wait at {pu * 100:F1}% utilization ({pb * 100:F1}% leaving), while High Octane ({op} pump{(op > 1 ? "s" : "")}) averages {ow:F2} min wait at {ou * 100:F1}% utilization ({ob * 100:F1}% leaving).");

                findings.Add($"Petrol pool: {pp} pumps, Wq = {pw:F2} min, utilization = {pu * 100:F1}%, balk rate = {pb * 100:F1}%.");
                findings.Add($"High Octane pool: {op} pump{(op > 1 ? "s" : "")}, Wq = {ow:F2} min, utilization = {ou * 100:F1}%, balk rate = {ob * 100:F1}%.");

                if (pu >= 0.85 || pw >= 5.0)
                    recs.Add($"Add 1 Petrol pump ({pp} → {pp + 1}) and test in the Compare tab — Petrol is operating under heavy congestion (ρ = {pu * 100:F1}%, Wq = {pw:F2} min).");
                if (ou >= 0.80 || ow >= 5.0)
                    recs.Add($"Consider adding 1 High Octane pump ({op} → {op + 1}) to protect premium car wait times.");
                if (pu < 0.70 && pw < 2.0 && ou < 0.70 && ow < 2.0)
                    recs.Add("Current pump capacity keeps waits below 2 minutes in both pools; evaluate cost savings in Compare → Cost Optimizer.");
            }
        }

        if (req.GoodnessOfFit.HasValue && req.GoodnessOfFit.Value.TryGetProperty("series", out var sArr) && sArr.ValueKind == JsonValueKind.Array)
        {
            int expRejected = 0, tested = 0;
            foreach (var s in sArr.EnumerateArray())
            {
                string label = s.TryGetProperty("label", out var l) ? l.GetString() ?? "" : "";
                string rec = s.TryGetProperty("recommendedDistribution", out var r) ? r.GetString() ?? "" : "";
                if (s.TryGetProperty("distributions", out var ds) && ds.ValueKind == JsonValueKind.Array)
                {
                    foreach (var d in ds.EnumerateArray())
                    {
                        if (d.TryGetProperty("distribution", out var meta) &&
                            meta.TryGetProperty("type", out var t) && t.GetString() == "exponential")
                        {
                            tested++;
                            bool pass = d.TryGetProperty("overallPass", out var op) && op.GetBoolean();
                            if (!pass) expRejected++;
                        }
                    }
                }
                findings.Add($"Distribution test — {label}: best/closest fit is {rec}.");
            }
            if (tested > 0)
            {
                summaryParts.Add($"Goodness-of-fit tests rejected Exponential in {expRejected} of {tested} tested series, supporting a general queueing model (G/G/c) over textbook M/M/c.");
                if (expRejected >= 2)
                    recs.Add("Avoid assuming M/M/c Exponential service times for capacity planning — compare M/M/c vs G/G/c in the Compare tab to see the error.");
            }
            if (req.GoodnessOfFit.Value.TryGetProperty("dataQuality", out var dq) && dq.ValueKind == JsonValueKind.Object)
            {
                int zeros = (int)GetNum(dq, "zeroInterArrivalGaps");
                if (zeros > 0)
                    warnings.Add($"{zeros} inter-arrival gaps are exact 0 minutes due to whole-minute rounding; continuous KS tests should be interpreted alongside integer-binned Chi-Square results.");
            }
        }

        if (req.Validation.HasValue && req.Validation.Value.TryGetProperty("withinCiCount", out var wc) &&
            req.Validation.Value.TryGetProperty("totalCompared", out var tc))
        {
            int w = wc.GetInt32(), total = tc.GetInt32();
            summaryParts.Add($"Model validation matched {w} of {total} real-station metrics inside the simulated 95% confidence interval.");
            findings.Add($"Real-vs-Simulated validation score: {w}/{total} metrics inside 95% CI.");
            if (w < total / 2)
                recs.Add("Enable the 12:59–13:30 break / rush-hour schedule or click 'Use in Simulator' on Tests to improve fit against the real station log.");
        }

        if (req.Comparison.HasValue && req.Comparison.Value.TryGetProperty("bestByProfit", out var bp) &&
            req.Comparison.Value.TryGetProperty("bestByWait", out var bw))
        {
            findings.Add($"Scenario lab winners — Lowest wait: {bw.GetString()}; Highest net profit: {bp.GetString()}.");
            recs.Add($"Review '{bp.GetString()}' if optimizing daily net profit, or '{bw.GetString()}' if minimizing customer waiting time.");
        }

        if (!string.IsNullOrWhiteSpace(req.Question))
        {
            warnings.Add($"Live LLM is not configured, so free-form Q&A answered from structured metrics only. Set GEMINI_API_KEY or OPENAI_API_KEY (+ optional OPENAI_BASE_URL for Ollama/Groq) to enable full conversational AI.");
        }

        if (summaryParts.Count == 0)
            summaryParts.Add("Run a simulation or open Data Tests first to populate metrics for summarization.");

        if (recs.Count == 0)
            recs.Add("Run Compare scenarios (+1 Petrol, +1 High Octane, M/M/c baseline) to quantify capacity trade-offs.");

        return new SummarizeResponse(
            Mode: "local-analytical",
            Model: "deterministic-stats-v1",
            Headline: headline,
            Summary: string.Join(" ", summaryParts),
            KeyFindings: findings,
            Recommendations: recs,
            Warnings: warnings,
            PromptPreview: prompt);
    }

    private static double GetNum(JsonElement obj, params string[] path)
    {
        var cur = obj;
        foreach (var k in path)
        {
            if (cur.ValueKind != JsonValueKind.Object || !cur.TryGetProperty(k, out cur)) return 0;
        }
        return cur.ValueKind == JsonValueKind.Number ? cur.GetDouble() : 0;
    }
}
