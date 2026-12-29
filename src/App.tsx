import { useEffect, useMemo, useRef, useState } from 'react'
import type { Filters, Phase, Player, Song } from './types'
import { roomService } from './services/roomService'

const MIN_SONGS = 15
const shuffle = <T,>(a: T[]) => [...a].sort(() => Math.random() - 0.5)

const ROOM_PARAM = 'sala'
const roomFromUrl = () => new URLSearchParams(window.location.search).get(ROOM_PARAM)?.toUpperCase().slice(0, 5) ?? ''

export default function App() {
  const [phase, setPhase] = useState<Phase>(() => roomFromUrl() ? 'join' : 'home')
  const [hostName, setHostName] = useState('')
  const [filters, setFilters] = useState<Filters>({ genre: 'Todos', country: 'Todos', language: 'Todos', decade: 'Todas' })
  const [target, setTarget] = useState(10)
  const [code, setCode] = useState('')
  const [joinCode, setJoinCode] = useState(roomFromUrl)
  const [joinName, setJoinName] = useState('')
  const [copied, setCopied] = useState(false)
  const [names, setNames] = useState<string[]>(['', ''])
  const [players, setPlayers] = useState<Player[]>([])
  const [deck, setDeck] = useState<Song[]>([])
  const [turn, setTurn] = useState(0)
  const [current, setCurrent] = useState<Song | null>(null)
  const [reveal, setReveal] = useState<{ ok: boolean; song: Song } | null>(null)
  const [playing, setPlaying] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has(ROOM_PARAM)) {
      const url = new URL(window.location.href)
      url.searchParams.delete(ROOM_PARAM)
      window.history.replaceState(null, '', url)
    }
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
      await navigator.share({ title: 'Hitster Web', text: `Únete a mi sala de Hitster Web con el código ${code}`, url: shareUrl })
    } catch { /* el usuario canceló el menú de compartir */ }
  }

  const filtered = useMemo(() => roomService.filterSongs(filters), [filters])
  const enough = filtered.length >= MIN_SONGS

  const createRoom = () => { setCode(roomService.createRoomCode()); setNames([hostName || 'Jugador 1', '']); setPhase('lobby') }

  const startGame = () => {
    const valid = names.map(n => n.trim()).filter(Boolean)
    if (valid.length < 1 || !enough) return
    const songs = shuffle(filtered)
    const ps: Player[] = valid.map((name, i) => ({ id: String(i), name, timeline: [songs[i]] }))
    setPlayers(ps); setDeck(songs.slice(valid.length + 1)); setCurrent(songs[valid.length])
    setTurn(0); setReveal(null); setPhase('game')
  }

  const togglePlay = () => {
    if (!current) return
    if (!audioRef.current) audioRef.current = new Audio()
    const a = audioRef.current
    if (playing) { a.pause(); setPlaying(false) }
    else { if (a.src !== current.previewUrl) a.src = current.previewUrl; a.play(); setPlaying(true); a.onended = () => setPlaying(false) }
  }

  const place = (slot: number) => {
    if (!current || reveal) return
    audioRef.current?.pause(); setPlaying(false)
    const tl = players[turn].timeline
    const before = slot === 0 ? -Infinity : tl[slot - 1].year
    const after = slot === tl.length ? Infinity : tl[slot].year
    const ok = current.year >= before && current.year <= after
    if (ok) {
      const next = [...players]
      next[turn] = { ...next[turn], timeline: [...tl.slice(0, slot), current, ...tl.slice(slot)] }
      setPlayers(next)
    }
    setReveal({ ok, song: current })
  }

  const nextTurn = () => {
    if (players[turn].timeline.length >= target || deck.length === 0) { setPhase('end'); return }
    setCurrent(deck[0]); setDeck(deck.slice(1)); setReveal(null)
    setTurn((turn + 1) % players.length)
    if (audioRef.current) audioRef.current.src = ''
  }

  const winner = [...players].sort((a, b) => b.timeline.length - a.timeline.length)[0]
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

  return (
    <main className="app">
      <header><h1>Hitster Web</h1><p>Coloca cada canción en tu línea de tiempo</p></header>

      {phase === 'home' && (
        <section className="card">
          <button className="primary big" onClick={() => setPhase('create')}>Crear sala</button>
          <button className="big" onClick={() => setPhase('join')}>Unirse con código</button>
          <p className="hint">Fase 1: modo demo en el mismo dispositivo, varios jugadores por turnos. Las salas entre móviles llegan en la fase 2 con Supabase.</p>
        </section>
      )}

      {phase === 'create' && (
        <section className="card">
          <h2>Crear sala</h2>
          <label className="field">Tu nombre<input value={hostName} onChange={e => setHostName(e.target.value)} placeholder="Iván" /></label>
          <h3>Categorías</h3>
          {filterField('Género', 'genre', 'Todos')}
          {filterField('País', 'country', 'Todos')}
          {filterField('Idioma', 'language', 'Todos')}
          {filterField('Generación / década', 'decade', 'Todas')}
          <p className={enough ? 'ok' : 'warn'}>
            {filtered.length} canciones con estos filtros{enough ? '' : ` — hacen falta al menos ${MIN_SONGS}, amplía las categorías`}
          </p>
          <label className="field">Cartas para ganar
            <select value={target} onChange={e => setTarget(Number(e.target.value))}>
              {[5, 8, 10].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="primary big" disabled={!enough} onClick={createRoom}>Crear sala</button>
          <button onClick={() => setPhase('home')}>Volver</button>
        </section>
      )}

      {phase === 'join' && (
        <section className="card">
          <h2>Unirse a una sala</h2>
          <label className="field">Código de sala<input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())} placeholder="ABC12" maxLength={5} /></label>
          <label className="field">Tu nombre<input value={joinName} onChange={e => setJoinName(e.target.value)} placeholder="Iván" /></label>
          <p className="hint">En la fase 1 las salas entre dispositivos aún no están conectadas: el código se acepta y pasas a la sala de espera local. En la fase 2 este código unirá móviles vía Supabase.</p>
          <button className="primary big" disabled={joinCode.length < 4} onClick={() => { setCode(joinCode); setNames([joinName.trim() || 'Jugador 1', '']); setPhase('lobby') }}>Entrar</button>
          <button onClick={() => setPhase('home')}>Volver</button>
        </section>
      )}

      {phase === 'lobby' && (
        <section className="card">
          <h2>Sala de espera</h2>
          <p className="code">{code}</p>
          <label className="field">Enlace para unirse
            <input id="share-link" readOnly value={shareUrl} onFocus={e => e.target.select()} />
          </label>
          <div className="share-row">
            <button onClick={copyLink}>{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>
            {canShare && <button onClick={shareLink}>Compartir</button>}
          </div>
          <p className="hint">Comparte el enlace o el código. En la demo, añade aquí a los jugadores que jugarán en este dispositivo.</p>
          {names.map((n, i) => (
            <label className="field" key={i}>Jugador {i + 1}
              <input value={n} onChange={e => setNames(names.map((x, j) => j === i ? e.target.value : x))} />
            </label>
          ))}
          {names.length < 8 && <button onClick={() => setNames([...names, ''])}>Añadir jugador</button>}
          <p className="hint">{filtered.length} canciones · gana quien llegue a {target} cartas</p>
          <button className="primary big" disabled={!enough || names.every(n => !n.trim())} onClick={startGame}>Empezar partida</button>
        </section>
      )}

      {phase === 'game' && current && (
        <section className="card">
          <div className="score">{players.map((p, i) => <span key={p.id} className={i === turn ? 'active' : ''}>{p.name}: {p.timeline.length}</span>)}</div>
          <h2>Turno de {players[turn].name}</h2>
          {!reveal && <button className="primary big" onClick={togglePlay}>{playing ? 'Pausar fragmento' : 'Escuchar fragmento'}</button>}
          {reveal && (
            <div className={reveal.ok ? 'reveal ok' : 'reveal bad'}>
              <strong>{reveal.ok ? 'Correcto, la carta es tuya' : 'No encaja ahí'}</strong>
              <p>{reveal.song.title} — {reveal.song.artist} ({reveal.song.year})</p>
              <button className="primary big" onClick={nextTurn}>Siguiente turno</button>
            </div>
          )}
          <h3>Tu línea de tiempo</h3>
          <div className="timeline">
            {players[turn].timeline.map((s, i) => (
              <div key={s.id} className="tl-row">
                {!reveal && <button className="slot" onClick={() => place(i)}>Colocar aquí</button>}
                <div className="song-card"><strong>{s.year}</strong><span>{s.title}</span><small>{s.artist}</small></div>
              </div>
            ))}
            {!reveal && <button className="slot" onClick={() => place(players[turn].timeline.length)}>Colocar aquí</button>}
          </div>
        </section>
      )}

      {phase === 'end' && winner && (
        <section className="card">
          <h2>Fin de la partida</h2>
          <p className="winner">Gana {winner.name} con {winner.timeline.length} cartas</p>
          {players.map(p => <p key={p.id}>{p.name}: {p.timeline.length} cartas</p>)}
          <button className="primary big" onClick={() => setPhase('home')}>Jugar otra vez</button>
        </section>
      )}
    </main>
  )
}
