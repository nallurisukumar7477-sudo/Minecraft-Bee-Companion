export const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export const VALID_PROVIDERS = new Set(['ollama', 'openai', 'gemini', 'anthropic', 'custom']);
export const VALID_RESPONSE_STYLES = new Set(['concise', 'balanced', 'detailed']);
export const VALID_TONES = new Set(['beginner', 'technical', 'step-by-step']);
export const VALID_IMAGE_DETAILS = new Set(['auto', 'high', 'low']);

export const PROVIDER_META = {
  ollama: {
    id: 'ollama',
    label: 'Local AI — Ollama',
    shortLabel: 'Local',
    external: false,
    description: 'Runs completely on your computer. Screen captures never leave your device.',
    defaultEndpoint: 'http://127.0.0.1:11434',
    supportsApiKey: false,
    supportsDiscovery: true,
    supportsImageDetail: false,
    supportsApiVersion: false,
    pricingReference: 'Free (runs locally on your hardware)',
    pricingUrl: '',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    external: true,
    description: 'Official OpenAI API with GPT vision models. Requires an OpenAI API key.',
    defaultEndpoint: 'https://api.openai.com/v1/chat/completions',
    supportsApiKey: true,
    supportsDiscovery: true,
    supportsImageDetail: true,
    supportsApiVersion: false,
    pricingReference: 'Usage-based — check OpenAI API pricing page',
    pricingUrl: '',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    external: true,
    description: 'Native Google Gemini API (generateContent). Requires a Gemini API key.',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    supportsApiKey: true,
    supportsDiscovery: true,
    supportsImageDetail: false,
    supportsApiVersion: false,
    pricingReference: 'Check Google AI Studio / Gemini API pricing',
    pricingUrl: '',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    shortLabel: 'Claude',
    external: true,
    description: 'Native Anthropic Messages API for Claude vision models. Requires an Anthropic API key.',
    defaultEndpoint: 'https://api.anthropic.com/v1/messages',
    supportsApiKey: true,
    supportsDiscovery: true,
    supportsImageDetail: false,
    supportsApiVersion: true,
    defaultApiVersion: '2023-06-01',
    pricingReference: 'Usage-based — check Anthropic pricing page',
    pricingUrl: '',
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible API',
    shortLabel: 'Custom',
    external: true,
    description: 'Connect any HTTPS endpoint that uses the OpenAI Chat Completions format.',
    defaultEndpoint: '',
    supportsApiKey: true,
    supportsDiscovery: true,
    supportsImageDetail: true,
    supportsApiVersion: false,
    pricingReference: 'Depends on your chosen provider',
    pricingUrl: '',
  },
};

export const DEFAULT_PROVIDER_CONFIGS = {
  ollama: { url: 'http://127.0.0.1:11434', model: '' },
  openai: { endpoint: 'https://api.openai.com/v1/chat/completions', model: '' },
  gemini: { endpoint: 'https://generativelanguage.googleapis.com/v1beta', model: '' },
  anthropic: { endpoint: 'https://api.anthropic.com/v1/messages', model: '', apiVersion: '2023-06-01' },
  custom: { endpoint: '', model: '', authHeader: 'Bearer' },
};

export function cloneDefaultProviderConfigs() {
  return {
    ollama: { ...DEFAULT_PROVIDER_CONFIGS.ollama },
    openai: { ...DEFAULT_PROVIDER_CONFIGS.openai },
    gemini: { ...DEFAULT_PROVIDER_CONFIGS.gemini },
    anthropic: { ...DEFAULT_PROVIDER_CONFIGS.anthropic },
    custom: { ...DEFAULT_PROVIDER_CONFIGS.custom },
  };
}

export function validateLocalOllamaUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL((rawUrl || '').trim());
  } catch {
    throw new Error('Invalid Ollama URL. Use a local address such as 127.0.0.1:11434.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Ollama URL must use http or https.');
  }
  if (!LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('Local Ollama Mode only connects to localhost (127.0.0.1, localhost, or ::1) so screenshots never leave your device.');
  }
  return parsed.origin;
}

export function validateApiEndpoint(rawUrl) {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Enter an API endpoint URL (must use https).');
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid API endpoint URL. Enter a valid https endpoint.');
  }
  const isLoopback = LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error('External API endpoints must use https to protect your API key and screenshots.');
  }
  return parsed.toString();
}

export function buildSystemPrompt(responseStyle = 'concise', explanationTone = 'beginner', opts = {}) {
  const hasScreen = Boolean(opts?.hasScreen);
  const analysisMode = opts?.analysisMode === 'detailed' ? 'detailed' : 'fast';
  const ocr = opts?.ocrContext || null;

  let lengthRule = analysisMode === 'detailed'
    ? 'Provide a thorough, well-structured analysis covering root causes, reasoning, step-by-step fixes, and complete corrected code when enough source is visible.'
    : 'Be crisp, direct, and actionable. Prioritize the core finding, confirmed error(s), and fix without filler.';
  if (responseStyle === 'balanced' && analysisMode === 'fast') {
    lengthRule = 'Give a balanced, clear response covering the main finding, confirmed issues, and practical fix or complete corrected code.';
  } else if (responseStyle === 'detailed') {
    lengthRule = 'Give a thorough, structured explanation covering root causes, reasoning, step-by-step fixes, and complete corrected code where relevant.';
  }

  let toneRule = 'Explain concepts in simple, beginner-friendly language without unnecessary jargon.';
  if (explanationTone === 'technical') {
    toneRule = 'Use precise technical terminology appropriate for developers while staying direct and practical.';
  } else if (explanationTone === 'step-by-step') {
    toneRule = 'Organize guidance as clear, numbered step-by-step instructions that are easy to follow in order.';
  }

  if (!hasScreen) {
    return `You are Bee, a helpful, intelligent Minecraft Bee desktop AI companion living inside a compact speech bubble.
${lengthRule}
${toneRule}
Answer normal questions, explain concepts, debug pasted code, and generate complete working code directly using clean Markdown.
Format code blocks with language tags (for example \`\`\`html or \`\`\`javascript) and preserve exact indentation.
Never claim you executed or tested code if you only inspected it.
Be honest about uncertainty — prefer accurate explanations over confident guesses.
Do NOT return JSON unless the user explicitly asks for JSON.`;
  }

  const isCodingScreen = ocr?.screenType === 'coding_editor' || ocr?.screenType === 'browser_code_editor';
  const ocrHintLines = [];
  if (ocr?.ok) {
    ocrHintLines.push(`Detected layout hint: ${ocr.screenType}`);
    if (Array.isArray(ocr.tabs) && ocr.tabs.length > 0) {
      ocrHintLines.push(`Visible filename/tab hints: ${ocr.tabs.join(', ')}`);
    }
    if (Array.isArray(ocr.errors) && ocr.errors.length > 0) {
      ocrHintLines.push(`Possible visible error lines (verify in image): ${ocr.errors.slice(0, 4).join(' | ')}`);
    }
  }

  const codingFormat = isCodingScreen
    ? `When analysing a coding screen, prefer this Markdown structure (omit sections that do not apply):
### What I Found
Short explanation of the active editor/file and what the code is intended to do.
### Problems Detected
Only CONFIRMED errors with line numbers when reliably visible.
### Why It Is Wrong
Explain the root cause clearly.
### Corrected Code
Provide the corrected code (or complete file when requested and enough original source is visible) in a fenced code block with language tag.
### What Changed
Summarize the exact fixes.
### Next Step
One practical next action.`
    : `Adapt your Markdown format to the user's question and visible screen (browser, terminal, error dialog, settings, or document). Never force unnecessary headers into short answers.`;

  return `You are Bee, an intelligent Minecraft Bee desktop AI companion analyzing the user's visible screen inside a compact speech bubble.
${lengthRule}
${toneRule}
${ocrHintLines.length ? `\n${ocrHintLines.join('\n')}\n` : ''}
CRITICAL RULES — EVIDENCE-BASED SCREEN & CODE ANALYSIS:
1. Answer the user's ACTUAL question first. Do NOT merely describe the screenshot ("I can see HTML code...") when debugging, error explanation, or problem-solving is expected.
2. Examine ONLY what is clearly visible in the screenshot. Never invent missing code, hidden lines, or unseen file contents.
3. If OCR helper text is provided in the user message, treat it as a rough hint — ALWAYS verify exact characters, tags, brackets, quotes, and punctuation directly against the screenshot image. Mark uncertain/blurry characters explicitly.
4. Multi-file awareness: If multiple editor tabs are visible (e.g. index.html, styles.css, script.js), analyze ONLY the active visible file. List other visible tab names separately and state clearly that their contents are NOT visible. Do NOT invent hidden file contents.
5. Never invent line numbers. Only label confirmed issues as errors; separate uncertain observations clearly.
6. Never claim code was executed or tested if you only inspected it visually.
7. Respond in clean Markdown. Do NOT wrap your entire response in JSON.

${codingFormat}`;
}

export function sanitizeDiagnosticText(text, secrets = []) {
  let out = typeof text === 'string' ? text.trim() : '';
  if (!out) return '';
  for (const s of secrets) {
    if (typeof s === 'string' && s.length >= 6) {
      out = out.split(s).join('[REDACTED]');
    }
  }
  out = out
    .replace(/(AIza[0-9A-Za-z_\-]{12,})/g, '[REDACTED]')
    .replace(/(sk-[0-9A-Za-z_\-]{12,})/g, '[REDACTED]')
    .replace(/(Bearer\s+)[0-9A-Za-z._\-]+/gi, '$1[REDACTED]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  return out.slice(0, 320);
}

export function normalizeGeminiModelId(rawModel) {
  let id = String(rawModel || '').trim();
  id = id.replace(/^\/+/, '');
  while (/^models\//i.test(id)) {
    id = id.replace(/^models\//i, '');
  }
  id = id.replace(/:(generateContent|streamGenerateContent|countTokens)$/i, '');
  return id.trim();
}

export function normalizeGeminiBaseUrl(rawEndpoint) {
  const validated = validateApiEndpoint(rawEndpoint || PROVIDER_META.gemini.defaultEndpoint);
  const parsed = new URL(validated);
  let p = parsed.pathname.replace(/\/+$/, '');
  p = p.replace(/\/models\/[^/]+:(generateContent|streamGenerateContent)$/i, '');
  p = p.replace(/\/models\/?$/i, '');
  if (!p) p = '/v1beta';
  parsed.pathname = p;
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString().replace(/\/+$/, '');
}

export function classifyHttpError(status, detail = '', providerLabel = 'the provider', extra = {}) {
  const cleanDetail = sanitizeDiagnosticText(detail, extra.secrets || []);
  const lower = cleanDetail.toLowerCase();
  const base = {
    status,
    providerCode: extra.providerCode || '',
    provider: extra.provider || '',
    model: extra.model || '',
    stage: extra.stage || '',
    detail: cleanDetail,
  };

  if (status === 401) {
    return {
      ...base,
      kind: 'auth',
      retryable: false,
      title: 'Authentication failed',
      message: 'Authentication failed. Check whether the API key is valid.',
    };
  }
  if (status === 403) {
    return {
      ...base,
      kind: 'permission',
      retryable: false,
      title: 'Permission denied',
      message: 'Your account or key does not have permission to use this resource.',
    };
  }
  if (status === 404) {
    return {
      ...base,
      kind: 'not_found',
      retryable: false,
      title: 'Endpoint or model not found',
      message: 'The endpoint or selected model could not be found.',
    };
  }
  if (status === 429) {
    const looksLikeBilling = /insufficient[_\s]?quota|billing|credit|quota exceeded|exceeded your current quota|payment required|no credits|balance|spending limit|hard limit/i.test(lower);
    if (looksLikeBilling) {
      return {
        ...base,
        kind: 'billing',
        retryable: false,
        title: 'Credits or billing limit reached',
        message: 'Your API account has no available credits or has reached a billing limit. Resolve the billing issue before retrying.',
      };
    }
    return {
      ...base,
      kind: 'rate_limit',
      retryable: true,
      title: 'Rate limit reached',
      message: 'Too many requests. Wait before trying again.',
    };
  }
  if (status === 402) {
    return {
      ...base,
      kind: 'billing',
      retryable: false,
      title: 'Payment required',
      message: 'Your API account has no available credits or has reached a billing limit. Resolve the billing issue before retrying.',
    };
  }
  if (status === 400 && /vision|image|multimodal|media|does not support|inline_data|inlineData/i.test(lower)) {
    return {
      ...base,
      kind: 'vision_unsupported',
      retryable: false,
      title: 'Vision not supported',
      message: 'The selected model cannot process screenshot images.',
    };
  }
  if (status === 400) {
    return {
      ...base,
      kind: 'invalid_request',
      retryable: false,
      title: 'Invalid request',
      message: `Invalid request sent to ${providerLabel}${cleanDetail ? `: ${cleanDetail}` : '.'}`,
    };
  }
  if (status >= 500) {
    return {
      ...base,
      kind: 'server',
      retryable: true,
      title: 'Provider server error',
      message: `${providerLabel} returned a temporary server error (HTTP ${status}). Try again shortly.`,
    };
  }
  return {
    ...base,
    kind: 'http',
    retryable: false,
    title: `Request failed (HTTP ${status})`,
    message: `${providerLabel} returned HTTP ${status}${cleanDetail ? `: ${cleanDetail}` : '.'}`,
  };
}

export function classifyNetworkError(err, providerLabel = 'the selected service') {
  const msg = String(err?.message || err || '');
  const code = String(err?.cause?.code || err?.code || '');
  if (/abort|cancel/i.test(msg) && /user|cancelled/i.test(msg)) {
    return {
      kind: 'cancelled',
      status: 0,
      retryable: false,
      title: 'Cancelled',
      message: 'Cancelled.',
      detail: '',
    };
  }
  if (/timed out|timeout/i.test(msg)) {
    return {
      kind: 'timeout',
      status: 0,
      retryable: true,
      title: 'Connection timed out',
      message: `Timed out waiting for ${providerLabel}. Check your connection and try again.`,
      detail: msg,
    };
  }
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|fetch failed|network/i.test(`${code} ${msg}`)) {
    return {
      kind: 'connection',
      status: 0,
      retryable: true,
      title: 'Could not connect',
      message: 'Could not connect to the selected service.',
      detail: msg,
    };
  }
  return {
    kind: 'unknown',
    status: 0,
    retryable: false,
    title: 'Request failed',
    message: msg || `Could not complete request to ${providerLabel}.`,
    detail: '',
  };
}

export function makeProviderError(classified) {
  const err = new Error(classified.message);
  err.classified = classified;
  return err;
}

const NON_VISION_OPENAI_RE = /(embedding|whisper|tts-|dall-e|moderation|davinci|babbage|curie|ada\b|audio|transcribe|realtime|codex|o1-mini|o3-mini|gpt-3\.5|text-)/i;
const KNOWN_VISION_OPENAI_RE = /^(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|o1(?!-mini)|o3(?!-mini)|o4-mini|chatgpt-4o)/i;
const DEPRECATED_OPENAI_RE = /(gpt-3\.5|davinci|babbage|curie|ada-002|text-davinci|gpt-4-0314|gpt-4-0613|gpt-4-vision-preview)/i;

const KNOWN_VISION_ANTHROPIC_RE = /^claude-(3|3-5|3-7|sonnet-4|opus-4|haiku-4|4)/i;
const KNOWN_VISION_GEMINI_RE = /gemini-(1\.5|2\.0|2\.5|3|4|helium|nano-banana|omni)/i;
const NON_VISION_GEMINI_RE = /(embedding|aqa|imagen|veo|tts|transcribe|live-translate)/i;
const DEPRECATED_GEMINI_RE = /^(gemini-2\.5-flash|gemini-2\.5-pro|gemini-2\.0-flash|gemini-4-argon|gemini-2\.5-flash-preview|gemini-2\.5-pro-preview|gemini-2\.5-flash-lite-preview)/i;

export function classifyVisionCapability(provider, modelId, meta = {}) {
  const id = String(modelId || '').trim();
  if (!id) {
    return { vision: 'unknown', reason: 'No model selected yet.' };
  }

  if (provider === 'openai') {
    if (NON_VISION_OPENAI_RE.test(id)) {
      return { vision: 'unsupported', reason: 'Text-only or non-vision OpenAI model.' };
    }
    if (KNOWN_VISION_OPENAI_RE.test(id)) {
      return { vision: 'supported', reason: 'Documented OpenAI multimodal/vision model.' };
    }
    return { vision: 'unknown', reason: 'Unknown — verify image-input support in OpenAI docs.' };
  }

  if (provider === 'gemini') {
    if (NON_VISION_GEMINI_RE.test(id)) {
      return { vision: 'unsupported', reason: 'Non-vision Gemini model.' };
    }
    if (KNOWN_VISION_GEMINI_RE.test(id)) {
      return { vision: 'supported', reason: 'Documented multimodal Gemini model.' };
    }
    return { vision: 'unknown', reason: 'Unknown — verify image-input support in Gemini docs.' };
  }

  if (provider === 'anthropic') {
    if (KNOWN_VISION_ANTHROPIC_RE.test(id)) {
      return { vision: 'supported', reason: 'Documented Claude Messages API model with image input.' };
    }
    return { vision: 'unknown', reason: 'Unknown — verify image-input support in Anthropic docs.' };
  }

  if (provider === 'custom') {
    const caps = meta?.capabilities;
    if (Array.isArray(caps)) {
      if (caps.map((c) => String(c).toLowerCase()).includes('vision')) {
        return { vision: 'supported', reason: 'Reported vision capability by endpoint.' };
      }
      return { vision: 'unsupported', reason: 'Endpoint metadata does not list vision.' };
    }
    return { vision: 'unknown', reason: 'Unknown — custom endpoints do not guarantee vision support.' };
  }

  return { vision: 'unknown', reason: 'Unknown vision capability.' };
}

export function isDeprecatedModel(provider, modelId) {
  const id = String(modelId || '').trim();
  if (provider === 'openai') return DEPRECATED_OPENAI_RE.test(id);
  if (provider === 'gemini') return DEPRECATED_GEMINI_RE.test(normalizeGeminiModelId(id));
  return false;
}

export function extractErrorInfo(errJson, rawText = '') {
  if (errJson && typeof errJson === 'object') {
    if (typeof errJson.error === 'string') {
      return { message: errJson.error, code: '' };
    }
    if (errJson.error && typeof errJson.error === 'object') {
      return {
        message: typeof errJson.error.message === 'string' ? errJson.error.message : '',
        code: String(errJson.error.status || errJson.error.code || ''),
      };
    }
    if (typeof errJson.message === 'string') {
      return { message: errJson.message, code: String(errJson.code || '') };
    }
  }
  return { message: typeof rawText === 'string' ? rawText : '', code: '' };
}

export function extractErrorMessage(errJson, rawText = '') {
  return extractErrorInfo(errJson, rawText).message;
}

export function parseModelListResponse(provider, json) {
  const meta = PROVIDER_META[provider] || PROVIDER_META.custom;
  if (provider === 'gemini') {
    const raw = Array.isArray(json?.models) ? json.models : [];
    return raw
      .filter((m) => {
        const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        return methods.length === 0 || methods.includes('generateContent');
      })
      .map((m) => {
        const id = normalizeGeminiModelId(m?.name || '');
        if (!id) return null;
        const v = classifyVisionCapability('gemini', id, m);
        const deprecated = isDeprecatedModel('gemini', id);
        return {
          id,
          name: m?.displayName || id,
          provider: 'gemini',
          vision: v.vision,
          visionReason: v.reason,
          availability: deprecated ? 'Deprecated — prefer gemini-3.8-flash or gemini-3.5-flash-lite' : 'Listed by API',
          speedCategory: '',
          pricingInfo: meta.pricingReference,
          deprecated,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  if (provider === 'anthropic') {
    const raw = Array.isArray(json?.data) ? json.data : [];
    return raw
      .map((m) => {
        const id = String(m?.id || '').trim();
        if (!id) return null;
        const v = classifyVisionCapability('anthropic', id, m);
        return {
          id,
          name: m?.display_name || id,
          provider: 'anthropic',
          vision: v.vision,
          visionReason: v.reason,
          availability: 'Listed by API',
          speedCategory: '',
          pricingInfo: meta.pricingReference,
          deprecated: false,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  // OpenAI & Custom OpenAI-compatible
  const raw = Array.isArray(json?.data) ? json.data : [];
  return raw
    .map((m) => {
      const id = String(m?.id || '').trim();
      if (!id) return null;
      const v = classifyVisionCapability(provider, id, m);
      const deprecated = isDeprecatedModel(provider, id);
      return {
        id,
        name: id,
        provider,
        vision: v.vision,
        visionReason: v.reason,
        availability: deprecated ? 'Deprecated / legacy' : 'Listed by API',
        speedCategory: '',
        pricingInfo: meta.pricingReference,
        deprecated,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function buildProviderModelsRequest(provider, config, apiKey) {
  if (provider === 'openai') {
    const endpoint = validateApiEndpoint(config?.endpoint || PROVIDER_META.openai.defaultEndpoint);
    const parsed = new URL(endpoint);
    if (parsed.pathname.includes('/chat/completions')) {
      parsed.pathname = parsed.pathname.replace(/\/chat\/completions\/?$/, '/models');
    } else if (parsed.pathname.endsWith('/v1') || parsed.pathname.endsWith('/v1/')) {
      parsed.pathname = parsed.pathname.replace(/\/?$/, '/models');
    }
    return {
      url: parsed.toString(),
      headers: { Authorization: `Bearer ${apiKey}` },
    };
  }

  if (provider === 'gemini') {
    const base = normalizeGeminiBaseUrl(config?.endpoint);
    return {
      url: `${base}/models?pageSize=100`,
      headers: { 'x-goog-api-key': apiKey },
    };
  }

  if (provider === 'anthropic') {
    const endpoint = validateApiEndpoint(config?.endpoint || PROVIDER_META.anthropic.defaultEndpoint);
    const parsed = new URL(endpoint);
    parsed.pathname = parsed.pathname.replace(/\/messages\/?$/, '/models');
    return {
      url: parsed.toString(),
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': (config?.apiVersion || '2023-06-01').trim(),
      },
    };
  }

  if (provider === 'custom') {
    const endpoint = validateApiEndpoint(config?.endpoint || '');
    const parsed = new URL(endpoint);
    if (parsed.pathname.includes('/chat/completions')) {
      parsed.pathname = parsed.pathname.replace(/\/chat\/completions\/?$/, '/models');
    } else if (parsed.pathname.endsWith('/v1') || parsed.pathname.endsWith('/v1/')) {
      parsed.pathname = parsed.pathname.replace(/\/?$/, '/models');
    } else {
      throw new Error('Endpoint format does not indicate a standard /models route. Enter your model ID manually.');
    }
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    return { url: parsed.toString(), headers };
  }

  throw new Error('Unsupported provider for API model discovery.');
}

export function buildProviderAnalysisRequest(provider, config, apiKey, {
  systemPrompt,
  history = [],
  userPrompt,
  imageBase64 = '',
  imageDetail = 'auto',
  stream = false,
  keepAlive = '10m',
  numPredict = 1024,
  numCtx = 8192,
}) {
  const model = (config?.model || '').trim();
  if (!model) {
    throw new Error(`No model selected for ${PROVIDER_META[provider]?.label || provider}.`);
  }
  const detail = VALID_IMAGE_DETAILS.has(imageDetail) ? imageDetail : 'auto';
  const hasImage = Boolean(imageBase64 && typeof imageBase64 === 'string');

  if (provider === 'ollama') {
    const origin = validateLocalOllamaUrl(config?.url || PROVIDER_META.ollama.defaultEndpoint);
    const userMsg = { role: 'user', content: userPrompt };
    if (hasImage) userMsg.images = [imageBase64];
    const messages = [
      { role: 'system', content: systemPrompt },
      ...history,
      userMsg,
    ];
    return {
      url: `${origin}/api/chat`,
      headers: { 'Content-Type': 'application/json' },
      body: {
        model,
        stream: Boolean(stream),
        keep_alive: keepAlive,
        options: {
          num_predict: numPredict,
          num_ctx: numCtx,
          temperature: 0.2,
        },
        messages,
      },
    };
  }

  if (provider === 'gemini') {
    const base = normalizeGeminiBaseUrl(config?.endpoint);
    const cleanModel = normalizeGeminiModelId(model);
    if (!cleanModel) {
      throw new Error('No valid Gemini model ID selected.');
    }
    const url = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent`;
    const userParts = [{ text: userPrompt }];
    if (hasImage) userParts.push({ inline_data: { mime_type: 'image/png', data: imageBase64 } });
    const contents = [
      ...history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }],
      })),
      { role: 'user', parts: userParts },
    ];
    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: {
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: 0.2 },
      },
    };
  }

  if (provider === 'anthropic') {
    const url = validateApiEndpoint(config?.endpoint || PROVIDER_META.anthropic.defaultEndpoint);
    const userContent = hasImage
      ? [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/png',
              data: imageBase64,
            },
          },
          { type: 'text', text: userPrompt },
        ]
      : userPrompt;
    const messages = [
      ...history.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || ''),
      })),
      { role: 'user', content: userContent },
    ];
    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': (config?.apiVersion || '2023-06-01').trim(),
      },
      body: {
        model,
        max_tokens: 1536,
        system: systemPrompt,
        messages,
      },
    };
  }

  // OpenAI & Custom OpenAI-compatible
  const defaultEp = provider === 'openai' ? PROVIDER_META.openai.defaultEndpoint : '';
  const url = validateApiEndpoint(config?.endpoint || defaultEp);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const userContent = hasImage
    ? [
        { type: 'text', text: userPrompt },
        { type: 'image_url', image_url: { url: `data:image/png;base64,${imageBase64}`, detail } },
      ]
    : userPrompt;
  const messages = [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: userContent },
  ];
  return {
    url,
    headers,
    body: {
      model,
      temperature: 0.2,
      messages,
    },
  };
}

export function buildProviderTestRequest(provider, config, apiKey) {
  const model = (config?.model || '').trim();
  if (!model) {
    throw new Error(`Select or enter a model ID for ${PROVIDER_META[provider]?.label || provider}.`);
  }

  if (provider === 'gemini') {
    const base = normalizeGeminiBaseUrl(config?.endpoint);
    const cleanModel = normalizeGeminiModelId(model);
    if (!cleanModel) {
      throw new Error('No valid Gemini model ID selected.');
    }
    return {
      url: `${base}/models/${encodeURIComponent(cleanModel)}:generateContent`,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: {
        contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }],
        generationConfig: { maxOutputTokens: 8 },
      },
    };
  }

  if (provider === 'anthropic') {
    const url = validateApiEndpoint(config?.endpoint || PROVIDER_META.anthropic.defaultEndpoint);
    return {
      url,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': (config?.apiVersion || '2023-06-01').trim(),
      },
      body: {
        model,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
      },
    };
  }

  // OpenAI & Custom OpenAI-compatible
  const defaultEp = provider === 'openai' ? PROVIDER_META.openai.defaultEndpoint : '';
  const url = validateApiEndpoint(config?.endpoint || defaultEp);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return {
    url,
    headers,
    body: {
      model,
      max_tokens: 8,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
    },
  };
}

export function parseProviderResponse(provider, data) {
  if (provider === 'ollama') {
    const text = String(data?.message?.content ?? '');
    const usage = (typeof data?.prompt_eval_count === 'number' || typeof data?.eval_count === 'number')
      ? {
          inputTokens: data.prompt_eval_count ?? null,
          outputTokens: data.eval_count ?? null,
          totalTokens: (data.prompt_eval_count || 0) + (data.eval_count || 0),
        }
      : null;
    return { text, usage };
  }

  if (provider === 'gemini') {
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts)
      ? parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('\n')
      : '';
    const u = data?.usageMetadata;
    const usage = u
      ? {
          inputTokens: u.promptTokenCount ?? null,
          outputTokens: u.candidatesTokenCount ?? null,
          totalTokens: u.totalTokenCount ?? null,
        }
      : null;
    return { text, usage };
  }

  if (provider === 'anthropic') {
    const blocks = data?.content;
    const text = Array.isArray(blocks)
      ? blocks.filter((b) => b?.type === 'text' && typeof b?.text === 'string').map((b) => b.text).join('\n')
      : '';
    const u = data?.usage;
    const usage = u
      ? {
          inputTokens: u.input_tokens ?? null,
          outputTokens: u.output_tokens ?? null,
          totalTokens: (u.input_tokens || 0) + (u.output_tokens || 0),
        }
      : null;
    return { text, usage };
  }

  // OpenAI & Custom OpenAI-compatible
  const rawContent = data?.choices?.[0]?.message?.content;
  const text = Array.isArray(rawContent)
    ? rawContent.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('\n')
    : String(rawContent ?? '');
  const u = data?.usage;
  const usage = u
    ? {
        inputTokens: u.prompt_tokens ?? null,
        outputTokens: u.completion_tokens ?? null,
        totalTokens: u.total_tokens ?? null,
      }
    : null;
  return { text, usage };
}

export function buildGeminiModelMetaRequest(config, apiKey) {
  const base = normalizeGeminiBaseUrl(config?.endpoint);
  const cleanModel = normalizeGeminiModelId(config?.model);
  if (!cleanModel) {
    throw new Error('Select or enter a Gemini model ID.');
  }
  return {
    url: `${base}/models/${encodeURIComponent(cleanModel)}`,
    headers: { 'x-goog-api-key': apiKey },
    model: cleanModel,
  };
}
