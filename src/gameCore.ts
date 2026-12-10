// ============================================================================
// IL COMPAGNO RARO — CONFIGURAZIONE & MOTORE CONDIVISO (CLIENT + SERVER)
// Modifica qui sotto COMPAGNI, DOMANDE e OVERRIDE_PUNTEGGI: vale sia in locale
// sia per tutte le lobby multiplayer!
// ============================================================================

export interface Compagno {
  id: number;
  nomeCompleto: string;
  alias: string[];
  soprannomi: string[]; // Compila qui eventuali soprannomi (es. ['Soprannome1'])
}

/**
 * LISTA DEI 26 COMPAGNI DI CLASSE
 * Nota: per Roberta Andrea Junc, "Andrea" da solo NON è un alias valido.
 */
export const COMPAGNI: Compagno[] = [
  {
    id: 1,
    nomeCompleto: 'Ermanno Gazzini',
    alias: ['Ermanno', 'Gazzini', 'Ermanno Gazzini'],
    soprannomi: [],
  },
  {
    id: 2,
    nomeCompleto: 'Riccardo Menegoni',
    alias: ['Riccardo', 'Menegoni', 'Riccardo Menegoni'],
    soprannomi: [],
  },
  {
    id: 3,
    nomeCompleto: 'Cristiano Frisinghelli',
    alias: ['Cristiano', 'Frisinghelli', 'Cristiano Frisinghelli'],
    soprannomi: [],
  },
  {
    id: 4,
    nomeCompleto: 'Denis Emanuelli',
    alias: ['Denis', 'Emanuelli', 'Denis Emanuelli'],
    soprannomi: [],
  },
  {
    id: 5,
    nomeCompleto: 'Gabriel Coser',
    alias: ['Gabriel', 'Coser', 'Gabriel Coser'],
    soprannomi: [],
  },
  {
    id: 6,
    nomeCompleto: 'Nicola Viviani',
    alias: ['Nicola', 'Viviani', 'Nicola Viviani'],
    soprannomi: [],
  },
  {
    id: 7,
    nomeCompleto: 'Jacopo Schiavinotto',
    alias: ['Jacopo', 'Schiavinotto', 'Jacopo Schiavinotto'],
    soprannomi: [],
  },
  {
    id: 8,
    nomeCompleto: 'Omar Alfarè',
    alias: ['Omar', 'Alfarè', 'Omar Alfarè'],
    soprannomi: [],
  },
  {
    id: 9,
    nomeCompleto: 'Alessandro Bertolotto',
    alias: ['Alessandro', 'Bertolotto', 'Alessandro Bertolotto'],
    soprannomi: [],
  },
  {
    id: 10,
    nomeCompleto: 'Giacomo Moretti',
    alias: ['Giacomo', 'Moretti', 'Giacomo Moretti'],
    soprannomi: [],
  },
  {
    id: 11,
    nomeCompleto: 'Ian Montresor',
    alias: ['Ian', 'Montresor', 'Ian Montresor'],
    soprannomi: [],
  },
  {
    id: 12,
    nomeCompleto: 'Andrea Pedri',
    alias: ['Andrea', 'Pedri', 'Andrea Pedri'],
    soprannomi: [],
  },
  {
    id: 13,
    nomeCompleto: 'Lauren Marie Campagna',
    alias: ['Lauren', 'Campagna', 'Lauren Campagna', 'Lauren Marie', 'Lauren Marie Campagna'],
    soprannomi: [],
  },
  {
    id: 14,
    nomeCompleto: 'Lorenzo Trombia',
    alias: ['Lorenzo', 'Trombia', 'Lorenzo Trombia'],
    soprannomi: [],
  },
  {
    id: 15,
    nomeCompleto: 'Diana Rita Fairhall',
    alias: ['Diana', 'Fairhall', 'Diana Fairhall', 'Diana Rita', 'Diana Rita Fairhall'],
    soprannomi: [],
  },
  {
    id: 16,
    nomeCompleto: 'Emily Smaniotto',
    alias: ['Emily', 'Smaniotto', 'Emily Smaniotto'],
    soprannomi: [],
  },
  {
    id: 17,
    nomeCompleto: 'Federico Ferranti',
    alias: ['Federico', 'Ferranti', 'Federico Ferranti'],
    soprannomi: [],
  },
  {
    id: 18,
    nomeCompleto: 'Samuel Righetti',
    alias: ['Samuel', 'Righetti', 'Samuel Righetti'],
    soprannomi: [],
  },
  {
    id: 19,
    nomeCompleto: 'Marco Endrizzi',
    alias: ['Marco', 'Endrizzi', 'Marco Endrizzi'],
    soprannomi: [],
  },
  {
    id: 20,
    nomeCompleto: 'Mario Bettini',
    alias: ['Mario', 'Bettini', 'Mario Bettini'],
    soprannomi: [],
  },
  {
    id: 21,
    nomeCompleto: 'Cecilia Maria Perciaccante',
    alias: [
      'Cecilia',
      'Perciaccante',
      'Cecilia Perciaccante',
      'Cecilia Maria',
      'Cecilia Maria Perciaccante',
    ],
    soprannomi: [],
  },
  {
    id: 22,
    nomeCompleto: 'Roberta Andrea Junc',
    // Attenzione: "Andrea" NON è un alias valido per Roberta Andrea Junc
    alias: ['Roberta', 'Junc', 'Roberta Junc', 'Roberta Andrea', 'Andrea Junc', 'Roberta Andrea Junc'],
    soprannomi: [],
  },
  {
    id: 23,
    nomeCompleto: 'Virginia Maria Raffaelli',
    alias: [
      'Virginia',
      'Raffaelli',
      'Virginia Raffaelli',
      'Virginia Maria',
      'Virginia Maria Raffaelli',
    ],
    soprannomi: [],
  },
  {
    id: 24,
    nomeCompleto: 'Silvia Morichi',
    alias: ['Silvia', 'Morichi', 'Silvia Morichi'],
    soprannomi: [],
  },
  {
    id: 25,
    nomeCompleto: 'Elisa Bombana',
    alias: ['Elisa', 'Bombana', 'Elisa Bombana'],
    soprannomi: [],
  },
  {
    id: 26,
    nomeCompleto: 'Carlotta Sordo Sicheri',
    alias: [
      'Carlotta',
      'Sordo Sicheri',
      'Sicheri',
      'Carlotta Sicheri',
      'Carlotta Sordo Sicheri',
    ],
    soprannomi: [],
  },
];

/**
 * LISTA DELLE 30 DOMANDE
 */
export const DOMANDE: string[] = [
  "Chi sopravvivrebbe più a lungo su un'isola deserta?",
  "Chi si addormenterebbe per primo durante un film noioso?",
  "Chi diventerebbe presidente del mondo per sbaglio?",
  "Chi mangerebbe una pizza con l'ananas senza battere ciglio?",
  "Chi arriverebbe in ritardo al proprio matrimonio?",
  "Chi scapperebbe per primo in un film horror?",
  "Chi sarebbe il miglior detective?",
  "Chi si perderebbe in una città anche con il GPS acceso?",
  "Chi vincerebbe un concorso di barzellette?",
  "Chi sopravvivrebbe a un'apocalisse zombie?",
  "Chi diventerebbe famoso su internet per un video venuto male?",
  "Chi riuscirebbe a convincere un pinguino a comprare un frigorifero?",
  "Chi sarebbe il peggior pilota di astronavi?",
  "Chi dimenticherebbe di spegnere il forno prima di partire per le vacanze?",
  "Chi sarebbe il miglior capo di una banda di pirati?",
  "Chi vincerebbe una gara di mangiatori di panini?",
  "Chi sarebbe il miglior mago in una festa di compleanno?",
  "Chi parlerebbe da solo con le piante?",
  "Chi vincerebbe una maratona di dormite?",
  "Chi sarebbe il miglior attore in un film d'azione?",
  "Chi scoprirebbe per primo un'isola mai vista prima?",
  "Chi organizzerebbe la festa più epica di sempre?",
  "Chi saprebbe montare un mobile senza leggere le istruzioni?",
  "Chi litigherebbe con un robot aspirapolvere?",
  "Chi sarebbe il miglior cuoco in una gara di cucina estrema?",
  "Chi sarebbe il più bravo a nascondersi in una partita a nascondino gigante?",
  "Chi vincerebbe in una gara di sguardi con un gatto?",
  "Chi sarebbe il miglior cantante sotto la doccia?",
  "Chi si farebbe un tatuaggio sbagliato per colpa di un errore di battitura?",
  "Chi sopravvivrebbe una settimana senza telefono?",
];

/**
 * OVERRIDE MANUALE DEI PUNTEGGI (inizialmente vuoto)
 * Chiave: numero domanda (1..30) -> { "Nome Completo": punteggio (5..100) }
 */
export const OVERRIDE_PUNTEGGI: Record<number, Record<string, number>> = {};

// ============================================================================
// COSTANTI E CALCOLO DETERMINISTICO PUNTEGGI
// ============================================================================

export const SEED_FISSO = 4202612;
export const DURATA_TIMER_SECONDI = 25;
export const ANNI_LUCE_PER_PUNTO = 10;
export const DOMANDE_CLASSICA = 7;

export const COLORI_NAVI_MULTIPLAYER = [
  '#22D3EE', // Ciano
  '#F59E0B', // Ambra
  '#E879F9', // Magenta
  '#34D399', // Smeraldo
  '#FB7185', // Corallo
  '#60A5FA', // Azzurro
  '#FACC15', // Oro
  '#A78BFA', // Viola
  '#2DD4BF', // Turchese
  '#FB923C', // Arancione
  '#4ADE80', // Lime
  '#F472B6', // Rosa
];

export function creaRngSeedato(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizzaTesto(testo: string): string {
  return testo
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function distanzaLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const prev = new Array<number>(lb + 1);
  const curr = new Array<number>(lb + 1);

  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= lb; j++) prev[j] = curr[j];
  }
  return prev[lb];
}

export function generaPunteggiDomanda(indiceDomanda: number): Map<number, number> {
  const numeroDomanda = indiceDomanda + 1;
  const rng = creaRngSeedato(SEED_FISSO + numeroDomanda * 104729);
  const n = COMPAGNI.length;

  const valoriDistinti: number[] = [];
  for (let i = 0; i < n; i++) {
    const lowBase = 5 + Math.floor((i * 96) / n);
    const highBase = i === n - 1 ? 100 : 5 + Math.floor(((i + 1) * 96) / n) - 1;
    const prev = valoriDistinti.length > 0 ? valoriDistinti[valoriDistinti.length - 1] : 4;
    const low = Math.max(prev + 1, lowBase);
    const high = Math.max(low, highBase);
    const val = low + Math.floor(rng() * (high - low + 1));
    valoriDistinti.push(Math.min(100, val));
  }

  const punteggiMescolati = [...valoriDistinti];
  for (let i = punteggiMescolati.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = punteggiMescolati[i];
    punteggiMescolati[i] = punteggiMescolati[j];
    punteggiMescolati[j] = tmp;
  }

  const mappa = new Map<number, number>();
  COMPAGNI.forEach((compagno, idx) => {
    mappa.set(compagno.id, punteggiMescolati[idx]);
  });

  const overrides = OVERRIDE_PUNTEGGI[numeroDomanda];
  if (overrides) {
    Object.entries(overrides).forEach(([nomeChiave, nuovoPunteggio]) => {
      const targetNorm = normalizzaTesto(nomeChiave);
      const compagnoTarget = COMPAGNI.find(
        (c) => normalizzaTesto(c.nomeCompleto) === targetNorm
      );
      if (!compagnoTarget) return;

      const punteggioValido = Math.max(5, Math.min(100, Math.round(nuovoPunteggio)));
      const vecchioPunteggioTarget = mappa.get(compagnoTarget.id)!;

      let idConCollisione: number | null = null;
      mappa.forEach((score, id) => {
        if (id !== compagnoTarget.id && score === punteggioValido) {
          idConCollisione = id;
        }
      });

      if (idConCollisione !== null) {
        mappa.set(idConCollisione, vecchioPunteggioTarget);
      }
      mappa.set(compagnoTarget.id, punteggioValido);
    });
  }

  return mappa;
}

export type RisultatoMatch =
  | { tipo: 'valido'; compagno: Compagno }
  | { tipo: 'ambiguo'; candidati: Compagno[] }
  | { tipo: 'non_valido' };

export function valutaRisposta(inputGrezzo: string): RisultatoMatch {
  const norm = normalizzaTesto(inputGrezzo);
  if (norm.length < 2) {
    return { tipo: 'non_valido' };
  }

  const matchEsatti: Compagno[] = [];
  for (const compagno of COMPAGNI) {
    const tutteVarianti = [...compagno.alias, ...compagno.soprannomi];
    if (tutteVarianti.some((v) => normalizzaTesto(v) === norm)) {
      matchEsatti.push(compagno);
    }
  }

  if (matchEsatti.length === 1) {
    return { tipo: 'valido', compagno: matchEsatti[0] };
  }
  if (matchEsatti.length > 1) {
    return { tipo: 'ambiguo', candidati: matchEsatti };
  }

  const candidatiFuzzy: Array<{ compagno: Compagno; dist: number }> = [];

  for (const compagno of COMPAGNI) {
    const tutteVarianti = [...compagno.alias, ...compagno.soprannomi];
    let migliorDist = Infinity;

    for (const variante of tutteVarianti) {
      const vNorm = normalizzaTesto(variante);
      if (!vNorm) continue;

      const lungRif = Math.max(norm.length, vNorm.length);
      const soglia = lungRif <= 6 ? 1 : 2;
      const dist = distanzaLevenshtein(norm, vNorm);

      if (dist <= soglia && dist < migliorDist) {
        migliorDist = dist;
      }
    }

    if (migliorDist < Infinity) {
      candidatiFuzzy.push({ compagno, dist: migliorDist });
    }
  }

  if (candidatiFuzzy.length === 0) {
    return { tipo: 'non_valido' };
  }

  const minDist = Math.min(...candidatiFuzzy.map((c) => c.dist));
  const migliori = candidatiFuzzy.filter((c) => c.dist === minDist).map((c) => c.compagno);

  if (migliori.length === 1) {
    return { tipo: 'valido', compagno: migliori[0] };
  }
  return { tipo: 'ambiguo', candidati: migliori };
}

export function mescolaIndici(totale: number): number[] {
  const arr = Array.from({ length: totale }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// ============================================================================
// FASCE DI RARITÀ
// ============================================================================

export type FasciaId =
  | 'scontata'
  | 'furbo'
  | 'interessante'
  | 'rara'
  | 'colpo-basso'
  | 'uno-su-mille';

export interface FasciaInfo {
  id: FasciaId;
  nome: string;
  descrizione: string;
  badgeClasses: string;
  cardGlow: string;
  textAccent: string;
  animClass: string;
}

export function getFascia(punti: number): FasciaInfo {
  if (punti <= 20) {
    return {
      id: 'scontata',
      nome: 'Scontata',
      descrizione: 'Ci avrebbero pensato tutti!',
      badgeClasses: 'bg-slate-800 text-slate-300 border-slate-600',
      cardGlow: 'border-slate-600/70',
      textAccent: 'text-slate-300',
      animClass: 'anim-tier-scontata',
    };
  }
  if (punti <= 40) {
    return {
      id: 'furbo',
      nome: 'Troppo furbo',
      descrizione: 'Buon intuito, ma non abbastanza raro.',
      badgeClasses: 'bg-sky-950/90 text-sky-300 border-sky-500/50',
      cardGlow: 'border-sky-500/50 shadow-[0_0_28px_-8px_rgba(56,189,248,0.45)]',
      textAccent: 'text-sky-300',
      animClass: 'anim-tier-furbo',
    };
  }
  if (punti <= 60) {
    return {
      id: 'interessante',
      nome: 'Interessante',
      descrizione: 'Scelta originale fuori dal coro.',
      badgeClasses: 'bg-emerald-950/90 text-emerald-300 border-emerald-500/50',
      cardGlow: 'border-emerald-500/50 shadow-[0_0_32px_-8px_rgba(52,211,153,0.45)]',
      textAccent: 'text-emerald-300',
      animClass: 'anim-tier-interessante',
    };
  }
  if (punti <= 80) {
    return {
      id: 'rara',
      nome: 'Rara',
      descrizione: 'Ottimo colpo nello spazio profondo!',
      badgeClasses: 'bg-violet-950/90 text-violet-200 border-violet-400/60',
      cardGlow: 'border-violet-400/60 shadow-[0_0_38px_-6px_rgba(167,139,250,0.55)]',
      textAccent: 'text-violet-300',
      animClass: 'anim-tier-rara',
    };
  }
  if (punti <= 95) {
    return {
      id: 'colpo-basso',
      nome: 'Colpo basso',
      descrizione: 'Quasi nessuno l’avrebbe mai detto!',
      badgeClasses: 'bg-amber-950/90 text-amber-200 border-amber-400/70',
      cardGlow: 'border-amber-400/70 shadow-[0_0_44px_-4px_rgba(251,191,36,0.55)]',
      textAccent: 'text-amber-300',
      animClass: 'anim-tier-colpo-basso',
    };
  }
  return {
    id: 'uno-su-mille',
    nome: 'Uno su mille',
    descrizione: 'Rarità leggendaria! Iperspazio sbloccato!',
    badgeClasses:
      'bg-gradient-to-r from-amber-500/30 via-fuchsia-500/30 to-cyan-500/30 text-amber-100 border-amber-300',
    cardGlow:
      'border-amber-300 shadow-[0_0_54px_-4px_rgba(251,191,36,0.7),0_0_24px_-4px_rgba(232,121,249,0.5)]',
    textAccent: 'text-amber-200',
    animClass: 'anim-tier-uno-su-mille',
  };
}

// ============================================================================
// CONTRATTO STATO MULTIPLAYER (WEBSOCKET SERVER-AUTHORITATIVE)
// ============================================================================

export type LobbyFase = 'waiting' | 'question' | 'round_results' | 'finished';

export interface RispostaGiocatoreRound {
  clientId: string;
  nomeGiocatore: string;
  colore: string;
  compagnoId: number | null;
  compagnoNome: string | null;
  puntiRound: number;
  punteggioTotaleDopo: number;
  scaduta: boolean;
}

export interface GiocatoreLobbyPublic {
  clientId: string;
  nome: string;
  colore: string;
  isHost: boolean;
  connected: boolean;
  punteggioTotale: number;
  hasAnsweredCurrent: boolean;
  ultimaRispostaRound: RispostaGiocatoreRound | null;
  migliorRisposta: { domanda: string; compagnoNome: string; punti: number } | null;
  peggiorRisposta: { domanda: string; compagnoNome: string | null; punti: number } | null;
}

export interface LobbySnapshotPublic {
  code: string;
  fase: LobbyFase;
  totaleDomande: number;
  indiceTurnoDomanda: number; // 0-based
  indiceDomandaReale: number | null;
  domandaCorrente: string | null;
  tempoRimasto: number;
  giocatori: GiocatoreLobbyPublic[];
  risultatiRoundCorrente: RispostaGiocatoreRound[];
  classificaDomandaCorrente: Array<{ id: number; nomeCompleto: string; punti: number }>;
}

export type ClientToServerMsg =
  | { type: 'lobby:create'; clientId: string; nome: string; totaleDomande: number }
  | { type: 'lobby:join'; clientId: string; nome: string; code: string }
  | { type: 'lobby:rejoin'; clientId: string; code: string }
  | { type: 'lobby:leave' }
  | { type: 'game:start' }
  | { type: 'game:submit_answer'; testo: string; isAutoSubmit?: boolean }
  | { type: 'game:next_round' }
  | { type: 'game:restart' };

export type ServerToClientMsg =
  | { type: 'lobby:joined'; code: string; snapshot: LobbySnapshotPublic }
  | { type: 'lobby:state'; snapshot: LobbySnapshotPublic }
  | { type: 'lobby:error'; message: string }
  | { type: 'answer:feedback'; status: 'invalid' | 'ambiguous'; message: string }
  | { type: 'answer:locked'; compagnoNome: string }
  | { type: 'player:locked_notify'; clientId: string; nome: string }
  | { type: 'timer:tick'; tempoRimasto: number };
