import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure data directory exists
const dataDir = path.resolve(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.resolve(dataDir, 'wholesale.db');

export const db: Database.Database = new Database(dbPath, {
  // verbose: process.env.NODE_ENV === 'development' ? console.log : undefined
});

// Configure SQLite for high concurrency and strict data integrity
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('synchronous = NORMAL');
db.pragma('temp_store = MEMORY');

console.log(`📦 [Database] SQLite initialized at: ${dbPath}`);
