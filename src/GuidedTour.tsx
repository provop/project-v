import { useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight, Check, Compass } from 'lucide-react'
import './GuidedTour.css'

import { tourSteps } from './tour'

interface GuidedTourProps {
  index: number
  hasProjects: boolean
  editing: boolean
  navigationOpen: boolean
  formOpen: boolean
  onStep: (index: number) => void
  onDismiss: () => void
}

export default function GuidedTour({
  index,
  hasProjects,
  editing,
  navigationOpen,
  formOpen,
  onStep,
  onDismiss,
}: GuidedTourProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const step = tourSteps[index]
  const last = index === tourSteps.length - 1

  useEffect(() => {
    const selectors = step.navigation ? [...step.targets, '[data-tour="navigation"]'] : step.targets
    const target = selectors
      .map((selector) => document.querySelector<HTMLElement>(selector))
      .find((element) => element && element.getClientRects().length > 0)

    target?.setAttribute('data-tour-highlight', '')
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return () => target?.removeAttribute('data-tour-highlight')
  }, [step, hasProjects, editing, navigationOpen, formOpen])

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [step])

  return (
    <section
      className="guided-tour"
      role="dialog"
      aria-label="Guided tour"
      aria-describedby="tour-description"
    >
      <div className="tour-meta">
        <span>
          <Compass size={16} aria-hidden="true" /> Guided tour
        </span>
        <span>
          {index + 1} of {tourSteps.length}
        </span>
      </div>
      <div className="tour-progress" aria-hidden="true">
        {tourSteps.map((entry, i) => (
          <span key={entry.title} className={i <= index ? 'complete' : ''} />
        ))}
      </div>
      <h2 key={index} ref={heading} tabIndex={-1}>
        {step.title}
      </h2>
      <p id="tour-description">{step.description}</p>
      <div className="tour-actions">
        <button type="button" className="tour-skip" onClick={onDismiss}>
          Skip tour
        </button>
        <div className="tour-step-buttons">
          <button type="button" disabled={index === 0} onClick={() => onStep(index - 1)}>
            <ArrowLeft size={15} aria-hidden="true" /> Back
          </button>
          <button type="button" className="primary" onClick={last ? onDismiss : () => onStep(index + 1)}>
            {last ? 'Finish tour' : 'Next'}
            {last ? <Check size={15} aria-hidden="true" /> : <ArrowRight size={15} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </section>
  )
}
