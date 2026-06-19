import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class AddUserProfileFields1781200000000 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.getTable('users');
        if (!table) return;

        const columnsToAdd = [
            { name: 'phone', type: 'varchar', length: '20' },
            { name: 'bio', type: 'text', length: undefined },
            { name: 'location', type: 'varchar', length: '100' },
            { name: 'website', type: 'varchar', length: '500' },
        ];

        for (const col of columnsToAdd) {
            if (!table.columns.find(c => c.name === col.name)) {
                await queryRunner.addColumn('users', new TableColumn({
                    name: col.name,
                    type: col.type,
                    length: col.length,
                    isNullable: true,
                }));
                console.log(`  + users.${col.name}`);
            }
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.getTable('users');
        if (!table) return;

        for (const colName of ['phone', 'bio', 'location', 'website']) {
            if (table.columns.find(c => c.name === colName)) {
                await queryRunner.dropColumn('users', colName);
            }
        }
    }
}
