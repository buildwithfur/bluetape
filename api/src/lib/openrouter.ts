/**
 * The one place that calls OpenRouter. Translation and meal suggestions bring
 * their own prompt, model and validation; this owns transport and failure codes.
 */
export const OPENROUTER_ENDPOINT =
  'https://openrouter.ai/api/v1/chat/completions';

/**
 * OpenRouter picks the company that runs a model, without those that keep or train
 * on the text. Google AI Studio's terms rule out apps that people under 18 use;
 * Vertex, Google's other host, stays. The worker has the same in `openrouter.py`.
 */
const PROVIDER = { data_collection: 'deny', ignore: ['google-ai-studio'] };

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
}

export interface JsonRequest extends CompletionRequest {
  /** Sent as JSON, so text typed by people stays data. */
  input: unknown;
}

export interface TextRequest extends CompletionRequest {
  input: string;
}

export interface CompletionOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  /** Stops the call when the person who asked has gone. */
  signal?: AbortSignal;
}

/** Injected in tests; the default is `completeJson`. */
export type Complete = (
  request: JsonRequest,
  options?: CompletionOptions,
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

/** Returns the reply's JSON text. */
export const completeJson: Complete = (request, options = {}) =>
  complete(request, JSON.stringify(request.input), { response_format: { type: 'json_object' } }, options);

/** Returns the reply as plain text, which is quicker than JSON. */
export const completeText = async (
  request: TextRequest,
  options: CompletionOptions = {},
): Promise<string> => (await complete(request, request.input, {}, options)).trim();

/** The timeout covers reading the body too. */
async function complete(
  request: CompletionRequest,
  content: string,
  format: { response_format?: { type: 'json_object' } },
  options: CompletionOptions,
): Promise<string> {
  const apiKey = options.apiKey ?? envValue('OPENROUTER_API_KEY');
  if (!apiKey) throw new ProviderError('provider_not_configured');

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
        provider: PROVIDER,
        // The fallback spends its time and reply budget on thinking if it may.
        reasoning: {
          effort: request.model === FALLBACK_MODEL ? 'none' : request.reasoningEffort,
        },
        temperature: request.temperature,
        max_tokens: request.maxTokens,
        ...format,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content },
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
const FINAL_CODES = ['provider_cancelled', 'provider_not_configured'];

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
