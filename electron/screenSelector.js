import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAPTURE_TIMEOUT_MS = 10_000;

let activeSelectorWin = null;
let activeCleanup = null;

function restoreOverlayWindow(overlayWin, prevOpacity = 1) {
  if (!overlayWin || overlayWin.isDestroyed()) return;
  try {
    overlayWin.setOpacity(Math.max(0.01, Math.min(1, Number.isFinite(prevOpacity) ? prevOpacity : 1)));
  } catch { /* ignore */ }
  try {
    if (!overlayWin.isVisible()) overlayWin.showInactive();
  } catch { /* ignore */ }
  try {
    // Re-arm click-through forwarding cleanly so PointerDirector can re-evaluate hit-testing without getting stuck.
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
  } catch { /* ignore */ }
  try {
    if (overlayWin.isFocusable()) overlayWin.setFocusable(false);
  } catch { /* ignore */ }
}

/**
 * Opens a TRUE transparent region selection overlay over the LIVE desktop on the display under the cursor.
 * No frozen screenshot is shown during selection.
 * Explicit lifecycle: idle -> selecting -> capturing -> completed | cancelled | error.
 * Guaranteed cleanup restores overlayWin visibility, opacity, focusability, and mouse pass-through on EVERY exit path.
 */
export async function selectScreenRegion({ overlayWin = null, onStateChange = null } = {}) {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
  if (activeSelectorWin && !activeSelectorWin.isDestroyed()) {
    try { activeSelectorWin.destroy(); } catch { /* ignore */ }
    activeSelectorWin = null;
  }

  const emitState = (state) => {
    try { onStateChange?.(state); } catch { /* ignore */ }
  };

  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint) || screen.getPrimaryDisplay();
  const hadOverlay = Boolean(overlayWin && !overlayWin.isDestroyed());
  const initialOpacity = hadOverlay ? (() => {
    try { return overlayWin.getOpacity(); } catch { return 1; }
  })() : 1;

  emitState('selecting');

  return new Promise((resolve) => {
    let settled = false;
    let confirming = false;
    let captureTimer = null;

    const clearTimer = () => {
      if (captureTimer) {
        clearTimeout(captureTimer);
        captureTimer = null;
      }
    };

    const finish = (result, finalState = 'cancelled') => {
      if (settled) return;
      settled = true;
      clearTimer();
      emitState(finalState);
      if (activeCleanup) {
        const fn = activeCleanup;
        activeCleanup = null;
        fn();
      }
      restoreOverlayWindow(overlayWin, initialOpacity);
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

    const destroySelector = () => {
      if (selectorWin.isDestroyed()) return;
      try { selectorWin.setIgnoreMouseEvents(true); } catch { /* ignore */ }
      try { selectorWin.setOpacity(0); } catch { /* ignore */ }
      try { selectorWin.hide(); } catch { /* ignore */ }
      try { selectorWin.destroy(); } catch { /* ignore */ }
    };

    const captureLiveRegion = async (rect) => {
      emitState('capturing');

      const targetDisplay = screen.getDisplayMatching({
        x: Math.round(display.bounds.x + rect.x),
        y: Math.round(display.bounds.y + rect.y),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height)),
      }) || display;

      const scaleFactor = targetDisplay.scaleFactor || 1;
      const targetWidth = Math.max(640, Math.round(targetDisplay.size.width * scaleFactor));
      const targetHeight = Math.max(360, Math.round(targetDisplay.size.height * scaleFactor));

      try {
        // Hide selector overlay AND companion overlay so zero app chrome appears in the capture.
        if (!selectorWin.isDestroyed()) {
          try { selectorWin.setIgnoreMouseEvents(true); } catch { /* ignore */ }
          try { selectorWin.setOpacity(0); } catch { /* ignore */ }
          try { selectorWin.hide(); } catch { /* ignore */ }
        }
        if (hadOverlay && !overlayWin.isDestroyed()) {
          try { overlayWin.setOpacity(0); } catch { /* ignore */ }
        }

        // Allow desktop compositor to settle with overlays completely hidden.
        await new Promise((r) => setTimeout(r, 90));

        const getSourcesWithTimeout = () => new Promise((res, rej) => {
          captureTimer = setTimeout(() => {
            rej(new Error('Screen capture timed out. Please try again.'));
          }, CAPTURE_TIMEOUT_MS);
          desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: targetWidth, height: targetHeight },
            fetchWindowIcons: false,
          }).then((out) => {
            clearTimer();
            res(out);
          }, (err) => {
            clearTimer();
            rej(err);
          });
        });

        const sources = await getSourcesWithTimeout();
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
        clearTimer();
        restoreOverlayWindow(overlayWin, initialOpacity);
      }
    };

    const onConfirm = async (event, rect) => {
      if (event.sender !== selectorWin.webContents) return;
      if (confirming || settled) return;
      confirming = true;
      if (!rect || rect.width < 8 || rect.height < 8) {
        finish({ cancelled: true }, 'cancelled');
        return;
      }
      try {
        const result = await captureLiveRegion(rect);
        finish(result, 'completed');
      } catch (err) {
        finish({ cancelled: true, error: err?.message || 'Screen capture failed.' }, 'error');
      }
    };

    const onCancel = (event) => {
      if (event.sender !== selectorWin.webContents) return;
      finish({ cancelled: true }, 'cancelled');
    };

    const onClosed = () => finish({ cancelled: true }, 'cancelled');
    const onCrash = () => finish({ cancelled: true, error: 'Selection overlay closed unexpectedly.' }, 'error');

    ipcMain.on('selector:confirm', onConfirm);
    ipcMain.on('selector:cancel', onCancel);
    selectorWin.on('closed', onClosed);
    selectorWin.webContents.on('render-process-gone', onCrash);
    selectorWin.on('unresponsive', onCrash);

    activeCleanup = () => {
      ipcMain.removeListener('selector:confirm', onConfirm);
      ipcMain.removeListener('selector:cancel', onCancel);
      if (!selectorWin.isDestroyed()) {
        selectorWin.removeListener('closed', onClosed);
        selectorWin.removeListener('unresponsive', onCrash);
        selectorWin.webContents.removeListener('render-process-gone', onCrash);
      }
      destroySelector();
      if (activeSelectorWin === selectorWin) activeSelectorWin = null;
    };

    selectorWin.webContents.once('did-finish-load', () => {
      if (!selectorWin.isDestroyed() && !settled) {
        selectorWin.show();
        selectorWin.focus();
      }
    });

    selectorWin.loadFile(path.join(__dirname, 'selector.html')).catch(() => {
      finish({ cancelled: true, error: 'Could not open screen selector.' }, 'error');
    });
  });
}
