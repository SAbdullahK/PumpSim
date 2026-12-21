namespace PumpSim.Engine;

public interface IDist
{
    double Sample(Random rng);
}

internal static class Rng
{
    /// <summary>Standard normal via Box-Muller.</summary>
    public static double Normal01(Random r) =>
        Math.Sqrt(-2.0 * Math.Log(1.0 - r.NextDouble())) * Math.Cos(2.0 * Math.PI * r.NextDouble());
}

public sealed class ExponentialDist(double mean) : IDist
{
    public double Sample(Random r) => -mean * Math.Log(1.0 - r.NextDouble());
}

/// <summary>Gamma(shape k, scale theta), Marsaglia-Tsang. Mean = k * theta.</summary>
public sealed class GammaDist(double shape, double scale) : IDist
{
    public double Sample(Random r)
    {
        double k = shape, boost = 1.0;
        if (k < 1.0)                                   // shape < 1 (bursty arrivals)
        {
            boost = Math.Pow(1.0 - r.NextDouble(), 1.0 / k);
            k += 1.0;
        }
        double d = k - 1.0 / 3.0, c = 1.0 / Math.Sqrt(9.0 * d);
        while (true)
        {
            double x = Rng.Normal01(r);
            double v = 1.0 + c * x;
            if (v <= 0) continue;
            v = v * v * v;
            double u = 1.0 - r.NextDouble();
            if (Math.Log(u) < 0.5 * x * x + d - d * v + d * Math.Log(v))
                return d * v * boost * scale;
        }
    }
}

/// <summary>Normal, re-sampled until positive (times can't be negative).</summary>
public sealed class NormalDist(double mean, double sd) : IDist
{
    public double Sample(Random r)
    {
        while (true)
        {
            double x = mean + sd * Rng.Normal01(r);
            if (x > 0) return x;
        }
    }
}

public sealed class UniformDist(double min, double max) : IDist
{
    public double Sample(Random r) => min + (max - min) * r.NextDouble();
}

/// <summary>JSON-friendly description of a distribution, so the React UI can pick one.</summary>
public sealed class DistSpec
{
    public string Type { get; init; } = "exponential";   // exponential | gamma | normal | uniform
    public double Mean { get; init; }
    public double Sd { get; init; }
    public double Shape { get; init; }
    public double Scale { get; init; }
    public double Min { get; init; }
    public double Max { get; init; }

    public static DistSpec Gamma(double shape, double scale) => new() { Type = "gamma", Shape = shape, Scale = scale };

    public IDist Build()
    {
        switch (Type.ToLowerInvariant())
        {
            case "exponential":
                Require(Mean > 0, "exponential needs mean > 0");
                return new ExponentialDist(Mean);
            case "gamma":
                Require(Shape > 0 && Scale > 0, "gamma needs shape > 0 and scale > 0");
                return new GammaDist(Shape, Scale);
            case "normal":
                Require(Mean > 0 && Sd >= 0, "normal needs mean > 0 and sd >= 0");
                return new NormalDist(Mean, Sd);
            case "uniform":
                Require(Min >= 0 && Max > Min, "uniform needs 0 <= min < max");
                return new UniformDist(Min, Max);
            default:
                throw new ArgumentException($"Unknown distribution '{Type}'.");
        }
    }

    private static void Require(bool ok, string msg)
    {
        if (!ok) throw new ArgumentException(msg);
    }
}
