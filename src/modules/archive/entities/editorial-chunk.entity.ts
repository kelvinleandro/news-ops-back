import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { EditorialArticle } from './editorial-article.entity.js';

@Entity({ name: 'editorial_chunks' })
export class EditorialChunk {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_editorial_chunks_article_id')
  @Column({ name: 'article_id', type: 'uuid' })
  articleId: string;

  @ManyToOne(() => EditorialArticle, (article) => article.chunks, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'article_id' })
  article: Relation<EditorialArticle>;

  @Column({ name: 'chunk_index', type: 'int' })
  chunkIndex: number;

  @Column({ type: 'text' })
  content: string;

  /**
   * Stored in PostgreSQL as vector(1536) via migration and queried with pgvector (<=>).
   * Kept as select: false so routine ORM loads do not deserialize large float vectors.
   */
  @Column({ type: 'text', nullable: true, select: false })
  embedding: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  metadata: Record<string, unknown>;
}
