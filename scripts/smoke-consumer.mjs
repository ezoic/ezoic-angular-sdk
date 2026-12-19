import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const [input, angular = '21'] = process.argv.slice(2);
if (
  !input ||
  (!input.endsWith('.tgz') && !/^@ezoic\/angular-sdk@\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(input)) ||
  !/^\d+(?:\.\d+\.\d+)?$/.test(angular)
) {
  throw new Error(
    'Usage: npm run smoke:consumer -- <tarball.tgz|@ezoic/angular-sdk@exact-version> [angular-major-or-exact-version]',
  );
}
const spec = input.endsWith('.tgz') ? resolve(input) : input;
const directory = mkdtempSync(join(tmpdir(), 'ezoic-angular-consumer-'));
console.log(`Clean consumer: ${directory}; package: ${spec}; Angular: ${angular}`);
function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: directory,
    stdio: 'inherit',
    env: { ...process.env, NODE_PATH: '' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed (${result.signal ?? result.status})`);
  }
}
try {
  writeFileSync(
    join(directory, 'package.json'),
    JSON.stringify({
      name: 'ezoic-clean-consumer',
      version: '1.0.0',
      private: true,
      type: 'module',
      // npm otherwise picks the newest router, whose peers require matching Angular patches.
      ...(angular.includes('.')
        ? { overrides: { '@angular/router': angular, '@angular/platform-browser': angular } }
        : {}),
    }),
  );
  // Router must arrive through the SDK peer dependency, never the test fixture.
  run('npm', [
    'install',
    '--no-audit',
    '--no-fund',
    '--ignore-scripts',
    '--strict-peer-deps',
    '--legacy-peer-deps=false',
    '--registry=https://registry.npmjs.org',
    spec,
    `@angular/core@${angular}`,
    `@angular/common@${angular}`,
    `@angular/compiler@${angular}`,
    `@angular/compiler-cli@${angular}`,
    'typescript@~5.9.2',
  ]);
  run('npm', ['ls', '@ezoic/angular-sdk', '@angular/core', '@angular/router']);
  const manifest = JSON.parse(
    readFileSync(join(directory, 'node_modules/@ezoic/angular-sdk/package.json'), 'utf8'),
  );
  if (!input.endsWith('.tgz') && input !== `@ezoic/angular-sdk@${manifest.version}`) {
    throw new Error(`Installed unexpected version: ${manifest.version}`);
  }
  writeFileSync(
    join(directory, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'ES2022',
        moduleResolution: 'bundler',
        strict: true,
        skipLibCheck: false,
        experimentalDecorators: true,
        outDir: 'out',
        lib: ['ES2022', 'DOM'],
      },
      angularCompilerOptions: { strictTemplates: true },
      files: ['consumer.ts'],
    }),
  );
  writeFileSync(
    join(directory, 'consumer.ts'),
    `import { Component, type ApplicationConfig } from '@angular/core';
import {
  EzoicAdComponent, EzoicVideoComponent, EzoicVideoEmbedComponent,
  EzoicService, EzoicConsentService, EzoicRewardedService,
  provideEzoic, withRouterRefresh, withRewardedAds,
  type EzoicOptions, type EzoicConfig, type EzoicPlaceholder,
} from '@ezoic/angular-sdk';

const options: EzoicOptions = { cmp: false, analytics: false };
export const config: ApplicationConfig = {
  providers: [provideEzoic(options, withRouterRefresh(), withRewardedAds())],
};
export const runtimeConfig: EzoicConfig = { disableVideo: false };
export const placement: EzoicPlaceholder = { id: 101, sizes: ['300x250'] };
export const services = [EzoicService, EzoicConsentService, EzoicRewardedService];
@Component({
  selector: 'consumer-app',
  imports: [EzoicAdComponent, EzoicVideoComponent, EzoicVideoEmbedComponent],
  template: \`
    <ezoic-ad [id]="101" [sizes]="['300x250']" />
    <ezoic-video divId="consumer-video" />
    <ezoic-video-embed videoId="consumer-video-id" />
  \`,
})
export class ConsumerApp {}
`,
  );
  run(process.execPath, [
    'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js',
    '-p',
    'tsconfig.json',
  ]);
  writeFileSync(
    join(directory, 'runtime.mjs'),
    `import '@angular/compiler';
import assert from 'node:assert/strict';
import {
  EZOIC_SDK_VERSION, placeholderElementId, isValidPlaceholderId,
  provideEzoic, withRouterRefresh, withRewardedAds,
} from '@ezoic/angular-sdk';
import { ConsumerApp, services } from './out/consumer.js';
assert.equal(EZOIC_SDK_VERSION, ${JSON.stringify(manifest.version)});
assert.equal(placeholderElementId(101), 'ezoic-pub-ad-placeholder-101');
assert.equal(isValidPlaceholderId(999), true);
assert.equal(isValidPlaceholderId(0), false);
assert.throws(() => placeholderElementId(0), RangeError);
assert.equal(withRouterRefresh().kind, 'router-refresh');
assert.equal(withRewardedAds().kind, 'rewarded-ads');
assert.ok(provideEzoic());
assert.ok(ConsumerApp);
assert.ok(services.every(service => typeof service === 'function'));
console.log('Public API compiled; runtime imports and placeholder contracts passed.');
`,
  );
  run(process.execPath, ['runtime.mjs']);
  console.log(`PASS @ezoic/angular-sdk@${manifest.version} on Angular ${angular}`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
