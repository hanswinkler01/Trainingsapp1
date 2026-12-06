// Die Übungsdatenbank liegt zentral in shared/exercises.ts (Server seedet daraus
// die SQLite-Tabelle `exercises`). Hier re-exportieren, damit bestehende
// Frontend-Imports (`from './exercises'`) unverändert bleiben.
export { EXERCISES } from '../../shared/exercises';
