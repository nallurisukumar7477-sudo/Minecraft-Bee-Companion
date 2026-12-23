import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { app, desktopCapturer, safeStorage, screen } from 'electron';
import { extractScreenTextInMemory } from './screenOcr.js';
import {
  PROVIDER_META,
  buildGeminiModelMetaRequest,
  buildProviderAnalysisRequest,
  buildProviderModelsRequest,
  buildProviderTestRequest,
  buildSystemPrompt,
  classifyHttpError,
  classifyNetworkError,
  classifyVisionCapability,
  extractErrorInfo,
  extractErrorMessage,
  isDeprecatedModel,
  makeProviderError,
  normalizeGeminiModelId,
  parseModelListResponse,
  parseProviderResponse,
  validateApiEndpoint,
  validateLocalOllamaUrl,
} from './providers.js';

export {
  PROVIDER_META,
  buildSystemPrompt,
  validateApiEndpoint,
  validateLocalOllamaUrl,
};

const KEYS_FILE = () => path.join(app.getPath('userData'), 'scan-api-keys.bin');
const LEGACY_KEY_FILE = () => path.join(app.getPath('userData'), 'scan-api-key.bin');

const VISION_NAME_PATTERNS = [
  /llava/i,
  /bakllava/i,
  /moondream/i,
  /vision/i,
  /minicpm-v/i,
  /gemma3/i,
  /qwen\d*(?:\.\d+)?-?vl/i,
  /llama3\.2-vision/i,
  /pixtral/i,
  /granite.*vision/i,
  /internvl/i,
  /mllama/i,
  /idefics/i,
  /cogvlm/i,
];

// Strictly in-memory session state. Never written to disk and never exposed to renderer.
let memoryCapture = null; // { base64, width, height, bytes, capturedAt }
let memoryHistory = []; // Array<{ role: 'user' | 'assistant', content: string }>
let sessionScanCount = 0;
let lastError = null; // { provider, kind, title, message, at }
let lastUsage = null; // { provider, model, inputTokens, outputTokens, totalTokens, at }
const lastTestByProvider = {
  ollama: null,
  openai: null,
  gemini: null,
  anthropic: null,
  custom: null,
};
const MAX_HISTORY_TURNS = 8;

export function clearMemoryCapture() {
  if (memoryCapture) {
    memoryCapture.base64 = '';
    memoryCapture = null;
  }
  memoryHistory = [];
}

export function clearConversationHistory() {
  memoryHistory = [];
}

export function getLastTestStatuses() {
  return {
    lastOllamaTest: lastTestByProvider.ollama,
    lastApiTest: lastTestByProvider.openai || lastTestByProvider.gemini || lastTestByProvider.anthropic || lastTestByProvider.custom,
    lastTestByProvider: { ...lastTestByProvider },
  };
}

export function getUsageSummary() {
  return {
    sessionScanCount,
    lastError,
    lastUsage,
    lastTestByProvider: { ...lastTestByProvider },
  };
}

export function setMemoryCapture({ base64, width = 0, height = 0, bytes = 0, capturedAt = '' } = {}, { resetHistory = false } = {}) {
  const clean = typeof base64 === 'string' ? base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '') : '';
  if (!clean) throw new Error('Invalid image data.');
  memoryCapture = {
    base64: clean,
    width: Math.max(0, Math.round(Number(width) || 0)),
    height: Math.max(0, Math.round(Number(height) || 0)),
    bytes: Math.max(0, Math.round(Number(bytes) || Math.floor((clean.length * 3) / 4))),
    capturedAt: capturedAt || new Date().toISOString(),
  };
  if (resetHistory) memoryHistory = [];
  return getMemoryCaptureMeta();
}

export function getMemoryCaptureMeta() {
  if (!memoryCapture) return null;
  return {
    width: memoryCapture.width,
    height: memoryCapture.height,
    bytes: memoryCapture.bytes,
    capturedAt: memoryCapture.capturedAt,
  };
}

export function isEncryptionAvailable() {
  try {
    return typeof safeStorage?.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

function readAllApiKeys() {
  if (!isEncryptionAvailable()) return {};
  try {
    const raw = fs.readFileSync(KEYS_FILE());
    if (raw.length > 0) {
      const parsed = JSON.parse(safeStorage.decryptString(raw));
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Fall back to legacy single-key file below.
  }
  try {
    const legacyRaw = fs.readFileSync(LEGACY_KEY_FILE());
    if (legacyRaw.length > 0) {
      const key = safeStorage.decryptString(legacyRaw);
      if (key) return { openai: key };
    }
  } catch {
    // No legacy key saved.
  }
  return {};
}

function writeAllApiKeys(map) {
  if (!isEncryptionAvailable()) {
    throw new Error('OS credential encryption (safeStorage) is unavailable on this system. API key was not saved to disk.');
  }
  const clean = {};
  for (const [provider, val] of Object.entries(map || {})) {
    if (typeof val === 'string' && val.trim()) clean[provider] = val.trim();
  }
  fs.mkdirSync(path.dirname(KEYS_FILE()), { recursive: true });
  const encrypted = safeStorage.encryptString(JSON.stringify(clean));
  fs.writeFileSync(KEYS_FILE(), encrypted, { mode: 0o600 });
}

export function loadApiKey(provider = 'openai') {
  const keys = readAllApiKeys();
  const key = keys[provider];
  return typeof key === 'string' ? key : '';
}

export function saveApiKey(key, provider = 'openai') {
  const trimmed = typeof key === 'string' ? key.trim() : '';
  const target = PROVIDER_META[provider]?.supportsApiKey ? provider : 'openai';
  if (!trimmed) {
    return clearApiKey(target);
  }
  const keys = readAllApiKeys();
  keys[target] = trimmed;
  writeAllApiKeys(keys);
  return { saved: true, provider: target, hasApiKey: true, hint: maskKey(trimmed) };
}

export function clearApiKey(provider = 'openai') {
  const target = PROVIDER_META[provider]?.supportsApiKey ? provider : 'openai';
  const keys = readAllApiKeys();
  delete keys[target];
  if (isEncryptionAvailable()) {
    try {
      writeAllApiKeys(keys);
    } catch {
      // Ignore if unable to rewrite empty store.
    }
  }
  if (target === 'openai') {
    try {
      fs.unlinkSync(LEGACY_KEY_FILE());
    } catch {
      // Already absent.
    }
  }
  return { provider: target, hasApiKey: false, hint: '' };
}

export function maskKey(key) {
  if (!key) return '';
  if (key.length <= 4) return '••••';
  return `••••${key.slice(-4)}`;
}

export function getApiKeyStatuses() {
  const keys = readAllApiKeys();
  const out = {};
  for (const id of ['openai', 'gemini', 'anthropic', 'custom']) {
    const val = typeof keys[id] === 'string' ? keys[id] : '';
    out[id] = { hasKey: Boolean(val), hint: maskKey(val) };
  }
  return out;
}

export function getApiKeyStatus(provider = 'openai') {
  const statuses = getApiKeyStatuses();
  const active = statuses[provider] || { hasKey: false, hint: '' };
  return {
    hasApiKey: active.hasKey,
    apiKeyHint: active.hint,
    apiKeyStatuses: statuses,
    encryptionAvailable: isEncryptionAvailable(),
  };
}

function modelMatchesVisionName(name, families = []) {
  if (VISION_NAME_PATTERNS.some((re) => re.test(name))) return true;
  if (Array.isArray(families) && families.some((f) => /clip|mllama|vision|vl/i.test(String(f)))) return true;
  return false;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000, externalSignal = null) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs);
  const onExternalAbort = () => controller.abort(externalSignal.reason || new Error('Cancelled'));
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new Error('Cancelled');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

async function readErrorInfo(res) {
  try {
    const clone = await res.json();
    return extractErrorInfo(clone);
  } catch {
    const text = await res.text().catch(() => '');
    return extractErrorInfo(null, text);
  }
}

async function readErrorDetail(res) {
  return (await readErrorInfo(res)).message;
}

export async function inspectOllamaModelVision(origin, name, modelMeta = {}) {
  const showUrl = `${origin}/api/show`;
  let metadataOk = false;
  let metadataStatus = null;
  let metadataError = '';
  try {
    const res = await fetchWithTimeout(showUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: name }),
    }, 4500);
    metadataStatus = res.status;
    if (res.ok) {
      metadataOk = true;
      const info = await res.json();
      const caps = Array.isArray(info.capabilities) ? info.capabilities.map((c) => String(c).toLowerCase()) : null;
      if (caps && caps.includes('vision')) {
        return { vision: true, metadataOk, metadataStatus, metadataError: '', reason: 'Reports vision capability' };
      }
      if (info.projector_info && Object.keys(info.projector_info).length > 0) {
        return { vision: true, metadataOk, metadataStatus, metadataError: '', reason: 'Includes vision projector' };
      }
      const families = info.details?.families || modelMeta.details?.families || [];
      if (caps && !caps.includes('vision') && !modelMatchesVisionName(name, families)) {
        return { vision: false, metadataOk, metadataStatus, metadataError: '', reason: 'Text-only model (no vision capability)' };
      }
      if (modelMatchesVisionName(name, families)) {
        return { vision: true, metadataOk, metadataStatus, metadataError: '', reason: 'Recognized vision model family' };
      }
      return { vision: false, metadataOk, metadataStatus, metadataError: '', reason: 'No vision capability detected' };
    }
    metadataError = `HTTP ${res.status}`;
  } catch (err) {
    // Fall back to metadata/name inspection if /api/show is unavailable or times out.
    metadataError = String(err?.message || 'Request failed').slice(0, 120);
  }
  const families = modelMeta.details?.families || [];
  if (modelMatchesVisionName(name, families)) {
    return { vision: true, metadataOk, metadataStatus, metadataError, reason: 'Recognized vision model family' };
  }
  return {
    vision: false,
    metadataOk,
    metadataStatus,
    metadataError,
    reason: metadataOk ? 'No vision capability detected' : 'Metadata check failed (assumed text-only)',
  };
}

export async function checkOllama(rawUrl) {
  const checkedAt = new Date().toISOString();
  let origin;
  try {
    origin = validateLocalOllamaUrl(rawUrl);
  } catch (err) {
    lastTestByProvider.ollama = { ok: false, kind: 'config', message: err.message, checkedAt };
    return {
      running: false,
      origin: rawUrl,
      models: [],
      visionModels: [],
      error: err.message,
      errorKind: 'config',
      diagnostics: {
        requestUrl: String(rawUrl || ''),
        httpStatus: null,
        parseOk: false,
        modelCount: 0,
        visionModelCount: 0,
        failedMetadataChecks: [],
        error: err.message,
      },
      checkedAt,
    };
  }

  const tagsUrl = `${origin}/api/tags`;
  let httpStatus = null;
  let data;
  try {
    const res = await fetchWithTimeout(tagsUrl, { method: 'GET' }, 4000);
    httpStatus = res.status;
    if (!res.ok) {
      const classified = classifyHttpError(res.status, await readErrorDetail(res), 'Local Ollama');
      lastTestByProvider.ollama = { ok: false, kind: classified.kind, message: classified.message, checkedAt };
      return {
        running: false,
        origin,
        models: [],
        visionModels: [],
        error: classified.message,
        errorKind: classified.kind,
        diagnostics: {
          requestUrl: tagsUrl,
          httpStatus,
          parseOk: false,
          modelCount: 0,
          visionModelCount: 0,
          failedMetadataChecks: [],
          error: classified.message,
        },
        checkedAt,
      };
    }
    data = await res.json();
  } catch (err) {
    const msg = 'Could not connect to the selected service. Start Ollama locally (for example, run "ollama serve").';
    const detail = String(err?.message || '').slice(0, 160);
    lastTestByProvider.ollama = { ok: false, kind: 'connection', message: msg, checkedAt };
    return {
      running: false,
      origin,
      models: [],
      visionModels: [],
      error: msg,
      errorKind: 'connection',
      detail,
      diagnostics: {
        requestUrl: tagsUrl,
        httpStatus,
        parseOk: false,
        modelCount: 0,
        visionModelCount: 0,
        failedMetadataChecks: [],
        error: detail || msg,
      },
      checkedAt,
    };
  }

  const rawModels = Array.isArray(data?.models) ? data.models : [];
  const failedMetadataChecks = [];
  const models = await Promise.all(
    rawModels.map(async (m) => {
      const name = m.name || m.model || '';
      const check = await inspectOllamaModelVision(origin, name, m);
      if (!check.metadataOk) {
        failedMetadataChecks.push({
          model: name,
          status: check.metadataStatus,
          error: check.metadataError || 'Metadata lookup failed',
        });
      }
      return {
        id: name,
        name,
        provider: 'ollama',
        sizeBytes: m.size || 0,
        vision: check.vision,
        visionStatus: check.vision ? 'supported' : (check.metadataOk ? 'unsupported' : 'unverified'),
        reason: check.reason,
        availability: 'Installed locally',
        speedCategory: '',
        pricingInfo: 'Free (local)',
      };
    }),
  );

  const visionModels = models.filter((m) => m.vision);
  const error = models.length === 0
    ? 'Ollama is running, but no models are installed. Pull a vision model such as "ollama pull qwen2.5vl" or "ollama pull llava".'
    : visionModels.length === 0
      ? 'No compatible vision model found in Ollama. Install one (e.g. "ollama pull qwen2.5vl" or "ollama pull llava") to analyze your screen locally.'
      : '';

  lastTestByProvider.ollama = {
    ok: visionModels.length > 0,
    kind: visionModels.length > 0 ? 'ok' : 'vision_unsupported',
    message: visionModels.length > 0 ? `Connected (${visionModels.length} vision model${visionModels.length === 1 ? '' : 's'} ready)` : error,
    checkedAt,
  };

  return {
    running: true,
    origin,
    models,
    visionModels,
    error,
    diagnostics: {
      requestUrl: tagsUrl,
      httpStatus,
      parseOk: true,
      modelCount: models.length,
      visionModelCount: visionModels.length,
      failedMetadataChecks,
      error: error || '',
    },
    checkedAt,
  };
}

/** Provider-native model discovery (no fake models). */
export async function discoverProviderModels({ provider, config }) {
  const meta = PROVIDER_META[provider];
  if (!meta) {
    return { ok: false, models: [], errorKind: 'config', error: 'Unknown provider selected.' };
  }
  if (provider === 'ollama') {
    const result = await checkOllama(config?.url || config?.endpoint || 'http://127.0.0.1:11434');
    return {
      ok: result.running,
      models: result.models,
      visionModels: result.visionModels,
      error: result.error,
      errorKind: result.errorKind || '',
      detail: result.detail || '',
      diagnostics: result.diagnostics,
    };
  }
  const apiKey = loadApiKey(provider);
  if (!apiKey && provider !== 'custom') {
    return {
      ok: false,
      models: [],
      errorKind: 'auth',
      error: `Save your ${meta.label} API key first to discover available models.`,
    };
  }

  let req;
  try {
    req = buildProviderModelsRequest(provider, config, apiKey);
  } catch (err) {
    return { ok: false, models: [], errorKind: 'config', error: err.message };
  }

  try {
    const res = await fetchWithTimeout(req.url, { method: 'GET', headers: req.headers }, 12_000);
    if (!res.ok) {
      const detail = await readErrorDetail(res);
      const classified = classifyHttpError(res.status, detail, meta.label);
      return {
        ok: false,
        models: [],
        errorKind: classified.kind,
        errorTitle: classified.title,
        error: classified.message,
      };
    }
    const json = await res.json();
    const models = parseModelListResponse(provider, json);
    if (models.length === 0) {
      return { ok: false, models: [], error: 'Endpoint returned no usable models. Enter a model ID manually.' };
    }
    return { ok: true, models };
  } catch (err) {
    const classified = classifyNetworkError(err, meta.label);
    return {
      ok: false,
      models: [],
      errorKind: classified.kind,
      errorTitle: classified.title,
      error: classified.message,
    };
  }
}

/** Backward-compatible wrapper for OpenAI/Custom model discovery. */
export async function listApiModels({ apiEndpoint }) {
  const res = await discoverProviderModels({
    provider: (apiEndpoint || '').includes('openai.com') ? 'openai' : 'custom',
    config: { endpoint: apiEndpoint },
  });
  return {
    ...res,
    models: Array.isArray(res.models) ? res.models.map((m) => (typeof m === 'string' ? m : m.id)) : [],
  };
}

const CRC32_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** Generates a small 64x64 RGB PNG in memory (golden-yellow square on a dark blue background). */
export function createTestVisionPngBase64() {
  const w = 64;
  const h = 64;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0; // filter byte: None
    for (let x = 0; x < w; x++) {
      const i = row + 1 + x * 3;
      const insideSquare = x >= 18 && x < 46 && y >= 18 && y < 46;
      if (insideSquare) {
        raw[i] = 245;     // R (golden yellow)
        raw[i + 1] = 200; // G
        raw[i + 2] = 45;  // B
      } else {
        raw[i] = 22;      // R (dark blue)
        raw[i + 1] = 42;  // G
        raw[i + 2] = 88;  // B
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return png.toString('base64');
}

function classifyOllamaVisionError(err, status, rawDetail, { stage, timeoutMs }) {
  const text = `${rawDetail || ''} ${err?.message || ''}`.toLowerCase();
  const isTimeout = err?.name === 'AbortError' || err?.name === 'TimeoutError' || /timeout|aborted/i.test(text);
  const secs = Math.round((timeoutMs || 120_000) / 1000);

  if (isTimeout) {
    if (stage === 'service_check' || stage === 'model_lookup' || stage === 'vision_capability') {
      return {
        kind: 'model_load_timeout',
        title: 'Model loading timeout',
        message: `Local Ollama did not finish responding within ${secs}s during ${stage.replace(/_/g, ' ')}. If the model is cold-loading, retry or increase the Vision Test Timeout.`,
      };
    }
    return {
      kind: 'inference_timeout',
      title: 'Inference timeout',
      message: `Local Ollama timed out after ${secs}s waiting for image inference. First-time model loading can take longer — try again or increase the timeout (up to 180s).`,
    };
  }
  if (/econnrefused|fetch failed|connect|econnreset|socket hang up/i.test(text)) {
    return {
      kind: 'service_unavailable',
      title: 'Ollama service unavailable',
      message: 'Could not reach local Ollama on your machine. Make sure Ollama is running (for example, "ollama serve").',
    };
  }
  if (/out of memory|cannot allocate|failed to allocate|insufficient memory|oom|vram/i.test(text)) {
    return {
      kind: 'memory_allocation',
      title: 'Memory allocation failure',
      message: 'Local Ollama ran out of RAM/VRAM while loading or running this vision model. Close heavy apps or try a smaller vision model.',
    };
  }
  if (/unsupported.*(image|format|mime)|invalid.*format|unknown image/i.test(text)) {
    return {
      kind: 'unsupported_image_format',
      title: 'Unsupported image format',
      message: 'Local Ollama rejected the PNG test image format for this model.',
    };
  }
  if (/invalid.*image|decode.*image|corrupt|bad image|missing image/i.test(text)) {
    return {
      kind: 'invalid_image_data',
      title: 'Invalid image data',
      message: 'Local Ollama could not decode the base64 image payload.',
    };
  }
  if (status === 404) {
    return {
      kind: 'model_not_found',
      title: 'Model not found',
      message: 'Local Ollama returned HTTP 404. Verify the selected model name is installed in Ollama.',
    };
  }
  return {
    kind: 'ollama_error',
    title: status ? `Ollama HTTP ${status}` : 'Local Ollama error',
    message: String(rawDetail || err?.message || 'Local Ollama vision test failed.').slice(0, 240),
  };
}

export async function testOllamaVision({ url, model, visionTimeoutMs, visionTimeoutSec } = {}) {
  const checkedAt = new Date().toISOString();
  const requestedTimeoutMs = Number.isFinite(Number(visionTimeoutMs))
    ? Number(visionTimeoutMs)
    : Number.isFinite(Number(visionTimeoutSec))
      ? Number(visionTimeoutSec) * 1000
      : 120_000;
  const timeoutMs = Math.min(180_000, Math.max(10_000, Math.round(requestedTimeoutMs)));

  const checks = {
    auth: { ok: false, message: 'Not checked' },
    model: { ok: false, message: 'Not checked' },
    visionCapability: { ok: false, status: 'unverified', message: 'Not checked' },
    visionInference: { ok: false, status: 'idle', message: 'Not tested' },
    generation: { ok: false, message: 'Not tested' },
    vision: { ok: false, status: 'unverified', message: 'Not checked' },
  };

  let origin;
  try {
    origin = validateLocalOllamaUrl(url || 'http://127.0.0.1:11434');
  } catch (err) {
    const msg = err?.message || 'Invalid local Ollama URL.';
    checks.auth = { ok: false, message: msg };
    lastTestByProvider.ollama = { ok: false, kind: 'config', message: msg, checks, checkedAt };
    return {
      ok: false,
      provider: 'ollama',
      model: model || '',
      stage: 'service_check',
      errorKind: 'config',
      errorTitle: 'Invalid Ollama URL',
      error: msg,
      message: msg,
      visionSupported: false,
      visionInferenceOk: false,
      timeoutMs,
      checks,
      checkedAt,
    };
  }

  // Stage A: Local service reachability via GET /api/tags
  let tagsData;
  try {
    const tagsRes = await fetchWithTimeout(`${origin}/api/tags`, { method: 'GET' }, 5000);
    if (!tagsRes.ok) {
      const detail = await readErrorDetail(tagsRes);
      const classified = classifyOllamaVisionError(null, tagsRes.status, detail, { stage: 'service_check', timeoutMs: 5000 });
      checks.auth = { ok: false, message: classified.message };
      lastTestByProvider.ollama = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
      return { ok: false, provider: 'ollama', model: model || '', stage: 'service_check', errorKind: classified.kind, errorTitle: classified.title, error: classified.message, message: classified.message, detail, visionSupported: false, visionInferenceOk: false, timeoutMs, checks, checkedAt };
    }
    tagsData = await tagsRes.json();
    checks.auth = { ok: true, message: `Local Ollama reachable at ${origin}` };
  } catch (err) {
    const classified = classifyOllamaVisionError(err, null, err?.message, { stage: 'service_check', timeoutMs: 5000 });
    checks.auth = { ok: false, message: classified.message };
    lastTestByProvider.ollama = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
    return { ok: false, provider: 'ollama', model: model || '', stage: 'service_check', errorKind: classified.kind, errorTitle: classified.title, error: classified.message, message: classified.message, detail: err?.message || '', visionSupported: false, visionInferenceOk: false, timeoutMs, checks, checkedAt };
  }

  const installedModels = Array.isArray(tagsData?.models) ? tagsData.models : [];
  const targetModel = String(model || '').trim() || (installedModels[0]?.name || installedModels[0]?.model || '');
  const matchedMeta = installedModels.find((m) => (m.name || m.model) === targetModel);

  // Stage B: Verify selected model is installed
  if (!targetModel || !matchedMeta) {
    const msg = targetModel
      ? `Model "${targetModel}" is not installed in local Ollama.`
      : 'No models are installed in local Ollama.';
    checks.model = { ok: false, message: msg };
    lastTestByProvider.ollama = { ok: false, kind: 'model_not_found', title: 'Model not installed', message: msg, checks, checkedAt };
    return { ok: false, provider: 'ollama', model: targetModel, stage: 'model_lookup', errorKind: 'model_not_found', errorTitle: 'Model not installed', error: msg, message: msg, visionSupported: false, visionInferenceOk: false, timeoutMs, checks, checkedAt };
  }
  checks.model = { ok: true, message: `Installed locally (${targetModel})` };

  // Stage C: Vision capability check via POST /api/show (strictly metadata, independent of inference timeout)
  const capCheck = await inspectOllamaModelVision(origin, targetModel, matchedMeta);
  checks.visionCapability = {
    ok: capCheck.vision,
    status: capCheck.vision ? 'supported' : (capCheck.metadataOk ? 'unsupported' : 'unverified'),
    message: capCheck.reason,
  };
  checks.vision = { ...checks.visionCapability };

  if (!capCheck.vision) {
    const msg = capCheck.metadataOk
      ? `Model "${targetModel}" does not report vision capability in /api/show.`
      : `Could not verify vision capability for "${targetModel}" (${capCheck.metadataError || 'metadata lookup failed'}).`;
    lastTestByProvider.ollama = { ok: false, kind: 'vision_unsupported', title: 'Vision capability not verified', message: msg, checks, checkedAt };
    return {
      ok: false,
      provider: 'ollama',
      model: targetModel,
      stage: 'vision_capability',
      errorKind: 'vision_unsupported',
      errorTitle: 'Vision capability not verified',
      error: msg,
      message: msg,
      detail: capCheck.metadataError || '',
      visionSupported: false,
      visionInferenceOk: false,
      timeoutMs,
      checks,
      checkedAt,
    };
  }

  // Stage D: Live native Ollama image inference check via POST /api/chat with in-memory PNG
  const testImageBase64 = createTestVisionPngBase64();
  const chatUrl = `${origin}/api/chat`;
  const payload = {
    model: targetModel,
    messages: [
      {
        role: 'user',
        content: 'Describe the colors and shapes in this small test image in one short sentence.',
        images: [testImageBase64],
      },
    ],
    stream: false,
  };

  try {
    const startedAt = Date.now();
    const res = await fetchWithTimeout(chatUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }, timeoutMs);
    const elapsedMs = Date.now() - startedAt;

    if (!res.ok) {
      const detail = await readErrorDetail(res);
      const classified = classifyOllamaVisionError(null, res.status, detail, { stage: 'vision_inference', timeoutMs });
      checks.visionInference = { ok: false, status: 'fail', message: classified.message };
      checks.generation = { ok: false, message: classified.message };
      lastTestByProvider.ollama = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
      return {
        ok: false,
        provider: 'ollama',
        model: targetModel,
        stage: 'vision_inference',
        errorKind: classified.kind,
        errorTitle: classified.title,
        error: classified.message,
        message: classified.message,
        detail: String(detail || '').slice(0, 200),
        visionSupported: true,
        visionInferenceOk: false,
        elapsedMs,
        timeoutMs,
        checks,
        checkedAt,
      };
    }

    const json = await res.json();
    const text = String(json?.message?.content || json?.response || '').trim();
    if (!text) {
      const msg = 'Ollama returned an empty response to the image test request.';
      checks.visionInference = { ok: false, status: 'fail', message: msg };
      checks.generation = { ok: false, message: msg };
      lastTestByProvider.ollama = { ok: false, kind: 'empty_response', title: 'Empty inference response', message: msg, checks, checkedAt };
      return {
        ok: false,
        provider: 'ollama',
        model: targetModel,
        stage: 'vision_inference',
        errorKind: 'empty_response',
        errorTitle: 'Empty inference response',
        error: msg,
        message: msg,
        visionSupported: true,
        visionInferenceOk: false,
        elapsedMs,
        timeoutMs,
        checks,
        checkedAt,
      };
    }

    const sampleResponse = text.slice(0, 220);
    checks.visionInference = {
      ok: true,
      status: 'pass',
      message: `Live image inference succeeded in ${(elapsedMs / 1000).toFixed(1)}s`,
      sampleResponse,
    };
    checks.generation = { ok: true, message: checks.visionInference.message };
    lastTestByProvider.ollama = {
      ok: true,
      kind: 'ok',
      message: `Vision capability and inference verified (${targetModel})`,
      model: targetModel,
      checks,
      checkedAt,
    };
    return {
      ok: true,
      provider: 'ollama',
      model: targetModel,
      visionSupported: true,
      visionInferenceOk: true,
      sampleResponse,
      elapsedMs,
      timeoutMs,
      checks,
      checkedAt,
    };
  } catch (err) {
    const classified = classifyOllamaVisionError(err, null, err?.message, { stage: 'vision_inference', timeoutMs });
    checks.visionInference = { ok: false, status: 'fail', message: classified.message };
    checks.generation = { ok: false, message: classified.message };
    lastTestByProvider.ollama = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
    return {
      ok: false,
      provider: 'ollama',
      model: targetModel,
      stage: 'vision_inference',
      errorKind: classified.kind,
      errorTitle: classified.title,
      error: classified.message,
      message: classified.message,
      detail: String(err?.message || '').slice(0, 160),
      visionSupported: true, // Capability stays Verified even when inference times out!
      visionInferenceOk: false,
      timeoutMs,
      checks,
      checkedAt,
    };
  }
}

/** Lightweight provider-native connectivity check without sending any screenshot. */
export async function testProviderConnection({ provider, config, includeGenerationProbe = true }) {
  const checkedAt = new Date().toISOString();
  const meta = PROVIDER_META[provider];
  if (!meta) {
    return { ok: false, error: 'Unknown provider.', checkedAt };
  }
  if (provider === 'ollama') {
    return testOllamaVision({
      url: config?.url || config?.endpoint,
      model: config?.model,
      visionTimeoutMs: config?.visionTimeoutMs,
      visionTimeoutSec: config?.visionTimeoutSec,
    });
  }

  const apiKey = loadApiKey(provider);
  if (!apiKey && provider !== 'custom') {
    const error = `No ${meta.label} API key saved. Save your API key first.`;
    lastTestByProvider[provider] = { ok: false, kind: 'auth', message: error, checkedAt };
    return { ok: false, errorKind: 'auth', error, stage: 'auth', checkedAt };
  }

  const checks = {
    auth: { ok: false, message: 'Not checked' },
    modelMeta: { ok: false, message: 'Not checked' },
    generation: { ok: false, message: 'Skipped' },
    vision: { ok: false, status: 'unknown', message: 'Not checked' },
  };

  // Separated A/B/C/D verification for Google Gemini (never sends a screenshot).
  if (provider === 'gemini') {
    const cleanModel = normalizeGeminiModelId(config?.model || '');
    // A. API key authentication check via GET /models
    try {
      const listReq = buildProviderModelsRequest('gemini', config, apiKey);
      const listRes = await fetchWithTimeout(listReq.url, { method: 'GET', headers: listReq.headers }, 10_000);
      if (!listRes.ok) {
        const info = await readErrorInfo(listRes);
        const classified = classifyHttpError(listRes.status, info.message, meta.label, {
          provider: 'gemini',
          model: cleanModel,
          stage: 'auth',
          providerCode: info.code,
          secrets: [apiKey],
        });
        checks.auth = { ok: false, message: classified.message };
        lastTestByProvider.gemini = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
        lastError = { provider: 'gemini', kind: classified.kind, title: classified.title, message: classified.message, status: classified.status, stage: 'auth', providerCode: classified.providerCode, retryable: classified.retryable, at: checkedAt };
        return { ok: false, errorKind: classified.kind, errorTitle: classified.title, status: classified.status, providerCode: classified.providerCode, stage: 'auth', detail: classified.detail, retryable: classified.retryable, error: classified.message, checks, checkedAt };
      }
      checks.auth = { ok: true, message: 'API key accepted by Gemini API' };
    } catch (err) {
      const classified = classifyNetworkError(err, meta.label);
      checks.auth = { ok: false, message: classified.message };
      lastTestByProvider.gemini = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
      return { ok: false, errorKind: classified.kind, errorTitle: classified.title, stage: 'auth', retryable: classified.retryable, error: classified.message, checks, checkedAt };
    }

    // B. Model metadata availability check via GET /models/{model}
    let metaReq;
    try {
      metaReq = buildGeminiModelMetaRequest(config, apiKey);
      const metaRes = await fetchWithTimeout(metaReq.url, { method: 'GET', headers: metaReq.headers }, 10_000);
      if (!metaRes.ok) {
        const info = await readErrorInfo(metaRes);
        const classified = classifyHttpError(metaRes.status, info.message, meta.label, {
          provider: 'gemini',
          model: metaReq.model,
          stage: 'model_metadata',
          providerCode: info.code,
          secrets: [apiKey],
        });
        checks.modelMeta = { ok: false, message: classified.message };
        lastTestByProvider.gemini = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
        lastError = { provider: 'gemini', kind: classified.kind, title: classified.title, message: classified.message, status: classified.status, stage: 'model_metadata', providerCode: classified.providerCode, retryable: classified.retryable, at: checkedAt };
        return { ok: false, errorKind: classified.kind, errorTitle: classified.title, status: classified.status, providerCode: classified.providerCode, stage: 'model_metadata', detail: classified.detail, model: metaReq.model, retryable: classified.retryable, error: classified.message, checks, checkedAt };
      }
      const metaJson = await metaRes.json().catch(() => ({}));
      const methods = Array.isArray(metaJson?.supportedGenerationMethods) ? metaJson.supportedGenerationMethods : [];
      const supportsGen = methods.length === 0 || methods.includes('generateContent');
      if (!supportsGen) {
        const msg = `Model "${metaReq.model}" does not support generateContent.`;
        checks.modelMeta = { ok: false, message: msg };
        lastTestByProvider.gemini = { ok: false, kind: 'invalid_request', message: msg, checks, checkedAt };
        return { ok: false, errorKind: 'invalid_request', stage: 'model_metadata', model: metaReq.model, error: msg, checks, checkedAt };
      }
      const deprecatedNote = isDeprecatedModel('gemini', metaReq.model)
        ? ' (deprecated — prefer gemini-3.8-flash or gemini-3.5-flash-lite)'
        : '';
      checks.modelMeta = { ok: true, message: `Available (${metaReq.model})${deprecatedNote}` };
    } catch (err) {
      const classified = classifyNetworkError(err, meta.label);
      checks.modelMeta = { ok: false, message: classified.message };
      lastTestByProvider.gemini = { ok: false, kind: classified.kind, title: classified.title, message: classified.message, checks, checkedAt };
      return { ok: false, errorKind: classified.kind, stage: 'model_metadata', retryable: classified.retryable, error: classified.message, checks, checkedAt };
    }

    // D. Vision capability check (metadata classification, no screenshot sent)
    const vision = classifyVisionCapability('gemini', metaReq.model);
    checks.vision = {
      ok: vision.vision === 'supported',
      status: vision.vision,
      message: vision.reason,
    };

    if (!includeGenerationProbe) {
      lastTestByProvider.gemini = { ok: true, kind: 'ok', message: `Auth & model verified (${metaReq.model}); generation not probed`, model: metaReq.model, checks, checkedAt };
      return { ok: true, provider: 'gemini', model: metaReq.model, vision: vision.vision, visionReason: vision.reason, checks, checkedAt };
    }
  }

  // C. Minimal text-only generation probe (no screenshot sent)
  let req;
  try {
    req = buildProviderTestRequest(provider, config, apiKey);
  } catch (err) {
    lastTestByProvider[provider] = { ok: false, kind: 'config', message: err.message, checkedAt };
    return { ok: false, errorKind: 'config', stage: 'request_build', error: err.message, checks, checkedAt };
  }

  try {
    const res = await fetchWithTimeout(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(req.body),
    }, 15_000);

    if (!res.ok) {
      const info = await readErrorInfo(res);
      const classified = classifyHttpError(res.status, info.message, meta.label, {
        provider,
        model: provider === 'gemini' ? normalizeGeminiModelId(config?.model || '') : (config?.model || '').trim(),
        stage: 'generation_probe',
        providerCode: info.code,
        secrets: [apiKey],
      });
      checks.generation = { ok: false, message: classified.message };
      lastTestByProvider[provider] = {
        ok: false,
        kind: classified.kind,
        title: classified.title,
        message: classified.message,
        checks,
        checkedAt,
      };
      lastError = {
        provider,
        kind: classified.kind,
        title: classified.title,
        message: classified.message,
        status: classified.status,
        providerCode: classified.providerCode,
        stage: 'generation_probe',
        retryable: classified.retryable,
        at: checkedAt,
      };
      return {
        ok: false,
        errorKind: classified.kind,
        errorTitle: classified.title,
        status: classified.status,
        providerCode: classified.providerCode,
        stage: 'generation_probe',
        detail: classified.detail,
        retryable: classified.retryable,
        error: classified.message,
        checks,
        checkedAt,
      };
    }

    const json = await res.json().catch(() => ({}));
    const parsed = parseProviderResponse(provider, json);
    const model = provider === 'gemini'
      ? normalizeGeminiModelId(config?.model || '')
      : (config?.model || '').trim();
    const vision = classifyVisionCapability(provider, model);
    checks.generation = { ok: true, message: 'Text generation probe succeeded (no screenshot sent)' };
    checks.vision = { ok: vision.vision === 'supported', status: vision.vision, message: vision.reason };
    lastTestByProvider[provider] = {
      ok: true,
      kind: 'ok',
      message: `Connected (${model})`,
      model,
      checks,
      checkedAt,
    };
    return {
      ok: true,
      provider,
      model,
      vision: vision.vision,
      visionReason: vision.reason,
      usage: parsed.usage,
      checks,
      checkedAt,
    };
  } catch (err) {
    const classified = classifyNetworkError(err, meta.label);
    checks.generation = { ok: false, message: classified.message };
    lastTestByProvider[provider] = {
      ok: false,
      kind: classified.kind,
      title: classified.title,
      message: classified.message,
      checks,
      checkedAt,
    };
    lastError = {
      provider,
      kind: classified.kind,
      title: classified.title,
      message: classified.message,
      stage: 'generation_probe',
      retryable: classified.retryable,
      at: checkedAt,
    };
    return {
      ok: false,
      errorKind: classified.kind,
      errorTitle: classified.title,
      stage: 'generation_probe',
      retryable: classified.retryable,
      error: classified.message,
      checks,
      checkedAt,
    };
  }
}

export async function testApiConnection({ apiEndpoint, apiModel }) {
  const provider = (apiEndpoint || '').includes('openai.com') ? 'openai' : 'custom';
  return testProviderConnection({
    provider,
    config: { endpoint: apiEndpoint, model: apiModel },
  });
}

/** Captures the primary display directly into RAM. Does NOT write files and does NOT hide/resize the Bee window. */
export async function captureToMemory() {
  const display = screen.getPrimaryDisplay();
  const scaleFactor = display.scaleFactor || 1;
  const targetWidth = Math.max(640, Math.round(display.size.width * scaleFactor));
  const targetHeight = Math.max(360, Math.round(display.size.height * scaleFactor));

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
  const img = source.thumbnail;
  if (!img || img.isEmpty()) {
    throw new Error('Screen capture returned empty. Check screen-recording permissions if required.');
  }

  const size = img.getSize();
  const pngBuffer = img.toPNG();
  memoryCapture = {
    base64: pngBuffer.toString('base64'),
    width: size.width,
    height: size.height,
    bytes: pngBuffer.length,
    capturedAt: new Date().toISOString(),
  };
  memoryHistory = [];
  return getMemoryCaptureMeta();
}

function normalizeStringArray(val) {
  if (!Array.isArray(val)) return [];
  return val.map((item) => String(item).trim()).filter(Boolean);
}

export function parseObservation(rawText) {
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  if (!text) {
    return {
      screenType: 'unknown',
      reply: 'The model returned an empty response.',
      errors: [],
      fixes: [],
      unclearNotes: [],
    };
  }

  const candidates = [text];
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) candidates.push(fenceMatch[1].trim());
  const braceStart = text.indexOf('{');
  const braceEnd = text.lastIndexOf('}');
  if (braceStart !== -1 && braceEnd > braceStart) {
    candidates.push(text.slice(braceStart, braceEnd + 1));
  }

  for (const candidate of candidates) {
    try {
      const obj = JSON.parse(candidate);
      if (obj && typeof obj === 'object') {
        const reply = typeof obj.reply === 'string' && obj.reply.trim()
          ? obj.reply.trim()
          : (typeof obj.summary === 'string' ? obj.summary.trim() : '');
        return {
          screenType: typeof obj.screenType === 'string' ? obj.screenType : 'general',
          reply: reply || 'Observation complete.',
          errors: normalizeStringArray(obj.errors),
          fixes: normalizeStringArray(obj.fixes),
          unclearNotes: normalizeStringArray(obj.unclearNotes),
        };
      }
    } catch {
      // Try next candidate.
    }
  }

  return {
    screenType: 'general',
    reply: text,
    errors: [],
    fixes: [],
    unclearNotes: [],
  };
}

function pushHistory(userPrompt, assistantReply) {
  memoryHistory.push({ role: 'user', content: userPrompt });
  memoryHistory.push({ role: 'assistant', content: assistantReply });
  while (memoryHistory.length > MAX_HISTORY_TURNS * 2) {
    memoryHistory.shift();
  }
}

/** Pure static structural check on fenced code blocks in a model response (never executes code). */
export function runStaticCodeChecks(markdownText) {
  const warnings = [];
  if (typeof markdownText !== 'string' || !markdownText.includes('```')) return warnings;
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let match;
  while ((match = fenceRegex.exec(markdownText)) !== null) {
    const lang = (match[1] || '').toLowerCase();
    const code = match[2] || '';
    if (lang === 'json') {
      try {
        JSON.parse(code);
      } catch (e) {
        warnings.push(`JSON syntax warning: ${String(e.message || 'invalid JSON').slice(0, 100)}`);
      }
    } else if (['js', 'javascript', 'ts', 'typescript', 'css', 'java', 'c', 'cpp'].includes(lang)) {
      let curly = 0;
      let paren = 0;
      let bracket = 0;
      let inStr = null;
      for (let i = 0; i < code.length; i++) {
        const ch = code[i];
        const prev = code[i - 1];
        if (inStr) {
          if (ch === inStr && prev !== '\\') inStr = null;
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
        if (ch === '{') curly++;
        else if (ch === '}') curly--;
        else if (ch === '(') paren++;
        else if (ch === ')') paren--;
        else if (ch === '[') bracket++;
        else if (ch === ']') bracket--;
      }
      if (curly !== 0) warnings.push(`${lang.toUpperCase()} block has unbalanced curly braces ({ / }).`);
      if (paren !== 0) warnings.push(`${lang.toUpperCase()} block has unbalanced parentheses (( / )).`);
      if (bracket !== 0) warnings.push(`${lang.toUpperCase()} block has unbalanced brackets ([ / ]).`);
    } else if (lang === 'html' || lang === 'htm') {
      const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', '!doctype']);
      const stack = [];
      const tagRe = /<\/?([a-zA-Z!][a-zA-Z0-9-]*)\b[^>]*\/?>/g;
      let tm;
      while ((tm = tagRe.exec(code)) !== null) {
        const full = tm[0];
        const tag = tm[1].toLowerCase();
        if (full.startsWith('<!--') || voidTags.has(tag) || full.endsWith('/>')) continue;
        if (full.startsWith('</')) {
          const idx = stack.lastIndexOf(tag);
          if (idx === -1) warnings.push(`HTML block has an extra closing </${tag}> tag.`);
          else stack.splice(idx);
        } else {
          stack.push(tag);
        }
      }
      if (stack.length > 0) {
        warnings.push(`HTML block may have unclosed tag(s): ${[...new Set(stack)].slice(0, 4).map((t) => `<${t}>`).join(', ')}.`);
      }
    }
  }
  return warnings.slice(0, 5);
}

export async function analyzeCurrentScreen({
  provider,
  config = {},
  mode,
  model,
  ollamaUrl,
  apiEndpoint,
  apiModel,
  prompt,
  attachScreen,
  analysisMode = 'fast',
  regenerate = false,
  confirmed,
  responseStyle = 'concise',
  explanationTone = 'beginner',
  imageDetail = 'auto',
  signal,
  onStage = null,
  onChunk = null,
}) {
  const runStartedAt = Date.now();
  const isDetailed = analysisMode === 'detailed';
  const numCtx = isDetailed ? 8192 : 4096;
  const hasMemoryCapture = Boolean(memoryCapture && memoryCapture.base64);
  const shouldAttachImage = attachScreen === true ? hasMemoryCapture : (attachScreen === false ? false : hasMemoryCapture && memoryHistory.length === 0);

  if (attachScreen === true && !hasMemoryCapture) {
    throw new Error('No current screen capture in memory. Click Rescan to observe your screen.');
  }

  if (regenerate && memoryHistory.length >= 2) {
    memoryHistory.pop(); // remove last assistant reply
    memoryHistory.pop(); // remove last user prompt (will be re-added on success)
  }

  const activeProvider = PROVIDER_META[provider]
    ? provider
    : (mode === 'api' ? 'openai' : 'ollama');
  const meta = PROVIDER_META[activeProvider];
  const resolvedConfig = activeProvider === 'ollama'
    ? { url: config.url || ollamaUrl, model: config.model || model }
    : {
        endpoint: config.endpoint || apiEndpoint || meta.defaultEndpoint,
        model: config.model || apiModel || '',
        apiVersion: config.apiVersion || meta.defaultApiVersion || '2023-06-01',
      };

  // Run fast in-memory OCR & layout detection on attached screenshots (Windows built-in, zero disk writes).
  let ocrContext = null;
  if (shouldAttachImage) {
    onStage?.('Reading text/code...');
    ocrContext = await extractScreenTextInMemory(memoryCapture.base64, {
      timeoutMs: isDetailed ? 5000 : 3500,
      signal,
    });
    if (signal?.aborted) {
      throw makeProviderError({ kind: 'cancelled', status: 0, retryable: false, title: 'Cancelled', message: 'Cancelled.' });
    }
  }

  const systemPrompt = buildSystemPrompt(responseStyle, explanationTone, {
    hasScreen: shouldAttachImage,
    analysisMode: isDetailed ? 'detailed' : 'fast',
    ocrContext,
  });
  const defaultScreenPrompt = 'Inspect the visible screen for useful information, identify the active task, look for possible errors or problems, and provide actionable help. If code is visible, inspect the code rather than merely describing the image.';
  const rawUserPrompt = (prompt && prompt.trim()) || (shouldAttachImage ? defaultScreenPrompt : 'Hello!');

  let userPrompt = rawUserPrompt;
  if (shouldAttachImage && ocrContext?.ok && ocrContext.text) {
    const ocrBudget = isDetailed ? 2800 : 1600;
    const clippedOcr = ocrContext.text.slice(0, ocrBudget);
    userPrompt = `${rawUserPrompt}\n\n[Local OCR helper text — verify exact characters, tags, and punctuation against the screenshot image]:\n${clippedOcr}`;
  }
  const nowIso = new Date().toISOString();

  onStage?.(shouldAttachImage ? 'Identifying relevant content...' : 'Preparing response...');

  if (activeProvider === 'ollama') {
    const origin = validateLocalOllamaUrl(resolvedConfig.url);
    if (!resolvedConfig.model) {
      throw new Error('No Ollama model selected. Open Dashboard → Screen Scan & AI to pick one.');
    }
    const status = await checkOllama(origin);
    if (!status.running) throw new Error(status.error || 'Could not connect to local Ollama.');
    const matched = status.models.find((m) => m.name === resolvedConfig.model);
    if (!matched) {
      throw new Error(`Model "${resolvedConfig.model}" is not installed in local Ollama.`);
    }
    if (shouldAttachImage && !matched.vision) {
      throw makeProviderError({
        kind: 'vision_unsupported',
        status: 0,
        retryable: false,
        title: 'Vision not supported',
        message: 'The selected model cannot process screenshot images.',
      });
    }
  } else {
    if (shouldAttachImage && confirmed !== true) {
      throw new Error('External processing blocked: confirmation is required before sending your screen off-device.');
    }
    const apiKey = loadApiKey(activeProvider);
    if (!apiKey && activeProvider !== 'custom') {
      throw new Error(`No ${meta.label} API key saved. Open Dashboard → Screen Scan & AI to add your key securely.`);
    }
    if (!resolvedConfig.model) {
      throw new Error(`No model selected for ${meta.label}. Open Dashboard → Screen Scan & AI to configure one.`);
    }
    if (shouldAttachImage) {
      const visionCheck = classifyVisionCapability(activeProvider, resolvedConfig.model);
      if (visionCheck.vision === 'unsupported') {
        throw makeProviderError({
          kind: 'vision_unsupported',
          status: 0,
          retryable: false,
          title: 'Vision not supported',
          message: 'The selected model cannot process screenshot images.',
        });
      }
    }
  }

  const useOllamaStream = activeProvider === 'ollama' && typeof onChunk === 'function';
  const apiKey = activeProvider === 'ollama' ? '' : loadApiKey(activeProvider);
  let req;
  try {
    req = buildProviderAnalysisRequest(activeProvider, resolvedConfig, apiKey, {
      systemPrompt,
      history: memoryHistory,
      userPrompt,
      imageBase64: shouldAttachImage ? memoryCapture.base64 : '',
      imageDetail,
      stream: useOllamaStream,
      keepAlive: '10m',
      numPredict: isDetailed || responseStyle === 'detailed' ? 2048 : 1024,
      numCtx,
    });
  } catch (err) {
    lastError = { provider: activeProvider, kind: 'config', title: 'Configuration error', message: err.message, retryable: false, at: nowIso };
    throw err;
  }

  onStage?.(shouldAttachImage ? 'Analysing...' : 'Preparing response...');
  const modelReqStartedAt = Date.now();
  let firstTokenMs = null;

  let res;
  try {
    res = await fetchWithTimeout(req.url, {
      method: 'POST',
      headers: req.headers,
      body: JSON.stringify(req.body),
    }, activeProvider === 'ollama' ? 180_000 : 90_000, signal);
  } catch (err) {
    if (signal?.aborted) {
      throw makeProviderError({ kind: 'cancelled', status: 0, retryable: false, title: 'Cancelled', message: 'Cancelled.' });
    }
    const classified = activeProvider === 'ollama'
      ? classifyOllamaVisionError(err, null, err?.message, { stage: 'vision_inference', timeoutMs: 180_000 })
      : classifyNetworkError(err, meta.label);
    if (classified.kind !== 'cancelled') {
      lastError = { provider: activeProvider, kind: classified.kind, title: classified.title, message: classified.message, retryable: Boolean(classified.retryable), at: nowIso };
    }
    throw makeProviderError(classified);
  }

  if (!res.ok) {
    const info = await readErrorInfo(res);
    const displayModel = activeProvider === 'gemini'
      ? normalizeGeminiModelId(resolvedConfig.model)
      : resolvedConfig.model;
    const classified = classifyHttpError(res.status, info.message, meta.label, {
      provider: activeProvider,
      model: displayModel,
      stage: shouldAttachImage ? 'image_analysis' : 'chat',
      providerCode: info.code,
      secrets: apiKey ? [apiKey] : [],
    });
    lastError = {
      provider: activeProvider,
      model: displayModel,
      kind: classified.kind,
      status: classified.status,
      providerCode: classified.providerCode,
      stage: classified.stage,
      title: classified.title,
      message: classified.message,
      detail: classified.detail,
      retryable: classified.retryable,
      at: nowIso,
    };
    throw makeProviderError(classified);
  }

  let text = '';
  let usage = null;

  if (useOllamaStream && res.body && typeof res.body.getReader === 'function') {
    onStage?.('Streaming response...');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      if (signal?.aborted) {
        try { await reader.cancel(); } catch { /* ignore */ }
        throw makeProviderError({ kind: 'cancelled', status: 0, retryable: false, title: 'Cancelled', message: 'Cancelled.' });
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const chunk = JSON.parse(trimmed);
          const delta = chunk?.message?.content || chunk?.response || '';
          if (delta) {
            if (firstTokenMs === null) firstTokenMs = Date.now() - modelReqStartedAt;
            text += delta;
            onChunk(delta, text);
          }
          if (chunk?.done && (chunk.eval_count || chunk.prompt_eval_count)) {
            usage = {
              inputTokens: chunk.prompt_eval_count || 0,
              outputTokens: chunk.eval_count || 0,
            };
          }
        } catch {
          // Ignore malformed partial line.
        }
      }
    }
    const tail = buffer.trim();
    if (tail) {
      try {
        const chunk = JSON.parse(tail);
        const delta = chunk?.message?.content || chunk?.response || '';
        if (delta) {
          if (firstTokenMs === null) firstTokenMs = Date.now() - modelReqStartedAt;
          text += delta;
          onChunk(delta, text);
        }
      } catch { /* ignore */ }
    }
  } else {
    const data = await res.json();
    const parsed = parseProviderResponse(activeProvider, data);
    text = parsed.text;
    usage = parsed.usage;
    firstTokenMs = Date.now() - modelReqStartedAt;
  }

  const obs = parseObservation(text);
  const staticWarnings = runStaticCodeChecks(obs.reply);
  if (staticWarnings.length > 0) {
    obs.unclearNotes = [...(obs.unclearNotes || []), ...staticWarnings];
  }
  obs.hasScreen = shouldAttachImage;
  if (!shouldAttachImage) {
    obs.screenType = 'chat';
  } else if (ocrContext?.ok && ocrContext.screenType && ocrContext.screenType !== 'general') {
    obs.screenType = ocrContext.screenType;
  }

  const timings = {
    ocrMs: ocrContext?.ocrMs ?? 0,
    ocrOk: Boolean(ocrContext?.ok),
    firstTokenMs,
    totalMs: Date.now() - runStartedAt,
    analysisMode: isDetailed ? 'detailed' : 'fast',
    numCtx,
    screenType: obs.screenType,
    tabs: ocrContext?.tabs || [],
  };
  obs.timings = timings;

  pushHistory(userPrompt, obs.reply);
  if (shouldAttachImage) sessionScanCount += 1;
  if (usage) {
    lastUsage = { provider: activeProvider, model: resolvedConfig.model, ...usage, at: nowIso };
  }

  return {
    provider: activeProvider,
    providerLabel: meta.shortLabel,
    mode: activeProvider === 'ollama' ? 'ollama' : 'api',
    model: resolvedConfig.model,
    usage,
    timings,
    attachedScreen: shouldAttachImage,
    sessionScanCount,
    capture: getMemoryCaptureMeta(),
    observation: obs,
  };
}
