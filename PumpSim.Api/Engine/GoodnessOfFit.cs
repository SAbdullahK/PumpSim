namespace PumpSim.Engine;

// ---------- response models (structured for UI and future AI summarization) ----------

public sealed record DescriptiveStats(
    int Count, double Mean, double Std, double Variance, double Cv,
    double Min, double Q1, double Median, double Q3, double Max,
    int ZeroCount, int UniqueCount);

public sealed record FittedDistribution(
    string Type, string Label, Dictionary<string, double> Params, int EstimatedParamCount);

public sealed record ChiSquareBin(
    double? Lower, double? Upper, int Observed, double Expected, double Contribution);

public sealed record ChiSquareResult(
    bool Available, string? UnavailableReason,
    double Statistic, int DegreesOfFreedom, int BinCount,
    double CriticalValue, double PValue, double Alpha,
    bool RejectNull, string Conclusion,
    List<ChiSquareBin> Bins);

public sealed record CdfPoint(double X, double Empirical, double Theoretical);

public sealed record KsResult(
    double Statistic, double DPlus, double DMinus, double MaxGapAtX,
    double CriticalValue, double PValue, double Alpha,
    bool RejectNull, string Conclusion,
    List<CdfPoint> Curve);

public sealed record DistributionTestReport(
    FittedDistribution Distribution,
    ChiSquareResult ChiSquare,
    KsResult Ks,
    bool OverallPass,
    string Summary);

public sealed record SeriesTestReport(
    string Key, string Label, string Unit, string Role,
    DescriptiveStats Stats,
    string RecommendedDistribution,
    string Verdict,
    List<string> Notes,
    List<DistributionTestReport> Distributions);

public sealed record DataQualitySummary(
    string Source, int TotalRows, int ServedCount, int BalkedCount,
    int MissingVehicleCount, int MissingServiceCount,
    bool BreakExcluded, int ExcludedGapCount, double ExcludedGapMinutes,
    int ZeroInterArrivalGaps, int TotalInterArrivalGaps,
    Dictionary<string, double> VehicleMix,
    double HighOctaneShareOfCars,
    double OverallBalkRate);

public sealed record GoFRequest(
    double Alpha = 0.05,
    bool ExcludeBreak = true,
    double BreakThresholdMin = 20.0,
    int Bins = 0,                      // 0 = auto
    string? CsvContent = null,         // optional uploaded CSV (same schema as petrol_pump_300.csv)
    string? CustomLabel = null,        // optional custom raw numeric series
    double[]? CustomValues = null,
    string CustomUnit = "min");

public sealed record GoFResponse(
    DateTimeOffset GeneratedAt,
    double Alpha,
    DataQualitySummary? DataQuality,
    List<SeriesTestReport> Series,
    List<string> MethodNotes);

// ---------- engine ----------

public static class GoodnessOfFit
{
    public static SeriesTestReport AnalyzeSeries(
        string key, string label, string unit, string role,
        double[] rawValues, double alpha = 0.05, int requestedBins = 0,
        List<string>? extraNotes = null)
    {
        if (alpha is <= 0 or >= 0.5)
            throw new ArgumentException("Alpha must be between 0 and 0.5 (exclusive).");

        var values = rawValues.Where(double.IsFinite).OrderBy(x => x).ToArray();
        if (values.Length < 5)
            throw new ArgumentException($"Series '{label}' needs at least 5 numeric values (got {values.Length}).");

        var stats = Describe(values);
        var notes = new List<string>();
        if (extraNotes != null) notes.AddRange(extraNotes);
        if (stats.UniqueCount < values.Length * 0.6)
            notes.Add($"Data contains many repeated values ({stats.UniqueCount} unique out of {values.Length}); rounded/discrete data uses continuity-corrected integer bins for Chi-Square when applicable.");
        if (stats.ZeroCount > 0)
            notes.Add($"{stats.ZeroCount} observations ({100.0 * stats.ZeroCount / values.Length:F1}%) are exact zeros.");
        if (stats.Min >= 0 && stats.Mean - 2 * stats.Std < 0)
            notes.Add("Normal assigns substantial probability mass below 0 for this series, which is impossible for non-negative durations.");
        notes.Add("Distribution parameters were estimated from the sample (method of moments / MLE). Standard KS p-values are conservative when parameters are estimated.");

        var candidates = FitCandidates(values);
        var reports = candidates
            .Select(fit => EvaluateDistribution(values, stats, fit, alpha, requestedBins))
            .ToList();

        // Pick best: prefer distributions passing both tests (or fewest rejections),
        // avoid ranking Normal above non-negative distributions when data is >= 0 and Normal fails Chi-Square badly,
        // then prefer highest Chi-Square p-value, then lowest KS D statistic.
        var best = reports
            .OrderByDescending(r => r.OverallPass)
            .ThenByDescending(r => (!r.Ks.RejectNull ? 1 : 0) + (r.ChiSquare.Available && !r.ChiSquare.RejectNull ? 1 : 0))
            .ThenByDescending(r => stats.Min < 0 || r.Distribution.Type != "normal" || r.OverallPass)
            .ThenByDescending(r => r.ChiSquare.Available ? r.ChiSquare.PValue : -1)
            .ThenBy(r => r.Ks.Statistic)
            .First();

        var exp = reports.FirstOrDefault(r => r.Distribution.Type == "exponential");
        string verdict;
        if (best.OverallPass)
        {
            verdict = exp is { OverallPass: false }
                ? $"Best fit is {best.Distribution.Label} (passes both tests; Exponential is rejected at α = {alpha:0.##})."
                : $"Best fit is {best.Distribution.Label} (passes both Chi-Square and KS at α = {alpha:0.##}).";
        }
        else if (best.ChiSquare.Available && !best.ChiSquare.RejectNull)
        {
            verdict = $"Closest fit is {best.Distribution.Label} (passes Chi-Square, rejected by KS at α = {alpha:0.##}).";
        }
        else if (!best.Ks.RejectNull)
        {
            verdict = $"Closest fit is {best.Distribution.Label} (passes KS, rejected by Chi-Square at α = {alpha:0.##}).";
        }
        else
        {
            string detail = best.ChiSquare.Available
                ? $"χ² p = {FmtP(best.ChiSquare.PValue)}, KS D = {best.Ks.Statistic:F3}"
                : $"KS D = {best.Ks.Statistic:F3}";
            verdict = $"No standard distribution passed both tests at α = {alpha:0.##}; closest overall is {best.Distribution.Label} ({detail}).";
        }

        return new SeriesTestReport(key, label, unit, role, stats, best.Distribution.Type, verdict, notes, reports);
    }

    public static DescriptiveStats Describe(double[] sorted)
    {
        int n = sorted.Length;
        double mean = sorted.Average();
        double var = n > 1 ? sorted.Sum(x => (x - mean) * (x - mean)) / (n - 1) : 0;
        double std = Math.Sqrt(var);
        double cv = mean > 0 ? std / mean : 0;
        return new DescriptiveStats(
            Count: n,
            Mean: Round4(mean),
            Std: Round4(std),
            Variance: Round4(var),
            Cv: Round4(cv),
            Min: Round4(sorted[0]),
            Q1: Round4(Percentile(sorted, 0.25)),
            Median: Round4(Percentile(sorted, 0.5)),
            Q3: Round4(Percentile(sorted, 0.75)),
            Max: Round4(sorted[^1]),
            ZeroCount: sorted.Count(x => x == 0),
            UniqueCount: sorted.Distinct().Count());
    }

    private static double Percentile(double[] sorted, double p)
    {
        if (sorted.Length == 1) return sorted[0];
        double idx = p * (sorted.Length - 1);
        int lo = (int)Math.Floor(idx);
        int hi = (int)Math.Ceiling(idx);
        if (lo == hi) return sorted[lo];
        return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
    }

    private static List<FittedDistribution> FitCandidates(double[] sorted)
    {
        int n = sorted.Length;
        double mean = sorted.Average();
        double variance = n > 1 ? sorted.Sum(x => (x - mean) * (x - mean)) / (n - 1) : 0;
        double std = Math.Sqrt(variance);
        double min = sorted[0];
        double max = sorted[^1];

        var list = new List<FittedDistribution>();
        if (mean > 0)
            list.Add(new FittedDistribution(
                "exponential", "Exponential",
                new() { ["mean"] = Round4(mean), ["rate"] = Round4(1.0 / mean) },
                EstimatedParamCount: 1));

        if (mean > 0 && variance > 0)
        {
            double shape = mean * mean / variance;
            double scale = variance / mean;
            list.Add(new FittedDistribution(
                "gamma", "Gamma",
                new() { ["shape"] = Round4(shape), ["scale"] = Round4(scale), ["mean"] = Round4(mean) },
                EstimatedParamCount: 2));
        }

        if (std > 0)
            list.Add(new FittedDistribution(
                "normal", "Normal",
                new() { ["mean"] = Round4(mean), ["sd"] = Round4(std) },
                EstimatedParamCount: 2));

        if (max > min)
            list.Add(new FittedDistribution(
                "uniform", "Uniform",
                new() { ["min"] = Round4(min), ["max"] = Round4(max) },
                EstimatedParamCount: 2));

        return list;
    }

    private static Func<double, double> BuildCdf(FittedDistribution f) => f.Type switch
    {
        "exponential" => x => StatMath.ExponentialCdf(x, f.Params["mean"]),
        "gamma"       => x => StatMath.GammaCdf(x, f.Params["shape"], f.Params["scale"]),
        "normal"      => x => StatMath.NormalCdf(x, f.Params["mean"], f.Params["sd"]),
        "uniform"     => x => StatMath.UniformCdf(x, f.Params["min"], f.Params["max"]),
        _ => throw new ArgumentException($"Unknown distribution '{f.Type}'.")
    };

    private static DistributionTestReport EvaluateDistribution(
        double[] sorted, DescriptiveStats stats, FittedDistribution fit, double alpha, int requestedBins)
    {
        var cdf = BuildCdf(fit);
        var chi = RunChiSquare(sorted, stats, fit, cdf, alpha, requestedBins);
        var ks = RunKs(sorted, cdf, alpha);

        bool overallPass = !ks.RejectNull && (!chi.Available || !chi.RejectNull);
        string chiTxt = chi.Available
            ? $"χ² = {chi.Statistic:F2} (df = {chi.DegreesOfFreedom}, p = {FmtP(chi.PValue)})"
            : $"χ² unavailable ({chi.UnavailableReason})";
        string ksTxt = $"KS D = {ks.Statistic:F3} (p = {FmtP(ks.PValue)})";
        string status = overallPass ? "Do not reject" : "Reject";
        return new DistributionTestReport(fit, chi, ks, overallPass, $"{status} {fit.Label}: {chiTxt}; {ksTxt}.");
    }

    private static ChiSquareResult RunChiSquare(
        double[] sorted, DescriptiveStats stats, FittedDistribution fit,
        Func<double, double> cdf, double alpha, int requestedBins)
    {
        int n = sorted.Length;
        int minBinsRequired = fit.EstimatedParamCount + 2; // guarantees df >= 1
        int k = requestedBins > 0
            ? Math.Clamp(requestedBins, minBinsRequired, Math.Max(minBinsRequired, n / 5))
            : Math.Clamp((int)Math.Floor(1.0 + 3.322 * Math.Log10(n)), minBinsRequired, Math.Max(minBinsRequired, Math.Min(12, n / 5)));

        // Build initial quantile edges over the distribution support so expected counts are balanced (~n/k).
        double supportLo = fit.Type is "exponential" or "gamma" ? 0.0
            : fit.Type == "uniform" ? stats.Min
            : double.NegativeInfinity;
        double supportHi = fit.Type == "uniform" ? stats.Max : double.PositiveInfinity;

        bool isIntegerRounded = requestedBins == 0
            && stats.Min >= 0
            && stats.UniqueCount <= 20
            && n >= 20
            && sorted.All(x => Math.Abs(x - Math.Round(x)) < 1e-9);

        List<double> rawEdges;
        if (isIntegerRounded)
        {
            int maxInt = (int)Math.Round(stats.Max);
            rawEdges = new List<double> { supportLo };
            for (int v = 0; v < maxInt; v++)
            {
                double edge = v + 0.5;
                if (edge > supportLo && edge < supportHi)
                    rawEdges.Add(edge);
            }
            rawEdges.Add(supportHi);
        }
        else
        {
            double searchLo = fit.Type is "exponential" or "gamma" ? 0.0
                : fit.Type == "uniform" ? stats.Min
                : stats.Min - 4 * stats.Std;
            double searchHi = fit.Type == "uniform" ? stats.Max : stats.Max + 4 * stats.Std;

            rawEdges = new List<double> { supportLo };
            for (int i = 1; i < k; i++)
            {
                double edge = StatMath.InvertCdf(cdf, (double)i / k, searchLo, searchHi);
                if (edge > rawEdges[^1] + 1e-9)
                    rawEdges.Add(edge);
            }
            rawEdges.Add(supportHi);
        }

        // Count observed and theoretical expected per interval
        var bins = new List<(double Lo, double Hi, int Obs, double Exp)>();
        for (int i = 0; i < rawEdges.Count - 1; i++)
        {
            double lo = rawEdges[i];
            double hi = rawEdges[i + 1];
            bool isFirst = i == 0;
            bool isLast = i == rawEdges.Count - 2;
            int obs = sorted.Count(x => (isFirst ? x >= lo : x > lo) && (isLast ? x <= hi : x <= hi));
            double pLo = double.IsNegativeInfinity(lo) ? 0.0 : cdf(lo);
            double pHi = double.IsPositiveInfinity(hi) ? 1.0 : cdf(hi);
            double exp = Math.Max(0.0, n * (pHi - pLo));
            bins.Add((lo, hi, obs, exp));
        }

        // Merge adjacent bins whenever expected count < 5 (standard Cochran rule).
        while (bins.Count > 1)
        {
            int idx = bins.FindIndex(b => b.Exp < 5.0);
            if (idx < 0) break;
            int mergeWith = idx == bins.Count - 1 ? idx - 1 : idx + 1;
            int a = Math.Min(idx, mergeWith);
            int b = Math.Max(idx, mergeWith);
            bins[a] = (bins[a].Lo, bins[b].Hi, bins[a].Obs + bins[b].Obs, bins[a].Exp + bins[b].Exp);
            bins.RemoveAt(b);
        }

        int df = bins.Count - 1 - fit.EstimatedParamCount;
        if (df <= 0)
        {
            return new ChiSquareResult(
                Available: false,
                UnavailableReason: $"Only {bins.Count} valid bin(s) with expected ≥ 5; need at least {minBinsRequired} for df ≥ 1",
                Statistic: 0, DegreesOfFreedom: df, BinCount: bins.Count,
                CriticalValue: 0, PValue: 0, Alpha: alpha,
                RejectNull: false,
                Conclusion: "Insufficient bins for Chi-Square test",
                Bins: bins.Select(b => new ChiSquareBin(
                    SafeEdge(b.Lo), SafeEdge(b.Hi), b.Obs, Round4(b.Exp), 0)).ToList());
        }

        double stat = 0;
        var outBins = new List<ChiSquareBin>();
        foreach (var b in bins)
        {
            double contrib = b.Exp > 0 ? Math.Pow(b.Obs - b.Exp, 2) / b.Exp : 0;
            stat += contrib;
            outBins.Add(new ChiSquareBin(
                SafeEdge(b.Lo),
                SafeEdge(b.Hi),
                b.Obs, Round4(b.Exp), Round4(contrib)));
        }

        double crit = StatMath.ChiSquareCritical(alpha, df);
        double pVal = StatMath.ChiSquarePValue(stat, df);
        bool reject = pVal < alpha;
        string conclusion = reject
            ? $"Reject {fit.Label} (p = {FmtP(pVal)} < α = {alpha:0.##})"
            : $"Fail to reject {fit.Label} (p = {FmtP(pVal)} ≥ α = {alpha:0.##})";

        return new ChiSquareResult(
            Available: true, UnavailableReason: null,
            Statistic: Round4(stat), DegreesOfFreedom: df, BinCount: bins.Count,
            CriticalValue: Round4(crit), PValue: Round6(pVal), Alpha: alpha,
            RejectNull: reject, Conclusion: conclusion, Bins: outBins);
    }

    private static KsResult RunKs(double[] sorted, Func<double, double> cdf, double alpha)
    {
        int n = sorted.Length;
        double dPlus = 0, dMinus = 0, maxGapX = sorted[0], dMax = 0;

        for (int i = 0; i < n; i++)
        {
            double x = sorted[i];
            double f = cdf(x);
            double dp = (double)(i + 1) / n - f;
            double dm = f - (double)i / n;
            if (dp > dPlus) dPlus = dp;
            if (dm > dMinus) dMinus = dm;
            double cur = Math.Max(dp, dm);
            if (cur > dMax) { dMax = cur; maxGapX = x; }
        }

        double d = Math.Max(dPlus, dMinus);
        double crit = StatMath.KsCritical(alpha, n);
        double pVal = StatMath.KsPValue(d, n);
        bool reject = pVal < alpha;
        string conclusion = reject
            ? $"Reject null (D = {d:F3} > {crit:F3}, p = {FmtP(pVal)})"
            : $"Fail to reject null (D = {d:F3} ≤ {crit:F3}, p = {FmtP(pVal)})";

        // Build ECDF vs Theoretical CDF curve (downsample to <= 120 points, keeping max-gap point)
        var curve = BuildCdfCurve(sorted, cdf, maxGapX);

        return new KsResult(
            Statistic: Round4(d), DPlus: Round4(dPlus), DMinus: Round4(dMinus), MaxGapAtX: Round4(maxGapX),
            CriticalValue: Round4(crit), PValue: Round6(pVal), Alpha: alpha,
            RejectNull: reject, Conclusion: conclusion, Curve: curve);
    }

    private static List<CdfPoint> BuildCdfCurve(double[] sorted, Func<double, double> cdf, double maxGapX)
    {
        int n = sorted.Length;
        var uniqueX = sorted.Distinct().ToList();
        const int maxPoints = 100;

        List<double> xs;
        if (uniqueX.Count <= maxPoints)
        {
            xs = uniqueX;
        }
        else
        {
            xs = new List<double>(maxPoints + 1);
            for (int i = 0; i < maxPoints; i++)
            {
                int idx = (int)Math.Round(i * (uniqueX.Count - 1.0) / (maxPoints - 1));
                xs.Add(uniqueX[idx]);
            }
            if (!xs.Contains(maxGapX))
            {
                xs.Add(maxGapX);
                xs.Sort();
            }
        }

        var curve = new List<CdfPoint>(xs.Count);
        foreach (double x in xs)
        {
            // Empirical CDF F_n(x) = proportion of observations <= x
            int countLe = CountLessOrEqual(sorted, x);
            curve.Add(new CdfPoint(Round4(x), Round4((double)countLe / n), Round4(cdf(x))));
        }
        return curve;
    }

    private static int CountLessOrEqual(double[] sorted, double x)
    {
        int lo = 0, hi = sorted.Length;
        while (lo < hi)
        {
            int mid = (lo + hi) / 2;
            if (sorted[mid] <= x) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }

    private static double? SafeEdge(double edge) =>
        double.IsInfinity(edge) || double.IsNaN(edge) ? null : Round4(edge);

    private static double Round4(double x) => double.IsFinite(x) ? Math.Round(x, 4) : x;
    private static double Round6(double x) => double.IsFinite(x) ? Math.Round(x, 6) : x;
    private static string FmtP(double p) => p < 0.0001 ? "< 0.0001" : p.ToString("F4");
}
