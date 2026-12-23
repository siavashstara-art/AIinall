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

test('secret-inventory.json v2, secrets-audit.yml, and mobile bootstrap enforce safe automation', () => {
  const inventory = JSON.parse(readRepoFile('scripts/secret-inventory.json')) as {
    schemaVersion: number;
    variables: Array<{ name: string; category: string; autoGeneratable: boolean }>;
  };
  assert.equal(inventory.schemaVersion, 2);
  const byName = new Map(inventory.variables.map((v) => [v.name, v]));

  // App-owned cryptographic secrets must be auto-generatable
  for (const name of [
    'SESSION_SECRET',
    'POSTGRES_PASSWORD',
    'OPENROUTER_BYOK_ENCRYPTION_SECRET',
    'TELEGRAM_WEBHOOK_SECRET',
    'ZARINPAL_WEBHOOK_SECRET',
  ]) {
    assert.equal(byName.get(name)?.autoGeneratable, true, `${name} should be autoGeneratable`);
  }

  // Third-party API keys must never be auto-fabricated
  for (const name of [
    'GEMINI_API_KEY',
    'OPENROUTER_API_KEY',
    'NABEGHE_API_KEY',
    'IRANIAN_MEDIA_API_KEY',
    'TELEGRAM_BOT_TOKEN',
    'ZARINPAL_MERCHANT_ID',
  ]) {
    assert.equal(byName.get(name)?.autoGeneratable, false, `${name} must not be autoGeneratable`);
  }

  const auditWorkflow = readRepoFile('.github/workflows/secrets-audit.yml');
  assert.match(auditWorkflow, /workflow_dispatch:/);
  assert.match(auditWorkflow, /validate-env\.mjs --mode=ci-build/);

  const releaseWorkflow = readRepoFile('.github/workflows/android-release.yml');
  assert.match(releaseWorkflow, /build_mode:/);
  assert.match(releaseWorkflow, /npm run openrouter:test/);
  assert.match(releaseWorkflow, /npm run advisor:test/);
  assert.match(releaseWorkflow, /npm run consolidated:test/);

  const setupScript = readRepoFile('scripts/android-release-setup.sh');
  assert.match(setupScript, /--interactive-keys/);
  assert.match(setupScript, /--auto-secrets-only/);
  assert.match(setupScript, /OPENROUTER_BYOK_ENCRYPTION_SECRET/);
  assert.match(setupScript, /TELEGRAM_WEBHOOK_SECRET/);
  assert.match(setupScript, /ZARINPAL_WEBHOOK_SECRET/);
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/MOBILE_RELEASE_AUTOMATION_FA.md')));
});

test('bootstrap-release-secrets.yml and hardened android-release.yml enforce zero-leak mobile automation', () => {
  const bootstrap = readRepoFile('.github/workflows/bootstrap-release-secrets.yml');
  assert.match(bootstrap, /workflow_dispatch:/);
  assert.match(bootstrap, /node-version:\s*"24\.12\.0"/);
  assert.match(bootstrap, /BOOTSTRAP_ADMIN_TOKEN/);
  assert.match(bootstrap, /keytool -genkeypair/);
  assert.match(bootstrap, /ANDROID_KEYSTORE_BASE64/);
  assert.match(bootstrap, /ANDROID_EXPECTED_CERT_SHA256/);
  assert.match(bootstrap, /OPENROUTER_BYOK_ENCRYPTION_SECRET/);
  assert.match(bootstrap, /shred -u -z -n 3/);
  // Must never upload keystores or secrets as workflow artifacts
  assert.doesNotMatch(bootstrap, /upload-artifact@/);

  const releaseWorkflow = readRepoFile('.github/workflows/android-release.yml');
  assert.match(releaseWorkflow, /node-version:\s*"24\.12\.0"/);
  assert.match(releaseWorkflow, /npm run security:test/);
  assert.match(releaseWorkflow, /npm run network:test/);
  assert.match(releaseWorkflow, /validate-env\.mjs --mode=android-release/);
  assert.match(releaseWorkflow, /keytool -list -keystore/);
  assert.match(releaseWorkflow, /PIPESTATUS\[1\]/);
  assert.match(releaseWorkflow, /bash scripts\/verify-signing\.sh/);
  assert.match(releaseWorkflow, /gh release view "\$TAG_NAME"/);

  const auditWorkflow = readRepoFile('.github/workflows/secrets-audit.yml');
  assert.match(auditWorkflow, /SET_BOOTSTRAP_ADMIN_TOKEN/);
});
