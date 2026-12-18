import 'reflect-metadata';
import path from 'node:path';
import { DataSource } from 'typeorm';

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://newsops:newsops@localhost:5432/newsops';

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: databaseUrl,
  entities: [path.join(import.meta.dirname, '../modules/**/*.entity.{ts,js}')],
  migrations: [path.join(import.meta.dirname, 'migrations/*.{ts,js}')],
  synchronize: false,
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});

export default AppDataSource;
