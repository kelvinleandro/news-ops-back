import type { DataSource, Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { ArchiveService, type EmbeddingsClient } from './archive.service.js';
import type { EditorialArticle } from './entities/editorial-article.entity.js';
import { chunkText, toPgVectorLiteral } from './text-chunker.js';

describe('text-chunker', () => {
  it('returns empty array for blank text', () => {
    expect(chunkText('   \n  ')).toEqual([]);
  });

  it('returns a single chunk when text fits within chunkSize', () => {
    expect(chunkText('Texto curto de matéria.', { chunkSize: 100 })).toEqual([
      'Texto curto de matéria.',
    ]);
  });

  it('splits long text into overlapping chunks without losing content', () => {
    const sentence = 'Esta é uma frase de teste para chunking editorial. ';
    const longText = sentence.repeat(10);

    const chunks = chunkText(longText, { chunkSize: 160, overlap: 30 });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0].length).toBeLessThanOrEqual(160);
    expect(chunks[chunks.length - 1]).toContain('chunking editorial.');
  });

  it('formats vectors as pgvector literals', () => {
    expect(toPgVectorLiteral([0.1, -0.25, 1])).toBe('[0.1,-0.25,1]');
  });
});

describe('ArchiveService', () => {
  it('ingests an article, generates embeddings, and inserts chunks into pgvector', async () => {
    const savedArticle = {
      id: 'article-1',
      title: 'Título Teste',
      url: 'https://acervo.newsops.local/1',
      publishedAt: new Date('2024-03-14T15:30:00Z'),
      author: 'Mariana Costa',
      content: 'Conteúdo completo de matéria jornalística para teste.',
    };

    const managerQuery = vi.fn().mockResolvedValue([]);
    const manager = {
      create: vi.fn().mockReturnValue(savedArticle),
      save: vi.fn().mockResolvedValue(savedArticle),
      query: managerQuery,
    };

    const dataSource = {
      transaction: vi.fn(
        async (cb: (em: typeof manager) => Promise<unknown>) => cb(manager),
      ),
    } as unknown as DataSource;

    const embedDocuments = vi.fn().mockResolvedValue([[0.1, 0.2, 0.3]]);
    const embeddings: EmbeddingsClient = {
      embedDocuments,
      embedQuery: vi.fn(),
    };

    const repo = {} as Repository<EditorialArticle>;
    const service = new ArchiveService(repo, dataSource, embeddings);

    const result = await service.ingestArticle({
      title: savedArticle.title,
      url: savedArticle.url,
      publishedAt: savedArticle.publishedAt,
      author: savedArticle.author,
      content: savedArticle.content,
    });

    expect(result.id).toBe('article-1');
    expect(result.chunkCount).toBe(1);
    expect(embedDocuments).toHaveBeenCalledTimes(1);
    expect(managerQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO "editorial_chunks"'),
      expect.arrayContaining(['article-1', 0, savedArticle.content, '[0.1,0.2,0.3]']),
    );
  });

  it('searches similar chunks and maps rows to typed hits', async () => {
    const rawRows = [
      {
        article_id: 'article-1',
        title: 'Secretário descarta privatização',
        url: 'https://acervo.newsops.local/1',
        author: 'Mariana Costa',
        published_at: new Date('2024-03-14T15:30:00Z'),
        chunk_index: 0,
        excerpt: 'Sou totalmente contra a privatização do saneamento.',
        similarity_score: '0.912345',
      },
    ];

    const dataSource = {
      query: vi.fn().mockResolvedValue(rawRows),
    } as unknown as DataSource;

    const embedQuery = vi.fn().mockResolvedValue([0.5, 0.5]);
    const embeddings: EmbeddingsClient = {
      embedDocuments: vi.fn(),
      embedQuery,
    };

    const repo = {} as Repository<EditorialArticle>;
    const service = new ArchiveService(repo, dataSource, embeddings);

    const hits = await service.searchSimilar('privatização saneamento', 3);

    expect(embedQuery).toHaveBeenCalledWith('privatização saneamento');
    expect(hits).toEqual([
      {
        articleId: 'article-1',
        title: 'Secretário descarta privatização',
        url: 'https://acervo.newsops.local/1',
        author: 'Mariana Costa',
        publishedAt: '2024-03-14T15:30:00.000Z',
        chunkIndex: 0,
        excerpt: 'Sou totalmente contra a privatização do saneamento.',
        similarityScore: 0.9123,
      },
    ]);
  });
});
