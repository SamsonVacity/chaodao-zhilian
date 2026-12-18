import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddTerminalHostColumns1781100100000 implements MigrationInterface {
  name = 'AddTerminalHostColumns1781100100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('ssh_hosts');
    if (!table) return;

    const existingColumns = new Set(table.columns.map((column) => column.name));
    const additions: Array<{ names: string[]; column: TableColumn }> = [
      { names: ['tags'], column: new TableColumn({ name: 'tags', type: 'text', isNullable: true }) },
      {
        names: ['isFavorite', 'is_favorite'],
        column: new TableColumn({ name: 'isFavorite', type: 'boolean', default: false }),
      },
      {
        names: ['createdBy', 'created_by'],
        column: new TableColumn({ name: 'createdBy', type: 'varchar', length: '100', isNullable: true }),
      },
    ];

    for (const addition of additions) {
      if (!addition.names.some((name) => existingColumns.has(name))) {
        await queryRunner.addColumn('ssh_hosts', addition.column);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "ssh_hosts" DROP COLUMN IF EXISTS "createdBy"`);
    await queryRunner.query(`ALTER TABLE "ssh_hosts" DROP COLUMN IF EXISTS "isFavorite"`);
    await queryRunner.query(`ALTER TABLE "ssh_hosts" DROP COLUMN IF EXISTS "tags"`);
  }
}
