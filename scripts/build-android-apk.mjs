import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'mvp', 'android');
const isWin = process.platform === 'win32';
const gradlew = isWin ? 'gradlew.bat' : './gradlew';

if (!fs.existsSync(path.join(androidDir, gradlew))) {
  console.error(`[CA Studio Android] Gradle wrapper not found in ${androidDir}. Run "npx cap add android" first.`);
  process.exit(1);
}

const result = spawnSync(gradlew, ['assembleDebug'], {
  cwd: androidDir,
  env: process.env,
  stdio: 'inherit',
  shell: isWin,
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const apkPath = path.join(
  androidDir,
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk',
);
if (fs.existsSync(apkPath)) {
  const stats = fs.statSync(apkPath);
  const mb = (stats.size / (1024 * 1024)).toFixed(2);
  console.log(`[CA Studio Android] Debug APK ready: ${apkPath} (${mb} MB)`);
}
