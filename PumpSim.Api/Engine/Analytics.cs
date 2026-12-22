    // namespace PumpSim.Engine;

    // // ---------- Analytical Queueing Theory (Erlang-C M/M/c + Allen-Cunneen G/G/c) ----------

    // public sealed record PoolAnalytical(
    //     string Pool, int Pumps, bool Stable,
    //     double ArrivalRatePerMin, double ServiceMeanMin, double ServiceCv, double ArrivalCv,
    //     double Utilization,
    //     double MmcProbWait, double MmcWqMin, double MmcWMin, double MmcLq,
    //     double GgcWqMin, double GgcWMin, double GgcLq,
    //     string Note);

    // public sealed record AnalyticalSummary(PoolAnalytical Petrol, PoolAnalytical HighOctane);

    // // ---------- Scenario comparison & Economic optimizer ----------

    // public sealed record ScenarioInput(string Name, SimConfig Config, string? Description = null);

    // public sealed record EconomicParams(
    //     double ProfitPerServed = 120,
    //     double LossPerBalked = 120,
    //     double PumpCostPerDay = 1500,
    //     string Currency = "PKR");

    // public sealed record EconomicResult(
    //     int TotalPumps, double ServedPerDay, double BalkedPerDay,
    //     double GrossProfit, double BalkLoss, double PumpCost, double NetProfit);

    // public sealed record ScenarioResult(
    //     string Name, string? Description, string ModelNotation,
    //     int PetrolPumps, int OctanePumps,
    //     PoolSummary Petrol, PoolSummary HighOctane,
    //     AnalyticalSummary Analytical,
    //     EconomicResult Economics);

    // public sealed record CompareRequest(List<ScenarioInput> Scenarios, EconomicParams? Economics = null);
    // public sealed record CompareResponse(List<ScenarioResult> Scenarios, EconomicParams Economics, string BestByWait, string BestByProfit);

    // public sealed record OptimizeRequest(
    //     SimConfig? BaseConfig = null,
    //     EconomicParams? Economics = null,
    //     int MinPetrol = 1, int MaxPetrol = 6,
    //     int MinOctane = 1, int MaxOctane = 3,
    //     int Replications = 15);

    // public sealed record OptimizeCell(
    //     int PetrolPumps, int OctanePumps,
    //     double PetrolWaitMin, double OctaneWaitMin,
    //     double CombinedWaitMin, double TotalBalked,
    //     double PetrolUtil, double OctaneUtil,
    //     double NetProfit);

    // public sealed record OptimizeResponse(
    //     EconomicParams Economics,
    //     OptimizeCell BestByProfit,
    //     OptimizeCell BestUnder2MinWait,
    //     List<OptimizeCell> Grid);

    // public static class Analytics
    // {
    //     public static (double Mean, double Var) DistMoments(DistSpec d) => d.Type.ToLowerInvariant() switch
    //     {
    //         "exponential" => (d.Mean, d.Mean * d.Mean),
    //         "gamma"       => (d.Shape * d.Scale, d.Shape * d.Scale * d.Scale),
    //         "normal"      => (d.Mean, d.Sd * d.Sd),
    //         "uniform"     => (0.5 * (d.Min + d.Max), Math.Pow(d.Max - d.Min, 2) / 12.0),
    //         _ => throw new ArgumentException($"Unknown distribution '{d.Type}'.")
    //     };

    //     /// <summary>Effective mean arrival rate multiplier averaged over [0, RunMinutes].</summary>
    //     private static double AvgScheduleMultiplier(SimConfig cfg)
    //     {
    //         if (cfg.ArrivalSchedule == null || cfg.ArrivalSchedule.Count == 0) return 1.0;
    //         const int steps = 450;
    //         double sum = 0;
    //         for (int i = 0; i < steps; i++)
    //         {
    //             double t = (i + 0.5) * cfg.RunMinutes / steps;
    //             var band = cfg.ArrivalSchedule.FirstOrDefault(b => t >= b.StartMin && t < b.EndMin);
    //             sum += band?.Multiplier ?? 1.0;
    //         }
    //         return sum / steps;
    //     }

    //     public static AnalyticalSummary ComputeAnalytical(SimConfig cfg)
    //     {
    //         var (arrMean, arrVar) = DistMoments(cfg.Arrival);
    //         double arrCv = arrMean > 0 ? Math.Sqrt(arrVar) / arrMean : 1.0;
    //         double baseLambda = arrMean > 0 ? 1.0 / arrMean : 0.0;
    //         double totalLambda = baseLambda * AvgScheduleMultiplier(cfg);

    //         double mixTotal = cfg.VehicleMix.Values.Sum();
    //         double pBike = cfg.VehicleMix.GetValueOrDefault("Bike", 0) / mixTotal;
    //         double pRick = cfg.VehicleMix.GetValueOrDefault("Rickshaw", 0) / mixTotal;
    //         double pCar = cfg.VehicleMix.GetValueOrDefault("Car", 0) / mixTotal;
    //         double pCarHo = pCar * cfg.HighOctaneShareOfCars;
    //         double pCarPet = pCar * (1.0 - cfg.HighOctaneShareOfCars);

    //         double shareOct = pCarHo;
    //         double sharePet = Math.Max(0, 1.0 - shareOct);

    //         // Mixture moments E[S] and Var(S) = E[S^2] - E[S]^2
    //         var (petMean, petVar) = MixtureMoments(
    //         [
    //             (pBike, DistMoments(cfg.Service["Bike"])),
    //             (pRick, DistMoments(cfg.Service["Rickshaw"])),
    //             (pCarPet, DistMoments(cfg.Service["CarPetrol"])),
    //         ]);
    //         var (octMean, octVar) = DistMoments(cfg.Service["CarHighOctane"]);

    //         var petrol = ComputePool("Petrol", cfg.PetrolPumps, totalLambda * sharePet, petMean, petVar, arrCv);
    //         var octane = ComputePool("High Octane", cfg.OctanePumps, totalLambda * shareOct, octMean, octVar, arrCv);
    //         return new AnalyticalSummary(petrol, octane);
    //     }

    //     private static (double Mean, double Var) MixtureMoments(IEnumerable<(double Weight, (double Mean, double Var) M)> parts)
    //     {
    //         var list = parts.Where(p => p.Weight > 0).ToList();
    //         double wSum = list.Sum(p => p.Weight);
    //         if (wSum <= 0) return (0, 0);
    //         double mean = list.Sum(p => (p.Weight / wSum) * p.M.Mean);
    //         double second = list.Sum(p => (p.Weight / wSum) * (p.M.Var + p.M.Mean * p.M.Mean));
    //         return (mean, Math.Max(0, second - mean * mean));
    //     }

    //     private static PoolAnalytical ComputePool(string name, int c, double lambda, double svcMean, double svcVar, double ca)
    //     {
    //         double mu = svcMean > 0 ? 1.0 / svcMean : 0;
    //         double cs = svcMean > 0 ? Math.Sqrt(svcVar) / svcMean : 0;
    //         double a = mu > 0 ? lambda / mu : 0;       // offered traffic in Erlangs
    //         double rho = c > 0 ? a / c : 1;

    //         if (rho >= 1.0 || c <= 0 || mu <= 0)
    //         {
    //             return new PoolAnalytical(
    //                 name, c, Stable: false,
    //                 Round4(lambda), Round4(svcMean), Round4(cs), Round4(ca), Round4(rho),
    //                 1.0, double.NaN, double.NaN, double.NaN, double.NaN, double.NaN, double.NaN,
    //                 $"Unstable steady state (ρ = {rho:F2} ≥ 1.0). Balking prevents infinite queue growth in the simulation.");
    //         }

    //         // Exact Erlang-C probability of delay
    //         double sum = 0, term = 1;
    //         for (int k = 0; k < c; k++)
    //         {
    //             if (k > 0) term *= a / k;
    //             sum += term;
    //         }
    //         double lastTerm = term * (a / c);
    //         double tail = lastTerm / (1.0 - rho);
    //         double p0 = 1.0 / (sum + tail);
    //         double pw = tail * p0;

    //         double mmcWq = pw / (c * mu - lambda);
    //         double mmcLq = lambda * mmcWq;
    //         double mmcW = mmcWq + svcMean;

    //         // Allen-Cunneen G/G/c approximation
    //         double varFactor = 0.5 * (ca * ca + cs * cs);
    //         double ggcWq = mmcWq * varFactor;
    //         double ggcLq = lambda * ggcWq;
    //         double ggcW = ggcWq + svcMean;

    //         return new PoolAnalytical(
    //             name, c, Stable: true,
    //             Round4(lambda), Round4(svcMean), Round4(cs), Round4(ca), Round4(rho),
    //             Round4(pw), Round4(mmcWq), Round4(mmcW), Round4(mmcLq),
    //             Round4(ggcWq), Round4(ggcW), Round4(ggcLq),
    //             "Erlang-C assumes M/M/c (no balking); Allen–Cunneen scales by (Ca² + Cs²)/2 for G/G/c.");
    //     }

    //     public static EconomicResult ComputeEconomics(PoolSummary petrol, PoolSummary octane, EconomicParams econ)
    //     {
    //         double served = (petrol.Arrived.Mean - petrol.Balked.Mean) + (octane.Arrived.Mean - octane.Balked.Mean);
    //         double balked = petrol.Balked.Mean + octane.Balked.Mean;
    //         int totalPumps = petrol.Pumps + octane.Pumps;
    //         double gross = served * econ.ProfitPerServed;
    //         double loss = balked * econ.LossPerBalked;
    //         double cost = totalPumps * econ.PumpCostPerDay;
    //         return new EconomicResult(
    //             totalPumps, Round2(served), Round2(balked),
    //             Round2(gross), Round2(loss), Round2(cost), Round2(gross - loss - cost));
    //     }

    //     public static string ModelNotation(SimConfig cfg)
    //     {
    //         string a = cfg.Arrival.Type.Equals("exponential", StringComparison.OrdinalIgnoreCase) ? "M" : "G";
    //         string s = cfg.Service.Values.All(d => d.Type.Equals("exponential", StringComparison.OrdinalIgnoreCase)) ? "M" : "G";
    //         return $"{a}/{s}/c";
    //     }

    //     public static CompareResponse Compare(CompareRequest req)
    //     {
    //         if (req.Scenarios == null || req.Scenarios.Count == 0)
    //             throw new ArgumentException("Provide at least one scenario to compare.");
    //         if (req.Scenarios.Count > 8)
    //             throw new ArgumentException("Compare up to 8 scenarios at a time.");

    //         var econ = req.Economics ?? new EconomicParams();
    //         var results = new List<ScenarioResult>(req.Scenarios.Count);

    //         foreach (var sc in req.Scenarios)
    //         {
    //             sc.Config.Validate();
    //             var sim = Simulator.Run(sc.Config);
    //             var ana = sim.Analytical ?? ComputeAnalytical(sc.Config);
    //             var ec = ComputeEconomics(sim.Petrol, sim.HighOctane, econ);
    //             results.Add(new ScenarioResult(
    //                 sc.Name, sc.Description, ModelNotation(sc.Config),
    //                 sc.Config.PetrolPumps, sc.Config.OctanePumps,
    //                 sim.Petrol, sim.HighOctane, ana, ec));
    //         }

    //         double CombinedWait(ScenarioResult r)
    //         {
    //             double totArr = r.Petrol.Arrived.Mean + r.HighOctane.Arrived.Mean;
    //             return totArr > 0
    //                 ? (r.Petrol.Arrived.Mean * r.Petrol.AvgWaitMin.Mean + r.HighOctane.Arrived.Mean * r.HighOctane.AvgWaitMin.Mean) / totArr
    //                 : 0;
    //         }

    //         var bestWait = results.OrderBy(CombinedWait).First().Name;
    //         var bestProfit = results.OrderByDescending(r => r.Economics.NetProfit).First().Name;
    //         return new CompareResponse(results, econ, bestWait, bestProfit);
    //     }

    //     public static OptimizeResponse Optimize(OptimizeRequest req)
    //     {
    //         var baseCfg = req.BaseConfig ?? new SimConfig();
    //         var econ = req.Economics ?? new EconomicParams();
    //         int minP = Math.Clamp(req.MinPetrol, 1, 10);
    //         int maxP = Math.Clamp(req.MaxPetrol, minP, 10);
    //         int minO = Math.Clamp(req.MinOctane, 1, 6);
    //         int maxO = Math.Clamp(req.MaxOctane, minO, 6);
    //         int reps = Math.Clamp(req.Replications, 5, 50);

    //         var grid = new List<OptimizeCell>();
    //         for (int p = minP; p <= maxP; p++)
    //         {
    //             for (int o = minO; o <= maxO; o++)
    //             {
    //                 var cfg = new SimConfig
    //                 {
    //                     PetrolPumps = p,
    //                     OctanePumps = o,
    //                     RunMinutes = baseCfg.RunMinutes,
    //                     Replications = reps,
    //                     Seed = baseCfg.Seed,
    //                     BalkProbability = baseCfg.BalkProbability,
    //                     BalkLimit = baseCfg.BalkLimit,
    //                     Arrival = baseCfg.Arrival,
    //                     VehicleMix = baseCfg.VehicleMix,
    //                     HighOctaneShareOfCars = baseCfg.HighOctaneShareOfCars,
    //                     ArrivalSchedule = baseCfg.ArrivalSchedule,
    //                     Service = baseCfg.Service,
    //                 };
    //                 var sim = Simulator.Run(cfg);
    //                 var ec = ComputeEconomics(sim.Petrol, sim.HighOctane, econ);
    //                 double totArr = sim.Petrol.Arrived.Mean + sim.HighOctane.Arrived.Mean;
    //                 double combWait = totArr > 0
    //                     ? (sim.Petrol.Arrived.Mean * sim.Petrol.AvgWaitMin.Mean + sim.HighOctane.Arrived.Mean * sim.HighOctane.AvgWaitMin.Mean) / totArr
    //                     : 0;

    //                 grid.Add(new OptimizeCell(
    //                     p, o,
    //                     Round2(sim.Petrol.AvgWaitMin.Mean),
    //                     Round2(sim.HighOctane.AvgWaitMin.Mean),
    //                     Round2(combWait),
    //                     Round2(ec.BalkedPerDay),
    //                     Round4(sim.Petrol.Utilization.Mean),
    //                     Round4(sim.HighOctane.Utilization.Mean),
    //                     ec.NetProfit));
    //             }
    //         }

    //         var bestProfit = grid.OrderByDescending(c => c.NetProfit).First();
    //         var bestUnder2 = grid
    //             .Where(c => c.CombinedWaitMin <= 2.0)
    //             .OrderBy(c => c.PetrolPumps + c.OctanePumps)
    //             .ThenByDescending(c => c.NetProfit)
    //             .FirstOrDefault() ?? grid.OrderBy(c => c.CombinedWaitMin).First();

    //         return new OptimizeResponse(econ, bestProfit, bestUnder2, grid);
    //     }

    //     private static double Round2(double x) => double.IsFinite(x) ? Math.Round(x, 2) : x;
    //     private static double Round4(double x) => double.IsFinite(x) ? Math.Round(x, 4) : x;
    // }


namespace PumpSim.Engine;

    // ---------- Analytical Queueing Theory (Erlang-C M/M/c + Allen-Cunneen G/G/c) ----------

    public sealed record PoolAnalytical(
        string Pool, int Pumps, bool Stable,
        double ArrivalRatePerMin, double ServiceMeanMin, double ServiceCv, double ArrivalCv,
        double Utilization,
        double MmcProbWait, double? MmcWqMin, double? MmcWMin, double? MmcLq,
        double? GgcWqMin, double? GgcWMin, double? GgcLq,
        string Note);

    public sealed record AnalyticalSummary(PoolAnalytical Petrol, PoolAnalytical HighOctane);

    // ---------- Scenario comparison & Economic optimizer ----------

    public sealed record ScenarioInput(string Name, SimConfig Config, string? Description = null);

    public sealed record EconomicParams(
        double ProfitPerServed = 120,
        double LossPerBalked = 120,
        double PumpCostPerDay = 1500,
        string Currency = "PKR");

    public sealed record EconomicResult(
        int TotalPumps, double ServedPerDay, double BalkedPerDay,
        double GrossProfit, double BalkLoss, double PumpCost, double NetProfit);

    public sealed record ScenarioResult(
        string Name, string? Description, string ModelNotation,
        int PetrolPumps, int OctanePumps,
        PoolSummary Petrol, PoolSummary HighOctane,
        AnalyticalSummary Analytical,
        EconomicResult Economics);

    public sealed record CompareRequest(List<ScenarioInput> Scenarios, EconomicParams? Economics = null);
    public sealed record CompareResponse(List<ScenarioResult> Scenarios, EconomicParams Economics, string BestByWait, string BestByProfit);

    public sealed record OptimizeRequest(
        SimConfig? BaseConfig = null,
        EconomicParams? Economics = null,
        int MinPetrol = 1, int MaxPetrol = 6,
        int MinOctane = 1, int MaxOctane = 3,
        int Replications = 15);

    public sealed record OptimizeCell(
        int PetrolPumps, int OctanePumps,
        double PetrolWaitMin, double OctaneWaitMin,
        double CombinedWaitMin, double TotalBalked,
        double PetrolUtil, double OctaneUtil,
        double NetProfit);

    public sealed record OptimizeResponse(
        EconomicParams Economics,
        OptimizeCell BestByProfit,
        OptimizeCell BestUnder2MinWait,
        List<OptimizeCell> Grid);

    public static class Analytics
    {
        public static (double Mean, double Var) DistMoments(DistSpec d) => d.Type.ToLowerInvariant() switch
        {
            "exponential" => (d.Mean, d.Mean * d.Mean),
            "gamma"       => (d.Shape * d.Scale, d.Shape * d.Scale * d.Scale),
            "normal"      => (d.Mean, d.Sd * d.Sd),
            "uniform"     => (0.5 * (d.Min + d.Max), Math.Pow(d.Max - d.Min, 2) / 12.0),
            _ => throw new ArgumentException($"Unknown distribution '{d.Type}'.")
        };

        /// <summary>Effective mean arrival rate multiplier averaged over [0, RunMinutes].</summary>
        private static double AvgScheduleMultiplier(SimConfig cfg)
        {
            if (cfg.ArrivalSchedule == null || cfg.ArrivalSchedule.Count == 0) return 1.0;
            const int steps = 450;
            double sum = 0;
            for (int i = 0; i < steps; i++)
            {
                double t = (i + 0.5) * cfg.RunMinutes / steps;
                var band = cfg.ArrivalSchedule.FirstOrDefault(b => t >= b.StartMin && t < b.EndMin);
                sum += band?.Multiplier ?? 1.0;
            }
            return sum / steps;
        }

        public static AnalyticalSummary ComputeAnalytical(SimConfig cfg)
        {
            var (arrMean, arrVar) = DistMoments(cfg.Arrival);
            double arrCv = arrMean > 0 ? Math.Sqrt(arrVar) / arrMean : 1.0;
            double baseLambda = arrMean > 0 ? 1.0 / arrMean : 0.0;
            double totalLambda = baseLambda * AvgScheduleMultiplier(cfg);

            double mixTotal = cfg.VehicleMix.Values.Sum();
            double pBike = cfg.VehicleMix.GetValueOrDefault("Bike", 0) / mixTotal;
            double pRick = cfg.VehicleMix.GetValueOrDefault("Rickshaw", 0) / mixTotal;
            double pCar = cfg.VehicleMix.GetValueOrDefault("Car", 0) / mixTotal;
            double pCarHo = pCar * cfg.HighOctaneShareOfCars;
            double pCarPet = pCar * (1.0 - cfg.HighOctaneShareOfCars);

            double shareOct = pCarHo;
            double sharePet = Math.Max(0, 1.0 - shareOct);

            // Mixture moments E[S] and Var(S) = E[S^2] - E[S]^2
            var (petMean, petVar) = MixtureMoments(
            [
                (pBike, DistMoments(cfg.Service["Bike"])),
                (pRick, DistMoments(cfg.Service["Rickshaw"])),
                (pCarPet, DistMoments(cfg.Service["CarPetrol"])),
            ]);
            var (octMean, octVar) = DistMoments(cfg.Service["CarHighOctane"]);

            var petrol = ComputePool("Petrol", cfg.PetrolPumps, totalLambda * sharePet, petMean, petVar, arrCv);
            var octane = ComputePool("High Octane", cfg.OctanePumps, totalLambda * shareOct, octMean, octVar, arrCv);
            return new AnalyticalSummary(petrol, octane);
        }

        private static (double Mean, double Var) MixtureMoments(IEnumerable<(double Weight, (double Mean, double Var) M)> parts)
        {
            var list = parts.Where(p => p.Weight > 0).ToList();
            double wSum = list.Sum(p => p.Weight);
            if (wSum <= 0) return (0, 0);
            double mean = list.Sum(p => (p.Weight / wSum) * p.M.Mean);
            double second = list.Sum(p => (p.Weight / wSum) * (p.M.Var + p.M.Mean * p.M.Mean));
            return (mean, Math.Max(0, second - mean * mean));
        }

        private static PoolAnalytical ComputePool(string name, int c, double lambda, double svcMean, double svcVar, double ca)
        {
            double mu = svcMean > 0 ? 1.0 / svcMean : 0;
            double cs = svcMean > 0 ? Math.Sqrt(svcVar) / svcMean : 0;
            double a = mu > 0 ? lambda / mu : 0;       // offered traffic in Erlangs
            double rho = c > 0 ? a / c : 1;

            if (rho >= 1.0 || c <= 0 || mu <= 0)
            {
                return new PoolAnalytical(
                    name, c, Stable: false,
                    Round4(lambda), Round4(svcMean), Round4(cs), Round4(ca), Round4(rho),
                    1.0, null, null, null, null, null, null,
                    $"Unstable steady state (ρ = {rho:F2} ≥ 1.0). Balking prevents infinite queue growth in the simulation.");
            }

            // Exact Erlang-C probability of delay
            double sum = 0, term = 1;
            for (int k = 0; k < c; k++)
            {
                if (k > 0) term *= a / k;
                sum += term;
            }
            double lastTerm = term * (a / c);
            double tail = lastTerm / (1.0 - rho);
            double p0 = 1.0 / (sum + tail);
            double pw = tail * p0;

            double mmcWq = pw / (c * mu - lambda);
            double mmcLq = lambda * mmcWq;
            double mmcW = mmcWq + svcMean;

            // Allen-Cunneen G/G/c approximation
            double varFactor = 0.5 * (ca * ca + cs * cs);
            double ggcWq = mmcWq * varFactor;
            double ggcLq = lambda * ggcWq;
            double ggcW = ggcWq + svcMean;

            return new PoolAnalytical(
                name, c, Stable: true,
                Round4(lambda), Round4(svcMean), Round4(cs), Round4(ca), Round4(rho),
                Round4(pw), Round4(mmcWq), Round4(mmcW), Round4(mmcLq),
                Round4(ggcWq), Round4(ggcW), Round4(ggcLq),
                "Erlang-C assumes M/M/c (no balking); Allen–Cunneen scales by (Ca² + Cs²)/2 for G/G/c.");
        }

        public static EconomicResult ComputeEconomics(PoolSummary petrol, PoolSummary octane, EconomicParams econ)
        {
            double served = (petrol.Arrived.Mean - petrol.Balked.Mean) + (octane.Arrived.Mean - octane.Balked.Mean);
            double balked = petrol.Balked.Mean + octane.Balked.Mean;
            int totalPumps = petrol.Pumps + octane.Pumps;
            double gross = served * econ.ProfitPerServed;
            double loss = balked * econ.LossPerBalked;
            double cost = totalPumps * econ.PumpCostPerDay;
            return new EconomicResult(
                totalPumps, Round2(served), Round2(balked),
                Round2(gross), Round2(loss), Round2(cost), Round2(gross - loss - cost));
        }

        public static string ModelNotation(SimConfig cfg)
        {
            string a = cfg.Arrival.Type.Equals("exponential", StringComparison.OrdinalIgnoreCase) ? "M" : "G";
            string s = cfg.Service.Values.All(d => d.Type.Equals("exponential", StringComparison.OrdinalIgnoreCase)) ? "M" : "G";
            return $"{a}/{s}/c";
        }

        public static CompareResponse Compare(CompareRequest req)
        {
            if (req.Scenarios == null || req.Scenarios.Count == 0)
                throw new ArgumentException("Provide at least one scenario to compare.");
            if (req.Scenarios.Count > 8)
                throw new ArgumentException("Compare up to 8 scenarios at a time.");

            var econ = req.Economics ?? new EconomicParams();
            var results = new List<ScenarioResult>(req.Scenarios.Count);

            foreach (var sc in req.Scenarios)
            {
                sc.Config.Validate();
                var sim = Simulator.Run(sc.Config);
                var ana = sim.Analytical ?? ComputeAnalytical(sc.Config);
                var ec = ComputeEconomics(sim.Petrol, sim.HighOctane, econ);
                results.Add(new ScenarioResult(
                    sc.Name, sc.Description, ModelNotation(sc.Config),
                    sc.Config.PetrolPumps, sc.Config.OctanePumps,
                    sim.Petrol, sim.HighOctane, ana, ec));
            }

            double CombinedWait(ScenarioResult r)
            {
                double totArr = r.Petrol.Arrived.Mean + r.HighOctane.Arrived.Mean;
                return totArr > 0
                    ? (r.Petrol.Arrived.Mean * r.Petrol.AvgWaitMin.Mean + r.HighOctane.Arrived.Mean * r.HighOctane.AvgWaitMin.Mean) / totArr
                    : 0;
            }

            var bestWait = results.OrderBy(CombinedWait).First().Name;
            var bestProfit = results.OrderByDescending(r => r.Economics.NetProfit).First().Name;
            return new CompareResponse(results, econ, bestWait, bestProfit);
        }

        public static OptimizeResponse Optimize(OptimizeRequest req)
        {
            var baseCfg = req.BaseConfig ?? new SimConfig();
            var econ = req.Economics ?? new EconomicParams();
            int minP = Math.Clamp(req.MinPetrol, 1, 10);
            int maxP = Math.Clamp(req.MaxPetrol, minP, 10);
            int minO = Math.Clamp(req.MinOctane, 1, 6);
            int maxO = Math.Clamp(req.MaxOctane, minO, 6);
            int reps = Math.Clamp(req.Replications, 5, 50);

            var grid = new List<OptimizeCell>();
            for (int p = minP; p <= maxP; p++)
            {
                for (int o = minO; o <= maxO; o++)
                {
                    var cfg = new SimConfig
                    {
                        PetrolPumps = p,
                        OctanePumps = o,
                        RunMinutes = baseCfg.RunMinutes,
                        Replications = reps,
                        Seed = baseCfg.Seed,
                        BalkProbability = baseCfg.BalkProbability,
                        BalkLimit = baseCfg.BalkLimit,
                        Arrival = baseCfg.Arrival,
                        VehicleMix = baseCfg.VehicleMix,
                        HighOctaneShareOfCars = baseCfg.HighOctaneShareOfCars,
                        ArrivalSchedule = baseCfg.ArrivalSchedule,
                        Service = baseCfg.Service,
                    };
                    var sim = Simulator.Run(cfg);
                    var ec = ComputeEconomics(sim.Petrol, sim.HighOctane, econ);
                    double totArr = sim.Petrol.Arrived.Mean + sim.HighOctane.Arrived.Mean;
                    double combWait = totArr > 0
                        ? (sim.Petrol.Arrived.Mean * sim.Petrol.AvgWaitMin.Mean + sim.HighOctane.Arrived.Mean * sim.HighOctane.AvgWaitMin.Mean) / totArr
                        : 0;

                    grid.Add(new OptimizeCell(
                        p, o,
                        Round2(sim.Petrol.AvgWaitMin.Mean),
                        Round2(sim.HighOctane.AvgWaitMin.Mean),
                        Round2(combWait),
                        Round2(ec.BalkedPerDay),
                        Round4(sim.Petrol.Utilization.Mean),
                        Round4(sim.HighOctane.Utilization.Mean),
                        ec.NetProfit));
                }
            }

            var bestProfit = grid.OrderByDescending(c => c.NetProfit).First();
            var bestUnder2 = grid
                .Where(c => c.CombinedWaitMin <= 2.0)
                .OrderBy(c => c.PetrolPumps + c.OctanePumps)
                .ThenByDescending(c => c.NetProfit)
                .FirstOrDefault() ?? grid.OrderBy(c => c.CombinedWaitMin).First();

            return new OptimizeResponse(econ, bestProfit, bestUnder2, grid);
        }

        private static double Round2(double x) => double.IsFinite(x) ? Math.Round(x, 2) : x;
        private static double Round4(double x) => double.IsFinite(x) ? Math.Round(x, 4) : x;
    }