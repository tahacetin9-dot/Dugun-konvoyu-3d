// Dikey 9:16 yayın ekranı: 3D konvoy + HUD.
// ?obs=1 parametresi yardımcı düğmeleri gizler (OBS / TikTok LIVE Studio tarayıcı kaynağı için).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Game, giftIcon, type Banner, type HudState } from '../game/Game';
import { EventBus, type BusMode } from '../net/EventBus';
import { DEFAULT_CONFIG, type GameConfig, type ServerStatus } from '../../shared/types';
import { randomEvent } from '../../shared/simulator';

export function Overlay() {
  const host = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [mode, setMode] = useState<BusMode>('connecting');
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [config, setConfig] = useState<GameConfig>(DEFAULT_CONFIG);
  const [audioOn, setAudioOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const obs = useMemo(() => new URLSearchParams(location.search).has('obs') || location.hash.includes('obs'), []);

  useEffect(() => {
    if (!host.current) return;
    let game: Game;
    try {
      game = new Game(host.current);
    } catch (e) {
      setError('3D başlatılamadı: WebGL desteklenmiyor olabilir. ' + String(e));
      (window as unknown as { __showError?: (m: string) => void }).__showError?.('Game: ' + String((e as Error)?.stack ?? e));
      return;
    }
    gameRef.current = game;
    (window as unknown as { __game: Game }).__game = game;
    game.onHud = setHud;
    let bannerTimer = 0;
    game.onBanner = (b) => {
      setBanner(b);
      clearTimeout(bannerTimer);
      bannerTimer = window.setTimeout(() => setBanner(null), b.level >= 2 ? 5200 : 3600);
    };
    const bus = new EventBus('overlay');
    let lastStatus = 0;
    game.onStatus = (s) => {
      const now = performance.now();
      if (now - lastStatus < 1000) return;
      lastStatus = now;
      bus.send({ t: 'overlayStatus', status: s });
    };
    bus.onMode(setMode);
    bus.on((m) => {
      switch (m.t) {
        case 'config': game.setConfig(m.config); setConfig(m.config); break;
        case 'event': game.handleEvent(m.event); break;
        case 'command': game.command(m.command); break;
        case 'status': setServer(m.status); break;
      }
    });
    game.setConfig(bus.config);
    setConfig(bus.config);

    // çevrimdışı otomatik demo (sunucu yokken)
    const demo = window.setInterval(() => {
      if (bus.mode !== 'offline' || !gameRef.current?.config.autoDemo) return;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) game.handleEvent(randomEvent());
    }, 900);

    // iOS: ilk dokunuşta sesi aç; OBS gibi ortamlarda otomatik açılabilir
    game.unlockAudio();
    const unlock = () => { game.unlockAudio(); setTimeout(() => setAudioOn(game.audioUnlocked), 100); };
    window.addEventListener('pointerdown', unlock);
    const t = setTimeout(() => setAudioOn(game.audioUnlocked), 600);

    return () => {
      clearInterval(demo); clearTimeout(t); clearTimeout(bannerTimer);
      window.removeEventListener('pointerdown', unlock);
      bus.close();
      game.dispose();
      gameRef.current = null;
    };
  }, []);

  const tiktokState = server?.tiktok.state;
  const connLabel = mode === 'online'
    ? tiktokState === 'connected' ? `TikTok: @${server?.tiktok.username}` : 'Simülasyon (TikTok bağlı değil)'
    : mode === 'offline' ? 'Çevrimdışı simülasyon' : 'Bağlanıyor…';

  return (
    <div className="stage">
      <div className="frame">
        <div className="canvas-host" ref={host} />
        {error && <div className="fatal">{error}</div>}
        <div className="hud">
          <header className="hud-top">
            <div className="title-row">
              <span className="live-pill"><i />CANLI</span>
              <h1>{config.title}</h1>
            </div>
            <div className="stats">
              <div className="stat"><span>🚗</span><b>{hud?.carCount ?? 0}</b><small>/{hud?.maxCars ?? config.maxCars} araç</small></div>
              <div className="stat"><span>❤️</span><b>{formatNum(hud?.totalLikes ?? 0)}</b><small>beğeni</small></div>
              <div className="stat leader"><span>👑</span><b className="ellipsis">{hud?.leader ?? '—'}</b><small>lider</small></div>
            </div>
            {hud?.boost && <div className="boost">⚡ KONVOY HIZLANDI</div>}
            {!hud?.running && hud && <div className="boost paused">⏸ KONVOY DURDU</div>}
          </header>

          <aside className="gift-feed">
            {hud?.gifts.slice(0, 4).map((g) => (
              <div key={g.id} className="gift-item">
                <span className="gi">{g.icon}</span>
                <div><b className="ellipsis">@{g.user}</b><small>{g.text}</small></div>
              </div>
            ))}
          </aside>

          {banner && (
            <div key={banner.id} className={`banner lvl${banner.level}`}>
              <div className="banner-title ellipsis">{banner.title}</div>
              <div className="banner-sub">{banner.sub}</div>
            </div>
          )}

          <footer className="hud-bottom">
            <div className="joins-title">SON KATILANLAR</div>
            <div className="joins">
              {hud?.joins.slice(0, 6).map((j) => (
                <div key={j.id} className={`join-chip ${j.kind}`}><span>{j.icon}</span><b className="ellipsis">@{j.user}</b></div>
              ))}
              {!hud?.joins.length && <div className="join-chip empty">Beğeni gönder, konvoya katıl!</div>}
            </div>
            <div className="howto">
              <span>❤️ {config.likeThreshold} beğeni = araba</span>
              <span>➕ Takip = özel araç</span>
              <span>🌹 Gül = en öne geç</span>
              <span>🍩 Donut = dans</span>
              <span>🚀 Roket = kaza</span>
              <span>{giftIcon('lion')} Büyük hediye = gelin arabası</span>
            </div>
          </footer>
        </div>
        {!obs && (
          <div className="overlay-tools">
            {!audioOn && <button onClick={() => { gameRef.current?.unlockAudio(); setTimeout(() => setAudioOn(!!gameRef.current?.audioUnlocked), 150); }}>🔊 Sesi aç</button>}
            <a href="#/admin" target="_blank" rel="noreferrer">⚙️ Panel</a>
            <span className={`conn ${mode} ${tiktokState ?? ''}`}>{connLabel}{hud ? ` • ${hud.fps} fps` : ''}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function formatNum(n: number) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(1) + 'B';
  return n.toLocaleString('tr-TR');
}
