import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class MergeAdminBackend1780827991587 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.getTable('services');
        const permTable = await queryRunner.getTable('service_permissions');

        // services 表 — 添加 admin 独有的星标字段
        const serviceColumns: TableColumn[] = [
            new TableColumn({ name: 'description', type: 'text', isNullable: true }),
            new TableColumn({ name: 'internalEndpoint', type: 'varchar', length: '500', isNullable: true }),
            new TableColumn({ name: 'iconUrl', type: 'varchar', length: '500', isNullable: true }),
            new TableColumn({ name: 'sortOrder', type: 'int', default: 0 }),
            new TableColumn({ name: 'showOnStar', type: 'boolean', default: false }),
            new TableColumn({ name: 'starColor', type: 'varchar', length: '50', isNullable: true }),
            new TableColumn({ name: 'starColor2', type: 'varchar', length: '50', isNullable: true }),
            new TableColumn({ name: 'starIcon', type: 'varchar', length: '20', isNullable: true }),
            new TableColumn({ name: 'starSubtitle', type: 'varchar', length: '200', isNullable: true }),
        ];

        if (table) {
            for (const col of serviceColumns) {
                const existing = table.columns.find(c => c.name === col.name);
                if (!existing) {
                    await queryRunner.addColumn('services', col);
                    console.log(`  + services.${col.name}`);
                }
            }
        }

        // service_permissions 表 — 添加 grantedBy 字段
        if (permTable && !permTable.columns.find(c => c.name === 'grantedBy')) {
            await queryRunner.addColumn('service_permissions', new TableColumn({
                name: 'grantedBy',
                type: 'uuid',
                isNullable: true,
            }));
            console.log('  + service_permissions.grantedBy');
        }
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // 向下迁移：移除添加的列
        const colsToRemove = ['description', 'internalEndpoint', 'iconUrl', 'sortOrder',
            'showOnStar', 'starColor', 'starColor2', 'starIcon', 'starSubtitle'];
        for (const col of colsToRemove) {
            await queryRunner.dropColumn('services', col).catch(() => {});
        }
        await queryRunner.dropColumn('service_permissions', 'grantedBy').catch(() => {});
    }
}
