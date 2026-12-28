import {
  API_ERROR_CODES,
  type ApiErrorCode,
  type ApiErrorResponse,
} from '../contracts/index.js';

/**
 * JSON API client for web, Expo, and scripts.
 *
 * No React and no global state: platform wrappers decide how tokens are
 * obtained (`expo-secure-store`) and how errors are surfaced.
 */

const STATUS_CODES: Record<number, ApiErrorCode> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  422: 'unprocessable_entity',
  429: 'rate_limited',
  501: 'not_implemented',
};

/** A request with no answer by then fails, so no screen waits forever. */
const TIME_LIMIT_MS = 20_000;

export interface AppErrorOptions {
  requestId?: string;
  details?: unknown;
  cause?: unknown;
}

export class AppError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly requestId?: string;
  readonly details?: unknown;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(
      message,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.requestId = options.requestId;
    this.details = options.details;
  }
}

export interface ApiClientOptions {
  /** Origin of the API, e.g. `http://localhost:3000` or `https://app.example`. */
  baseUrl: string;
  mode: 'cookie' | 'bearer';
  /** Required for bearer mode; may be async (SecureStore, Clerk, ...). */
  getToken?: () => string | null | Promise<string | null>;
  /** Injection point for tests and non-standard runtimes. */
  fetch?: typeof fetch;
}

export type QueryParams = Record<
  string,
  string | number | boolean | undefined | null
>;

export interface RequestOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  query?: QueryParams;
  /** For calls that are slow by nature, such as AI. */
  timeLimitMs?: number;
}

export interface ApiClient {
  get<T>(path: string, options?: RequestOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  delete<T>(path: string, options?: RequestOptions): Promise<T>;
}

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${normalizedBase}${normalizedPath}`);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }

  return url.toString();
}

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (typeof value !== 'object' || value === null || !('error' in value)) {
    return false;
  }

  const error = (value as { error: unknown }).error;
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const { code, message } = error as { code?: unknown; message?: unknown };
  return (
    typeof code === 'string' &&
    typeof message === 'string' &&
    API_ERROR_CODES.includes(code as ApiErrorCode)
  );
}

function codeForStatus(status: number): ApiErrorCode {
  return STATUS_CODES[status] ?? (status >= 500 ? 'internal_error' : 'request_failed');
}

/**
 * Runs `work` until it ends, the time is up, or `signal` cancels it. It does not
 * wait for `work` to notice: on a dead connection some platforms never do.
 */
async function withTimeLimit<T>(
  limitMs: number,
  signal: AbortSignal | undefined,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let stop: (reason: unknown) => void = () => undefined;
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = (reason) => {
      reject(new AppError(0, 'network_error', 'Network request failed', { cause: reason }));
      controller.abort(reason);
    };
  });
  const timer = setTimeout(() => stop(new Error(`No answer in ${limitMs} ms`)), limitMs);
  const cancel = () => stop(signal?.reason);
  signal?.addEventListener('abort', cancel);

  try {
    if (signal?.aborted) cancel();
    return await Promise.race([stopped, work(controller.signal)]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const useCookies = options.mode === 'cookie';

  function request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    requestOptions?: RequestOptions,
  ): Promise<T> {
    return withTimeLimit(
      requestOptions?.timeLimitMs ?? TIME_LIMIT_MS,
      requestOptions?.signal,
      (signal) => send<T>(method, path, body, { ...requestOptions, signal }),
    );
  }

  async function send<T>(
    method: HttpMethod,
    path: string,
    body: unknown,
    requestOptions: RequestOptions,
  ): Promise<T> {
    const url = buildUrl(options.baseUrl, path, requestOptions.query);
    const headers = new Headers(requestOptions.headers);

    headers.set('Accept', 'application/json');
    if (body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }

    if (!useCookies) {
      const token = await options.getToken?.();
      if (!token) {
        throw new AppError(401, 'unauthorized', 'Not authenticated');
      }
      headers.set('Authorization', `Bearer ${token}`);
    }

    const init: RequestInit = {
      method,
      headers,
      credentials: useCookies ? 'include' : 'omit',
      signal: requestOptions.signal,
    };

    if (body !== undefined) {
      init.body = JSON.stringify(body);
    }

    let response: Response;
    try {
      response = await fetchImpl(url, init);
    } catch (cause) {
      throw new AppError(
        0,
        'network_error',
        'Network request failed',
        { cause },
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    let payload: unknown;
    if (text.length > 0) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = undefined;
      }
    }

    if (!response.ok) {
      const envelope = isApiErrorResponse(payload) ? payload : undefined;
      throw new AppError(
        response.status,
        envelope?.error.code ?? codeForStatus(response.status),
        envelope?.error.message ??
          `Request failed with status ${response.status}`,
        {
          requestId:
            envelope?.error.requestId ??
            response.headers.get('x-request-id') ??
            undefined,
          details: envelope?.error.details,
        },
      );
    }

    return payload as T;
  }

  return {
    get: (path, requestOptions) => request('GET', path, undefined, requestOptions),
    post: (path, body, requestOptions) =>
      request('POST', path, body, requestOptions),
    put: (path, body, requestOptions) =>
      request('PUT', path, body, requestOptions),
    patch: (path, body, requestOptions) =>
      request('PATCH', path, body, requestOptions),
    delete: (path, requestOptions) =>
      request('DELETE', path, undefined, requestOptions),
  };
}
