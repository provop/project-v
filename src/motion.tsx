import { useEffect, useId, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import './motion.css'

gsap.registerPlugin(useGSAP)

const POINTER_MOTION_QUERY = '(pointer: fine) and (prefers-reduced-motion: no-preference)'

function canUsePointerMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(POINTER_MOTION_QUERY).matches
  )
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

export function FilmGrain() {
  const filterId = `grain-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <svg className="film-grain" aria-hidden="true" focusable="false">
      <filter id={filterId}>
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.82"
          numOctaves="3"
          stitchTiles="stitch"
        />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter={`url(#${filterId})`} />
    </svg>
  )
}

// Exported alongside motion components so callers share one module.
// eslint-disable-next-line react-refresh/only-export-components
export function useSpotlightDelegation(
  ref: RefObject<HTMLElement | null>,
  selector: string,
) {
  useEffect(() => {
    const root = ref.current
    if (!root || !canUsePointerMotion()) return

    let activeCard: HTMLElement | null = null

    const clearActive = () => {
      if (!activeCard) return
      activeCard.style.setProperty('--spot-opacity', '0')
      activeCard = null
    }

    const onMove = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null
      if (!target || !root.contains(target)) {
        clearActive()
        return
      }
      if (activeCard && activeCard !== target) {
        activeCard.style.setProperty('--spot-opacity', '0')
      }
      activeCard = target
      const rect = target.getBoundingClientRect()
      target.style.setProperty('--mx', `${event.clientX - rect.left}px`)
      target.style.setProperty('--my', `${event.clientY - rect.top}px`)
      target.style.setProperty('--spot-opacity', '1')
    }

    root.addEventListener('pointermove', onMove)
    root.addEventListener('pointerleave', clearActive)

    return () => {
      root.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerleave', clearActive)
      clearActive()
    }
  }, [ref, selector])
}

export interface MagneticProps {
  children: ReactNode
  strength?: number
  className?: string
  as?: 'span' | 'div'
}

export function Magnetic({
  children,
  strength = 0.28,
  className,
  as = 'span',
}: MagneticProps) {
  const ref = useRef<HTMLElement | null>(null)
  const classes = className ? `magnetic-wrap ${className}` : 'magnetic-wrap'

  useGSAP(
    (_, contextSafe) => {
      const el = ref.current
      if (!el || !contextSafe || !canUsePointerMotion()) return

      const xTo = gsap.quickTo(el, 'x', { duration: 0.55, ease: 'elastic.out(1, 0.45)' })
      const yTo = gsap.quickTo(el, 'y', { duration: 0.55, ease: 'elastic.out(1, 0.45)' })

      const onMove = contextSafe((event: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        // Subtract current GSAP offset so the pull center stays anchored instead of chasing the cursor.
        const currentX = Number(gsap.getProperty(el, 'x')) || 0
        const currentY = Number(gsap.getProperty(el, 'y')) || 0
        const relX = event.clientX - (rect.left - currentX + rect.width / 2)
        const relY = event.clientY - (rect.top - currentY + rect.height / 2)
        xTo(relX * strength)
        yTo(relY * strength)
      })

      const onLeave = contextSafe(() => {
        xTo(0)
        yTo(0)
      })

      el.addEventListener('pointermove', onMove)
      el.addEventListener('pointerleave', onLeave)

      return () => {
        el.removeEventListener('pointermove', onMove)
        el.removeEventListener('pointerleave', onLeave)
      }
    },
    { scope: ref, dependencies: [strength], revertOnUpdate: true },
  )

  const setRef = (node: HTMLElement | null) => {
    ref.current = node
  }

  if (as === 'div') {
    return (
      <div ref={setRef} className={classes}>
        {children}
      </div>
    )
  }

  return (
    <span ref={setRef} className={classes}>
      {children}
    </span>
  )
}

export interface TiltCardProps {
  children: ReactNode
  maxTilt?: number
  className?: string
}

export function TiltCard({ children, maxTilt = 5, className }: TiltCardProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const classes = className ? `tilt-card ${className}` : 'tilt-card'

  useGSAP(
    (_, contextSafe) => {
      const el = ref.current
      if (!el || !contextSafe || !canUsePointerMotion()) return

      gsap.set(el, { transformPerspective: 900 })
      const rotateXTo = gsap.quickTo(el, 'rotationX', { duration: 0.45, ease: 'power3.out' })
      const rotateYTo = gsap.quickTo(el, 'rotationY', { duration: 0.45, ease: 'power3.out' })

      const onMove = contextSafe((event: PointerEvent) => {
        const rect = el.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        const px = event.clientX - rect.left
        const py = event.clientY - rect.top
        const nx = clamp((px / rect.width - 0.5) * 2, -1, 1)
        const ny = clamp((py / rect.height - 0.5) * 2, -1, 1)
        rotateXTo(-ny * maxTilt)
        rotateYTo(nx * maxTilt)
        el.style.setProperty('--mx', `${px}px`)
        el.style.setProperty('--my', `${py}px`)
        el.style.setProperty('--spot-opacity', '1')
      })

      const onLeave = contextSafe(() => {
        rotateXTo(0)
        rotateYTo(0)
        el.style.setProperty('--spot-opacity', '0')
      })

      el.addEventListener('pointermove', onMove)
      el.addEventListener('pointerleave', onLeave)

      return () => {
        el.removeEventListener('pointermove', onMove)
        el.removeEventListener('pointerleave', onLeave)
        el.style.removeProperty('--spot-opacity')
        el.style.removeProperty('--mx')
        el.style.removeProperty('--my')
      }
    },
    { scope: ref, dependencies: [maxTilt], revertOnUpdate: true },
  )

  return (
    <div ref={ref} className={classes}>
      {children}
    </div>
  )
}
