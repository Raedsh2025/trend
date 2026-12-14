import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from '../db/connection.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createDatabaseBackup(): { success: boolean; backupPath?: string; error?: string } {
  try {
    const backupDir = path.resolve(__dirname, '../../data/backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFileName = `wholesale-backup-${timestamp}.db`;
    const backupFilePath = path.join(backupDir, backupFileName);

    // SQLite online backup API
    db.backup(backupFilePath);

    console.log(`💾 [Backup] Database backup created successfully at: ${backupFilePath}`);
    return { success: true, backupPath: backupFilePath };
  } catch (err: unknown) {
    const error = err as Error;
    console.error('❌ [Backup] Failed to create database backup:', error);
    return { success: false, error: error.message };
  }
}
