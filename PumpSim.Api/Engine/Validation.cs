using System.Globalization;

namespace PumpSim.Engine;

public sealed record RealPoolStats(
    string Pool, int Pumps, int Arrived, int Balked, int Served,
    double BalkRate, double AvgWaitMin, double AvgSystemMin,
    double AvgQueueLength, double Utilization);

public sealed record MetricComparison(
    string Pool, string Metric, double RealValue,
    double SimMean, double SimCi95, double Diff,
    bool WithinCi95, string Unit);

public sealed record ValidationResponse(
    string Source, double HorizonMinutes,
    RealPoolStats RealPetrol, RealPoolStats RealHighOctane,
    List<TimelinePoint> RealTimeline,
    List<MetricComparison>? Comparisons,
    int? WithinCiCount, int? TotalCompared);

/// <summary>
/// Loads petrol_pump_300_with_waits.csv and compares the real logged day against simulated runs.
/// </summary>
public static class Validation
{
    private sealed record WaitRow(
        string Pool, double ArrivalMin, double? StartMin, double? WaitMin,
        double? EndMin, double? ServiceUsed, string Status);

    public static string? ResolveWaitsCsvPath(string contentRoot)
    {
        string[] candidates =
        [
            Path.Combine(AppContext.BaseDirectory, "data", "petrol_pump_300_with_waits.csv"),
            Path.Combine(contentRoot, "data", "petrol_pump_300_with_waits.csv"),
            Path.Combine(contentRoot, "..", "data", "petrol_pump_300_with_waits.csv"),
        ];
        return candidates.Select(Path.GetFullPath).FirstOrDefault(File.Exists);
    }

    public static ValidationResponse GetRealOnly(string contentRoot, double horizonMinutes = 450)
    {
        var (source, rows) = LoadRows(contentRoot);
        double horizon = Math.Max(1, horizonMinutes);
        var (petrol, octane, timeline) = ComputeReal(rows, horizon, petrolPumps: 3, octanePumps: 1);
        return new ValidationResponse(source, horizon, petrol, octane, timeline, null, null, null);
    }

    public static ValidationResponse CompareWithConfig(SimConfig cfg, string contentRoot)
    {
        cfg.Validate();
        var (source, rows) = LoadRows(contentRoot);
        var sim = Simulator.Run(cfg);
        var (realPet, realOct, timeline) = ComputeReal(rows, cfg.RunMinutes, cfg.PetrolPumps, cfg.OctanePumps);

        var comps = new List<MetricComparison>();
        void Add(string pool, string metric, double real, Metric simM, string unit)
        {
            bool inside = Math.Abs(real - simM.Mean) <= simM.Ci95;
            comps.Add(new MetricComparison(
                pool, metric, Round3(real), Round3(simM.Mean), Round3(simM.Ci95),
                Round3(simM.Mean - real), inside, unit));
        }

        Add("Petrol", "Arrived", realPet.Arrived, sim.Petrol.Arrived, "vehicles");
        Add("Petrol", "Balk rate", realPet.BalkRate, sim.Petrol.BalkRate, "ratio");
        Add("Petrol", "Avg wait (Wq)", realPet.AvgWaitMin, sim.Petrol.AvgWaitMin, "min");
        Add("Petrol", "Avg time in system (W)", realPet.AvgSystemMin, sim.Petrol.AvgSystemMin, "min");
        Add("Petrol", "Avg queue length (Lq)", realPet.AvgQueueLength, sim.Petrol.AvgQueueLength, "vehicles");
        Add("Petrol", "Utilization", realPet.Utilization, sim.Petrol.Utilization, "ratio");

        Add("High Octane", "Arrived", realOct.Arrived, sim.HighOctane.Arrived, "vehicles");
        Add("High Octane", "Balk rate", realOct.BalkRate, sim.HighOctane.BalkRate, "ratio");
        Add("High Octane", "Avg wait (Wq)", realOct.AvgWaitMin, sim.HighOctane.AvgWaitMin, "min");
        Add("High Octane", "Avg time in system (W)", realOct.AvgSystemMin, sim.HighOctane.AvgSystemMin, "min");
        Add("High Octane", "Avg queue length (Lq)", realOct.AvgQueueLength, sim.HighOctane.AvgQueueLength, "vehicles");
        Add("High Octane", "Utilization", realOct.Utilization, sim.HighOctane.Utilization, "ratio");

        return new ValidationResponse(
            source, cfg.RunMinutes, realPet, realOct, timeline,
            comps, comps.Count(c => c.WithinCi95), comps.Count);
    }

    private static (string Source, List<WaitRow> Rows) LoadRows(string contentRoot)
    {
        string? path = ResolveWaitsCsvPath(contentRoot);
        if (path == null)
            throw new ArgumentException("Bundled dataset petrol_pump_300_with_waits.csv was not found.");

        var lines = File.ReadAllLines(path)
            .Where(l => !string.IsNullOrWhiteSpace(l))
            .ToList();
        if (lines.Count < 2)
            throw new ArgumentException("petrol_pump_300_with_waits.csv is empty.");

        var headers = lines[0].Split(',').Select(h => h.Trim()).ToList();
        int Idx(string n) => headers.FindIndex(h => h.Equals(n, StringComparison.OrdinalIgnoreCase));
        int iPool = Idx("Pool"), iArr = Idx("Arrival_Min"), iStart = Idx("Start_Min"),
            iWait = Idx("Wait_Min"), iEnd = Idx("End_Min"), iSvc = Idx("Service_Used"), iStatus = Idx("Status");

        double? ParseOpt(string[] cols, int idx)
        {
            if (idx < 0 || idx >= cols.Length) return null;
            string s = cols[idx].Trim();
            return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out double v) ? v : null;
        }

        var rows = new List<WaitRow>(lines.Count - 1);
        for (int i = 1; i < lines.Count; i++)
        {
            var cols = lines[i].Split(',');
            double? arr = ParseOpt(cols, iArr);
            if (!arr.HasValue) continue;
            string pool = iPool >= 0 && iPool < cols.Length ? cols[iPool].Trim() : "Petrol";
            string status = iStatus >= 0 && iStatus < cols.Length ? cols[iStatus].Trim() : "Served";
            rows.Add(new WaitRow(pool, arr.Value, ParseOpt(cols, iStart), ParseOpt(cols, iWait),
                ParseOpt(cols, iEnd), ParseOpt(cols, iSvc), status));
        }
        return (Path.GetFileName(path), rows);
    }

    private static (RealPoolStats Petrol, RealPoolStats Octane, List<TimelinePoint> Timeline) ComputeReal(
        List<WaitRow> rows, double horizon, int petrolPumps, int octanePumps)
    {
        RealPoolStats Calc(string poolName, int pumps)
        {
            var pRows = rows.Where(r => r.Pool.Equals(poolName, StringComparison.OrdinalIgnoreCase) && r.ArrivalMin <= horizon).ToList();
            var served = pRows.Where(r => r.Status.Equals("Served", StringComparison.OrdinalIgnoreCase)).ToList();
            int balked = pRows.Count - served.Count;

            double avgWait = served.Where(r => r.WaitMin.HasValue).Select(r => r.WaitMin!.Value).DefaultIfEmpty(0).Average();
            double avgSys = served
                .Where(r => r.WaitMin.HasValue && r.ServiceUsed.HasValue)
                .Select(r => r.WaitMin!.Value + r.ServiceUsed!.Value)
                .DefaultIfEmpty(0)
                .Average();

            double queueArea = served
                .Where(r => r.StartMin.HasValue)
                .Sum(r => Math.Max(0, Math.Min(horizon, r.StartMin!.Value) - r.ArrivalMin));

            double busyArea = served
                .Where(r => r.StartMin.HasValue && r.EndMin.HasValue)
                .Sum(r => Math.Max(0, Math.Min(horizon, r.EndMin!.Value) - Math.Min(horizon, r.StartMin!.Value)));

            return new RealPoolStats(
                poolName, pumps, pRows.Count, balked, served.Count,
                pRows.Count > 0 ? Round4((double)balked / pRows.Count) : 0,
                Round3(avgWait), Round3(avgSys),
                Round3(queueArea / horizon),
                pumps > 0 ? Round4(busyArea / (pumps * horizon)) : 0);
        }

        int maxMin = (int)Math.Ceiling(horizon);
        var timeline = new List<TimelinePoint>(maxMin + 1);
        for (int t = 0; t <= maxMin; t++)
        {
            int pq = 0, oq = 0;
            foreach (var r in rows)
            {
                if (r.Status.Equals("Served", StringComparison.OrdinalIgnoreCase) && r.StartMin.HasValue &&
                    r.ArrivalMin <= t && t < r.StartMin.Value)
                {
                    if (r.Pool.Equals("High Octane", StringComparison.OrdinalIgnoreCase)) oq++;
                    else pq++;
                }
            }
            timeline.Add(new TimelinePoint(t, pq, oq));
        }

        return (Calc("Petrol", petrolPumps), Calc("High Octane", octanePumps), timeline);
    }

    private static double Round3(double x) => double.IsFinite(x) ? Math.Round(x, 3) : x;
    private static double Round4(double x) => double.IsFinite(x) ? Math.Round(x, 4) : x;
}
