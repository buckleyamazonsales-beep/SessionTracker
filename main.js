const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

function createWindow() {
  const win = new BrowserWindow({
    width: 350,
    height: 480,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  
  win.loadFile('index.html');
  
  // Optional: open dev tools for debugging
  // win.webContents.openDevTools({ mode: 'detach' });
}

app.whenReady().then(() => {
  createWindow();

  // Check for updates quietly in the background
  autoUpdater.checkForUpdatesAndNotify();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Auto-updater event listeners
autoUpdater.on('update-downloaded', (info) => {
  // Force the user to update
  dialog.showMessageBox({
    type: 'warning',
    title: 'Mandatory Update',
    message: 'A required update has been downloaded. The application will now restart to apply it.',
    buttons: ['Restart & Update']
  }).then(() => {
    autoUpdater.quitAndInstall();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC handler to close the app from the frameless UI
ipcMain.on('close-app', () => {
  app.quit();
});
