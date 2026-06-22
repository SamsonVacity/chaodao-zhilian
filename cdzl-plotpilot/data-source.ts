import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env') });

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || '192.168.31.168',
  port: parseInt(process.env.DB_PORT || '5433', 10),
  username: process.env.DB_USERNAME || 'superlink',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE || 'superlink',
  entities: [path.join(__dirname, 'src/**/*.entity{.ts,.js}')],
  migrations: [path.join(__dirname, 'src/migrations/*{.ts,.js}')],
  migrationsTableName: 'plotpilot_migrations',
  synchronize: false,
  logging: true,
});
