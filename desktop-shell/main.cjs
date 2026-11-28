const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

let previewProcess;

function startNativePreview() {
  const executable = app.isPackaged
    ? path.join(process.resourcesPath, 'imgui-studio-preview.exe')
    : path.join(__dirname, '..', 'native-preview', 'build', 'Release', 'imgui-studio-preview.exe');
  if (!fs.existsSync(executable)) return;
  previewProcess = spawn(executable, [], { detached: true, stdio: 'ignore' });
  previewProcess.unref();
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#080b0e',
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  });
  const packagedEditor = path.join(__dirname, 'editor-dist', 'index.html');
  const developmentEditor = path.join(__dirname, '..', 'dist', 'index.html');
  window.loadFile(fs.existsSync(packagedEditor) ? packagedEditor : developmentEditor);
  startNativePreview();
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { if (previewProcess && !previewProcess.killed) previewProcess.kill(); });

process.on('uncaughtException', (error) => {
  dialog.showErrorBox('ImGui Studio', error instanceof Error ? error.message : String(error));
});
