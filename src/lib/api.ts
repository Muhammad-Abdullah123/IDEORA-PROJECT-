export interface ApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T & {
    success?: boolean;
    code?: string;
    message?: string;
    retryAfterSeconds?: number;
    fieldErrors?: Record<string, string>;
  };
}

export async function apiRequest<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    isFormData?: boolean;
  } = {}
): Promise<ApiResponse<T>> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    'X-Requested-With': 'IDEORA-Web',
  };

  let body: BodyInit | undefined;
  if (options.isFormData && options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  try {
    const res = await fetch(path, {
      method,
      headers,
      body,
      credentials: 'include',
    });

    const json = await res.json().catch(() => ({
      success: false,
      code: 'UNEXPECTED_SERVER_ERROR',
      message: 'Unexpected response received from server.',
    }));

    return {
      ok: res.ok,
      status: res.status,
      data: json,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: {
        success: false,
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the IDEORA server. Verify your connection and try again.',
      } as ApiResponse<T>['data'],
    };
  }
}

export function formatShortDate(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function statusLabel(raw: string): string {
  return raw
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
