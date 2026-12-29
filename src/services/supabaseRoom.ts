import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { RoomState } from '../types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Sin variables de entorno la app sigue en modo demo local. */
export const supabaseConfigured = Boolean(url && anonKey)

let client: SupabaseClient | null = null
function supabase(): SupabaseClient {
  if (!url || !anonKey) throw new Error('Supabase no está configurado')
  if (!client) client = createClient(url, anonKey)
  return client
}

interface RoomRow { code: string; state: RoomState }

const friendly = (message: string) =>
  /relation .*rooms.* does not exist|Could not find the table/i.test(message)
    ? 'La tabla de salas aún no existe en Supabase: hay que ejecutar supabase/schema.sql en el editor SQL.'
    : message

/** Crea la sala. Devuelve false si el código ya existía (reintentar con otro). */
export async function createRoom(code: string, state: RoomState): Promise<boolean> {
  const { error } = await supabase().from('rooms').insert({ code, state })
  if (!error) return true
  if (error.code === '23505') return false // clave duplicada: código ocupado
  throw new Error(friendly(error.message))
}

export async function fetchRoom(code: string): Promise<RoomState | null> {
  const { data, error } = await supabase()
    .from('rooms').select('code,state').eq('code', code).maybeSingle<RoomRow>()
  if (error) throw new Error(friendly(error.message))
  return data?.state ?? null
}

/**
 * Actualiza el estado solo si nadie lo ha cambiado desde que lo leímos
 * (control de concurrencia optimista con el número de versión).
 * Devuelve el nuevo estado, o null si hubo conflicto y toca recargar.
 */
export async function updateRoomState(
  code: string, expectedVersion: number, next: RoomState,
): Promise<RoomState | null> {
  const { data, error } = await supabase()
    .from('rooms')
    .update({ state: next, updated_at: new Date().toISOString() })
    .eq('code', code)
    .filter('state->>version', 'eq', String(expectedVersion))
    .select('code,state')
  if (error) throw new Error(friendly(error.message))
  const rows = (data ?? []) as RoomRow[]
  return rows.length ? rows[0].state : null
}

/** Suscripción realtime a los cambios de una sala. Devuelve función para cancelar. */
export function subscribeRoom(
  code: string,
  onState: (state: RoomState) => void,
  onStatus: (live: boolean) => void,
): () => void {
  const channel = supabase()
    .channel(`room-${code}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `code=eq.${code}` },
      payload => {
        const row = payload.new as RoomRow
        if (row?.state) onState(row.state)
      },
    )
    .subscribe(status => onStatus(status === 'SUBSCRIBED'))
  return () => { void supabase().removeChannel(channel) }
}
