import type { ConnectionState, LiveEvent } from '../../shared/types';

/** Herhangi bir canlı etkinlik kaynağı bu arayüzü uygular. */
export interface LiveAdapter {
  readonly name: string;
  connect(username: string): Promise<void>;
  disconnect(): Promise<void>;
  onEvent(cb: (e: LiveEvent) => void): void;
  onState(cb: (state: ConnectionState, message: string) => void): void;
  /** Teşhis: kaynaktan gelen ham mesaj sayısı */
  onRaw?(cb: (kind: 'frame' | string) => void): void;
}
