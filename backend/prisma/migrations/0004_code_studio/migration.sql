-- AIinALL / TAVANA AI — Script 07: Code Studio Tier Policies, Workspaces, Memory & Run Metering

ALTER TYPE "RequestChannel" ADD VALUE IF NOT EXISTS 'CODE_STUDIO';

CREATE TYPE "CodeStudioWorkspaceSource" AS ENUM ('LOCAL', 'GITHUB');
CREATE TYPE "CodeStudioRunType" AS ENUM (
  'AGENT_ANALYSIS',
  'TECH_RESEARCH',
  'SANDBOX_BUILD',
  'SANDBOX_TEST',
  'SANDBOX_LINT',
  'SANDBOX_CMD'
);
CREATE TYPE "CodeStudioRunStatus" AS ENUM ('SUCCEEDED', 'FAILED', 'BLOCKED', 'TIMED_OUT');

CREATE TABLE "code_studio_tier_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tier_code" "SubscriptionTierCode" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "max_workspaces" INTEGER NOT NULL DEFAULT 0 CHECK ("max_workspaces" >= 0),
  "max_repo_size_mb" INTEGER NOT NULL DEFAULT 0 CHECK ("max_repo_size_mb" >= 0),
  "max_sessions_per_day" INTEGER NOT NULL DEFAULT 0 CHECK ("max_sessions_per_day" >= 0),
  "max_sandbox_runs_per_day" INTEGER NOT NULL DEFAULT 0 CHECK ("max_sandbox_runs_per_day" >= 0),
  "max_run_timeout_sec" INTEGER NOT NULL DEFAULT 30 CHECK ("max_run_timeout_sec" > 0),
  "max_parallel_tasks" INTEGER NOT NULL DEFAULT 1 CHECK ("max_parallel_tasks" > 0),
  "priority_weight" INTEGER NOT NULL DEFAULT 50 CHECK ("priority_weight" > 0),
  "web_research_enabled" BOOLEAN NOT NULL DEFAULT false,
  "github_enabled" BOOLEAN NOT NULL DEFAULT false,
  "allowed_model_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updated_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "code_studio_tier_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "code_studio_tier_policies_tier_code_key" UNIQUE ("tier_code")
);

CREATE TABLE "code_studio_workspaces" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "primary_language" TEXT NOT NULL DEFAULT 'typescript',
  "source_type" "CodeStudioWorkspaceSource" NOT NULL DEFAULT 'LOCAL',
  "github_owner" TEXT,
  "github_repo" TEXT,
  "github_base_branch" TEXT,
  "github_working_branch" TEXT,
  "memory_json" JSONB NOT NULL DEFAULT '{}'::JSONB,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "code_studio_workspaces_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "code_studio_workspaces_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "code_studio_workspaces_user_id_updated_at_idx"
  ON "code_studio_workspaces"("user_id", "updated_at");

CREATE TABLE "code_studio_run_records" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "workspace_id" UUID NOT NULL,
  "run_type" "CodeStudioRunType" NOT NULL,
  "status" "CodeStudioRunStatus" NOT NULL,
  "command" TEXT,
  "exit_code" INTEGER,
  "duration_ms" INTEGER NOT NULL DEFAULT 0 CHECK ("duration_ms" >= 0),
  "model_code" TEXT,
  "provider_code" TEXT,
  "input_tokens" INTEGER NOT NULL DEFAULT 0 CHECK ("input_tokens" >= 0),
  "output_tokens" INTEGER NOT NULL DEFAULT 0 CHECK ("output_tokens" >= 0),
  "billed_minor" BIGINT NOT NULL DEFAULT 0 CHECK ("billed_minor" >= 0),
  "currency" "CurrencyUnit" NOT NULL DEFAULT 'IRR_TOMAN',
  "request_record_id" UUID,
  "summary" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "code_studio_run_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "code_studio_run_records_request_record_id_key" UNIQUE ("request_record_id"),
  CONSTRAINT "code_studio_run_records_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "code_studio_run_records_workspace_id_fkey"
    FOREIGN KEY ("workspace_id") REFERENCES "code_studio_workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "code_studio_run_records_request_record_id_fkey"
    FOREIGN KEY ("request_record_id") REFERENCES "request_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "code_studio_run_records_user_id_run_type_created_at_idx"
  ON "code_studio_run_records"("user_id", "run_type", "created_at");

CREATE INDEX "code_studio_run_records_workspace_id_created_at_idx"
  ON "code_studio_run_records"("workspace_id", "created_at");
