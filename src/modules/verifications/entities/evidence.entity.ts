import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import type { EvidenceSourceType } from '../../agents/schemas/agent-outputs.schema.js';
import { Claim } from './claim.entity.js';

@Entity({ name: 'evidences' })
export class Evidence {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_evidences_claim_id')
  @Column({ name: 'claim_id', type: 'uuid' })
  claimId: string;

  @ManyToOne(() => Claim, (claim) => claim.evidences, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'claim_id' })
  claim: Relation<Claim>;

  @Column({ name: 'source_type', type: 'varchar', length: 32 })
  sourceType: EvidenceSourceType;

  @Column({ name: 'source_name', type: 'varchar', length: 300 })
  sourceName: string;

  @Column({ name: 'source_ref', type: 'varchar', length: 500, default: '' })
  sourceRef: string;

  @Column({ type: 'text' })
  excerpt: string;

  @Column({ name: 'supports_claim', type: 'boolean', nullable: true })
  supportsClaim: boolean | null;

  @Column({
    name: 'contradiction_detected',
    type: 'boolean',
    default: false,
  })
  contradictionDetected: boolean;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  metadata: Record<string, unknown>;
}
