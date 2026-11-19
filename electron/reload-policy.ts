type KeyInput = Pick<Electron.Input, 'type' | 'key' | 'code' | 'meta' | 'control' | 'shift'>;
export function isReloadNavigation(targetUrl: string, currentUrl: string): boolean {
    if (!currentUrl) return false; // Initial load must always succeed.
    try {
        return new URL(targetUrl).href === new URL(currentUrl).href;
    } catch {
        return false;
    }
}

/** Electron only: block reload even if a menu or DevTools shortcut maps to the same key. */
export function isReloadShortcut(input: KeyInput): boolean {
    if (input.type !== 'keyDown') return false;
    if (input.code === 'F5' || input.key === 'F5') return true;
    return (input.meta || input.control) && (input.code === 'KeyR' || input.key.toLowerCase() === 'r');
}
