import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { ErpGateway } from '../shared/services/erpGateway';
import { resolveVerifiedCloudRole, verifyFirebaseGoogleToken } from '../shared/services/googleAuthVerifier';

let mainWindow: BrowserWindow | null = null;
let gateway: ErpGateway;
let staticServer: http.Server | null = null;
let isForceClosing = false;
let hasPendingCloudSync = false;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

let staticPort: number | null = null;

function startDistStaticServer(distDir: string): Promise<number> {
  if (staticServer && staticPort !== null) {
    return Promise.resolve(staticPort);
  }
  const resolvedDistDir = path.resolve(distDir);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const safeRel = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
        let filePath = path.resolve(
          resolvedDistDir,
          safeRel === '/' || safeRel === '\\' ? 'index.html' : safeRel.replace(/^[/\\]+/, '')
        );

        if (!filePath.startsWith(resolvedDistDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(resolvedDistDir, 'index.html');
        }

        const ext = path.extname(filePath).toLowerCase();
        fs.readFile(filePath, (err, data) => {
          if (err) {
            res.writeHead(500);
            res.end('Internal Error');
            return;
          }
          res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
          res.end(data);
        });
      } catch {
        res.writeHead(500);
        res.end('Internal Error');
      }
    });

    server.on('error', reject);
    server.listen(0, 'localhost', () => {
      staticServer = server;
      const addr = server.address();
      if (addr && typeof addr !== 'string') {
        staticPort = addr.port;
        resolve(addr.port);
      } else {
        reject(new Error('Failed to resolve static server port.'));
      }
    });
  });
}

function getAppDataDir(): string {
  // Always store SQLite database, backups, and documents outside the application installation directory
  if (process.platform === 'win32' && process.env.APPDATA) {
    return path.join(process.env.APPDATA, 'SGTBPlatinumSchoolERP');
  }
  return path.join(app.getPath('userData'), 'SGTBPlatinumSchoolERP');
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'SHRI GURU TEG BAHADUR PLATINUM SCHOOL — ERP (2026–2027)',
    backgroundColor: '#0b1f3a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }: { url: string }) => {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      const isTrustedAuthPopup =
        parsed.protocol === 'https:' &&
        (host === 'accounts.google.com' ||
          host.endsWith('.firebaseapp.com') ||
          host.endsWith('.googleapis.com') ||
          host === 'apis.google.com');
      if (isTrustedAuthPopup) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              webSecurity: true,
            },
          },
        };
      }
    } catch {
      // Deny malformed popup URLs
    }
    return { action: 'deny' };
  });

  if (process.env.ELECTRON_DEV_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_DEV_URL);
  } else {
    const distDir = path.join(__dirname, '..', 'dist');
    const port = await startDistStaticServer(distDir);
    await mainWindow.loadURL(`http://localhost:${port}/`);
  }

  mainWindow.webContents.on('context-menu', (_e: unknown, props: { isEditable?: boolean; editFlags?: { canCopy?: boolean } }) => {
    const { Menu } = require('electron');
    const menu = Menu.buildFromTemplate([
      { role: 'cut', label: 'Cut', enabled: props.isEditable },
      { role: 'copy', label: 'Copy', enabled: props.editFlags?.canCopy },
      { role: 'paste', label: 'Paste', enabled: props.isEditable },
      { type: 'separator' },
      { role: 'selectAll', label: 'Select All' },
    ]);
    menu.popup();
  });

  mainWindow.on('close', (event: { preventDefault: () => void }) => {
    if (!isForceClosing && hasPendingCloudSync && mainWindow && !mainWindow.isDestroyed()) {
      event.preventDefault();
      mainWindow.webContents.send('erp:closeRequested');
    }
  });

  mainWindow.on('closed', () => {
    isForceClosing = false;
    hasPendingCloudSync = false;
    mainWindow = null;
  });
}

function registerIpcHandlers() {
  ipcMain.handle('erp:authStatus', () => {
    const profile = gateway.core.getSchoolProfile();
    return {
      hasClaimedAdmin: gateway.auth.hasClaimedAdmin(),
      hasPrincipalAccount: gateway.auth.hasPrincipalAccount(),
      isUsingDefaultAdmin: gateway.auth.isUsingDefaultAdmin(),
      schoolName: profile.schoolName,
      shortName: profile.shortName,
      address: profile.address,
      principalName: profile.principalName,
      principalPhotoData: profile.principalPhotoData || '',
    };
  });

  ipcMain.handle('erp:claimPrincipal', (_event: unknown, payload: any) => {
    return gateway.auth.claimInitialAdmin(payload);
  });

  ipcMain.handle('erp:login', (_event: unknown, payload: any) => {
    const portal =
      payload?.loginPortal === 'principal' || payload?.loginPortal === 'staff'
        ? payload.loginPortal
        : undefined;
    return gateway.auth.login(payload?.username, payload?.password, portal);
  });

  ipcMain.handle(
    'erp:loginWithGoogle',
    async (_event: unknown, payload: { idToken: string; schoolId?: string; loginPortal?: 'principal' | 'staff' }) => {
      const verified = await verifyFirebaseGoogleToken(String(payload?.idToken || ''));
      const cloudAccess = await resolveVerifiedCloudRole(
        String(payload?.idToken || ''),
        verified,
        payload?.schoolId
      );
      if (payload?.loginPortal === 'staff' && cloudAccess.role === 'Principal') {
        throw new Error(
          'This Google account is authorized as Principal only. Please sign in on the Principal Login tab.'
        );
      }
      const result = gateway.auth.loginOrProvisionGoogleUser({
        email: verified.email,
        fullName: verified.name,
        role: cloudAccess.role,
      });
      return {
        ...result,
        schoolId: cloudAccess.schoolId,
        cloudRole: cloudAccess.role,
        isSuperAdmin: cloudAccess.isSuperAdmin,
      };
    }
  );

  ipcMain.handle('erp:logout', (_event: unknown, token: string) => {
    if (token) gateway.auth.logout(token);
    return { ok: true };
  });

  ipcMain.handle('erp:rpc', (_event: unknown, req: { token: string; action: string; payload?: any }) => {
    const user = gateway.auth.verifyToken(req.token);
    if (!user) {
      throw new Error('Authentication required. Please sign in.');
    }
    return gateway.dispatch(req.action, req.payload, user);
  });

  ipcMain.handle(
    'erp:print',
    (_event: unknown, options?: { landscape?: boolean; suggestedFileName?: string }) => {
      if (!mainWindow) throw new Error('Main window unavailable.');
      return new Promise<{ ok: boolean; error?: string }>((resolve) => {
        mainWindow!.webContents.print(
          {
            silent: false,
            printBackground: true,
            landscape: Boolean(options?.landscape),
            pageSize: 'A4',
            margins: { marginType: 'printableArea' },
          },
          (success: boolean, failureReason: string) => {
            if (success) {
              resolve({ ok: true });
            } else {
              resolve({ ok: false, error: failureReason || 'cancelled' });
            }
          }
        );
      });
    }
  );

  ipcMain.handle(
    'erp:printToPdf',
    async (_event: unknown, options?: { landscape?: boolean; suggestedFileName?: string }) => {
      if (!mainWindow) throw new Error('Main window unavailable.');
      const pdfBuffer = await mainWindow.webContents.printToPDF({
        printBackground: true,
        landscape: Boolean(options?.landscape),
        pageSize: 'A4',
        margins: { top: 0.35, bottom: 0.35, left: 0.35, right: 0.35 },
      });
      const saveResult = await dialog.showSaveDialog(mainWindow, {
        title: 'Export PDF Document',
        defaultPath: options?.suggestedFileName || 'SGTB_ERP_Report.pdf',
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
      if (saveResult.canceled || !saveResult.filePath) {
        return { canceled: true };
      }
      fs.writeFileSync(saveResult.filePath, pdfBuffer);
      return { canceled: false, filePath: saveResult.filePath };
    }
  );

  ipcMain.handle('erp:exportBackupFile', async (_event: unknown, backupId: number) => {
    if (!mainWindow) throw new Error('Main window unavailable.');
    const srcPath = gateway.ops.getBackupFilePath(backupId);
    const saveResult = await dialog.showSaveDialog(mainWindow, {
      title: 'Export School ERP Database Backup',
      defaultPath: path.basename(srcPath),
      filters: [{ name: 'SQLite Database Backup', extensions: ['db'] }],
    });
    if (saveResult.canceled || !saveResult.filePath) {
      return { canceled: true };
    }
    fs.copyFileSync(srcPath, saveResult.filePath);
    return { canceled: false, filePath: saveResult.filePath };
  });

  ipcMain.on('erp:setPendingCloudSync', (_event: unknown, pending: boolean) => {
    hasPendingCloudSync = Boolean(pending);
  });

  ipcMain.handle('erp:confirmCloseWindow', () => {
    isForceClosing = true;
    hasPendingCloudSync = false;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.close();
    }
    return { ok: true };
  });
}

app.whenReady().then(async () => {
  const dataDir = getAppDataDir();
  gateway = new ErpGateway(dataDir);
  // Automatic daily startup backup (once per day) without overwriting existing backups
  try {
    const todayPrefix = `sgtb-erp-automatic-${new Date().toISOString().slice(0, 10)}`;
    const existing = gateway.ops.listBackups().backups as Array<{ fileName: string }>;
    if (!existing.some((b) => b.fileName.startsWith(todayPrefix))) {
      gateway.ops.createBackup('Automatic', 'System Startup');
    }
  } catch {
    // Non-fatal startup backup safeguard
  }
  registerIpcHandlers();
  await createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('will-quit', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
    staticPort = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
