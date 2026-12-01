// Yönetim paneli — iPhone Safari için dokunmatik, tek sütun tasarım.
import { useEffect, useMemo, useRef, useState } from 'react';
import { EventBus, getAdminKey, setAdminKey, type BusMode } from '../net/EventBus';
import {
  DEFAULT_CONFIG, GIFT_ACTION_LABELS,
  type GameCommand, type GameConfig, type GiftAction, type LiveEvent, type LiveEventInput, type OverlayStatus, type ServerStatus,
} from '../../shared/types';

const NAMES = ['ayse.k', 'mehmet_34', 'elif.dgn', 'burak.gti', 'zeynep__', 'emre.m3', 'selin.amg', 'can_rs6', 'deniz.06', 'kerem35'];
const rndName = () => NAMES[Math.floor(Math.random() * NAMES.length)] + Math.floor(Math.random() * 90 + 10);

export function AdminPanel() {
  const bus = useMemo(() => {
    // #/admin?key=XXXX ile açılırsa şifreyi kaydet ve adres çubuğundan temizle
    const m = location.hash.match(/[?&]key=([^&]+)/);
    if (m) { setAdminKey(decodeURIComponent(m[1])); history.replaceState(null, '', location.pathname + location.search + '#/admin'); }
    return new EventBus('admin');
  }, []);
  const [auth, setAuth] = useState<{ ok: boolean; required: boolean } | null>(null);
  const [keyInput, setKeyInput] = useState(getAdminKey());
  const [triedKey, setTriedKey] = useState(false);
  const [mode, setMode] = useState<BusMode>('connecting');
  const [cfg, setCfg] = useState<GameConfig>(bus.config ?? DEFAULT_CONFIG);
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [overlay, setOverlay] = useState<OverlayStatus | null>(null);
  const [log, setLog] = useState<LiveEvent[]>([]);
  const [user, setUser] = useState(rndName());
  const [ttUser, setTtUser] = useState('');
  const [customGift, setCustomGift] = useState({ name: 'Galaxy', diamonds: 1000, count: 1 });
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);

  useEffect(() => {
    const offMode = bus.onMode(setMode);
    const off = bus.on((m) => {
      if (m.t === 'config') setCfg(m.config);
      if (m.t === 'status') setServer(m.status);
      if (m.t === 'overlayStatus') setOverlay(m.status);
      if (m.t === 'eventLog') setLog(m.events);
      if (m.t === 'auth') {
        setAuth({ ok: m.ok, required: m.required });
        if (!m.ok) { window.scrollTo({ top: 0, behavior: 'smooth' }); }
        else setTriedKey(false);
      }
    });
    return () => { offMode(); off(); bus.close(); };
  }, [bus]);

  const flash = (s: string) => {
    setToast(s);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 1600);
  };
  const patch = (p: Partial<GameConfig>) => { setCfg((c) => ({ ...c, ...p })); bus.send({ t: 'setConfig', config: p }); };
  const send = (e: LiveEventInput, label?: string) => {
    bus.send({ t: 'event', event: { ...e, ts: Date.now(), source: 'admin' } as LiveEvent });
    if (label) flash(label);
  };
  const cmd = (c: GameCommand, label: string) => { bus.send({ t: 'command', command: c }); flash(label); };
  const u = user.trim() || 'test_kullanici';

  const likeRain = () => {
    for (let i = 0; i < 12; i++) {
      const name = rndName();
      setTimeout(() => send({ kind: 'like', user: name, count: cfg.likeThreshold }), i * 120);
    }
    flash('12 kullanıcı eşik kadar beğeni gönderdi');
  };

  const setMapping = (i: number, p: Partial<{ giftName: string; action: GiftAction }>) => {
    const list = cfg.giftMappings.map((g, j) => (j === i ? { ...g, ...p } : g));
    patch({ giftMappings: list });
  };

  const tt = server?.tiktok;
  return (
    <div className="admin">
      <header className="admin-head">
        <div>
          <h1>🚗 Konvoy Paneli</h1>
          <small className={`conn ${mode}`}>
            {mode === 'online' ? 'Sunucuya bağlı' : mode === 'offline' ? 'Çevrimdışı mod (aynı tarayıcıdaki yayın ekranını kontrol eder)' : 'Bağlanıyor…'}
          </small>
        </div>
        <a className="btn ghost" href="#/" target="_blank" rel="noreferrer">📺 Yayın ekranı</a>
      </header>

      {mode === 'online' && auth && !auth.ok && (
        <section className="card auth-card">
          <h2>🔒 Panel şifresi gerekli</h2>
          <p className="note">Sunucu yöneticisinin belirlediği <b>ADMIN_KEY</b> değerini girin (Render → servis → Environment). Şifre yalnızca bu cihazda saklanır.</p>
          <div className="row">
            <input type="text" value={keyInput} spellCheck={false} autoComplete="off"  onChange={(e) => setKeyInput(e.target.value)} placeholder="Panel şifresi" autoCapitalize="off" autoCorrect="off" />
            <button className="btn ok" onClick={() => { setAdminKey(keyInput); setTriedKey(true); setAuth(null); bus.reconnect(); }}>Giriş</button>
          </div>
          {triedKey && <p className="note" style={{ color: '#fca5a5' }}>❌ Şifre eşleşmedi ({keyInput.trim().length} karakter girildi). Render → Environment'taki ADMIN_KEY değerini tekrar kopyalayın.</p>}
        </section>
      )}
      {mode === 'offline' && (
        <section className="card info-card">
          <p className="note">
            <b>Sunucusuz mod</b> (ör. GitHub Pages): panel, <b>aynı tarayıcıda</b> açık yayın ekranını kontrol eder; test ve simülasyon çalışır.
            TikTok LIVE bağlantısı için projenin sunuculu sürümü (Render) gerekir — bkz. IPHONE-KURULUM.md.
          </p>
        </section>
      )}

      {mode === 'online' && server && server.overlays === 0 && (
        <section className="card auth-card">
          <p className="note"><b>⚠️ Açık yayın ekranı yok.</b> Oyun yayın ekranında çalışır; TikTok olayları ancak yayın ekranı açıkken işlenir.
            Bilgisayarda <b>dugun-konvoyu-3d.onrender.com/?obs=1</b> sayfasını açın.</p>
        </section>
      )}

      <section className="card status-card">
        <div className="kv"><span>Yayın ekranı</span><b>{server ? `${server.overlays} açık` : mode === 'offline' ? '—' : '?'}</b></div>
        <div className="kv"><span>Araç</span><b>{overlay ? `${overlay.carCount} / ${cfg.maxCars}` : '—'}</b></div>
        <div className="kv"><span>Lider</span><b className="ellipsis">{overlay?.leader ?? '—'}</b></div>
        <div className="kv"><span>Beğeni</span><b>{overlay?.totalLikes ?? 0}</b></div>
        <div className="kv"><span>Kuyruk</span><b>{overlay?.queue ?? 0}</b></div>
        <div className="kv"><span>FPS / Kalite</span><b>{overlay ? `${overlay.fps} / ${overlay.quality}` : '—'}</b></div>
      </section>

      <section className="card">
        <h2>Konvoy</h2>
        <div className="row">
          <button className={`btn big ${cfg.running ? 'warn' : 'ok'}`} onClick={() => patch({ running: !cfg.running })}>
            {cfg.running ? '⏸ Durdur' : '▶️ Başlat'}
          </button>
          <button className="btn big danger" onClick={() => { if (confirm('Tüm oyuncular ve araçlar sıfırlansın mı?')) cmd({ cmd: 'reset' }, 'Sıfırlandı'); }}>♻️ Sıfırla</button>
        </div>
        <Slider label="Hız" unit=" km/sa" min={0} max={120} step={5} value={cfg.speedKmh} onChange={(v) => patch({ speedKmh: v })} />
        <Slider label="Maksimum araç" min={3} max={60} step={1} value={cfg.maxCars} onChange={(v) => patch({ maxCars: v })} />
        <div className="row">
          <button className="btn" onClick={() => cmd({ cmd: 'spawnTestCars', count: 5 }, '5 test aracı eklendi')}>+5 test aracı</button>
        </div>
        <div className="row wrap">
          <span className="lbl">Kamera:</span>
          {(['auto', 'leader', 'tail', 'overview'] as const).map((m) => (
            <button key={m} className="btn sm" onClick={() => cmd({ cmd: 'camera', mode: m }, 'Kamera: ' + m)}>
              {{ auto: 'Otomatik', leader: 'Lider', tail: 'Kuyruk', overview: 'Genel' }[m]}
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Test etkinlikleri</h2>
        <label className="field">
          <span>Kullanıcı adı</span>
          <div className="row">
            <input value={user} onChange={(e) => setUser(e.target.value)} autoCapitalize="off" autoCorrect="off" />
            <button className="btn sm" onClick={() => setUser(rndName())}>🎲</button>
          </div>
        </label>
        <div className="grid">
          <button className="btn" onClick={() => send({ kind: 'like', user: u, count: 1 }, '❤️ +1')}>❤️ +1 beğeni</button>
          <button className="btn" onClick={() => send({ kind: 'like', user: u, count: cfg.likeThreshold }, `❤️ +${cfg.likeThreshold}`)}>❤️ +{cfg.likeThreshold} (eşik)</button>
          <button className="btn" onClick={() => send({ kind: 'follow', user: u }, '➕ Takip')}>➕ Takip</button>
          <button className="btn" onClick={likeRain}>🌧 Beğeni yağmuru</button>
          <button className="btn rose" onClick={() => send({ kind: 'gift', user: u, giftName: 'Rose', diamonds: 1, count: 1 }, '🌹 Gül')}>🌹 Gül</button>
          <button className="btn" onClick={() => send({ kind: 'gift', user: u, giftName: 'Donut', diamonds: 30, count: 1 }, '🍩 Donut')}>🍩 Donut</button>
          <button className="btn" onClick={() => send({ kind: 'gift', user: u, giftName: 'Rocket', diamonds: 100, count: 1 }, '🚀 Roket')}>🚀 Roket</button>
          <button className="btn" onClick={() => send({ kind: 'gift', user: u, giftName: 'Perfume', diamonds: 20, count: 1 }, 'Seviye 1')}>🧴 Büyük S1</button>
          <button className="btn" onClick={() => send({ kind: 'gift', user: u, giftName: 'Galaxy', diamonds: 1000, count: 1 }, 'Seviye 2')}>🌌 Büyük S2</button>
          <button className="btn gold" onClick={() => send({ kind: 'gift', user: u, giftName: 'Lion', diamonds: 29999, count: 1 }, 'Seviye 3')}>🦁 Büyük S3</button>
        </div>
        <div className="custom-gift">
          <input value={customGift.name} onChange={(e) => setCustomGift({ ...customGift, name: e.target.value })} placeholder="Hediye adı" />
          <input type="number" inputMode="numeric" value={customGift.diamonds} onChange={(e) => setCustomGift({ ...customGift, diamonds: Number(e.target.value) })} placeholder="Elmas" />
          <input type="number" inputMode="numeric" value={customGift.count} min={1} onChange={(e) => setCustomGift({ ...customGift, count: Math.max(1, Number(e.target.value)) })} placeholder="Adet" />
          <button className="btn" onClick={() => send({ kind: 'gift', user: u, giftName: customGift.name, diamonds: customGift.diamonds, count: customGift.count }, '🎁 ' + customGift.name)}>Gönder</button>
        </div>
        <Toggle label="Otomatik demo (bağlantı yokken sahte olay üret)" value={cfg.autoDemo} onChange={(v) => patch({ autoDemo: v })} />
      </section>

      <section className="card">
        <h2>TikTok LIVE bağlantısı</h2>
        <p className="note">
          TikTok, LIVE hediye/beğeni olayları için herkese açık <b>resmi bir API sunmaz</b>. Bu bağlantı, topluluk tarafından
          geliştirilen üçüncü taraf <code>tiktok-live-connector</code> kütüphanesiyle çalışır; TikTok değişiklik yaptığında
          bozulabilir. Yalnızca yayıncının <b>kullanıcı adı</b> gerekir — şifre veya oturum bilgisi istenmez.
        </p>
        <div className="row">
          <input placeholder="@yayinci_kullanici_adi" value={ttUser} onChange={(e) => setTtUser(e.target.value)} autoCapitalize="off" autoCorrect="off" />
          {tt?.state === 'connected' || tt?.state === 'connecting'
            ? <button className="btn warn" onClick={() => bus.send({ t: 'tiktokDisconnect' })}>Kes</button>
            : <button className="btn ok" disabled={!ttUser.trim()} onClick={() => {
                if (mode !== 'online') { flash('Sunucuya bağlı değil — sayfayı yenileyin'); return; }
                if (auth && !auth.ok) { flash('Önce panel şifresini girin (en üstte)'); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
                bus.send({ t: 'tiktokConnect', username: ttUser.replace(/^@/, '').trim() });
                flash('Bağlanma isteği gönderildi…');
              }}>Bağlan</button>}
        </div>
        {auth && !auth.ok && <div className="tt-state error"><b>🔒 Panel şifresi girilmedi</b> Sunucu bu panelden gelen komutları reddediyor. En üstteki kutuya şifreyi girin.</div>}
        <div className={`tt-state ${tt?.state ?? 'disconnected'}`}>
          <b>{stateLabel(tt?.state)}</b> {tt?.message}
          {tt?.state === 'connected' && (
            <small>TikTok'tan gelen veri: <b>{tt.messages ?? 0}</b> mesaj, <b>{tt.frames ?? 0}</b> paket{tt.lastMessageAt ? ` • son: ${Math.max(0, Math.round((Date.now() - tt.lastMessageAt) / 1000))} sn önce` : ' • henüz veri yok'}</small>
          )}
          {tt?.types && Object.keys(tt.types).length > 0 && (
            <small>Türler: {Object.entries(tt.types).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(' • ')}</small>
          )}
          {tt?.auto && <small>Otomatik bağlanma açık (Render: TIKTOK_USERNAME)</small>}
          {tt && <small>Adaptör: {tt.adapter}</small>}
        </div>
      </section>

      <section className="card">
        <h2>Son gelen olaylar</h2>
        {!log.length && <p className="note">Henüz olay yok. TikTok bağlıyken beğeni veya hediye gelince burada görünür.</p>}
        <div className="evlog">
          {log.map((e, i) => (
            <div key={i} className={`ev ${e.source}`}>
              <span>{e.source === 'tiktok' ? '🎵' : e.source === 'simulator' ? '🤖' : '🧪'}</span>
              <b className="ellipsis">@{e.user}</b>
              <span className="ellipsis">{e.kind === 'like' ? `❤️ ${e.count} beğeni` : e.kind === 'follow' ? '➕ takip' : e.kind === 'gift' ? `🎁 ${e.giftName} x${e.count} (${e.diamonds}💎)` : '👋 katıldı'}</span>
              <small>{new Date(e.ts).toLocaleTimeString('tr-TR')}</small>
            </div>
          ))}
        </div>
        <p className="note">🎵 TikTok • 🧪 panel testi • 🤖 otomatik demo</p>
      </section>

      <section className="card">
        <h2>Beğeni kuralları</h2>
        <Slider label="Araba için gereken beğeni (kullanıcı başı)" min={1} max={500} step={1} value={cfg.likeThreshold} onChange={(v) => patch({ likeThreshold: v })} />
        <Slider label="Aynı kullanıcı için bekleme" unit=" sn" min={0} max={300} step={5} value={cfg.likeUserCooldownSec} onChange={(v) => patch({ likeUserCooldownSec: v })} />
        <Slider label="İki araba arası en az süre" unit=" ms" min={200} max={5000} step={100} value={cfg.spawnIntervalMs} onChange={(v) => patch({ spawnIntervalMs: v })} />
      </section>

      <section className="card">
        <h2>Hediye eşleştirmeleri</h2>
        <p className="note">Hediye adı TikTok'taki adla aynı olmalı (büyük/küçük harf fark etmez).</p>
        {cfg.giftMappings.map((g, i) => (
          <div key={i} className="map-row">
            <input value={g.giftName} onChange={(e) => setMapping(i, { giftName: e.target.value })} />
            <select value={g.action} onChange={(e) => setMapping(i, { action: e.target.value as GiftAction })}>
              {Object.entries(GIFT_ACTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className="btn sm danger" onClick={() => patch({ giftMappings: cfg.giftMappings.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <button className="btn" onClick={() => patch({ giftMappings: [...cfg.giftMappings, { giftName: 'Yeni hediye', action: 'addCar' }] })}>+ Eşleştirme ekle</button>
        <h3>Eşleşmeyen hediyeler (toplam elmasa göre)</h3>
        <div className="tiers">
          {(['big1', 'big2', 'big3'] as const).map((k, i) => (
            <label key={k} className="field">
              <span>Seviye {i + 1} ≥</span>
              <input type="number" inputMode="numeric" value={cfg.diamondTiers[k]} onChange={(e) => patch({ diamondTiers: { ...cfg.diamondTiers, [k]: Number(e.target.value) } })} />
            </label>
          ))}
        </div>
        <p className="note">Daha düşük değerli eşleşmeyen hediyeler göndereni konvoya ekler.</p>
      </section>

      <section className="card">
        <h2>Efektler ve grafik</h2>
        {([
          ['particles', 'Parçacık efektleri'], ['fireworks', 'Havai fişek'], ['shadows', 'Gerçek gölgeler'],
          ['cameraShake', 'Kamera sarsıntısı'], ['sound', 'Ses (korna, çarpışma)'], ['music', 'Davul-zurna müziği (özgün, telifsiz)'], ['labels', 'Kullanıcı adı etiketleri'], ['exhaust', 'Egzoz dumanı'],
        ] as const).map(([k, label]) => (
          <Toggle key={k} label={label} value={cfg.effects[k]} onChange={(v) => patch({ effects: { ...cfg.effects, [k]: v } })} />
        ))}
        <Slider label="Müzik sesi" unit="%" min={0} max={100} step={5} value={cfg.musicVolume ?? 45} onChange={(v) => patch({ musicVolume: v })} />
        <label className="field">
          <span>Grafik kalitesi</span>
          <select value={cfg.quality} onChange={(e) => patch({ quality: e.target.value as GameConfig['quality'] })}>
            <option value="auto">Otomatik (FPS düşerse azaltır)</option>
            <option value="low">Düşük (eski iPhone)</option>
            <option value="medium">Orta</option>
            <option value="high">Yüksek (bilgisayar: gerçekçi araçlar)</option>
          </select>
        </label>
        <label className="field">
          <span>Yayın başlığı</span>
          <input defaultValue={cfg.title} key={cfg.title} onBlur={(e) => patch({ title: e.target.value.slice(0, 40) })} />
        </label>
      </section>
      <footer className="admin-foot">Düğün Konvoyu 3D • sürüm {__BUILD__} • Ayarlar sunucuda saklanır (çevrimdışıyken bu tarayıcıda).</footer>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function stateLabel(s?: string) {
  switch (s) {
    case 'connected': return '🟢 Bağlı';
    case 'connecting': return '🟡 Bağlanıyor';
    case 'error': return '🔴 Hata';
    case 'unavailable': return '⚪ Kullanılamıyor';
    default: return '⚪ Bağlı değil (simülasyon)';
  }
}

function Slider(p: { label: string; unit?: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(p.value);
  useEffect(() => setV(p.value), [p.value]);
  return (
    <label className="field slider">
      <span>{p.label}: <b>{v}{p.unit ?? ''}</b></span>
      <input type="range" min={p.min} max={p.max} step={p.step} value={v}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={() => p.onChange(v)} onTouchEnd={() => p.onChange(v)} onKeyUp={() => p.onChange(v)} onBlur={() => v !== p.value && p.onChange(v)} />
    </label>
  );
}

function Toggle(p: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span>{p.label}</span>
      <input type="checkbox" checked={p.value} onChange={(e) => p.onChange(e.target.checked)} />
      <i />
    </label>
  );
}
