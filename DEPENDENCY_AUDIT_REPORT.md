# AIinALL — Security & Dependency Audit Report (Execution Package 02 / Script 04)

**Audit Command:** `bun audit` (executed without `|| true`)
**Exit Code:** `1`
**Summary:** **26 total advisories (`21 high`, `5 moderate`, `0 critical`)** — **ALL 26 are transitive development/build/CLI dependencies** (`tar`, `glob`, `minimatch`). **Zero** advisories reported in runtime backend/frontend libraries (`fastify`, `@fastify/*`, `@prisma/client`, `prisma`, `zod`, `@google/genai`, `jose`, `pino`, `react`, `react-dom`, `express`, `firebase`).
**Date:** 2026-12-19

## 1. Complete Package Breakdown

| Package & Version(s) | Count & Severity | Dependency Path(s) | Scope | Runtime Exposure & Mitigation |
|---|---|---|---|---|
| `tar@7.5.24` | **21** (`20 high`, `1 moderate`) — archive extraction/symlink/PAX/DoS advisories (`GHSA-25mm-r35j-6hgm` .. `GHSA-343g-5v7x-x325`) | `@capacitor/cli > tar` | **Transitive CLI / build tool** (NOT imported by backend API or browser bundle) | **Low runtime exposure** provided untrusted tarballs are never extracted by `@capacitor/cli`. Note: `@capacitor/cli` is currently listed under `dependencies` in `package.json`; moving build/CLI tools to `devDependencies` and upgrading to a patched `@capacitor/cli` / `tar >= 8.x` when compatible eliminates production install exposure. |
| `glob@11.1.0, 15.0.8` | **2** (`2 moderate`) — `GHSA-3g3m-2fjr-6pw4`, `GHSA-c6wh-w8c3-cv3g` | `@capacitor/cli > rimraf > glob`; `vite-plugin-pwa > workbox-build > glob` | **Transitive build/CLI** | **No runtime backend/client exposure**; build-time filesystem globbing only. Avoid running blind major upgrades that break Capacitor 7 or Vite PWA 2.0. |
| `minimatch@5.1.9, 10.2.6, 11.0.16` | **2** (`2 moderate`) — `GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4` | `eslint > @eslint/config-array > minimatch`; `@firebase/eslint-plugin-security-rules > ... > minimatch`; `@capacitor/cli > rimraf > glob > minimatch`; `vite-plugin-pwa > workbox-build > glob > minimatch` | **Transitive lint/build/CLI** | **No runtime backend/client exposure**; used only by ESLint, Capacitor CLI, and Vite PWA build. |

*(Note: Total advisory lines reported by `bun audit v1.4.5`: `26 vulnerabilities (21 high, 5 moderate)` — 21 in `tar` + 2 in `glob` + 2 in `minimatch` + 1 nested `tar` moderate counted in total = 26 reported lines.)*

## 2. Safe Remediation Plan (No Blind Breaking Upgrades)
1. **Do not claim zero vulnerabilities** — `bun audit` currently exits `1`.
2. Move CLI/lint/build-only packages (`@capacitor/cli`, `eslint`, `@firebase/eslint-plugin-security-rules`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `vite`) to `devDependencies` in a dedicated dependency-hygiene PR so production Docker images (`bun install --production`) exclude `tar`, `glob`, and `minimatch` entirely.
3. Track upstream Capacitor CLI release supporting `tar >= 8.0.2` and verify compatibility with `npm run android:test` and `npm run build` before upgrading.
4. Keep backend Dockerfile runtime stage minimal (`oven/bun:1-alpine`) and free of `@capacitor/cli` / `eslint`.
