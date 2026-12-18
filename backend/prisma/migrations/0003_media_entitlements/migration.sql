-- TAVANA AI — Independent Image & Video Generation Entitlements & Subscription Snapshots
-- PostgreSQL migration 0003_media_entitlements

ALTER TYPE "RequestChannel" ADD VALUE IF NOT EXISTS 'IMAGE_GEN';
ALTER TYPE "RequestChannel" ADD VALUE IF NOT EXISTS 'VIDEO_GEN';

CREATE TYPE "MediaGenerationType" AS ENUM ('IMAGE', 'VIDEO');
CREATE TYPE "MediaGenerationStatus" AS ENUM (
  'RESERVED',
  'SUCCEEDED',
  'FAILED',
  'INTERRUPTED_PENDING_RECONCILIATION',
  'RECONCILED_CONSUMED',
  'RECONCILED_RELEASED',
  'EXPIRED'
);

CREATE TABLE "media_tier_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tier_code" "SubscriptionTierCode" NOT NULL,
  "image_enabled" BOOLEAN NOT NULL DEFAULT false,
  "image_quota_limit" INTEGER NOT NULL DEFAULT 0 CHECK ("image_quota_limit" >= 0),
  "image_reset_period_hours" INTEGER NOT NULL DEFAULT 720 CHECK ("image_reset_period_hours" > 0),
  "image_overage_price_minor" BIGINT NOT NULL DEFAULT 0 CHECK ("image_overage_price_minor" >= 0),
  "image_allow_paid_overage" BOOLEAN NOT NULL DEFAULT false,
  "video_enabled" BOOLEAN NOT NULL DEFAULT false,
  "video_quota_limit" INTEGER NOT NULL DEFAULT 0 CHECK ("video_quota_limit" >= 0),
  "video_reset_period_hours" INTEGER NOT NULL DEFAULT 720 CHECK ("video_reset_period_hours" > 0),
  "video_overage_price_minor" BIGINT NOT NULL DEFAULT 0 CHECK ("video_overage_price_minor" >= 0),
  "video_allow_paid_overage" BOOLEAN NOT NULL DEFAULT false,
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "media_tier_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "media_tier_policies_tier_code_key" UNIQUE ("tier_code")
);

CREATE TABLE "media_generation_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "request_record_id" UUID,
  "media_type" "MediaGenerationType" NOT NULL,
  "tier_code_at_reservation" "SubscriptionTierCode" NOT NULL,
  "provider_code" TEXT NOT NULL,
  "model_code" TEXT NOT NULL,
  "status" "MediaGenerationStatus" NOT NULL DEFAULT 'RESERVED',
  "is_paid_overage" BOOLEAN NOT NULL DEFAULT false,
  "reserved_quota_units" INTEGER NOT NULL DEFAULT 0 CHECK ("reserved_quota_units" >= 0),
  "consumed_quota_units" INTEGER NOT NULL DEFAULT 0 CHECK ("consumed_quota_units" >= 0),
  "reserved_overage_minor" BIGINT NOT NULL DEFAULT 0 CHECK ("reserved_overage_minor" >= 0),
  "billed_overage_minor" BIGINT NOT NULL DEFAULT 0 CHECK ("billed_overage_minor" >= 0),
  "provider_job_id" TEXT,
  "provider_cost_minor" BIGINT NOT NULL DEFAULT 0 CHECK ("provider_cost_minor" >= 0),
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "reservation_idempotency_key" TEXT NOT NULL,
  "settlement_idempotency_key" TEXT,
  "reservation_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "window_expires_at" TIMESTAMPTZ(3) NOT NULL,
  "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(3),
  "reconciled_at" TIMESTAMPTZ(3),
  "reconciled_by_user_id" UUID,
  "failure_reason" TEXT,
  "reconciliation_notes" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "media_generation_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "media_generation_records_request_record_id_key" UNIQUE ("request_record_id"),
  CONSTRAINT "media_generation_records_reservation_idempotency_key_key" UNIQUE ("reservation_idempotency_key"),
  CONSTRAINT "media_generation_records_settlement_idempotency_key_key" UNIQUE ("settlement_idempotency_key"),
  CONSTRAINT "media_generation_records_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "media_generation_records_request_record_id_fkey"
    FOREIGN KEY ("request_record_id") REFERENCES "request_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "media_generation_records_user_id_media_type_started_at_idx"
  ON "media_generation_records" ("user_id", "media_type", "started_at");
CREATE INDEX "media_generation_records_user_id_media_type_status_window_expires_at_idx"
  ON "media_generation_records" ("user_id", "media_type", "status", "window_expires_at");
CREATE INDEX "media_generation_records_status_reservation_expires_at_idx"
  ON "media_generation_records" ("status", "reservation_expires_at");

CREATE TABLE "subscription_entitlement_snapshots" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "previous_tier_code" "SubscriptionTierCode",
  "tier_code" "SubscriptionTierCode" NOT NULL,
  "reason" TEXT NOT NULL,
  "purchase_amount_minor" BIGINT NOT NULL DEFAULT 0 CHECK ("purchase_amount_minor" >= 0),
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "ledger_transaction_id" UUID,
  "voice_included_seconds" INTEGER NOT NULL CHECK ("voice_included_seconds" >= 0),
  "voice_rolling_window_hours" INTEGER NOT NULL CHECK ("voice_rolling_window_hours" > 0),
  "image_enabled" BOOLEAN NOT NULL,
  "image_quota_limit" INTEGER NOT NULL CHECK ("image_quota_limit" >= 0),
  "image_reset_period_hours" INTEGER NOT NULL CHECK ("image_reset_period_hours" > 0),
  "video_enabled" BOOLEAN NOT NULL,
  "video_quota_limit" INTEGER NOT NULL CHECK ("video_quota_limit" >= 0),
  "video_reset_period_hours" INTEGER NOT NULL CHECK ("video_reset_period_hours" > 0),
  "policy_snapshot_json" JSONB NOT NULL,
  "actor_user_id" UUID,
  "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_entitlement_snapshots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscription_entitlement_snapshots_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "subscription_entitlement_snapshots_user_id_created_at_idx"
  ON "subscription_entitlement_snapshots" ("user_id", "created_at");
