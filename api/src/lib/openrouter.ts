/**
 * The one place that calls OpenRouter. Translation and meal suggestions bring
 * their own prompt, model and validation; this owns transport and failure codes.
 */
export const OPENROUTER_ENDPOINT =
  'https://openrouter.ai/api/v1/chat/completions';

/**
 * The one company allowed to run each model. The app names these companies to the
 * people whose text is sent, so a model that isn't here is refused. Before adding
 * a host, update the consent screen and privacy policy. The worker keeps the same
 * list in `openrouter.py`.
 */
const HOSTS: Record<string, string> = {
  'google/gemini-3.6-flash': 'google-vertex/global',
  'google/gemini-3.5-flash-lite': 'google-vertex/global',
  'deepseek/deepseek-v4.1-flash-1214': 'deepinfra/fp8',
};

/** Takes over when the main model fails. */
export const FALLBACK_MODEL = 'deepseek/deepseek-v4.1-flash-1214';

export type ReasoningEffort =
  | 'none'
  | 'minimal'
  | 'low'
  | 'medium'
  | 'high'
  | 'xhigh'
  | 'max';

/** `code` is safe to log and store: it never carries the reply or the key. */
export class ProviderError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'ProviderError';
    this.code = code;
  }
}

export interface CompletionRequest {
  model: string;
  reasoningEffort: ReasoningEffort;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  system: string;
  /** Sent as JSON, so text typed by people stays data. */
  input: unknown;
}

export interface CompletionOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  /** Stops the call when the person who asked has gone. */
  signal?: AbortSignal;
}

/** Injected in tests; the default is `completeJson`. */
export type Complete = (
  request: CompletionRequest,
  options: CompletionOptions,
) => Promise<string>;

interface OpenRouterResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: { content?: string | null };
  }>;
}

export function envValue(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}

/** Returns the reply's JSON text. The timeout covers reading the body too. */
export async function completeJson(
  request: CompletionRequest,
  options: CompletionOptions = {},
): Promise<string> {
  const apiKey = options.apiKey ?? envValue('OPENROUTER_API_KEY');
  if (!apiKey) throw new ProviderError('provider_not_configured');

  const host = HOSTS[request.model];
  if (!host) throw new ProviderError('provider_host_unknown');

  const timeout = AbortSignal.timeout(request.timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([timeout, options.signal])
    : timeout;

  let payload: OpenRouterResponse;
  try {
    const response = await (options.fetchImpl ?? fetch)(OPENROUTER_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: request.model,
        provider: { only: [host], allow_fallbacks: false, data_collection: 'deny' },
        // The fallback spends its time and reply budget on thinking if it may.
        reasoning: {
          effort: request.model === FALLBACK_MODEL ? 'none' : request.reasoningEffort,
        },
        temperature: request.temperature,
        max_tokens: request.maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: JSON.stringify(request.input) },
        ],
      }),
      signal,
    });
    if (!response.ok) throw new ProviderError(codeForStatus(response.status));
    payload = (await response.json()) as OpenRouterResponse;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (timeout.aborted) throw new ProviderError('provider_timeout');
    if (options.signal?.aborted) throw new ProviderError('provider_cancelled');
    throw new ProviderError('provider_network_error');
  }

  const choice = payload.choices?.[0];
  if (choice?.finish_reason !== 'stop' || !choice.message?.content) {
    throw new ProviderError('provider_incomplete_response');
  }
  return choice.message.content;
}

/** Another model can't help with these. */
const FINAL_CODES = ['provider_cancelled', 'provider_not_configured', 'provider_host_unknown'];

/**
 * Runs `ask` with the model, and once more with the fallback if the call fails or
 * the reply can't be used. `ask` checks the reply too, so both models meet the
 * same rules.
 */
export async function withFallback<T>(
  model: string,
  ask: (model: string) => Promise<T>,
): Promise<T> {
  try {
    return await ask(model);
  } catch (error) {
    if (
      !(error instanceof ProviderError) ||
      model === FALLBACK_MODEL ||
      FINAL_CODES.includes(error.code)
    ) {
      throw error;
    }
    console.warn(
      JSON.stringify({ level: 'warn', msg: 'model_fallback', model, code: error.code }),
    );
    return ask(FALLBACK_MODEL);
  }
}

function codeForStatus(status: number): string {
  if (status === 429) return 'provider_rate_limited';
  return status >= 500 ? 'provider_unavailable' : 'provider_request_rejected';
}
