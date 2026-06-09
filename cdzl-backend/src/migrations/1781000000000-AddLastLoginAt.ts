import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class AddLastLoginAt1781000000000 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.getTable('users');
        if (table && !table.columns.find(c => c.name === 'lastLoginAt')) {
            await queryRunner.addColumn('users', new TableColumn({
                name: 'lastLoginAt',
                type: 'timestamp',
                isNullable: true,
            }));
            console.log('  + users.lastLoginAt');
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.getTable('users');
        if (table && table.columns.find(c => c.name === 'lastLoginAt')) {
            await queryRunner.dropColumn('users', 'lastLoginAt');
        }
    }
}
