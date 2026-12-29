import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Moon, Sun } from 'lucide-react'
import './ThemeToggle.css'

const storageKey = 'project-v-theme-v1'
const themeEvent = 'project-v-theme'

type Theme = 'light' | 'dark'

function readTheme(): Theme {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

function applyTheme(next: Theme) {
  document.documentElement.dataset.theme = next
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', next === 'dark' ? '#12110f' : '#f7f5ef')
  try {
    localStorage.setItem(storageKey, next)
  } catch {
    // Storage may be unavailable in restricted browser contexts.
  }
  window.dispatchEvent(new Event(themeEvent))
}

export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>(readTheme)

  useEffect(() => {
    const sync = () => setTheme(readTheme())
    window.addEventListener(themeEvent, sync)
    return () => window.removeEventListener(themeEvent, sync)
  }, [])

  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!document.startViewTransition || reduce) {
      applyTheme(next)
      return
    }

    const rect = event.currentTarget.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    )

    const root = document.documentElement
    root.classList.add('theme-transition')
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        applyTheme(next)
      })
    })

    transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 560,
            easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        )
      })
      .catch(() => {
        // Transition may be skipped if another navigation cancels it.
      })

    transition.finished.finally(() => {
      root.classList.remove('theme-transition')
    })
  }

  const dark = theme === 'dark'
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'

  return (
    <button
      type="button"
      className={'theme-toggle' + (className ? ' ' + className : '')}
      aria-label={label}
      aria-pressed={dark}
      title={label}
      onClick={toggle}
    >
      <span className="theme-toggle-icons" aria-hidden="true">
        <Sun className="theme-icon-sun" size={18} />
        <Moon className="theme-icon-moon" size={18} />
      </span>
    </button>
  )
}
