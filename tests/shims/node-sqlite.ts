/**
 * Test-Shim für node:sqlite: Vite 5 kennt das eingebaute Modul noch nicht und
 * kann `import 'node:sqlite'` nicht auflösen. Über createRequire reichen wir es
 * nativ an Node durch (nur in Tests/Dev relevant — der Produktiv-Build bündelt
 * nur src/ und importiert node:sqlite nie).
 */
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const mod = req('node:sqlite') as typeof import('node:sqlite');

export const DatabaseSync = mod.DatabaseSync;
export const StatementSync = mod.StatementSync;
export default mod;
