import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEditorialArchive1700000002000 implements MigrationInterface {
  name = 'CreateEditorialArchive1700000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "vector"`);

    await queryRunner.query(`
      CREATE TABLE "editorial_articles" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "title" varchar(300) NOT NULL,
        "url" varchar(500),
        "published_at" timestamptz NOT NULL,
        "author" varchar(120) NOT NULL,
        "content" text NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_editorial_articles" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "editorial_chunks" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "article_id" uuid NOT NULL,
        "chunk_index" integer NOT NULL,
        "content" text NOT NULL,
        "embedding" vector(1536),
        "metadata" jsonb NOT NULL DEFAULT '{}',
        CONSTRAINT "pk_editorial_chunks" PRIMARY KEY ("id"),
        CONSTRAINT "fk_editorial_chunks_article" FOREIGN KEY ("article_id")
          REFERENCES "editorial_articles"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "idx_editorial_chunks_article_id" ON "editorial_chunks" ("article_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_editorial_chunks_embedding_hnsw" ON "editorial_chunks" USING hnsw ("embedding" vector_cosine_ops)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_editorial_chunks_embedding_hnsw"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "idx_editorial_chunks_article_id"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "editorial_chunks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "editorial_articles"`);
  }
}
