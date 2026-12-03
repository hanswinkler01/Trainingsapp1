import { useState } from 'react';
import { useStore } from '../state/store';
import type { Equipment, Experience, Goal, Location, MuscleGroup, Profile } from '../domain/types';

const GOALS: { id: Goal; title: string; desc: string }[] = [
  { id: 'muscle', title: 'Muskeln aufbauen', desc: 'Gezielter Hypertrophie-Fokus mit passenden Satzzahlen.' },
  { id: 'fat_loss', title: 'Fett verlieren', desc: 'Höheres Volumen und mehr Wiederholungen für den Kalorienverbrauch.' },
  { id: 'general', title: 'Allgemeine Fitness', desc: 'Ausgewogener Mix aus Kraft, Ausdauer und Mobility.' },
];

const EXPERIENCES: { id: Experience; title: string; desc: string }[] = [
  { id: 'beginner', title: 'Einsteiger', desc: 'Weniger als 6 Monate regelmäßiges Training.' },
  { id: 'intermediate', title: 'Fortgeschritten', desc: '6 Monate bis 2 Jahre Erfahrung.' },
  { id: 'advanced', title: 'Erfahren', desc: 'Mehr als 2 Jahre strukturiertes Training.' },
];

const LOCATIONS: { id: Location; title: string; desc: string }[] = [
  { id: 'gym', title: 'Fitnessstudio', desc: 'Volles Equipment verfügbar.' },
  { id: 'home', title: 'Zuhause', desc: 'Nur Heim-Equipment.' },
  { id: 'both', title: 'Beides', desc: 'Studio und Zuhause.' },
];

const EQUIPMENT_OPTIONS: { id: Equipment; title: string }[] = [
  { id: 'bodyweight', title: 'Körpergewicht' },
  { id: 'dumbbells', title: 'Kurzhanteln' },
  { id: 'barbell', title: 'Langhantel' },
  { id: 'bench', title: 'Bank' },
  { id: 'cable', title: 'Kabelzug' },
  { id: 'machine', title: 'Maschinen' },
  { id: 'pullup_bar', title: 'Reckstange' },
];

const STEPS = ['Ziel', 'Erfahrung', 'Rhythmus', 'Zeit', 'Equipment', 'Schonung'] as const;

const PAIN_OPTIONS: { id: MuscleGroup; title: string }[] = [
  { id: 'shoulders', title: 'Schultern' },
  { id: 'back', title: 'Rücken' },
  { id: 'legs', title: 'Knie/Hüfte' },
  { id: 'chest', title: 'Brust' },
  { id: 'arms', title: 'Ellbogen/Arme' },
  { id: 'core', title: 'Bauch/Rumpf' },
];

export function Onboarding() {
  const { completeOnboarding } = useStore();
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [experience, setExperience] = useState<Experience | null>(null);
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [minutesPerSession, setMinutesPerSession] = useState(45);
  const [location, setLocation] = useState<Location | null>(null);
  const [equipment, setEquipment] = useState<Equipment[]>(['bodyweight']);
  const [painPoints, setPainPoints] = useState<MuscleGroup[]>([]);

  const canNext =
    (step === 0 && goal) ||
    (step === 1 && experience) ||
    (step === 2 && daysPerWeek >= 2) ||
    (step === 3 && minutesPerSession >= 20) ||
    (step === 4 && location && equipment.length > 0) ||
    step === 5;

  function finish() {
    if (!goal || !experience || !location) return;
    const profile: Profile = {
      goal,
      experience,
      daysPerWeek,
      minutesPerSession,
      location,
      equipment,
      painPoints,
      createdAt: new Date().toISOString(),
    };
    completeOnboarding(profile);
  }

  function toggleEquipment(id: Equipment) {
    setEquipment((prev) => (prev.includes(id) ? prev.filter((e) => e !== id) : [...prev, id]));
  }

  function togglePain(id: MuscleGroup) {
    setPainPoints((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-8">
      <p className="eyebrow mb-2">Personalisierter Plan</p>
      <h1 className="text-3xl font-bold mb-1">Erzähl uns von dir</h1>
      <p className="text-base-content/70 mb-6">
        Schritt {step + 1} von {STEPS.length} — {STEPS[step]}
      </p>

      <div className="card mb-6">
        {step === 0 && (
          <div className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">Was ist dein Ziel?</h2>
            {GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={goal === g.id}
                className={`option-card ${goal === g.id ? '[aria-pressed="true"]' : ''}`}
                onClick={() => setGoal(g.id)}
              >
                <span className="chip-dot" aria-hidden="true" />
                <span>
                  <span className="block font-semibold">{g.title}</span>
                  <span className="block text-sm text-base-content/70">{g.desc}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">Wie erfahren bist du?</h2>
            {EXPERIENCES.map((e) => (
              <button
                key={e.id}
                type="button"
                aria-pressed={experience === e.id}
                className={`option-card ${experience === e.id ? '[aria-pressed="true"]' : ''}`}
                onClick={() => setExperience(e.id)}
              >
                <span className="chip-dot" aria-hidden="true" />
                <span>
                  <span className="block font-semibold">{e.title}</span>
                  <span className="block text-sm text-base-content/70">{e.desc}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {step === 2 && (
          <div>
            <h2 className="text-xl font-semibold mb-1">Wie oft pro Woche?</h2>
            <p className="text-base-content/70 mb-4">Trainingstage pro Woche</p>
            <input
              type="range"
              min={2}
              max={6}
              value={daysPerWeek}
              className="field-3d w-full accent-primary"
              onChange={(ev) => setDaysPerWeek(Number(ev.target.value))}
              aria-label="Trainingstage pro Woche"
            />
            <p className="mt-3 font-mono text-2xl text-primary">{daysPerWeek}× pro Woche</p>
          </div>
        )}

        {step === 3 && (
          <div>
            <h2 className="text-xl font-semibold mb-1">Wie lange pro Einheit?</h2>
            <p className="text-base-content/70 mb-4">Verfügbare Zeit pro Training</p>
            <input
              type="range"
              min={20}
              max={90}
              step={5}
              value={minutesPerSession}
              className="field-3d w-full accent-primary"
              onChange={(ev) => setMinutesPerSession(Number(ev.target.value))}
              aria-label="Minuten pro Training"
            />
            <p className="mt-3 font-mono text-2xl text-primary">{minutesPerSession} Minuten</p>
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-xl font-semibold mb-2">Wo trainierst du?</h2>
              <div className="flex flex-wrap gap-2">
                {LOCATIONS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={location === l.id}
                    className={`chip-3d ${location === l.id ? '[aria-pressed="true"]' : ''}`}
                    onClick={() => setLocation(l.id)}
                  >
                    <span className="chip-dot" aria-hidden="true" />
                    {l.title}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h2 className="text-xl font-semibold mb-2">Welches Equipment?</h2>
              <div className="flex flex-wrap gap-2">
                {EQUIPMENT_OPTIONS.map((eq) => (
                  <button
                    key={eq.id}
                    type="button"
                    aria-pressed={equipment.includes(eq.id)}
                    className={`chip-3d ${equipment.includes(eq.id) ? '[aria-pressed="true"]' : ''}`}
                    onClick={() => toggleEquipment(eq.id)}
                  >
                    <span className="chip-dot" aria-hidden="true" />
                    {eq.title}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {step === 5 && (
          <div>
            <h2 className="text-xl font-semibold mb-1">Gibt es Stellen, die wir schonen sollen?</h2>
            <p className="text-base-content/70 mb-4">
              Optional: Übungen für betroffene Muskelgruppen werden aus deinem Plan entfernt.
            </p>
            <div className="flex flex-wrap gap-2">
              {PAIN_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={painPoints.includes(m.id)}
                  className={`chip-3d ${painPoints.includes(m.id) ? '[aria-pressed="true"]' : ''}`}
                  onClick={() => togglePain(m.id)}
                >
                  <span className="chip-dot" aria-hidden="true" />
                  {m.title}
                </button>
              ))}
            </div>
            {painPoints.length === 0 && (
              <p className="mt-3 text-sm text-base-content/60">Keine Auswahl = keine Einschränkungen.</p>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-between gap-3">
        <button
          type="button"
          className="btn-3d btn-3d--outline"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
        >
          Zurück
        </button>
        {step < STEPS.length - 1 ? (
          <button
            type="button"
            className="btn-3d"
            onClick={() => setStep((s) => s + 1)}
            disabled={!canNext}
          >
            Weiter
          </button>
        ) : (
          <button type="button" className="btn-3d" onClick={finish} disabled={!canNext}>
            Plan erstellen
          </button>
        )}
      </div>
    </div>
  );
}
