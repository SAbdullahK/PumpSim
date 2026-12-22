namespace PumpSim.Engine;
public sealed record QDist(string Type = "exponential", double Mean = 0, double Sd = 0,
    double Shape = 0, double Scale = 0, double Min = 0, double Max = 0);
public sealed record QueueRequest(int Servers, QDist Arrival, QDist Service);
public sealed record QueueResult(string Model, int Servers, double Lambda, double Mu, double Rho,
    double ArrivalMean, double ArrivalVariance, double ServiceMean, double ServiceVariance,
    double Ca2, double Cs2, double P0, double PWait, double Lq, double L, double Wq, double W,
    double ServerIdle, string Note);

public static class QueueModels
{
    static (double mean, double var) Moments(QDist d, string who)
    {
        var (m, v) = d.Type switch
        {
            "exponential"   => (d.Mean, d.Mean * d.Mean),
            "deterministic" => (d.Mean, 0.0),
            "normal"        => (d.Mean, d.Sd * d.Sd),
            "uniform"       => ((d.Min + d.Max) / 2, Math.Pow(d.Max - d.Min, 2) / 12),
            "gamma"         => (d.Shape * d.Scale, d.Shape * d.Scale * d.Scale),
            _ => throw new ArgumentException($"{who}: unknown distribution '{d.Type}'.")
        };
        if (!(m > 0) || double.IsNaN(v) || v < 0)
            throw new ArgumentException($"{who}: the mean must be above 0 and the spread must be valid.");
        return (m, v);
    }

    public static QueueResult Run(QueueRequest r)
    {
        if (r.Servers < 1 || r.Servers > 500) throw new ArgumentException("Servers must be between 1 and 500.");
        var (ma, va) = Moments(r.Arrival, "Arrival");
        var (ms, vs) = Moments(r.Service, "Service");
        int c = r.Servers;
        double lam = 1 / ma, mu = 1 / ms, a = lam / mu, rho = a / c;
        if (rho >= 1)
            throw new ArgumentException($"Unstable queue: utilisation is {rho:F3}. Add servers or slow the arrivals (it must be below 1).");

        double ca2 = va / (ma * ma), cs2 = vs / (ms * ms);
        double sum = 0, term = 1;                       // term ends as a^c / c!
        for (int n = 0; n < c; n++) { sum += term; term *= a / (n + 1); }
        double p0 = 1 / (sum + term / (1 - rho));
        double pw = term / (1 - rho) * p0;              // Erlang C
        double lqMMc = pw * rho / (1 - rho);
        double lq = lqMMc * (ca2 + cs2) / 2;            // exact for M/M/c, Allen-Cunneen approximation otherwise
        double wq = lq / lam, w = wq + ms, l = lam * w;

        string A(QDist d) => d.Type == "exponential" ? "M" : "G";
        string model = $"{A(r.Arrival)}/{A(r.Service)}/{c}";
        string note = model == $"M/M/{c}" ? "Exact steady-state formulas."
            : c == 1 && A(r.Arrival) == "M" ? "Exact for one server (Pollaczek-Khinchine)."
            : "Approximation (Allen-Cunneen): M/M/c result scaled by (Ca² + Cs²) / 2. P0 and P(wait) are the M/M/c values.";
        return new(model, c, lam, mu, rho, ma, va, ms, vs, ca2, cs2, p0, pw, lq, l, wq, w, 1 - rho, note);
    }
}