import { useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Compass,
  Copy,
  GitBranch,
  Images,
  Sparkles,
} from 'lucide-react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import Mark from './Mark'
import ThemeToggle from './ThemeToggle'
import { Magnetic, TiltCard } from './motion'
import { MagicBento, MagnetLines, ScrollVelocity, ShowreelDock, TextPressure } from './ShowreelBits'
import type { ShowreelDockItem } from './ShowreelBits'
import './Opening.css'

gsap.registerPlugin(ScrollTrigger, useGSAP)

const chapters = ['Overview', 'Library', 'Workflow', 'Features'] as const
const marqueeRows = [
  'PROMPTS · STORYBOARDS · 1 GB VIDEO · WEBMCP AGENTS ·',
  'VERSION HISTORY · OFFLINE-FIRST · MARKDOWN PACKS · ZERO CLOUD ·',
]
const dockItems: ShowreelDockItem[] = [
  { id: 'overview', label: 'Overview', ariaLabel: 'Jump to Overview', icon: <Compass size={18} /> },
  { id: 'library', label: 'Library', ariaLabel: 'Jump to Library', icon: <Images size={18} /> },
  { id: 'workflow', label: 'Workflow', ariaLabel: 'Jump to Workflow', icon: <GitBranch size={18} /> },
  { id: 'features', label: 'Features', ariaLabel: 'Jump to Features', icon: <Sparkles size={18} /> },
  { id: 'open', label: 'Open', ariaLabel: 'Launch studio', accent: true, icon: <ArrowUpRight size={18} /> },
]
const studies = ['Night tide', 'Still life', 'Last light', 'Open sky', 'In motion']
const takes = [
  'A hiker standing on a volcanic ridge at sunset.',
  'A lone hiker in a red parka above a sea of mist. Layer distant ridges in amber light.',
  'Frame a lone hiker against a burnt-orange sky. Let the mist catch the last light. Wide lens, deep shadows, fine film grain.',
]

function PrintShelf() {
  const [selected, setSelected] = useState(2)
  const origin = useRef<number | null>(null)
  const step = (distance: number) =>
    setSelected((index) => (index + distance + studies.length) % studies.length)

  return (
    <section
      className="showcase"
      aria-label="Reference examples"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          step(event.key === 'ArrowRight' ? 1 : -1)
        }
      }}
    >
      <div className="showcase-title">
        <h2>One creative library.</h2>
        <p>Save the prompt alongside the images, clips and notes that inspired it.</p>
      </div>
      <div
        className="shelf"
        aria-hidden="true"
        onPointerDown={(e) => {
          origin.current = e.clientX
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (origin.current === null) return
          const travel = Math.min(180, Math.abs(e.clientX - origin.current) * 0.7)
          e.currentTarget.style.translate = Math.sign(e.clientX - origin.current) * travel + 'px'
        }}
        onPointerCancel={(e) => {
          origin.current = null
          e.currentTarget.style.translate = ''
        }}
        onPointerUp={(e) => {
          e.currentTarget.style.translate = ''
          if (origin.current === null) return
          const dx = e.clientX - origin.current
          origin.current = null
          if (Math.abs(dx) > 24) step(dx < 0 ? 1 : -1)
          else {
            const print = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.print')
            if (print) setSelected(Number(print.dataset.index))
          }
        }}
      >
        {studies.map((name, index) => {
          const offset = ((index - selected + 7) % 5) - 2
          return (
            <div
              key={name}
              data-index={index}
              className={'print photo-' + index}
              style={{ '--i': offset, '--distance': Math.abs(offset) } as CSSProperties}
            />
          )
        })}
      </div>
      <div className="print-controls">
        <Magnetic>
          <button aria-label="Previous reference" onClick={() => step(-1)}>
            <ArrowLeft />
          </button>
        </Magnetic>
        <div aria-live="polite" key={selected}>
          <span className="mono">0{selected + 1} / 05</span>
          {studies[selected]}
        </div>
        <Magnetic>
          <button aria-label="Next reference" onClick={() => step(1)}>
            <ArrowRight />
          </button>
        </Magnetic>
      </div>
    </section>
  )
}

function VersionStudy({ enter }: { enter: () => void }) {
  const [take, setTake] = useState(2)
  const [copy, setCopy] = useState('')
  return (
    <section className="workflow">
      <TiltCard className="proof" maxTilt={9}>
        <div className="proof-image" role="img" aria-label="An explorer at sunset" />
        <div className="proof-copy">
          <div className="proof-tools">
            <span>Sample prompt</span>
            <button
              aria-label="Copy example prompt"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(takes[take])
                  setCopy('Copied')
                } catch {
                  setCopy('Select text to copy')
                }
              }}
            >
              {copy || 'Copy'}
              {copy === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <p aria-live="polite" key={take}>
            {takes[take]}
          </p>
          <div className="take-controls" role="group" aria-label="Example versions">
            {takes.map((text, index) => (
              <button
                key={text}
                aria-pressed={take === index}
                onClick={() => {
                  setTake(index)
                  setCopy('')
                }}
              >
                Version {index + 1}
              </button>
            ))}
          </div>
        </div>
      </TiltCard>
      <div className="workflow-story">
        <h2>
          Keep every <br />
          take.
        </h2>
        <p>
          Revisit earlier prompts without losing the latest edit. Gather your favorites in a collection
          and export them as a Markdown context pack.
        </p>
        <p>Everything stays in this browser, even when you work offline.</p>
        <Magnetic>
          <button className="enter" onClick={enter}>
            Start creating <ArrowUpRight size={19} />
          </button>
        </Magnetic>
      </div>
    </section>
  )
}

export default function Introduction({ enter }: { enter: () => void }) {
  const intro = useRef<HTMLDivElement>(null)
  const lenis = useRef<Lenis | null>(null)
  const [chapter, setChapter] = useState(0)

  function jump(index: number) {
    const root = intro.current!
    const stage = root.querySelector<HTMLElement>('.projection')!
    const film = root.querySelector<HTMLElement>('.cinema')!
    const features = root.querySelector<HTMLElement>('.showreel-band')!
    const y = [
      0,
      film.offsetHeight - stage.querySelector<HTMLElement>('.showcase')!.offsetHeight,
      film.offsetHeight,
      features.offsetTop,
    ][index]
    if (lenis.current) lenis.current.scrollTo(y, { duration: 1.4, easing: gsap.parseEase('sine.inOut') })
    else window.scrollTo(0, y)
  }

  function handleDockSelect(id: string) {
    if (id === 'open') {
      enter()
      return
    }
    const index = ['overview', 'library', 'workflow', 'features'].indexOf(id)
    if (index >= 0) jump(index)
  }

  useGSAP(
    () => {
      const root = intro.current!
      const film = root.querySelector<HTMLElement>('.cinema')!
      const stage = root.querySelector<HTMLElement>('.projection')!
      const shelf = root.querySelector<HTMLElement>('.showcase')!
      const scene = root.querySelector<HTMLElement>('.title-scene')!
      const features = root.querySelector<HTMLElement>('.showreel-band')!
      const mm = gsap.matchMedia()

      const updateChapter = () => {
        const y = window.scrollY + shelf.offsetHeight * 0.45
        setChapter(
          y >= features.offsetTop
            ? 3
            : y >= film.offsetHeight
              ? 2
              : y >= film.offsetHeight - shelf.offsetHeight
                ? 1
                : 0,
        )
      }
      window.addEventListener('scroll', updateChapter, { passive: true })
      updateChapter()
      mm.add(
        '(prefers-reduced-motion: no-preference)',
        () => {
          let active = true
          const smooth = new Lenis({
            autoRaf: false,
            duration: 1.06,
            respectReducedMotion: true,
            prevent: (el) => el.closest('.studio') !== null,
          })
          lenis.current = smooth
          const tick = (time: number) => smooth.raf(time * 1000)
          const off = smooth.on('scroll', () => {
            ScrollTrigger.update()
            updateChapter()
          })
          gsap.ticker.add(tick)
          gsap.ticker.lagSmoothing(0)
          document.fonts?.ready.then(() => {
            if (active) ScrollTrigger.refresh()
          })

          gsap.from('.hero-pill', {
            y: 14,
            autoAlpha: 0,
            duration: 0.72,
            ease: 'power3.out',
            clearProps: 'transform,opacity,visibility',
          })
          gsap.from('.ridge img', {
            scale: 1.1,
            duration: 1.6,
            ease: 'power3.out',
            clearProps: 'transform',
          })
          gsap.to('.intro-progress', {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: root,
              start: 'top top',
              end: 'bottom bottom',
              scrub: true,
            },
          })
          const aperture = () => {
            const print = root.querySelector<HTMLElement>('.print')!
            return (
              'inset(' +
              (stage.clientHeight - print.offsetHeight) / 2 +
              'px ' +
              (stage.clientWidth - print.offsetWidth) / 2 +
              'px round 5px)'
            )
          }
          // Both layers must already be hidden when the landscape first uncovers them.
          gsap.set('.showcase-title, .print-controls', { autoAlpha: 0, y: 35 })
          const pullback = gsap.timeline({
            defaults: { ease: 'none' },
            scrollTrigger: {
              trigger: film,
              start: 'top top',
              end: 'bottom bottom',
              scrub: true,
              invalidateOnRefresh: true,
              onUpdate: (self) => {
                shelf.inert = self.progress < 0.78
                scene.inert = self.progress > 0.32
              },
            },
          })
          shelf.inert = true
          pullback
            .to('.title-motion', { yPercent: -26, scale: 1.1, autoAlpha: 0, duration: 0.34 }, 0)
            .to('.cinema-footer', { y: 35, autoAlpha: 0, duration: 0.21 }, 0)
            .fromTo('.rule', { '--rule-progress': 0.25 }, { '--rule-progress': 1, duration: 0.21 }, 0)
            .to('.ridge', { clipPath: aperture, duration: 0.72, ease: 'power2.inOut' }, 0.03)
            .to(
              '.landscape',
              {
                scale: () => root.querySelector<HTMLElement>('.print')!.offsetHeight / stage.clientHeight,
                duration: 0.69,
                ease: 'power2.inOut',
              },
              0.06,
            )
            .from('.shelf', { scale: 0.45, duration: 0.56, ease: 'power3.out' }, 0.34)
            .to(
              '.showcase-title, .print-controls',
              { autoAlpha: 1, y: 0, duration: 0.25, stagger: 0.06 },
              0.56,
            )
            .to('.ridge', { autoAlpha: 0, duration: 0.09 }, 0.74)
            .to({}, { duration: 0.13 })
          gsap.from('.proof', {
            yPercent: 12,
            rotation: -6,
            scrollTrigger: {
              trigger: '.workflow',
              start: 'top bottom',
              end: 'center center',
              scrub: true,
            },
          })
          gsap.from('.workflow-story > *', {
            y: 38,
            autoAlpha: 0,
            stagger: 0.08,
            duration: 0.7,
            ease: 'power3.out',
            scrollTrigger: { trigger: '.workflow', start: 'top 72%' },
          })
          gsap.from('.showreel-header > *', {
            y: 26,
            autoAlpha: 0,
            stagger: 0.08,
            duration: 0.68,
            ease: 'power3.out',
            clearProps: 'transform,opacity,visibility',
            scrollTrigger: { trigger: '.showreel-showcase', start: 'top 80%', once: true },
          })
          return () => {
            active = false
            shelf.inert = scene.inert = false
            gsap.ticker.lagSmoothing(500, 33)
            gsap.ticker.remove(tick)
            off()
            smooth.destroy()
            lenis.current = null
          }
        },
        root,
      )
      return () => {
        mm.revert()
        window.removeEventListener('scroll', updateChapter)
      }
    },
    { scope: intro },
  )

  return (
    <div className="introduction" ref={intro}>
      <header className={'intro-head' + (chapter === 2 ? ' light' : '')}>
        <Mark />
        <div className="intro-head-actions">
          <Magnetic>
            <button className="enter" onClick={enter}>
              Open workspace <ArrowUpRight size={19} />
            </button>
          </Magnetic>
          <ThemeToggle />
        </div>
        <nav aria-label="Introduction">
          {chapters.map((label, i) => (
            <button
              key={label}
              onClick={() => jump(i)}
              aria-current={chapter === i ? 'step' : undefined}
            >
              {label}
            </button>
          ))}
        </nav>
        <span className="intro-progress" aria-hidden="true" />
      </header>
      <section className="cinema" aria-label="Project V introduction">
        <div className="projection">
          <div className="title-scene">
            <div className="ridge">
              <div className="landscape">
                <img src="/ridge.webp" alt="" fetchPriority="high" width="1672" height="941" />
              </div>
            </div>
            <div className="title-block">
              <div className="title-motion">
                <span className="hero-pill mono">LOCAL-FIRST · WEBMCP · 1 GB VIDEO</span>
                <h1 aria-label="Project V">
                  <TextPressure text="Project V" />
                </h1>
              </div>
            </div>
            <div className="cinema-footer">
              <p>A private workspace for your prompts, notes and visual references.</p>
              <button className="explore" onClick={() => jump(1)}>
                <ArrowDown size={19} />
                Scroll to explore
              </button>
              <div className="chapters">
                <span className="mono">{`0${chapter + 1}`}</span>
                <span className="rule" aria-hidden="true" />
                <span className="mono">{`0${chapters.length}`}</span>
                <Magnetic>
                  <button aria-label="Next chapter" onClick={() => jump(1)}>
                    <ArrowRight size={20} />
                  </button>
                </Magnetic>
              </div>
            </div>
          </div>
          <PrintShelf />
        </div>
      </section>
      <VersionStudy enter={enter} />
      <div className="showreel-band">
        <ScrollVelocity rows={marqueeRows} />
        <section className="showreel-showcase" aria-labelledby="showreel-heading">
          <MagnetLines />
          <div className="showreel-inner">
            <div className="showreel-header">
              <span className="showreel-kicker mono">THE FULL LAB</span>
              <h2 id="showreel-heading">Built like a film lab, not a cloud dashboard.</h2>
              <p>Every tool below runs locally in this browser — no accounts, no uploads, no lock-in.</p>
            </div>
            <MagicBento onOpenWorkspace={enter} />
          </div>
        </section>
      </div>
      <ShowreelDock
        className="intro-dock"
        items={dockItems}
        activeId={dockItems[chapter].id}
        onSelect={handleDockSelect}
      />
    </div>
  )
}
