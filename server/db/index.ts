import { db } from './connection.ts';
import { runMigrations } from './migrations.ts';
import { runSeed } from './seed.ts';

export function initializeDatabase(): void {
  try {
    runMigrations();
    runSeed();
  } catch (error) {
    console.error('❌ [Database] Failed to initialize database:', error);
    throw error;
  }
}

export { db };
