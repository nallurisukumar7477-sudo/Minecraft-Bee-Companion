import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let activeSelectorWin = null;
let activeCleanup = null;

/**
 * Opens a dedicated full-display region selection overlay on the display under the cursor.
 * Captures the display cleanly into RAM first so the overlay itself is never captured.
 * Resolves to { cancelled: true } or { cancelled: false, base64, dataUrl, width, height, bytes, capturedAt }.
 */
export async function selectScreenRegion({ overlayWin = null } = {}) {
  if (activeSelectorWin && !activeSelectorWin.isDestroyed()) {
    try { activeSelectorWin.close(); } catch { /* ignore */ }
  }
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint) || screen.getPrimaryDisplay();
  const scaleFactor = display.scaleFactor || 1;
  const targetWidth = Math.max(640, Math.round(display.size.width * scaleFactor));
  const targetHeight = Math.max(360, Math.round(display.size.height * scaleFactor));

  // Briefly hide our companion overlay while grabbing the background frame so it doesn't block selection.
  const hadOverlay = overlayWin && !overlayWin.isDestroyed();
  let prevOpacity = 1;
  if (hadOverlay) {
    try {
      prevOpacity = overlayWin.getOpacity();
      overlayWin.setOpacity(0);
    } catch { /* ignore */ }
  }

  let fullImg = null;
  try {
    // Allow one brief compositor tick for opacity change to settle.
    await new Promise((r) => setTimeout(r, 60));
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: targetWidth, height: targetHeight },
      fetchWindowIcons: false,
    });
    if (!sources || sources.length === 0) {
      throw new Error('No screen capture source available.');
    }
    const displayId = String(display.id);
    const source = sources.find((s) => s.display_id === displayId) || sources[0];
    fullImg = source.thumbnail;
    if (!fullImg || fullImg.isEmpty()) {
      throw new Error('Screen capture returned empty.');
    }
  } finally {
    if (hadOverlay) {
      try { overlayWin.setOpacity(prevOpacity); } catch { /* ignore */ }
    }
  }

  const imgSize = fullImg.getSize();
  const bgDataUrl = fullImg.toDataURL();

  return new Promise((resolve) => {
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
      }
      fullImg = null;
      resolve(result);
    };

    const selectorWin = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'selectorPreload.cjs'),
        contextIsolation: true,
        sandbox: true,
      },
    });
    activeSelectorWin = selectorWin;
    selectorWin.setAlwaysOnTop(true, 'screen-saver');

    const onConfirm = (event, rect) => {
      if (event.sender !== selectorWin.webContents) return;
      if (!rect || !fullImg || rect.width < 8 || rect.height < 8) {
        finish({ cancelled: true });
        return;
      }
      const viewW = Math.max(1, Number(rect.viewWidth) || display.bounds.width);
      const viewH = Math.max(1, Number(rect.viewHeight) || display.bounds.height);
      const scaleX = imgSize.width / viewW;
      const scaleY = imgSize.height / viewH;

      const x = Math.max(0, Math.min(imgSize.width - 1, Math.round(rect.x * scaleX)));
      const y = Math.max(0, Math.min(imgSize.height - 1, Math.round(rect.y * scaleY)));
      const width = Math.max(1, Math.min(imgSize.width - x, Math.round(rect.width * scaleX)));
      const height = Math.max(1, Math.min(imgSize.height - y, Math.round(rect.height * scaleY)));

      const cropped = fullImg.crop({ x, y, width, height });
      const pngBuffer = cropped.toPNG();
      const base64 = pngBuffer.toString('base64');
      const size = cropped.getSize();

      finish({
        cancelled: false,
        base64,
        dataUrl: `data:image/png;base64,${base64}`,
        width: size.width,
        height: size.height,
        bytes: pngBuffer.length,
        capturedAt: new Date().toISOString(),
      });
    };

    const onCancel = (event) => {
      if (event.sender !== selectorWin.webContents) return;
      finish({ cancelled: true });
    };

    const onClosed = () => finish({ cancelled: true });

    ipcMain.on('selector:confirm', onConfirm);
    ipcMain.on('selector:cancel', onCancel);
    selectorWin.on('closed', onClosed);

    activeCleanup = () => {
      ipcMain.removeListener('selector:confirm', onConfirm);
      ipcMain.removeListener('selector:cancel', onCancel);
      selectorWin.removeListener('closed', onClosed);
      if (!selectorWin.isDestroyed()) {
        try { selectorWin.close(); } catch { /* ignore */ }
      }
      if (activeSelectorWin === selectorWin) activeSelectorWin = null;
    };

    selectorWin.webContents.once('did-finish-load', () => {
      if (!selectorWin.isDestroyed()) {
        selectorWin.webContents.send('selector:init', { bgDataUrl });
        selectorWin.show();
        selectorWin.focus();
      }
    });

    selectorWin.loadFile(path.join(__dirname, 'selector.html')).catch(() => {
      finish({ cancelled: true });
    });
  });
}
