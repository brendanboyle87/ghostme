import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

for (const directory of ['src', 'public', 'scripts', 'test', 'e2e']) {
  for (const file of readdirSync(directory)) {
    if (!/\.(?:m?js)$/.test(file)) continue;
    const result = spawnSync(process.execPath, ['--check', join(directory, file)], { stdio: 'inherit' });
    if (result.status !== 0) process.exit(1);
  }
}
