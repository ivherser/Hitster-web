export interface Song { id:string; title:string; artist:string; year:number; previewUrl:string; genre:string; country:string; language:string; decade:string; artwork:string }
export interface Filters { genre:string; country:string; language:string; decade:string }
export interface Player { id:string; name:string; timeline:Song[] }
export interface RoomConfig { hostName:string; filters:Filters; targetCards:number }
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
  reveal: { ok: boolean; song: Song; playerId: string } | null
}
