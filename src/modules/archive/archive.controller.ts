import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../auth/auth.decorators.js';
import {
  type ArchiveSearchHit,
  ArchiveService,
  type IngestArticleResult,
} from './archive.service.js';

const ingestArticleSchema = z.object({
  title: z.string().min(5).max(300),
  url: z.url().max(500).optional(),
  publishedAt: z.iso.datetime(),
  author: z.string().min(2).max(120),
  content: z.string().min(30).max(100_000),
});

const searchArchiveSchema = z.object({
  q: z.string().min(2).max(500),
  limit: z.coerce.number().int().min(1).max(20).default(5),
});

type IngestArticleBody = z.infer<typeof ingestArticleSchema>;
type SearchArchiveQuery = z.infer<typeof searchArchiveSchema>;

@ApiTags('Editorial Archive (RAG)')
@ApiBearerAuth()
@Controller('archive')
export class ArchiveController {
  constructor(private readonly archiveService: ArchiveService) {}

  @Post('articles')
  @Roles('EDITOR')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Ingest an article into the editorial archive (chunking + embeddings)',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['title', 'publishedAt', 'author', 'content'],
      properties: {
        title: { type: 'string' },
        url: { type: 'string' },
        publishedAt: { type: 'string', format: 'date-time' },
        author: { type: 'string' },
        content: { type: 'string' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Article indexed in pgvector' })
  @ApiResponse({ status: 403, description: 'Only EDITOR can ingest articles' })
  async ingest(
    @Body({ schema: ingestArticleSchema }) body: IngestArticleBody,
  ): Promise<IngestArticleResult> {
    return this.archiveService.ingestArticle({
      ...body,
      publishedAt: new Date(body.publishedAt),
    });
  }

  @Get('search')
  @ApiOperation({
    summary: 'Semantic + lexical search over the editorial archive',
  })
  @ApiQuery({ name: 'q', required: true, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Ranked editorial excerpts' })
  async search(
    @Query({ schema: searchArchiveSchema }) query: SearchArchiveQuery,
  ): Promise<{ query: string; hits: ArchiveSearchHit[] }> {
    const hits = await this.archiveService.searchSimilar(query.q, query.limit);
    return { query: query.q, hits };
  }
}
