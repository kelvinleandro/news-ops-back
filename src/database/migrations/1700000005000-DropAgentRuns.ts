import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DropAgentRuns1700000005000 implements MigrationInterface {
  name = 'DropAgentRuns1700000005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_agent_runs_verification_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "agent_runs"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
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
  }
}
