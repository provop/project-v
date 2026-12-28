import { useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { ArrowUpRight, Bot, FileCode2, Film, History, WifiOff } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import './ShowreelBits.css'

gsap.registerPlugin(ScrollTrigger, useGSAP)

const REDUCED_MOTION_OFF = '(prefers-reduced-motion: no-preference)'
const POINTER_MOTION_OK = '(pointer: fine) and (prefers-reduced-motion: no-preference)'

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function smoothstep(t: number) {
  return t * t * (3 - 2 * t)
}

export interface TextPressureProps {
  text: string
  className?: string
}

export function TextPressure({ text, className }: TextPressureProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const chars = Array.from(text)
  const classes = className ? `tp ${className}` : 'tp'

  useGSAP(
    (_, contextSafe) => {
      const root = rootRef.current
      if (!root || !contextSafe) return

      const nodes = Array.from(root.querySelectorAll<HTMLElement>('.tp-char'))
      if (!nodes.length) return

      const mm = gsap.matchMedia()
      let revealed = false

      mm.add(REDUCED_MOTION_OFF, () => {
        gsap.from(nodes, {
          yPercent: 105,
          filter: 'blur(10px)',
          duration: 0.95,
          ease: 'power4.out',
          stagger: 0.032,
          clearProps: 'transform,filter',
          onComplete: () => {
            revealed = true
          },
        })
        return () => {
          revealed = false
        }
      })

      mm.add(POINTER_MOTION_OK, () => {
        const weights = nodes.map((node) =>
          gsap.quickTo(node, 'fontWeight', { duration: 0.26, ease: 'power3.out' }),
        )
        const scales = nodes.map((node) =>
          gsap.quickTo(node, 'scaleY', { duration: 0.28, ease: 'power3.out' }),
        )

        const reset = contextSafe(() => {
          for (let i = 0; i < nodes.length; i++) {
            weights[i](560)
            if (revealed) scales[i](1)
          }
        })

        const onMove = contextSafe((event: PointerEvent) => {
          const rootRect = root.getBoundingClientRect()
          const radius = clamp(rootRect.width * 0.42, 180, 360)
          // Read all rects before firing quickTo writes to avoid layout thrashing.
          const centers = nodes.map((node) => {
            const rect = node.getBoundingClientRect()
            return { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 }
          })

          for (let i = 0; i < nodes.length; i++) {
            const dx = event.clientX - centers[i].x
            const dy = event.clientY - centers[i].y
            const dist = Math.hypot(dx, dy)
            const t = smoothstep(clamp(1 - dist / radius, 0, 1))
            weights[i](Math.round(340 + t * (880 - 340)))
            if (revealed) scales[i](0.96 + t * (1.08 - 0.96))
          }
        })

        window.addEventListener('pointermove', onMove, { passive: true })
        document.documentElement.addEventListener('pointerleave', reset)

        return () => {
          window.removeEventListener('pointermove', onMove)
          document.documentElement.removeEventListener('pointerleave', reset)
          gsap.set(nodes, { clearProps: 'fontWeight,transform' })
        }
      })

      return () => mm.revert()
    },
    { scope: rootRef, dependencies: [text], revertOnUpdate: true },
  )

  return (
    <span ref={rootRef} className={classes}>
      {chars.map((char, index) =>
        char === ' ' ? (
          <span key={index} className="tp-space" aria-hidden="true">
            {'\u00A0'}
          </span>
        ) : (
          <span key={index} className="tp-char" aria-hidden="true">
            {char}
          </span>
        ),
      )}
    </span>
  )
}

export interface ScrollVelocityProps {
  rows: string[]
  className?: string
}

const MARQUEE_REPEATS = 4

export function ScrollVelocity({ rows, className }: ScrollVelocityProps) {
  const rootRef = useRef<HTMLElement | null>(null)
  const classes = className ? `sv ${className}` : 'sv'
  const rowsKey = rows.join('\n')

  useGSAP(
    () => {
      const root = rootRef.current
      if (!root) return

      const tracks = Array.from(root.querySelectorAll<HTMLElement>('.sv-track'))
      if (!tracks.length) return

      const mm = gsap.matchMedia()
      mm.add(REDUCED_MOTION_OFF, () => {
        const setX = tracks.map((track) => gsap.quickSetter(track, 'xPercent', '%'))
        const setSkew = tracks.map((track) => gsap.quickSetter(track, 'skewX', 'deg'))
        const wrap = gsap.utils.wrap(-50, 0)
        const offsets: number[] = tracks.map((_, i) => (i % 2 === 0 ? 0 : -25))
        let targetVelocity = 0
        let smoothVelocity = 0

        const trigger = ScrollTrigger.create({
          start: 0,
          end: 'max',
          onUpdate: (self) => {
            targetVelocity = clamp(self.getVelocity() / 1200, -3.5, 3.5)
          },
        })

        const tick = (_time: number, deltaTime: number) => {
          const dt = Math.min(0.05, Math.max(0.001, deltaTime / 1000))
          smoothVelocity += (targetVelocity - smoothVelocity) * (1 - Math.exp(-10 * dt))
          targetVelocity *= Math.exp(-7 * dt)

          const skew = clamp(smoothVelocity * -1.1, -3.5, 3.5)
          for (let i = 0; i < tracks.length; i++) {
            const dir = i % 2 === 0 ? -1 : 1
            const baseSpeed = i % 2 === 0 ? 3.2 : 2.6
            const step = dir * (baseSpeed + smoothVelocity * 11) * dt
            offsets[i] = wrap(offsets[i] + step)
            setX[i](offsets[i])
            setSkew[i](dir < 0 ? skew : -skew)
          }
        }

        gsap.ticker.add(tick)
        return () => {
          gsap.ticker.remove(tick)
          trigger.kill()
          gsap.set(tracks, { clearProps: 'transform' })
        }
      })

      return () => mm.revert()
    },
    { scope: rootRef, dependencies: [rowsKey], revertOnUpdate: true },
  )

  const repeats = Array.from({ length: MARQUEE_REPEATS }, (_, i) => i)

  return (
    <section ref={rootRef} className={classes} aria-label="Workspace highlights">
      {rows.map((text, rowIndex) => (
        <div
          key={`${rowIndex}-${text}`}
          className={rowIndex % 2 === 0 ? 'sv-viewport sv-display' : 'sv-viewport sv-mono'}
        >
          <div className="sv-track">
            {[0, 1].map((copy) => (
              <div key={copy} className="sv-group" aria-hidden={copy === 1 ? 'true' : undefined}>
                {repeats.map((repeatIndex) => (
                  <span
                    key={repeatIndex}
                    className="sv-item"
                    aria-hidden={repeatIndex > 0 ? 'true' : undefined}
                  >
                    <span>{text}</span>
                    <span className="sv-dot" aria-hidden="true" />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

export interface MagnetLinesProps {
  className?: string
  rows?: number
  cols?: number
}

export function MagnetLines({ className, rows = 9, cols = 18 }: MagnetLinesProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const classes = className ? `ml-field ${className}` : 'ml-field'
  const total = Math.max(1, rows) * Math.max(1, cols)

  useGSAP(
    () => {
      const root = rootRef.current
      if (!root) return

      const cells = Array.from(root.querySelectorAll<HTMLElement>('.ml-cell'))
      if (!cells.length) return

      const mm = gsap.matchMedia()
      mm.add(POINTER_MOTION_OK, () => {
        let rafId = 0
        let lastX = -9999
        let lastY = -9999
        let active = false

        const clearGlow = () => {
          if (!active) return
          active = false
          for (const cell of cells) {
            cell.style.removeProperty('--ml-deg')
            cell.style.removeProperty('--near')
          }
        }

        const render = () => {
          rafId = 0
          const rect = root.getBoundingClientRect()
          const pad = 140
          if (
            !rect.width ||
            !rect.height ||
            lastX < rect.left - pad ||
            lastX > rect.right + pad ||
            lastY < rect.top - pad ||
            lastY > rect.bottom + pad
          ) {
            clearGlow()
            return
          }

          active = true
          const cellW = rect.width / cols
          const cellH = rect.height / rows
          const radius = clamp(rect.width * 0.28, 190, 360)

          // Compute centers mathematically from one rect read to avoid per-cell layout reads.
          for (let i = 0; i < cells.length; i++) {
            const r = Math.floor(i / cols)
            const c = i % cols
            const cx = rect.left + (c + 0.5) * cellW
            const cy = rect.top + (r + 0.5) * cellH
            const dx = lastX - cx
            const dy = lastY - cy
            const dist = Math.hypot(dx, dy)
            const near = smoothstep(clamp(1 - dist / radius, 0, 1))
            const deg = (Math.atan2(dy, dx) * 180) / Math.PI
            const cell = cells[i]
            cell.style.setProperty('--ml-deg', `${deg.toFixed(1)}deg`)
            cell.style.setProperty('--near', near.toFixed(3))
          }
        }

        const onMove = (event: PointerEvent) => {
          lastX = event.clientX
          lastY = event.clientY
          if (!rafId) rafId = requestAnimationFrame(render)
        }

        window.addEventListener('pointermove', onMove, { passive: true })
        document.documentElement.addEventListener('pointerleave', clearGlow)

        return () => {
          window.removeEventListener('pointermove', onMove)
          document.documentElement.removeEventListener('pointerleave', clearGlow)
          if (rafId) cancelAnimationFrame(rafId)
          clearGlow()
        }
      })

      return () => mm.revert()
    },
    { scope: rootRef, dependencies: [rows, cols], revertOnUpdate: true },
  )

  return (
    <div
      ref={rootRef}
      className={classes}
      aria-hidden="true"
      style={{ '--ml-rows': rows, '--ml-cols': cols } as CSSProperties}
    >
      {Array.from({ length: total }, (_, index) => {
        const col = index % cols
        const baseDeg = -32 + (col / Math.max(1, cols - 1)) * 18
        return (
          <span
            key={index}
            className="ml-cell"
            style={{ '--ml-base': `${baseDeg.toFixed(1)}deg` } as CSSProperties}
          >
            <span className="ml-needle" />
          </span>
        )
      })}
    </div>
  )
}

export interface MagicBentoProps {
  onOpenWorkspace: () => void
  onOpenAgent?: () => void
  className?: string
}

const WAVE_BARS = [38, 66, 90, 52, 78, 44, 96, 60, 74, 48, 84, 56]

export function MagicBento({ onOpenWorkspace, onOpenAgent, className }: MagicBentoProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const classes = className ? `mb ${className}` : 'mb'

  useGSAP(
    () => {
      const root = rootRef.current
      const grid = gridRef.current
      if (!root || !grid) return

      const cards = Array.from(grid.querySelectorAll<HTMLElement>('.mb-card'))
      const mm = gsap.matchMedia()

      mm.add(REDUCED_MOTION_OFF, () => {
        gsap.from(cards, {
          y: 26,
          autoAlpha: 0,
          duration: 0.68,
          ease: 'power3.out',
          stagger: 0.06,
          clearProps: 'transform,opacity,visibility',
          scrollTrigger: {
            trigger: grid,
            start: 'top 84%',
            once: true,
          },
        })
      })

      mm.add(POINTER_MOTION_OK, () => {
        let rafId = 0
        let pointerX = -9999
        let pointerY = -9999

        const clear = () => {
          if (rafId) {
            cancelAnimationFrame(rafId)
            rafId = 0
          }
          for (const card of cards) card.style.setProperty('--mb-glow', '0')
        }

        const paint = () => {
          rafId = 0
          // Single batch read so sibling cards receive bleed coordinates without thrashing.
          const rects = cards.map((card) => card.getBoundingClientRect())
          for (let i = 0; i < cards.length; i++) {
            const card = cards[i]
            card.style.setProperty('--mb-x', `${(pointerX - rects[i].left).toFixed(1)}px`)
            card.style.setProperty('--mb-y', `${(pointerY - rects[i].top).toFixed(1)}px`)
            card.style.setProperty('--mb-glow', '1')
          }
        }

        const onMove = (event: PointerEvent) => {
          pointerX = event.clientX
          pointerY = event.clientY
          if (!rafId) rafId = requestAnimationFrame(paint)
        }

        grid.addEventListener('pointermove', onMove, { passive: true })
        grid.addEventListener('pointerleave', clear)

        return () => {
          grid.removeEventListener('pointermove', onMove)
          grid.removeEventListener('pointerleave', clear)
          clear()
        }
      })

      return () => mm.revert()
    },
    { scope: rootRef },
  )

  return (
    <div ref={rootRef} className={classes}>
      <div ref={gridRef} className="mb-grid">
        <article className="mb-card mb-span-2 mb-versions">
          <div className="mb-head">
            <span className="mb-eyebrow mono">
              <History size={14} aria-hidden="true" />
              Version History
            </span>
          </div>
          <div className="mb-visual mb-take-stack" aria-hidden="true">
            <div className="mb-take-pill">
              <span className="mono">v1</span>
              <span>Hiker on a volcanic ridge at sunset.</span>
            </div>
            <div className="mb-take-pill">
              <span className="mono">v2</span>
              <span>Red parka above a sea of mist, amber light.</span>
            </div>
            <div className="mb-take-pill is-active">
              <span className="mono">v3 active</span>
              <span>Burnt-orange sky, wide lens, fine film grain.</span>
              <span className="mb-flare-bar" />
            </div>
          </div>
          <div className="mb-copy">
            <h3>Every take stays intact</h3>
            <p>Restore earlier prompt revisions without overwriting your current draft.</p>
          </div>
        </article>

        <article className="mb-card mb-video">
          <div className="mb-head">
            <span className="mb-eyebrow mono">
              <Film size={14} aria-hidden="true" />
              1 GB Local Video
            </span>
            <span className="mb-badge mono">IndexedDB Blob</span>
          </div>
          <div className="mb-visual mb-wave" aria-hidden="true">
            {WAVE_BARS.map((height, index) => (
              <span
                key={index}
                style={{ '--bar-h': `${height}%`, '--bar-i': index } as CSSProperties}
              />
            ))}
          </div>
          <div className="mb-copy">
            <h3>MP4 &amp; WebM clips</h3>
            <p>Decode once for poster frames and download the original lossless file.</p>
          </div>
        </article>

        <article className="mb-card mb-agent">
          <div className="mb-head">
            <span className="mb-eyebrow mono">
              <Bot size={14} aria-hidden="true" />
              WebMCP Agent Bridge
            </span>
          </div>
          <div className="mb-visual mb-agent-panel">
            <div className="mb-status-row">
              <span className="mb-dot" aria-hidden="true" />
              <span className="mono">12 tools · Review mode</span>
            </div>
            {onOpenAgent ? (
              <button type="button" className="mb-ghost-btn" onClick={onOpenAgent}>
                Inspect agent console
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>
            ) : (
              <span className="mb-hint mono">Every edit waits for approval</span>
            )}
          </div>
          <div className="mb-copy">
            <h3>Permissioned local bridge</h3>
            <p>Switch between Off, Read-only, Review, Co-pilot, and Full access anytime.</p>
          </div>
        </article>

        <article className="mb-card mb-offline">
          <div className="mb-head">
            <span className="mb-eyebrow mono">
              <WifiOff size={14} aria-hidden="true" />
              Offline-First PWA
            </span>
            <span className="mb-badge mono">No cloud · Local storage</span>
          </div>
          <div className="mb-visual mb-rings" aria-hidden="true">
            <span className="mb-ring mb-ring-3" />
            <span className="mb-ring mb-ring-2" />
            <span className="mb-ring mb-ring-1" />
            <span className="mb-core" />
          </div>
          <div className="mb-copy">
            <h3>Built for disconnected work</h3>
            <p>Service worker caching and browser storage keep your library ready offline.</p>
          </div>
        </article>

        <article className="mb-card mb-markdown">
          <div className="mb-head">
            <span className="mb-eyebrow mono">
              <FileCode2 size={14} aria-hidden="true" />
              Markdown Context Packs
            </span>
          </div>
          <pre className="mb-visual mb-code mono" aria-hidden="true">
            <code>
              <span className="mb-tok-h"># Ridge Film</span>
              {'\n'}
              <span className="mb-tok-b">- Prompt v3</span>
              {'\n'}
              <span className="mb-tok-m">- Palette notes</span>
            </code>
          </pre>
          <div className="mb-copy">
            <h3>Portable context export</h3>
            <p>Bundle filtered results or ordered collections as clean Markdown files.</p>
          </div>
        </article>

        <article className="mb-card mb-span-2 mb-search">
          <div className="mb-head">
            <span className="mb-eyebrow mono">Instant Command Search</span>
          </div>
          <div className="mb-visual mb-search-row">
            <div className="mb-keys" aria-hidden="true">
              <kbd className="mb-key mono">Ctrl</kbd>
              <span className="mb-plus mono">+</span>
              <kbd className="mb-key mb-key-k mono">K</kbd>
            </div>
            <button type="button" className="mb-cta" onClick={onOpenWorkspace}>
              Launch workspace
              <ArrowUpRight size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="mb-copy">
            <h3>Find any prompt, note, or clip immediately</h3>
            <p>Filter by project, type, tag, or full-text search without leaving the keyboard.</p>
          </div>
        </article>
      </div>
    </div>
  )
}

export interface ShowreelDockItem {
  id: string
  label: string
  icon: ReactNode
  accent?: boolean
  ariaLabel?: string
}

export interface ShowreelDockProps {
  items: ShowreelDockItem[]
  onSelect: (id: string) => void
  activeId?: string
  className?: string
  label?: string
}

export function ShowreelDock({
  items,
  onSelect,
  activeId,
  className,
  label = 'Quick navigation',
}: ShowreelDockProps) {
  const navRef = useRef<HTMLElement | null>(null)
  const classes = className ? `sd ${className}` : 'sd'

  useGSAP(
    (_, contextSafe) => {
      const nav = navRef.current
      if (!nav || !contextSafe) return

      const buttons = Array.from(nav.querySelectorAll<HTMLButtonElement>('.sd-btn'))
      if (!buttons.length) return

      const mm = gsap.matchMedia()
      mm.add(POINTER_MOTION_OK, () => {
        const scales = buttons.map((btn) =>
          gsap.quickTo(btn, 'scale', { duration: 0.22, ease: 'power3.out' }),
        )
        const lifts = buttons.map((btn) =>
          gsap.quickTo(btn, 'y', { duration: 0.22, ease: 'power3.out' }),
        )

        const reset = contextSafe(() => {
          for (let i = 0; i < buttons.length; i++) {
            scales[i](1)
            lifts[i](0)
          }
        })

        const onMove = contextSafe((event: PointerEvent) => {
          const centers = buttons.map((btn) => {
            const rect = btn.getBoundingClientRect()
            return rect.left + rect.width * 0.5
          })
          const radius = 128

          for (let i = 0; i < buttons.length; i++) {
            const dist = Math.abs(event.clientX - centers[i])
            const t = dist < radius ? Math.cos((dist / radius) * (Math.PI / 2)) : 0
            scales[i](1 + t * 0.28)
            lifts[i](-t * 8)
          }
        })

        nav.addEventListener('pointermove', onMove, { passive: true })
        nav.addEventListener('pointerleave', reset)

        return () => {
          nav.removeEventListener('pointermove', onMove)
          nav.removeEventListener('pointerleave', reset)
          gsap.set(buttons, { clearProps: 'transform' })
        }
      })

      return () => mm.revert()
    },
    { scope: navRef, dependencies: [items.length], revertOnUpdate: true },
  )

  return (
    <nav ref={navRef} className={classes} aria-label={label}>
      <div className="sd-tray">
        {items.map((item) => {
          const isActive = activeId === item.id
          const btnClass = item.accent ? 'sd-btn is-accent' : isActive ? 'sd-btn is-active' : 'sd-btn'
          return (
            <button
              key={item.id}
              type="button"
              className={btnClass}
              aria-label={item.ariaLabel ?? `Jump to ${item.label}`}
              aria-current={isActive ? 'true' : undefined}
              onClick={() => onSelect(item.id)}
            >
              <span className="sd-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="sd-tip" aria-hidden="true">
                {item.label}
              </span>
              {isActive && <span className="sd-active-dot" aria-hidden="true" />}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
