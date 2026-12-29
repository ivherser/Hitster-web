export interface Song { id:string; title:string; artist:string; year:number; previewUrl:string; genre:string; country:string; language:string; decade:string; artwork:string }
export interface Filters { genre:string; country:string; language:string; decade:string }
export interface Player { id:string; name:string; timeline:Song[] }
export interface RoomConfig { hostName:string; filters:Filters; targetCards:number }
export type Phase = 'home'|'create'|'join'|'lobby'|'game'|'end'
