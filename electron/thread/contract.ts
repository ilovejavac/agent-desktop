/** Opt-in marker. Import using ~/electron/thread/contract.ts; export default thread({...}). */
export function thread<T extends Record<string, (...args: any[]) => unknown>>(handlers: T): T {
    return handlers;
}

declare const payloads: unique symbol;
export interface DirectDeclaration<P> { readonly [payloads]: P }
export type DirectPayloads<T> = T extends DirectDeclaration<infer P> ? P : never;
/** Type-only payload contract with an explicit, statically scanned runtime marker. */
export function defineThreadEvents<P extends Record<string, unknown>>(): DirectDeclaration<P> {
    return {} as DirectDeclaration<P>;
}
