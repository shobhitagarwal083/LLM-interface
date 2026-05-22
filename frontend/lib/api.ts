const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api'

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
  sequence_num: number
  token_count?: number
  latency_ms?: number
}

export interface Session {
  id: string
  title: string
  status: 'active' | 'cancelled' | 'completed' | 'pending'
  provider: string
  model: string
  message_count: number
  created_at: string
  updated_at: string
}

export interface StreamChunk {
  token?: string
  done?: boolean
  usage?: {
    prompt_tokens?: number
    completion_tokens?: number
    total_tokens?: number
    latency_ms?: number
  }
  error?: string
}

export interface PaginatedSessions {
  sessions: Session[]
  total: number
  page: number
  limit: number
}

export interface ResumedSession {
  session: Session
  messages: Message[]
}

async function fetchApi<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  })

  if (!res.ok) {
    let errorMessage = `API error: ${res.status} ${res.statusText}`
    try {
      const errorBody = await res.json()
      errorMessage = errorBody.detail || errorBody.message || errorMessage
    } catch {
      // ignore parse error
    }
    throw new Error(errorMessage)
  }

  return res.json()
}

export const api = {
  /**
   * Stream chat using fetch + ReadableStream (supports POST body + AbortController).
   * Calls onToken for each streamed token, onDone with usage when complete.
   */
  async streamChat(
    sessionId: string,
    message: string,
    provider: string,
    model: string,
    onToken: (token: string) => void,
    onDone: (usage: StreamChunk['usage']) => void,
    signal: AbortSignal
  ): Promise<void> {
    const res = await fetch(`${API_BASE}/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: sessionId,
        message,
        provider,
        model,
      }),
      signal,
    })

    if (!res.ok) {
      let errorMessage = `Stream error: ${res.status}`
      try {
        const body = await res.json()
        errorMessage = body.detail || body.message || errorMessage
      } catch { /* ignore */ }
      throw new Error(errorMessage)
    }

    if (!res.body) {
      throw new Error('No response body received')
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })

        // Split on newlines — SSE format: "data: {...}\n\n"
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? '' // keep incomplete line in buffer

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue

          // Handle SSE "data: ..." format
          const dataLine = trimmed.startsWith('data:')
            ? trimmed.slice(5).trim()
            : trimmed

          if (dataLine === '[DONE]') {
            onDone(undefined)
            return
          }

          try {
            const chunk: StreamChunk = JSON.parse(dataLine)

            if (chunk.error) {
              throw new Error(chunk.error)
            }

            if (chunk.token) {
              onToken(chunk.token)
            }

            if (chunk.done) {
              onDone(chunk.usage)
              return
            }
          } catch (parseErr) {
            // Skip malformed chunks gracefully
            if (parseErr instanceof SyntaxError) continue
            throw parseErr
          }
        }
      }
    } finally {
      reader.releaseLock()
    }
  },

  async getConversations(
    page = 1,
    limit = 20
  ): Promise<PaginatedSessions> {
    const offset = (page - 1) * limit
    return fetchApi<PaginatedSessions>(
      `/sessions?limit=${limit}&offset=${offset}`
    )
  },

  async getSession(sessionId: string): Promise<Session> {
    return fetchApi<Session>(`/sessions/${sessionId}`)
  },

  async getMessages(sessionId: string): Promise<Message[]> {
    return fetchApi<Message[]>(`/sessions/${sessionId}/messages`)
  },

  async cancelSession(sessionId: string): Promise<void> {
    await fetchApi(`/sessions/${sessionId}/cancel`, { method: 'POST' })
  },

  async resumeSession(sessionId: string): Promise<ResumedSession> {
    const [session, messages] = await Promise.all([
      api.getSession(sessionId),
      api.getMessages(sessionId),
    ])
    return { session, messages }
  },

  async createSession(
    provider: string,
    model: string,
    title?: string
  ): Promise<Session> {
    return fetchApi<Session>('/sessions', {
      method: 'POST',
      body: JSON.stringify({ provider, model, title }),
    })
  },

  async getStats(): Promise<{
    total_requests: number
    error_rate: number
    avg_latency_ms: number
    active_sessions: number
  }> {
    return fetchApi('/stats')
  },
}
