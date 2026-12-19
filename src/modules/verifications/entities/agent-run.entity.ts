import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import type {
  AgentName,
  ToolCallTelemetry,
} from '../../agents/telemetry.util.js';
import { Verification } from './verification.entity.js';

@Entity({ name: 'agent_runs' })
export class AgentRun {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_agent_runs_verification_id')
  @Column({ name: 'verification_id', type: 'uuid' })
  verificationId: string;

  @ManyToOne(() => Verification, (verification) => verification.agentRuns, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'verification_id' })
  verification: Relation<Verification>;

  @Column({ name: 'agent_name', type: 'varchar', length: 48 })
  agentName: AgentName;

  @Column({ type: 'varchar', length: 100 })
  model: string;

  @Column({ type: 'varchar', length: 20 })
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';

  @Column({ name: 'prompt_tokens', type: 'int', default: 0 })
  promptTokens: number;

  @Column({ name: 'completion_tokens', type: 'int', default: 0 })
  completionTokens: number;

  @Column({
    name: 'estimated_cost_usd',
    type: 'double precision',
    default: 0,
  })
  estimatedCostUsd: number;

  @Column({ name: 'latency_ms', type: 'int', default: 0 })
  latencyMs: number;

  @Column({ name: 'tool_calls', type: 'jsonb', default: () => "'[]'" })
  toolCalls: ToolCallTelemetry[];

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
