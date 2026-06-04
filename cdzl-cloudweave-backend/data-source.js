const { DataSource } = require('typeorm');
const path = require('path');
require('dotenv').config();

module.exports = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || '192.168.31.168',
  port: parseInt(process.env.DB_PORT || '5433', 10),
  username: process.env.DB_USERNAME || 'superlink',
  password: process.env.DB_PASSWORD || 'Superlink@2026!',
  database: process.env.DB_DATABASE || 'superlink',
  entities: [path.join(__dirname, 'src/**/*.entity.ts')],
  migrations: [path.join(__dirname, 'src/migrations/*.ts')],
  synchronize: false,
});
