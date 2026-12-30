import fs from 'fs';
import os from 'os';
import path from 'path';

export interface ErpStoragePaths {
  rootDir: string;
  databaseDir: string;
  databaseFile: string;
  backupsDir: string;
  documentsDir: string;
}

export function resolveErpStoragePaths(customBaseDir?: string): ErpStoragePaths {
  let rootDir: string;

  if (customBaseDir) {
    rootDir = path.resolve(customBaseDir);
  } else if (process.env.SGTB_ERP_DATA_DIR) {
    rootDir = path.resolve(process.env.SGTB_ERP_DATA_DIR);
  } else if (process.env.APPDATA && process.platform === 'win32') {
    // Windows Electron production path outside installation directory
    rootDir = path.join(process.env.APPDATA, 'SGTBPlatinumSchoolERP');
  } else if (process.versions && (process.versions as Record<string, string>).electron) {
    rootDir = path.join(os.homedir(), '.config', 'SGTBPlatinumSchoolERP');
  } else {
    // Local development / web preview workspace data directory
    rootDir = path.resolve(process.cwd(), 'data', 'SGTBPlatinumSchoolERP');
  }

  const databaseDir = path.join(rootDir, 'database');
  const backupsDir = path.join(rootDir, 'backups');
  const documentsDir = path.join(rootDir, 'documents');
  const databaseFile = path.join(databaseDir, 'sgtb_platinum_erp.db');

  for (const dir of [rootDir, databaseDir, backupsDir, documentsDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  return {
    rootDir,
    databaseDir,
    databaseFile,
    backupsDir,
    documentsDir,
  };
}
