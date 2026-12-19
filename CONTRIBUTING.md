# Contributing to @ezoic/angular-sdk

Thanks for your interest in improving the Ezoic SDK for Angular. This guide
covers the local setup and the checks that must pass before a change is merged.

## Prerequisites

- **Node.js 20.19+, 22.12+ or 24+** (CI runs on Node 20 and 22).
- **Angular 21** tooling (installed locally via `npm ci`).

## Setup

```bash
npm ci
```

## Dev loop

```bash
npm run build         # build the library to dist/angular-sdk (ng-packagr)
npm test              # run the Jest unit suite
npm run lint          # ESLint via ng lint (library only)
npm run format:check  # Prettier check across the repo
npm run build:demo    # build the examples/demo app against the local library
npm run start:demo    # serve the demo at http://localhost:4200
```

The demo app under `examples/demo` imports the library through the workspace
path mapping (`@ezoic/angular-sdk` → `dist/angular-sdk`), so **build the library
first** (`npm run build`) before building or serving the demo. The demo is
intentionally excluded from `ng lint` and Jest.

## Code style

- **Prettier** enforces formatting: `printWidth: 100`, `singleQuote: true`. Run
  `npm run format` before committing.
- **ESLint** (Angular ESLint) enforces lint rules on the library source.
- Prefer standalone components, `inject()`, signals, and
  `ChangeDetectionStrategy.OnPush`.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/), for example:

```
feat: add rewarded-ads content locker helper
fix: guard runtime reads during server-side rendering
docs: clarify zero-config location placements
```

## Pull requests

- CI (lint + test + build on Node 20 and 22) must be **green** before merge.
- Keep changes focused and include tests for new behavior and error paths.
- Update documentation when behavior changes.

## Packed consumer check

```bash
npm run pack:lib
npm run smoke:consumer -- dist/angular-sdk/ezoic-angular-sdk-1.1.0.tgz
# After publication:
npm run smoke:consumer -- @ezoic/angular-sdk@1.1.0
```

The check installs the exact tarball or registry version in a fresh OS temporary directory, with
no workspace path aliases, symlinks or reused dependencies. It compiles a standalone component
using the public API with Angular's strict template checks, imports the compiled consumer at
runtime and exercises the placeholder helpers. Router is not manually installed: npm must resolve
the SDK's required router peer. Temporary files are removed on success and failure.

Angular 21 is the supported consumer major. The package is built with Angular 21; Angular requires
consumer Angular versions to be at least the version used to build the library. Angular 20 is not
supported, and Angular 22 is not claimed without a separate compatibility check. Pass an exact
Angular 21 version as a second argument to check a particular supported release. Exact-version
checks constrain the indirect router and platform-browser versions to that same release; the default
check leaves npm to resolve them freely.

## Publishing

Publishing to npm is a **maintainer-only** step. Version 1.1.0 is prepared; registry publication
and verification remain pending. Never publish the private workspace root or a placeholder package.

### First publication

An authorized npm owner must publish the real validated artifact. Complete CI on the exact release
commit, then use a clean checkout of that commit with the supported Node version:

```bash
npm ci
npm run format:check
npm run lint
npm test -- --runInBand
npm run pack:lib
npm run smoke:consumer -- dist/angular-sdk/ezoic-angular-sdk-1.1.0.tgz
# Requires an already-authorized npm identity with @ezoic package publishing rights:
npm publish ./dist/angular-sdk/ezoic-angular-sdk-1.1.0.tgz --access public
npm run smoke:consumer -- @ezoic/angular-sdk@1.1.0
```

Use the same tested tarball for publication. Do not rebuild or repack between testing and publishing.
Keep its hash and raw check outputs with the release record. Local first publication does not
claim GitHub Actions provenance. If npm owner authorization is unavailable, stop before publishing;
do not create a fake bootstrap version or collect credentials in the repository.

### Later releases with Trusted Publishing

Configure [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers) after the real first
publication. The exact GitHub identity is owner `ezoic`, repository `ezoic-angular-sdk`, workflow
filename `publish.yml`, environment `release`. Select **Allow npm publish** in the npm Trusted
Publisher settings: this workflow uses direct publication, not staged publication. Create the
GitHub `release` environment and configure any required reviewers before dispatch.

For each later release, update the workspace and library package versions, lockfile,
`EZOIC_SDK_VERSION`, changelog and README status. Merge validated changes to `master`, then manually
dispatch **Publish to npm** from that branch. Tags and pushes do not publish. The workflow performs
a fresh install, formatting, lint, tests and production build; packs and retains the actual tarball;
runs the clean consumer check; publishes that same tarball with provenance; and checks a fresh
registry install of the exact version. It uses no long-lived npm token.

An already-published version fails publication; choose a new release version rather than skipping
checks. If post-publish verification fails, inspect the failure and fix forward with a new version.
Do not rerun publication of an immutable version. Verify the exact registry version before claiming
publication. A GitHub release alone does not publish to npm.
