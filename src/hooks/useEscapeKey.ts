import { useEffect } from 'react';

/**
 * Bind the Escape key to a handler while `enabled` is true.
 * Useful for dismissing modals, drawers, popovers without forcing
 * users to find the close button.
 *
 * @param handler  Called when the user presses Escape.
 * @param enabled  When false, the listener is detached. Default true.
 */
export function useEscapeKey(handler: () => void, enabled: boolean = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.stopPropagation();
        handler();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handler, enabled]);
}

export default useEscapeKey;
