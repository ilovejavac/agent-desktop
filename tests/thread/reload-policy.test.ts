import { expect, test } from 'bun:test';
import { isReloadNavigation, isReloadShortcut } from '../../electron/reload-policy.ts';

test('a reload is the current full URL; initial loading and other internal navigation remain allowed', () => {
    expect(isReloadNavigation('file:///app/index.html', '')).toBe(false);
    expect(isReloadNavigation('file:///app/index.html', 'file:///app/index.html')).toBe(true);
    expect(isReloadNavigation('http://localhost:1520/a', 'http://localhost:1520/b')).toBe(false);
    expect(isReloadNavigation('http://localhost:1520/a?t=2', 'http://localhost:1520/a?t=1')).toBe(false);
});

test('Electron blocks every refresh shortcut, but not ordinary typing or Cmd+Q', () => {
    for (const input of [
        { type: 'keyDown', key: 'r', code: 'KeyR', meta: true, control: false, shift: false },
        { type: 'keyDown', key: 'R', code: 'KeyR', meta: true, control: false, shift: true },
        { type: 'keyDown', key: 'r', code: 'KeyR', meta: false, control: true, shift: false },
        { type: 'keyDown', key: 'F5', code: 'F5', meta: false, control: false, shift: false },
        { type: 'keyDown', key: 'F5', code: 'F5', meta: false, control: true, shift: true },
    ])
        expect(isReloadShortcut(input)).toBe(true);
    for (const input of [
        { type: 'keyDown', key: 'r', code: 'KeyR', meta: false, control: false, shift: false },
        { type: 'keyDown', key: 'q', code: 'KeyQ', meta: true, control: false, shift: false },
        { type: 'keyUp', key: 'r', code: 'KeyR', meta: true, control: false, shift: false },
    ])
        expect(isReloadShortcut(input)).toBe(false);
});
