import { useCallback, useEffect, useState } from 'react';
import { adminSocket, type AdminSocket } from './socket';

const TOKEN_KEY = 'ypq_admin_token';
type Status = 'checking' | 'logged-out' | 'logged-in';

/** Admin login state + an authenticated live connection. Used by /admin and /player. */
export function useAdmin(role: 'admin' | 'player' = 'admin') {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? '');
  const [status, setStatus] = useState<Status>(token ? 'checking' : 'logged-out');
  const [socket, setSocket] = useState<AdminSocket | null>(null);

  const logout = useCallback(async () => {
    const t = localStorage.getItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    setToken('');
    if (t) await fetch('/api/logout', { method: 'POST', headers: { Authorization: `Bearer ${t}` } }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!token) {
      setStatus('logged-out');
      setSocket(null);
      return;
    }
    setStatus('checking');
    const s = adminSocket(token, role);
    s.on('connect', () => setStatus('logged-in'));
    s.on('connect_error', (err) => {
      if (err.message === 'unauthorized') {
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
      }
    });
    setSocket(s);
    return () => {
      s.close();
    };
  }, [token, role]);

  const login = useCallback(async (password: string): Promise<string | null> => {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    if (!res) return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้';
    const data = (await res.json().catch(() => ({}))) as { token?: string; message?: string };
    if (!res.ok || !data.token) return data.message ?? 'เข้าสู่ระบบไม่สำเร็จ';
    localStorage.setItem(TOKEN_KEY, data.token);
    setToken(data.token);
    return null;
  }, []);

  return { status, socket, login, logout };
}
