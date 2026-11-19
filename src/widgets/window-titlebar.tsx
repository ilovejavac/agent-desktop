import { WindowTitlebarTarget } from './window-titlebar-slots.tsx';

export function WindowTitlebar() {
    const isMac = window.waliIpc?.platform === 'darwin';
    return (
        <header
            className="flex h-8 shrink-0 items-center bg-[#fafbfb] py-1 pr-2 [app-region:drag] [-webkit-app-region:drag]"
            style={
                isMac
                    ? undefined
                    : {
                          width: 'env(titlebar-area-width, calc(100% - 138px))',
                          marginLeft: 'env(titlebar-area-x, 0px)',
                      }
            }>
            <div className={`flex w-60 shrink-0 items-center justify-end pr-3 ${isMac ? 'pl-[84px]' : 'pl-3'}`}>
                <WindowTitlebarTarget
                    area="sidebar-tools"
                    className="flex min-w-0 items-center gap-2 [app-region:no-drag] [-webkit-app-region:no-drag]"
                />
            </div>
            <div className="flex min-w-0 flex-1 items-center px-3">
                <WindowTitlebarTarget area="page-header" className="min-w-0 flex-1" />
            </div>
        </header>
    );
}
