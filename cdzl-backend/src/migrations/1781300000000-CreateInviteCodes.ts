import { MigrationInterface, QueryRunner, Table } from "typeorm";

export class CreateInviteCodes1781300000000 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        const exists = await queryRunner.getTable('invite_codes');
        if (exists) {
            console.log('  invite_codes table already exists, skipping');
            return;
        }

        await queryRunner.createTable(new Table({
            name: 'invite_codes',
            columns: [
                { name: 'id', type: 'int', isPrimary: true, generationStrategy: 'increment' },
                { name: 'code', type: 'varchar', length: '32', isUnique: true },
                { name: 'createdBy', type: 'varchar', length: '64', isNullable: true },
                { name: 'maxUses', type: 'int', default: 1 },
                { name: 'usedCount', type: 'int', default: 0 },
                { name: 'isActive', type: 'boolean', default: true },
                { name: 'remark', type: 'varchar', length: '200', isNullable: true },
                { name: 'expiresAt', type: 'timestamp', isNullable: true },
                { name: 'lastUsedAt', type: 'timestamp', isNullable: true },
                { name: 'createdAt', type: 'timestamp', default: 'NOW()' },
                { name: 'updatedAt', type: 'timestamp', default: 'NOW()' },
            ],
        }), true);
        console.log('  + invite_codes table created');
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('invite_codes', true);
    }
}
