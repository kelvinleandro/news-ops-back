import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { EditorialChunk } from './editorial-chunk.entity.js';

@Entity({ name: 'editorial_articles' })
export class EditorialArticle {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 300 })
  title: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  url: string | null;

  @Column({ name: 'published_at', type: 'timestamptz' })
  publishedAt: Date;

  @Column({ type: 'varchar', length: 120 })
  author: string;

  @Column({ type: 'text' })
  content: string;

  @OneToMany(() => EditorialChunk, (chunk) => chunk.article)
  chunks: Relation<EditorialChunk>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
