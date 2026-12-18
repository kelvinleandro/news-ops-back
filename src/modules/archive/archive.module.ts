import { OpenAIEmbeddings } from '@langchain/openai';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { EnvConfig } from '../../config/env.schema.js';
import { ArchiveController } from './archive.controller.js';
import { ArchiveService, EMBEDDINGS_PROVIDER } from './archive.service.js';
import { EditorialArticle } from './entities/editorial-article.entity.js';
import { EditorialChunk } from './entities/editorial-chunk.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([EditorialArticle, EditorialChunk])],
  controllers: [ArchiveController],
  providers: [
    {
      provide: EMBEDDINGS_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvConfig, true>) =>
        new OpenAIEmbeddings({
          apiKey: config.get('OPENAI_API_KEY', { infer: true }),
          model: config.get('OPENAI_EMBEDDING_MODEL', { infer: true }),
        }),
    },
    ArchiveService,
  ],
  exports: [ArchiveService],
})
export class ArchiveModule {}
