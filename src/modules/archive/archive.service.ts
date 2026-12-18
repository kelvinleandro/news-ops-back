import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type Repository } from 'typeorm';
import { EditorialArticle } from './entities/editorial-article.entity.js';
import { chunkText, toPgVectorLiteral } from './text-chunker.js';

export const EMBEDDINGS_PROVIDER = Symbol('EMBEDDINGS_PROVIDER');

export interface EmbeddingsClient {
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

export interface IngestArticleInput {
  title: string;
  url?: string | null;
  publishedAt: Date;
  author: string;
  content: string;
}

export interface IngestArticleResult {
  id: string;
  title: string;
  url: string | null;
  publishedAt: Date;
  author: string;
  chunkCount: number;
}

export interface ArchiveSearchHit {
  articleId: string;
  title: string;
  url: string | null;
  author: string;
  publishedAt: string;
  chunkIndex: number;
  excerpt: string;
  similarityScore: number;
}

interface RawSearchRow {
  article_id: string;
  title: string;
  url: string | null;
  author: string;
  published_at: Date | string;
  chunk_index: number;
  excerpt: string;
  similarity_score: string | number;
}

@Injectable()
export class ArchiveService {
  constructor(
    @InjectRepository(EditorialArticle)
    private readonly articlesRepository: Repository<EditorialArticle>,
    private readonly dataSource: DataSource,
    @Inject(EMBEDDINGS_PROVIDER)
    private readonly embeddings: EmbeddingsClient,
  ) {}

  async ingestArticle(input: IngestArticleInput): Promise<IngestArticleResult> {
    const chunks = chunkText(input.content);
    const vectors =
      chunks.length > 0 ? await this.embeddings.embedDocuments(chunks) : [];

    const article = await this.dataSource.transaction(async (manager) => {
      const created = manager.create(EditorialArticle, {
        title: input.title,
        url: input.url ?? null,
        publishedAt: input.publishedAt,
        author: input.author,
        content: input.content,
      });

      const savedArticle = await manager.save(EditorialArticle, created);

      for (let i = 0; i < chunks.length; i += 1) {
        const vectorLiteral = toPgVectorLiteral(vectors[i]);
        await manager.query(
          `
          INSERT INTO "editorial_chunks" ("article_id", "chunk_index", "content", "embedding", "metadata")
          VALUES ($1, $2, $3, $4::vector, $5::jsonb)
          `,
          [
            savedArticle.id,
            i,
            chunks[i],
            vectorLiteral,
            JSON.stringify({
              title: savedArticle.title,
              author: savedArticle.author,
            }),
          ],
        );
      }

      return savedArticle;
    });

    return {
      id: article.id,
      title: article.title,
      url: article.url,
      publishedAt: article.publishedAt,
      author: article.author,
      chunkCount: chunks.length,
    };
  }

  async searchSimilar(query: string, limit = 5): Promise<ArchiveSearchHit[]> {
    const queryEmbedding = await this.embeddings.embedQuery(query);
    const vectorLiteral = toPgVectorLiteral(queryEmbedding);
    const lexicalPattern = `%${query.trim()}%`;

    const rows = await this.dataSource.query<RawSearchRow[]>(
      `
      SELECT
        a.id AS article_id,
        a.title,
        a.url,
        a.author,
        a.published_at,
        c.chunk_index,
        c.content AS excerpt,
        LEAST(
          1.0,
          (1 - (c.embedding <=> $1::vector)) +
          CASE WHEN c.content ILIKE $2 THEN 0.05 ELSE 0 END
        ) AS similarity_score
      FROM "editorial_chunks" c
      INNER JOIN "editorial_articles" a ON a.id = c.article_id
      WHERE c.embedding IS NOT NULL
      ORDER BY similarity_score DESC
      LIMIT $3
      `,
      [vectorLiteral, lexicalPattern, limit],
    );

    return rows.map((row) => ({
      articleId: row.article_id,
      title: row.title,
      url: row.url,
      author: row.author,
      publishedAt:
        row.published_at instanceof Date
          ? row.published_at.toISOString()
          : String(row.published_at),
      chunkIndex: Number(row.chunk_index),
      excerpt: row.excerpt,
      similarityScore: Number(Number(row.similarity_score).toFixed(4)),
    }));
  }

  async countArticles(): Promise<number> {
    return this.articlesRepository.count();
  }
}
