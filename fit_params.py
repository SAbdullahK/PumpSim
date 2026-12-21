"""Stage 1: clean the log and fit simulator inputs. Usage: python3 fit_params.py data/petrol_pump_300.csv"""
import sys, json
import pandas as pd

d = pd.read_csv(sys.argv[1])
active_minutes = d.Arrival_Min.max() - 31          # minus the 12:59-13:30 break
known = d.dropna(subset=["Vehicle"])

def gamma_mom(x):                                   # method of moments
    m, v = x.mean(), x.var()
    return {"type": "gamma", "shape": round(m * m / v, 2), "scale": round(v / m, 3), "mean": round(m, 2)}

served = d[(d.Status == "Served")].dropna(subset=["Service_Min"])
out = {
    "arrival_mean_min": round(active_minutes / len(d), 3),
    "arrival_cv": round(float(d.Arrival_Min.diff().dropna().loc[lambda s: s < 20].pipe(lambda s: s.std() / s.mean())), 2),
    "vehicle_mix": known.Vehicle.value_counts(normalize=True).round(3).to_dict(),
    "high_octane_share_of_cars": round(float((known[known.Vehicle == "Car"].Fuel == "High Octane").mean()), 3),
    "balk_rate": round(float((d.Status != "Served").mean()), 3),
    "service": {
        "Bike": gamma_mom(served[served.Vehicle == "Bike"].Service_Min),
        "Rickshaw": gamma_mom(served[served.Vehicle == "Rickshaw"].Service_Min),
        "CarPetrol": gamma_mom(served[(served.Vehicle == "Car") & (served.Fuel == "Petrol")].Service_Min),
        "CarHighOctane": gamma_mom(served[(served.Vehicle == "Car") & (served.Fuel == "High Octane")].Service_Min),
    },
}
print(json.dumps(out, indent=2))
