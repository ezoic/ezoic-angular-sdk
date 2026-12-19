import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';

const require = createRequire(import.meta.url);
const TestExclude = require('test-exclude');
const walk = require('ignore-walk');
const cacache = require('cacache');
const pacote = require('pacote');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'angular-tooling-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('coverage includes source and dot files while excluding tests and dependencies', async (t) => {
  const root = await fixture(t);
  for (const folder of ['src', 'node_modules']) await mkdir(join(root, folder));
  for (const file of ['src/main.ts', 'src/.hidden.ts', 'src/main.spec.ts', 'node_modules/dep.ts']) {
    await writeFile(join(root, file), 'export const value = 1;');
  }
  const exclude = new TestExclude({
    cwd: root,
    extension: ['.ts'],
    include: ['src/**/*.{ts,js}'],
    exclude: ['**/*.spec.ts'],
  });
  const expected = ['src/.hidden.ts', 'src/main.ts'];
  assert.deepEqual(exclude.globSync().sort(), expected);
  assert.deepEqual((await exclude.glob()).sort(), expected);
});

test('package ignore rules keep explicit exceptions inside ignored folders', async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, 'lib'));
  await writeFile(join(root, '.npmignore'), 'lib/*\n!lib/keep.js\n');
  await writeFile(join(root, 'lib/keep.js'), 'keep');
  await writeFile(join(root, 'lib/drop.js'), 'drop');
  const files = await walk({ path: root, ignoreFiles: ['.npmignore'] });
  assert.ok(files.includes('lib/keep.js'));
  assert.ok(!files.includes('lib/drop.js'));
});

test('cache verification retains live entries and removes unindexed content', async (t) => {
  const root = await fixture(t);
  await cacache.put(root, 'live', 'kept');
  const orphan = await cacache.put(root, 'orphan', 'removed');
  await cacache.rm.entry(root, 'orphan');
  await cacache.verify(root);
  assert.equal((await cacache.get(root, 'live')).data.toString(), 'kept');
  assert.equal(await cacache.get.hasContent(root, orphan), false);
});

test('package packing and extraction preserve selected files', async (t) => {
  const root = await fixture(t);
  const source = join(root, 'source');
  const output = join(root, 'output');
  await mkdir(source);
  await writeFile(
    join(source, 'package.json'),
    JSON.stringify({ name: 'tooling-fixture', version: '1.0.0', files: ['index.js'] }),
  );
  await writeFile(join(source, 'index.js'), 'module.exports = 42;');
  await writeFile(join(source, 'private.txt'), 'not packed');
  const { stdout } = await promisify(execFile)('npm', ['pack', '--ignore-scripts', '--json'], {
    cwd: source,
  });
  const archive = join(source, JSON.parse(stdout)[0].filename);
  await pacote.extract(archive, output, { cache: join(root, 'cache'), ignoreScripts: true });
  assert.equal(await readFile(join(output, 'index.js'), 'utf8'), 'module.exports = 42;');
  await assert.rejects(readFile(join(output, 'private.txt')), { code: 'ENOENT' });
});
