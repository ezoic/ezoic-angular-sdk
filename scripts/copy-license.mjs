import { copyFileSync } from 'node:fs';

copyFileSync(
  new URL('../LICENSE', import.meta.url),
  new URL('../dist/angular-sdk/LICENSE', import.meta.url),
);
