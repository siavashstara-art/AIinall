# TAVANA AI — Backend API Foundation (Script 02)

Base prefix: `/api/v1`
All monetary values are transmitted as stringified integer minor units (`IRR_TOMAN`) to eliminate IEEE-754 floating-point drift.
All timestamps are ISO-8601 UTC (`Z`).
Every response carries `x-correlation-id`.

## Standardized Error Envelope

```json
{
  "error": {
    "code": "INSUFFICIENT_FUNDS",
    "message": "Human-readable safe error message",
    "correlationId": "uuid"
  }
}
```

Consistent codes: `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INSUFFICIENT_FUNDS`, `SPEND_CAP_EXCEEDED`, `IDEMPOTENCY_CONFLICT`, `INVALID_STATE_TRANSITION`, `DUPLICATE_SETTLEMENT`, `DUPLICATE_RELEASE`, `UNRESOLVED_RECONCILIATION`, `LEDGER_IMBALANCE`, `PROVIDER_NOT_CONNECTED`, `RATE_LIMITED`, `INTERNAL_ERROR`.

## Implemented Versioned Endpoints

| Endpoint | Method | Auth / RBAC | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/auth/register` | `POST` | Public | Register account, scrypt password hash, provision `IRR_TOMAN` wallet & double-entry accounts |
| `/api/v1/auth/login` | `POST` | Public | Verify scrypt password, mint opaque session token (stored as HMAC-SHA256 hash) |
| `/api/v1/auth/logout` | `POST` | Bearer session | Revoke current session + audit log |
| `/api/v1/auth/session` | `GET` | Bearer session | Inspect active user roles & permissions |
| `/api/v1/users/me` | `GET`, `PATCH` | Bearer session | Read/update displayName and `fa`/`en` locale |
| `/api/v1/wallet` | `GET` | `wallet:read` | Read available, reserved, monthlySpendCap, currency, version |
| `/api/v1/wallet/spend-cap` | `PATCH` | `wallet:read` | Update optional monthly spend ceiling |
| `/api/v1/transactions` | `GET` | `wallet:read` | List append-only double-entry ledger transactions & entries for wallet |
| `/api/v1/models` | `GET` | Public | List active models + active integer `PricingVersion` rates |
| `/api/v1/chat` | `POST` | `wallet:debit` | Validate request, resolve routing & integer preflight cost; returns `501 PROVIDER_NOT_CONNECTED` in Script 02 |
| `/api/v1/compare` | `POST` | `wallet:debit` | Validate 2 distinct models & preflight cost; returns `501 PROVIDER_NOT_CONNECTED` in Script 02 |
| `/api/v1/api-keys` | `GET`, `POST` | `api_keys:manage` | List keys or mint new key (plaintext returned once, HMAC-SHA256 persisted) |
| `/api/v1/api-keys/:id` | `PATCH` | `api_keys:manage` | Pause, revoke, or adjust per-key RPM / spend cap |
| `/api/v1/usage` | `GET` | `usage:read` | List metered `UsageRecord` items and totals |
| `/api/v1/admin/audit-logs` | `GET` | `admin:audit:read` | Read append-only security/financial audit logs |
| `/api/v1/admin/users` | `GET` | `admin:users:read` | List user accounts (password hashes excluded) |
| `/api/v1/admin/reconciliation` | `GET` | `wallet:reconcile` | Run double-entry balance + wallet projection verification report |
| `/api/v1/admin/requests/unresolved` | `GET` | `admin:reconcile` | List `UNKNOWN_REQUIRES_RECONCILIATION` requests |
| `/api/v1/admin/requests/:id/reconcile` | `POST` | `admin:reconcile` | Explicitly `SETTLE` or `RELEASE` an unresolved request with audit trail |
| `/api/v1/health`, `/live`, `/ready` | `GET` | Public | Liveness, readiness, DB health, and provider connection status |
