'use client'

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Trash2,
  RotateCcw,
  Search,
  X,
  AlertTriangle,
  Inbox,
} from 'lucide-react'
import { api, type Session } from '@/lib/api'
import { PROVIDERS } from '@/components/ProviderSelector'
import { formatDistanceToNow, format } from 'date-fns'

/* ─── Helpers ─── */
function StatusBadge({ status }: { status: Session['status'] }) {
  const configs: Record<
    string,
    { color: string; bg: string; border: string; glow: string; label: string }
  > = {
    active: {
      color: '#22c55e',
      bg: 'rgba(34,197,94,0.1)',
      border: 'rgba(34,197,94,0.3)',
      glow: '0 0 10px rgba(34,197,94,0.25)',
      label: 'Active',
    },
    cancelled: {
      color: '#ef4444',
      bg: 'rgba(239,68,68,0.1)',
      border: 'rgba(239,68,68,0.3)',
      glow: '0 0 10px rgba(239,68,68,0.2)',
      label: 'Cancelled',
    },
    completed: {
      color: '#3b82f6',
      bg: 'rgba(59,130,246,0.1)',
      border: 'rgba(59,130,246,0.3)',
      glow: '0 0 10px rgba(59,130,246,0.2)',
      label: 'Completed',
    },
    pending: {
      color: '#f59e0b',
      bg: 'rgba(245,158,11,0.1)',
      border: 'rgba(245,158,11,0.3)',
      glow: '0 0 10px rgba(245,158,11,0.2)',
      label: 'Pending',
    },
  }
  const c = configs[status] || configs.pending

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '3px 10px',
        borderRadius: '999px',
        background: c.bg,
        border: `1px solid ${c.border}`,
        color: c.color,
        fontSize: '11.5px',
        fontWeight: 600,
        boxShadow: c.glow,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          width: '5px',
          height: '5px',
          borderRadius: '50%',
          background: c.color,
          boxShadow: status === 'active' ? `0 0 5px ${c.color}` : 'none',
        }}
      />
      {c.label}
    </span>
  )
}

function ProviderBadge({ provider }: { provider: string }) {
  const p = PROVIDERS.find((pr) => pr.id === provider.toLowerCase())
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        padding: '3px 9px',
        borderRadius: '999px',
        background: p ? `${p.color}14` : 'rgba(255,255,255,0.05)',
        border: `1px solid ${p ? `${p.color}28` : 'rgba(255,255,255,0.08)'}`,
        color: p ? p.color : 'rgba(255,255,255,0.4)',
        fontSize: '11.5px',
        fontWeight: 600,
        whiteSpace: 'nowrap',
      }}
    >
      {p?.label || provider}
    </span>
  )
}

/* ─── Confirmation Modal ─── */
function ConfirmModal({
  title,
  message,
  onConfirm,
  onCancel,
  danger = false,
}: {
  title: string
  message: string
  onConfirm: () => void
  onCancel: () => void
  danger?: boolean
}) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.7)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        animation: 'fadeIn 0.15s ease',
      }}
      onClick={onCancel}
    >
      <div
        style={{
          background: 'rgba(15,17,23,0.98)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: '20px',
          padding: '28px 32px',
          maxWidth: '400px',
          width: '90%',
          boxShadow: '0 24px 80px rgba(0,0,0,0.7)',
          animation: 'scaleIn 0.2s ease',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              background: danger ? 'rgba(239,68,68,0.1)' : 'rgba(99,102,241,0.1)',
              border: `1px solid ${danger ? 'rgba(239,68,68,0.25)' : 'rgba(99,102,241,0.25)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AlertTriangle size={18} color={danger ? '#ef4444' : '#6366f1'} />
          </div>
          <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'rgba(255,255,255,0.9)' }}>
            {title}
          </h3>
        </div>
        <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.55)', lineHeight: 1.6, marginBottom: '24px' }}>
          {message}
        </p>
        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button
            onClick={onCancel}
            style={{
              padding: '9px 20px',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '10px',
              color: 'rgba(255,255,255,0.6)',
              fontSize: '13px',
              fontFamily: 'Inter,sans-serif',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 150ms ease',
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            style={{
              padding: '9px 20px',
              background: danger
                ? 'linear-gradient(135deg,#ef4444,#dc2626)'
                : 'linear-gradient(135deg,#6366f1,#3b82f6)',
              border: 'none',
              borderRadius: '10px',
              color: 'white',
              fontSize: '13px',
              fontFamily: 'Inter,sans-serif',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: danger ? '0 4px 14px rgba(239,68,68,0.35)' : '0 4px 14px rgba(99,102,241,0.35)',
              transition: 'all 150ms ease',
            }}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  )
}

/* ─── Skeleton row ─── */
function SkeletonRow() {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '2fr 1fr 1fr 1fr 80px 140px 160px',
        gap: '16px',
        padding: '16px 24px',
        alignItems: 'center',
        borderBottom: '1px solid rgba(255,255,255,0.04)',
      }}
    >
      {[200, 80, 100, 80, 40, 100, 80].map((w, i) => (
        <div
          key={i}
          style={{
            height: '14px',
            width: `${w}px`,
            borderRadius: '4px',
            background: 'linear-gradient(90deg,rgba(255,255,255,0.04) 25%,rgba(255,255,255,0.08) 50%,rgba(255,255,255,0.04) 75%)',
            backgroundSize: '200% 100%',
            animation: 'shimmer 1.5s infinite',
          }}
        />
      ))}
    </div>
  )
}

/* ─── Empty state ─── */
function EmptyConversations() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '80px 24px',
        gap: '16px',
        animation: 'fadeIn 0.5s ease',
      }}
    >
      <div
        style={{
          width: '64px',
          height: '64px',
          borderRadius: '18px',
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'rgba(255,255,255,0.2)',
        }}
      >
        <Inbox size={28} />
      </div>
      <div style={{ textAlign: 'center' }}>
        <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'rgba(255,255,255,0.6)', marginBottom: '6px' }}>
          No conversations yet
        </h3>
        <p style={{ fontSize: '13px', color: 'rgba(255,255,255,0.3)' }}>
          Start your first chat to see it here.
        </p>
      </div>
      <Link
        href="/"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '7px',
          padding: '9px 20px',
          background: 'linear-gradient(135deg,#6366f1,#3b82f6)',
          borderRadius: '10px',
          color: 'white',
          fontSize: '13px',
          fontWeight: 600,
          textDecoration: 'none',
          boxShadow: '0 4px 16px rgba(99,102,241,0.3)',
          transition: 'opacity 150ms ease',
        }}
      >
        <MessageSquare size={14} />
        Start chatting
      </Link>
    </div>
  )
}

/* ─── Main Conversations Page ─── */
export default function ConversationsPage() {
  const router = useRouter()
  const [sessions, setSessions] = useState<Session[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [cancelTarget, setCancelTarget] = useState<Session | null>(null)
  const [cancelLoading, setCancelLoading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const LIMIT = 15

  const totalPages = Math.ceil(total / LIMIT)

  const fetchSessions = useCallback(async (p: number) => {
    setLoading(true)
    try {
      const res = await api.getConversations(p, LIMIT)
      setSessions(res.sessions || [])
      setTotal(res.total || 0)
    } catch {
      setSessions([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchSessions(page)
  }, [page, fetchSessions])

  const handleResume = (s: Session) => {
    router.push(`/?session=${s.id}`)
  }

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return
    setCancelLoading(true)
    try {
      await api.cancelSession(cancelTarget.id)
      setSessions((prev) =>
        prev.map((s) =>
          s.id === cancelTarget.id ? { ...s, status: 'cancelled' as const } : s
        )
      )
    } catch (err: any) {
      setActionError(err.message || 'Failed to cancel session')
    } finally {
      setCancelLoading(false)
      setCancelTarget(null)
    }
  }

  const filtered = sessions.filter(
    (s) =>
      !searchQuery ||
      s.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.provider?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.model?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const colStyle = (flex?: number, minWidth?: number) => ({
    flex: flex ?? 1,
    minWidth: minWidth ?? 0,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
    whiteSpace: 'nowrap' as const,
  })

  return (
    <>
      <style>{`
        @keyframes fadeIn { from{opacity:0} to{opacity:1} }
        @keyframes fadeInUp { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
        @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
        @keyframes scaleIn { from{opacity:0;transform:scale(0.94)} to{opacity:1;transform:scale(1)} }
        .session-row:hover { background: rgba(255,255,255,0.025) !important; }
        .action-btn:hover { opacity:0.85 !important; }
        .resume-btn:hover { box-shadow: 0 0 12px rgba(99,102,241,0.3) !important; }
        .cancel-action-btn:hover { box-shadow: 0 0 12px rgba(239,68,68,0.2) !important; }
        .page-btn:hover:not(:disabled) { background:rgba(255,255,255,0.08) !important; color:rgba(255,255,255,0.85) !important; }
      `}</style>

      <div
        style={{
          minHeight: '100vh',
          padding: '32px 40px',
          maxWidth: '1280px',
          margin: '0 auto',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            marginBottom: '32px',
            animation: 'fadeInUp 0.4s ease',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '6px' }}>
              <Link
                href="/"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '12px',
                  color: 'rgba(255,255,255,0.35)',
                  textDecoration: 'none',
                  transition: 'color 150ms ease',
                }}
              >
                ← Chat
              </Link>
            </div>
            <h1
              style={{
                fontSize: '28px',
                fontWeight: 800,
                letterSpacing: '-0.04em',
                background: 'linear-gradient(135deg,#e0e7ff,#a5b4fc)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                marginBottom: '6px',
              }}
            >
              Conversations
            </h1>
            <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.35)' }}>
              {total} total session{total !== 1 ? 's' : ''}
            </p>
          </div>

          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '10px 20px',
              background: 'linear-gradient(135deg,#6366f1,#3b82f6)',
              borderRadius: '12px',
              color: 'white',
              fontSize: '13.5px',
              fontWeight: 600,
              textDecoration: 'none',
              boxShadow: '0 4px 16px rgba(99,102,241,0.35)',
              transition: 'opacity 150ms ease',
            }}
          >
            <MessageSquare size={15} />
            New Chat
          </Link>
        </div>

        {/* Search */}
        <div
          style={{
            position: 'relative',
            marginBottom: '20px',
            maxWidth: '400px',
            animation: 'fadeInUp 0.4s ease 0.05s both',
          }}
        >
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: '13px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'rgba(255,255,255,0.3)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, provider, model…"
            style={{
              width: '100%',
              padding: '10px 36px',
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '10px',
              color: 'rgba(255,255,255,0.85)',
              fontSize: '13.5px',
              fontFamily: 'Inter,sans-serif',
              outline: 'none',
              transition: 'border-color 180ms ease',
            }}
            onFocus={(e) => (e.target.style.borderColor = 'rgba(99,102,241,0.4)')}
            onBlur={(e) => (e.target.style.borderColor = 'rgba(255,255,255,0.1)')}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: 'rgba(255,255,255,0.3)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                padding: '2px',
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Error */}
        {actionError && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '12px 16px',
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.2)',
              borderRadius: '10px',
              marginBottom: '16px',
              color: '#fca5a5',
              fontSize: '13px',
            }}
          >
            {actionError}
            <button
              onClick={() => setActionError(null)}
              style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Table */}
        <div
          style={{
            background: 'rgba(255,255,255,0.025)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px',
            overflow: 'hidden',
            animation: 'fadeInUp 0.4s ease 0.1s both',
          }}
        >
          {/* Table header */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '2fr 1fr 1.5fr 1fr 80px 140px 160px',
              gap: '16px',
              padding: '12px 24px',
              background: 'rgba(255,255,255,0.03)',
              borderBottom: '1px solid rgba(255,255,255,0.07)',
            }}
          >
            {['Title', 'Provider', 'Model', 'Status', 'Msgs', 'Created', 'Actions'].map((h) => (
              <div
                key={h}
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  color: 'rgba(255,255,255,0.3)',
                  textTransform: 'uppercase',
                }}
              >
                {h}
              </div>
            ))}
          </div>

          {/* Rows */}
          {loading ? (
            Array.from({ length: 8 }).map((_, i) => <SkeletonRow key={i} />)
          ) : filtered.length === 0 ? (
            <EmptyConversations />
          ) : (
            filtered.map((s, i) => (
              <div
                key={s.id}
                className="session-row"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '2fr 1fr 1.5fr 1fr 80px 140px 160px',
                  gap: '16px',
                  padding: '14px 24px',
                  alignItems: 'center',
                  borderBottom: '1px solid rgba(255,255,255,0.04)',
                  transition: 'background 150ms ease',
                  animation: `fadeInUp 0.3s ease ${i * 0.03}s both`,
                }}
              >
                {/* Title */}
                <div
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <div
                    style={{
                      fontSize: '13.5px',
                      color: 'rgba(255,255,255,0.82)',
                      fontWeight: 500,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={s.title}
                  >
                    {s.title || 'Untitled Chat'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.22)', marginTop: '2px' }}>
                    {s.id.slice(0, 8)}…
                  </div>
                </div>

                {/* Provider */}
                <div><ProviderBadge provider={s.provider} /></div>

                {/* Model */}
                <div
                  style={{
                    fontSize: '12.5px',
                    color: 'rgba(255,255,255,0.5)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={s.model}
                >
                  {s.model}
                </div>

                {/* Status */}
                <div><StatusBadge status={s.status} /></div>

                {/* Messages */}
                <div
                  style={{
                    fontSize: '13px',
                    color: 'rgba(255,255,255,0.55)',
                    fontWeight: 500,
                  }}
                >
                  {s.message_count}
                </div>

                {/* Created */}
                <div>
                  <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)' }}>
                    {formatDistanceToNow(new Date(s.created_at), { addSuffix: true })}
                  </div>
                  <div style={{ fontSize: '10.5px', color: 'rgba(255,255,255,0.22)', marginTop: '1px' }}>
                    {format(new Date(s.created_at), 'MMM d, HH:mm')}
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <button
                    className="action-btn resume-btn"
                    onClick={() => handleResume(s)}
                    title="Resume conversation"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '6px 11px',
                      background: 'rgba(99,102,241,0.12)',
                      border: '1px solid rgba(99,102,241,0.25)',
                      borderRadius: '8px',
                      color: '#a5b4fc',
                      fontSize: '12px',
                      fontFamily: 'Inter,sans-serif',
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 150ms ease',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <ExternalLink size={12} />
                    Open
                  </button>

                  {s.status === 'active' && (
                    <button
                      className="action-btn cancel-action-btn"
                      onClick={() => setCancelTarget(s)}
                      title="Cancel session"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '30px',
                        height: '30px',
                        background: 'rgba(239,68,68,0.08)',
                        border: '1px solid rgba(239,68,68,0.2)',
                        borderRadius: '8px',
                        color: '#f87171',
                        cursor: 'pointer',
                        transition: 'all 150ms ease',
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '20px',
              padding: '0 4px',
              animation: 'fadeInUp 0.4s ease 0.15s both',
            }}
          >
            <span style={{ fontSize: '13px', color: 'rgba(255,255,255,0.3)' }}>
              Page {page} of {totalPages} · {total} total
            </span>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
              <button
                className="page-btn"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '8px 14px',
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '10px',
                  color: page === 1 ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.6)',
                  fontSize: '13px',
                  fontFamily: 'Inter,sans-serif',
                  cursor: page === 1 ? 'not-allowed' : 'pointer',
                  transition: 'all 150ms ease',
                }}
              >
                <ChevronLeft size={14} /> Prev
              </button>

              {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
                const pg = page <= 4 ? i + 1 : page - 3 + i
                if (pg < 1 || pg > totalPages) return null
                const isActive = pg === page
                return (
                  <button
                    key={pg}
                    onClick={() => setPage(pg)}
                    style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '9px',
                      background: isActive
                        ? 'linear-gradient(135deg,#6366f1,#3b82f6)'
                        : 'rgba(255,255,255,0.04)',
                      border: `1px solid ${isActive ? 'transparent' : 'rgba(255,255,255,0.1)'}`,
                      color: isActive ? 'white' : 'rgba(255,255,255,0.55)',
                      fontSize: '13px',
                      fontFamily: 'Inter,sans-serif',
                      fontWeight: isActive ? 700 : 400,
                      cursor: 'pointer',
                      transition: 'all 150ms ease',
                    }}
                  >
                    {pg}
                  </button>
                )
              })}

              <button
                className="page-btn"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '8px 14px',
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '10px',
                  color: page === totalPages ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.6)',
                  fontSize: '13px',
                  fontFamily: 'Inter,sans-serif',
                  cursor: page === totalPages ? 'not-allowed' : 'pointer',
                  transition: 'all 150ms ease',
                }}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Cancel confirmation modal */}
      {cancelTarget && (
        <ConfirmModal
          title="Cancel Session"
          message={`Are you sure you want to cancel "${cancelTarget.title || 'this conversation'}"? This will stop any ongoing generation.`}
          danger
          onConfirm={handleConfirmCancel}
          onCancel={() => setCancelTarget(null)}
        />
      )}
    </>
  )
}
