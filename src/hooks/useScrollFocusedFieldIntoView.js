import { useEffect } from 'react'

// Primer's <Dialog> does not account for the mobile virtual keyboard the way ModalSheet.jsx
// does (see that file's own comment on why it exists instead of <Dialog>): a focused field
// can end up hidden below the keyboard with nothing to scroll it back into view. Mirrors
// ModalSheet's own remediation (scroll the field into view once the keyboard has likely
// finished animating in) for the Dialogs that still use Primer's own component, without
// requiring every one of them to become a ModalSheet.
//
// Listens for both orderings a real keyboard can produce: focus happening first (tap an
// already-visible field, keyboard then appears) and the viewport shrinking while a field is
// already focused (keyboard opens from a prior tap, or the active element changes while the
// keyboard stays up) -- either can leave the focused field outside the visible area.
export function useScrollFocusedFieldIntoView(active = true) {
  useEffect(() => {
    if (!active) return undefined
    const scrollIntoView = (el) => el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    const onFocusIn = (event) => {
      if (event.target?.matches?.('textarea, input'))
        window.setTimeout(() => scrollIntoView(event.target), 250)
    }
    const onViewportResize = () => {
      const el = document.activeElement
      if (el?.matches?.('textarea, input')) window.setTimeout(() => scrollIntoView(el), 50)
    }
    const viewport = window.visualViewport
    document.addEventListener('focusin', onFocusIn)
    viewport?.addEventListener('resize', onViewportResize)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      viewport?.removeEventListener('resize', onViewportResize)
    }
  }, [active])
}
