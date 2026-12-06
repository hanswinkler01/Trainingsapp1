/**
 * scripts/fetch-exercise-details.mjs — holt Übungs-Anleitungen aus der deutschen Wikipedia
 * und schreibt sie als Seed-Datei nach server/exerciseDetails.data.js.
 *
 * Quelle: de.wikipedia.org (Lizenz CC BY-SA 4.0) — Quelle + Lizenz werden pro Eintrag in
 * exercise_details gespeichert. Zur Laufzeit verlässt nichts den Server: Die Daten werden
 * einmalig hier erzeugt und beim DB-Seed lokal eingespielt.
 *
 * Aufruf:  node scripts/fetch-exercise-details.mjs
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXERCISES_SEED } from '../server/seedExercises.js';

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(SCRIPTS_DIR, '../server/exerciseDetails.data.js');

const MUSCLE_LABELS = { chest: 'Brust', back: 'Rücken', legs: 'Beine', shoulders: 'Schultern', arms: 'Arme', core: 'Rumpf/Core' };

/** Feste Zuordnung Übung -> deutscher Wikipedia-Artikel (geprüft via API). null = kein Artikel -> Fallback auf cue. */
const WIKI_MAP = {
  barbell_bench: 'Bankdrücken',
  dumbbell_bench: 'Bankdrücken',
  incline_dumbbell_press: 'Bankdrücken',
  pushup: 'Liegestütz',
  close_grip_pushup: 'Liegestütz',
  cable_fly: 'Butterfly',
  machine_chest_press: 'Bankdrücken',
  deadlift: 'Kreuzheben',
  romanian_deadlift: 'Kreuzheben',
  barbell_row: 'Vorgebeugtes Rudern',
  dumbbell_row: 'Vorgebeugtes Rudern',
  cable_row: 'Vorgebeugtes Rudern',
  pullup: 'Klimmzug',
  lat_pulldown: 'Latzug',
  face_pull: null,
  barbell_squat: 'Kniebeuge',
  goblet_squat: 'Kniebeuge',
  leg_press: 'Beinpresse',
  lunge: 'Ausfallschritt',
  leg_curl: 'Beinbeuger',
  leg_extension: null,
  calf_raise: 'Wadenheben',
  barbell_overhead_press: 'Überkopfdrücken',
  dumbbell_shoulder_press: 'Schulterdrücken',
  arnold_press: 'Schulterdrücken',
  lateral_raise: 'Seitheben',
  rear_delt_fly: 'Seitheben',
  barbell_curl: 'Armbeuger',
  dumbbell_curl: 'Armbeuger',
  hammer_curl: 'Armbeuger',
  triceps_pushdown: null,
  overhead_triceps_extension: null,
  skull_crusher: null,
  dips: 'Barrenstütz',
  plank: 'Unterarmstütz',
  crunch: 'Crunches',
  cable_crunch: 'Crunches',
  hanging_leg_raise: null,
  russian_twist: null,
  ab_wheel_rollout: null,
};

const API = 'https://de.wikipedia.org/w/api.php';

async function getJson(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': 'traningsapp-seed/1.0 (local dev tool)' } });
    if (res.ok) return res.json();
    if (res.status === 429 && i < tries - 1) {
      const wait = 4000 * (i + 1);
      console.log(`  429 — warte ${wait} ms`);
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    throw new Error(`HTTP ${res.status} für ${url}`);
  }
  throw new Error(`HTTP 429 dauerhaft für ${url}`);
}

/** Wikitext -> Plaintext; Überschriften bleiben als '## Titel'-Zeilen erhalten. */
function wikitextToText(wt) {
  let t = wt;
  for (let i = 0; i < 6; i++) t = t.replace(/\{\{[^{}]*\}\}/g, '');
  t = t.replace(/\{\{[\s\S]*?\}\}/g, '');
  t = t.replace(/<ref[^>]*\/>/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '');
  t = t.replace(/\[\[(Datei|Bild|File|Image|Kategorie|Category|Quelle):[^\]]*\]\]/gi, '');
  t = t.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, (_m, _a, b) => b);
  t = t.replace(/<[^>]+>/g, '');
  t = t.replace(/''+/g, ''); // Fett/Kursiv-Marker
  t = t.replace(/^(={2,6})\s*(.+?)\s*\1\s*$/gm, (_m, _eq, title) => `## ${title}`);
  t = t
    .split('\n')
    .map((l) => l.replace(/^[#*+:;\s]+/, '').trim())
    .join('\n');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

/** Einmal alle Artikel (Wikitext -> Plaintext) gebündelt laden. */
async function getExtracts(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 15) {
    const batch = titles.slice(i, i + 15);
    const url = `${API}?action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(batch.join('|'))}&format=json`;
    const d = await getJson(url);
    for (const p of Object.values(d.query?.pages ?? {})) {
      const wt = p.revisions?.[0]?.slots?.main?.['*'];
      if (p.title && typeof wt === 'string') out[p.title] = wikitextToText(wt);
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return out;
}

/** Aus dem Artikel-Plaintext Lead + Abschnitt "Ausführung/Technik/…" + "Häufige Fehler" extrahieren. */
function parseArticle(text) {
  const lines = text.split('\n');
  const heads = [];
  lines.forEach((l, i) => {
    const m = /^(#{2,6})\s*(.+?)\s*$/.exec(l);
    if (m) heads.push({ level: m[1].length, title: m[2], line: i });
  });
  const section = (re) => {
    const h = heads.find((x) => re.test(x.title));
    if (!h) return '';
    const end = heads.find((x) => x.line > h.line && x.level <= h.level)?.line ?? lines.length;
    return lines.slice(h.line + 1, end).map((l) => l.trim()).filter(Boolean).join('\n').trim();
  };
  const lead = lines.slice(0, heads[0]?.line ?? lines.length).map((l) => l.trim()).filter(Boolean).join('\n').trim();
  return {
    lead,
    exec: section(/ausführung|technik|ablauf|durchführung|varianten/i),
    errors: section(/häufige fehler|fehler|auffälligkeiten|nicht tun/i),
  };
}

async function main() {
  const titles = [...new Set(Object.values(WIKI_MAP).filter(Boolean))];
  console.log(`${titles.length} Artikel gebündelt laden…`);
  const extracts = await getExtracts(titles);
  console.log(`${Object.keys(extracts).length} Artikel empfangen.`);

  const out = [];
  for (const ex of EXERCISES_SEED) {
    const muscle = MUSCLE_LABELS[ex.muscle_group] ?? ex.muscle_group;
    const title = WIKI_MAP[ex.id];
    const text = title ? extracts[title] : undefined;
    if (!title || !text) {
      out.push({
        exercise_id: ex.id,
        muscle_primary: muscle,
        howto: `${ex.name} — Ausführung: ${ex.cue}`,
        tips: ex.cue,
        source: 'seed (kein Wikipedia-Artikel)',
        license: '',
      });
      console.log(`FB  ${ex.id} (kein Artikel) -> cue`);
      continue;
    }
    const { lead, exec, errors } = parseArticle(text);
    const howto = [lead, exec].filter(Boolean).join('\n\n').slice(0, 2500);
    const tips = [ex.cue, errors].filter(Boolean).join('\n').slice(0, 1200);
    out.push({
      exercise_id: ex.id,
      muscle_primary: muscle,
      howto,
      tips,
      source: `https://de.wikipedia.org/wiki/${encodeURIComponent(title)}`,
      license: 'CC BY-SA 4.0 (de.wikipedia.org)',
    });
    console.log(`OK  ${ex.id} -> ${title} (howto ${howto.length} chars, exec ${exec.length})`);
  }
  const file = `// server/exerciseDetails.data.js — GENERIERTER Seed (scripts/fetch-exercise-details.mjs; Quelle: de.wikipedia.org, CC BY-SA 4.0).
// Nicht von Hand editieren — zum Aktualisieren das Skript neu laufen lassen.
export const EXERCISE_DETAILS_SEED = ${JSON.stringify(out, null, 2)};\n`;
  writeFileSync(OUT_FILE, file);
  console.log(`\n${out.length} Einträge nach ${OUT_FILE} geschrieben.`);
}

main();
