'use client'

import React, { CSSProperties } from 'react'

interface TypingIndicatorProps {
  style?: CSSProperties
}

const dotBase: CSSProperties = {
  width: '7px',
  height: '7px',
  borderRadius: '50%',
  background: 'rgba(255,255,255,0.5)',
  display: 'inline-block',
  animation: 'typingDot 1.4s ease-in-out infinite',
}

export default function TypingIndicator({ style }: TypingIndicatorProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '5px',
        padding: '14px 18px',
        ...style,
      }}
    >
      <style>{`
        @keyframes typingDot {
          0%, 80%, 100% {
            transform: translateY(0);
            opacity: 0.35;
            background: rgba(255,255,255,0.4);
          }
          40% {
            transform: translateY(-7px);
            opacity: 1;
            background: rgba(99,102,241,0.9);
          }
        }
      `}</style>
      <span style={{ ...dotBase, animationDelay: '0s' }} />
      <span style={{ ...dotBase, animationDelay: '0.18s' }} />
      <span style={{ ...dotBase, animationDelay: '0.36s' }} />
    </div>
  )
}
