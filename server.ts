import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  COMPAGNI,
  DOMANDE,
  DURATA_TIMER_SECONDI,
  COLORI_NAVI_MULTIPLAYER,
  generaPunteggiDomanda,
  valutaRisposta,
  mescolaIndici,
  type ClientToServerMsg,
  type ServerToClientMsg,
  type LobbyFase,
  type LobbySnapshotPublic,
  type GiocatoreLobbyPublic,
  type RispostaGiocatoreRound,
} from './src/gameCore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RispostaInternaPlayer {
  compagnoId: number | null;
  compagnoNome: string | null;
  puntiRound: number;
  scaduta: boolean;
}

interface PlayerRecord {
  clientId: string;
  nome: string;
  colore: string;
  isHost: boolean;
  connected: boolean;
  ws: WebSocket | null;
  punteggioTotale: number;
  rispostaCorrente: RispostaInternaPlayer | null;
  ultimaRispostaRound: RispostaGiocatoreRound | null;
  migliorRisposta: { domanda: string; compagnoNome: string; punti: number } | null;
  peggiorRisposta: { domanda: string; compagnoNome: string | null; punti: number } | null;
}

interface LobbyState {
  code: string;
  fase: LobbyFase;
  totaleDomande: number;
  codaDomande: number[];
  indiceTurnoDomanda: number;
  tempoRimasto: number;
  timerInterval: NodeJS.Timeout | null;
  resolveTimeout: NodeJS.Timeout | null;
  cleanupTimeout: NodeJS.Timeout | null;
  players: Map<string, PlayerRecord>;
  risultatiRoundCorrente: RispostaGiocatoreRound[];
  classificaDomandaCorrente: Array<{ id: number; nomeCompleto: string; punti: number }>;
}

const lobbies = new Map<string, LobbyState>();
const socketMeta = new Map<WebSocket, { clientId: string; lobbyCode: string }>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generaCodiceLobby(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!lobbies.has(code)) return code;
  }
  return `L${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function sendTo(ws: WebSocket | null, payload: ServerToClientMsg) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildSnapshot(lobby: LobbyState): LobbySnapshotPublic {
  const indiceDomandaReale =
    lobby.fase === 'waiting' ? null : lobby.codaDomande[lobby.indiceTurnoDomanda] ?? null;

  const giocatori: GiocatoreLobbyPublic[] = Array.from(lobby.players.values()).map((p) => ({
    clientId: p.clientId,
    nome: p.nome,
    colore: p.colore,
    isHost: p.isHost,
    connected: p.connected,
    punteggioTotale: p.punteggioTotale,
    hasAnsweredCurrent: p.rispostaCorrente !== null,
    ultimaRispostaRound: p.ultimaRispostaRound,
    migliorRisposta: p.migliorRisposta,
    peggiorRisposta: p.peggiorRisposta,
  }));

  return {
    code: lobby.code,
    fase: lobby.fase,
    totaleDomande: lobby.totaleDomande,
    indiceTurnoDomanda: lobby.indiceTurnoDomanda,
    indiceDomandaReale,
    domandaCorrente: indiceDomandaReale !== null ? DOMANDE[indiceDomandaReale] : null,
    tempoRimasto: lobby.tempoRimasto,
    giocatori,
    risultatiRoundCorrente: lobby.risultatiRoundCorrente,
    classificaDomandaCorrente: lobby.classificaDomandaCorrente,
  };
}

function broadcastState(lobby: LobbyState) {
  const snapshot = buildSnapshot(lobby);
  const msg: ServerToClientMsg = { type: 'lobby:state', snapshot };
  for (const player of lobby.players.values()) {
    sendTo(player.ws, msg);
  }
}

function broadcastAll(lobby: LobbyState, msg: ServerToClientMsg) {
  for (const player of lobby.players.values()) {
    sendTo(player.ws, msg);
  }
}

function clearLobbyTimers(lobby: LobbyState) {
  if (lobby.timerInterval) {
    clearInterval(lobby.timerInterval);
    lobby.timerInterval = null;
  }
  if (lobby.resolveTimeout) {
    clearTimeout(lobby.resolveTimeout);
    lobby.resolveTimeout = null;
  }
}

function resolveRound(lobby: LobbyState) {
  if (lobby.fase !== 'question') return;
  clearLobbyTimers(lobby);

  const indiceDomandaReale = lobby.codaDomande[lobby.indiceTurnoDomanda] ?? 0;
  const domandaTesto = DOMANDE[indiceDomandaReale];
  const mappa = generaPunteggiDomanda(indiceDomandaReale);

  const risultati: RispostaGiocatoreRound[] = [];

  for (const player of lobby.players.values()) {
    const risp = player.rispostaCorrente;
    const puntiRound = risp && risp.compagnoId !== null ? mappa.get(risp.compagnoId) ?? 5 : 0;

    player.punteggioTotale += puntiRound;

    const roundEntry: RispostaGiocatoreRound = {
      clientId: player.clientId,
      nomeGiocatore: player.nome,
      colore: player.colore,
      compagnoId: risp?.compagnoId ?? null,
      compagnoNome: risp?.compagnoNome ?? null,
      puntiRound,
      punteggioTotaleDopo: player.punteggioTotale,
      scaduta: !risp || risp.compagnoId === null,
    };

    player.ultimaRispostaRound = roundEntry;

    // Aggiorna miglior e peggior risposta del giocatore
    if (
      risp?.compagnoNome &&
      (!player.migliorRisposta || puntiRound > player.migliorRisposta.punti)
    ) {
      player.migliorRisposta = {
        domanda: domandaTesto,
        compagnoNome: risp.compagnoNome,
        punti: puntiRound,
      };
    }

    if (!player.peggiorRisposta || puntiRound < player.peggiorRisposta.punti) {
      player.peggiorRisposta = {
        domanda: domandaTesto,
        compagnoNome: risp?.compagnoNome ?? null,
        punti: puntiRound,
      };
    }

    risultati.push(roundEntry);
  }

  risultati.sort((a, b) => b.puntiRound - a.puntiRound || b.punteggioTotaleDopo - a.punteggioTotaleDopo);

  const classifica26 = [...COMPAGNI]
    .map((c) => ({
      id: c.id,
      nomeCompleto: c.nomeCompleto,
      punti: mappa.get(c.id) ?? 5,
    }))
    .sort((a, b) => b.punti - a.punti);

  lobby.risultatiRoundCorrente = risultati;
  lobby.classificaDomandaCorrente = classifica26;
  lobby.fase = 'round_results';

  broadcastState(lobby);
}

function startQuestionRound(lobby: LobbyState) {
  clearLobbyTimers(lobby);

  for (const player of lobby.players.values()) {
    player.rispostaCorrente = null;
    player.ultimaRispostaRound = null;
  }

  lobby.risultatiRoundCorrente = [];
  lobby.classificaDomandaCorrente = [];
  lobby.tempoRimasto = DURATA_TIMER_SECONDI;
  lobby.fase = 'question';

  broadcastState(lobby);

  lobby.timerInterval = setInterval(() => {
    if (lobby.fase !== 'question') {
      clearLobbyTimers(lobby);
      return;
    }

    lobby.tempoRimasto = Math.max(0, lobby.tempoRimasto - 1);
    broadcastAll(lobby, { type: 'timer:tick', tempoRimasto: lobby.tempoRimasto });

    if (lobby.tempoRimasto <= 0) {
      if (lobby.timerInterval) {
        clearInterval(lobby.timerInterval);
        lobby.timerInterval = null;
      }
      // Breve finestra di 450ms per permettere ai client di inviare eventuale testo nel campo
      lobby.resolveTimeout = setTimeout(() => {
        resolveRound(lobby);
      }, 450);
    }
  }, 1000);
}

function checkAllAnswered(lobby: LobbyState) {
  if (lobby.fase !== 'question') return;
  const attivi = Array.from(lobby.players.values()).filter((p) => p.connected);
  if (attivi.length === 0) return;

  const tuttiRisposto = attivi.every((p) => p.rispostaCorrente !== null);
  if (tuttiRisposto && !lobby.resolveTimeout) {
    lobby.resolveTimeout = setTimeout(() => {
      resolveRound(lobby);
    }, 500);
  }
}

function detachPlayerFromSocket(ws: WebSocket, removeCompletely: boolean) {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const lobby = lobbies.get(meta.lobbyCode);
  if (!lobby) return;

  const player = lobby.players.get(meta.clientId);
  if (!player) return;

  if (removeCompletely || lobby.fase === 'waiting') {
    const wasHost = player.isHost;
    lobby.players.delete(meta.clientId);

    if (lobby.players.size === 0) {
      clearLobbyTimers(lobby);
      lobbies.delete(lobby.code);
      return;
    }

    if (wasHost) {
      const nextHost =
        Array.from(lobby.players.values()).find((p) => p.connected) ||
        Array.from(lobby.players.values())[0];
      if (nextHost) nextHost.isHost = true;
    }
  } else {
    player.connected = false;
    player.ws = null;

    // Se l'host si disconnette durante il gioco, assegna temporaneamente un altro host connesso
    if (player.isHost) {
      const nextConnected = Array.from(lobby.players.values()).find((p) => p.connected);
      if (nextConnected) {
        player.isHost = false;
        nextConnected.isHost = true;
      }
    }

    // Se tutti sono disconnessi, programma pulizia dopo 20 minuti
    const anyConnected = Array.from(lobby.players.values()).some((p) => p.connected);
    if (!anyConnected && !lobby.cleanupTimeout) {
      lobby.cleanupTimeout = setTimeout(() => {
        const stillEmpty = Array.from(lobby.players.values()).every((p) => !p.connected);
        if (stillEmpty) {
          clearLobbyTimers(lobby);
          lobbies.delete(lobby.code);
        }
      }, 20 * 60 * 1000);
    }

    checkAllAnswered(lobby);
  }

  broadcastState(lobby);
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: ClientToServerMsg;
      try {
        msg = JSON.parse(raw.toString()) as ClientToServerMsg;
      } catch {
        return;
      }

      if (msg.type === 'lobby:create') {
        detachPlayerFromSocket(ws, true);

        const nome = (msg.nome || '').trim().slice(0, 20);
        if (!nome) {
          sendTo(ws, { type: 'lobby:error', message: 'Inserisci un nickname valido!' });
          return;
        }

        const totaleDomande = [5, 7, 10].includes(msg.totaleDomande) ? msg.totaleDomande : 7;
        const code = generaCodiceLobby();

        const lobby: LobbyState = {
          code,
          fase: 'waiting',
          totaleDomande,
          codaDomande: mescolaIndici(DOMANDE.length).slice(0, totaleDomande),
          indiceTurnoDomanda: 0,
          tempoRimasto: DURATA_TIMER_SECONDI,
          timerInterval: null,
          resolveTimeout: null,
          cleanupTimeout: null,
          players: new Map(),
          risultatiRoundCorrente: [],
          classificaDomandaCorrente: [],
        };

        const player: PlayerRecord = {
          clientId: msg.clientId,
          nome,
          colore: COLORI_NAVI_MULTIPLAYER[0],
          isHost: true,
          connected: true,
          ws,
          punteggioTotale: 0,
          rispostaCorrente: null,
          ultimaRispostaRound: null,
          migliorRisposta: null,
          peggiorRisposta: null,
        };

        lobby.players.set(msg.clientId, player);
        lobbies.set(code, lobby);
        socketMeta.set(ws, { clientId: msg.clientId, lobbyCode: code });

        sendTo(ws, { type: 'lobby:joined', code, snapshot: buildSnapshot(lobby) });
        return;
      }

      if (msg.type === 'lobby:join') {
        const code = (msg.code || '').trim().toUpperCase();
        const nome = (msg.nome || '').trim().slice(0, 20);

        if (!nome) {
          sendTo(ws, { type: 'lobby:error', message: 'Inserisci il tuo nickname!' });
          return;
        }

        const lobby = lobbies.get(code);
        if (!lobby) {
          sendTo(ws, {
            type: 'lobby:error',
            message: `Nessuna lobby trovata con codice "${code}". Controlla il codice!`,
          });
          return;
        }

        const existing = lobby.players.get(msg.clientId);
        if (!existing && lobby.fase !== 'waiting') {
          sendTo(ws, {
            type: 'lobby:error',
            message: 'Questa partita è già iniziata! Attendi il prossimo giro.',
          });
          return;
        }

        if (!existing && lobby.players.size >= 12) {
          sendTo(ws, {
            type: 'lobby:error',
            message: 'La lobby è al completo (massimo 12 giocatori).',
          });
          return;
        }

        detachPlayerFromSocket(ws, true);
        if (lobby.cleanupTimeout) {
          clearTimeout(lobby.cleanupTimeout);
          lobby.cleanupTimeout = null;
        }

        if (existing) {
          existing.nome = nome;
          existing.connected = true;
          existing.ws = ws;
        } else {
          // Evita duplicati di nome aggiungendo un numero se serve
          const nomiPresenti = new Set(
            Array.from(lobby.players.values()).map((p) => p.nome.toLowerCase())
          );
          let nomeFinale = nome;
          let counter = 2;
          while (nomiPresenti.has(nomeFinale.toLowerCase())) {
            nomeFinale = `${nome} ${counter}`;
            counter++;
          }

          const colorIdx = lobby.players.size % COLORI_NAVI_MULTIPLAYER.length;
          lobby.players.set(msg.clientId, {
            clientId: msg.clientId,
            nome: nomeFinale,
            colore: COLORI_NAVI_MULTIPLAYER[colorIdx],
            isHost: lobby.players.size === 0,
            connected: true,
            ws,
            punteggioTotale: 0,
            rispostaCorrente: null,
            ultimaRispostaRound: null,
            migliorRisposta: null,
            peggiorRisposta: null,
          });
        }

        socketMeta.set(ws, { clientId: msg.clientId, lobbyCode: code });
        sendTo(ws, { type: 'lobby:joined', code, snapshot: buildSnapshot(lobby) });
        broadcastState(lobby);
        return;
      }

      if (msg.type === 'lobby:rejoin') {
        const code = (msg.code || '').trim().toUpperCase();
        const lobby = lobbies.get(code);
        if (!lobby) {
          sendTo(ws, { type: 'lobby:error', message: 'Lobby scaduta o non più disponibile.' });
          return;
        }
        const player = lobby.players.get(msg.clientId);
        if (!player) {
          sendTo(ws, { type: 'lobby:error', message: 'Sessione non trovata nella lobby.' });
          return;
        }

        if (lobby.cleanupTimeout) {
          clearTimeout(lobby.cleanupTimeout);
          lobby.cleanupTimeout = null;
        }
        player.connected = true;
        player.ws = ws;
        socketMeta.set(ws, { clientId: msg.clientId, lobbyCode: code });
        sendTo(ws, { type: 'lobby:joined', code, snapshot: buildSnapshot(lobby) });
        broadcastState(lobby);
        return;
      }

      if (msg.type === 'lobby:leave') {
        detachPlayerFromSocket(ws, true);
        return;
      }

      // Da qui in poi richiedono una lobby attiva
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const lobby = lobbies.get(meta.lobbyCode);
      if (!lobby) return;
      const player = lobby.players.get(meta.clientId);
      if (!player) return;

      if (msg.type === 'game:start') {
        if (!player.isHost || lobby.fase !== 'waiting') return;
        lobby.codaDomande = mescolaIndici(DOMANDE.length).slice(0, lobby.totaleDomande);
        lobby.indiceTurnoDomanda = 0;
        for (const p of lobby.players.values()) {
          p.punteggioTotale = 0;
          p.migliorRisposta = null;
          p.peggiorRisposta = null;
        }
        startQuestionRound(lobby);
        return;
      }

      if (msg.type === 'game:submit_answer') {
        if (lobby.fase !== 'question' || player.rispostaCorrente !== null) return;

        const testo = (msg.testo || '').trim();
        if (!testo) {
          if (msg.isAutoSubmit) {
            player.rispostaCorrente = {
              compagnoId: null,
              compagnoNome: null,
              puntiRound: 0,
              scaduta: true,
            };
          }
          return;
        }

        const esito = valutaRisposta(testo);

        if (esito.tipo === 'valido') {
          player.rispostaCorrente = {
            compagnoId: esito.compagno.id,
            compagnoNome: esito.compagno.nomeCompleto,
            puntiRound: 0,
            scaduta: false,
          };

          sendTo(ws, { type: 'answer:locked', compagnoNome: esito.compagno.nomeCompleto });
          broadcastAll(lobby, {
            type: 'player:locked_notify',
            clientId: player.clientId,
            nome: player.nome,
          });
          broadcastState(lobby);
          checkAllAnswered(lobby);
          return;
        }

        if (msg.isAutoSubmit) {
          player.rispostaCorrente = {
            compagnoId: null,
            compagnoNome: null,
            puntiRound: 0,
            scaduta: true,
          };
          return;
        }

        if (esito.tipo === 'ambiguo') {
          const nomi = esito.candidati.map((c) => c.nomeCompleto).join(' o ');
          sendTo(ws, {
            type: 'answer:feedback',
            status: 'ambiguous',
            message: `Risposta ambigua tra ${nomi}! Specifica meglio.`,
          });
        } else {
          sendTo(ws, {
            type: 'answer:feedback',
            status: 'invalid',
            message: 'Questo compagno non esiste... o non lo conosciamo!',
          });
        }
        return;
      }

      if (msg.type === 'game:next_round') {
        if (!player.isHost || lobby.fase !== 'round_results') return;

        if (lobby.indiceTurnoDomanda + 1 >= lobby.totaleDomande) {
          lobby.fase = 'finished';
          broadcastState(lobby);
        } else {
          lobby.indiceTurnoDomanda += 1;
          startQuestionRound(lobby);
        }
        return;
      }

      if (msg.type === 'game:restart') {
        if (!player.isHost) return;
        lobby.codaDomande = mescolaIndici(DOMANDE.length).slice(0, lobby.totaleDomande);
        lobby.indiceTurnoDomanda = 0;
        for (const p of lobby.players.values()) {
          p.punteggioTotale = 0;
          p.rispostaCorrente = null;
          p.ultimaRispostaRound = null;
          p.migliorRisposta = null;
          p.peggiorRisposta = null;
        }
        startQuestionRound(lobby);
      }
    });

    ws.on('close', () => {
      detachPlayerFromSocket(ws, false);
    });
  });

  // Integrazione Vite in dev oppure dist in produzione
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Il Compagno Raro attivo su http://0.0.0.0:${PORT}`);
  });
}

startServer();
