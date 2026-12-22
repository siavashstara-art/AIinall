#!/usr/bin/env node
/**
 * AIinALL Environment & Secret Boundary Validator
 *
 * Modes:
 *   --mode=ci-build         Validates templates, secret inventory schema, .gitignore protections,
 *                           and ensures zero private secrets leak into VITE_*.
 *   --mode=android-release  Validates all required Android release signing variables are present (never prints values).
 *   --mode=backend-prod     Validates all required backend production variables are present & meet minimum security rules.
 *   --mode=all              Runs ci-build + android-release + backend-prod checks.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PRIVATE_KEY_PATTERNS = [
  /SECRET/i,
  /PASSWORD/i,
  /KEYSTORE/i,
  /PRIVATE_KEY/i,
  /DATABASE_URL/i,
  /GEMINI_API_KEY/i,
  /API_KEY/i,
  /CLIENT_SECRET/i,
  /TOKEN/i,
  /MERCHANT_ID/i,
];

const REAL_SECRET_LITERAL_PATTERNS = [
  /AIza[0-9A-Za-z\-_]{30,}/,
  /sk-[0-9A-Za-z]{20,}/,
  /sk-or-v1-[0-9A-Za-z]{20,}/,
  /ghp_[0-9A-Za-z]{30,}/,
  /gho_[0-9A-Za-z]{30,}/,
  /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf8');
  const entries = new Map();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    const value = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    entries.set(key, value);
  }
  return { content, entries };
}

function walkFiles(dir, exts, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, results);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function validateSecretInventory(inventoryPath, errors) {
  if (!fs.existsSync(inventoryPath)) {
    errors.push('Missing scripts/secret-inventory.json');
    return null;
  }
  let inventory;
  try {
    inventory = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));
  } catch (err) {
    errors.push(`Invalid JSON in scripts/secret-inventory.json: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
  if (!Array.isArray(inventory.variables) || inventory.variables.length === 0) {
    errors.push('scripts/secret-inventory.json must define a non-empty "variables" array');
    return null;
  }
  const seen = new Set();
  const privateCategories = new Set(['android_signing', 'backend_private', 'third_party_api']);
  for (const entry of inventory.variables) {
    if (!entry || typeof entry.name !== 'string' || !/^[A-Z0-9_]+$/.test(entry.name)) {
      errors.push(`Invalid variable entry name in secret-inventory.json: ${String(entry?.name)}`);
      continue;
    }
    if (seen.has(entry.name)) {
      errors.push(`Duplicate variable name in secret-inventory.json: ${entry.name}`);
    }
    seen.add(entry.name);
    if (entry.name.startsWith('VITE_') && privateCategories.has(entry.category)) {
      errors.push(`Inventory boundary violation: private variable ${entry.name} cannot use VITE_ prefix`);
    }
    if (entry.category === 'third_party_api' && entry.autoGeneratable === true) {
      errors.push(`Security rule violation: third_party_api credential ${entry.name} must never be autoGeneratable`);
    }
  }
  return inventory;
}

function main() {
  const modeArg = process.argv.find((a) => a.startsWith('--mode='));
  const mode = modeArg ? modeArg.slice('--mode='.length) : 'ci-build';
  const validModes = new Set(['ci-build', 'android-release', 'backend-prod', 'all']);
  if (!validModes.has(mode)) {
    console.error(`ERROR: Unsupported --mode=${mode}. Expected one of: ci-build, android-release, backend-prod, all`);
    process.exit(1);
  }

  const errors = [];
  const warnings = [];

  // 1. Validate inventory file exists and satisfies security rules
  const inventoryPath = path.join(ROOT, 'scripts', 'secret-inventory.json');
  const inventory = validateSecretInventory(inventoryPath, errors);

  // 2. Validate .env.example and .env.production.example exist and contain no real secrets
  const templateKeys = new Set();
  for (const templateName of ['.env.example', '.env.production.example']) {
    const fullPath = path.join(ROOT, templateName);
    const parsed = parseEnvFile(fullPath);
    if (!parsed) {
      errors.push(`Missing required environment template: ${templateName}`);
      continue;
    }

    for (const pattern of REAL_SECRET_LITERAL_PATTERNS) {
      if (pattern.test(parsed.content)) {
        errors.push(`Potential real credential literal detected in ${templateName}`);
      }
    }

    for (const [key] of parsed.entries) {
      templateKeys.add(key);
      if (key.startsWith('VITE_') && PRIVATE_KEY_PATTERNS.some((re) => re.test(key))) {
        errors.push(`Private secret variable must NOT use VITE_ prefix in ${templateName}: ${key}`);
      }
    }
  }

  // Ensure every inventoried variable is documented in templates
  if (inventory && templateKeys.size > 0) {
    for (const entry of inventory.variables) {
      if (!templateKeys.has(entry.name)) {
        errors.push(`Variable ${entry.name} from secret-inventory.json is missing from .env.example / .env.production.example`);
      }
    }
  }

  // 3. Verify runtime env has no private secrets exposed via VITE_*
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('VITE_') && PRIVATE_KEY_PATTERNS.some((re) => re.test(key))) {
      errors.push(`Environment boundary violation: private variable prefixed with VITE_: ${key}`);
    }
  }

  // 4. Scan frontend src/ for disallowed VITE_ secret references
  const frontendFiles = walkFiles(path.join(ROOT, 'src'), ['.ts', '.tsx', '.js', '.jsx']);
  const viteRefRegex = /import\.meta\.env\.(VITE_[A-Z0-9_]+)/g;
  for (const file of frontendFiles) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(viteRefRegex)) {
      const varName = match[1];
      if (varName && PRIVATE_KEY_PATTERNS.some((re) => re.test(varName))) {
        errors.push(`Frontend file ${path.relative(ROOT, file)} references disallowed private VITE variable: ${varName}`);
      }
    }
  }

  // 5. Verify .gitignore protects signing & secret files
  const gitignorePath = path.join(ROOT, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    errors.push('Missing root .gitignore');
  } else {
    const gi = fs.readFileSync(gitignorePath, 'utf8');
    const requiredIgnores = ['*.jks', '*.keystore', 'keystore.properties', '.env', 'android/local.properties'];
    for (const pattern of requiredIgnores) {
      if (!gi.includes(pattern)) {
        errors.push(`Root .gitignore is missing required secret protection entry: ${pattern}`);
      }
    }
  }

  // 6. Ensure no keystore or populated .env is accidentally tracked/present inside android/
  const dangerousFiles = [
    path.join(ROOT, 'android', 'keystore.properties'),
    path.join(ROOT, 'android', 'app', 'release.keystore'),
  ];
  if (mode === 'ci-build') {
    for (const f of dangerousFiles) {
      if (fs.existsSync(f)) {
        warnings.push(`Local signing file exists on disk (must remain gitignored): ${path.relative(ROOT, f)}`);
      }
    }
  }

  // 7. Android release signing variable validation (names only, zero value printing)
  if (mode === 'android-release' || mode === 'all') {
    const hasKeystoreFile = Boolean(process.env.ANDROID_KEYSTORE_PATH && fs.existsSync(process.env.ANDROID_KEYSTORE_PATH));
    const hasKeystoreB64 = Boolean(process.env.ANDROID_KEYSTORE_BASE64 && process.env.ANDROID_KEYSTORE_BASE64.trim().length > 0);
    if (!hasKeystoreFile && !hasKeystoreB64) {
      errors.push('Missing required Android signing credential: ANDROID_KEYSTORE_BASE64 (or existing ANDROID_KEYSTORE_PATH)');
    }
    for (const reqKey of ['ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
      if (!process.env[reqKey] || process.env[reqKey].trim().length === 0) {
        errors.push(`Missing required Android signing credential: ${reqKey}`);
      }
    }
  }

  // 8. Backend production variable validation (names only, zero value printing)
  if (mode === 'backend-prod' || mode === 'all') {
    const requiredProd = ['DATABASE_URL', 'SESSION_SECRET', 'CORS_ALLOWED_ORIGINS'];
    for (const reqKey of requiredProd) {
      if (!process.env[reqKey] || process.env[reqKey].trim().length === 0) {
        errors.push(`Missing required production backend variable: ${reqKey}`);
      }
    }
    if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length < 32) {
      errors.push('SESSION_SECRET must be at least 32 characters in production.');
    }
    if (process.env.CORS_ALLOWED_ORIGINS && process.env.CORS_ALLOWED_ORIGINS.split(',').some((o) => o.trim() === '*')) {
      errors.push('CORS_ALLOWED_ORIGINS must not contain wildcard "*" in production.');
    }
  }

  for (const w of warnings) {
    console.warn(`[WARN] ${w}`);
  }

  if (errors.length > 0) {
    console.error(`[FAIL] Environment validation failed (mode=${mode}):`);
    for (const e of errors) {
      console.error(`  - ${e}`);
    }
    process.exit(1);
  }

  console.log(`[OK] Environment & secret-boundary validation passed (mode=${mode}).`);
}

main();
