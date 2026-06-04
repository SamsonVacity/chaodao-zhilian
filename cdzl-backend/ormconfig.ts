const { DataSource } = require('typeorm');
require('dotenv').config({ path: '.env.dev' });
require('dotenv').config({ path: '.env' });

module.exports = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || '192.168.31.168',
  port: parseInt(process.env.DB_PORT || '5433'),
  username: process.env.DB_USERNAME || 'superlink',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_DATABASE || 'superlink',
  entities: ['src/**/*.entity.ts'],
  migrations: ['src/migrations/*.ts'],
  synchronize: false,
});
