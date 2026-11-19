import { expect, test } from 'bun:test';
import { closeAction } from '../../electron/window-lifecycle.ts';

test('Windows/macOS hide on close; explicit quit and Linux close terminate', () => {
    expect(closeAction('win32', false)).toBe('hide');
    expect(closeAction('darwin', false)).toBe('hide');
    expect(closeAction('darwin', true)).toBe('close');
    expect(closeAction('linux', false)).toBe('close');
});
