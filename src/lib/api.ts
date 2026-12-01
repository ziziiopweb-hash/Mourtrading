export class ApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly missingVars?: string[];

  constructor(message: string, status: number, code?: string, missingVars?: string[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.missingVars = missingVars;
  }
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
}

export function isEndpointUnavailableError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return (
      err.status === 404 ||
      err.status === 405 ||
      err.status === 502 ||
      err.status === 503 ||
      err.status === 504 ||
      err.code === 'ENDPOINT_UNAVAILABLE' ||
      err.code === 'ENDPOINT_NOT_FOUND' ||
      err.code === 'NETWORK_ERROR' ||
      err.code === 'TIMEOUT'
    );
  }
  if (err instanceof Error) {
    return (
      err.message.includes('Failed to fetch') ||
      err.message.includes('NetworkError') ||
      err.message.includes('Load failed') ||
      err.name === 'AbortError'
    );
  }
  return false;
}

function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const rawBase =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim()
      : '';
  if (!rawBase) return url;
  return `${rawBase.replace(/\/+$/, '')}${url.startsWith('/') ? url : `/${url}`}`;
}

let activeIdTokenGetter: (() => Promise<string | null>) | null = null;

export function registerIdTokenGetter(fn: () => Promise<string | null>) {
  activeIdTokenGetter = fn;
}

function shouldRetryStatus(status: number): boolean {
  return status === 502 || status === 504 || status === 408;
}

export async function apiFetch<T>(url: string, init: ApiFetchOptions = {}): Promise<T> {
  const { timeoutMs = 30_000, retries = 0, signal: externalSignal, ...fetchInit } = init;
  const targetUrl = resolveApiUrl(url);

  const headers = new Headers(fetchInit.headers);
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('Content-Type') && fetchInit.body && typeof fetchInit.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'MourTrading');

  if (activeIdTokenGetter) {
    try {
      const token = await activeIdTokenGetter();
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    } catch {
      // Fall back to HttpOnly cookie session
    }
  }

  let attempt = 0;
  let lastError: unknown;

  while (attempt <= retries) {
    const controller = new AbortController();
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        throw new ApiError('Request cancelled', 499, 'REQUEST_CANCELLED');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const res = await fetch(targetUrl, {
        ...fetchInit,
        headers,
        credentials: 'include',
        signal: controller.signal,
      });

      const text = await res.text();
      let json: Record<string, unknown> = {};
      let parsedAsJson = false;
      try {
        json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
        parsedAsJson = true;
      } catch {
        const looksLikeHtmlOrNotFound =
          res.status === 404 ||
          text.includes('NOT_FOUND') ||
          text.includes('The page could not be found') ||
          text.trim().startsWith('<');
        json = {
          code: looksLikeHtmlOrNotFound ? 'ENDPOINT_UNAVAILABLE' : 'INVALID_RESPONSE',
          error: looksLikeHtmlOrNotFound
            ? 'Analysis endpoint could not be reached.'
            : 'Unexpected non-JSON response received.',
        };
      }

      if (!res.ok) {
        const code =
          typeof json.code === 'string'
            ? json.code
            : res.status === 404
              ? 'ENDPOINT_UNAVAILABLE'
              : res.status >= 500
                ? 'SERVER_ERROR'
                : undefined;

        const apiErr = new ApiError(
          parsedAsJson && typeof json.error === 'string'
            ? json.error
            : String(json.error || 'Request failed'),
          res.status,
          code,
          Array.isArray(json.missingVars) ? json.missingVars.map(String) : undefined,
        );

        if (attempt < retries && shouldRetryStatus(res.status)) {
          lastError = apiErr;
          attempt++;
          await new Promise((r) => setTimeout(r, 600 * attempt));
          continue;
        }
        throw apiErr;
      }

      return json as T;
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      if (timedOut) {
        const timeoutErr = new ApiError('Request timed out', 504, 'TIMEOUT');
        if (attempt < retries) {
          lastError = timeoutErr;
          attempt++;
          await new Promise((r) => setTimeout(r, 600 * attempt));
          continue;
        }
        throw timeoutErr;
      }
      if (externalSignal?.aborted) {
        throw new ApiError('Request cancelled', 499, 'REQUEST_CANCELLED');
      }
      const networkErr = new ApiError('Network connection failed', 0, 'NETWORK_ERROR');
      if (attempt < retries) {
        lastError = networkErr;
        attempt++;
        await new Promise((r) => setTimeout(r, 600 * attempt));
        continue;
      }
      throw networkErr;
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ApiError('Network connection failed', 0, 'NETWORK_ERROR');
}
