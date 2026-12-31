import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('erpApi', {
  isElectron: true,
  authStatus: () => ipcRenderer.invoke('erp:authStatus'),
  claimPrincipal: (payload: { username: string; fullName: string; password: string }) =>
    ipcRenderer.invoke('erp:claimPrincipal', payload),
  login: (payload: { username: string; password: string; loginPortal?: 'principal' | 'staff' }) =>
    ipcRenderer.invoke('erp:login', payload),
  loginWithGoogle: (payload: { idToken: string; schoolId?: string; loginPortal?: 'principal' | 'staff' }) =>
    ipcRenderer.invoke('erp:loginWithGoogle', payload),
  logout: (token: string) => ipcRenderer.invoke('erp:logout', token),
  rpc: (token: string, action: string, payload?: any) =>
    ipcRenderer.invoke('erp:rpc', { token, action, payload }),
  printDocument: (options?: { landscape?: boolean; suggestedFileName?: string }) =>
    ipcRenderer.invoke('erp:print', options),
  printToPdf: (options?: { landscape?: boolean; suggestedFileName?: string }) =>
    ipcRenderer.invoke('erp:printToPdf', options),
  exportBackupFile: (backupId: number) =>
    ipcRenderer.invoke('erp:exportBackupFile', backupId),
  setPendingCloudSync: (pending: boolean) =>
    ipcRenderer.send('erp:setPendingCloudSync', pending),
  confirmCloseWindow: () =>
    ipcRenderer.invoke('erp:confirmCloseWindow'),
  onCloseRequested: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on('erp:closeRequested', handler);
    return () => ipcRenderer.removeListener('erp:closeRequested', handler);
  },
});
