-- AIinALL AI Router Safety Repair: ModelRoute registry & RequestAttempt execution ledger
-- Minimal additive migration; preserves all existing tables, enums, and constraints.

CREATE TYPE "RequestAttemptOutcome" AS ENUM (
  'IN_FLIGHT',
  'SUCCESS',
  'FAILED',
  'UNCERTAIN',
  'ABORTED'
);

CREATE TABLE "model_routes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "model_id" UUID NOT NULL,
  "provider_code" TEXT NOT NULL,
  "upstream_model_id" TEXT NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 100 CHECK ("priority" >= 0),
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "provider_input_cost" BIGINT CHECK ("provider_input_cost" IS NULL OR "provider_input_cost" >= 0),
  "provider_output_cost" BIGINT CHECK ("provider_output_cost" IS NULL OR "provider_output_cost" >= 0),
  "provider_cost_currency" TEXT,
  "last_verified_at" TIMESTAMPTZ(3),
  "last_verified_status" TEXT,
  "visible_to_customers" BOOLEAN NOT NULL DEFAULT true,
  "executable" BOOLEAN NOT NULL DEFAULT false,
  "commercially_approved_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "model_routes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "model_routes_model_provider_upstream_key" UNIQUE ("model_id", "provider_code", "upstream_model_id"),
  CONSTRAINT "model_routes_model_id_fkey"
    FOREIGN KEY ("model_id") REFERENCES "models"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "model_routes_model_id_enabled_priority_idx"
  ON "model_routes"("model_id", "enabled", "priority");

CREATE INDEX "model_routes_provider_code_enabled_idx"
  ON "model_routes"("provider_code", "enabled");

CREATE TABLE "request_attempts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_record_id" UUID NOT NULL,
  "attempt_number" INTEGER NOT NULL CHECK ("attempt_number" >= 1),
  "provider_code" TEXT NOT NULL,
  "upstream_model_id" TEXT NOT NULL,
  "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(3),
  "outcome" "RequestAttemptOutcome" NOT NULL,
  "provider_request_id" TEXT,
  "input_tokens" INTEGER CHECK ("input_tokens" IS NULL OR "input_tokens" >= 0),
  "output_tokens" INTEGER CHECK ("output_tokens" IS NULL OR "output_tokens" >= 0),
  "provider_cost_minor" BIGINT CHECK ("provider_cost_minor" IS NULL OR "provider_cost_minor" >= 0),
  "provider_cost_currency" TEXT,
  "error_code" TEXT,
  "http_status" INTEGER CHECK ("http_status" IS NULL OR ("http_status" >= 100 AND "http_status" <= 599)),
  "latency_ms" INTEGER CHECK ("latency_ms" IS NULL OR "latency_ms" >= 0),
  CONSTRAINT "request_attempts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "request_attempts_request_attempt_number_key" UNIQUE ("request_record_id", "attempt_number"),
  CONSTRAINT "request_attempts_request_record_id_fkey"
    FOREIGN KEY ("request_record_id") REFERENCES "request_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "request_attempts_request_record_id_started_at_idx"
  ON "request_attempts"("request_record_id", "started_at");

CREATE INDEX "request_attempts_provider_code_outcome_idx"
  ON "request_attempts"("provider_code", "outcome");
