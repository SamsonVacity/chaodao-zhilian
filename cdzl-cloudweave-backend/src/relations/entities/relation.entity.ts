import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  ManyToOne, JoinColumn,
} from 'typeorm';
import { Project } from '../../projects/entities/project.entity';

@Entity('cw_character_relations')
export class CharacterRelation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  projectId: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project: Project;

  /** 源人物 ID */
  @Column({ type: 'uuid' })
  fromId: string;

  /** 目标人物 ID */
  @Column({ type: 'uuid' })
  toId: string;

  /** 关系类型（如：师徒、恋人、敌对、同门） */
  @Column({ type: 'varchar', length: 100 })
  relation: string;

  /** 关系描述 */
  @Column({ type: 'text', nullable: true })
  description: string;

  @CreateDateColumn()
  createdAt: Date;
}
