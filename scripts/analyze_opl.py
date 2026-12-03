#!/usr/bin/env python3
"""Leitet Perzentil-Kurven (e1RM nach Körpergewicht, getrennt nach Lift) aus dem
OpenPowerlifting-CSV ab und schreibt src/domain/opl-percentiles.json.
Nur Aggregate — keine personenbezogenen Daten."""
import csv, json, sys, math

def epley(weight, reps):
    if reps <= 0 or reps > 12 or weight <= 0:
        return None
    return weight * (1 + reps / 30)

def main(src, dst):
    buckets = {}  # lift -> bodyweight bucket -> [e1rm...]
    with open(src, newline='', encoding='utf-8', errors='ignore') as f:
        for row in csv.DictReader(f):
            lift = row.get('Lift', '')
            if lift not in ('Bench', 'Squat', 'Deadlift'):
                continue
            try:
                bw = float(row.get('BodyweightKg') or 0)
                w = float(row.get('Weight') or 0)
                r = float(row.get('Reps') or 0)
            except ValueError:
                continue
            e = epley(w, r)
            if not e or bw < 40 or bw > 160:
                continue
            key = (lift, int(bw // 10) * 10)
            buckets.setdefault(key, []).append(e)
    out = {}
    for (lift, bw), vals in sorted(buckets.items()):
        if len(vals) < 50:
            continue
        vals.sort()
        out.setdefault(lift, {})[str(bw)] = {
            'n': len(vals),
            'p50': round(vals[int(len(vals) * 0.5)], 1),
            'p75': round(vals[int(len(vals) * 0.75)], 1),
            'p90': round(vals[int(len(vals) * 0.9)], 1),
        }
    with open(dst, 'w') as f:
        json.dump(out, f, indent=1)
    print(f'OK: {dst} ({sum(len(v) for v in out.values())} Buckets)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
