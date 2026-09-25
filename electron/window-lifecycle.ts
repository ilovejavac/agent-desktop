export function closeAction(platform: NodeJS.Platform, exiting: boolean): 'hide' | 'close' {
    return !exiting && (platform === 'win32' || platform === 'darwin') ? 'hide' : 'close';
}
