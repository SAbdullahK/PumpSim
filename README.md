# PumpSim

Petrol pump simulator: .NET API (discrete-event engine) + React UI (next step).

## Run the API (Fedora or Windows)

    cd PumpSim.Api
    dotnet run

Then open the URL it prints and try:

    GET  /api/defaults      -> default inputs (fitted from the 300-vehicle log)
    POST /api/simulate      -> JSON body = SimConfig (includes Erlang-C M/M/c & Allen-Cunneen G/G/c theory)
    GET  /api/tests         -> Chi-Square & KS goodness-of-fit tests on data/petrol_pump_300.csv
    POST /api/tests         -> run tests with custom alpha/bins, uploaded CSV, or custom raw values
    GET  /api/validation    -> real metrics + queue timeline from data/petrol_pump_300_with_waits.csv
    POST /api/validation    -> real-vs-simulated scorecard (95% CI match) for a SimConfig
    POST /api/compare       -> side-by-side scenario comparison + economic net profit
    POST /api/optimize      -> pump count sweep (Petrol × High Octane) for max profit / ≤ 2 min wait
    POST /api/summarize     -> grounded AI summary (uses GEMINI_API_KEY / OPENAI_API_KEY / OPENAI_BASE_URL, else local analytical mode)

UI routes:
    /                       -> interactive forecourt simulator + real log overlay + theory vs sim
    /compare                -> Scenario Comparison Lab (M/M/c vs G/G/c, +1 pump) & Pump Cost Optimizer
    /tests                  -> Data Tests (Chi-Square & KS goodness-of-fit + Use in Simulator + AI JSON export)
    /insights               -> AI Summary & advisor + Markdown / Print-PDF report export

Quick test from a terminal (Fedora / Git Bash):

    curl -X POST http://localhost:5000/api/simulate -H "Content-Type: application/json" -d "{}"

(Use the port that `dotnet run` prints.)

## Layout

    fit_params.py                 Stage 1: clean data + fit distributions (python3 fit_params.py data/petrol_pump_300.csv)
    PumpSim.Api/Engine/           Distributions, SimConfig (inputs), Simulator (event loop)
    PumpSim.Api/Program.cs        Minimal API

## Model

Two independent pools, each with a FIFO queue and balking:
- Petrol pool: 3 pumps, serves bikes, rickshaws and petrol cars
- High Octane pool: 1 pump, cars only (~19.8% of cars)

A vehicle that finds every pump in its pool busy leaves with probability BalkProbability (default 4%, from the log); BalkLimit (50) is only a safety cap.
Arrivals default to Gamma (CV ~1.32, bursty) = G/G/c. Set Arrival to
{"type":"exponential","mean":1.39} for M/G/c.

## Web UI (React)

The page shows a top-down plan of the station and replays the first simulated run: vehicles queue,
fuel at a pump and leave, while the figures and charts update. Use Play, the speed buttons or the
time slider. Settings (top right) changes pumps, distributions and balking and re-runs the model.
Playback is built from the per-vehicle log the API returns, so nothing is faked in the browser.


The built UI is already in `PumpSim.Api/wwwroot`, so `dotnet run` alone serves the app at
http://localhost:5000 (no Node needed to just use it).

To change the UI:

    cd PumpSim.Web
    npm install
    npm run dev        # http://localhost:5173, talks to the API on :5000 (keep `dotnet run` going)
    npm run build      # writes the production build into ../PumpSim.Api/wwwroot

## Sharing with friends on Windows

    cd PumpSim.Api
    dotnet publish -c Release -r win-x64 --self-contained -o ../publish-win

Send them the `publish-win` folder; they run `PumpSim.Api.exe` and open http://localhost:5000.
