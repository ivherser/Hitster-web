import type { Filters, Song } from '../types'
import catalog from '../data/catalog.json'

export const ALL_SONGS = catalog as Song[]

/** Capa de datos de sala. Fase 1: implementación local (mismo dispositivo).
 *  Fase 2: sustituir por SupabaseRoomService con la misma interfaz,
 *  usando VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. */
export interface RoomService {
  createRoomCode(): string
  filterSongs(filters: Filters): Song[]
  counts(field: keyof Filters): { value: string; count: number }[]
}

export class LocalRoomService implements RoomService {
  createRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    return Array.from({length:5}, () => chars[Math.floor(Math.random()*chars.length)]).join('')
  }
  filterSongs(f: Filters): Song[] {
    return ALL_SONGS.filter(s =>
      (f.genre==='Todos'||s.genre===f.genre) &&
      (f.country==='Todos'||s.country===f.country) &&
      (f.language==='Todos'||s.language===f.language) &&
      (f.decade==='Todas'||s.decade===f.decade))
  }
  counts(field: keyof Filters) {
    const map = new Map<string,number>()
    for (const s of ALL_SONGS) map.set(s[field], (map.get(s[field])??0)+1)
    return [...map.entries()].map(([value,count])=>({value,count})).sort((a,b)=>a.value.localeCompare(b.value))
  }
}
export const roomService: RoomService = new LocalRoomService()
