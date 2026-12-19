import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateGovernanceTables1700000004000 implements MigrationInterface {
  name = 'CreateGovernanceTables1700000004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "agent_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "verification_id" uuid NOT NULL,
        "agent_name" varchar(48) NOT NULL,
        "model" varchar(100) NOT NULL,
        "status" varchar(20) NOT NULL,
        "prompt_tokens" integer NOT NULL DEFAULT 0,
        "completion_tokens" integer NOT NULL DEFAULT 0,
        "estimated_cost_usd" double precision NOT NULL DEFAULT 0,
        "latency_ms" integer NOT NULL DEFAULT 0,
        "tool_calls" jsonb NOT NULL DEFAULT '[]',
        "error_message" text,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_agent_runs" PRIMARY KEY ("id"),
        CONSTRAINT "fk_agent_runs_verification" FOREIGN KEY ("verification_id")
          REFERENCES "verifications"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_agent_runs_verification_id" ON "agent_runs" ("verification_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "verification_id" uuid NOT NULL,
        "actor_id" uuid NOT NULL,
        "actor_role" varchar(20) NOT NULL,
        "action" varchar(32) NOT NULL,
        "ai_snapshot" jsonb NOT NULL,
        "human_decision" jsonb NOT NULL,
        "comment" text NOT NULL DEFAULT '',
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_audit_logs" PRIMARY KEY ("id"),
        CONSTRAINT "fk_audit_logs_verification" FOREIGN KEY ("verification_id")
          REFERENCES "verifications"("id") ON DELETE CASCADE,
        CONSTRAINT "fk_audit_logs_actor" FOREIGN KEY ("actor_id")
          REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_audit_logs_verification_id" ON "audit_logs" ("verification_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "audit_logs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "agent_runs"`);
  }
}
