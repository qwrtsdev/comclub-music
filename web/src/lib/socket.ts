import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  AckResult,
  AdminToServerEvents,
  GuestToServerEvents,
  QueueState,
  ServerToClientEvents,
} from '../../../server/types';

export type GuestSocket = Socket<ServerToClientEvents, GuestToServerEvents>;
export type AdminSocket = Socket<ServerToClientEvents, AdminToServerEvents>;

let guest: GuestSocket | null = null;
/** One shared connection for guests (namespace "/"). */
export function guestSocket(): GuestSocket {
  guest ??= io({ transports: ['websocket', 'polling'] });
  return guest;
}

export function adminSocket(token: string, role: 'admin' | 'player'): AdminSocket {
  return io('/admin', { auth: { token, role }, transports: ['websocket', 'polling'] });
}

/** Live queue + connection status from a socket. Reconnects by itself. */
export function useQueue(socket: Socket<ServerToClientEvents> | null) {
  const [state, setState] = useState<QueueState | null>(null);
  const [online, setOnline] = useState(socket?.connected ?? false);

  useEffect(() => {
    if (!socket) return;
    const onState = (s: QueueState) => setState(s);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    socket.on('state', onState);
    socket.on('connect', on);
    socket.on('disconnect', off);
    setOnline(socket.connected);
    return () => {
      socket.off('state', onState);
      socket.off('connect', on);
      socket.off('disconnect', off);
    };
  }, [socket]);

  return { state, online };
}

/** Send an event and wait for the server's answer (5 s timeout). */
export async function call<T = undefined>(
  socket: Socket,
  event: string,
  payload: unknown = {},
): Promise<AckResult<T>> {
  try {
    return (await socket.timeout(5000).emitWithAck(event, payload)) as AckResult<T>;
  } catch {
    return { ok: false, error: 'timeout', message: 'เซิร์ฟเวอร์ไม่ตอบ ลองใหม่อีกครั้ง' };
  }
}

type Payload<E extends keyof ServerToClientEvents> = Parameters<ServerToClientEvents[E]>[0];

/** Latest value of one server event (progress, stats, history). */
export function useServerEvent<E extends keyof ServerToClientEvents, I extends Payload<E> | null = Payload<E>>(
  socket: Socket<ServerToClientEvents> | null,
  event: E,
  initial: I,
): Payload<E> | I {
  const [value, setValue] = useState<Payload<E> | I>(initial);
  useEffect(() => {
    if (!socket) return;
    const handler = ((v: Payload<E>) => setValue(v)) as ServerToClientEvents[E];
    // socket.io's typed on/off overloads don't narrow well through generics
    (socket as Socket).on(event, handler as never);
    return () => {
      (socket as Socket).off(event, handler as never);
    };
  }, [socket, event]);
  return value;
}
