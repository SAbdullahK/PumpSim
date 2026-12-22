namespace PumpSim.Engine;

/// <summary>Time-of-day arrival multiplier over [StartMin, EndMin). Multiplier 0 models a station break.</summary>
public sealed record ArrivalBand(double StartMin, double EndMin, double Multiplier);

/// <summary>
/// Inputs to the simulator. Defaults come from fit_params.py run on the 300-vehicle log.
/// Station layout: a PETROL pool (shared by bikes, rickshaws and petrol cars) and a separate
/// HIGH OCTANE pool (cars only). Each pool has its own FIFO queue and balking limit.
/// </summary>
public sealed class SimConfig
{
    public int PetrolPumps { get; init; } = 3;
    public int OctanePumps { get; init; } = 1;
    public double RunMinutes { get; init; } = 450;      // the real log covers ~447 minutes
    public int Replications { get; init; } = 30;
    public int Seed { get; init; } = 12345;

    /// <summary>Chance that a vehicle leaves when it arrives and every pump in its pool is busy.
    /// Observed: 10 of 241 such arrivals left (about 4%), with no clear rise as the queue grew.</summary>
    public double BalkProbability { get; init; } = 0.04;

    /// <summary>Hard safety cap: a vehicle always leaves if this many are already waiting.</summary>
    public int BalkLimit { get; init; } = 50;

    /// <summary>Gap between arrivals. Default: Gamma with CV ~1.32 (bursty), mean 1.39 min
    /// -> shape = 1/CV^2 = 0.57, scale = mean/shape = 2.43. Switch to exponential for M/G/c.</summary>
    public DistSpec Arrival { get; init; } = DistSpec.Gamma(0.57, 2.43);

    public Dictionary<string, double> VehicleMix { get; init; } = new()
    {
        ["Bike"] = 0.391, ["Car"] = 0.371, ["Rickshaw"] = 0.237
    };

    public string PumpSelection { get; init; } = "priority";   // "priority" or "random"
    public int TopPetrolPump { get; init; } = 1;               // 1-based; used when PumpSelection is "priority"
    public int TopOctanePump { get; init; } = 1;

    public double HighOctaneShareOfCars { get; init; } = 0.198;

    /// <summary>Optional time-of-day arrival multipliers (e.g., rush hour = 1.5, break = 0). Null = flat rate.</summary>
    public List<ArrivalBand>? ArrivalSchedule { get; init; }

    /// <summary>Service time per customer type. Keys: Bike, Rickshaw, CarPetrol, CarHighOctane.</summary>
    public Dictionary<string, DistSpec> Service { get; init; } = new()
    {
        ["Bike"]          = DistSpec.Gamma(6.1, 0.399),
        ["Rickshaw"]      = DistSpec.Gamma(9.64, 0.599),
        ["CarPetrol"]     = DistSpec.Gamma(9.7, 0.592),
        ["CarHighOctane"] = DistSpec.Gamma(5.75, 1.205),
    };

    public void Validate()
    {
        if (PetrolPumps is < 1 or > 50) throw new ArgumentException("PetrolPumps must be 1-50.");
        if (OctanePumps is < 1 or > 50) throw new ArgumentException("OctanePumps must be 1-50.");
        if (PumpSelection is not ("priority" or "random")) throw new ArgumentException("PumpSelection must be 'priority' or 'random'.");
        if (RunMinutes is <= 0 or > 100_000) throw new ArgumentException("RunMinutes must be 0-100000.");
        if (Replications is < 1 or > 500) throw new ArgumentException("Replications must be 1-500.");
        if (BalkLimit < 0) throw new ArgumentException("BalkLimit must be >= 0.");
        if (BalkProbability is < 0 or > 1) throw new ArgumentException("BalkProbability must be 0-1.");
        if (HighOctaneShareOfCars is < 0 or > 1) throw new ArgumentException("HighOctaneShareOfCars must be 0-1.");
        foreach (var key in new[] { "Bike", "Rickshaw", "CarPetrol", "CarHighOctane" })
            if (!Service.ContainsKey(key)) throw new ArgumentException($"Service is missing '{key}'.");
        if (VehicleMix.Values.Sum() <= 0) throw new ArgumentException("VehicleMix must have positive weights.");
        if (ArrivalSchedule != null)
        {
            foreach (var b in ArrivalSchedule)
            {
                if (b.EndMin <= b.StartMin) throw new ArgumentException("ArrivalSchedule band EndMin must exceed StartMin.");
                if (b.Multiplier < 0 || b.Multiplier > 20) throw new ArgumentException("ArrivalSchedule multiplier must be 0-20.");
            }
        }
    }
}
