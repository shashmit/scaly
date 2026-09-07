import { useEffect, useState } from 'react';

/** Below this width the sidebar gives way to the phone shell (top bar + bottom tab bar). */
export const MOBILE_QUERY = '(max-width: 900px)';

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(MOBILE_QUERY).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

/**
 * A software keyboard takes at least a third of a phone screen, while iOS
 * Safari's toolbar collapsing on scroll only moves the visual viewport by
 * 60–80px. Anything under this threshold is browser chrome, not a keyboard.
 */
export const KEYBOARD_MIN_HEIGHT = 150;

export function isVirtualKeyboardOpen(baselineHeight: number, currentHeight: number): boolean {
  return baselineHeight - currentHeight >= KEYBOARD_MIN_HEIGHT;
}

type SheetHistory = {
  state: unknown;
  back: () => void;
};

/**
 * Keeps account-sheet actions ordered behind the synthetic history entry.
 * Android's Back gesture and in-sheet navigation therefore share one close
 * path, and a delayed `history.back()` can never undo the chosen destination.
 */
export function createHistorySheetController(close: () => void) {
  let afterClose: (() => void) | undefined;
  const complete = () => {
    close();
    const action = afterClose;
    afterClose = undefined;
    action?.();
  };
  return {
    dismiss(history: SheetHistory, action?: () => void) {
      afterClose = action;
      if ((history.state as { scalyMobileAccount?: boolean } | null)?.scalyMobileAccount) {
        history.back();
        return;
      }
      complete();
    },
    complete,
  };
}

/**
 * Whether the on-screen keyboard is probably up. A fixed bottom bar must hide
 * while it is: iOS Safari re-anchors fixed elements to the visual viewport and
 * floats them mid-screen, and Android Chrome (when the layout viewport
 * resizes) stacks the bar on top of the keyboard, eating what little space is
 * left. Both platforms shrink `visualViewport.height` when the keyboard opens,
 * so we compare against the tallest height seen since the last rotation.
 * Older engines without `visualViewport` fall back to watching focus.
 */
export function useVirtualKeyboardOpen(enabled: boolean): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setOpen(false);
      return;
    }
    const viewport = window.visualViewport;
    if (viewport) {
      let baseline = viewport.height;
      const onResize = () => {
        // The viewport grew: keyboard closed, or the device rotated. Re-baseline.
        if (viewport.height > baseline) baseline = viewport.height;
        setOpen(isVirtualKeyboardOpen(baseline, viewport.height));
      };
      const onOrientationChange = () => {
        baseline = 0;
      };
      viewport.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', onOrientationChange);
      return () => {
        viewport.removeEventListener('resize', onResize);
        window.removeEventListener('orientationchange', onOrientationChange);
      };
    }
    const onFocusIn = (event: FocusEvent) => setOpen(isTextEntry(event.target));
    const onFocusOut = () => setOpen(false);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, [enabled]);
  return open;
}

const TEXT_ENTRY_SELECTOR =
  'input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=range]):not([type=file]):not([type=color]), textarea, select, [contenteditable=""], [contenteditable="true"]';

function isTextEntry(target: EventTarget | null): boolean {
  return target instanceof Element && target.matches(TEXT_ENTRY_SELECTOR);
}

/**
 * Housekeeping shared by phone sheets: Escape closes, and the page behind stops
 * scrolling while one is open. (The backdrop also sets `touch-action: none`,
 * because iOS Safari ignores `overflow: hidden` on the body for touch scrolls.)
 */
export function useSheetDismissal(isOpen: boolean, close: () => void): void {
  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', closeOnEscape);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, close]);
}
