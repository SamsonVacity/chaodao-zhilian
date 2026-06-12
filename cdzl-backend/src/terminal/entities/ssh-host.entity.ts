import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('ssh_hosts')
export class SshHost {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column()
  hostname: string;

  @Column({ default: 22 })
  port: number;

  @Column({ default: 'root' })
  username: string;

  @Column({ nullable: true })
  authType: string;

  @Column({ nullable: true })
  keyId: string;

  @Column({ nullable: true })
  passwordEncrypted: string;

  @Column({ nullable: true })
  groupName: string;

  @Column({ nullable: true })
  remark: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
