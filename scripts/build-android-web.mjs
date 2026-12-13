import { spawnSync } from 'node:child_process';
import path from 'node:path';

const rootDir = process.cwd();
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const env = {
  ...process.env,
  VITE_BASE_PATH: './',
};

const result = spawnSync(npmCmd, ['run', 'build'], {
  cwd: rootDir,
  env,
  stdio: 'inherit',
  shell: isWin,
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log(`[CA Studio Android] Built relative web bundle in ${path.join(rootDir, 'dist')}`);
