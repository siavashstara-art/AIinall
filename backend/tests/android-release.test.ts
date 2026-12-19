import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function readRepoFile(relPath: string): string {
  const fullPath = path.join(ROOT, relPath);
  assert.ok(fs.existsSync(fullPath), `Required file missing: ${relPath}`);
  return fs.readFileSync(fullPath, 'utf8');
}

test('all required Android release automation files exist', () => {
  const requiredFiles = [
    '.github/workflows/android-release.yml',
    'scripts/android-release-setup.sh',
    'scripts/android-release.sh',
    'scripts/validate-secrets.sh',
    'scripts/verify-signing.sh',
    'scripts/validate-env.mjs',
    'scripts/secret-inventory.json',
    '.env.example',
    '.env.production.example',
    '.gitignore',
    'capacitor.config.json',
    'android/gradlew',
    'android/gradle/wrapper/gradle-wrapper.jar',
    'android/gradle/wrapper/gradle-wrapper.properties',
    'android/build.gradle',
    'android/app/build.gradle',
    'android/variables.gradle',
    'android/version.properties',
    'android/app/src/main/AndroidManifest.xml',
  ];

  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Expected file to exist: ${rel}`);
  }
});

test('Capacitor config and Gradle build share consistent application ID and enforce release signing guard', () => {
  const capConfig = JSON.parse(readRepoFile('capacitor.config.json')) as {
    appId: string;
    appName: string;
    webDir: string;
    server?: { androidScheme?: string; cleartext?: boolean };
  };
  assert.equal(capConfig.appId, 'ai.aiinall.app');
  assert.equal(capConfig.webDir, 'dist');
  assert.equal(capConfig.server?.cleartext, false);

  const appGradle = readRepoFile('android/app/build.gradle');
  assert.match(appGradle, /applicationId\s+"ai\.aiinall\.app"/);
  assert.match(appGradle, /namespace\s+"ai\.aiinall\.app"/);
  assert.match(appGradle, /assembleRelease/);
  assert.match(appGradle, /bundleRelease/);
  assert.match(appGradle, /Release build blocked: production signing configuration is incomplete/);

  const manifest = readRepoFile('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.match(manifest, /android:supportsRtl="true"/);
});

test('GitHub Actions android-release.yml defines required triggers, JDK, SDK, signing, and artifact steps', () => {
  const workflow = readRepoFile('.github/workflows/android-release.yml');
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /push:\s*\n\s*branches:\s*\n\s*-\s*main/);
  assert.match(workflow, /pull_request:/);
  assert.match(workflow, /java-version:\s*"21"/);
  assert.match(workflow, /platforms;android-35/);
  assert.match(workflow, /validate-wrappers:\s*true/);
  assert.match(workflow, /assembleDebug/);
  assert.match(workflow, /assembleRelease/);
  assert.match(workflow, /bundleRelease/);
  assert.match(workflow, /verify-signing\.sh/);
  assert.match(workflow, /upload-artifact@/);
  assert.match(workflow, /ANDROID_KEYSTORE_BASE64/);
  assert.match(workflow, /ANDROID_KEYSTORE_PASSWORD/);
  assert.match(workflow, /ANDROID_KEY_ALIAS/);
  assert.match(workflow, /ANDROID_KEY_PASSWORD/);
  // Must not hard-fail when package-lock.json is absent
  assert.doesNotMatch(workflow, /cache:\s*"npm"/);
});

test('verify-signing.sh enforces v2 scheme, cross-artifact match, and rejects debug certificates', () => {
  const script = readRepoFile('scripts/verify-signing.sh');
  assert.match(script, /APK Signature Scheme v2/);
  assert.match(script, /jarsigner -verify -strict/);
  assert.match(script, /CN=Android Debug/);
  assert.match(script, /ANDROID_EXPECTED_CERT_SHA256/);
});

test('all shell scripts pass bash -n syntax check', () => {
  const scripts = [
    'scripts/android-release-setup.sh',
    'scripts/android-release.sh',
    'scripts/validate-secrets.sh',
    'scripts/verify-signing.sh',
  ];
  for (const rel of scripts) {
    execFileSync('bash', ['-n', path.join(ROOT, rel)], { stdio: 'pipe' });
  }
});

test('validate-env.mjs passes ci-build secret boundary checks', () => {
  const output = execFileSync(
    process.execPath,
    [path.join(ROOT, 'scripts/validate-env.mjs'), '--mode=ci-build'],
    { encoding: 'utf8' },
  );
  assert.match(output, /\[OK\] Environment & secret-boundary validation passed/);
});
