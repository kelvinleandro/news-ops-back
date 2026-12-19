import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVerifications1700000003000 implements MigrationInterface {
  name = 'CreateVerifications1700000003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "verifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "title" varchar(200) NOT NULL,
        "input_type" varchar(10) NOT NULL,
        "raw_text" text NOT NULL,
        "file_name" varchar(255),
        "status" varchar(32) NOT NULL DEFAULT 'QUEUED',
        "overall_legal_risk" varchar(16),
        "legal_summary" text,
        "error_message" text,
        "created_by" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_verifications" PRIMARY KEY ("id"),
        CONSTRAINT "fk_verifications_created_by" FOREIGN KEY ("created_by")
          REFERENCES "users"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_verifications_status" ON "verifications" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_verifications_created_by" ON "verifications" ("created_by")`,
    );

    await queryRunner.query(`
      CREATE TABLE "claims" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "verification_id" uuid NOT NULL,
        "claim_text" text NOT NULL,
        "category" varchar(32) NOT NULL,
        "entities" jsonb NOT NULL DEFAULT '[]',
        "verdict" varchar(32) NOT NULL DEFAULT 'INSUFFICIENT_EVIDENCE',
        "confidence" double precision NOT NULL DEFAULT 0,
        "summary" text NOT NULL DEFAULT '',
        CONSTRAINT "pk_claims" PRIMARY KEY ("id"),
        CONSTRAINT "fk_claims_verification" FOREIGN KEY ("verification_id")
          REFERENCES "verifications"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_claims_verification_id" ON "claims" ("verification_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "evidences" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "claim_id" uuid NOT NULL,
        "source_type" varchar(32) NOT NULL,
        "source_name" varchar(300) NOT NULL,
        "source_ref" varchar(500) NOT NULL DEFAULT '',
        "excerpt" text NOT NULL,
        "supports_claim" boolean,
        "contradiction_detected" boolean NOT NULL DEFAULT false,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        CONSTRAINT "pk_evidences" PRIMARY KEY ("id"),
        CONSTRAINT "fk_evidences_claim" FOREIGN KEY ("claim_id")
          REFERENCES "claims"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_evidences_claim_id" ON "evidences" ("claim_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "legal_flags" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "verification_id" uuid NOT NULL,
        "excerpt" text NOT NULL,
        "risk_type" varchar(48) NOT NULL,
        "severity" varchar(16) NOT NULL,
        "reason" text NOT NULL,
        "requires_right_of_reply" boolean NOT NULL DEFAULT false,
        CONSTRAINT "pk_legal_flags" PRIMARY KEY ("id"),
        CONSTRAINT "fk_legal_flags_verification" FOREIGN KEY ("verification_id")
          REFERENCES "verifications"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "idx_legal_flags_verification_id" ON "legal_flags" ("verification_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "legal_flags"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "evidences"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "claims"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "verifications"`);
  }
}
