using PumpSim.Engine;

var builder = WebApplication.CreateBuilder(args);

// Dev only: lets the React dev server (Vite, port 5173) call this API.
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
    p.WithOrigins("http://localhost:5173").AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
app.UseCors();

// In production the built React app is copied into wwwroot and served from here.
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/api/defaults", () => new SimConfig());

app.MapPost("/api/simulate", (SimConfig cfg) =>
{
    try { return Results.Ok(Simulator.Run(cfg)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapGet("/api/tests", (double? alpha, bool? excludeBreak, double? breakThresholdMin, int? bins) =>
{
    try
    {
        var req = new GoFRequest(
            Alpha: alpha ?? 0.05,
            ExcludeBreak: excludeBreak ?? true,
            BreakThresholdMin: breakThresholdMin ?? 20.0,
            Bins: bins ?? 0);
        return Results.Ok(DataLoader.RunTests(req, app.Environment.ContentRootPath));
    }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/tests", (GoFRequest req) =>
{
    try { return Results.Ok(DataLoader.RunTests(req, app.Environment.ContentRootPath)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapGet("/api/validation", (double? horizonMinutes) =>
{
    try { return Results.Ok(Validation.GetRealOnly(app.Environment.ContentRootPath, horizonMinutes ?? 450)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/validation", (SimConfig cfg) =>
{
    try { return Results.Ok(Validation.CompareWithConfig(cfg, app.Environment.ContentRootPath)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/compare", (CompareRequest req) =>
{
    try { return Results.Ok(Analytics.Compare(req)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/optimize", (OptimizeRequest req) =>
{
    try { return Results.Ok(Analytics.Optimize(req)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

app.MapPost("/api/summarize", async (SummarizeRequest req, CancellationToken ct) =>
{
    try { return Results.Ok(await AiSummarizer.SummarizeAsync(req, ct)); }
    catch (ArgumentException ex) { return Results.BadRequest(new { error = ex.Message }); }
});

// SPA fallback so refreshing /tests, /compare, or /insights serves the React app.
app.MapFallbackToFile("index.html");

app.Run();
