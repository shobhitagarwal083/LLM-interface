'use client'

import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  Suspense,
} from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { Send, Square, AlertCircle, RefreshCw } from 'lucide-react'
import { api, type Message, type Session } from '@/lib/api'
import type { StreamChunk } from '@/lib/api'
import Sidebar from '@/components/Sidebar'
import MessageBubble from '@/components/MessageBubble'
import ProviderSelector, { type Provider, PROVIDERS } from '@/components/ProviderSelector'
import TypingIndicator from '@/components/TypingIndicator'

/* ─── Constants ─── */
const SESSION_KEY = 'llm_session_id'
const PROVIDER_KEY = 'llm_provider'
const MODEL_KEY = 'llm_model'

/* ─── Subcomponent: Empty state ─── */
function EmptyState({ provider, onStarterClick }: { provider: Provider; onStarterClick: (text: string) => void }) {
  const p = PROVIDERS.find((pr) => pr.id === provider)!
  const starters = [
    'Explain quantum computing in simple terms',
    'Write a Python function to parse JSON',
    'What are the best practices for REST API design?',
    'Compare React and Vue.js for a new project',
  ]
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        gap: '24px',
        padding: '40px 24px',
        animation: 'fadeIn 0.5s ease',
      }}
    >
      <div
        style={{
          width: '72px',
          height: '72px',
          borderRadius: '20px',
          background: `linear-gradient(135deg, ${p.color}22, ${p.color}10)`,
          border: `1px solid ${p.color}30`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '32px',
          boxShadow: `0 8px 32px ${p.color}20`,
        }}
      >
        ✦
      </div>
      <div style={{ textAlign: 'center', maxWidth: '420px' }}>
        <h2
          style={{
            fontSize: '22px',
            fontWeight: 700,
            color: 'rgba(255,255,255,0.9)',
            marginBottom: '8px',
            letterSpacing: '-0.03em',
          }}
        >
          Start a conversation
        </h2>
        <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.4)', lineHeight: 1.6 }}>
          You&apos;re chatting with{' '}
          <span style={{ color: p.color, fontWeight: 600 }}>{p.label}</span>.
          Ask anything — code, concepts, analysis, or creative writing.
        </p>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: '10px',
          width: '100%',
          maxWidth: '480px',
        }}
      >
        {starters.map((s, i) => (
          <button
            key={i}
            style={{
              padding: '12px 14px',
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.09)',
              borderRadius: '12px',
              color: 'rgba(255,255,255,0.6)',
              fontSize: '12.5px',
              fontFamily: 'Inter,sans-serif',
              cursor: 'pointer',
              textAlign: 'left',
              lineHeight: 1.45,
              transition: 'all 180ms ease',
            }}
            onMouseEnter={(e) => {
              ;(e.currentTarget as HTMLButtonElement).style.background =
                'rgba(99,102,241,0.1)'
              ;(e.currentTarget as HTMLButtonElement).style.borderColor =
                'rgba(99,102,241,0.25)'
              ;(e.currentTarget as HTMLButtonElement).style.color =
                'rgba(255,255,255,0.85)'
            }}
            onMouseLeave={(e) => {
              ;(e.currentTarget as HTMLButtonElement).style.background =
                'rgba(255,255,255,0.04)'
              ;(e.currentTarget as HTMLButtonElement).style.borderColor =
                'rgba(255,255,255,0.09)'
              ;(e.currentTarget as HTMLButtonElement).style.color =
                'rgba(255,255,255,0.6)'
            }}
            onClick={() => onStarterClick(s)}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

/* ─── Subcomponent: Error Banner ─── */
function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 16px',
        background: 'rgba(239,68,68,0.1)',
        border: '1px solid rgba(239,68,68,0.25)',
        borderRadius: '10px',
        margin: '0 20px 12px',
        animation: 'fadeInUp 0.25s ease',
      }}
    >
      <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0 }} />
      <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.75)', flex: 1 }}>
        {message}
      </span>
      <button
        onClick={onDismiss}
        style={{
          background: 'none',
          border: 'none',
          color: 'rgba(255,255,255,0.4)',
          cursor: 'pointer',
          fontSize: '16px',
          lineHeight: 1,
          padding: '0 2px',
        }}
      >
        ×
      </button>
    </div>
  )
}

/* ─── Main Chat Component ─── */
function ChatPageInner() {
  const searchParams = useSearchParams()
  const router = useRouter()

  // State
  const [messages, setMessages] = useState<Message[]>([])
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [recentSessions, setRecentSessions] = useState<Session[]>([])
  const [provider, setProvider] = useState<Provider>('openai')
  const [model, setModel] = useState('gpt-4o')
  const [input, setInput] = useState('')
  const [isStreaming, setIsStreaming] = useState(false)
  const [isWaiting, setIsWaiting] = useState(false) // waiting for first token
  const [streamingContent, setStreamingContent] = useState('')
  const [streamingUsage, setStreamingUsage] = useState<StreamChunk['usage']>()
  const [error, setError] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  /* Scroll to bottom */
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [])

  /* On mount: restore state */
  useEffect(() => {
    setMounted(true)
    const savedProvider = (localStorage.getItem(PROVIDER_KEY) as Provider) || 'openai'
    const savedModel = localStorage.getItem(MODEL_KEY) || 'gpt-4o'
    setProvider(savedProvider)
    setModel(savedModel)

    // Check if resuming a session
    const urlSession = searchParams.get('session')
    const storedSession = localStorage.getItem(SESSION_KEY)
    const targetSession = urlSession || storedSession

    if (targetSession) {
      resumeExistingSession(targetSession)
      if (!urlSession) {
        router.replace(`/?session=${targetSession}`)
      }
    }

    loadRecentSessions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* Sync with URL search params for sidebar navigation */
  useEffect(() => {
    if (!mounted) return
    const urlSession = searchParams.get('session')
    if (urlSession) {
      if (urlSession !== sessionId) {
        resumeExistingSession(urlSession)
      }
    } else if (sessionId) {
      setMessages([])
      setSession(null)
      setSessionId(null)
      localStorage.removeItem(SESSION_KEY)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  useEffect(() => {
    scrollToBottom()
  }, [messages, streamingContent, isWaiting, scrollToBottom])

  /* Load recent sessions for sidebar */
  const loadRecentSessions = async () => {
    try {
      const res = await api.getConversations(1, 5)
      setRecentSessions(res.items || [])
    } catch {
      // silent fail
    }
  }

  /* Resume session from ID */
  const resumeExistingSession = async (id: string) => {
    try {
      const { session: s, messages: msgs } = await api.resumeSession(id)
      setSession(s)
      setSessionId(id)
      setMessages(msgs)
      setProvider((s.provider as Provider) || 'openai')
      setModel(s.model || 'gpt-4o')
      localStorage.setItem(SESSION_KEY, id)
    } catch {
      localStorage.removeItem(SESSION_KEY)
    }
  }

  /* New chat */
  const handleNewChat = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    setMessages([])
    setSession(null)
    setSessionId(null)
    setStreamingContent('')
    setStreamingUsage(undefined)
    setIsStreaming(false)
    setIsWaiting(false)
    setError(null)
    localStorage.removeItem(SESSION_KEY)
    router.push('/')
    inputRef.current?.focus()
  }, [router])

  /* Provider / model change */
  const handleProviderChange = (p: Provider) => {
    setProvider(p)
    localStorage.setItem(PROVIDER_KEY, p)
  }
  const handleModelChange = (m: string) => {
    setModel(m)
    localStorage.setItem(MODEL_KEY, m)
  }

  /* Cancel stream */
  const handleCancel = () => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    // Commit partial content as a message
    if (streamingContent) {
      const partial: Message = {
        id: `partial-${Date.now()}`,
        role: 'assistant',
        content: streamingContent + ' [cancelled]',
        created_at: new Date().toISOString(),
        sequence_num: messages.length + 1,
      }
      setMessages((prev) => [...prev, partial])
    }
    setIsStreaming(false)
    setIsWaiting(false)
    setStreamingContent('')
  }

  /* Send message */
  const handleSend = async () => {
    const text = input.trim()
    if (!text || isStreaming) return

    setInput('')
    setError(null)

    // Optimistically add user message
    const userMsg: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
      sequence_num: messages.length + 1,
    }
    setMessages((prev) => [...prev, userMsg])

    // Create session if needed
    let sid = sessionId
    if (!sid) {
      try {
        const newSession = await api.createSession(
          provider,
          model,
          text.slice(0, 60)
        )
        sid = newSession.id
        setSession(newSession)
        setSessionId(sid)
        localStorage.setItem(SESSION_KEY, sid)
        loadRecentSessions()
      } catch (err: any) {
        // Fallback: generate a client-side session ID
        sid = `local-${Date.now()}`
        setSessionId(sid)
      }
    }

    // Begin streaming
    const ac = new AbortController()
    abortRef.current = ac

    setIsWaiting(true)
    setIsStreaming(false)
    setStreamingContent('')
    setStreamingUsage(undefined)

    let localContent = ''

    try {
      await api.streamChat(
        sid,
        text,
        provider,
        model,
        (token) => {
          // First token received
          if (localContent === '' && isWaiting) {
            setIsWaiting(false)
          }
          setIsWaiting(false)
          setIsStreaming(true)
          localContent += token
          setStreamingContent(localContent)
        },
        (usage) => {
          setStreamingUsage(usage)
          // Commit the final message
          const assistantMsg: Message = {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            content: localContent,
            created_at: new Date().toISOString(),
            sequence_num: messages.length + 2,
          }
          setMessages((prev) => [...prev, assistantMsg])
          setStreamingContent('')
          setIsStreaming(false)
          setIsWaiting(false)
          abortRef.current = null
          loadRecentSessions()
        },
        ac.signal
      )
    } catch (err: any) {
      if (err.name === 'AbortError') return
      setIsStreaming(false)
      setIsWaiting(false)
      setStreamingContent('')
      setError(err.message || 'Something went wrong. Please try again.')
    }
  }

  /* Textarea auto-resize & send on Enter */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    // Auto-resize
    const ta = e.target
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 180) + 'px'
  }

  const canSend = input.trim().length > 0 && !isStreaming && !isWaiting
  const showStream = isStreaming || isWaiting

  if (!mounted) return null

  // Build the "virtual" streaming message
  const streamingMsg: Message = {
    id: 'streaming',
    role: 'assistant',
    content: streamingContent,
    created_at: new Date().toISOString(),
    sequence_num: messages.length + 2,
  }

  const activeProvider = PROVIDERS.find((p) => p.id === provider)!

  return (
    <>
      <style>{`
        @keyframes fadeIn { from{opacity:0} to{opacity:1} }
        @keyframes fadeInUp { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        .send-btn:hover:not(:disabled) { opacity:0.88; transform:translateY(-1px); box-shadow:0 6px 24px rgba(99,102,241,0.45) !important; }
        .send-btn:active:not(:disabled) { transform:translateY(0) !important; }
        .cancel-btn:hover { background:rgba(239,68,68,0.15) !important; border-color:rgba(239,68,68,0.35) !important; color:#fca5a5 !important; }
        textarea::-webkit-scrollbar { width:4px; }
        textarea::-webkit-scrollbar-thumb { background:rgba(255,255,255,0.1); border-radius:4px; }
      `}</style>

      <div
        style={{
          display: 'flex',
          height: '100vh',
          overflow: 'hidden',
        }}
      >
        {/* Sidebar */}
        <Sidebar
          recentSessions={recentSessions}
          onNewChat={handleNewChat}
          currentSessionId={sessionId || undefined}
        />

        {/* Main chat area */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {/* Top bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 24px',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
              background: 'rgba(255,255,255,0.02)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              flexShrink: 0,
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1, minWidth: 0 }}>
              {session && (
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '14px',
                      fontWeight: 600,
                      color: 'rgba(255,255,255,0.88)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {session.title || 'New conversation'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.3)', marginTop: '1px' }}>
                    {messages.length} message{messages.length !== 1 ? 's' : ''}
                  </div>
                </div>
              )}
              {!session && (
                <div
                  style={{
                    fontSize: '16px',
                    fontWeight: 700,
                    background: 'linear-gradient(135deg,#6366f1,#3b82f6)',
                    WebkitBackgroundClip: 'text',
                    WebkitTextFillColor: 'transparent',
                    backgroundClip: 'text',
                  }}
                >
                  New Conversation
                </div>
              )}
            </div>

            {/* Provider/model selector in top bar */}
            <ProviderSelector
              selectedProvider={provider}
              selectedModel={model}
              onProviderChange={handleProviderChange}
              onModelChange={handleModelChange}
              compact
            />
          </div>

          {/* Messages area */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              overflowX: 'hidden',
              padding: '24px 0 8px',
              scrollbarWidth: 'thin',
              scrollbarColor: 'rgba(255,255,255,0.1) transparent',
            }}
          >
            {messages.length === 0 && !showStream ? (
              <EmptyState provider={provider} onStarterClick={(text) => { setInput(text); setTimeout(() => inputRef.current?.focus(), 0) }} />
            ) : (
              <div
                style={{
                  maxWidth: '860px',
                  margin: '0 auto',
                  padding: '0 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                {messages.map((msg, i) => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    style={{ animationDelay: `${Math.min(i * 0.04, 0.2)}s` }}
                  />
                ))}

                {/* Waiting for first token */}
                {isWaiting && !isStreaming && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: '4px',
                      animation: 'fadeInUp 0.25s ease',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '7px',
                        paddingLeft: '4px',
                        marginBottom: '2px',
                      }}
                    >
                      <div
                        style={{
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          background: 'linear-gradient(135deg,#6366f1,#3b82f6)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '11px',
                        }}
                      >
                        🤖
                      </div>
                      <span
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 600,
                          color: 'rgba(255,255,255,0.35)',
                          letterSpacing: '0.04em',
                        }}
                      >
                        ASSISTANT
                      </span>
                    </div>
                    <div
                      style={{
                        background: 'rgba(255,255,255,0.045)',
                        backdropFilter: 'blur(16px)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '4px 18px 18px 18px',
                        boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
                      }}
                    >
                      <TypingIndicator />
                    </div>
                  </div>
                )}

                {/* Streaming message */}
                {isStreaming && (
                  <MessageBubble
                    message={streamingMsg}
                    isStreaming
                    streamingContent={streamingContent}
                    streamingUsage={streamingUsage}
                  />
                )}

                <div ref={messagesEndRef} style={{ height: '1px' }} />
              </div>
            )}
          </div>

          {/* Error banner */}
          {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

          {/* Input area */}
          <div
            style={{
              padding: '14px 24px 20px',
              borderTop: '1px solid rgba(255,255,255,0.06)',
              background: 'rgba(255,255,255,0.015)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              flexShrink: 0,
            }}
          >
            <div
              style={{
                maxWidth: '860px',
                margin: '0 auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              {/* Input row */}
              <div
                style={{
                  display: 'flex',
                  gap: '10px',
                  alignItems: 'flex-end',
                }}
              >
                <div
                  style={{
                    flex: 1,
                    position: 'relative',
                    background: 'rgba(255,255,255,0.05)',
                    border: `1px solid ${input ? 'rgba(99,102,241,0.4)' : 'rgba(255,255,255,0.1)'}`,
                    borderRadius: '14px',
                    transition: 'border-color 200ms ease, box-shadow 200ms ease',
                    boxShadow: input ? '0 0 0 3px rgba(99,102,241,0.1)' : 'none',
                  }}
                >
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={handleInputChange}
                    onKeyDown={handleKeyDown}
                    placeholder={`Message ${activeProvider.label}…`}
                    rows={1}
                    disabled={isStreaming || isWaiting}
                    style={{
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      outline: 'none',
                      padding: '13px 16px',
                      color: 'rgba(255,255,255,0.9)',
                      fontSize: '14.5px',
                      fontFamily: 'Inter,sans-serif',
                      lineHeight: '1.55',
                      resize: 'none',
                      overflowY: 'auto',
                      maxHeight: '180px',
                      scrollbarWidth: 'thin',
                      display: 'block',
                    }}
                  />
                </div>

                {/* Cancel / Send button */}
                {(isStreaming || isWaiting) ? (
                  <button
                    className="cancel-btn"
                    onClick={handleCancel}
                    style={{
                      width: '46px',
                      height: '46px',
                      borderRadius: '12px',
                      background: 'rgba(239,68,68,0.1)',
                      border: '1px solid rgba(239,68,68,0.25)',
                      color: '#f87171',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      transition: 'all 180ms ease',
                      flexShrink: 0,
                    }}
                    title="Cancel generation"
                  >
                    <Square size={17} />
                  </button>
                ) : (
                  <button
                    className="send-btn"
                    onClick={handleSend}
                    disabled={!canSend}
                    style={{
                      width: '46px',
                      height: '46px',
                      borderRadius: '12px',
                      background: canSend
                        ? 'linear-gradient(135deg,#6366f1,#3b82f6)'
                        : 'rgba(255,255,255,0.06)',
                      border: 'none',
                      color: canSend ? 'white' : 'rgba(255,255,255,0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: canSend ? 'pointer' : 'not-allowed',
                      transition: 'all 200ms ease',
                      boxShadow: canSend ? '0 4px 16px rgba(99,102,241,0.4)' : 'none',
                      flexShrink: 0,
                    }}
                    title="Send message (Enter)"
                  >
                    <Send size={17} />
                  </button>
                )}
              </div>

              {/* Footer hint */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 2px',
                }}
              >
                <span style={{ fontSize: '11.5px', color: 'rgba(255,255,255,0.2)' }}>
                  Press <kbd style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '4px', padding: '1px 5px', fontSize: '10px' }}>Enter</kbd> to send,{' '}
                  <kbd style={{ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '4px', padding: '1px 5px', fontSize: '10px' }}>Shift+Enter</kbd> for newline
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {(isStreaming || isWaiting) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <div
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '50%',
                          background: activeProvider.color,
                          animation: 'pulse 1.5s ease-in-out infinite',
                        }}
                      />
                      <span
                        style={{
                          fontSize: '11.5px',
                          color: activeProvider.color,
                          fontWeight: 600,
                        }}
                      >
                        {isWaiting ? 'Thinking…' : 'Streaming…'}
                      </span>
                    </div>
                  )}
                  <span style={{ fontSize: '11px', color: 'rgba(255,255,255,0.18)' }}>
                    {activeProvider.label} · {model}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

export default function ChatPage() {
  return (
    <Suspense fallback={
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100vh', color:'rgba(255,255,255,0.4)', fontSize:'14px' }}>
        Loading…
      </div>
    }>
      <ChatPageInner />
    </Suspense>
  )
}
