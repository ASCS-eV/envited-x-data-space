const API_URL = import.meta.env.VITE_API_URL ?? '/api'

/** Absolute API URL for direct resource references (img src, download hrefs, redirects). */
export const apiUrl = (path: string): string => `${API_URL}${path}`

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message)
  }
}

/** Error bodies are `{ message, code? }`; fall back to raw text for anything else. */
const fail = async (res: Response): Promise<never> => {
  const text = await res.text()
  let message = text || res.statusText
  let code: string | undefined
  try {
    const body = JSON.parse(text) as { message?: unknown; code?: unknown }
    if (typeof body.message === 'string') message = body.message
    if (typeof body.code === 'string') code = body.code
  } catch {
    // not JSON
  }
  throw new ApiError(res.status, message || `HTTP ${res.status}`, code)
}

/** 202/204 responses may have no body. */
const parse = async <T>(res: Response): Promise<T> => {
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  })
  if (!res.ok) await fail(res)
  return parse<T>(res)
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  /** Multipart POST; browser sets Content-Type boundary itself. */
  postForm: async <T>(path: string, form: FormData): Promise<T> => {
    const res = await fetch(`${API_URL}${path}`, { method: 'POST', credentials: 'include', body: form })
    if (!res.ok) await fail(res)
    return parse<T>(res)
  },
  download: async (path: string): Promise<Blob> => {
    const res = await fetch(`${API_URL}${path}`, { credentials: 'include' })
    if (!res.ok) await fail(res)
    return res.blob()
  },
}
