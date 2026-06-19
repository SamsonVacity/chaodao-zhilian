import { MigrationInterface, QueryRunner, Table } from "typeorm";

export class CreateAnnouncements1781400000000 implements MigrationInterface {

    public async up(queryRunner: QueryRunner): Promise<void> {
        const exists = await queryRunner.getTable('announcements');
        if (exists) {
            console.log('  announcements table already exists, skipping');
            return;
        }

        await queryRunner.createTable(new Table({
            name: 'announcements',
            columns: [
                { name: 'id', type: 'int', isPrimary: true, isGenerated: true, generationStrategy: 'increment' },
                { name: 'title', type: 'varchar', length: '200' },
                { name: 'content', type: 'text' },
                { name: 'version', type: 'varchar', length: '20', isNullable: true },
                { name: 'type', type: 'varchar', length: '20', default: "'update'" },
                { name: 'isPublished', type: 'boolean', default: true },
                { name: 'isPinned', type: 'boolean', default: false },
                { name: 'commitRange', type: 'varchar', length: '100', isNullable: true },
                { name: 'readBy', type: 'text', default: "'[]'" },
                { name: 'createdAt', type: 'timestamp', default: 'NOW()' },
                { name: 'updatedAt', type: 'timestamp', default: 'NOW()' },
            ],
        }), true);
        console.log('  + announcements table created');
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('announcements', true);
    }
}
