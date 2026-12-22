namespace PumpSim.Engine;

// ---------- results ----------

public sealed record PoolStats(
    string Pool, int Pumps, int Arrived, int Balked, int Served,
    double AvgWaitMin,        // Wq : wait before service starts
    double AvgSystemMin,      // W  : wait + service
    double AvgQueueLength,    // Lq : time-weighted
    double Utilization,       // busy pump-time / (pumps * run length)
    double BalkRate);

public sealed record TimelinePoint(int Minute, int PetrolQueue, int OctaneQueue);

/// <summary>What happened to one vehicle (recorded for the first replication only).</summary>
public sealed class VehicleLog
{
    public int Id { get; init; }
    public string Vehicle { get; init; } = "";
    public string Fuel { get; init; } = "";
    public string Pool { get; init; } = "";
    public double ArrivalMin { get; init; }
    public int? Pump { get; set; }
    public double? StartMin { get; set; }
    public double? WaitMin { get; set; }
    public double? EndMin { get; set; }
    // Served | Left - Long Queue | In service at close | Still waiting at close
    public string Status { get; set; } = "Still waiting at close";
}

public sealed record RunResult(
    PoolStats Petrol, PoolStats HighOctane, List<TimelinePoint>? Timeline, List<VehicleLog>? Vehicles);

public sealed record Metric(double Mean, double Std, double Ci95);

public sealed record PoolSummary(
    string Pool, int Pumps, Metric Arrived, Metric Balked, Metric BalkRate, Metric AvgWaitMin,
    Metric AvgSystemMin, Metric AvgQueueLength, Metric Utilization);

public sealed record SimResponse(
    int Replications, PoolSummary Petrol, PoolSummary HighOctane,
    List<TimelinePoint> Timeline, List<VehicleLog> Vehicles,
    AnalyticalSummary? Analytical = null);

// ---------- engine ----------

internal sealed record Customer(int Id, string Type, bool HighOctane, double ArrivalTime, VehicleLog? Log);

internal sealed class Pool(string name, int servers)
{
    public string Name = name;
    public int Servers = servers;
    public int Busy;
    public readonly bool[] PumpBusy = new bool[servers];
    public readonly Queue<Customer> Waiting = new();
    public int Arrived, Balked, Started, Served;
    public double SumWait, SumSystem, QueueArea, BusyArea, LastTime;

    /// <summary>Accumulate time-weighted areas up to time t (call before any state change).</summary>
    public void Advance(double t)
    {
        QueueArea += Waiting.Count * (t - LastTime);
        BusyArea += Busy * (t - LastTime);
        LastTime = t;
    }
}

internal enum EvType { Arrival, Departure, Sample }
internal readonly record struct Ev(EvType Type, Pool? Pool = null, Customer? Cust = null, int Pump = -1);

public static class Simulator
{
    public static RunResult RunOnce(SimConfig cfg, int seed, bool recordDetail)
    {
        var rng = new Random(seed);
        var arrival = cfg.Arrival.Build();
        var service = cfg.Service.ToDictionary(kv => kv.Key, kv => kv.Value.Build());
        var petrol = new Pool("Petrol", cfg.PetrolPumps);
        var octane = new Pool("High Octane", cfg.OctanePumps);

        var mixKeys = cfg.VehicleMix.Keys.ToArray();
        var mixCum = new double[mixKeys.Length];
        double total = cfg.VehicleMix.Values.Sum(), acc = 0;
        for (int i = 0; i < mixKeys.Length; i++) { acc += cfg.VehicleMix[mixKeys[i]] / total; mixCum[i] = acc; }

        var timeline = recordDetail ? new List<TimelinePoint>() : null;
        var vehicles = recordDetail ? new List<VehicleLog>() : null;
        var events = new PriorityQueue<Ev, double>();
        int nextId = 1;
        double SampleNextArrival(double fromTime)
        {
            var schedule = cfg.ArrivalSchedule;
            if (schedule == null || schedule.Count == 0)
                return fromTime + arrival.Sample(rng);

            // Walk forward through schedule bands: scale gap by 1/multiplier, jump over break windows (multiplier == 0).
            double remaining = arrival.Sample(rng);
            double cursor = fromTime;
            for (int guard = 0; guard < 100 && cursor <= cfg.RunMinutes; guard++)
            {
                var band = schedule.FirstOrDefault(b => cursor >= b.StartMin && cursor < b.EndMin);
                double mult = band?.Multiplier ?? 1.0;
                if (mult <= 0)
                {
                    cursor = band!.EndMin;
                    continue;
                }
                double scaled = remaining / mult;
                if (band == null)
                {
                    var nextBand = schedule.Where(b => b.StartMin > cursor).OrderBy(b => b.StartMin).FirstOrDefault();
                    if (nextBand == null || cursor + scaled <= nextBand.StartMin)
                        return cursor + scaled;
                    remaining -= (nextBand.StartMin - cursor) * mult;
                    cursor = nextBand.StartMin;
                }
                else
                {
                    if (cursor + scaled <= band.EndMin)
                        return cursor + scaled;
                    remaining -= (band.EndMin - cursor) * mult;
                    cursor = band.EndMin;
                }
            }
            return cfg.RunMinutes + 1;
        }

        events.Enqueue(new Ev(EvType.Arrival), SampleNextArrival(0));
        if (recordDetail) events.Enqueue(new Ev(EvType.Sample), 0);

        int ChoosePump(Pool pool)
        {
            var free = new List<int>();
            for (int i = 0; i < pool.PumpBusy.Length; i++) if (!pool.PumpBusy[i]) free.Add(i);
            if (cfg.PumpSelection == "random") return free[rng.Next(free.Count)];
            int top = Math.Clamp((ReferenceEquals(pool, octane) ? cfg.TopOctanePump : cfg.TopPetrolPump) - 1, 0, pool.PumpBusy.Length - 1);
            return free.Contains(top) ? top : free[0];     // top pump first, then the lowest-numbered free pump
        }

        void StartService(Pool pool, Customer c, double t)
        {
            int pump = ChoosePump(pool);
            pool.PumpBusy[pump] = true;
            pool.Busy++;
            pool.Started++;
            pool.SumWait += t - c.ArrivalTime;
            if (c.Log != null)
            {
                c.Log.Pump = pump + 1;
                c.Log.StartMin = Math.Round(t, 2);
                c.Log.WaitMin = Math.Round(t - c.ArrivalTime, 2);
                c.Log.Status = "In service at close";
            }
            string key = c.Type == "Car" ? (c.HighOctane ? "CarHighOctane" : "CarPetrol") : c.Type;
            events.Enqueue(new Ev(EvType.Departure, pool, c, pump), t + service[key].Sample(rng));
        }

        while (events.TryDequeue(out var ev, out double t))
        {
            if (t > cfg.RunMinutes) break;

            switch (ev.Type)
            {
                case EvType.Arrival:
                {
                    double u = rng.NextDouble();
                    int idx = Array.FindIndex(mixCum, x => u <= x);
                    string type = mixKeys[idx < 0 ? mixKeys.Length - 1 : idx];
                    bool ho = type == "Car" && rng.NextDouble() < cfg.HighOctaneShareOfCars;
                    var pool = ho ? octane : petrol;

                    VehicleLog? log = null;
                    if (vehicles != null)
                    {
                        log = new VehicleLog
                        {
                            Id = nextId, Vehicle = type, Fuel = ho ? "High Octane" : "Petrol",
                            Pool = pool.Name, ArrivalMin = Math.Round(t, 2)
                        };
                        vehicles.Add(log);
                    }
                    var cust = new Customer(nextId++, type, ho, t, log);

                    pool.Advance(t);
                    pool.Arrived++;
                    if (pool.Busy < pool.Servers) StartService(pool, cust, t);
                    else if (pool.Waiting.Count >= cfg.BalkLimit || rng.NextDouble() < cfg.BalkProbability)
                    {
                        pool.Balked++;
                        if (log != null) log.Status = "Left - Long Queue";
                    }
                    else pool.Waiting.Enqueue(cust);

                    events.Enqueue(new Ev(EvType.Arrival), SampleNextArrival(t));
                    break;
                }
                case EvType.Departure:
                {
                    var pool = ev.Pool!;
                    pool.Advance(t);
                    pool.PumpBusy[ev.Pump] = false;
                    pool.Busy--;
                    pool.Served++;
                    pool.SumSystem += t - ev.Cust!.ArrivalTime;
                    if (ev.Cust.Log != null)
                    {
                        ev.Cust.Log.EndMin = Math.Round(t, 2);
                        ev.Cust.Log.Status = "Served";
                    }
                    if (pool.Waiting.Count > 0) StartService(pool, pool.Waiting.Dequeue(), t);
                    break;
                }
                case EvType.Sample:
                    timeline!.Add(new TimelinePoint((int)Math.Round(t), petrol.Waiting.Count, octane.Waiting.Count));
                    events.Enqueue(new Ev(EvType.Sample), t + 1);
                    break;
            }
        }

        petrol.Advance(cfg.RunMinutes);
        octane.Advance(cfg.RunMinutes);
        return new RunResult(ToStats(petrol, cfg.RunMinutes), ToStats(octane, cfg.RunMinutes), timeline, vehicles);
    }

    private static PoolStats ToStats(Pool p, double runMinutes) => new(
        p.Name, p.Servers, p.Arrived, p.Balked, p.Served,
        AvgWaitMin: p.Started > 0 ? p.SumWait / p.Started : 0,
        AvgSystemMin: p.Served > 0 ? p.SumSystem / p.Served : 0,
        AvgQueueLength: p.QueueArea / runMinutes,
        Utilization: p.BusyArea / (p.Servers * runMinutes),
        BalkRate: p.Arrived > 0 ? (double)p.Balked / p.Arrived : 0);

    /// <summary>Run all replications (seed, seed+1, ...) and summarise mean / std / 95% CI.</summary>
    public static SimResponse Run(SimConfig cfg)
    {
        cfg.Validate();
        var runs = new List<RunResult>();
        for (int i = 0; i < cfg.Replications; i++)
            runs.Add(RunOnce(cfg, cfg.Seed + i, recordDetail: i == 0));

        return new SimResponse(
            cfg.Replications,
            Summarise(runs.Select(r => r.Petrol).ToList()),
            Summarise(runs.Select(r => r.HighOctane).ToList()),
            runs[0].Timeline!,
            runs[0].Vehicles!,
            Analytics.ComputeAnalytical(cfg));
    }

    private static PoolSummary Summarise(List<PoolStats> s) => new(
        s[0].Pool, s[0].Pumps,
        M(s, x => x.Arrived), M(s, x => x.Balked), M(s, x => x.BalkRate),
        M(s, x => x.AvgWaitMin), M(s, x => x.AvgSystemMin),
        M(s, x => x.AvgQueueLength), M(s, x => x.Utilization));

    private static Metric M(List<PoolStats> s, Func<PoolStats, double> f)
    {
        var v = s.Select(f).ToArray();
        double mean = v.Average();
        double std = v.Length > 1 ? Math.Sqrt(v.Sum(x => (x - mean) * (x - mean)) / (v.Length - 1)) : 0;
        return new Metric(mean, std, 1.96 * std / Math.Sqrt(v.Length));
    }
}
