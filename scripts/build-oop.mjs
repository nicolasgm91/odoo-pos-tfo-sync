/**
 * Build offline del prototipo OOP.
 *
 * Compila los módulos TypeScript de `src/` con tsc y concatena la salida en
 * orden de dependencia hacia un único `app.js` ejecutable con doble clic
 * (sin servidor, sin Node y sin módulos ES: `file://` bloquea los imports).
 *
 * Uso:  node scripts/build-oop.mjs
 * Requiere TypeScript en `../node_modules/typescript` o la ruta del repo
 * mvp-app-dates como fallback de desarrollo.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(here, '..');

/** Orden de concatenación = orden de dependencia del grafo de módulos. */
const MODULE_ORDER = [
  'constants.js',
  'domain.js',
  'logger.js',
  'repositories.js',
  'utils/format.js',
  'odoo.adapter.js',
  'kardex.service.js',
  'external-sales.service.js',
  'sync.engine.js',
  'dashboard.presenter.js',
  'app.js',
];

/** Localiza el compilador tsc (instalación local o repos de desarrollo). */
function findTsc() {
  const candidates = [
    join(projectRoot, 'node_modules', 'typescript', 'bin', 'tsc'),
    'C:/repos/mvp-app-dates/node_modules/typescript/bin/tsc',
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('No se encontró TypeScript. Instalalo con: npm install --save-dev typescript');
}

const tsc = findTsc();
const buildDir = join(projectRoot, 'build');
const outFile = join(projectRoot, 'app.js');

console.log('Compilando TypeScript…');
rmSync(buildDir, { recursive: true, force: true });
mkdirSync(buildDir, { recursive: true });

execFileSync(
  process.execPath,
  [
    tsc,
    '--module', 'es2020',
    '--target', 'es2020',
    '--lib', 'es2020,dom,dom.iterable',
    '--strict',
    '--outDir', buildDir,
    join(projectRoot, 'src', 'app.ts'),
  ],
  { stdio: 'inherit' },
);

console.log('Concatenando en orden de dependencia…');
const banner = `/* ============================================================================
 * MIDDLEWARE DE INTEGRACIÓN ODOO POS → APP TFO — versión OOP (TypeScript)
 * Compilado por scripts/build-oop.mjs desde src/. No editar a mano.
 * Arquitectura: repositorios en memoria + servicios + motor de sincronización,
 * espejando las capas feature-based del backend real (external-sales).
 * ========================================================================== */
`;

const chunks = MODULE_ORDER.map((file) => {
  const path = join(buildDir, file);
  if (!existsSync(path)) {
    throw new Error(`Falta el módulo compilado esperado: ${file}`);
  }
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => !/^import\s/m.test(line))
    .map((line) => line.replace(/^export\s/, ''))
    .join('\n');
});

writeFileSync(outFile, banner + chunks.join('\n'), 'utf8');
console.log(`Listo: ${outFile}`);
