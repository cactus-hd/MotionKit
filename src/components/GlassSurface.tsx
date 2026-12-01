import type { CSSProperties, ReactNode } from 'react';
import { Glass } from '@samasante/liquid-glass';

interface GlassSurfaceProps {
  children: ReactNode;
  className?: string;
  radius?: number;
  style?: CSSProperties;
}

// One restrained optical treatment for a small set of important controls.
// Keep the material dark and low-dispersion so it reads as glass, not neon.
const OPTICS = {
  strength: 0.075,
  depth: 0.42,
  curvature: 0.2,
  dispersion: 0.018,
  bend: 0.12,
  bendWidth: 0.12,
  sheen: 0.14,
  sheenWidth: 0.1,
  sheenFalloff: 0.72,
  specular: 0.2,
  frost: 12,
  // Positive brightness adds a white veil; 0 keeps the dark tint intact.
  brightness: 0,
};

export function GlassSurface({ children, className = '', radius = 16, style }: GlassSurfaceProps) {
  return (
    <Glass
      className={`liquid-glass-surface ${className}`.trim()}
      radius={radius}
      optics={OPTICS}
      style={{
        borderRadius: radius,
        background: 'rgba(18, 24, 32, 0.66)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        ...style,
      }}
    >
      {children}
    </Glass>
  );
}
