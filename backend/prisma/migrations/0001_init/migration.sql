-- TAVANA AI Initial PostgreSQL Migration (0001_init)
-- Strict UUID identifiers, UTC timestamptz, integer BigInt monetary units,
-- double-entry append-only ledger enforcement, and non-negative balance checks.

CREATE TYPE "CurrencyUnit" AS ENUM ('IRR_TOMAN');
CREATE TYPE "RoutingProfile" AS ENUM ('ECONOMY', 'BALANCED', 'QUALITY');
CREATE TYPE "ApiKeyStatus" AS ENUM ('ACTIVE', 'PAUSED', 'REVOKED');
CREATE TYPE "ProviderHealthStatus" AS ENUM ('UNCONFIGURED', 'HEALTHY', 'DEGRADED', 'DOWN');
CREATE TYPE "LedgerAccountType" AS ENUM (
  'USER_AVAILABLE',
  'USER_RESERVED',
  'PLATFORM_REVENUE',
  'PLATFORM_TOPUP_CLEARING',
  'PLATFORM_ADJUSTMENT'
);
CREATE TYPE "LedgerTransactionType" AS ENUM (
  'TOPUP',
  'RESERVE_HOLD',
  'SETTLE_CHARGE',
  'RELEASE_HOLD',
  'RECONCILIATION_ADJUSTMENT'
);
CREATE TYPE "LedgerEntryDirection" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "RequestChannel" AS ENUM ('CHAT', 'COMPARE', 'DEVELOPER_API');
CREATE TYPE "RequestLifecycleState" AS ENUM (
  'CREATED',
  'VALIDATED',
  'COST_ESTIMATED',
  'FUNDS_RESERVED',
  'PROVIDER_SUBMITTED',
  'STREAMING',
  'COMPLETED',
  'SETTLED',
  'FAILED',
  'RELEASED',
  'UNKNOWN_REQUIRES_RECONCILIATION'
);
CREATE TYPE "MeteringStatus" AS ENUM ('EXACT', 'ESTIMATED', 'RECONCILED');
CREATE TYPE "IdempotencyStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'FAILED');
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'DENIED', 'FAILURE');

CREATE TABLE "users" (
  "id" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "password_hash" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "locale" TEXT NOT NULL DEFAULT 'fa',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "email_verified_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "users_email_key" UNIQUE ("email")
);
CREATE INDEX "users_is_active_idx" ON "users"("is_active");

CREATE TABLE "sessions" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "user_agent" TEXT,
  "ip_address" TEXT,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "revoked_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sessions_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "sessions_user_id_expires_at_idx" ON "sessions"("user_id", "expires_at");

CREATE TABLE "roles" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "roles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "roles_code_key" UNIQUE ("code")
);

CREATE TABLE "permissions" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "description" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "permissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "permissions_code_key" UNIQUE ("code")
);

CREATE TABLE "user_roles" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "role_id" UUID NOT NULL,
  "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_roles_user_id_role_id_key" UNIQUE ("user_id", "role_id"),
  CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

CREATE TABLE "role_permissions" (
  "id" UUID NOT NULL,
  "role_id" UUID NOT NULL,
  "permission_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "role_permissions_role_id_permission_id_key" UNIQUE ("role_id", "permission_id"),
  CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

CREATE TABLE "api_keys" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "key_prefix" TEXT NOT NULL,
  "key_hash" TEXT NOT NULL,
  "status" "ApiKeyStatus" NOT NULL DEFAULT 'ACTIVE',
  "rate_limit_rpm" INTEGER NOT NULL DEFAULT 30,
  "spend_cap_minor" BIGINT NOT NULL,
  "spent_minor" BIGINT NOT NULL DEFAULT 0,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "last_used_at" TIMESTAMPTZ(3),
  "expires_at" TIMESTAMPTZ(3),
  "revoked_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "api_keys_key_hash_key" UNIQUE ("key_hash"),
  CONSTRAINT "api_keys_spend_cap_non_negative" CHECK ("spend_cap_minor" >= 0),
  CONSTRAINT "api_keys_spent_non_negative" CHECK ("spent_minor" >= 0),
  CONSTRAINT "api_keys_rate_limit_positive" CHECK ("rate_limit_rpm" > 0),
  CONSTRAINT "api_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "api_keys_user_id_status_idx" ON "api_keys"("user_id", "status");

CREATE TABLE "providers" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "base_url" TEXT,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "health_status" "ProviderHealthStatus" NOT NULL DEFAULT 'UNCONFIGURED',
  "last_health_check_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "providers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "providers_code_key" UNIQUE ("code")
);

CREATE TABLE "models" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "routing_profile" "RoutingProfile" NOT NULL,
  "context_window" INTEGER NOT NULL,
  "supports_vision" BOOLEAN NOT NULL DEFAULT false,
  "supports_streaming" BOOLEAN NOT NULL DEFAULT true,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "models_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "models_code_key" UNIQUE ("code"),
  CONSTRAINT "models_context_window_positive" CHECK ("context_window" > 0)
);
CREATE INDEX "models_routing_profile_is_active_idx" ON "models"("routing_profile", "is_active");

CREATE TABLE "provider_models" (
  "id" UUID NOT NULL,
  "provider_id" UUID NOT NULL,
  "model_id" UUID NOT NULL,
  "upstream_model_id" TEXT NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 100,
  "is_enabled" BOOLEAN NOT NULL DEFAULT false,
  "p50_latency_ms" INTEGER,
  "p95_latency_ms" INTEGER,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "provider_models_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "provider_models_provider_id_model_id_key" UNIQUE ("provider_id", "model_id"),
  CONSTRAINT "provider_models_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "provider_models_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "provider_models_model_id_priority_idx" ON "provider_models"("model_id", "priority");

CREATE TABLE "pricing_versions" (
  "id" UUID NOT NULL,
  "model_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "input_price_per_1m_minor" BIGINT NOT NULL,
  "output_price_per_1m_minor" BIGINT NOT NULL,
  "overhead_per_req_minor" BIGINT NOT NULL DEFAULT 0,
  "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "effective_to" TIMESTAMPTZ(3),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pricing_versions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pricing_versions_model_id_version_key" UNIQUE ("model_id", "version"),
  CONSTRAINT "pricing_versions_non_negative" CHECK (
    "input_price_per_1m_minor" >= 0 AND
    "output_price_per_1m_minor" >= 0 AND
    "overhead_per_req_minor" >= 0
  ),
  CONSTRAINT "pricing_versions_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "pricing_versions_model_id_is_active_effective_from_idx" ON "pricing_versions"("model_id", "is_active", "effective_from");

CREATE TABLE "wallets" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "available_minor" BIGINT NOT NULL DEFAULT 0,
  "reserved_minor" BIGINT NOT NULL DEFAULT 0,
  "monthly_spend_cap_minor" BIGINT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "wallets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "wallets_user_id_currency_key" UNIQUE ("user_id", "currency"),
  CONSTRAINT "wallets_available_non_negative" CHECK ("available_minor" >= 0),
  CONSTRAINT "wallets_reserved_non_negative" CHECK ("reserved_minor" >= 0),
  CONSTRAINT "wallets_monthly_cap_non_negative" CHECK ("monthly_spend_cap_minor" IS NULL OR "monthly_spend_cap_minor" >= 0),
  CONSTRAINT "wallets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ledger_accounts" (
  "id" UUID NOT NULL,
  "wallet_id" UUID,
  "code" TEXT NOT NULL,
  "account_type" "LedgerAccountType" NOT NULL,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_accounts_code_key" UNIQUE ("code"),
  CONSTRAINT "ledger_accounts_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ledger_accounts_wallet_id_account_type_idx" ON "ledger_accounts"("wallet_id", "account_type");

CREATE TABLE "request_records" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "wallet_id" UUID NOT NULL,
  "api_key_id" UUID,
  "model_id" UUID,
  "pricing_version_id" UUID,
  "idempotency_key" TEXT NOT NULL,
  "correlation_id" TEXT NOT NULL,
  "channel" "RequestChannel" NOT NULL,
  "state" "RequestLifecycleState" NOT NULL DEFAULT 'CREATED',
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "estimated_cost_minor" BIGINT NOT NULL DEFAULT 0,
  "reserved_amount_minor" BIGINT NOT NULL DEFAULT 0,
  "settled_amount_minor" BIGINT,
  "released_amount_minor" BIGINT,
  "provider_request_id" TEXT,
  "error_code" TEXT,
  "error_message" TEXT,
  "reconciled_at" TIMESTAMPTZ(3),
  "reconciled_by_user_id" UUID,
  "reconciliation_notes" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "request_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "request_records_idempotency_key_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "request_records_amounts_non_negative" CHECK (
    "estimated_cost_minor" >= 0 AND
    "reserved_amount_minor" >= 0 AND
    ("settled_amount_minor" IS NULL OR "settled_amount_minor" >= 0) AND
    ("released_amount_minor" IS NULL OR "released_amount_minor" >= 0)
  ),
  CONSTRAINT "request_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "request_records_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "request_records_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "request_records_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "request_records_pricing_version_id_fkey" FOREIGN KEY ("pricing_version_id") REFERENCES "pricing_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "request_records_user_id_created_at_idx" ON "request_records"("user_id", "created_at");
CREATE INDEX "request_records_state_created_at_idx" ON "request_records"("state", "created_at");
CREATE INDEX "request_records_correlation_id_idx" ON "request_records"("correlation_id");

CREATE TABLE "ledger_transactions" (
  "id" UUID NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "transaction_type" "LedgerTransactionType" NOT NULL,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "reference_type" TEXT NOT NULL,
  "reference_id" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "request_record_id" UUID,
  "created_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_transactions_idempotency_key_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "ledger_transactions_request_record_id_fkey" FOREIGN KEY ("request_record_id") REFERENCES "request_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ledger_transactions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "ledger_transactions_reference_type_reference_id_idx" ON "ledger_transactions"("reference_type", "reference_id");
CREATE INDEX "ledger_transactions_request_record_id_idx" ON "ledger_transactions"("request_record_id");
CREATE INDEX "ledger_transactions_created_at_idx" ON "ledger_transactions"("created_at");

CREATE TABLE "ledger_entries" (
  "id" UUID NOT NULL,
  "transaction_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "direction" "LedgerEntryDirection" NOT NULL,
  "amount_minor" BIGINT NOT NULL,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_entries_amount_positive" CHECK ("amount_minor" > 0),
  CONSTRAINT "ledger_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ledger_entries_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ledger_entries_transaction_id_idx" ON "ledger_entries"("transaction_id");
CREATE INDEX "ledger_entries_account_id_created_at_idx" ON "ledger_entries"("account_id", "created_at");

CREATE TABLE "usage_records" (
  "id" UUID NOT NULL,
  "request_record_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "api_key_id" UUID,
  "model_id" UUID NOT NULL,
  "pricing_version_id" UUID NOT NULL,
  "input_tokens" INTEGER NOT NULL,
  "output_tokens" INTEGER NOT NULL,
  "total_tokens" INTEGER NOT NULL,
  "ttft_ms" INTEGER,
  "total_latency_ms" INTEGER,
  "metering_status" "MeteringStatus" NOT NULL,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "billed_amount_minor" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "usage_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "usage_records_request_record_id_key" UNIQUE ("request_record_id"),
  CONSTRAINT "usage_records_tokens_non_negative" CHECK ("input_tokens" >= 0 AND "output_tokens" >= 0 AND "total_tokens" >= 0),
  CONSTRAINT "usage_records_billed_non_negative" CHECK ("billed_amount_minor" >= 0),
  CONSTRAINT "usage_records_request_record_id_fkey" FOREIGN KEY ("request_record_id") REFERENCES "request_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "usage_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "usage_records_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_keys"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "usage_records_model_id_fkey" FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "usage_records_pricing_version_id_fkey" FOREIGN KEY ("pricing_version_id") REFERENCES "pricing_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "usage_records_user_id_created_at_idx" ON "usage_records"("user_id", "created_at");
CREATE INDEX "usage_records_api_key_id_created_at_idx" ON "usage_records"("api_key_id", "created_at");
CREATE INDEX "usage_records_model_id_created_at_idx" ON "usage_records"("model_id", "created_at");

CREATE TABLE "idempotency_records" (
  "id" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "user_id" UUID,
  "request_hash" TEXT NOT NULL,
  "status" "IdempotencyStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "response_status_code" INTEGER,
  "response_body" JSONB,
  "locked_until" TIMESTAMPTZ(3),
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "idempotency_records_key_key" UNIQUE ("key"),
  CONSTRAINT "idempotency_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "idempotency_records_scope_expires_at_idx" ON "idempotency_records"("scope", "expires_at");

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL,
  "actor_user_id" UUID,
  "action" TEXT NOT NULL,
  "resource_type" TEXT NOT NULL,
  "resource_id" TEXT,
  "correlation_id" TEXT NOT NULL,
  "ip_address" TEXT,
  "user_agent" TEXT,
  "outcome" "AuditOutcome" NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at");
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");
CREATE INDEX "audit_logs_correlation_id_idx" ON "audit_logs"("correlation_id");

-- Append-only immutability enforcement for financial ledger and audit logs
CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only; UPDATE and DELETE operations are prohibited.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_transactions_append_only
BEFORE UPDATE OR DELETE ON "ledger_transactions"
FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER ledger_entries_append_only
BEFORE UPDATE OR DELETE ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER audit_logs_append_only
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
