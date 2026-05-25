'use client'

import React, { useState, useEffect, CSSProperties } from 'react'
import { ChevronDown } from 'lucide-react'

export type Provider = 'openai' | 'anthropic' | 'gemini' | 'openrouter'

export interface ProviderConfig {
  id: Provider
  label: string
  color: string
  gradient: string
  border: string
  icon: string
  models: { id: string; label: string }[]
}

export const PROVIDERS: ProviderConfig[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    color: '#10a37f',
    gradient: 'linear-gradient(135deg, #10a37f, #059669)',
    border: 'rgba(16,163,127,0.4)',
    icon: '⊕',
    models: [
      { id: 'gpt-4.1', label: 'GPT-4.1' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo' },
    ],
  },
  {
    id: 'anthropic',
    label: 'Anthropic',
    color: '#cc785c',
    gradient: 'linear-gradient(135deg, #cc785c, #b45309)',
    border: 'rgba(204,120,92,0.4)',
    icon: '◈',
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-haiku-3-5', label: 'Claude Haiku 3.5' },
    ],
  },
  {
    id: 'gemini',
    label: 'Gemini',
    color: '#4285f4',
    gradient: 'linear-gradient(135deg, #4285f4, #1a73e8)',
    border: 'rgba(66,133,244,0.4)',
    icon: '✦',
    models: [
      { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
      { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    color: '#8b5cf6',
    gradient: 'linear-gradient(135deg, #8b5cf6, #6d28d9)',
    border: 'rgba(139,92,246,0.4)',
    icon: '⎈',
    models: [
      { id: 'meta-llama/llama-3-8b-instruct:free', label: 'Llama 3 8B (Free)' },
      { id: 'google/gemini-flash-1.5', label: 'Gemini 1.5 Flash' },
      { id: 'anthropic/claude-3-haiku', label: 'Claude 3 Haiku' },
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o Mini' },
    ],
  },
]

export interface ProviderSelectorProps {
  selectedProvider: Provider
  selectedModel: string
  onProviderChange: (provider: Provider) => void
  onModelChange: (model: string) => void
  compact?: boolean
}

export default function ProviderSelector({
  selectedProvider,
  selectedModel,
  onProviderChange,
  onModelChange,
  compact = false,
}: ProviderSelectorProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [customInput, setCustomInput] = useState('')

  useEffect(() => {
    if (!dropdownOpen) {
      setCustomInput('')
    }
  }, [dropdownOpen])

  const activeProvider = PROVIDERS.find((p) => p.id === selectedProvider)!
  const models = activeProvider.models

  const handleProviderClick = (p: Provider) => {
    if (p !== selectedProvider) {
      onProviderChange(p)
      const firstModel = PROVIDERS.find((pr) => pr.id === p)!.models[0].id
      onModelChange(firstModel)
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: compact ? 'row' : 'column',
        gap: compact ? '8px' : '10px',
        alignItems: compact ? 'center' : 'stretch',
      }}
    >
      <style>{`
        .provider-pill:hover {
          transform: translateY(-1px);
        }
        .provider-dropdown-item:hover {
          background: rgba(255,255,255,0.07) !important;
        }
      `}</style>

      {/* Provider pills */}
      <div
        style={{
          display: 'flex',
          gap: '6px',
          flexWrap: 'wrap',
        }}
      >
        {PROVIDERS.map((p) => {
          const isActive = p.id === selectedProvider
          return (
            <button
              key={p.id}
              className="provider-pill"
              onClick={() => handleProviderClick(p.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: compact ? '5px 12px' : '6px 14px',
                borderRadius: '999px',
                border: `1px solid ${isActive ? p.border : 'rgba(255,255,255,0.1)'}`,
                background: isActive
                  ? `${p.gradient.replace('linear-gradient', 'linear-gradient')}15`
                  : 'rgba(255,255,255,0.04)',
                color: isActive ? p.color : 'rgba(255,255,255,0.45)',
                fontSize: compact ? '12px' : '13px',
                fontWeight: isActive ? 600 : 500,
                fontFamily: 'Inter, sans-serif',
                cursor: 'pointer',
                transition: 'all 200ms ease',
                boxShadow: isActive ? `0 0 12px ${p.color}28` : 'none',
              }}
            >
              <span
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: isActive ? p.color : 'rgba(255,255,255,0.2)',
                  flexShrink: 0,
                  boxShadow: isActive ? `0 0 6px ${p.color}` : 'none',
                  transition: 'all 200ms ease',
                }}
              />
              {p.label}
            </button>
          )
        })}
      </div>

      {/* Model dropdown */}
      <div style={{ position: 'relative' }}>
        <button
          onClick={() => setDropdownOpen((o) => !o)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            width: compact ? 'auto' : '100%',
            padding: compact ? '5px 12px' : '8px 14px',
            background: 'rgba(255,255,255,0.05)',
            border: `1px solid ${dropdownOpen ? activeProvider.border : 'rgba(255,255,255,0.12)'}`,
            borderRadius: '10px',
            color: 'rgba(255,255,255,0.8)',
            fontSize: '13px',
            fontFamily: 'Inter, sans-serif',
            fontWeight: 500,
            cursor: 'pointer',
            transition: 'all 200ms ease',
            whiteSpace: 'nowrap',
          }}
        >
          <span
            style={{
              flex: 1,
              textAlign: 'left',
              color: 'rgba(255,255,255,0.75)',
            }}
          >
            {models.find((m) => m.id === selectedModel)?.label ?? selectedModel}
          </span>
          <ChevronDown
            size={14}
            style={{
              color: 'rgba(255,255,255,0.35)',
              transform: dropdownOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 200ms ease',
              flexShrink: 0,
            }}
          />
        </button>

        {dropdownOpen && (
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              left: 0,
              right: 0,
              minWidth: '200px',
              background: 'rgba(15,17,23,0.95)',
              backdropFilter: 'blur(24px)',
              WebkitBackdropFilter: 'blur(24px)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: '12px',
              boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
              zIndex: 50,
              overflow: 'hidden',
              animation: 'fadeInDown 0.15s ease',
            }}
          >
            <style>{`
              @keyframes fadeInDown {
                from { opacity: 0; transform: translateY(-6px); }
                to { opacity: 1; transform: translateY(0); }
              }
            `}</style>
            <div style={{ padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
              <input
                type="text"
                placeholder="Or type custom model..."
                value={customInput}
                onChange={(e) => {
                  setCustomInput(e.target.value)
                  onModelChange(e.target.value)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setDropdownOpen(false)
                }}
                onClick={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  background: 'rgba(0,0,0,0.2)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: 'white',
                  padding: '6px 10px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontFamily: 'Inter, sans-serif',
                  outline: 'none'
                }}
              />
            </div>
            {models.map((m) => {
              const isSelected = m.id === selectedModel
              return (
                <button
                  key={m.id}
                  className="provider-dropdown-item"
                  onClick={() => {
                    onModelChange(m.id)
                    setDropdownOpen(false)
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    width: '100%',
                    padding: '10px 14px',
                    background: isSelected
                      ? `rgba(99,102,241,0.12)`
                      : 'transparent',
                    border: 'none',
                    color: isSelected
                      ? activeProvider.color
                      : 'rgba(255,255,255,0.7)',
                    fontSize: '13px',
                    fontFamily: 'Inter, sans-serif',
                    fontWeight: isSelected ? 600 : 400,
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background 150ms ease',
                  }}
                >
                  {isSelected && (
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: activeProvider.color,
                        flexShrink: 0,
                      }}
                    />
                  )}
                  {!isSelected && <span style={{ width: '6px', flexShrink: 0 }} />}
                  {m.label}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
