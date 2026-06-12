import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('ssh_keys')
export class SshKey {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ default: 'ed25519' })
  type: string;

  @Column({ type: 'text' })
  publicKey: string;

  @Column({ type: 'text', nullable: true })
  privateKeyEncrypted: string;

  @Column({ nullable: true })
  fingerprint: string;

  @CreateDateColumn()
  createdAt: Date;
}
