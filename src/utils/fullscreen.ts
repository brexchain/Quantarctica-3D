type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type OrientationLockable = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
  unlock?: () => void;
};

export function isNativeFullscreen(): boolean {
  const doc = document as FullscreenDoc;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function isCompactLandscape(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth > window.innerHeight && window.innerHeight <= 540;
}

export function isCompactViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || window.innerHeight <= 540;
}

export async function requestAppFullscreen(lockLandscape = false): Promise<boolean> {
  const el = document.documentElement as FullscreenEl;
  let entered = isNativeFullscreen();

  if (!entered) {
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        entered = true;
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        entered = true;
      }
    } catch {
      // Blocked in sandboxed iframes or iOS Safari; caller still activates CSS wide mode.
      entered = false;
    }
  }

  if (lockLandscape) {
    try {
      const ori = screen.orientation as OrientationLockable | undefined;
      if (ori?.lock) {
        await ori.lock('landscape');
      }
    } catch {
      // Orientation lock is only supported on some mobile browsers while fullscreen.
    }
  }

  return entered;
}

export async function exitAppFullscreen(): Promise<void> {
  try {
    const ori = screen.orientation as OrientationLockable | undefined;
    ori?.unlock?.();
  } catch {
    // Ignore unsupported unlock.
  }

  const doc = document as FullscreenDoc;
  if (!isNativeFullscreen()) return;

  try {
    if (doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit errors.
  }
}
