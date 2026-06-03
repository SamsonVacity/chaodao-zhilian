import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('cw_writing_sessions')
export class WritingSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  projectId: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'int', default: 0 })
  wordsWritten: number;

  @Column({ type: 'int', default: 0 })
  chaptersModified: number;

  @CreateDateColumn()
  createdAt: Date;
}
