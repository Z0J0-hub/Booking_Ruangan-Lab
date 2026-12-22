export type ApiClient = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;

export function createApiClient(getAccessToken: () => Promise<string | null>, fetcher = globalThis.fetch): ApiClient {
  return async <T>(path: string, { method = 'GET', body }: { method?: string; body?: unknown } = {}): Promise<T> => {
    if (!/^\/api\/[a-z0-9/-]+$/i.test(path)) throw new Error('Alamat API tidak valid.');
    const token = await getAccessToken();
    if (!token) throw new Error('Silakan masuk kembali.');
    const response = await fetcher(path, {
      method, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('API tidak tersedia. Periksa backend dan gateway.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result?.message || 'Permintaan API gagal.');
    return result as T;
  };
}
