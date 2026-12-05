# ADR 001: Datenquellen für den adaptiven Algorithmus

**Status:** akzeptiert · **Datum:** 2026-12-03

## Kontext
Der Plan-Algorithmus (Split-Wahl, Volumen, Progression) braucht empirische Grundlagen
statt Bauchgefühl.

## Entscheidung
Heuristiken werden an folgenden öffentlichen Daten kalibriert:

| Quelle | Daten | Verwendung |
|---|---|---|
| SisuLift-Analyse (111.572 Sätze, 566 Lifters, anonymisiert) | Bench +4 % e1RM/8 Wo, Beine +7–10 %/8 Wo; kleinster Schritt 2,5 kg (Langhantel), 1–2 kg (Kurzhantel) | `progressionStepKg` in `src/domain/strength.ts` |
| OpenPowerlifting (public domain, gitlab.com/openpowerlifting/opl-data) | Kraftstandards nach Körpergewicht: Bench Beginner 0,5×KG, Squat 0,75×KG, Deadlift 1,0×KG | `strengthLevelFor` / `STRENGTH_STANDARDS` |
| Schoenfeld (2017) Meta-Analyse | 10–20 Sätze/Muskel/Woche | `weeklyVolumeFor` (10/16/20) |
| Epley-Formel | e1RM = kg × (1 + Wdh/30) | `epleyOneRepMax` |
| MCI-App: öffentliche Reviews (Apple-RSS) + FAQ | Pain Points (Verschiebbarkeit, Verletzungen), Tonnage-Definition | Features + Metriken |
| Eigene alte App (Training Tracker PWA) | localStorage-Verlauf des Nutzers | Legacy-Import |

## Konsequenzen
- Progression ist differenziert: Beine schneller, Kurzhantel feinere Schritte.
- Kraftlevel-Anzeige im Fortschritt (e1RM vs. Körpergewicht).
- Keine personenbezogenen Fremddaten — nur Aggregate/Standards.

## Erweiterung: selbstlernendes Modul (2026-12-04)
`src/domain/learning.ts` wertet den GESAMTEN Verlauf aus (nicht nur die letzte Session):
- Trend pro Übung via Least-Squares-Steigung des Leistungs-Scores (e1RM bzw. Wdh bei Körpergewicht)
- Klassifikation: improving / plateau / regressing / insufficient_data (ab 3 Sessions)
- Plateau → Variations-Übung derselben Muskelgruppe oder Deload (−10 %)
- Regression → Deload-Empfehlung
- Personalisierte Ziel-Wdh aus den Ø-Wdh der letzten 3 Sessions
Alle Schwellen sind in Tests dokumentiert; keine personenbezogenen Fremddaten nötig.

## Erweiterung: Live-Reactivity + Readiness-Autoregulation (2026-12-04)
- Satz-Reaktion: nextWeightSuggestion — alle Sätze Ziel-Wdh + RIR ≥ 2 → +2,5 kg, sonst Gewicht halten (RIR-Autoregulation nach Helms et al., PubMed 33312273)
- Pre-Workout-Check-in (Zeit 15–90 Min, Energie 1–5): Zeit ≤ 30 → nur max. 3 Grundübungen (compound), Energie ≤ 2 → −1 Satz/Übung — live in der Vorschau
- Ernährung: Mahlzeit sofort gegen Tagesziel verrechnet, Ring rot bei Überschreitung
