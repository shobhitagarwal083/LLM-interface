'use client'

import React, { CSSProperties, useState, useRef } from 'react'
import { Copy, Check } from 'lucide-react'
import type { Message } from '@/lib/api'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/* ─── helpers ─── */
function formatTime(iso: string) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso))
  } catch {
    return ''
  }
}



/* ─── CodeBlock subcomponent ─── */
function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      style={{
        position: 'relative',
        margin: '12px 0',
        borderRadius: '10px',
        border: '1px solid rgba(255,255,255,0.08)',
        overflow: 'hidden',
      }}
    >
      {/* Header bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 14px',
          background: 'rgba(0,0,0,0.35)',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <span
          style={{
            fontSize: '11px',
            fontWeight: 600,
            color: 'rgba(255,255,255,0.4)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            fontFamily: 'monospace',
          }}
        >
          {lang || 'code'}
        </span>
        <button
          onClick={handleCopy}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '5px',
            padding: '3px 10px',
            background: copied ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.06)',
            border: `1px solid ${copied ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.12)'}`,
            borderRadius: '6px',
            color: copied ? '#22c55e' : 'rgba(255,255,255,0.5)',
            fontSize: '11px',
            fontFamily: 'Inter, sans-serif',
            cursor: 'pointer',
            transition: 'all 200ms ease',
          }}
        >
          {copied ? (
            <><Check size={11} /> Copied</>
          ) : (
            <><Copy size={11} /> Copy</>
          )}
        </button>
      </div>
      <pre
        style={{
          margin: 0,
          padding: '14px 16px',
          background: 'rgba(0,0,0,0.3)',
          overflowX: 'auto',
          fontSize: '13px',
          lineHeight: '1.7',
          color: 'rgba(255,255,255,0.82)',
          fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
          border: 'none',
          borderRadius: 0,
        }}
      >
        <code style={{ background: 'none', border: 'none', padding: 0, color: 'inherit' }}>
          {code}
        </code>
      </pre>
    </div>
  )
}

/* ─── Usage stats strip ─── */
function UsageStats({
  usage,
  latency,
}: {
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number }
  latency?: number
}) {
  if (!usage && !latency) return null

  const chip: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '2px 8px',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '20px',
    fontSize: '11px',
    color: 'rgba(255,255,255,0.38)',
    fontWeight: 500,
  }

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '6px',
        marginTop: '8px',
        opacity: 0,
        animation: 'fadeIn 0.5s ease 0.2s forwards',
      }}
    >
      {usage?.total_tokens !== undefined && (
        <span style={chip}>
          🔢 {usage.total_tokens} tokens
          {usage.prompt_tokens !== undefined && (
            <> ({usage.prompt_tokens}↑ {usage.completion_tokens ?? 0}↓)</>
          )}
        </span>
      )}
      {latency !== undefined && (
        <span style={chip}>⚡ {latency < 1000 ? `${latency}ms` : `${(latency / 1000).toFixed(2)}s`}</span>
      )}
    </div>
  )
}

/* ─── Streaming cursor ─── */
function StreamingCursor() {
  return (
    <span
      style={{
        display: 'inline-block',
        width: '2px',
        height: '1.1em',
        background: '#6366f1',
        marginLeft: '2px',
        verticalAlign: 'text-bottom',
        borderRadius: '1px',
        animation: 'blink-cursor 0.9s ease-in-out infinite',
      }}
    />
  )
}

/* ─── Main MessageBubble ─── */
export interface MessageBubbleProps {
  message: Message
  isStreaming?: boolean
  streamingContent?: string
  streamingUsage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; latency_ms?: number }
  style?: CSSProperties
}

export default function MessageBubble({
  message,
  isStreaming = false,
  streamingContent,
  streamingUsage,
  style,
}: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const content = isStreaming && streamingContent !== undefined
    ? streamingContent
    : message.content

  const containerStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: isUser ? 'flex-end' : 'flex-start',
    gap: '4px',
    marginBottom: '6px',
    opacity: 0,
    animation: 'fadeInUp 0.35s ease forwards',
    ...style,
  }

  const bubbleStyle: CSSProperties = isUser
    ? {
        maxWidth: 'min(72%, 680px)',
        padding: '12px 16px',
        background: 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)',
        borderRadius: '18px 18px 4px 18px',
        color: 'white',
        fontSize: '14.5px',
        lineHeight: '1.65',
        boxShadow: '0 4px 20px rgba(99,102,241,0.35)',
        wordBreak: 'break-word',
      }
    : {
        maxWidth: 'min(82%, 760px)',
        padding: '14px 18px',
        background: 'rgba(255,255,255,0.045)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: '4px 18px 18px 18px',
        color: 'rgba(255,255,255,0.9)',
        fontSize: '14.5px',
        lineHeight: '1.65',
        boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
        wordBreak: 'break-word',
      }

  return (
    <>
      <style>{`
        @keyframes blink-cursor {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      <div style={containerStyle}>
        {/* Role label */}
        {!isUser && (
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
                flexShrink: 0,
              }}
            >
              🤖
            </div>
            <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.04em' }}>
              ASSISTANT
            </span>
          </div>
        )}

        {isUser && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              paddingRight: '4px',
              marginBottom: '2px',
            }}
          >
            <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.04em' }}>
              YOU
            </span>
            <div
              style={{
                width: '22px',
                height: '22px',
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                flexShrink: 0,
              }}
            >
              👤
            </div>
          </div>
        )}

        {/* Bubble */}
        <div style={bubbleStyle} className="markdown-bubble">
          {content ? (
            <>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({node, inline, className, children, ...props}: any) {
                    const match = /language-(\w+)/.exec(className || '')
                    if (!inline && match) {
                      return <CodeBlock lang={match[1]} code={String(children).replace(/\n$/, '')} />
                    } else if (!inline) {
                      return <CodeBlock lang="text" code={String(children).replace(/\n$/, '')} />
                    }
                    return (
                      <code style={{
                          fontFamily: 'monospace',
                          fontSize: '0.85em',
                          background: 'rgba(99,102,241,0.15)',
                          border: '1px solid rgba(99,102,241,0.25)',
                          borderRadius: '4px',
                          padding: '1px 6px',
                          color: '#a5b4fc',
                      }} {...props}>
                        {children}
                      </code>
                    )
                  },
                  table({node, ...props}: any) {
                    return (
                      <div style={{ overflowX: 'auto', margin: '12px 0' }}>
                        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '13.5px' }} {...props} />
                      </div>
                    )
                  },
                  th({node, ...props}: any) {
                    return <th style={{ border: '1px solid rgba(255,255,255,0.15)', padding: '8px 12px', background: 'rgba(255,255,255,0.05)', textAlign: 'left', fontWeight: 600 }} {...props} />
                  },
                  td({node, ...props}: any) {
                    return <td style={{ border: '1px solid rgba(255,255,255,0.1)', padding: '8px 12px' }} {...props} />
                  },
                  a({node, ...props}: any) {
                    return <a style={{ color: '#60a5fa', textDecoration: 'underline', textUnderlineOffset: '2px' }} target="_blank" rel="noopener noreferrer" {...props} />
                  },
                  p({node, ...props}: any) {
                    return <p style={{ margin: '0 0 10px 0' }} {...props} />
                  },
                  ul({node, ...props}: any) {
                    return <ul style={{ margin: '0 0 10px 0', paddingLeft: '20px' }} {...props} />
                  },
                  ol({node, ...props}: any) {
                    return <ol style={{ margin: '0 0 10px 0', paddingLeft: '20px' }} {...props} />
                  },
                  li({node, ...props}: any) {
                    return <li style={{ marginBottom: '4px' }} {...props} />
                  },
                  h1({node, ...props}: any) {
                    return <h1 style={{ margin: '16px 0 8px 0', fontSize: '1.4em', fontWeight: 700 }} {...props} />
                  },
                  h2({node, ...props}: any) {
                    return <h2 style={{ margin: '16px 0 8px 0', fontSize: '1.2em', fontWeight: 700 }} {...props} />
                  },
                  h3({node, ...props}: any) {
                    return <h3 style={{ margin: '14px 0 8px 0', fontSize: '1.1em', fontWeight: 600 }} {...props} />
                  }
                }}
              >
                {content}
              </ReactMarkdown>
              {isStreaming && <StreamingCursor />}
            </>
          ) : isStreaming ? (
            <StreamingCursor />
          ) : (
            <span style={{ color: 'rgba(255,255,255,0.3)', fontStyle: 'italic' }}>
              (empty)
            </span>
          )}
        </div>

        {/* Time + usage */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: isUser ? 'flex-end' : 'flex-start',
            gap: '4px',
            paddingLeft: isUser ? 0 : '4px',
            paddingRight: isUser ? '4px' : 0,
          }}
        >
          <span
            style={{
              fontSize: '11px',
              color: 'rgba(255,255,255,0.25)',
            }}
          >
            {formatTime(message.created_at)}
          </span>
          {!isUser && !isStreaming && (
            <UsageStats
              usage={streamingUsage || (message as any).usage}
              latency={streamingUsage?.latency_ms ?? (message as any).latency_ms}
            />
          )}
        </div>
      </div>
    </>
  )
}
