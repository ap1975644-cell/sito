import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  COMPAGNI,
  DOMANDE,
  DURATA_TIMER_SECONDI,
  ANNI_LUCE_PER_PUNTO,
  DOMANDE_CLASSICA,
  generaPunteggiDomanda,
  valutaRisposta,
  mescolaIndici,
  getFascia,
  type Compagno,
  type FasciaInfo,
  type ClientToServerMsg,
  type ServerToClientMsg,
  type LobbySnapshotPublic,
} from './gameCore';

// ============================================================================
// STORAGE & UTILITÀ
// ============================================================================

const STORAGE_RECORDS_KEY = 'compagno_raro_record_v1';
const STORAGE_AUDIO_KEY = 'compagno_raro_audio_v1';
const STORAGE_CLIENT_ID_KEY = 'compagno_raro_client_id_v1';
const STORAGE_NICKNAME_KEY = 'compagno_raro_nick_v1';

interface RecordPersonale {
  classicaMaxPunti: number;
  classicaMaxAnniLuce: number;
}

function caricaRecord(): RecordPersonale {
  try {
    const raw = localStorage.getItem(STORAGE_RECORDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        classicaMaxPunti: Number(parsed.classicaMaxPunti) || 0,
        classicaMaxAnniLuce: Number(parsed.classicaMaxAnniLuce) || 0,
      };
    }
  } catch {
    // Ignora
  }
  return { classicaMaxPunti: 0, classicaMaxAnniLuce: 0 };
}

function salvaRecord(rec: RecordPersonale) {
  try {
    localStorage.setItem(STORAGE_RECORDS_KEY, JSON.stringify(rec));
  } catch {
    // Ignora
  }
}

function getOrCreateClientId(): string {
  try {
    const existing = sessionStorage.getItem(STORAGE_CLIENT_ID_KEY);
    if (existing) return existing;
    const created = `p_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    sessionStorage.setItem(STORAGE_CLIENT_ID_KEY, created);
    return created;
  } catch {
    return `p_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function copiaTestoSicuro(testo: string) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(testo).catch(() => fallbackCopy(testo));
  } else {
    fallbackCopy(testo);
  }
}

function fallbackCopy(testo: string) {
  try {
    const ta = document.createElement('textarea');
    ta.value = testo;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  } catch {
    // Ignora
  }
}

// ============================================================================
// MOTORE AUDIO SYNTH MULTI-LIVELLO (WEB AUDIO API)
// ============================================================================

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const bufferSize = ctx.sampleRate * 0.65;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
    freqEnd?: number
  ) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoiseWhoosh(duration: number, startFreq: number, endFreq: number, volume = 0.1, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.5, now);
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playClick(enabled: boolean) {
    if (!enabled) return;
    this.playTone(640, 0.042, 'triangle', 0.055, 0, 420);
  }

  playJoin(enabled: boolean) {
    if (!enabled) return;
    this.playTone(587.33, 0.09, 'sine', 0.075, 0);
    this.playTone(880, 0.14, 'sine', 0.085, 0.06);
  }

  playLock(enabled: boolean) {
    if (!enabled) return;
    this.playTone(170, 0.08, 'triangle', 0.11, 0, 105);
    this.playTone(760, 0.12, 'sine', 0.08, 0.03, 1046);
  }

  playError(enabled: boolean) {
    if (!enabled) return;
    this.playTone(195, 0.12, 'sawtooth', 0.06, 0, 155);
    this.playTone(150, 0.18, 'sawtooth', 0.06, 0.1, 110);
  }

  playTick(enabled: boolean, secondsLeft: number) {
    if (!enabled) return;
    const freq = 760 + (5 - secondsLeft) * 90;
    this.playTone(freq, 0.055, 'sine', 0.06);
  }

  playTier(enabled: boolean, punti: number) {
    if (!enabled) return;
    if (punti <= 20) {
      this.playTone(330, 0.14, 'triangle', 0.09, 0, 280);
      this.playTone(260, 0.24, 'triangle', 0.09, 0.13, 195);
    } else if (punti <= 40) {
      this.playTone(440, 0.12, 'triangle', 0.09, 0);
      this.playTone(587.33, 0.18, 'sine', 0.1, 0.08);
    } else if (punti <= 60) {
      this.playNoiseWhoosh(0.28, 300, 1200, 0.055, 0);
      [440, 554.37, 659.25].forEach((f, idx) =>
        this.playTone(f, 0.2, 'triangle', 0.1, idx * 0.065)
      );
    } else if (punti <= 80) {
      this.playTone(115, 0.24, 'sine', 0.15, 0, 55);
      this.playNoiseWhoosh(0.34, 380, 1900, 0.075, 0);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
        this.playTone(f, 0.22, 'sine', 0.105, 0.03 + idx * 0.06)
      );
    } else if (punti <= 95) {
      this.playTone(130, 0.28, 'sine', 0.17, 0, 50);
      this.playNoiseWhoosh(0.4, 340, 2500, 0.09, 0);
      [523.25, 659.25, 783.99, 987.77, 1174.66].forEach((f, idx) =>
        this.playTone(f, 0.25, 'triangle', 0.105, 0.02 + idx * 0.055)
      );
    } else {
      this.playTone(140, 0.38, 'sine', 0.19, 0, 46);
      this.playNoiseWhoosh(0.5, 260, 3400, 0.11, 0);
      const arp = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
      arp.forEach((f, idx) =>
        this.playTone(f, 0.34, idx % 2 === 0 ? 'triangle' : 'sine', 0.11, 0.025 + idx * 0.048)
      );
      this.playTone(1046.5, 0.6, 'sine', 0.08, 0.38);
      this.playTone(1567.98, 0.6, 'sine', 0.07, 0.4);
    }
  }

  playVictory(enabled: boolean) {
    if (!enabled) return;
    this.playNoiseWhoosh(0.45, 380, 2600, 0.085, 0);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, idx) => this.playTone(f, 0.38, 'triangle', 0.11, idx * 0.085));
  }
}

const soundEngine = new SoundEngine();

// ============================================================================
// TIPI LOCALI
// ============================================================================

type ModalitaGioco = 'classica' | 'multiplayer';
type Schermata = 'home' | 'gioco' | 'risultato-domanda' | 'fine' | 'multi-hub' | 'multi-lobby';

interface RispostaRegistrata {
  indiceDomanda: number;
  domanda: string;
  compagnoScelto: Compagno | null;
  punti: number;
}

// ============================================================================
// CAMPO STELLARE 3D HIDPI SU CANVAS (60FPS FLUIDO CON ACCELERAZIONE WARP)
// ============================================================================

function SfondoSpazialeCanvas({ warpActive }: { warpActive: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const warpTargetRef = useRef(warpActive ? 1 : 0);

  useEffect(() => {
    warpTargetRef.current = warpActive ? 1 : 0;
  }, [warpActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;

    const syncSize = () => {
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncSize();
    window.addEventListener('resize', syncSize);

    const NUM_STARS = 160;
    const stars = Array.from({ length: NUM_STARS }, () => ({
      x: (Math.random() - 0.5) * 2000,
      y: (Math.random() - 0.5) * 2000,
      z: Math.random() * 1400 + 80,
      prevZ: 1400,
      hue: Math.random() < 0.72 ? '#E2E8F0' : Math.random() < 0.5 ? '#67E8F9' : '#FDE68A',
    }));

    let warpFactor = 0;
    let rafId = 0;
    let shootingTimer = 0;
    let comet: { x: number; y: number; vx: number; vy: number; life: number } | null = null;

    const render = () => {
      ctx.fillStyle = warpFactor > 0.18 ? 'rgba(4, 6, 12, 0.34)' : 'rgba(4, 6, 12, 0.84)';
      ctx.fillRect(0, 0, width, height);

      const target = warpTargetRef.current;
      warpFactor += (target - warpFactor) * 0.085;

      const speed = reducedMotion ? 0 : 1.3 + warpFactor * 36;
      const cx = width / 2;
      const cy = height / 2;
      const fov = Math.max(width, height) * 0.72;

      for (let i = 0; i < NUM_STARS; i++) {
        const s = stars[i];
        s.prevZ = s.z;
        s.z -= speed;

        if (s.z <= 8) {
          s.x = (Math.random() - 0.5) * 2000;
          s.y = (Math.random() - 0.5) * 2000;
          s.z = 1450;
          s.prevZ = 1450;
        }

        const sx = cx + (s.x / s.z) * fov;
        const sy = cy + (s.y / s.z) * fov;

        if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;

        const depthAlpha = Math.max(0.15, Math.min(1, 1 - s.z / 1500));

        if (warpFactor > 0.12) {
          const px = cx + (s.x / s.prevZ) * fov;
          const py = cy + (s.y / s.prevZ) * fov;
          ctx.strokeStyle = s.hue;
          ctx.globalAlpha = depthAlpha * 0.92;
          ctx.lineWidth = Math.max(1, (1 - s.z / 1500) * 2.4);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        } else {
          const radius = Math.max(0.65, (1 - s.z / 1500) * 2);
          ctx.fillStyle = s.hue;
          ctx.globalAlpha = depthAlpha;
          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (!reducedMotion) {
        shootingTimer++;
        if (!comet && shootingTimer > 200 && Math.random() < 0.025) {
          shootingTimer = 0;
          comet = {
            x: Math.random() * width * 0.65 + width * 0.25,
            y: Math.random() * height * 0.32,
            vx: -10 - Math.random() * 6,
            vy: 4 + Math.random() * 3,
            life: 1,
          };
        }

        if (comet) {
          ctx.globalAlpha = comet.life * 0.85;
          const grad = ctx.createLinearGradient(
            comet.x,
            comet.y,
            comet.x - comet.vx * 6,
            comet.y - comet.vy * 6
          );
          grad.addColorStop(0, '#67E8F9');
          grad.addColorStop(1, 'transparent');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(comet.x, comet.y);
          ctx.lineTo(comet.x - comet.vx * 6, comet.y - comet.vy * 6);
          ctx.stroke();

          comet.x += comet.vx;
          comet.y += comet.vy;
          comet.life -= 0.032;
          if (comet.life <= 0) comet = null;
        }
      }

      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSize);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden z-0 bg-[#04060C]" aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      <div className="absolute inset-0 bg-star-grid opacity-50" />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 45% at 50% -5%, rgba(34, 211, 238, 0.085), transparent 70%)',
        }}
      />
    </div>
  );
}

// ============================================================================
// CONTATORE ANIMATO PER PUNTI & ANNI LUCE
// ============================================================================

function ContatorePunti({ target, className }: { target: number; className?: string }) {
  const [valore, setValore] = useState(0);

  useEffect(() => {
    if (target <= 0) {
      setValore(0);
      return;
    }
    const start = performance.now();
    const duration = 560;
    let rafId = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValore(Math.round(target * eased));
      if (p < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return <span className={className}>+{valore}</span>;
}

// ============================================================================
// GRAFICA INTERCEPTOR SPAZIALE & PISTE GPU-COMPOSITED
// ============================================================================

function NavicellaSVG({
  boosting = false,
  color = '#22D3EE',
  compact = false,
}: {
  boosting?: boolean;
  color?: string;
  compact?: boolean;
}) {
  const uid = useMemo(() => `ship_${Math.random().toString(36).slice(2, 7)}`, []);
  return (
    <svg
      viewBox="0 0 104 48"
      className={`${compact ? 'w-10 h-5' : 'w-16 h-8 sm:w-[76px] sm:h-9'} ${
        boosting ? 'animate-boost-ship' : 'animate-float-ship'
      }`}
      style={{ filter: `drop-shadow(0 4px 12px ${color}77)` }}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <g className="animate-thruster">
        <path d="M23 17L2 24L23 31C19 26.5 19 21.5 23 17Z" fill={`url(#${uid}_flame)`} />
        <path d="M24 20.5L10 24L24 27.5C21.5 25.5 21.5 22.5 24 20.5Z" fill="#FEF08A" />
      </g>
      <path d="M29 31L18 44L47 34L29 31Z" fill={color} fillOpacity="0.72" />
      <path d="M29 17L18 4L47 14L29 17Z" fill={color} />
      <circle cx="20" cy="6" r="1.6" fill="#FDE047" />
      <circle cx="20" cy="42" r="1.6" fill="#FDE047" />
      <path
        d="M24 16C24 14 26.5 12.5 30 12.5H65C79 12.5 93 19.5 100 24C93 28.5 79 35.5 65 35.5H30C26.5 35.5 24 34 24 32V16Z"
        fill={`url(#${uid}_hull)`}
        stroke="#E2E8F0"
        strokeWidth="1.2"
      />
      <path d="M30 22.6H82L88 24L82 25.4H30V22.6Z" fill={color} />
      <line x1="46" y1="13" x2="42" y2="35" stroke="#334155" strokeWidth="1" strokeOpacity="0.6" />
      <ellipse cx="67" cy="22" rx="10" ry="4.8" fill="#070B14" stroke={color} strokeWidth="1.5" />
      <ellipse cx="69.5" cy="20.7" rx="4.8" ry="1.5" fill="#F8FAFC" fillOpacity="0.7" />
      <rect x="20" y="17" width="6" height="14" rx="1.8" fill="#334155" stroke="#64748B" strokeWidth="0.8" />
      <defs>
        <linearGradient id={`${uid}_hull`} x1="24" y1="12.5" x2="99" y2="35.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F8FAFC" />
          <stop offset="0.55" stopColor="#94A3B8" />
          <stop offset="1" stopColor={color} />
        </linearGradient>
        <linearGradient id={`${uid}_flame`} x1="2" y1="24" x2="23" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F43F5E" stopOpacity="0.05" />
          <stop offset="0.45" stopColor="#F97316" />
          <stop offset="1" stopColor="#FEF08A" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function IconaFascia({ fasciaId, className = 'w-4 h-4' }: { fasciaId: FasciaInfo['id']; className?: string }) {
  switch (fasciaId) {
    case 'scontata':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M8 14s1.5-1 4-1 4 1 4 1" strokeLinecap="round" />
          <circle cx="9" cy="10" r="1" fill="currentColor" />
          <circle cx="15" cy="10" r="1" fill="currentColor" />
        </svg>
      );
    case 'furbo':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <polygon points="15 9 13 13 9 15 11 11 15 9" fill="currentColor" />
        </svg>
      );
    case 'interessante':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="4.5" />
          <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-24 12 12)" />
        </svg>
      );
    case 'rara':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polygon points="12 2 20 9 12 22 4 9 12 2" strokeLinejoin="round" />
          <line x1="4" y1="9" x2="20" y2="9" />
        </svg>
      );
    case 'colpo-basso':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor">
          <path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z" />
        </svg>
      );
    case 'uno-su-mille':
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
        </svg>
      );
  }
}

const TAPPE_COSMICHE = [
  { label: 'Orbita', pct: 6 },
  { label: 'Luna', pct: 28 },
  { label: 'Marte', pct: 50 },
  { label: 'Saturno', pct: 72 },
  { label: 'Andromeda', pct: 94 },
];

/** Pista spaziale Classica GPU-composited con tappe planetarie */
function TracciatoNavicella({
  anniLuceVisibili,
  targetRiferimento,
  boosting,
}: {
  anniLuceVisibili: number;
  targetRiferimento: number;
  boosting: boolean;
}) {
  const ratio = Math.min(1, anniLuceVisibili / Math.max(1, targetRiferimento));
  const percent = Math.max(6, Math.min(94, 6 + ratio * 88));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="relative w-full h-16 rounded-xl bg-[#050811] border border-slate-800 overflow-hidden">
        {/* Binario base */}
        <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 h-1.5 bg-slate-800/90 rounded-full overflow-hidden">
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-500 via-sky-300 to-amber-300 transition-transform duration-700 ease-out"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>

        {/* Tappe planetarie */}
        {TAPPE_COSMICHE.map((tappa, idx) => {
          const raggiunta = percent >= tappa.pct - 1;
          return (
            <div
              key={tappa.label}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none"
              style={{ left: `${tappa.pct}%` }}
            >
              <span
                className={`block rounded-full border transition-all duration-500 ${
                  idx === TAPPE_COSMICHE.length - 1
                    ? 'w-4 h-4 bg-gradient-to-br from-amber-300 to-orange-500 border-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.65)]'
                    : raggiunta
                    ? 'w-3 h-3 bg-cyan-300 border-white shadow-[0_0_8px_rgba(103,232,249,0.75)]'
                    : 'w-2.5 h-2.5 bg-slate-800 border-slate-600'
                }`}
              />
            </div>
          );
        })}

        {/* Contenitore navicella posizionato via transform GPU-only */}
        <div
          className="absolute inset-0 pointer-events-none transition-transform duration-700 ease-out"
          style={{ transform: `translate3d(${percent}%, 0, 0)` }}
        >
          <div className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 z-10">
            <NavicellaSVG boosting={boosting} />
          </div>
        </div>
      </div>

      {/* Etichette tappe pulite */}
      <div className="relative h-4 text-[10px] font-mono-num text-slate-500 select-none">
        {TAPPE_COSMICHE.map((tappa) => (
          <span
            key={tappa.label}
            className={`absolute -translate-x-1/2 transition-colors duration-300 ${
              percent >= tappa.pct - 1 ? 'text-cyan-400' : 'text-slate-600'
            }`}
            style={{ left: `${tappa.pct}%` }}
          >
            {tappa.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Pista di gara spaziale Multiplayer GPU-composited */
function PistaMultiplaSpaziale({
  giocatori,
  totaleDomande,
  mioClientId,
  boosting,
}: {
  giocatori: LobbySnapshotPublic['giocatori'];
  totaleDomande: number;
  mioClientId: string;
  boosting: boolean;
}) {
  const maxAnniLuce = Math.max(totaleDomande * 100 * ANNI_LUCE_PER_PUNTO, 1000);
  const ordinati = [...giocatori].sort((a, b) => b.punteggioTotale - a.punteggioTotale);

  return (
    <div className="rounded-xl bg-[#070B14] border border-slate-800 p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
        <span>CORSA SPAZIALE · TUTTI CONTRO TUTTI</span>
        <span>TRAGUARDO {maxAnniLuce.toLocaleString('it-IT')} A.L.</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {ordinati.map((g) => {
          const anniLuce = g.punteggioTotale * ANNI_LUCE_PER_PUNTO;
          const pct = Math.max(8, Math.min(92, 8 + (anniLuce / maxAnniLuce) * 84));
          const isMe = g.clientId === mioClientId;

          return (
            <div
              key={g.clientId}
              className="relative h-8 rounded-lg bg-[#0B101D] border border-slate-800/80 flex items-center px-2.5 overflow-hidden"
            >
              <div className="relative z-10 flex items-center gap-1.5 text-xs max-w-[38%] pointer-events-none">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: g.colore }}
                />
                <span className={`truncate ${isMe ? 'font-bold text-white' : 'text-slate-300'}`}>
                  {g.nome}
                </span>
              </div>

              <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-[2px] bg-slate-800/80" />

              <div
                className="absolute inset-0 pointer-events-none transition-transform duration-700 ease-out"
                style={{ transform: `translate3d(${pct}%, 0, 0)` }}
              >
                <div className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-1/2">
                  <NavicellaSVG compact color={g.colore} boosting={isMe && boosting} />
                </div>
              </div>

              <div className="relative z-10 ml-auto font-mono-num text-[11px] font-semibold text-slate-300 bg-[#070B14]/90 px-1.5 py-0.5 rounded">
                {anniLuce.toLocaleString('it-IT')} a.l.
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Effetti visivi cinetici puliti per ciascuna fascia */
function EffettoFasciaAvanzato({ fasciaId }: { fasciaId: FasciaInfo['id'] }) {
  if (fasciaId === 'furbo') {
    return (
      <div className="pointer-events-none absolute inset-3 animate-bracket-snap" aria-hidden="true">
        <span className="absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-sky-400/75 rounded-tl" />
        <span className="absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-sky-400/75 rounded-tr" />
        <span className="absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-sky-400/75 rounded-bl" />
        <span className="absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-sky-400/75 rounded-br" />
      </div>
    );
  }

  if (fasciaId === 'interessante') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 rounded-full border border-emerald-400/50"
          style={{ animation: 'shockwaveRing 0.9s ease-out forwards' }}
        />
      </div>
    );
  }

  if (fasciaId !== 'rara' && fasciaId !== 'colpo-basso' && fasciaId !== 'uno-su-mille') {
    return null;
  }

  const count = fasciaId === 'uno-su-mille' ? 32 : fasciaId === 'colpo-basso' ? 18 : 10;
  const colors =
    fasciaId === 'uno-su-mille'
      ? ['#FBBF24', '#F472B6', '#22D3EE', '#A78BFA', '#34D399']
      : fasciaId === 'colpo-basso'
      ? ['#FBBF24', '#FB923C', '#FDE047']
      : ['#C084FC', '#38BDF8', '#E879F9'];

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-20" aria-hidden="true">
      {(fasciaId === 'colpo-basso' || fasciaId === 'uno-su-mille') && (
        <>
          <div
            className="absolute left-1/2 top-16 -translate-x-1/2 w-28 h-28 rounded-full border-2 border-amber-300/80"
            style={{ animation: 'shockwaveRing 0.85s ease-out forwards' }}
          />
          <div
            className="absolute top-10 left-0 w-44 h-[2px] bg-gradient-to-r from-transparent via-amber-300 to-white"
            style={{ animation: 'cometSweep 0.7s ease-out forwards' }}
          />
        </>
      )}
      {fasciaId === 'uno-su-mille' && (
        <div
          className="absolute left-1/2 top-16 -translate-x-1/2 w-36 h-36 rounded-full border-2 border-fuchsia-400/70"
          style={{ animation: 'shockwaveRing 1.05s ease-out 0.12s forwards' }}
        />
      )}
      {Array.from({ length: count }).map((_, i) => {
        const left = `${6 + ((i * 37) % 88)}%`;
        const tx = `${(i % 2 === 0 ? 1 : -1) * (20 + ((i * 17) % 66))}px`;
        const rot = `${(i % 2 === 0 ? 1 : -1) * (180 + ((i * 45) % 360))}deg`;
        const delay = `${(i % 7) * 0.05}s`;
        const color = colors[i % colors.length];
        const isStar = i % 3 === 0;

        return (
          <span
            key={i}
            className="absolute top-0"
            style={
              {
                left,
                '--tx': tx,
                '--rot': rot,
                animation: `confettiFall ${1.1 + (i % 4) * 0.18}s cubic-bezier(0.2, 0.8, 0.3, 1) ${delay} forwards`,
              } as React.CSSProperties
            }
          >
            {isStar ? (
              <svg width="13" height="13" viewBox="0 0 24 24" fill={color}>
                <path d="M12 2L14.9 8.6L22 9.3L16.6 14L18.2 21L12 17.3L5.8 21L7.4 14L2 9.3L9.1 8.6L12 2Z" />
              </svg>
            ) : (
              <span
                className="block rounded-sm"
                style={{
                  width: i % 2 === 0 ? '7px' : '5px',
                  height: i % 2 === 0 ? '7px' : '11px',
                  backgroundColor: color,
                }}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}

// ============================================================================
// COMPONENTE PRINCIPALE
// ============================================================================

export default function App() {
  const mappaPunteggiPerDomanda = useMemo(() => {
    return DOMANDE.map((_, idx) => generaPunteggiDomanda(idx));
  }, []);

  const mioClientId = useMemo(() => getOrCreateClientId(), []);

  const [schermata, setSchermata] = useState<Schermata>('home');
  const [modalita, setModalita] = useState<ModalitaGioco>('classica');

  const [audioAbilitato, setAudioAbilitato] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AUDIO_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const audioRef = useRef(audioAbilitato);
  useEffect(() => {
    audioRef.current = audioAbilitato;
  }, [audioAbilitato]);

  const [record, setRecord] = useState<RecordPersonale>(() => caricaRecord());
  const [nuovoRecord, setNuovoRecord] = useState<boolean>(false);

  const [boosting, setBoosting] = useState<boolean>(false);
  const [warpActive, setWarpActive] = useState<boolean>(false);
  const [deltaFluttuante, setDeltaFluttuante] = useState<{ id: number; punti: number } | null>(null);

  // Stato Classica
  const [codaDomande, setCodaDomande] = useState<number[]>([]);
  const [indiceTurnoDomanda, setIndiceTurnoDomanda] = useState<number>(0);
  const [punteggioTotale, setPunteggioTotale] = useState<number>(0);
  const [anniLuceVisualizzati, setAnniLuceVisualizzati] = useState<number>(0);
  const [storicoRisposte, setStoricoRisposte] = useState<RispostaRegistrata[]>([]);
  const [ultimaRisposta, setUltimaRisposta] = useState<RispostaRegistrata | null>(null);

  const [inputTesto, setInputTesto] = useState<string>('');
  const [tempoRimasto, setTempoRimasto] = useState<number>(DURATA_TIMER_SECONDI);
  const [messaggioErrore, setMessaggioErrore] = useState<string>('');
  const [shakeInput, setShakeInput] = useState<boolean>(false);

  const inputTestoRef = useRef<string>('');
  const inputElementRef = useRef<HTMLInputElement | null>(null);
  const domandaChiusaRef = useRef<boolean>(false);

  useEffect(() => {
    inputTestoRef.current = inputTesto;
  }, [inputTesto]);

  // Stato Multiplayer
  const [multiTab, setMultiTab] = useState<'crea' | 'unisci'>('crea');
  const [multiNick, setMultiNick] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_NICKNAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [multiCodeInput, setMultiCodeInput] = useState<string>('');
  const [multiDomandeScelte, setMultiDomandeScelte] = useState<number>(7);
  const [multiErrore, setMultiErrore] = useState<string>('');
  const [multiConnessioneInCorso, setMultiConnessioneInCorso] = useState<boolean>(false);
  const [multiDisconnesso, setMultiDisconnesso] = useState<boolean>(false);
  const [lobbySnapshot, setLobbySnapshot] = useState<LobbySnapshotPublic | null>(null);
  const [multiAnswerInput, setMultiAnswerInput] = useState<string>('');
  const [multiFeedback, setMultiFeedback] = useState<string>('');
  const [multiLockedName, setMultiLockedName] = useState<string | null>(null);
  const [copiatoFeedback, setCopiatoFeedback] = useState<'codice' | 'link' | null>(null);
  const [mostraClassifica26Multi, setMostraClassifica26Multi] = useState<boolean>(false);

  const wsRef = useRef<WebSocket | null>(null);
  const multiAnswerInputRef = useRef<string>('');
  const prevLobbyFaseRef = useRef<string | null>(null);
  const prevPlayerCountRef = useRef<number>(0);
  const activeLobbyCodeRef = useRef<string | null>(null);
  const intentionalCloseRef = useRef<boolean>(false);

  useEffect(() => {
    multiAnswerInputRef.current = multiAnswerInput;
  }, [multiAnswerInput]);

  useEffect(() => {
    activeLobbyCodeRef.current = lobbySnapshot?.code ?? null;
  }, [lobbySnapshot?.code]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('lobby');
    if (codeParam) {
      setMultiCodeInput(codeParam.toUpperCase().slice(0, 6));
      setMultiTab('unisci');
      setSchermata('multi-hub');
    }
  }, []);

  const inviaEffettoPunti = useCallback((punti: number) => {
    setBoosting(true);
    setTimeout(() => setBoosting(false), 800);
    setDeltaFluttuante({ id: Date.now(), punti });
    setTimeout(() => setDeltaFluttuante(null), 1300);
    if (punti >= 41) {
      setWarpActive(true);
      setTimeout(() => setWarpActive(false), punti >= 81 ? 1150 : 750);
    }
  }, []);

  const connectWebSocket = useCallback(
    (onOpenSend: ClientToServerMsg) => {
      intentionalCloseRef.current = false;
      setMultiDisconnesso(false);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(onOpenSend));
        return;
      }
      if (wsRef.current) {
        wsRef.current.close();
      }

      setMultiConnessioneInCorso(true);
      setMultiErrore('');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setMultiConnessioneInCorso(false);
        setMultiDisconnesso(false);
        ws.send(JSON.stringify(onOpenSend));
      };

      ws.onerror = () => {
        setMultiConnessioneInCorso(false);
        setMultiErrore('Impossibile connettersi al server della lobby. Riprova!');
      };

      ws.onclose = () => {
        setMultiConnessioneInCorso(false);
        if (!intentionalCloseRef.current && activeLobbyCodeRef.current) {
          setMultiDisconnesso(true);
        }
      };

      ws.onmessage = (event) => {
        let msg: ServerToClientMsg;
        try {
          msg = JSON.parse(event.data) as ServerToClientMsg;
        } catch {
          return;
        }

        if (msg.type === 'lobby:error') {
          soundEngine.playError(audioRef.current);
          setMultiErrore(msg.message);
          return;
        }

        if (msg.type === 'lobby:joined') {
          soundEngine.playJoin(audioRef.current);
          setMultiErrore('');
          setMultiDisconnesso(false);
          setLobbySnapshot(msg.snapshot);
          prevLobbyFaseRef.current = msg.snapshot.fase;
          prevPlayerCountRef.current = msg.snapshot.giocatori.length;
          setModalita('multiplayer');
          setSchermata('multi-lobby');
          return;
        }

        if (msg.type === 'lobby:state') {
          const snap = msg.snapshot;
          const prevFase = prevLobbyFaseRef.current;

          if (snap.fase === 'waiting' && snap.giocatori.length > prevPlayerCountRef.current) {
            soundEngine.playJoin(audioRef.current);
          }
          prevPlayerCountRef.current = snap.giocatori.length;

          if (snap.fase === 'question' && prevFase !== 'question') {
            setMultiAnswerInput('');
            setMultiFeedback('');
            setMultiLockedName(null);
            setMostraClassifica26Multi(false);
          }

          if (snap.fase === 'round_results' && prevFase !== 'round_results') {
            const io = snap.giocatori.find((g) => g.clientId === mioClientId);
            const punti = io?.ultimaRispostaRound?.puntiRound ?? 0;
            if (punti > 0) {
              soundEngine.playTier(audioRef.current, punti);
              inviaEffettoPunti(punti);
            } else {
              soundEngine.playError(audioRef.current);
            }
          }

          if (snap.fase === 'finished' && prevFase !== 'finished') {
            soundEngine.playVictory(audioRef.current);
            setWarpActive(true);
            setTimeout(() => setWarpActive(false), 1250);
          }

          prevLobbyFaseRef.current = snap.fase;
          setLobbySnapshot(snap);
          return;
        }

        if (msg.type === 'timer:tick') {
          setLobbySnapshot((prev) => (prev ? { ...prev, tempoRimasto: msg.tempoRimasto } : null));
          if (msg.tempoRimasto <= 5 && msg.tempoRimasto > 0) {
            soundEngine.playTick(audioRef.current, msg.tempoRimasto);
          }
          if (msg.tempoRimasto === 0) {
            setLobbySnapshot((prev) => {
              if (!prev || prev.fase !== 'question') return prev;
              const me = prev.giocatori.find((g) => g.clientId === mioClientId);
              if (me && !me.hasAnsweredCurrent && wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(
                  JSON.stringify({
                    type: 'game:submit_answer',
                    testo: multiAnswerInputRef.current,
                    isAutoSubmit: true,
                  } satisfies ClientToServerMsg)
                );
              }
              return prev;
            });
          }
          return;
        }

        if (msg.type === 'answer:feedback') {
          soundEngine.playError(audioRef.current);
          setMultiFeedback(msg.message);
          setShakeInput(true);
          setTimeout(() => setShakeInput(false), 380);
          return;
        }

        if (msg.type === 'answer:locked') {
          soundEngine.playLock(audioRef.current);
          setMultiFeedback('');
          setMultiLockedName(msg.compagnoNome);
          return;
        }

        if (msg.type === 'player:locked_notify') {
          if (msg.clientId !== mioClientId) {
            soundEngine.playLock(audioRef.current);
          }
        }
      };
    },
    [inviaEffettoPunti, mioClientId]
  );

  const esciDaLobby = useCallback(() => {
    intentionalCloseRef.current = true;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'lobby:leave' } satisfies ClientToServerMsg));
    }
    setLobbySnapshot(null);
    setMultiDisconnesso(false);
    prevLobbyFaseRef.current = null;
    if (window.location.search.includes('lobby=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setSchermata('home');
  }, []);

  const sendWs = (msg: ClientToServerMsg) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  const toggleAudio = () => {
    const next = !audioAbilitato;
    setAudioAbilitato(next);
    try {
      localStorage.setItem(STORAGE_AUDIO_KEY, String(next));
    } catch {
      // Ignora
    }
    if (next) soundEngine.playClick(true);
  };

  const ioMulti = lobbySnapshot?.giocatori.find((g) => g.clientId === mioClientId) ?? null;
  const punteggioCorrente =
    modalita === 'multiplayer' ? ioMulti?.punteggioTotale ?? 0 : punteggioTotale;

  useEffect(() => {
    const targetAnniLuce = punteggioCorrente * ANNI_LUCE_PER_PUNTO;
    if (anniLuceVisualizzati === targetAnniLuce) return;

    const startVal = anniLuceVisualizzati;
    const diff = targetAnniLuce - startVal;
    const duration = 680;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnniLuceVisualizzati(Math.round(startVal + diff * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [punteggioCorrente]);

  const avviaClassica = () => {
    soundEngine.playClick(audioAbilitato);
    setModalita('classica');
    setNuovoRecord(false);
    setMessaggioErrore('');
    setInputTesto('');
    setUltimaRisposta(null);
    domandaChiusaRef.current = false;

    setCodaDomande(mescolaIndici(DOMANDE.length).slice(0, DOMANDE_CLASSICA));
    setIndiceTurnoDomanda(0);
    setPunteggioTotale(0);
    setAnniLuceVisualizzati(0);
    setStoricoRisposte([]);
    setTempoRimasto(DURATA_TIMER_SECONDI);
    setSchermata('gioco');
  };

  const indiceDomandaReale = codaDomande[indiceTurnoDomanda] ?? 0;
  const testoDomandaCorrente = DOMANDE[indiceDomandaReale] ?? '';

  const chiudiDomandaConRisultato = useCallback(
    (compagnoScelto: Compagno | null) => {
      if (domandaChiusaRef.current) return;
      domandaChiusaRef.current = true;

      const mappa = mappaPunteggiPerDomanda[indiceDomandaReale];
      const punti = compagnoScelto ? mappa.get(compagnoScelto.id) ?? 5 : 0;

      if (compagnoScelto) {
        soundEngine.playTier(audioAbilitato, punti);
        inviaEffettoPunti(punti);
      } else {
        soundEngine.playError(audioAbilitato);
      }

      const recordRisposta: RispostaRegistrata = {
        indiceDomanda: indiceDomandaReale,
        domanda: DOMANDE[indiceDomandaReale],
        compagnoScelto,
        punti,
      };

      setUltimaRisposta(recordRisposta);
      setPunteggioTotale((p) => p + punti);
      setStoricoRisposte((prev) => [...prev, recordRisposta]);
      setSchermata('risultato-domanda');
    },
    [audioAbilitato, indiceDomandaReale, inviaEffettoPunti, mappaPunteggiPerDomanda]
  );

  const gestisciInvio = useCallback(
    (isAutoSubmit = false) => {
      if (domandaChiusaRef.current) return;
      const valore = inputTestoRef.current.trim();

      if (!valore) {
        if (isAutoSubmit) chiudiDomandaConRisultato(null);
        return;
      }

      const esito = valutaRisposta(valore);

      if (esito.tipo === 'valido') {
        setMessaggioErrore('');
        chiudiDomandaConRisultato(esito.compagno);
        return;
      }

      if (isAutoSubmit) {
        chiudiDomandaConRisultato(null);
        return;
      }

      soundEngine.playError(audioAbilitato);
      setShakeInput(true);
      setTimeout(() => setShakeInput(false), 380);

      if (esito.tipo === 'ambiguo') {
        const nomiPossibili = esito.candidati.map((c) => c.nomeCompleto).join(' o ');
        setMessaggioErrore(
          `Risposta ambigua tra ${nomiPossibili}! Specifica il nome o il cognome completo.`
        );
      } else {
        setMessaggioErrore('Questo compagno non esiste... o non lo conosciamo!');
      }
      inputElementRef.current?.focus();
    },
    [audioAbilitato, chiudiDomandaConRisultato]
  );

  useEffect(() => {
    if (schermata !== 'gioco') return;

    const interval = setInterval(() => {
      setTempoRimasto((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setTimeout(() => gestisciInvio(true), 0);
          return 0;
        }
        const prossimo = prev - 1;
        if (prossimo <= 5 && prossimo > 0) {
          soundEngine.playTick(audioAbilitato, prossimo);
        }
        return prossimo;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [schermata, audioAbilitato, gestisciInvio]);

  useEffect(() => {
    if (schermata === 'gioco') {
      domandaChiusaRef.current = false;
      const t = setTimeout(() => inputElementRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [schermata, indiceTurnoDomanda]);

  const vaiAvanti = () => {
    soundEngine.playClick(audioAbilitato);
    setMessaggioErrore('');
    setInputTesto('');

    if (indiceTurnoDomanda + 1 >= DOMANDE_CLASSICA) {
      if (punteggioTotale > record.classicaMaxPunti) {
        const next: RecordPersonale = {
          classicaMaxPunti: punteggioTotale,
          classicaMaxAnniLuce: punteggioTotale * ANNI_LUCE_PER_PUNTO,
        };
        setRecord(next);
        salvaRecord(next);
        setNuovoRecord(true);
      }
      soundEngine.playVictory(audioAbilitato);
      setWarpActive(true);
      setTimeout(() => setWarpActive(false), 1200);
      setSchermata('fine');
    } else {
      setIndiceTurnoDomanda((i) => i + 1);
      setTempoRimasto(DURATA_TIMER_SECONDI);
      setSchermata('gioco');
    }
  };

  const classificaDomandaCorrente = useMemo(() => {
    const mappa = mappaPunteggiPerDomanda[indiceDomandaReale];
    return [...COMPAGNI]
      .map((c) => ({
        compagno: c,
        punti: mappa.get(c.id) ?? 5,
      }))
      .sort((a, b) => b.punti - a.punti);
  }, [indiceDomandaReale, mappaPunteggiPerDomanda]);

  const calcolaEstremi = (risposte: RispostaRegistrata[]) => {
    if (risposte.length === 0) return { migliore: null, peggiore: null };
    let migliore = risposte[0];
    let peggiore = risposte[0];
    for (const r of risposte) {
      if (r.punti > migliore.punti) migliore = r;
      if (r.punti < peggiore.punti) peggiore = r;
    }
    return { migliore, peggiore };
  };

  const gestisciCreaLobby = (e: React.FormEvent) => {
    e.preventDefault();
    const nick = multiNick.trim();
    if (!nick) {
      soundEngine.playError(audioAbilitato);
      setMultiErrore('Inserisci il tuo nickname per creare la lobby!');
      return;
    }
    try {
      localStorage.setItem(STORAGE_NICKNAME_KEY, nick);
    } catch {
      // Ignora
    }
    connectWebSocket({
      type: 'lobby:create',
      clientId: mioClientId,
      nome: nick,
      totaleDomande: multiDomandeScelte,
    });
  };

  const gestisciUniscitiLobby = (e: React.FormEvent) => {
    e.preventDefault();
    const nick = multiNick.trim();
    const code = multiCodeInput.trim().toUpperCase();
    if (!nick) {
      soundEngine.playError(audioAbilitato);
      setMultiErrore('Inserisci il tuo nickname!');
      return;
    }
    if (code.length < 4) {
      soundEngine.playError(audioAbilitato);
      setMultiErrore('Inserisci il codice della lobby!');
      return;
    }
    try {
      localStorage.setItem(STORAGE_NICKNAME_KEY, nick);
    } catch {
      // Ignora
    }
    connectWebSocket({
      type: 'lobby:join',
      clientId: mioClientId,
      nome: nick,
      code,
    });
  };

  const copiaNellaClipboard = (tipo: 'codice' | 'link', testo: string) => {
    soundEngine.playClick(audioAbilitato);
    copiaTestoSicuro(testo);
    setCopiatoFeedback(tipo);
    setTimeout(() => setCopiatoFeedback(null), 1800);
  };

  const timerRatio = tempoRimasto / DURATA_TIMER_SECONDI;
  const timerCritico = tempoRimasto <= 5;
  const targetAnniLuceBarra = DOMANDE_CLASSICA * 100 * ANNI_LUCE_PER_PUNTO;

  return (
    <div className="relative min-h-screen flex flex-col text-slate-100">
      <SfondoSpazialeCanvas warpActive={warpActive} />

      {/* HEADER ARCADE PULITO */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#04060C]/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick(audioAbilitato);
              if (schermata === 'multi-lobby') {
                esciDaLobby();
              } else {
                setSchermata('home');
              }
            }}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg py-1 min-h-[44px]"
          >
            <span className="w-2.5 h-2.5 rotate-45 bg-cyan-400 inline-block shrink-0" aria-hidden="true" />
            <span className="font-display font-extrabold text-lg sm:text-xl tracking-tight text-white whitespace-nowrap">
              IL COMPAGNO RARO
            </span>
          </button>

          <div className="flex items-center gap-3 shrink-0">
            {schermata !== 'home' && schermata !== 'multi-hub' && (
              <div className="relative text-right leading-tight">
                {deltaFluttuante && (
                  <span
                    key={deltaFluttuante.id}
                    className="absolute -bottom-6 right-0 font-mono-num text-xs font-extrabold text-amber-300 pointer-events-none animate-score-float whitespace-nowrap"
                  >
                    +{deltaFluttuante.punti * ANNI_LUCE_PER_PUNTO} a.l.
                  </span>
                )}
                <div className="text-[11px] text-slate-400">Distanza</div>
                <div className="font-mono-num text-sm sm:text-base font-bold text-cyan-300">
                  {anniLuceVisualizzati.toLocaleString('it-IT')}{' '}
                  <span className="text-xs font-medium text-cyan-400/80">a.l.</span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={toggleAudio}
              aria-label={audioAbilitato ? 'Disattiva effetti sonori' : 'Attiva effetti sonori'}
              title={audioAbilitato ? 'Audio attivo' : 'Audio disattivato'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#0B101D] hover:bg-slate-800 border border-slate-700/80 text-slate-200 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              {audioAbilitato ? (
                <svg className="w-5 h-5 text-cyan-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-4 py-6 sm:py-10 flex flex-col justify-center">
        {/* ================================================================
            HOME SCREEN FOCALIZZATA: SOLO CLASSICA & MULTIPLAYER
           ================================================================ */}
        {schermata === 'home' && (
          <div className="flex flex-col gap-6 animate-pop-slide">
            <section className="relative overflow-hidden rounded-2xl bg-[#0A0E19]/90 border border-slate-800 p-6 sm:p-9 flex flex-col lg:flex-row items-center justify-between gap-8">
              <div className="flex-1 text-center lg:text-left">
                <p className="font-mono-num text-xs text-cyan-400 tracking-wide mb-2.5">
                  26 COMPAGNI · 30 DOMANDE · 1 PUNTO = 10 ANNI LUCE
                </p>
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-white mb-3.5 [text-wrap:balance]">
                  Più è rara la risposta, più lontano vola la tua nave
                </h1>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl mx-auto lg:mx-0">
                  Ogni compagno ha un punteggio segreto da 5 a 100 per ogni domanda. Evita il nome scontato e punta su quello che nessuno scriverebbe mai.
                </p>
              </div>

              <div className="shrink-0 w-full sm:w-72 rounded-xl bg-[#050811] border border-slate-800 p-6 flex flex-col items-center justify-center gap-4">
                <div className="py-2 scale-125">
                  <NavicellaSVG boosting={false} color="#22D3EE" />
                </div>
                <div className="w-full pt-3 border-t border-slate-800 flex items-center justify-between text-xs font-mono-num">
                  <span className="text-slate-400">Record Classica</span>
                  <span className="text-amber-300 font-bold">
                    {record.classicaMaxPunti} pt · {record.classicaMaxAnniLuce.toLocaleString('it-IT')} a.l.
                  </span>
                </div>
              </div>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#0A0E19]/95 border border-slate-800 hover:border-sky-400/50 transition-colors p-6 flex flex-col justify-between gap-6">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono-num text-xs font-bold text-sky-400">
                      GIOCATORE SINGOLO
                    </span>
                    <span className="font-mono-num text-xs text-slate-400">7 domande · Max 700 pt</span>
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-white mb-2">
                    Modalità Classica
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Sette domande casuali senza ripetizioni con timer da 25 secondi. Batti il tuo record di anni luce nello spazio.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={avviaClassica}
                  className="w-full min-h-[50px] rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                >
                  Gioca ora →
                </button>
              </div>

              <div className="rounded-2xl bg-[#0B1120]/95 border border-cyan-500/45 p-6 flex flex-col justify-between gap-6 shadow-[0_6px_0_rgba(8,145,178,0.2)]">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono-num text-xs font-bold text-cyan-300">
                      TUTTI CONTRO TUTTI
                    </span>
                    <span className="font-mono-num text-xs text-slate-400">Codice lobby</span>
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-white mb-2">
                    Multiplayer con Amici
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Crea una lobby in un secondo, invita gli amici con il codice o il link e gareggiate insieme fino al podio finale.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick(audioAbilitato);
                      setMultiTab('crea');
                      setMultiErrore('');
                      setSchermata('multi-hub');
                    }}
                    className="min-h-[50px] px-4 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-sm sm:text-base transition-all active:translate-y-0.5"
                  >
                    Crea lobby
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick(audioAbilitato);
                      setMultiTab('unisci');
                      setMultiErrore('');
                      setSchermata('multi-hub');
                    }}
                    className="min-h-[50px] px-4 rounded-xl bg-[#050811] hover:bg-slate-800 border border-cyan-400/50 text-cyan-200 font-display font-bold text-sm sm:text-base transition-all active:translate-y-0.5"
                  >
                    Entra con codice
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ================================================================
            MULTIPLAYER HUB (CREA / UNISCITI CON CODICE)
           ================================================================ */}
        {schermata === 'multi-hub' && (
          <div className="max-w-lg w-full mx-auto rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-5 sm:p-7 flex flex-col gap-5 animate-pop-slide">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-mono-num text-cyan-400">MULTIPLAYER IN TEMPO REALE</p>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                  {multiTab === 'crea' ? 'Crea una nuova lobby' : 'Entra in una lobby'}
                </h1>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick(audioAbilitato);
                  setSchermata('home');
                }}
                className="min-h-[44px] px-3.5 rounded-lg bg-[#050811] border border-slate-800 hover:border-slate-600 text-xs text-slate-300"
              >
                ← Home
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#050811] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick(audioAbilitato);
                  setMultiTab('crea');
                  setMultiErrore('');
                }}
                className={`min-h-[44px] rounded-lg text-sm font-bold transition-colors ${
                  multiTab === 'crea' ? 'bg-cyan-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Crea lobby
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick(audioAbilitato);
                  setMultiTab('unisci');
                  setMultiErrore('');
                }}
                className={`min-h-[44px] rounded-lg text-sm font-bold transition-colors ${
                  multiTab === 'unisci'
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Ho un codice
              </button>
            </div>

            {multiTab === 'crea' ? (
              <form onSubmit={gestisciCreaLobby} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Il tuo nickname
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={multiNick}
                    onChange={(e) => {
                      setMultiNick(e.target.value);
                      if (multiErrore) setMultiErrore('');
                    }}
                    placeholder="Es. Marco, Cap..."
                    className="w-full h-12 px-4 rounded-xl bg-[#050811] border border-slate-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Numero di domande
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[5, 7, 10].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick(audioAbilitato);
                          setMultiDomandeScelte(num);
                        }}
                        className={`min-h-[44px] rounded-xl font-mono-num text-sm font-bold border transition-colors ${
                          multiDomandeScelte === num
                            ? 'bg-cyan-400/15 border-cyan-400 text-cyan-200'
                            : 'bg-[#050811] border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {num} round
                      </button>
                    ))}
                  </div>
                </div>

                {multiErrore && (
                  <p className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/40 rounded-xl px-3.5 py-2.5">
                    {multiErrore}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={multiConnessioneInCorso}
                  className="min-h-[50px] rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                >
                  {multiConnessioneInCorso ? 'Connessione...' : 'Genera codice lobby'}
                </button>
              </form>
            ) : (
              <form onSubmit={gestisciUniscitiLobby} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Codice lobby (5 caratteri)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={multiCodeInput}
                    onChange={(e) => {
                      setMultiCodeInput(e.target.value.toUpperCase());
                      if (multiErrore) setMultiErrore('');
                    }}
                    placeholder="ES. K7M9P"
                    className="w-full h-12 px-4 rounded-xl bg-[#050811] border border-slate-700 text-cyan-300 font-mono-num font-bold tracking-widest uppercase placeholder-slate-600 text-lg focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Il tuo nickname
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={multiNick}
                    onChange={(e) => {
                      setMultiNick(e.target.value);
                      if (multiErrore) setMultiErrore('');
                    }}
                    placeholder="Come ti vedranno gli altri"
                    className="w-full h-12 px-4 rounded-xl bg-[#050811] border border-slate-700 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-cyan-400"
                  />
                </div>

                {multiErrore && (
                  <p className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/40 rounded-xl px-3.5 py-2.5">
                    {multiErrore}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={multiConnessioneInCorso}
                  className="min-h-[50px] rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-50 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                >
                  {multiConnessioneInCorso ? 'Accesso...' : 'Entra nella lobby'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ================================================================
            MULTIPLAYER LOBBY & PARTITA
           ================================================================ */}
        {schermata === 'multi-lobby' && lobbySnapshot && (
          <div className="flex flex-col gap-4 sm:gap-5">
            {multiDisconnesso && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-400/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs sm:text-sm text-amber-200">
                  Connessione alla lobby interrotta. Puoi riconnetterti subito.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    connectWebSocket({
                      type: 'lobby:rejoin',
                      clientId: mioClientId,
                      code: lobbySnapshot.code,
                    })
                  }
                  className="min-h-[40px] px-4 rounded-lg bg-amber-400 text-slate-950 font-bold text-xs"
                >
                  Riconnetti
                </button>
              </div>
            )}

            {lobbySnapshot.fase === 'waiting' && (
              <div className="flex flex-col gap-5 animate-pop-slide">
                <section className="rounded-2xl bg-[#0A0E19]/95 border border-cyan-500/35 p-5 sm:p-7 flex flex-col sm:flex-row items-center justify-between gap-5">
                  <div>
                    <div className="text-xs font-mono-num text-cyan-400 mb-1">
                      CODICE STANZA · {lobbySnapshot.totaleDomande} ROUND
                    </div>
                    <div className="font-mono-num text-4xl sm:text-5xl font-extrabold tracking-[0.18em] text-white">
                      {lobbySnapshot.code}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-400 mt-2">
                      Condividi il codice o il link per far entrare i compagni dal loro telefono o PC.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => copiaNellaClipboard('codice', lobbySnapshot.code)}
                      className="min-h-[46px] px-4 rounded-xl bg-[#050811] hover:bg-slate-800 border border-slate-700 text-sm font-semibold text-slate-200 transition-colors"
                    >
                      {copiatoFeedback === 'codice' ? 'Codice copiato ✓' : 'Copia codice'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copiaNellaClipboard(
                          'link',
                          `${window.location.origin}/?lobby=${lobbySnapshot.code}`
                        )
                      }
                      className="min-h-[46px] px-4 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 border border-cyan-400/50 text-sm font-semibold text-cyan-200 transition-colors"
                    >
                      {copiatoFeedback === 'link' ? 'Link copiato ✓' : 'Copia link invito'}
                    </button>
                  </div>
                </section>

                <section className="rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-white">
                      Equipaggio in lobby ({lobbySnapshot.giocatori.length}/12)
                    </h2>
                    <span className="text-xs text-slate-400">
                      {ioMulti?.isHost ? 'Sei l’host della partita' : 'In attesa che l’host avvii'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {lobbySnapshot.giocatori.map((g) => (
                      <div
                        key={g.clientId}
                        className="rounded-xl bg-[#050811] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2 animate-pop-slide"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <NavicellaSVG compact color={g.colore} />
                          <span className="text-sm font-bold text-white truncate">
                            {g.nome}
                            {g.clientId === mioClientId ? ' (Tu)' : ''}
                          </span>
                        </div>
                        {g.isHost && (
                          <span className="text-[11px] font-mono-num font-bold text-amber-300 shrink-0">
                            HOST
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-slate-800 flex flex-col sm:flex-row gap-3 justify-between items-center">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick(audioAbilitato);
                        esciDaLobby();
                      }}
                      className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold"
                    >
                      Esci dalla lobby
                    </button>

                    {ioMulti?.isHost ? (
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick(audioAbilitato);
                          sendWs({ type: 'game:start' });
                        }}
                        className="w-full sm:w-auto min-h-[48px] px-8 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                      >
                        Avvia partita ({lobbySnapshot.giocatori.length}{' '}
                        {lobbySnapshot.giocatori.length === 1 ? 'giocatore' : 'giocatori'}) →
                      </button>
                    ) : (
                      <div className="text-sm font-mono-num text-cyan-300">
                        In attesa del via dall’host...
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}

            {(lobbySnapshot.fase === 'question' || lobbySnapshot.fase === 'round_results') && (
              <div className="flex flex-col gap-4">
                <PistaMultiplaSpaziale
                  giocatori={lobbySnapshot.giocatori}
                  totaleDomande={lobbySnapshot.totaleDomande}
                  mioClientId={mioClientId}
                  boosting={boosting}
                />

                {lobbySnapshot.fase === 'question' && (
                  <section className="rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-5 sm:p-7 flex flex-col gap-5 animate-pop-slide">
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs font-mono-num">
                        <span className="text-cyan-300">
                          Round {lobbySnapshot.indiceTurnoDomanda + 1} / {lobbySnapshot.totaleDomande}{' '}
                          · Lobby {lobbySnapshot.code}
                        </span>
                        <span
                          className={`text-sm font-bold ${
                            lobbySnapshot.tempoRimasto <= 5 ? 'text-rose-400' : 'text-cyan-300'
                          }`}
                        >
                          {lobbySnapshot.tempoRimasto}s
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full w-full origin-left rounded-full transition-transform duration-1000 linear ${
                            lobbySnapshot.tempoRimasto <= 5
                              ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.8)]'
                              : 'bg-gradient-to-r from-cyan-400 to-sky-400'
                          }`}
                          style={{
                            transform: `scaleX(${lobbySnapshot.tempoRimasto / DURATA_TIMER_SECONDI})`,
                          }}
                        />
                      </div>
                    </div>

                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-tight [text-wrap:balance]">
                      {lobbySnapshot.domandaCorrente}
                    </h2>

                    {ioMulti?.hasAnsweredCurrent ? (
                      <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/40 p-4 flex items-center justify-between gap-3 animate-lock-pulse">
                        <div>
                          <div className="text-xs font-mono-num text-emerald-300 font-bold">
                            RISPOSTA BLOCCATA ✓
                          </div>
                          <div className="text-base font-bold text-white mt-0.5">
                            Hai scelto: {multiLockedName || 'Compagno registrato'}
                          </div>
                        </div>
                        <span className="text-xs text-slate-300">
                          In attesa degli altri giocatori...
                        </span>
                      </div>
                    ) : (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!multiAnswerInput.trim()) return;
                          sendWs({
                            type: 'game:submit_answer',
                            testo: multiAnswerInput.trim(),
                            isAutoSubmit: false,
                          });
                        }}
                        className="flex flex-col gap-3"
                      >
                        <div className={`flex flex-col sm:flex-row gap-2.5 ${shakeInput ? 'animate-shake' : ''}`}>
                          <input
                            type="text"
                            autoFocus
                            value={multiAnswerInput}
                            onChange={(e) => {
                              setMultiAnswerInput(e.target.value);
                              if (multiFeedback) setMultiFeedback('');
                            }}
                            placeholder="Scrivi nome o cognome di un compagno..."
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                            className="flex-1 h-12 px-4 rounded-xl bg-[#050811] border border-slate-700 text-white placeholder-slate-500 text-base focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
                          />
                          <button
                            type="submit"
                            className="h-12 px-6 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base transition-colors shrink-0 active:scale-[0.98]"
                          >
                            Blocca risposta
                          </button>
                        </div>

                        {multiFeedback && (
                          <div
                            role="alert"
                            className="rounded-xl bg-amber-500/10 border border-amber-400/40 px-4 py-2.5 text-sm text-amber-200"
                          >
                            {multiFeedback}
                          </div>
                        )}
                      </form>
                    )}

                    <div className="pt-2 border-t border-slate-800">
                      <div className="text-[11px] font-mono-num text-slate-400 mb-2">
                        STATO GIOCATORI IN TEMPO REALE
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {lobbySnapshot.giocatori.map((g) => (
                          <div
                            key={g.clientId}
                            className={`px-3 py-1.5 rounded-lg border text-xs flex items-center gap-2 transition-all ${
                              g.hasAnsweredCurrent
                                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200 animate-lock-pulse'
                                : 'bg-[#050811] border-slate-800 text-slate-400'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: g.colore }}
                            />
                            <span className="font-semibold">{g.nome}</span>
                            <span className="font-mono-num text-[11px]">
                              {g.hasAnsweredCurrent ? '✓' : '...'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </section>
                )}

                {lobbySnapshot.fase === 'round_results' && (
                  <div className="flex flex-col gap-4 animate-pop-slide">
                    {(() => {
                      const miaRisp = lobbySnapshot.risultatiRoundCorrente.find(
                        (r) => r.clientId === mioClientId
                      );
                      const fascia =
                        miaRisp && miaRisp.compagnoNome ? getFascia(miaRisp.puntiRound) : null;
                      const maxRound = lobbySnapshot.risultatiRoundCorrente[0]?.puntiRound ?? 0;

                      return (
                        <section
                          className={`relative overflow-hidden rounded-2xl bg-[#0A0E19]/95 border p-5 sm:p-6 ${
                            fascia
                              ? `${fascia.cardGlow} ${fascia.animClass} animate-sheen`
                              : 'border-slate-800'
                          }`}
                        >
                          {fascia && <EffettoFasciaAvanzato fasciaId={fascia.id} />}

                          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                              <div className="text-xs text-slate-400 mb-1.5">
                                {lobbySnapshot.domandaCorrente}
                              </div>
                              {miaRisp?.compagnoNome && fascia ? (
                                <>
                                  <div
                                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-bold mb-2 ${fascia.badgeClasses}`}
                                  >
                                    <IconaFascia fasciaId={fascia.id} className="w-3.5 h-3.5" />
                                    <span>{fascia.nome}</span>
                                  </div>
                                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                                    {miaRisp.compagnoNome}
                                  </h2>
                                  <p className="text-sm text-slate-300 mt-1">{fascia.descrizione}</p>
                                </>
                              ) : (
                                <>
                                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs font-bold mb-2">
                                    Tempo scaduto
                                  </div>
                                  <h2 className="font-display text-2xl font-extrabold text-white">
                                    Nessuna risposta bloccata
                                  </h2>
                                </>
                              )}
                            </div>

                            <div className="shrink-0 rounded-xl bg-[#050811] border border-slate-800 px-5 py-3.5 text-center sm:text-right">
                              <ContatorePunti
                                target={miaRisp?.puntiRound ?? 0}
                                className={`font-mono-num text-3xl sm:text-4xl font-extrabold ${
                                  fascia ? fascia.textAccent : 'text-rose-400'
                                }`}
                              />
                              <div className="text-xs text-slate-400 font-mono-num mt-0.5">
                                +{(miaRisp?.puntiRound ?? 0) * ANNI_LUCE_PER_PUNTO} a.l.
                              </div>
                            </div>
                          </div>

                          <div className="relative z-10 mt-5 pt-4 border-t border-slate-800 flex flex-col gap-2">
                            <div className="text-xs font-mono-num text-slate-400 mb-1">
                              SCELTE DEL ROUND · TUTTI CONTRO TUTTI
                            </div>
                            {lobbySnapshot.risultatiRoundCorrente.map((r, i) => {
                              const fItem = r.compagnoNome ? getFascia(r.puntiRound) : null;
                              const isMe = r.clientId === mioClientId;
                              const isBestOfRound = r.puntiRound > 0 && r.puntiRound === maxRound;
                              return (
                                <div
                                  key={r.clientId}
                                  className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between gap-3 ${
                                    isMe
                                      ? 'bg-cyan-400/10 border-cyan-400/50'
                                      : 'bg-[#050811] border-slate-800/80'
                                  }`}
                                  style={{
                                    animation: `podiumRise 0.35s cubic-bezier(0.16, 1, 0.3, 1) ${
                                      i * 0.06
                                    }s both`,
                                  }}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="font-mono-num text-xs text-slate-500 w-5">
                                      {i + 1}.
                                    </span>
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: r.colore }}
                                    />
                                    <div className="min-w-0">
                                      <div className="text-sm font-bold text-white truncate">
                                        {r.nomeGiocatore}
                                        {isMe ? ' (Tu)' : ''}
                                        {isBestOfRound && (
                                          <span className="ml-2 text-[11px] font-mono-num font-semibold text-amber-300">
                                            ★ Top round
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-xs text-slate-400 truncate">
                                        {r.compagnoNome || 'Tempo scaduto'}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-3 shrink-0">
                                    {fItem && (
                                      <span
                                        className={`hidden sm:inline text-xs font-semibold ${fItem.textAccent}`}
                                      >
                                        {fItem.nome}
                                      </span>
                                    )}
                                    <span
                                      className={`font-mono-num text-base font-extrabold ${
                                        fItem ? fItem.textAccent : 'text-rose-400'
                                      }`}
                                    >
                                      +{r.puntiRound}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="relative z-10 mt-5 pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => setMostraClassifica26Multi((v) => !v)}
                              className="min-h-[44px] text-xs font-semibold text-slate-300 hover:text-cyan-300 underline underline-offset-4"
                            >
                              {mostraClassifica26Multi
                                ? 'Nascondi classifica dei 26 compagni'
                                : 'Vedi classifica completa dei 26 compagni'}
                            </button>

                            {ioMulti?.isHost ? (
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playClick(audioAbilitato);
                                  sendWs({ type: 'game:next_round' });
                                }}
                                className="w-full sm:w-auto min-h-[48px] px-7 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                              >
                                {lobbySnapshot.indiceTurnoDomanda + 1 >= lobbySnapshot.totaleDomande
                                  ? 'Mostra classifica finale →'
                                  : 'Prossimo round →'}
                              </button>
                            ) : (
                              <span className="text-xs font-mono-num text-cyan-300">
                                In attesa che l’host avvii il prossimo round...
                              </span>
                            )}
                          </div>
                        </section>
                      );
                    })()}

                    {mostraClassifica26Multi && (
                      <section className="rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-4 sm:p-5 animate-pop-slide">
                        <h3 className="font-display text-base font-bold text-white mb-3">
                          Classifica dei 26 compagni per questo round
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {lobbySnapshot.classificaDomandaCorrente.map((item, pos) => {
                            const f = getFascia(item.punti);
                            const miaSceltaId = lobbySnapshot.risultatiRoundCorrente.find(
                              (r) => r.clientId === mioClientId
                            )?.compagnoId;
                            const isScelto = miaSceltaId === item.id;
                            return (
                              <div
                                key={item.id}
                                className={`rounded-xl px-3.5 py-2 flex items-center justify-between border ${
                                  isScelto
                                    ? 'bg-cyan-400/15 border-cyan-400/70'
                                    : 'bg-[#050811] border-slate-800/80'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono-num text-xs text-slate-500 w-5 text-right">
                                    {pos + 1}.
                                  </span>
                                  <span className="text-sm text-slate-200 truncate">
                                    {item.nomeCompleto}
                                  </span>
                                </div>
                                <span className={`font-mono-num text-sm font-bold ${f.textAccent}`}>
                                  {item.punti}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    )}
                  </div>
                )}
              </div>
            )}

            {lobbySnapshot.fase === 'finished' && (
              <section className="relative overflow-hidden rounded-2xl bg-[#0A0E19]/95 border border-amber-400/45 p-5 sm:p-8 flex flex-col gap-6 animate-pop-slide">
                <EffettoFasciaAvanzato fasciaId="uno-su-mille" />

                {(() => {
                  const classifica = [...lobbySnapshot.giocatori].sort(
                    (a, b) => b.punteggioTotale - a.punteggioTotale
                  );
                  const vincitore = classifica[0];

                  return (
                    <>
                      <div className="relative z-10 text-center flex flex-col items-center gap-2">
                        <div className="font-mono-num text-xs font-bold text-amber-300 tracking-wider">
                          CLASSIFICA FINALE · LOBBY {lobbySnapshot.code}
                        </div>
                        <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-white">
                          Vince {vincitore?.nome}!
                        </h1>
                        <p className="text-sm text-slate-300">
                          Ha percorso{' '}
                          <strong className="font-mono-num text-cyan-300">
                            {((vincitore?.punteggioTotale ?? 0) * ANNI_LUCE_PER_PUNTO).toLocaleString(
                              'it-IT'
                            )}{' '}
                            anni luce
                          </strong>{' '}
                          con {vincitore?.punteggioTotale} punti totali.
                        </p>
                      </div>

                      <div className="relative z-10 flex flex-col gap-3">
                        {classifica.map((g, idx) => {
                          const isMe = g.clientId === mioClientId;
                          return (
                            <div
                              key={g.clientId}
                              style={{
                                animation: `podiumRise 0.45s cubic-bezier(0.16, 1, 0.3, 1) ${
                                  idx * 0.11
                                }s both`,
                              }}
                              className={`rounded-2xl p-4 sm:p-5 border ${
                                idx === 0
                                  ? 'bg-gradient-to-r from-amber-500/15 via-[#0B1120] to-[#0B1120] border-amber-400/70'
                                  : isMe
                                  ? 'bg-cyan-400/10 border-cyan-400/50'
                                  : 'bg-[#050811] border-slate-800'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <span
                                    className={`font-mono-num text-xl font-extrabold w-8 text-center shrink-0 ${
                                      idx === 0
                                        ? 'text-amber-300'
                                        : idx === 1
                                        ? 'text-slate-300'
                                        : idx === 2
                                        ? 'text-amber-600'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    #{idx + 1}
                                  </span>
                                  <NavicellaSVG compact color={g.colore} />
                                  <span className="font-display text-lg font-bold text-white truncate">
                                    {g.nome}
                                    {isMe ? ' (Tu)' : ''}
                                  </span>
                                </div>

                                <div className="text-right shrink-0">
                                  <div className="font-mono-num text-2xl font-extrabold text-cyan-300">
                                    {g.punteggioTotale} pt
                                  </div>
                                  <div className="font-mono-num text-xs text-slate-400">
                                    {(g.punteggioTotale * ANNI_LUCE_PER_PUNTO).toLocaleString(
                                      'it-IT'
                                    )}{' '}
                                    a.l.
                                  </div>
                                </div>
                              </div>

                              <div className="mt-3 pt-2.5 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-300">
                                <div>
                                  <span className="text-emerald-300 font-semibold">Migliore: </span>
                                  {g.migliorRisposta
                                    ? `${g.migliorRisposta.compagnoNome} (${g.migliorRisposta.punti} pt)`
                                    : 'Nessuna'}
                                </div>
                                <div>
                                  <span className="text-rose-300 font-semibold">Peggiore: </span>
                                  {g.peggiorRisposta
                                    ? `${g.peggiorRisposta.compagnoNome || 'Scaduta'} (${
                                        g.peggiorRisposta.punti
                                      } pt)`
                                    : '-'}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="relative z-10 flex flex-col sm:flex-row gap-3 pt-2">
                        {ioMulti?.isHost && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playClick(audioAbilitato);
                              sendWs({ type: 'game:restart' });
                            }}
                            className="flex-1 min-h-[48px] px-6 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                          >
                            Nuova partita (stessa lobby)
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playClick(audioAbilitato);
                            esciDaLobby();
                          }}
                          className="flex-1 min-h-[48px] px-6 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-display font-bold text-base transition-colors"
                        >
                          Torna alla home
                        </button>
                      </div>
                    </>
                  );
                })()}
              </section>
            )}
          </div>
        )}

        {/* ================================================================
            MODALITÀ CLASSICA: DOMANDA & RISULTATO
           ================================================================ */}
        {(schermata === 'gioco' || schermata === 'risultato-domanda') && (
          <div className="flex flex-col gap-4 sm:gap-5">
            <section className="rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="flex items-center gap-2 text-slate-300">
                  <span className="font-mono-num font-semibold text-cyan-300">
                    Domanda {indiceTurnoDomanda + 1} / {DOMANDE_CLASSICA}
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono-num text-slate-200">{punteggioTotale} pt</span>
                </div>
                <span className="font-mono-num text-xs text-slate-400">Modalità Classica</span>
              </div>

              <TracciatoNavicella
                anniLuceVisibili={anniLuceVisualizzati}
                targetRiferimento={targetAnniLuceBarra}
                boosting={boosting}
              />
            </section>

            {schermata === 'gioco' && (
              <section className="rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-5 sm:p-7 flex flex-col gap-5 animate-pop-slide">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs font-mono-num">
                    <span className={timerCritico ? 'text-rose-400 font-bold' : 'text-slate-400'}>
                      {timerCritico ? 'Affrettati!' : 'Tempo rimasto'}
                    </span>
                    <span className={`text-sm font-bold ${timerCritico ? 'text-rose-400' : 'text-cyan-300'}`}>
                      {tempoRimasto}s
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full w-full origin-left rounded-full transition-transform duration-1000 linear ${
                        timerCritico
                          ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.8)]'
                          : 'bg-gradient-to-r from-cyan-400 to-sky-400'
                      }`}
                      style={{ transform: `scaleX(${timerRatio})` }}
                    />
                  </div>
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-tight [text-wrap:balance]">
                  {testoDomandaCorrente}
                </h2>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    gestisciInvio(false);
                  }}
                  className="flex flex-col gap-3"
                >
                  <div className={`flex flex-col sm:flex-row gap-2.5 ${shakeInput ? 'animate-shake' : ''}`}>
                    <input
                      ref={inputElementRef}
                      type="text"
                      value={inputTesto}
                      onChange={(e) => {
                        setInputTesto(e.target.value);
                        if (messaggioErrore) setMessaggioErrore('');
                      }}
                      placeholder="Scrivi nome o cognome di un compagno..."
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      className="flex-1 h-12 px-4 rounded-xl bg-[#050811] border border-slate-700 text-white placeholder-slate-500 text-base focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
                    />
                    <button
                      type="submit"
                      className="h-12 px-6 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base transition-colors shrink-0 active:scale-[0.98]"
                    >
                      Invia
                    </button>
                  </div>

                  {messaggioErrore && (
                    <div
                      role="alert"
                      className="rounded-xl bg-amber-500/10 border border-amber-400/40 px-4 py-2.5 text-sm text-amber-200"
                    >
                      {messaggioErrore}
                    </div>
                  )}
                </form>
              </section>
            )}

            {schermata === 'risultato-domanda' && ultimaRisposta && (
              <div className="flex flex-col gap-4 animate-pop-slide">
                {(() => {
                  const scelta = ultimaRisposta.compagnoScelto;
                  const fascia = scelta ? getFascia(ultimaRisposta.punti) : null;

                  return (
                    <section
                      className={`relative overflow-hidden rounded-2xl bg-[#0A0E19]/95 border p-5 sm:p-6 ${
                        fascia
                          ? `${fascia.cardGlow} ${fascia.animClass} animate-sheen`
                          : 'border-slate-800'
                      }`}
                    >
                      {fascia && <EffettoFasciaAvanzato fasciaId={fascia.id} />}

                      <p className="relative z-10 text-xs text-slate-400 mb-2">
                        {ultimaRisposta.domanda}
                      </p>

                      {scelta && fascia ? (
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div
                              className={`inline-flex items-center gap-2 px-3 py-1 rounded-lg border text-xs font-bold mb-2.5 ${fascia.badgeClasses}`}
                            >
                              <IconaFascia fasciaId={fascia.id} className="w-3.5 h-3.5" />
                              <span>{fascia.nome}</span>
                            </div>
                            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                              {scelta.nomeCompleto}
                            </h2>
                            <p className="text-sm text-slate-300 mt-1">{fascia.descrizione}</p>
                          </div>

                          <div className="shrink-0 rounded-xl bg-[#050811] border border-slate-800 px-5 py-3.5 text-center sm:text-right">
                            <ContatorePunti
                              target={ultimaRisposta.punti}
                              className={`font-mono-num text-3xl sm:text-4xl font-extrabold ${fascia.textAccent}`}
                            />
                            <div className="text-xs text-slate-400 font-mono-num mt-0.5">
                              +{ultimaRisposta.punti * ANNI_LUCE_PER_PUNTO} anni luce
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg border border-rose-500/40 bg-rose-500/15 text-rose-200 text-xs font-bold mb-2.5">
                              Tempo scaduto
                            </div>
                            <h2 className="font-display text-2xl font-extrabold text-white">
                              Nessuna risposta valida
                            </h2>
                            <p className="text-sm text-slate-300 mt-1">
                              La navicella resta ferma a questo giro.
                            </p>
                          </div>
                          <div className="shrink-0 rounded-xl bg-[#050811] border border-slate-800 px-5 py-3.5 text-center">
                            <div className="font-mono-num text-3xl font-extrabold text-rose-400">
                              +0
                            </div>
                            <div className="text-xs text-slate-400 font-mono-num">0 anni luce</div>
                          </div>
                        </div>
                      )}

                      <div className="relative z-10 mt-5 pt-4 border-t border-slate-800 flex justify-end">
                        <button
                          type="button"
                          onClick={vaiAvanti}
                          className="w-full sm:w-auto min-h-[48px] px-7 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                        >
                          {indiceTurnoDomanda + 1 >= DOMANDE_CLASSICA
                            ? 'Vedi riepilogo finale'
                            : 'Prossima domanda →'}
                        </button>
                      </div>
                    </section>
                  );
                })()}

                <section className="rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-display text-base sm:text-lg font-bold text-white">
                      Classifica completa dei 26 compagni
                    </h3>
                    <span className="text-xs text-slate-400">Ordinata per rarità</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {classificaDomandaCorrente.map(({ compagno, punti }, pos) => {
                      const isScelto = ultimaRisposta.compagnoScelto?.id === compagno.id;
                      const fasciaItem = getFascia(punti);

                      return (
                        <div
                          key={compagno.id}
                          style={{
                            animation: `popSlide 0.25s cubic-bezier(0.16, 1, 0.3, 1) ${
                              Math.min(pos, 10) * 0.025
                            }s both`,
                          }}
                          className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 border transition-colors ${
                            isScelto
                              ? 'bg-cyan-400/15 border-cyan-400/70'
                              : 'bg-[#050811] border-slate-800/80'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`font-mono-num text-xs w-5 text-right shrink-0 ${
                                pos === 0
                                  ? 'text-amber-300 font-bold'
                                  : pos < 3
                                  ? 'text-cyan-300 font-semibold'
                                  : 'text-slate-500'
                              }`}
                            >
                              {pos + 1}.
                            </span>
                            <span
                              className={`text-sm truncate ${
                                isScelto ? 'font-bold text-white' : 'text-slate-200'
                              }`}
                            >
                              {compagno.nomeCompleto}
                            </span>
                            {isScelto && (
                              <span className="text-[11px] font-semibold text-cyan-300 shrink-0">
                                (Tu)
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="hidden sm:inline text-[11px] text-slate-400">
                              {fasciaItem.nome}
                            </span>
                            <span
                              className={`font-mono-num text-sm font-bold w-9 text-right ${fasciaItem.textAccent}`}
                            >
                              {punti}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}

        {/* ================================================================
            FINE PARTITA CLASSICA
           ================================================================ */}
        {schermata === 'fine' && (
          <div className="flex flex-col gap-5 animate-pop-slide">
            {(() => {
              const { migliore, peggiore } = calcolaEstremi(storicoRisposte);
              const anniLuceFinali = punteggioTotale * ANNI_LUCE_PER_PUNTO;

              return (
                <section className="relative overflow-hidden rounded-2xl bg-[#0A0E19]/95 border border-slate-800 p-5 sm:p-8 flex flex-col gap-6">
                  {nuovoRecord && <EffettoFasciaAvanzato fasciaId="uno-su-mille" />}

                  <div className="relative z-10 text-center flex flex-col items-center gap-2">
                    {nuovoRecord && (
                      <span className="px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-300/60 text-amber-200 text-xs font-bold font-mono-num">
                        NUOVO RECORD PERSONALE
                      </span>
                    )}
                    <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white">
                      Viaggio completato!
                    </h1>
                    <p className="text-sm text-slate-300">
                      Hai completato tutte le {DOMANDE_CLASSICA} domande della modalità Classica.
                    </p>
                  </div>

                  <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-[#050811] border border-cyan-500/30 p-5 text-center">
                      <div className="text-xs text-slate-400 mb-1">Punteggio totale</div>
                      <div className="font-mono-num text-4xl font-extrabold text-cyan-300">
                        {punteggioTotale}
                        <span className="text-lg text-slate-500 font-normal"> / 700</span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#050811] border border-amber-500/30 p-5 text-center">
                      <div className="text-xs text-slate-400 mb-1">Distanza percorsa</div>
                      <div className="font-mono-num text-4xl font-extrabold text-amber-300">
                        {anniLuceFinali.toLocaleString('it-IT')}{' '}
                        <span className="text-base font-semibold">a.l.</span>
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-[#050811] border border-emerald-500/30 p-4">
                      <div className="text-xs font-semibold text-emerald-300 mb-1.5">
                        Risposta migliore
                      </div>
                      {migliore && migliore.compagnoScelto ? (
                        <>
                          <div className="font-display text-lg font-bold text-white">
                            {migliore.compagnoScelto.nomeCompleto}{' '}
                            <span className="font-mono-num text-emerald-300">
                              ({migliore.punti} pt)
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-1">{migliore.domanda}</p>
                        </>
                      ) : (
                        <p className="text-sm text-slate-400">Nessuna risposta valida</p>
                      )}
                    </div>

                    <div className="rounded-xl bg-[#050811] border border-rose-500/30 p-4">
                      <div className="text-xs font-semibold text-rose-300 mb-1.5">
                        Risposta peggiore
                      </div>
                      {peggiore ? (
                        <>
                          <div className="font-display text-lg font-bold text-white">
                            {peggiore.compagnoScelto
                              ? peggiore.compagnoScelto.nomeCompleto
                              : 'Tempo scaduto'}{' '}
                            <span className="font-mono-num text-rose-300">
                              ({peggiore.punti} pt)
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-1">{peggiore.domanda}</p>
                        </>
                      ) : (
                        <p className="text-sm text-slate-400">-</p>
                      )}
                    </div>
                  </div>

                  <div className="relative z-10 flex flex-col sm:flex-row gap-3 pt-2">
                    <button
                      type="button"
                      onClick={avviaClassica}
                      className="flex-1 min-h-[48px] px-6 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-bold text-base transition-all active:translate-y-0.5"
                    >
                      Rigioca
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClick(audioAbilitato);
                        setSchermata('home');
                      }}
                      className="flex-1 min-h-[48px] px-6 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-display font-bold text-base transition-colors"
                    >
                      Torna alla home
                    </button>
                  </div>
                </section>
              );
            })()}
          </div>
        )}
      </main>
    </div>
  );
}
