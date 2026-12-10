#!/usr/bin/env bash
# Holt den OpenPowerlifting-Datensatz (public domain, CC0) und leitet Perzentil-Kurven ab.
# Ergebnis landet in public/opl-percentiles.json — wird von der App geladen (Dashboard Kraftlevel).
#
# Quelle: konsolidierte Spiegel-CSV auf Hugging Face (openpowerlifting.zip, ~168 MB,
# eine Zeile pro Lifter mit Best3Squat/Bench/Deadlift). Die alten URLs (gitlab raw /
# teadur GitHub) liefern 404 — siehe Commit-Historie.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p data
curl -sL --max-time 300 -o data/openpowerlifting.zip \
  "https://huggingface.co/datasets/thonadyew/openpowerlifting.csv/resolve/main/openpowerlifting.zip"
cd data && unzip -o -q openpowerlifting.zip && cd ..
python3 scripts/analyze_opl.py data/openpowerlifting.csv public/opl-percentiles.json
