'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import {
  Activity,
  Zap,
  AlertCircle,
  Users,
  RefreshCw,
  TrendingUp,
  MessageSquare,
  BarChart2,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react'
import { api } from '@/lib/api'

/* ─── Types ─── */
interface Stats {
  total_requests: number
  error_rate: number
  avg_latency_ms: number
  active_sessions: number
}

/* ─── Stat Card ─── */
function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  trendLabel,
  accent,
  loading,
  delay = 0,
}: {
  title: string
  value: string | number
  subtitle?: string
  icon: React.ElementType
  trend?: 'up' | 'down' | 'neutral'
  trendLabel?: string
  accent: string
  loading?: boolean
  delay?: number
}) {
  const [hovered, setHovered] = useState(false)

  const trendColor =
    trend === 'up' ? '#22c55e' : trend === 'down' ? '#ef4444' : 'rgba(255,255,255,0.3)'

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        background: hovered ? 'rgba(255,255,255,0.055)' : 'rgba(255,255,255,0.035)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: `1px solid ${hovered ? accent + '35' : 'rgba(255,255,255,0.08)'}`,
        borderRadius: '18px',
        padding: '24px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        transition: 'all 250ms ease',
        cursor: 'default',
        transform: hovered ? 'translateY(-3px)' : 'none',
        boxShadow: hovered ? `0 12px 40px rgba(0,0,0,0.4), 0 0 24px ${accent}18` : '0 4px 20px rgba(0,0,0,0.25)',
        animation: `fadeInUp 0.4s ease ${delay}s both`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div
          style={{
            width: '44px',
            height: '44px',
            borderRadius: '13px',
            background: `${accent}18`,
            border: `1px solid ${accent}28`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: `0 0 16px ${accent}20`,
          }}
        >
          <Icon size={20} color={accent} />
        </div>
        {trend && trendLabel && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 10px',
              background: `${trendColor}12`,
              border: `1px solid ${trendColor}25`,
              borderRadius: '999px',
              color: trendColor,
              fontSize: '11.5px',
              fontWeight: 600,
            }}
          >
            {trend === 'up' ? (
              <ArrowUpRight size={12} />
            ) : trend === 'down' ? (
              <ArrowDownRight size={12} />
            ) : null}
            {trendLabel}
          </div>
        )}
      </div>

      <div>
        {loading ? (
          <div
            style={{
              height: '32px',
              width: '120px',
              borderRadius: '6px',
              background: 'linear-gradient(90deg,rgba(255,255,255,0.04) 25%,rgba(255,255,255,0.08) 50%,rgba(255,255,255,0.04) 75%)',
              backgroundSize: '200% 100%',
              animation: 'shimmer 1.5s infinite',
              marginBottom: '8px',
            }}
          />
        ) : (
          <div
            style={{
              fontSize: '30px',
              fontWeight: 800,
              letterSpacing: '-0.04em',
              color: 'rgba(255,255,255,0.92)',
              lineHeight: 1.1,
              marginBottom: '6px',
            }}
          >
            {value}
          </div>
        )}
        <div style={{ fontSize: '13px', fontWeight: 600, color: 'rgba(255,255,255,0.5)', letterSpacing: '0.01em' }}>
          {title}
        </div>
        {subtitle && (
          <div style={{ fontSize: '11.5px', color: 'rgba(255,255,255,0.25)', marginTop: '3px' }}>
            {subtitle}
          </div>
        )}
      </div>
    </div>
  )
}

/* ─── Iframe skeleton ─── */
function IframeSkeleton() {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '16px',
        background: 'rgba(255,255,255,0.02)',
        borderRadius: '16px',
      }}
    >
      <div
        style={{
          width: '48px',
          height: '48px',
          borderRadius: '16px',
          background: 'rgba(99,102,241,0.1)',
          border: '1px solid rgba(99,102,241,0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          animation: 'pulseSlow 2s ease-in-out infinite',
        }}
      >
        <BarChart2 size={22} color="#6366f1" />
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '14px', fontWeight: 600, color: 'rgba(255,255,255,0.5)', marginBottom: '4px' }}>
          Loading Grafana Dashboard
        </div>
        <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.25)' }}>
          Connecting to monitoring service…
        </div>
      </div>
      {/* Shimmer bars */}
      {[80, 65, 90, 55, 75].map((w, i) => (
        <div
          key={i}
          style={{
            height: '8px',
            width: `${w}%`,
            maxWidth: '400px',
            borderRadius: '4px',
            background: 'linear-gradient(90deg,rgba(255,255,255,0.03) 25%,rgba(255,255,255,0.07) 50%,rgba(255,255,255,0.03) 75%)',
            backgroundSize: '200% 100%',
            animation: `shimmer 1.5s ease ${i * 0.15}s infinite`,
          }}
        />
      ))}
    </div>
  )
}

/* ─── Main Dashboard ─── */
export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [statsLoading, setStatsLoading] = useState(true)
  const [iframeLoaded, setIframeLoaded] = useState(false)
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const [refreshing, setRefreshing] = useState(false)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const fetchStats = useCallback(async (showRefreshing = false) => {
    if (showRefreshing) setRefreshing(true)
    try {
      const data = await api.getStats()
      setStats(data)
      setLastRefresh(new Date())
    } catch {
      // Use mock data if API not available
      setStats({
        total_requests: 0,
        error_rate: 0,
        avg_latency_ms: 0,
        active_sessions: 0,
      })
    } finally {
      setStatsLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    fetchStats()
    intervalRef.current = setInterval(() => fetchStats(false), 30_000)
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [fetchStats])

  const formatLatency = (ms: number) => {
    if (ms < 1000) return `${ms.toFixed(0)}ms`
    return `${(ms / 1000).toFixed(2)}s`
  }

  const formatErrorRate = (rate: number) =>
    rate < 1 ? `${(rate * 100).toFixed(2)}%` : `${rate.toFixed(1)}%`

  const timeSinceRefresh = () => {
    const diff = Math.floor((Date.now() - lastRefresh.getTime()) / 1000)
    if (diff < 5) return 'Just now'
    if (diff < 60) return `${diff}s ago`
    return `${Math.floor(diff / 60)}m ago`
  }

  return (
    <>
      <style>{`
        @keyframes fadeIn { from{opacity:0} to{opacity:1} }
        @keyframes fadeInUp { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
        @keyframes pulseSlow { 0%,100%{transform:scale(1);opacity:0.7} 50%{transform:scale(1.05);opacity:1} }
        @keyframes spin { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        .refresh-btn:hover { background:rgba(255,255,255,0.08) !important; }
        .refresh-btn:hover .refresh-icon { animation:spin 0.6s ease; }
      `}</style>

      <div
        style={{
          minHeight: '100vh',
          padding: '32px 40px',
          maxWidth: '1400px',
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
                style={{ fontSize: '12px', color: 'rgba(255,255,255,0.35)', textDecoration: 'none' }}
              >
                ← Chat
              </Link>
              <span style={{ color: 'rgba(255,255,255,0.15)', fontSize: '12px' }}>/</span>
              <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.35)' }}>Dashboard</span>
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
              Platform Dashboard
            </h1>
            <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.35)' }}>
              Real-time monitoring and observability
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '10px',
                fontSize: '12px',
                color: 'rgba(255,255,255,0.35)',
              }}
            >
              <Clock size={12} />
              Refreshed {timeSinceRefresh()}
            </div>
            <button
              className="refresh-btn"
              onClick={() => fetchStats(true)}
              disabled={refreshing}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                padding: '9px 16px',
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '10px',
                color: 'rgba(255,255,255,0.65)',
                fontSize: '13px',
                fontFamily: 'Inter,sans-serif',
                fontWeight: 500,
                cursor: refreshing ? 'not-allowed' : 'pointer',
                transition: 'all 150ms ease',
              }}
            >
              <RefreshCw
                className="refresh-icon"
                size={14}
                style={{
                  animation: refreshing ? 'spin 0.8s linear infinite' : 'none',
                  transition: 'transform 0.3s ease',
                }}
              />
              Refresh
            </button>

            <Link
              href="/conversations"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '9px 16px',
                background: 'rgba(99,102,241,0.12)',
                border: '1px solid rgba(99,102,241,0.25)',
                borderRadius: '10px',
                color: '#a5b4fc',
                fontSize: '13px',
                fontWeight: 600,
                textDecoration: 'none',
                transition: 'all 150ms ease',
              }}
            >
              <MessageSquare size={14} />
              Sessions
            </Link>
          </div>
        </div>

        {/* Stats Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '16px',
            marginBottom: '28px',
          }}
        >
          <StatCard
            title="Total Requests"
            value={stats?.total_requests?.toLocaleString() ?? '—'}
            subtitle="All-time inference calls"
            icon={TrendingUp}
            accent="#6366f1"
            trend="up"
            trendLabel="+12%"
            loading={statsLoading}
            delay={0}
          />
          <StatCard
            title="Error Rate"
            value={stats ? formatErrorRate(stats.error_rate) : '—'}
            subtitle="Failures / total requests"
            icon={AlertCircle}
            accent={
              stats && stats.error_rate > 5
                ? '#ef4444'
                : stats && stats.error_rate > 1
                ? '#f59e0b'
                : '#22c55e'
            }
            trend={stats && stats.error_rate > 5 ? 'down' : 'neutral'}
            loading={statsLoading}
            delay={0.05}
          />
          <StatCard
            title="Avg Latency"
            value={stats ? formatLatency(stats.avg_latency_ms) : '—'}
            subtitle="Time to first token"
            icon={Zap}
            accent="#3b82f6"
            trend="neutral"
            loading={statsLoading}
            delay={0.1}
          />
          <StatCard
            title="Active Sessions"
            value={stats?.active_sessions ?? '—'}
            subtitle="Currently streaming"
            icon={Activity}
            accent="#22c55e"
            trend={stats && stats.active_sessions > 0 ? 'up' : 'neutral'}
            trendLabel={stats && stats.active_sessions > 0 ? 'Live' : undefined}
            loading={statsLoading}
            delay={0.15}
          />
        </div>

        {/* Auto-refresh indicator */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '20px',
            animation: 'fadeInUp 0.4s ease 0.2s both',
          }}
        >
          <div
            style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              background: '#22c55e',
              boxShadow: '0 0 6px #22c55e',
              animation: 'pulse 2s ease-in-out infinite',
            }}
          />
          <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.3)', fontWeight: 500 }}>
            Auto-refreshing every 30 seconds
          </span>
        </div>

        {/* Grafana Iframe */}
        <div
          style={{
            position: 'relative',
            background: 'rgba(255,255,255,0.025)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '18px',
            overflow: 'hidden',
            height: '680px',
            animation: 'fadeInUp 0.4s ease 0.2s both',
          }}
        >
          {/* Iframe header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 20px',
              background: 'rgba(255,255,255,0.03)',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '9px',
                  background: 'rgba(245,128,38,0.15)',
                  border: '1px solid rgba(245,128,38,0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '16px',
                }}
              >
                📊
              </div>
              <div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>
                  Grafana Monitoring
                </div>
                <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.3)', marginTop: '1px' }}>
                  localhost:3001 · LLM Platform Main Dashboard
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: iframeLoaded ? '#22c55e' : '#f59e0b',
                  boxShadow: `0 0 5px ${iframeLoaded ? '#22c55e' : '#f59e0b'}`,
                }}
              />
              <span style={{ fontSize: '11.5px', color: iframeLoaded ? '#22c55e' : '#f59e0b', fontWeight: 500 }}>
                {iframeLoaded ? 'Connected' : 'Connecting…'}
              </span>
              <a
                href="http://localhost:3001/d/llm-platform-main"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '6px 12px',
                  background: 'rgba(245,128,38,0.1)',
                  border: '1px solid rgba(245,128,38,0.2)',
                  borderRadius: '8px',
                  color: '#f5a623',
                  fontSize: '12px',
                  fontWeight: 600,
                  textDecoration: 'none',
                  marginLeft: '8px',
                  transition: 'all 150ms ease',
                }}
              >
                Open ↗
              </a>
            </div>
          </div>

          {/* Iframe container */}
          <div style={{ position: 'relative', height: 'calc(100% - 61px)' }}>
            {!iframeLoaded && <IframeSkeleton />}
            <iframe
              src="http://localhost:3001/d/llm-platform-main?orgId=1&kiosk&theme=dark&refresh=30s"
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                opacity: iframeLoaded ? 1 : 0,
                transition: 'opacity 400ms ease',
                display: 'block',
              }}
              onLoad={() => setIframeLoaded(true)}
              title="Grafana Dashboard"
              allow="fullscreen"
            />
          </div>
        </div>

        {/* Quick links */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '12px',
            marginTop: '20px',
            animation: 'fadeInUp 0.4s ease 0.25s both',
          }}
        >
          {[
            {
              href: 'http://localhost:3001',
              label: 'Grafana Home',
              desc: 'All dashboards and panels',
              icon: '📊',
              color: '#f5a623',
            },
            {
              href: 'http://localhost:9090',
              label: 'Prometheus',
              desc: 'Raw metrics and queries',
              icon: '🔥',
              color: '#e6522c',
            },
            {
              href: 'http://localhost:16686',
              label: 'Jaeger Tracing',
              desc: 'Distributed request traces',
              icon: '🔍',
              color: '#6bd1ff',
            },
          ].map(({ href, label, desc, icon, color }) => (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                padding: '16px 20px',
                background: 'rgba(255,255,255,0.025)',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: '14px',
                textDecoration: 'none',
                transition: 'all 200ms ease',
                color: 'inherit',
              }}
              onMouseEnter={(e) => {
                ;(e.currentTarget as HTMLAnchorElement).style.background =
                  'rgba(255,255,255,0.05)'
                ;(e.currentTarget as HTMLAnchorElement).style.borderColor =
                  `${color}30`
                ;(e.currentTarget as HTMLAnchorElement).style.transform =
                  'translateY(-2px)'
              }}
              onMouseLeave={(e) => {
                ;(e.currentTarget as HTMLAnchorElement).style.background =
                  'rgba(255,255,255,0.025)'
                ;(e.currentTarget as HTMLAnchorElement).style.borderColor =
                  'rgba(255,255,255,0.07)'
                ;(e.currentTarget as HTMLAnchorElement).style.transform =
                  'translateY(0)'
              }}
            >
              <div
                style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '11px',
                  background: `${color}14`,
                  border: `1px solid ${color}22`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                  flexShrink: 0,
                }}
              >
                {icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'rgba(255,255,255,0.82)', marginBottom: '2px' }}>
                  {label}
                </div>
                <div style={{ fontSize: '11.5px', color: 'rgba(255,255,255,0.3)' }}>
                  {desc}
                </div>
              </div>
              <div style={{ fontSize: '16px', color: 'rgba(255,255,255,0.2)' }}>↗</div>
            </a>
          ))}
        </div>
      </div>
    </>
  )
}
