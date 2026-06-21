import { Entity, Column, PrimaryColumn } from 'typeorm';

@Entity('plot_llm_config_meta')
export class LlmConfigMeta {
  @PrimaryColumn({ type: 'varchar', length: 200 })
  key: string;

  @Column({ type: 'text', default: '' })
  value: string;
}
