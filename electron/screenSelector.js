import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let activeSelectorWin = null;
let activeCleanup = null;

/**
 * Opens a TRUE transparent region selection overlay over the LIVE desktop on the display under the cursor.
 * No frozen screenshot is shown during selection.
 * On Confirm, the selector overlay and companion overlay are hidden briefly so the compositor settles,
 * then the LATEST live desktop frame is captured into RAM and cropped accurately in physical pixels.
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

  return new Promise((resolve) => {
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (activeCleanup) {
        activeCleanup();
        activeCleanup = null;
      }
      resolve(result);
    };

    const selectorWin = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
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

    const captureLiveRegion = async (rect) => {
      const targetDisplay = screen.getDisplayMatching({
        x: Math.round(display.bounds.x + rect.x),
        y: Math.round(display.bounds.y + rect.y),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
      }) || display;

      const scaleFactor = targetDisplay.scaleFactor || 1;
      const targetWidth = Math.max(640, Math.round(targetDisplay.size.width * scaleFactor));
      const targetHeight = Math.max(360, Math.round(targetDisplay.size.height * scaleFactor));

      const hadOverlay = overlayWin && !overlayWin.isDestroyed();
      let prevOpacity = 1;

      try {
        // Hide selector overlay AND companion overlay so zero app chrome appears in the capture.
        if (!selectorWin.isDestroyed()) {
          selectorWin.setOpacity(0);
          selectorWin.hide();
        }
        if (hadOverlay) {
          prevOpacity = overlayWin.getOpacity();
          overlayWin.setOpacity(0);
        }

        // Allow desktop compositor to settle with overlays completely hidden.
        await new Promise((r) => setTimeout(r, 90));

        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: { width: targetWidth, height: targetHeight },
          fetchWindowIcons: false,
        });
        if (!sources || sources.length === 0) {
          throw new Error('No screen capture source available.');
        }

        const displayId = String(targetDisplay.id);
        const source = sources.find((s) => s.display_id === displayId) || sources[0];
        const fullImg = source.thumbnail;
        if (!fullImg || fullImg.isEmpty()) {
          throw new Error('Screen capture returned empty.');
        }

        const imgSize = fullImg.getSize();
        const viewW = Math.max(1, Number(rect.viewWidth) || display.bounds.width);
        const viewH = Math.max(1, Number(rect.viewHeight) || display.bounds.height);
        const scaleX = imgSize.width / viewW;
        const scaleY = imgSize.height / viewH;

        // Account for monitors with offset/negative coordinates if matched display differs.
        const offsetX = display.bounds.x - targetDisplay.bounds.x;
        const offsetY = display.bounds.y - targetDisplay.bounds.y;

        const x = Math.max(0, Math.min(imgSize.width - 1, Math.round((rect.x + offsetX) * scaleX)));
        const y = Math.max(0, Math.min(imgSize.height - 1, Math.round((rect.y + offsetY) * scaleY)));
        const width = Math.max(1, Math.min(imgSize.width - x, Math.round(rect.width * scaleX)));
        const height = Math.max(1, Math.min(imgSize.height - y, Math.round(rect.height * scaleY)));

        const cropped = fullImg.crop({ x, y, width, height });
        const pngBuffer = cropped.toPNG();
        const base64 = pngBuffer.toString('base64');
        const size = cropped.getSize();

        return {
          cancelled: false,
          base64,
          dataUrl: `data:image/png;base64,${base64}`,
          width: size.width,
          height: size.height,
          bytes: pngBuffer.length,
          capturedAt: new Date().toISOString(),
        };
      } finally {
        if (hadOverlay && !overlayWin.isDestroyed()) {
          try { overlayWin.setOpacity(prevOpacity); } catch { /* ignore */ }
        }
      }
    };

    const onConfirm = async (event, rect) => {
      if (event.sender !== selectorWin.webContents) return;
      if (!rect || rect.width < 8 || rect.height < 8) {
        finish({ cancelled: true });
        return;
      }
      try {
        const result = await captureLiveRegion(rect);
        finish(result);
      } catch (err) {
        finish({ cancelled: true, error: err?.message || 'Screen capture failed.' });
      }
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
        selectorWin.show();
        selectorWin.focus();
      }
    });

    selectorWin.loadFile(path.join(__dirname, 'selector.html')).catch(() => {
      finish({ cancelled: true });
    });
  });
}
