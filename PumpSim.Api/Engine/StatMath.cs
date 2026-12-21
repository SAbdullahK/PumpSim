namespace PumpSim.Engine;

/// <summary>
/// Self-contained probability and special-function helpers for goodness-of-fit testing.
/// Keeps the .NET API completely dependency-free (no external stats package required).
/// </summary>
public static class StatMath
{
    private const double Eps = 1e-12;
    private const int MaxIter = 500;

    /// <summary>Natural log of the Gamma function via the Lanczos approximation (g = 7).</summary>
    public static double LogGamma(double x)
    {
        double[] p =
        [
            0.99999999999980993,
            676.5203681218851,
            -1259.1392167224028,
            771.32342877765313,
            -176.61502916214059,
            12.507343278686905,
            -0.13857109526572012,
            9.9843695780195716e-6,
            1.5056327351493116e-7
        ];

        if (x < 0.5)
            return Math.Log(Math.PI / Math.Sin(Math.PI * x)) - LogGamma(1.0 - x);

        x -= 1.0;
        double a = p[0];
        double t = x + 7.5;
        for (int i = 1; i < p.Length; i++)
            a += p[i] / (x + i);

        return 0.5 * Math.Log(2.0 * Math.PI) + (x + 0.5) * Math.Log(t) - t + Math.Log(a);
    }

    /// <summary>Regularized lower incomplete gamma P(a, x) = γ(a, x) / Γ(a).</summary>
    public static double LowerRegularizedGamma(double a, double x)
    {
        if (a <= 0) throw new ArgumentOutOfRangeException(nameof(a));
        if (x <= 0) return 0.0;
        return x < a + 1.0 ? GammaSeries(a, x) : 1.0 - GammaContinuedFraction(a, x);
    }

    /// <summary>Regularized upper incomplete gamma Q(a, x) = 1 - P(a, x).</summary>
    public static double UpperRegularizedGamma(double a, double x)
    {
        if (a <= 0) throw new ArgumentOutOfRangeException(nameof(a));
        if (x <= 0) return 1.0;
        return x < a + 1.0 ? 1.0 - GammaSeries(a, x) : GammaContinuedFraction(a, x);
    }

    private static double GammaSeries(double a, double x)
    {
        double gln = LogGamma(a);
        double ap = a;
        double sum = 1.0 / a;
        double del = sum;
        for (int n = 1; n <= MaxIter; n++)
        {
            ap += 1.0;
            del *= x / ap;
            sum += del;
            if (Math.Abs(del) < Math.Abs(sum) * Eps)
                return Math.Clamp(sum * Math.Exp(-x + a * Math.Log(x) - gln), 0.0, 1.0);
        }
        return Math.Clamp(sum * Math.Exp(-x + a * Math.Log(x) - gln), 0.0, 1.0);
    }

    private static double GammaContinuedFraction(double a, double x)
    {
        double gln = LogGamma(a);
        const double fpMin = 1e-300;
        double b = x + 1.0 - a;
        double c = 1.0 / fpMin;
        double d = 1.0 / b;
        double h = d;
        for (int i = 1; i <= MaxIter; i++)
        {
            double an = -i * (i - a);
            b += 2.0;
            d = an * d + b;
            if (Math.Abs(d) < fpMin) d = fpMin;
            c = b + an / c;
            if (Math.Abs(c) < fpMin) c = fpMin;
            d = 1.0 / d;
            double del = d * c;
            h *= del;
            if (Math.Abs(del - 1.0) < Eps) break;
        }
        return Math.Clamp(Math.Exp(-x + a * Math.Log(x) - gln) * h, 0.0, 1.0);
    }

    // ---------- CDFs ----------

    public static double NormalCdf(double x, double mean, double sd)
    {
        if (sd <= 0) return x < mean ? 0.0 : 1.0;
        double z = (x - mean) / sd;
        double erf = Math.Sign(z) * LowerRegularizedGamma(0.5, 0.5 * z * z);
        return Math.Clamp(0.5 * (1.0 + erf), 0.0, 1.0);
    }

    public static double ExponentialCdf(double x, double mean)
    {
        if (x <= 0) return 0.0;
        if (mean <= 0) return 1.0;
        return 1.0 - Math.Exp(-x / mean);
    }

    public static double GammaCdf(double x, double shape, double scale)
    {
        if (x <= 0) return 0.0;
        return LowerRegularizedGamma(shape, x / scale);
    }

    public static double UniformCdf(double x, double min, double max)
    {
        if (max <= min) return x < min ? 0.0 : 1.0;
        if (x <= min) return 0.0;
        if (x >= max) return 1.0;
        return (x - min) / (max - min);
    }

    // ---------- inverse CDF (for equiprobable Chi-Square bins) ----------

    public static double InvertCdf(Func<double, double> cdf, double targetP, double lo, double hi)
    {
        if (targetP <= 0) return lo;
        if (targetP >= 1) return hi;

        // Expand upper bracket if needed
        while (cdf(hi) < targetP && hi < 1e9)
            hi = hi <= 0 ? 1.0 : hi * 2.0;

        for (int i = 0; i < 100; i++)
        {
            double mid = 0.5 * (lo + hi);
            if (cdf(mid) < targetP) lo = mid;
            else hi = mid;
            if (hi - lo < 1e-10 * (1.0 + Math.Abs(mid))) break;
        }
        return 0.5 * (lo + hi);
    }

    // ---------- Chi-Square ----------

    public static double ChiSquarePValue(double stat, int df)
    {
        if (df <= 0) return double.NaN;
        if (stat <= 0) return 1.0;
        return UpperRegularizedGamma(0.5 * df, 0.5 * stat);
    }

    public static double ChiSquareCritical(double alpha, int df)
    {
        if (df <= 0) return double.NaN;
        double target = 1.0 - alpha;
        double hi = Math.Max(df + 10.0, 20.0);
        while (LowerRegularizedGamma(0.5 * df, 0.5 * hi) < target && hi < 1e6)
            hi *= 2.0;
        return InvertCdf(x => LowerRegularizedGamma(0.5 * df, 0.5 * x), target, 0.0, hi);
    }

    // ---------- Kolmogorov-Smirnov ----------

    /// <summary>
    /// Asymptotic one-sample Kolmogorov-Smirnov p-value with Stephens' finite-sample
    /// adjustment: z = (sqrt(n) + 0.12 + 0.11 / sqrt(n)) * D.
    /// </summary>
    public static double KsPValue(double d, int n)
    {
        if (n <= 0 || double.IsNaN(d)) return double.NaN;
        if (d <= 0) return 1.0;
        if (d >= 1) return 0.0;
        double sq = Math.Sqrt(n);
        double z = (sq + 0.12 + 0.11 / sq) * d;
        return KolmogorovTail(z);
    }

    /// <summary>Q_KS(z) = 2 * sum_{j=1}^inf (-1)^(j-1) exp(-2 j^2 z^2).</summary>
    private static double KolmogorovTail(double z)
    {
        if (z < 0.05) return 1.0;
        double a2 = -2.0 * z * z;
        double sum = 0.0;
        double termPrev = 0.0;
        for (int j = 1; j <= 100; j++)
        {
            double term = 2.0 * Math.Exp(a2 * j * j);
            sum += (j % 2 == 1 ? term : -term);
            if (term <= 1e-10 * termPrev || term <= 1e-12 * sum)
                return Math.Clamp(sum, 0.0, 1.0);
            termPrev = term;
        }
        return Math.Clamp(sum, 0.0, 1.0);
    }

    /// <summary>Critical D at significance level alpha using the Stephens-adjusted formula.</summary>
    public static double KsCritical(double alpha, int n)
    {
        if (n <= 0) return double.NaN;
        double sq = Math.Sqrt(n);
        double factor = sq + 0.12 + 0.11 / sq;
        double lo = 0.0, hi = 3.5;
        for (int i = 0; i < 80; i++)
        {
            double mid = 0.5 * (lo + hi);
            if (KolmogorovTail(mid) > alpha) lo = mid;
            else hi = mid;
        }
        return Math.Min(1.0, 0.5 * (lo + hi) / factor);
    }
}
