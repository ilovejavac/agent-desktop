export { stringify as encode, parse as decode } from 'devalue';

type Delivery = { kind: 'message'; key: number; payload: string };
type Close = { kind: 'close'; key: number };

export type ToPool = Delivery | Close | { kind: 'connect'; key: number; group: string } | { kind: 'shutdown' };
export type FromPool = Delivery | Close | { kind: 'ready' };
