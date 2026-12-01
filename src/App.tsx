import { useEffect, useState } from 'react';
import { Overlay } from './ui/Overlay';
import { AdminPanel } from './ui/AdminPanel';

function route() {
  return location.hash.startsWith('#/admin') ? 'admin' : 'overlay';
}

export function App() {
  const [r, setR] = useState(route());
  useEffect(() => {
    const h = () => setR(route());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return r === 'admin' ? <AdminPanel /> : <Overlay />;
}
