-- TAVANA AI — Migration 0002: Tiered Voice Usage & Rolling 24-Hour Quotas
-- Preserves single authoritative Wallet & double-entry Ledger (zero separate wallets).

ALTER TYPE "RequestChannel" ADD VALUE IF NOT EXISTS 'VOICE';

CREATE TYPE "SubscriptionTierCode" AS ENUM ('FREE', 'BASIC_GO', 'PLUS', 'PRO');
CREATE TYPE "VoiceQualityTier" AS ENUM ('ECONOMY', 'STANDARD', 'HIGH');
CREATE TYPE "VoiceSessionStatus" AS ENUM (
  'RESERVED',
  'ACTIVE',
  'SETTLED',
  'INTERRUPTED_SETTLED',
  'RELEASED',
  'EXPIRED'
);

CREATE TABLE "voice_tier_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tier_code" "SubscriptionTierCode" NOT NULL,
  "display_name" TEXT NOT NULL,
  "included_seconds" INTEGER NOT NULL,
  "rolling_window_hours" INTEGER NOT NULL DEFAULT 24,
  "max_session_seconds" INTEGER NOT NULL,
  "overage_price_per_minute_minor" BIGINT NOT NULL,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "allow_paid_overage" BOOLEAN NOT NULL DEFAULT true,
  "allowed_voice_model_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "voice_tier_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "voice_tier_policies_tier_code_key" UNIQUE ("tier_code"),
  CONSTRAINT "voice_tier_policies_included_nonneg_chk" CHECK ("included_seconds" >= 0),
  CONSTRAINT "voice_tier_policies_window_pos_chk" CHECK ("rolling_window_hours" > 0),
  CONSTRAINT "voice_tier_policies_max_session_pos_chk" CHECK ("max_session_seconds" > 0),
  CONSTRAINT "voice_tier_policies_overage_price_nonneg_chk" CHECK ("overage_price_per_minute_minor" >= 0)
);

CREATE TABLE "voice_model_configs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "quality_tier" "VoiceQualityTier" NOT NULL,
  "provider_code" TEXT NOT NULL,
  "upstream_model_id" TEXT NOT NULL,
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "voice_model_configs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "voice_model_configs_code_key" UNIQUE ("code")
);

CREATE TABLE "user_subscriptions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "tier_code" "SubscriptionTierCode" NOT NULL DEFAULT 'FREE',
  "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "user_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_subscriptions_user_id_key" UNIQUE ("user_id"),
  CONSTRAINT "user_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "user_subscriptions_tier_code_idx" ON "user_subscriptions"("tier_code");

CREATE TABLE "voice_usage_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "settlement_idempotency_key" TEXT,
  "tier_code_at_reservation" "SubscriptionTierCode" NOT NULL,
  "voice_model_code" TEXT NOT NULL,
  "status" "VoiceSessionStatus" NOT NULL DEFAULT 'RESERVED',
  "reserved_included_seconds" INTEGER NOT NULL DEFAULT 0,
  "reserved_overage_seconds" INTEGER NOT NULL DEFAULT 0,
  "consumed_included_seconds" INTEGER NOT NULL DEFAULT 0,
  "consumed_overage_seconds" INTEGER NOT NULL DEFAULT 0,
  "overage_price_per_minute_minor" BIGINT NOT NULL DEFAULT 0,
  "billed_overage_minor" BIGINT NOT NULL DEFAULT 0,
  "provider_session_id" TEXT,
  "provider_audio_input_seconds" INTEGER NOT NULL DEFAULT 0,
  "provider_audio_output_seconds" INTEGER NOT NULL DEFAULT 0,
  "provider_cost_minor" BIGINT NOT NULL DEFAULT 0,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "request_record_id" UUID,
  "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reservation_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "window_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "ended_at" TIMESTAMPTZ(3),
  "settled_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "voice_usage_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "voice_usage_records_idempotency_key_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "voice_usage_records_request_record_id_key" UNIQUE ("request_record_id"),
  CONSTRAINT "voice_usage_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "voice_usage_records_request_record_id_fkey" FOREIGN KEY ("request_record_id") REFERENCES "request_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "voice_usage_records_nonneg_chk" CHECK (
    "reserved_included_seconds" >= 0 AND
    "reserved_overage_seconds" >= 0 AND
    "consumed_included_seconds" >= 0 AND
    "consumed_overage_seconds" >= 0 AND
    "billed_overage_minor" >= 0 AND
    "provider_cost_minor" >= 0
  )
);

CREATE INDEX "voice_usage_records_user_window_idx" ON "voice_usage_records"("user_id", "started_at");
CREATE INDEX "voice_usage_records_user_status_idx" ON "voice_usage_records"("user_id", "status", "reservation_expires_at");
