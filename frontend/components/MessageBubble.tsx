'use client'

import React, { CSSProperties, useState, useRef } from 'react'
import { Copy, Check } from 'lucide-react'
import type { Message } from '@/lib/api'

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

/** Very lightweight markdown-style renderer */
function renderContent(text: string): React.ReactNode[] {
  // Split on code blocks first
  const codeBlockRegex = /```[\s\S]*?```/g
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = codeBlockRegex.exec(text)) !== null) {
    // Text before the code block
    if (match.index > lastIndex) {
      parts.push(
        <span key={`text-${lastIndex}`}>
          {renderInline(text.slice(lastIndex, match.index))}
        </span>
      )
    }
    // The code block itself
    const raw = match[0]
    const firstNewline = raw.indexOf('\n')
    const lang = raw.slice(3, firstNewline).trim()
    const code = raw.slice(firstNewline + 1, raw.length - 3).trim()
    parts.push(
      <CodeBlock key={`code-${match.index}`} lang={lang} code={code} />
    )
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    parts.push(
      <span key={`text-${lastIndex}`}>
        {renderInline(text.slice(lastIndex))}
      </span>
    )
  }

  return parts
}

function renderInline(text: string): React.ReactNode[] {
  // bold **text**, italic *text*, inline code `code`
  const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|`([^`]+)`)/g
  const nodes: React.ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null

  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) {
      nodes.push(renderLineBreaks(text.slice(last, m.index), `plain-${last}`))
    }
    if (m[2]) {
      nodes.push(<strong key={`bold-${m.index}`} style={{ fontWeight: 700 }}>{m[2]}</strong>)
    } else if (m[3]) {
      nodes.push(<em key={`italic-${m.index}`} style={{ fontStyle: 'italic' }}>{m[3]}</em>)
    } else if (m[4]) {
      nodes.push(
        <code
          key={`inline-code-${m.index}`}
          style={{
            fontFamily: 'monospace',
            fontSize: '0.85em',
            background: 'rgba(99,102,241,0.15)',
            border: '1px solid rgba(99,102,241,0.25)',
            borderRadius: '4px',
            padding: '1px 6px',
            color: '#a5b4fc',
          }}
        >
          {m[4]}
        </code>
      )
    }
    last = m.index + m[0].length
  }

  if (last < text.length) {
    nodes.push(renderLineBreaks(text.slice(last), `plain-${last}`))
  }
  return nodes
}

function renderLineBreaks(text: string, key: string): React.ReactNode {
  const lines = text.split('\n')
  if (lines.length === 1) return <React.Fragment key={key}>{text}</React.Fragment>
  return (
    <React.Fragment key={key}>
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {line}
          {i < lines.length - 1 && <br />}
        </React.Fragment>
      ))}
    </React.Fragment>
  )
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
        <div style={bubbleStyle}>
          {content ? (
            <>
              {renderContent(content)}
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
