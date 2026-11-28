const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { autoUpdater } = require('electron-updater');

let previewProcess;
let mainWindow;
const REMOTE_EDITOR_URL = process.env.IMGUI_STUDIO_EDITOR_URL || 'https://imguistudio-bbvz3mgp.manus.space/';
const layoutPath = path.join(app.getPath('userData'), 'imgui-studio-layout.json');

function setupCompleteUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  const updateLog = (message) => {
    try { fs.appendFileSync(path.join(app.getPath('userData'), 'update.log'), `${new Date().toISOString()} ${message}\n`); } catch (_) {}
  };
  autoUpdater.on('checking-for-update', () => updateLog('Verificando GitHub Releases'));
  autoUpdater.on('update-available', (info) => {
    updateLog(`Atualização encontrada: ${info.version}`);
    dialog.showMessageBox({
      type: 'info',
      title: 'Atualização encontrada',
      message: `ImGui Studio ${info.version} está disponível.`,
      detail: 'O instalador completo será baixado em segundo plano. Você pode continuar usando o editor.',
      buttons: ['Baixar atualização']
    }).catch(() => {});
  });
  autoUpdater.on('update-not-available', (info) => updateLog(`Já está atualizado: ${info.version}`));
  autoUpdater.on('update-downloaded', () => {
    updateLog('Atualização baixada e pronta para instalar');
    dialog.showMessageBox({
      type: 'info',
      title: 'ImGui Studio atualizado',
      message: 'Uma atualização completa foi baixada.',
      detail: 'O editor, o Electron e o preview DirectX serão atualizados ao reiniciar.',
      buttons: ['Reiniciar agora', 'Depois'],
      defaultId: 0
    }).then(({ response }) => {
      if (response === 0) autoUpdater.quitAndInstall(false, true);
    }).catch(() => {});
  });
  autoUpdater.on('error', (error) => {
    const message = error instanceof Error ? error.message : String(error);
    updateLog(`Erro: ${message}`);
    dialog.showErrorBox('Atualização do ImGui Studio', `Não foi possível verificar a atualização no GitHub.\n\n${message}`);
  });
  setTimeout(() => autoUpdater.checkForUpdates().catch((error) => updateLog(`Falha na verificação: ${error.message || error}`)), 4000);
}

function startNativePreview(window) {
  const executable = app.isPackaged
    ? path.join(process.resourcesPath, 'imgui-studio-preview.exe')
    : path.join(__dirname, '..', 'native-preview', 'build', 'Release', 'imgui-studio-preview.exe');
  if (!fs.existsSync(executable)) return;
  const nativeHandle = window.getNativeWindowHandle();
  const handleValue = nativeHandle.length >= 8 ? nativeHandle.readBigUInt64LE(0) : BigInt(nativeHandle.readUInt32LE(0));
  previewProcess = spawn(executable, [`--parent-hwnd=0x${handleValue.toString(16)}`, `--layout=${layoutPath}`], { detached: false, stdio: 'ignore' });
}

function restartNativePreview() {
  if (!mainWindow) return;
  if (previewProcess && !previewProcess.killed) previewProcess.kill();
  setTimeout(() => startNativePreview(mainWindow), 250);
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#080b0e',
    webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.cjs') }
  });
  mainWindow = window;
  const packagedEditor = path.join(__dirname, 'editor-dist', 'index.html');
  const developmentEditor = path.join(__dirname, '..', 'dist', 'index.html');
  const localEditor = fs.existsSync(packagedEditor) ? packagedEditor : developmentEditor;
  if (!app.isPackaged) {
    window.loadFile(localEditor);
  } else {
    let usedOfflineFallback = false;
    window.webContents.on('did-fail-load', () => {
      if (usedOfflineFallback) return;
      usedOfflineFallback = true;
      window.loadFile(localEditor);
    });
    window.loadURL(`${REMOTE_EDITOR_URL}?desktop=1`);
  }
  startNativePreview(window);
}

ipcMain.handle('save-layout', (_event, layout) => {
  fs.mkdirSync(path.dirname(layoutPath), { recursive: true });
  fs.writeFileSync(layoutPath, JSON.stringify(layout, null, 2), 'utf8');
  restartNativePreview();
  return true;
});

app.whenReady().then(() => {
  createWindow();
  setupCompleteUpdates();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { if (previewProcess && !previewProcess.killed) previewProcess.kill(); });

process.on('uncaughtException', (error) => {
  dialog.showErrorBox('ImGui Studio', error instanceof Error ? error.message : String(error));
});
