import { MigrationInterface, QueryRunner, Table } from "typeorm";

export class CreateAuditLogs1780980000000 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        const existing = await queryRunner.getTable('audit_logs');
        if (existing) return;

        await queryRunner.createTable(new Table({
            name: 'audit_logs',
            columns: [
                { name: 'id', type: 'uuid', isPrimary: true, isGenerated: true, generationStrategy: 'uuid' },
                { name: 'userId', type: 'uuid', isNullable: true },
                { name: 'action', type: 'varchar', length: '50' },
                { name: 'resource', type: 'varchar', length: '100' },
                { name: 'resourceId', type: 'varchar', length: '100', isNullable: true },
                { name: 'details', type: 'json', isNullable: true },
                { name: 'ip', type: 'varchar', length: '45', isNullable: true },
                { name: 'userAgent', type: 'varchar', length: '500', isNullable: true },
                { name: 'source', type: 'varchar', length: '20', isNullable: true, default: "'web'" },
                { name: 'createdAt', type: 'timestamp', default: 'now()' },
            ],
            foreignKeys: [
                {
                    columnNames: ['userId'],
                    referencedTableName: 'users',
                    referencedColumnNames: ['id'],
                    onDelete: 'SET NULL',
                },
            ],
        }), true);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('audit_logs', true);
    }
}
