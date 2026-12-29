export interface Song { id:string; title:string; artist:string; year:number; previewUrl:string; genre:string; country:string; language:string; decade:string; artwork:string }
export interface Filters { genre:string; country:string; language:string; decade:string }
export interface Player { id:string; name:string; timeline:Song[] }
export type GameMode = 'clasico'|'competitivo'
export interface RoomConfig { hostName:string; filters:Filters; targetCards:number; mode:GameMode }
export type Phase = 'home'|'create'|'join'|'lobby'|'game'|'end'

/** Estado completo de una sala online, guardado como jsonb en Supabase.
 *  Limitación fase 2: viaja entero a todos los clientes, incluido el año de
 *  la carta actual; la interfaz no lo muestra hasta el revelado. */
export interface RoomState {
  version: number
  phase: 'lobby'|'game'|'end'
  hostId: string
  filters: Filters
  targetCards: number
  players: Player[]
  deck: Song[]
  current: Song | null
  turn: number
  /** Modo de juego; salas antiguas sin el campo se tratan como clásico. */
  mode?: GameMode
  /** Competitivo: línea de tiempo única compartida por toda la sala. */
  sharedTimeline?: Song[]
  /** Competitivo: aciertos por id de jugador. */
  scores?: Record<string, number>
  /** Competitivo: jugadores que ya fallaron la canción actual (bloqueados hasta la siguiente). */
  failedIds?: string[]
  reveal: { ok: boolean; song: Song; playerId: string } | null
}
