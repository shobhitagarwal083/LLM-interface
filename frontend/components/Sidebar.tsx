'use client'

import React, { useState, CSSProperties } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  MessageSquare,
  LayoutDashboard,
  List,
  Plus,
  ChevronLeft,
  ChevronRight,
  Zap,
  Activity,
  Clock,
} from 'lucide-react'
import type { Session } from '@/lib/api'
import { PROVIDERS } from './ProviderSelector'


interface SidebarProps {
  recentSessions?: Session[]
  onNewChat?: () => void
  currentSessionId?: string
}

const NAV_ITEMS = [
  { href: '/', label: 'Chat', icon: MessageSquare },
  { href: '/conversations', label: 'Conversations', icon: List },
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
]

function StatusDot({ status }: { status: Session['status'] }) {
  const colors: Record<string, string> = {
    active: '#22c55e',
    cancelled: '#ef4444',
    completed: '#3b82f6',
    pending: '#f59e0b',
  }
  return (
    <span
      style={{
        width: '7px',
        height: '7px',
        borderRadius: '50%',
        background: colors[status] || '#6b7280',
        flexShrink: 0,
        boxShadow: `0 0 6px ${colors[status] || '#6b7280'}`,
        display: 'inline-block',
      }}
    />
  )
}

function ProviderBadge({ provider }: { provider: string }) {
  const p = PROVIDERS.find((pr) => pr.id === provider.toLowerCase())
  return (
    <span
      style={{
        fontSize: '10px',
        fontWeight: 600,
        padding: '1px 7px',
        borderRadius: '999px',
        background: p ? `${p.color}18` : 'rgba(255,255,255,0.06)',
        border: `1px solid ${p ? `${p.color}30` : 'rgba(255,255,255,0.1)'}`,
        color: p ? p.color : 'rgba(255,255,255,0.4)',
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        whiteSpace: 'nowrap',
      }}
    >
      {provider}
    </span>
  )
}

export default function Sidebar({
  recentSessions = [],
  onNewChat,
  currentSessionId,
}: SidebarProps) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  const sidebarWidth = collapsed ? 72 : 260

  return (
    <>
      <style>{`
        .nav-link:hover {
          background: rgba(255,255,255,0.06) !important;
          color: rgba(255,255,255,0.9) !important;
          transform: translateX(2px);
        }
        .session-item:hover {
          background: rgba(255,255,255,0.05) !important;
        }
        .collapse-btn:hover {
          background: rgba(255,255,255,0.1) !important;
          color: rgba(255,255,255,0.8) !important;
        }
        .new-chat-btn:hover {
          opacity: 0.88;
          transform: translateY(-1px);
          box-shadow: 0 6px 24px rgba(99,102,241,0.45) !important;
        }
        .new-chat-btn:active {
          transform: translateY(0) !important;
        }
      `}</style>

      <aside
        style={{
          width: sidebarWidth,
          minWidth: sidebarWidth,
          height: '100vh',
          position: 'sticky',
          top: 0,
          display: 'flex',
          flexDirection: 'column',
          background: 'rgba(255,255,255,0.02)',
          backdropFilter: 'blur(24px)',
          WebkitBackdropFilter: 'blur(24px)',
          borderRight: '1px solid rgba(255,255,255,0.07)',
          transition: 'width 280ms cubic-bezier(0.4,0,0.2,1)',
          overflow: 'hidden',
          flexShrink: 0,
          zIndex: 20,
        }}
      >
        {/* Logo / Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: collapsed ? '20px 16px' : '20px 20px',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
            justifyContent: collapsed ? 'center' : 'space-between',
          }}
        >
          {!collapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflow: 'hidden' }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg,#6366f1,#3b82f6)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '16px',
                  flexShrink: 0,
                  boxShadow: '0 4px 14px rgba(99,102,241,0.4)',
                }}
              >
                <Zap size={17} color="white" />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 700,
                    color: 'rgba(255,255,255,0.92)',
                    letterSpacing: '-0.02em',
                    whiteSpace: 'nowrap',
                  }}
                >
                  LLM Platform
                </div>
                <div
                  style={{
                    fontSize: '10.5px',
                    color: 'rgba(255,255,255,0.35)',
                    fontWeight: 500,
                    letterSpacing: '0.06em',
                  }}
                >
                  INFERENCE ENGINE
                </div>
              </div>
            </div>
          )}

          {collapsed && (
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg,#6366f1,#3b82f6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 14px rgba(99,102,241,0.4)',
              }}
            >
              <Zap size={17} color="white" />
            </div>
          )}

          <button
            className="collapse-btn"
            onClick={() => setCollapsed((c) => !c)}
            style={{
              width: '26px',
              height: '26px',
              borderRadius: '8px',
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.1)',
              color: 'rgba(255,255,255,0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
              transition: 'all 150ms ease',
            }}
          >
            {collapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
          </button>
        </div>

        {/* New Chat Button */}
        <div style={{ padding: collapsed ? '14px 12px' : '14px 16px' }}>
          <button
            className="new-chat-btn"
            onClick={onNewChat}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'flex-start',
              gap: '9px',
              padding: collapsed ? '10px' : '10px 14px',
              background: 'linear-gradient(135deg,#6366f1,#3b82f6)',
              border: 'none',
              borderRadius: '10px',
              color: 'white',
              fontSize: '13.5px',
              fontWeight: 600,
              fontFamily: 'Inter,sans-serif',
              cursor: 'pointer',
              transition: 'all 220ms ease',
              boxShadow: '0 4px 16px rgba(99,102,241,0.35)',
            }}
          >
            <Plus size={16} />
            {!collapsed && <span>New Chat</span>}
          </button>
        </div>

        {/* Navigation */}
        <nav style={{ padding: collapsed ? '4px 12px' : '4px 10px' }}>
          {!collapsed && (
            <div
              style={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.1em',
                color: 'rgba(255,255,255,0.22)',
                padding: '4px 8px 8px',
                textTransform: 'uppercase',
              }}
            >
              Navigation
            </div>
          )}
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive = pathname === href
            return (
              <Link
                key={href}
                href={href}
                className="nav-link"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: collapsed ? '10px' : '9px 10px',
                  borderRadius: '9px',
                  marginBottom: '3px',
                  background: isActive
                    ? 'rgba(99,102,241,0.15)'
                    : 'transparent',
                  border: `1px solid ${isActive ? 'rgba(99,102,241,0.3)' : 'transparent'}`,
                  color: isActive ? '#a5b4fc' : 'rgba(255,255,255,0.5)',
                  fontSize: '13.5px',
                  fontWeight: isActive ? 600 : 400,
                  textDecoration: 'none',
                  transition: 'all 150ms ease',
                  justifyContent: collapsed ? 'center' : 'flex-start',
                  boxShadow: isActive ? '0 0 12px rgba(99,102,241,0.15)' : 'none',
                }}
              >
                <Icon size={17} style={{ flexShrink: 0 }} />
                {!collapsed && <span>{label}</span>}
              </Link>
            )
          })}
        </nav>

        {/* Recent conversations */}
        {!collapsed && recentSessions.length > 0 && (
          <div
            style={{
              flex: 1,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              padding: '0 10px',
            }}
          >
            <div
              style={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.1em',
                color: 'rgba(255,255,255,0.22)',
                padding: '12px 8px 8px',
                textTransform: 'uppercase',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Clock size={11} />
              Recent
            </div>
            <div
              style={{
                overflowY: 'auto',
                overflowX: 'hidden',
                flex: 1,
                scrollbarWidth: 'none',
              }}
            >
              {recentSessions.slice(0, 5).map((s) => {
                const isCurrent = s.id === currentSessionId
                return (
                  <Link
                    key={s.id}
                    href={`/?session=${s.id}`}
                    className="session-item"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                      padding: '9px 10px',
                      borderRadius: '9px',
                      marginBottom: '3px',
                      background: isCurrent
                        ? 'rgba(99,102,241,0.1)'
                        : 'transparent',
                      border: `1px solid ${isCurrent ? 'rgba(99,102,241,0.2)' : 'transparent'}`,
                      textDecoration: 'none',
                      transition: 'all 150ms ease',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '7px',
                        overflow: 'hidden',
                      }}
                    >
                      <StatusDot status={s.status} />
                      <span
                        style={{
                          fontSize: '12.5px',
                          color: 'rgba(255,255,255,0.75)',
                          fontWeight: isCurrent ? 600 : 400,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          flex: 1,
                        }}
                      >
                        {s.title || 'Untitled Chat'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingLeft: '14px' }}>
                      <ProviderBadge provider={s.provider} />
                      <span style={{ fontSize: '10px', color: 'rgba(255,255,255,0.2)' }}>
                        {s.message_count} msgs
                      </span>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>
        )}

        {/* Provider Status */}
        {!collapsed && (
          <div
            style={{
              padding: '14px 18px',
              borderTop: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <div
              style={{
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.1em',
                color: 'rgba(255,255,255,0.22)',
                marginBottom: '8px',
                textTransform: 'uppercase',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Activity size={11} />
              Providers
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {PROVIDERS.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)' }}>
                    {p.label}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: p.color,
                        boxShadow: `0 0 5px ${p.color}`,
                      }}
                    />
                    <span style={{ fontSize: '10px', color: p.color, fontWeight: 600 }}>
                      Online
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>
    </>
  )
}
