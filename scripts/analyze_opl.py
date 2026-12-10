#!/usr/bin/env python3
"""Leitet Perzentil-Kurven (Wettkampf-1RM nach Körpergewicht, getrennt nach Lift und
Geschlecht) aus dem konsolidierten OpenPowerlifting-CSV ab und schreibt
pubic/opl-percentiles.json. Nur Aggregate — keine personenbezogenen Daten.

Eingabe-CSV (konsolidiert, eine Zeile pro Lifter, Spalten u. a.):
  Sex, Equipment, BodyweightKg, Best3SquatKg, Best3BenchKg, Best3DeadliftKg
Nur Equipment='Raw' (näher am Breitensport), pro Geschlecht getrennt.
"""
import csv, json, sys

LIFTS = {'Squat': 'Best3SquatKg', 'Bench': 'Best3BenchKg', 'Deadlift': 'Best3DeadliftKg'}

def main(src, dst):
    # buckets[lift][sex][bodyweight-bucket] -> [1RM...]
    buckets = {}
    with open(src, newline='', encoding='utf-8', errors='ignore') as f:
        for row in csv.DictReader(f):
            if row.get('Equipment') != 'Raw':
                continue
            sex = row.get('Sex', '')
            if sex not in ('M', 'F'):
                continue
            try:
                bw = float(row.get('BodyweightKg') or 0)
            except ValueError:
                continue
            if bw < 40 or bw > 160:
                continue
            bucket = str(int(bw // 10) * 10)
            for lift, col in LIFTS.items():
                try:
                    w = float(row.get(col) or 0)
                except ValueError:
                    continue
                if w <= 0:
                    continue
                buckets.setdefault(lift, {}).setdefault(sex, {}).setdefault(bucket, []).append(w)
    out = {}
    for lift, by_sex in buckets.items():
        out[lift] = {}
        for sex, by_bw in by_sex.items():
            for bucket, vals in sorted(by_bw.items()):
                if len(vals) < 50:
                    continue
                vals.sort()
                out[lift].setdefault(sex, {})[bucket] = {
                    'n': len(vals),
                    'p50': round(vals[int(len(vals) * 0.5)], 1),
                    'p75': round(vals[int(len(vals) * 0.75)], 1),
                    'p90': round(vals[int(len(vals) * 0.9)], 1),
                }
    with open(dst, 'w') as f:
        json.dump(out, f, indent=1)
    total = sum(len(b) for s in out.values() for b in s.values())
    print(f'OK: {dst} ({total} Buckets, Lifts: {list(out)})')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
