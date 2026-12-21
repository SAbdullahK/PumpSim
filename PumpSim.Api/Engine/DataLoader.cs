using System.Globalization;

namespace PumpSim.Engine;

public sealed record LogRow(
    string Vehicle, string Fuel, string ArrivalTime, double ArrivalMin, double? ServiceMin, string Status);

/// <summary>
/// Loads petrol station CSV logs (bundled petrol_pump_300.csv or user-uploaded CSV)
/// and runs Chi-Square + Kolmogorov-Smirnov goodness-of-fit tests on arrival gaps and service times.
/// </summary>
public static class DataLoader
{
    public static string? ResolveDefaultCsvPath(string contentRoot)
    {
        string[] candidates =
        [
            Path.Combine(AppContext.BaseDirectory, "data", "petrol_pump_300.csv"),
            Path.Combine(contentRoot, "data", "petrol_pump_300.csv"),
            Path.Combine(contentRoot, "..", "data", "petrol_pump_300.csv"),
        ];
        return candidates.Select(Path.GetFullPath).FirstOrDefault(File.Exists);
    }

    public static List<LogRow> ParseCsv(string csvText)
    {
        var lines = csvText
            .Split(["\r\n", "\n", "\r"], StringSplitOptions.RemoveEmptyEntries)
            .Where(l => !string.IsNullOrWhiteSpace(l))
            .ToList();

        if (lines.Count < 2)
            throw new ArgumentException("CSV must contain a header row and at least one data row.");

        var headers = SplitCsvLine(lines[0]).Select(h => h.Trim()).ToList();
        int Idx(string name) => headers.FindIndex(h => h.Equals(name, StringComparison.OrdinalIgnoreCase));

        int iVeh = Idx("Vehicle");
        int iFuel = Idx("Fuel");
        int iTime = Idx("Arrival_Time");
        int iArr = Idx("Arrival_Min");
        int iSvc = Idx("Service_Min");
        int iStatus = Idx("Status");

        if (iArr < 0 || iSvc < 0)
            throw new ArgumentException("CSV must include at least 'Arrival_Min' and 'Service_Min' columns.");

        var rows = new List<LogRow>(lines.Count - 1);
        for (int r = 1; r < lines.Count; r++)
        {
            var cols = SplitCsvLine(lines[r]);
            string Get(int idx) => idx >= 0 && idx < cols.Count ? cols[idx].Trim() : "";

            if (!double.TryParse(Get(iArr), NumberStyles.Float, CultureInfo.InvariantCulture, out double arrMin))
                continue;

            double? svcMin = null;
            string svcStr = Get(iSvc);
            if (!string.IsNullOrEmpty(svcStr) &&
                double.TryParse(svcStr, NumberStyles.Float, CultureInfo.InvariantCulture, out double parsedSvc))
                svcMin = parsedSvc;

            string status = iStatus >= 0 ? Get(iStatus) : (svcMin.HasValue ? "Served" : "Left - Long Queue");
            rows.Add(new LogRow(Get(iVeh), Get(iFuel), Get(iTime), arrMin, svcMin, status));
        }

        if (rows.Count < 5)
            throw new ArgumentException("CSV must contain at least 5 valid vehicle rows.");

        return rows;
    }

    public static GoFResponse RunTests(GoFRequest req, string contentRoot)
    {
        if (req.Alpha is <= 0 or >= 0.5)
            throw new ArgumentException("Alpha must be between 0 and 0.5 (exclusive).");
        if (req.Bins is < 0 or > 40)
            throw new ArgumentException("Bins must be 0 (auto) or between 1 and 40.");

        var series = new List<SeriesTestReport>();
        DataQualitySummary? quality = null;

        // If user supplied a custom CSV or no raw numeric series, analyze the station log.
        bool hasCustomNumbers = req.CustomValues is { Length: > 0 };
        bool hasCsv = !string.IsNullOrWhiteSpace(req.CsvContent);

        if (!hasCustomNumbers || hasCsv)
        {
            string source;
            string csvText;
            if (hasCsv)
            {
                source = "Uploaded CSV";
                csvText = req.CsvContent!;
            }
            else
            {
                string? path = ResolveDefaultCsvPath(contentRoot);
                if (path == null)
                    throw new ArgumentException("Bundled dataset petrol_pump_300.csv was not found.");
                source = Path.GetFileName(path);
                csvText = File.ReadAllText(path);
            }

            var rows = ParseCsv(csvText);
            quality = BuildQuality(rows, source, req.ExcludeBreak, req.BreakThresholdMin);
            series.AddRange(BuildSeriesReports(rows, req));
        }

        if (hasCustomNumbers)
        {
            string label = string.IsNullOrWhiteSpace(req.CustomLabel) ? "Custom values" : req.CustomLabel.Trim();
            string unit = string.IsNullOrWhiteSpace(req.CustomUnit) ? "unit" : req.CustomUnit.Trim();
            series.Insert(0, GoodnessOfFit.AnalyzeSeries(
                key: "custom",
                label: label,
                unit: unit,
                role: "custom",
                rawValues: req.CustomValues!,
                alpha: req.Alpha,
                requestedBins: req.Bins));
        }

        var methodNotes = new List<string>
        {
            "Chi-Square test uses quantile-based bins and automatically merges adjacent bins with expected count < 5 (Cochran rule). Degrees of freedom = bins - 1 - estimated parameters.",
            "Kolmogorov-Smirnov (KS) test uses Stephens' finite-sample adjustment: z = (sqrt(n) + 0.12 + 0.11 / sqrt(n)) * D.",
            "Candidate distributions fitted from sample: Exponential (1 param, Markovian 'M'), Gamma (2 params, method of moments, General 'G'), Normal (2 params), Uniform (2 params).",
            "When parameters are estimated from the same sample being tested, standard KS p-values are conservative (less likely to reject than Lilliefors/parametric bootstrap)."
        };

        return new GoFResponse(DateTimeOffset.UtcNow, req.Alpha, quality, series, methodNotes);
    }

    private static DataQualitySummary BuildQuality(
        List<LogRow> rows, string source, bool excludeBreak, double breakThreshold)
    {
        var ordered = rows.OrderBy(r => r.ArrivalMin).ToList();
        var gaps = new List<double>(Math.Max(0, ordered.Count - 1));
        for (int i = 1; i < ordered.Count; i++)
        {
            double g = ordered[i].ArrivalMin - ordered[i - 1].ArrivalMin;
            if (g >= 0) gaps.Add(g);
        }

        var excludedGaps = excludeBreak ? gaps.Where(g => g >= breakThreshold).ToList() : [];
        var knownVehicles = rows.Where(r => !string.IsNullOrEmpty(r.Vehicle)).ToList();
        var mix = knownVehicles
            .GroupBy(r => r.Vehicle)
            .ToDictionary(g => g.Key, g => Math.Round((double)g.Count() / knownVehicles.Count, 3));

        var cars = knownVehicles.Where(r => r.Vehicle.Equals("Car", StringComparison.OrdinalIgnoreCase)).ToList();
        double hoShare = cars.Count > 0
            ? Math.Round((double)cars.Count(c => c.Fuel.Equals("High Octane", StringComparison.OrdinalIgnoreCase)) / cars.Count, 3)
            : 0;

        int served = rows.Count(r => r.Status.Equals("Served", StringComparison.OrdinalIgnoreCase));
        int balked = rows.Count - served;

        return new DataQualitySummary(
            Source: source,
            TotalRows: rows.Count,
            ServedCount: served,
            BalkedCount: balked,
            MissingVehicleCount: rows.Count(r => string.IsNullOrEmpty(r.Vehicle)),
            MissingServiceCount: rows.Count(r => !r.ServiceMin.HasValue),
            BreakExcluded: excludeBreak,
            ExcludedGapCount: excludedGaps.Count,
            ExcludedGapMinutes: Math.Round(excludedGaps.Sum(), 2),
            ZeroInterArrivalGaps: gaps.Count(g => g == 0),
            TotalInterArrivalGaps: gaps.Count,
            VehicleMix: mix,
            HighOctaneShareOfCars: hoShare,
            OverallBalkRate: Math.Round((double)balked / rows.Count, 3));
    }

    private static List<SeriesTestReport> BuildSeriesReports(List<LogRow> rows, GoFRequest req)
    {
        var result = new List<SeriesTestReport>();
        var ordered = rows.OrderBy(r => r.ArrivalMin).ToList();

        var allGaps = new List<double>();
        for (int i = 1; i < ordered.Count; i++)
        {
            double g = ordered[i].ArrivalMin - ordered[i - 1].ArrivalMin;
            if (g >= 0) allGaps.Add(g);
        }

        var gaps = req.ExcludeBreak
            ? allGaps.Where(g => g < req.BreakThresholdMin).ToArray()
            : allGaps.ToArray();

        var gapNotes = new List<string>();
        int excluded = allGaps.Count - gaps.Length;
        if (excluded > 0)
            gapNotes.Add($"Excluded {excluded} break/idle gap(s) ≥ {req.BreakThresholdMin:0.#} min (total {allGaps.Sum() - gaps.Sum():0.#} min).");
        if (gaps.Length >= 5)
            result.Add(GoodnessOfFit.AnalyzeSeries("interArrival", "Inter-arrival gaps", "min", "arrival", gaps, req.Alpha, req.Bins, gapNotes));

        var served = rows.Where(r => r.Status.Equals("Served", StringComparison.OrdinalIgnoreCase) && r.ServiceMin.HasValue).ToList();

        void TryAdd(string key, string label, IEnumerable<LogRow> subset)
        {
            var vals = subset.Select(r => r.ServiceMin!.Value).ToArray();
            if (vals.Length >= 5)
                result.Add(GoodnessOfFit.AnalyzeSeries(key, label, "min", "service", vals, req.Alpha, req.Bins));
        }

        TryAdd("bikeService", "Bike service time",
            served.Where(r => r.Vehicle.Equals("Bike", StringComparison.OrdinalIgnoreCase)));
        TryAdd("rickshawService", "Rickshaw service time",
            served.Where(r => r.Vehicle.Equals("Rickshaw", StringComparison.OrdinalIgnoreCase)));
        TryAdd("carPetrolService", "Car (petrol) service time",
            served.Where(r => r.Vehicle.Equals("Car", StringComparison.OrdinalIgnoreCase) && r.Fuel.Equals("Petrol", StringComparison.OrdinalIgnoreCase)));
        TryAdd("carHighOctaneService", "Car (high octane) service time",
            served.Where(r => r.Vehicle.Equals("Car", StringComparison.OrdinalIgnoreCase) && r.Fuel.Equals("High Octane", StringComparison.OrdinalIgnoreCase)));

        return result;
    }

    private static List<string> SplitCsvLine(string line)
    {
        var cells = new List<string>();
        bool inQuotes = false;
        var current = new System.Text.StringBuilder();
        for (int i = 0; i < line.Length; i++)
        {
            char c = line[i];
            if (c == '"')
            {
                if (inQuotes && i + 1 < line.Length && line[i + 1] == '"') { current.Append('"'); i++; }
                else inQuotes = !inQuotes;
            }
            else if (c == ',' && !inQuotes)
            {
                cells.Add(current.ToString());
                current.Clear();
            }
            else current.Append(c);
        }
        cells.Add(current.ToString());
        return cells;
    }
}
