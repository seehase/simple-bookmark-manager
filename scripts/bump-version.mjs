#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const bumpType = process.argv[2];
if (!['patch', 'minor', 'major'].includes(bumpType)) {
  console.error('Usage: node scripts/bump-version.mjs <patch|minor|major>');
  process.exit(1);
}

const packagePaths = [
  path.join(rootDir, 'package.json'),
  path.join(rootDir, 'shared', 'package.json'),
  path.join(rootDir, 'server', 'package.json'),
  path.join(rootDir, 'client', 'package.json'),
];

const rootPkg = JSON.parse(fs.readFileSync(packagePaths[0], 'utf-8'));
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(rootPkg.version);
if (!match) {
  console.error(`Invalid SemVer version in package.json: ${rootPkg.version}`);
  process.exit(1);
}

let [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])];
if (bumpType === 'major') {
  major += 1;
  minor = 0;
  patch = 0;
} else if (bumpType === 'minor') {
  minor += 1;
  patch = 0;
} else {
  patch += 1;
}

const nextVersion = `${major}.${minor}.${patch}`;

for (const pkgPath of packagePaths) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  pkg.version = nextVersion;
  if (pkg.dependencies && pkg.dependencies['@sbm/shared']) {
    pkg.dependencies['@sbm/shared'] = nextVersion;
  }
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf-8');
}

console.log(`Bumped SBM version: ${rootPkg.version} -> ${nextVersion}`);
