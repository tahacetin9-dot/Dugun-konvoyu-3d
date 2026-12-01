import { Component, useEffect, useState, type ReactNode } from 'react';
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
  return <Boundary>{r === 'admin' ? <AdminPanel /> : <Overlay />}</Boundary>;
}

class Boundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: String((e as Error)?.message ?? e) }; }
  componentDidCatch(e: unknown) { (window as unknown as { __showError?: (m: string) => void }).__showError?.('React: ' + String((e as Error)?.stack ?? e)); }
  render() {
    if (this.state.err) return <div style={{ padding: 24, color: '#fff' }}>Bir hata oluştu: {this.state.err}<br /><button onClick={() => location.reload()}>Yenile</button></div>;
    return this.props.children;
  }
}
