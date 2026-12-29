import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Filters, GameMode, Phase, Player, RoomState, Song } from './types'
import { roomService } from './services/roomService'
import { createRoom as createOnlineRoom, fetchRoom, subscribeRoom, supabaseConfigured, updateRoomState } from './services/supabaseRoom'

const MIN_SONGS = 15
const MAX_PLAYERS = 8
const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5)
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

const ROOM_PARAM = 'sala'
const roomFromUrl = () => new URLSearchParams(window.location.search).get(ROOM_PARAM)?.toUpperCase().slice(0, 5) ?? ''

// Identidad del jugador por sala: al recargar recupera su sitio.
const identityKey = (code: string) => `mina-harker:jugador:${code}`
const LAST_ROOM_KEY = 'mina-harker:ultima-sala'
interface Identity { id: string; name: string }
const loadIdentity = (code: string): Identity | null => {
  try { const raw = localStorage.getItem(identityKey(code)); return raw ? JSON.parse(raw) as Identity : null } catch { return null }
}
const saveIdentity = (code: string, identity: Identity) => {
  try {
    localStorage.setItem(identityKey(code), JSON.stringify(identity))
    localStorage.setItem(LAST_ROOM_KEY, code)
  } catch { /* almacenamiento no disponible */ }
}

export default function App() {
  const online = supabaseConfigured
  const [phase, setPhase] = useState<Phase>(() => roomFromUrl() ? 'join' : 'home')
  const [hostName, setHostName] = useState('')
  const [filters, setFilters] = useState<Filters>({ genre: 'Todos', country: 'Todos', language: 'Todos', decade: 'Todas' })
  const [target, setTarget] = useState(10)
  const [competitive, setCompetitive] = useState(false)
  const [notice, setNotice] = useState('')
  const [code, setCode] = useState('')
  const [joinCode, setJoinCode] = useState(roomFromUrl)
  const [joinName, setJoinName] = useState(() => { const c = roomFromUrl(); return c ? loadIdentity(c)?.name ?? '' : '' })
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [live, setLive] = useState(false)

  // Estado demo local (sin Supabase)
  const [names, setNames] = useState<string[]>(['', ''])
  const [localPlayers, setLocalPlayers] = useState<Player[]>([])
  const [localDeck, setLocalDeck] = useState<Song[]>([])
  const [localTurn, setLocalTurn] = useState(0)
  const [localCurrent, setLocalCurrent] = useState<Song | null>(null)
  const [localReveal, setLocalReveal] = useState<{ ok: boolean; song: Song; playerId?: string } | null>(null)
  const [localShared, setLocalShared] = useState<Song[]>([])
  const [localScores, setLocalScores] = useState<Record<string, number>>({})
  const [localFailed, setLocalFailed] = useState<string[]>([])

  // Estado online (sala compartida en Supabase)
  const [room, setRoom] = useState<RoomState | null>(null)
  const [myId, setMyId] = useState('')
  const roomRef = useRef<RoomState | null>(null)
  const codeRef = useRef('')
  const unsubscribeRef = useRef<(() => void) | null>(null)

  const [playing, setPlaying] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const applyRoom = useCallback((state: RoomState) => {
    if (roomRef.current && state.version < roomRef.current.version) return
    roomRef.current = state
    setRoom(state)
    setPhase(state.phase)
  }, [])

  const stopAudio = useCallback(() => {
    audioRef.current?.pause()
    setPlaying(false)
  }, [])

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has(ROOM_PARAM)) {
      const url = new URL(window.location.href)
      url.searchParams.delete(ROOM_PARAM)
      window.history.replaceState(null, '', url)
    }
  }, [])

  // Al cambiar la carta actual, parar el fragmento anterior en este móvil.
  const currentId = (online && room ? room.current : localCurrent)?.id
  useEffect(() => { stopAudio(); if (audioRef.current) audioRef.current.src = '' }, [currentId, stopAudio])

  const watchRoom = useCallback((roomCode: string) => {
    unsubscribeRef.current?.()
    codeRef.current = roomCode
    unsubscribeRef.current = subscribeRoom(roomCode, applyRoom, setLive)
  }, [applyRoom])

  // Sondeo de respaldo por si realtime no estuviera activado en Supabase.
  useEffect(() => {
    if (!online || !room || !code) return
    const timer = setInterval(() => {
      fetchRoom(code).then(state => { if (state) applyRoom(state) }).catch(() => { /* reintenta en el siguiente ciclo */ })
    }, 5000)
    return () => clearInterval(timer)
  }, [online, room, code, applyRoom])

  // Recuperar la última sala al recargar (si seguimos dentro).
  useEffect(() => {
    if (!online || roomFromUrl()) return
    let last = ''
    try { last = localStorage.getItem(LAST_ROOM_KEY) ?? '' } catch { /* sin almacenamiento */ }
    if (!last) return
    const identity = loadIdentity(last)
    if (!identity) return
    fetchRoom(last).then(state => {
      if (state && state.players.some(p => p.id === identity.id)) {
        setMyId(identity.id); setCode(last); applyRoom(state); watchRoom(last)
      }
    }).catch(() => { /* si Supabase no responde, se queda en inicio */ })
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shareUrl = code ? `${window.location.origin}${window.location.pathname}?${ROOM_PARAM}=${encodeURIComponent(code)}` : ''
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      const input = document.getElementById('share-link') as HTMLInputElement | null
      input?.focus(); input?.select()
    }
  }

  const shareLink = async () => {
    try {
      await navigator.share({ title: 'Hitster', text: `Únete a mi sala de Hitster con el código ${code}`, url: shareUrl })
    } catch { /* el usuario canceló el menú de compartir */ }
  }

  const filtered = useMemo(() => roomService.filterSongs(filters), [filters])
  const enough = filtered.length >= MIN_SONGS

  /**
   * Aplica un cambio al estado online con control de versión: si otro móvil
   * escribió antes, recarga el estado fresco y reintenta sobre él.
   * La función recibe un borrador y devuelve true si el cambio sigue válido.
   */
  const mutate = useCallback(async (change: (draft: RoomState) => boolean): Promise<boolean> => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const base = roomRef.current
      if (!base || !codeRef.current) return false
      const draft = structuredClone(base)
      if (!change(draft)) return false
      draft.version = base.version + 1
      const saved = await updateRoomState(codeRef.current, base.version, draft)
      if (saved) { applyRoom(saved); return true }
      const fresh = await fetchRoom(codeRef.current)
      if (fresh) applyRoom(fresh)
    }
    setError('La sala está cambiando muy rápido, inténtalo otra vez.')
    return false
  }, [applyRoom])

  const run = async (action: () => Promise<void>) => {
    setError(''); setBusy(true)
    try { await action() } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo ha fallado, inténtalo otra vez.')
    } finally { setBusy(false) }
  }

  // ---------- Crear sala ----------
  const createRoom = () => {
    if (!online) {
      setCode(roomService.createRoomCode()); setNames([hostName || 'Jugador 1', '']); setPhase('lobby')
      return
    }
    void run(async () => {
      const me: Identity = { id: newId(), name: hostName.trim() || 'Jugador 1' }
      for (let attempt = 0; attempt < 5; attempt++) {
        const roomCode = roomService.createRoomCode()
        const state: RoomState = {
          version: 1, phase: 'lobby', hostId: me.id, filters, targetCards: target,
          mode: competitive ? 'competitivo' : 'clasico',
          players: [{ id: me.id, name: me.name, timeline: [] }],
          deck: [], current: null, turn: 0, reveal: null,
          sharedTimeline: [], scores: {}, failedIds: [],
        }
        if (await createOnlineRoom(roomCode, state)) {
          saveIdentity(roomCode, me)
          setMyId(me.id); setCode(roomCode); applyRoom(state); watchRoom(roomCode)
          return
        }
      }
      throw new Error('No se ha podido generar un código libre, inténtalo otra vez.')
    })
  }

  // ---------- Unirse ----------
  const joinRoom = () => {
    const roomCode = joinCode.trim().toUpperCase()
    if (!online) {
      setCode(roomCode); setNames([joinName.trim() || 'Jugador 1', '']); setPhase('lobby')
      return
    }
    void run(async () => {
      const state = await fetchRoom(roomCode)
      if (!state) throw new Error(`No existe ninguna sala con el código ${roomCode}. Revisa el código o pide un enlace nuevo.`)
      const stored = loadIdentity(roomCode)
      const alreadyIn = stored && state.players.some(p => p.id === stored.id)
      if (alreadyIn) {
        // Recarga o reentrada: recupera su sitio, actualizando el nombre si lo cambió.
        const name = joinName.trim() || stored.name
        saveIdentity(roomCode, { id: stored.id, name })
        setMyId(stored.id); setCode(roomCode); applyRoom(state); watchRoom(roomCode)
        if (name !== stored.name) {
          await mutate(draft => {
            const p = draft.players.find(x => x.id === stored.id)
            if (!p) return false
            p.name = name
            return true
          })
        }
        return
      }
      if (state.phase !== 'lobby') throw new Error('Esa partida ya ha empezado. Pide que te inviten a la siguiente.')
      if (state.players.length >= MAX_PLAYERS) throw new Error(`La sala está llena (${MAX_PLAYERS} jugadores).`)
      const me: Identity = { id: newId(), name: joinName.trim() || 'Jugador 1' }
      // Entrar en la sala con control de versión sobre el estado recién leído.
      let joined: RoomState | null = null
      let base = state
      for (let attempt = 0; attempt < 5 && !joined; attempt++) {
        if (base.phase !== 'lobby') throw new Error('Esa partida ya ha empezado. Pide que te inviten a la siguiente.')
        if (base.players.length >= MAX_PLAYERS) throw new Error(`La sala está llena (${MAX_PLAYERS} jugadores).`)
        const draft = structuredClone(base)
        draft.players.push({ id: me.id, name: me.name, timeline: [] })
        draft.version = base.version + 1
        joined = await updateRoomState(roomCode, base.version, draft)
        if (!joined) {
          const fresh = await fetchRoom(roomCode)
          if (!fresh) throw new Error('La sala ha desaparecido.')
          base = fresh
        }
      }
      if (!joined) throw new Error('La sala está cambiando muy rápido, inténtalo otra vez.')
      saveIdentity(roomCode, me)
      setMyId(me.id); setCode(roomCode); applyRoom(joined); watchRoom(roomCode)
    })
  }

  // ---------- Empezar partida ----------
  const dealGame = (draft: RoomState, songs: Song[]) => {
    if (draft.mode === 'competitivo') {
      // Una sola línea compartida que empieza con 1 carta revelada;
      // todos juegan sobre la misma lista de canciones.
      draft.players = draft.players.map(p => ({ ...p, timeline: [] }))
      draft.sharedTimeline = [songs[0]]
      draft.current = songs[1]
      draft.deck = songs.slice(2)
      draft.scores = Object.fromEntries(draft.players.map(p => [p.id, 0]))
      draft.failedIds = []
    } else {
      draft.players = draft.players.map((p, i) => ({ ...p, timeline: [songs[i]] }))
      draft.current = songs[draft.players.length]
      draft.deck = songs.slice(draft.players.length + 1)
    }
    draft.turn = 0
    draft.reveal = null
    draft.phase = 'game'
  }

  const startGame = () => {
    if (!online) {
      const valid = names.map(n => n.trim()).filter(Boolean)
      if (valid.length < 1 || !enough) return
      const songs = shuffle(filtered)
      if (competitive) {
        const ps: Player[] = valid.map((name, i) => ({ id: String(i), name, timeline: [] }))
        setLocalPlayers(ps); setLocalShared([songs[0]]); setLocalCurrent(songs[1]); setLocalDeck(songs.slice(2))
        setLocalScores(Object.fromEntries(ps.map(p => [p.id, 0]))); setLocalFailed([])
      } else {
        const ps: Player[] = valid.map((name, i) => ({ id: String(i), name, timeline: [songs[i]] }))
        setLocalPlayers(ps); setLocalDeck(songs.slice(valid.length + 1)); setLocalCurrent(songs[valid.length])
      }
      setLocalTurn(0); setLocalReveal(null); setPhase('game')
      return
    }
    void run(async () => {
      await mutate(draft => {
        if (draft.phase !== 'lobby' || draft.hostId !== myId) return false
        const songs = shuffle(roomService.filterSongs(draft.filters))
        if (songs.length < draft.players.length + 1) return false
        dealGame(draft, songs)
        return true
      })
    })
  }

  // ---------- Vista de partida (online o demo) ----------
  const players = online && room ? room.players : localPlayers
  const turn = online && room ? room.turn : localTurn
  const current = online && room ? room.current : localCurrent
  const reveal = online && room ? room.reveal : localReveal
  const deck = online && room ? room.deck : localDeck
  const targetCards = online && room ? room.targetCards : target
  const me = players.find(p => p.id === myId)
  const isHost = online && room ? room.hostId === myId : true
  const myTurn = !online || players[turn]?.id === myId
  const shownPlayer = online ? me : players[turn]
  const mode: GameMode = online && room ? (room.mode ?? 'clasico') : (competitive ? 'competitivo' : 'clasico')
  const isCompetitive = mode === 'competitivo'
  const sharedTimeline = online && room ? (room.sharedTimeline ?? []) : localShared
  const scores = online && room ? (room.scores ?? {}) : localScores
  const failedIds = online && room ? (room.failedIds ?? []) : localFailed
  const iFailed = online ? failedIds.includes(myId) : false
  const canAttempt = isCompetitive && !reveal && (online ? !iFailed : true)

  const togglePlay = () => {
    if (!current) return
    if (!audioRef.current) audioRef.current = new Audio()
    const a = audioRef.current
    if (playing) { a.pause(); setPlaying(false) }
    else { if (a.src !== current.previewUrl) a.src = current.previewUrl; void a.play(); setPlaying(true); a.onended = () => setPlaying(false) }
  }

  const placementOk = (timeline: Song[], slot: number, song: Song) => {
    const before = slot === 0 ? -Infinity : timeline[slot - 1].year
    const after = slot === timeline.length ? Infinity : timeline[slot].year
    return song.year >= before && song.year <= after
  }

  const place = (slot: number) => {
    if (!current || reveal || !myTurn) return
    stopAudio()
    if (!online) {
      const tl = localPlayers[localTurn].timeline
      const ok = placementOk(tl, slot, current)
      if (ok) {
        const next = [...localPlayers]
        next[localTurn] = { ...next[localTurn], timeline: [...tl.slice(0, slot), current, ...tl.slice(slot)] }
        setLocalPlayers(next)
      }
      setLocalReveal({ ok, song: current })
      return
    }
    void run(async () => {
      await mutate(draft => {
        if (draft.phase !== 'game' || draft.reveal || !draft.current) return false
        const player = draft.players[draft.turn]
        if (!player || player.id !== myId) return false
        const ok = placementOk(player.timeline, slot, draft.current)
        if (ok) player.timeline = [...player.timeline.slice(0, slot), draft.current, ...player.timeline.slice(slot)]
        draft.reveal = { ok, song: draft.current, playerId: myId }
        return true
      })
    })
  }

  // ---------- Modo competitivo ----------
  // Avanza a la siguiente canción (o fin). Guardado por el id de la canción
  // revelada: si otro móvil ya avanzó, este intento no hace nada.
  const advanceCompetitive = (draft: RoomState, revealSongId: string): boolean => {
    if (draft.phase !== 'game' || !draft.reveal || draft.reveal.song.id !== revealSongId) return false
    const best = Math.max(0, ...draft.players.map(p => draft.scores?.[p.id] ?? 0))
    if (best >= draft.targetCards || draft.deck.length === 0) { draft.phase = 'end'; return true }
    draft.current = draft.deck[0]
    draft.deck = draft.deck.slice(1)
    draft.reveal = null
    draft.failedIds = []
    return true
  }

  const placeCompetitive = (slot: number) => {
    if (!current || reveal) return
    stopAudio(); setNotice('')
    if (!online) {
      // Demo: intenta el jugador de turno sobre la línea compartida.
      const player = localPlayers[localTurn]
      if (!player || localFailed.includes(player.id)) return
      if (placementOk(localShared, slot, current)) {
        setLocalShared([...localShared.slice(0, slot), current, ...localShared.slice(slot)])
        setLocalScores({ ...localScores, [player.id]: (localScores[player.id] ?? 0) + 1 })
        setLocalReveal({ ok: true, song: current, playerId: player.id })
      } else {
        const failed = [...localFailed, player.id]
        setLocalFailed(failed)
        if (failed.length >= localPlayers.length) {
          setLocalReveal({ ok: false, song: current, playerId: '' })
        } else {
          // Pasa el intento al siguiente que no haya fallado.
          let next = localTurn
          do { next = (next + 1) % localPlayers.length } while (failed.includes(localPlayers[next].id))
          setLocalTurn(next)
        }
      }
      return
    }
    const songId = current.id
    void run(async () => {
      const done = await mutate(draft => {
        // Carrera: si la canción ya cambió (otro acertó antes), no penalizar.
        if (draft.phase !== 'game' || draft.reveal || !draft.current || draft.current.id !== songId) return false
        if ((draft.failedIds ?? []).includes(myId)) return false
        const shared = draft.sharedTimeline ?? []
        if (placementOk(shared, slot, draft.current)) {
          draft.sharedTimeline = [...shared.slice(0, slot), draft.current, ...shared.slice(slot)]
          draft.scores = { ...(draft.scores ?? {}), [myId]: (draft.scores?.[myId] ?? 0) + 1 }
          draft.reveal = { ok: true, song: draft.current, playerId: myId }
        } else {
          draft.failedIds = [...(draft.failedIds ?? []), myId]
          if (draft.failedIds.length >= draft.players.length) {
            draft.reveal = { ok: false, song: draft.current, playerId: '' }
          }
        }
        return true
      })
      if (!done) setNotice('Esa canción ya se resolvió: otro jugador acertó antes. Sin penalización, a por la siguiente.')
    })
  }

  const nextCompetitive = () => {
    if (!reveal) return
    if (!online) {
      const best = Math.max(0, ...localPlayers.map(p => localScores[p.id] ?? 0))
      if (best >= target || localDeck.length === 0) { setPhase('end'); return }
      setLocalCurrent(localDeck[0]); setLocalDeck(localDeck.slice(1))
      setLocalReveal(null); setLocalFailed([])
      setLocalTurn((localTurn + 1) % localPlayers.length)
      return
    }
    const songId = reveal.song.id
    void mutate(draft => advanceCompetitive(draft, songId))
  }

  // En competitivo online, tras el revelado avanza solo a los 6 segundos,
  // sin depender del anfitrión: cualquier móvil puede disparar el avance y
  // el control de versión hace que solo cuente el primero.
  const revealSongId = online && room?.mode === 'competitivo' ? room.reveal?.song.id : undefined
  useEffect(() => {
    if (!revealSongId) return
    const timer = setTimeout(() => { void mutate(draft => advanceCompetitive(draft, revealSongId)) }, 6000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealSongId])

  const nextTurn = () => {
    if (!online) {
      if (localPlayers[localTurn].timeline.length >= target || localDeck.length === 0) { setPhase('end'); return }
      setLocalCurrent(localDeck[0]); setLocalDeck(localDeck.slice(1)); setLocalReveal(null)
      setLocalTurn((localTurn + 1) % localPlayers.length)
      return
    }
    void run(async () => {
      await mutate(draft => {
        if (draft.phase !== 'game' || !draft.reveal) return false
        if (draft.players[draft.turn]?.id !== myId && draft.hostId !== myId) return false
        if (draft.players[draft.turn].timeline.length >= draft.targetCards || draft.deck.length === 0) {
          draft.phase = 'end'
          return true
        }
        draft.current = draft.deck[0]
        draft.deck = draft.deck.slice(1)
        draft.reveal = null
        draft.turn = (draft.turn + 1) % draft.players.length
        return true
      })
    })
  }

  const backToLobby = () => {
    void run(async () => {
      await mutate(draft => {
        if (draft.hostId !== myId) return false
        draft.phase = 'lobby'
        draft.players = draft.players.map(p => ({ ...p, timeline: [] }))
        draft.deck = []; draft.current = null; draft.reveal = null; draft.turn = 0
        draft.sharedTimeline = []; draft.scores = {}; draft.failedIds = []
        return true
      })
    })
  }

  const leaveRoom = () => {
    const doLeave = () => {
      unsubscribeRef.current?.(); unsubscribeRef.current = null
      roomRef.current = null; codeRef.current = ''
      setRoom(null); setCode(''); setMyId(''); setLive(false); setError('')
      try { localStorage.removeItem(LAST_ROOM_KEY) } catch { /* sin almacenamiento */ }
      setPhase('home')
    }
    if (online && room?.phase === 'lobby' && room.players.length > 1) {
      void run(async () => {
        await mutate(draft => {
          draft.players = draft.players.filter(p => p.id !== myId)
          // Si se va el anfitrión, el mando pasa al siguiente jugador.
          if (draft.hostId === myId && draft.players.length) draft.hostId = draft.players[0].id
          return true
        })
        doLeave()
      })
    } else doLeave()
  }

  const winner = isCompetitive
    ? [...players].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0))[0]
    : [...players].sort((a, b) => b.timeline.length - a.timeline.length)[0]
  const filterField = (label: string, field: keyof Filters, all: string) => (
    <label className="field">{label}
      <select value={filters[field]} onChange={e => setFilters({ ...filters, [field]: e.target.value })}>
        <option value={all}>{all} ({roomService.filterSongs({ ...filters, [field]: all }).length})</option>
        {roomService.counts(field).map(({ value, count }) => (
          <option key={value} value={value} disabled={count < 3}>{value} ({count}){count < 3 ? ' — muy pocas' : ''}</option>
        ))}
      </select>
    </label>
  )

  const shareBlock = (
    <>
      <p className="code">{code}</p>
      <label className="field">Enlace para unirse
        <input id="share-link" readOnly value={shareUrl} onFocus={e => e.target.select()} />
      </label>
      <div className="share-row">
        <button onClick={copyLink}>{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>
        {canShare && <button onClick={shareLink}>Compartir</button>}
      </div>
    </>
  )

  return (
    <main className="app">
      <header><h1>Hitster</h1><p>Coloca cada canción en tu línea de tiempo · v1.6</p></header>
      {error && <p className="error" role="alert">{error}</p>}

      {phase === 'home' && (
        <section className="card">
          <button className="primary big" onClick={() => setPhase('create')}>Crear sala</button>
          <button className="big" onClick={() => setPhase('join')}>Unirse con código</button>
          <p className="hint">{online
            ? 'Crea una sala y comparte el enlace: cada jugador entra desde su móvil a la misma partida.'
            : 'Modo demo en el mismo dispositivo, varios jugadores por turnos. Las salas entre móviles necesitan Supabase configurado.'}</p>
        </section>
      )}

      {phase === 'create' && (
        <section className="card">
          <h2>Crear sala</h2>
          <label className="field">Tu nombre<input value={hostName} onChange={e => setHostName(e.target.value)} placeholder="Mina Harker" /></label>
          <h3>Categorías</h3>
          {filterField('Género', 'genre', 'Todos')}
          {filterField('País', 'country', 'Todos')}
          {filterField('Idioma', 'language', 'Todos')}
          {filterField('Generación / década', 'decade', 'Todas')}
          <p className={enough ? 'ok' : 'warn'}>
            {filtered.length} canciones con estos filtros{enough ? '' : ` — hacen falta al menos ${MIN_SONGS}, amplía las categorías`}
          </p>
          <label className="field check">
            <input type="checkbox" checked={competitive} onChange={e => setCompetitive(e.target.checked)} />
            Modo competitivo
          </label>
          <p className="hint">{competitive
            ? 'Una sola línea de tiempo compartida y las mismas canciones para todos, sin turnos: el primero que acierte la posición se lleva el punto. Si fallas, quedas bloqueado en esa canción.'
            : 'Clásico: cada jugador construye su propia línea de tiempo por turnos.'}</p>
          <label className="field">{competitive ? 'Aciertos para ganar' : 'Cartas para ganar'}
            <select value={target} onChange={e => setTarget(Number(e.target.value))}>
              {[5, 8, 10].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="primary big" disabled={!enough || busy} onClick={createRoom}>{busy ? 'Creando…' : 'Crear sala'}</button>
          <button onClick={() => setPhase('home')}>Volver</button>
        </section>
      )}

      {phase === 'join' && (
        <section className="card">
          <h2>Unirse a una sala</h2>
          <label className="field">Código de sala<input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())} placeholder="ABC12" maxLength={5} /></label>
          <label className="field">Tu nombre<input value={joinName} onChange={e => setJoinName(e.target.value)} placeholder="Mina Harker" /></label>
          <p className="hint">{online
            ? 'Entrarás en la misma sala que tus amigos, desde tu móvil.'
            : 'Sin Supabase configurado, el código abre una sala de espera local en este dispositivo.'}</p>
          <button className="primary big" disabled={joinCode.length < 4 || busy} onClick={joinRoom}>{busy ? 'Entrando…' : 'Entrar'}</button>
          <button onClick={() => setPhase('home')}>Volver</button>
        </section>
      )}

      {phase === 'lobby' && (
        <section className="card">
          <h2>Sala de espera</h2>
          {shareBlock}
          {online && room ? (
            <>
              <p className="hint">{live ? 'Conectado en vivo. ' : 'Conectando… '}Comparte el enlace o el código y espera a que entren.</p>
              <h3>Jugadores ({room.players.length}/{MAX_PLAYERS})</h3>
              <div className="score">
                {room.players.map(p => (
                  <span key={p.id} className={p.id === myId ? 'active' : ''}>
                    {p.name}{p.id === room.hostId ? ' · anfitrión' : ''}{p.id === myId ? ' · tú' : ''}
                  </span>
                ))}
              </div>
              <p className="hint">{room.mode === 'competitivo' ? 'Modo competitivo · ' : ''}{roomService.filterSongs(room.filters).length} canciones · gana quien llegue a {room.targetCards} {room.mode === 'competitivo' ? 'aciertos' : 'cartas'}</p>
              {isHost
                ? <button className="primary big" disabled={busy} onClick={startGame}>Empezar partida</button>
                : <p className="hint">Esperando a que el anfitrión empiece la partida…</p>}
              <button onClick={leaveRoom}>Salir de la sala</button>
            </>
          ) : (
            <>
              <p className="hint">Comparte el enlace o el código. En la demo, añade aquí a los jugadores que jugarán en este dispositivo.</p>
              {names.map((n, i) => (
                <label className="field" key={i}>Jugador {i + 1}
                  <input value={n} onChange={e => setNames(names.map((x, j) => j === i ? e.target.value : x))} placeholder="Mina Harker" />
                </label>
              ))}
              {names.length < MAX_PLAYERS && <button onClick={() => setNames([...names, ''])}>Añadir jugador</button>}
              <p className="hint">{competitive ? 'Modo competitivo · ' : ''}{filtered.length} canciones · gana quien llegue a {target} {competitive ? 'aciertos' : 'cartas'}</p>
              <button className="primary big" disabled={!enough || names.every(n => !n.trim())} onClick={startGame}>Empezar partida</button>
            </>
          )}
        </section>
      )}

      {phase === 'game' && current && isCompetitive && (
        <section className="card">
          <div className="score">{players.map(p => (
            <span key={p.id} className={!online && players[turn]?.id === p.id && !reveal ? 'active' : ''}>
              {p.name}: {scores[p.id] ?? 0}{failedIds.includes(p.id) && !reveal ? ' · falló' : ''}
            </span>
          ))}</div>
          <h2>Modo competitivo</h2>
          <p className="hint">Misma canción y misma línea para todos. Gana quien primero acierte {targetCards} posiciones.</p>
          {notice && <p className="hint">{notice}</p>}
          {!reveal && (
            <button className="primary big" onClick={togglePlay}>
              {playing ? 'Pausar fragmento' : 'Escuchar fragmento'}
            </button>
          )}
          {!reveal && online && iFailed && <p className="hint">Has fallado esta canción: bloqueado hasta la siguiente. Espera a que alguien acierte o fallen todos.</p>}
          {!reveal && !online && players[turn] && <p className="hint">Intenta {players[turn].name}: pasa el dispositivo y coloca la carta en la línea compartida.</p>}
          {reveal && (
            <div className={reveal.ok ? 'reveal ok' : 'reveal bad'}>
              <strong>{reveal.ok
                ? `Punto para ${players.find(p => p.id === reveal.playerId)?.name ?? 'alguien'}`
                : 'Nadie acertó: carta descartada'}</strong>
              <p>{reveal.song.title} — {reveal.song.artist} ({reveal.song.year})</p>
              <button className="primary big" disabled={busy} onClick={nextCompetitive}>
                {Math.max(0, ...players.map(p => scores[p.id] ?? 0)) >= targetCards || deck.length === 0 ? 'Ver resultado' : 'Siguiente canción'}
              </button>
              {online && <p className="hint">Avanza solo en unos segundos si nadie pulsa.</p>}
            </div>
          )}
          <h3>Línea de tiempo compartida</h3>
          <div className="timeline">
            {sharedTimeline.map((s, i) => (
              <div key={s.id} className="tl-row">
                {canAttempt && <button className="slot" disabled={busy} onClick={() => placeCompetitive(i)}>Colocar aquí</button>}
                <div className="song-card"><strong>{s.year}</strong><span>{s.title}</span><small>{s.artist}</small></div>
              </div>
            ))}
            {canAttempt && <button className="slot" disabled={busy} onClick={() => placeCompetitive(sharedTimeline.length)}>Colocar aquí</button>}
          </div>
          {online && <button onClick={leaveRoom}>Salir de la sala</button>}
        </section>
      )}

      {phase === 'game' && current && !isCompetitive && players[turn] && (
        <section className="card">
          <div className="score">{players.map((p, i) => <span key={p.id} className={i === turn ? 'active' : ''}>{p.name}: {p.timeline.length}</span>)}</div>
          <h2>{myTurn ? 'Tu turno' : `Turno de ${players[turn].name}`}</h2>
          {!reveal && (
            <button className="primary big" onClick={togglePlay}>
              {playing ? 'Pausar fragmento' : myTurn ? 'Escuchar fragmento' : 'Escuchar fragmento (opcional)'}
            </button>
          )}
          {!reveal && !myTurn && <p className="hint">Espera a que {players[turn].name} coloque la carta en su línea.</p>}
          {reveal && (
            <div className={reveal.ok ? 'reveal ok' : 'reveal bad'}>
              <strong>{reveal.ok
                ? (myTurn ? 'Correcto, la carta es tuya' : `Correcto, la carta es de ${players[turn].name}`)
                : 'No encaja ahí'}</strong>
              <p>{reveal.song.title} — {reveal.song.artist} ({reveal.song.year})</p>
              {(myTurn || isHost)
                ? <button className="primary big" disabled={busy} onClick={nextTurn}>
                    {players[turn].timeline.length >= targetCards || deck.length === 0 ? 'Ver resultado' : 'Siguiente turno'}
                  </button>
                : <p className="hint">Esperando al siguiente turno…</p>}
            </div>
          )}
          <h3>{online ? 'Tu línea de tiempo' : `Línea de tiempo de ${players[turn].name}`}</h3>
          {shownPlayer && (
            <div className="timeline">
              {shownPlayer.timeline.map((s, i) => (
                <div key={s.id} className="tl-row">
                  {!reveal && myTurn && <button className="slot" disabled={busy} onClick={() => place(i)}>Colocar aquí</button>}
                  <div className="song-card"><strong>{s.year}</strong><span>{s.title}</span><small>{s.artist}</small></div>
                </div>
              ))}
              {!reveal && myTurn && <button className="slot" disabled={busy} onClick={() => place(shownPlayer.timeline.length)}>Colocar aquí</button>}
            </div>
          )}
          {online && <button onClick={leaveRoom}>Salir de la sala</button>}
        </section>
      )}

      {phase === 'end' && winner && (
        <section className="card">
          <h2>Fin de la partida</h2>
          <p className="winner">Gana {winner.name} con {isCompetitive ? `${scores[winner.id] ?? 0} aciertos` : `${winner.timeline.length} cartas`}</p>
          {players.map(p => <p key={p.id}>{p.name}: {isCompetitive ? `${scores[p.id] ?? 0} aciertos` : `${p.timeline.length} cartas`}</p>)}
          {online
            ? <>
                {isHost && <button className="primary big" disabled={busy} onClick={backToLobby}>Jugar otra vez en esta sala</button>}
                {!isHost && <p className="hint">El anfitrión puede volver a la sala de espera para otra partida.</p>}
                <button onClick={leaveRoom}>Salir de la sala</button>
              </>
            : <button className="primary big" onClick={() => setPhase('home')}>Jugar otra vez</button>}
        </section>
      )}
    </main>
  )
}
