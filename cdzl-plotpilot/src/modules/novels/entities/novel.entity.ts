import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('plot_novels')
export class Novel {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** 多用户隔离关键字段 */
  @Column({ type: 'uuid', name: 'user_id' })
  userId: string;

  @Column({ type: 'varchar', length: 500 })
  title: string;

  @Column({ type: 'varchar', length: 200 })
  slug: string;

  @Column({ type: 'varchar', length: 200, default: '未知作者' })
  author: string;

  @Column({ type: 'int', default: 0, name: 'target_chapters' })
  targetChapters: number;

  @Column({ type: 'text', default: '' })
  premise: string;

  @Column({
    type: 'varchar',
    length: 50,
    default: 'stopped',
    name: 'autopilot_status',
  })
  autopilotStatus: string;

  @Column({ type: 'int', default: 0, name: 'auto_approve_mode' })
  autoApproveMode: number;

  @Column({
    type: 'varchar',
    length: 50,
    default: 'planning',
    name: 'current_stage',
  })
  currentStage: string;

  @Column({ type: 'int', default: 0, name: 'current_act' })
  currentAct: number;

  @Column({ type: 'int', default: 0, name: 'current_chapter_in_act' })
  currentChapterInAct: number;

  @Column({ type: 'int', default: 9999, name: 'max_auto_chapters' })
  maxAutoChapters: number;

  @Column({ type: 'int', default: 0, name: 'current_auto_chapters' })
  currentAutoChapters: number;

  @Column({ type: 'int', default: 0, name: 'last_chapter_tension' })
  lastChapterTension: number;

  @Column({ type: 'int', default: 0, name: 'consecutive_error_count' })
  consecutiveErrorCount: number;

  @Column({ type: 'int', default: 0, name: 'current_beat_index' })
  currentBeatIndex: number;

  @Column({ type: 'int', default: 0, name: 'autopilot_run_epoch' })
  autopilotRunEpoch: number;

  @Column({ type: 'varchar', length: 100, default: '', name: 'active_pipeline_step' })
  activePipelineStep: string;

  @Column({ type: 'varchar', length: 100, default: '', name: 'active_pipeline_run_id' })
  activePipelineRunId: string;

  @Column({ type: 'varchar', length: 50, default: '', name: 'last_stable_stage' })
  lastStableStage: string;

  @Column({ type: 'int', default: 0, name: 'beats_completed' })
  beatsCompleted: number;

  @Column({ type: 'int', nullable: true, name: 'last_audit_chapter_number' })
  lastAuditChapterNumber: number;

  @Column({ type: 'double precision', nullable: true, name: 'last_audit_similarity' })
  lastAuditSimilarity: number;

  @Column({ type: 'int', default: 0, name: 'last_audit_drift_alert' })
  lastAuditDriftAlert: number;

  @Column({ type: 'int', default: 1, name: 'last_audit_narrative_ok' })
  lastAuditNarrativeOk: number;

  @Column({ type: 'timestamp', nullable: true, name: 'last_audit_at' })
  lastAuditAt: Date;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
