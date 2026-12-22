import { spawn } from 'node:child_process';

const FILE_EXT_RE = /\b([A-Za-z0-9_.-]+\.(?:html?|css|scss|js|jsx|mjs|cjs|ts|tsx|py|java|c|cpp|h|cs|go|rs|php|rb|sql|json|xml|md|yaml|yml|sh|ps1|txt))\b/g;

const ERROR_LINE_RE = /(?:syntaxerror|typeerror|referenceerror|valueerror|indexerror|keyerror|nameerror|attributeerror|indentationerror|zerodivisionerror|traceback|exception|uncaught|error:|err_[a-z0-9_]+|failed|not defined|unexpected token|cannot read|is not a function|missing )/i;

/**
 * Persistent-style one-shot PowerShell script reading PNG base64 from stdin directly
 * into a WinRT InMemoryRandomAccessStream — zero screenshot files ever written to disk.
 * Groups words by vertical Y band so line numbers and code stay aligned on the same line.
 */
const PS_OCR_SCRIPT = `
$ErrorActionPreference = 'Stop'
$b64 = [Console]::In.ReadToEnd().Trim()
if (-not $b64) { Write-Output '{"ok":false,"error":"empty input"}'; exit 0 }
$bytes = [Convert]::FromBase64String($b64)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Foundation, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function AwaitOp($op, $type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(); return $t.Result }
$ras = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
$writer = New-Object Windows.Storage.Streams.DataWriter($ras)
$writer.WriteBytes($bytes)
$null = AwaitOp ($writer.StoreAsync()) ([uint32])
$null = AwaitOp ($writer.FlushAsync()) ([bool])
$ras.Seek(0)
$decoder = AwaitOp ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
$sbmp = AwaitOp ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $engine) { Write-Output '{"ok":false,"error":"no ocr engine"}'; exit 0 }
$ocr = AwaitOp ($engine.RecognizeAsync($sbmp)) ([Windows.Media.Ocr.OcrResult])
$words = @()
foreach ($ln in $ocr.Lines) {
  foreach ($w in $ln.Words) {
    $r = $w.BoundingRect
    $words += [PSCustomObject]@{ t = $w.Text; x = [math]::Round($r.X, 1); y = [math]::Round($r.Y, 1); h = [math]::Round($r.Height, 1) }
  }
}
$out = [PSCustomObject]@{ ok = $true; w = $sbmp.PixelWidth; h = $sbmp.PixelHeight; words = $words }
$out | ConvertTo-Json -Compress -Depth 4
`;

/** Reconstructs row-ordered lines from bounding-boxed OCR words, preserving approximate indentation. */
export function groupWordsIntoLines(words = []) {
  if (!Array.isArray(words) || words.length === 0) return [];
  const valid = words
    .filter((w) => w && typeof w.t === 'string' && w.t.length > 0 && Number.isFinite(w.x) && Number.isFinite(w.y))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  if (valid.length === 0) return [];

  const rows = [];
  for (const w of valid) {
    const h = Math.max(8, Number(w.h) || 14);
    const tol = h * 0.65;
    let best = null;
    let bestDist = Infinity;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 6); i--) {
      const dist = Math.abs(rows[i].avgY - w.y);
      if (dist <= tol && dist < bestDist) {
        best = rows[i];
        bestDist = dist;
      }
    }
    if (best) {
      best.words.push(w);
      best.avgY = (best.avgY * (best.words.length - 1) + w.y) / best.words.length;
    } else {
      rows.push({ avgY: w.y, words: [w] });
    }
  }

  return rows
    .sort((a, b) => a.avgY - b.avgY)
    .map((row) => {
      row.words.sort((a, b) => a.x - b.x);
      return row.words.map((w) => w.t).join(' ').trim();
    })
    .filter(Boolean);
}

/** Lightweight layout classifier from OCR lines. */
export function classifyScreenFromOcr(lines = []) {
  const joined = lines.join('\n');
  const lower = joined.toLowerCase();

  const tabs = [];
  const seenTabs = new Set();
  let match;
  FILE_EXT_RE.lastIndex = 0;
  while ((match = FILE_EXT_RE.exec(joined)) !== null) {
    const name = match[1];
    const key = name.toLowerCase();
    if (!seenTabs.has(key) && tabs.length < 12) {
      seenTabs.add(key);
      tabs.push(name);
    }
  }

  const errors = lines.filter((ln) => ERROR_LINE_RE.test(ln)).slice(0, 8);

  const hasBrowserEditor = /onecompiler|codepen|jsfiddle|replit|stackblitz|codesandbox|programiz|w3schools|leetcode|hackerrank|onlinegdb/i.test(lower);
  const hasIde = /visual studio code|vs code|vscode|intellij|pycharm|webstorm|sublime text|cursor|explorer\s+outline|problems\s+output\s+debug|launch\.json/i.test(lower);
  const hasTerminal = /powershell|windows powershell|command prompt|cmd\.exe|ps [a-z]:\\|\$ |c:\\users\\|npm run|node |python3? |git |bash/i.test(lower);
  const hasCodeTokens = /(?:<!doctype|<html|<head|<body|<div|<h[1-6]|function\s+\w+|const\s+\w+|let\s+\w+|def\s+\w+|import\s+|export\s+|class\s+\w+|console\.log|print\(|return\s+)/i.test(joined);
  const hasBrowser = /https?:\/\/|localhost:\d+|new tab|search google|bookmarks|chrome|edge|firefox|brave/i.test(lower);
  const hasSettings = /settings|preferences|configuration|system|privacy|appearance|display/i.test(lower);

  let screenType = 'general';
  if (hasBrowserEditor) screenType = 'browser_code_editor';
  else if (hasIde || (tabs.length >= 1 && hasCodeTokens)) screenType = 'coding_editor';
  else if (hasCodeTokens) screenType = 'coding_editor';
  else if (hasTerminal && !hasBrowser) screenType = 'terminal';
  else if (errors.length > 0 && lines.length < 25) screenType = 'error_dialog';
  else if (hasBrowser) screenType = 'browser';
  else if (hasSettings) screenType = 'settings';
  else if (lines.length >= 12) screenType = 'document';

  return { screenType, tabs, errors };
}

/**
 * Runs native Windows OCR completely in memory via stdin/stdout.
 * Never writes any screenshot file to disk. Returns gracefully on failure or non-Windows platforms.
 */
export async function extractScreenTextInMemory(base64Png, { timeoutMs = 4000, signal = null } = {}) {
  const startedAt = Date.now();
  if (process.platform !== 'win32' || !base64Png) {
    return {
      ok: false,
      ocrMs: 0,
      lines: [],
      text: '',
      screenType: 'general',
      tabs: [],
      errors: [],
      reason: process.platform !== 'win32' ? 'Windows OCR unavailable on this platform' : 'No image data',
    };
  }

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS_OCR_SCRIPT], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      try { child.kill(); } catch { /* ignore */ }
      resolve({ ...result, ocrMs: Date.now() - startedAt });
    };

    const onAbort = () => finish({
      ok: false,
      lines: [],
      text: '',
      screenType: 'general',
      tabs: [],
      errors: [],
      reason: 'Cancelled',
    });

    const timer = setTimeout(() => finish({
      ok: false,
      lines: [],
      text: '',
      screenType: 'general',
      tabs: [],
      errors: [],
      reason: `OCR timed out after ${timeoutMs}ms`,
    }), timeoutMs);

    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }

    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', (err) => finish({
      ok: false,
      lines: [],
      text: '',
      screenType: 'general',
      tabs: [],
      errors: [],
      reason: err?.message || 'OCR process error',
    }));
    child.on('close', () => {
      if (settled) return;
      try {
        const trimmed = stdout.trim();
        const jsonStart = trimmed.indexOf('{');
        if (jsonStart === -1) {
          return finish({
            ok: false,
            lines: [],
            text: '',
            screenType: 'general',
            tabs: [],
            errors: [],
            reason: stderr.trim().slice(0, 120) || 'No OCR JSON output',
          });
        }
        const parsed = JSON.parse(trimmed.slice(jsonStart));
        if (!parsed?.ok) {
          return finish({
            ok: false,
            lines: [],
            text: '',
            screenType: 'general',
            tabs: [],
            errors: [],
            reason: parsed?.error || 'OCR returned not ok',
          });
        }
        const lines = groupWordsIntoLines(parsed.words || []);
        const { screenType, tabs, errors } = classifyScreenFromOcr(lines);
        const clippedLines = lines.slice(0, 120);
        return finish({
          ok: true,
          width: parsed.w || 0,
          height: parsed.h || 0,
          lines: clippedLines,
          text: clippedLines.join('\n'),
          screenType,
          tabs,
          errors,
        });
      } catch (err) {
        return finish({
          ok: false,
          lines: [],
          text: '',
          screenType: 'general',
          tabs: [],
          errors: [],
          reason: String(err?.message || 'OCR parse error').slice(0, 120),
        });
      }
    });

    try {
      child.stdin.write(base64Png);
      child.stdin.end();
    } catch {
      finish({
        ok: false,
        lines: [],
        text: '',
        screenType: 'general',
        tabs: [],
        errors: [],
        reason: 'Could not stream PNG into OCR process',
      });
    }
  });
}
