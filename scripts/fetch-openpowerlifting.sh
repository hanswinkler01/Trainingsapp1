#!/usr/bin/env bash
# Holt den OpenPowerlifting-Datensatz (public domain) und leitet Perzentil-Kurven ab.
# Ergebnis landet in public/opl-percentiles.json — wird von strength.ts geladen.
# Datenquelle: https://gitlab.com/openpowerlifting/opl-data (CSVs, public domain)
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data
curl -L -o data/opl.csv "https://raw.githubusercontent.com/teadur/openpowerlifting-dataset/main/openpowerlifting.csv" || \
  curl -L -o data/opl.csv "https://gitlab.com/openpowerlifting/opl-data/-/raw/master/meet-data/opl.csv"
python3 scripts/analyze_opl.py data/opl.csv public/opl-percentiles.json
