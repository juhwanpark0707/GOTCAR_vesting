import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Create a separate upload directory. Never overwrite a previous release.
// Include only project source and public verification evidence. Never include
// Git credentials/history, Sites identity, Vercel login state, or local envs.
const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const releases = path.resolve(source, '../release')
const destination = path.resolve(process.argv[2] || path.join(releases, 'gotcar-claim-portal'))
const relative = path.relative(releases, destination)
if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw Error('Release destination must be a new directory inside ../release.')
await mkdir(releases, { recursive: true })
await mkdir(destination) // EEXIST is intentional: preserve previous releases.
let copied = 0
async function copyTree(name) {
  for (const entry of await readdir(path.join(source, name), { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue
    if (entry.isSymbolicLink()) throw Error('Release source must not contain symlinks.')
    const child = path.join(name, entry.name)
    if (entry.isDirectory()) await copyTree(child)
    else { await mkdir(path.dirname(path.join(destination, child)), { recursive: true }); await copyFile(path.join(source, child), path.join(destination, child)); copied++ }
  }
}
for (const name of ['contract-tests', 'contracts', 'server', 'api', 'src', 'public', 'tests', 'e2e', 'scripts', 'artifacts/verification', '.github']) await copyTree(name)
for (const name of ['.gitignore', '.nvmrc', '.env.example', 'package.json', 'package-lock.json', 'index.html', 'tsconfig.json', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts', 'vercel.json', 'README.md', 'TEST-REPORT.md', 'VERCEL-DEPLOY.md']) {
  await copyFile(path.join(source, name), path.join(destination, name)); copied++
}
const manifest = JSON.parse(await readFile(path.join(destination, 'package.json'), 'utf8'))
await writeFile(path.join(destination, 'RELEASE.json'), JSON.stringify({ name: manifest.name, createdAt: new Date().toISOString(), sourceFiles: copied, target: 'Vercel / Vite / Node 24', rootDirectory: '.', excludes: ['.git', '.openai', '.vercel', 'node_modules', 'dist', 'local environment files'] }, null, 2) + '\n')
console.log(JSON.stringify({ destination, sourceFiles: copied, rootDirectory: '.', readyForAccountConnection: true }))
