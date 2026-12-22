import type { Mode } from './modes';
import type { Snapshot } from './trainer';

export type Stats = {
  games: number; hits: number; misses: number; totalMs: number; activeMs: number;
  best?: number; slowest?: number; wins: number; draws: number; battles: number;
};
export type Session = {
  date:number; mode:Mode; stats:Stats; times:number[]; seat:number;
  points?:number[]; opponents?:string[];
};
export type Player = { history?:Session[]; id: string; name: string; games: Partial<Record<Mode, Stats>> };
export type Library = { language?:'cs'|'en'; nextId?:number; players: Player[]; showResults: boolean };
export const empty: Stats = { games:0, hits:0, misses:0, totalMs:0, activeMs:0, wins:0, draws:0, battles:0 };

export function combine(a: Stats, b: Stats): Stats {
  const best = Math.min(a.best ?? Infinity, b.best ?? Infinity);
  return {
    games:a.games+b.games, hits:a.hits+b.hits, misses:a.misses+b.misses,
    totalMs:a.totalMs+b.totalMs, activeMs:a.activeMs+b.activeMs,
    best:Number.isFinite(best)?best:undefined, slowest:Math.max(a.slowest??0,b.slowest??0),
    wins:a.wins+b.wins, draws:a.draws+b.draws, battles:a.battles+b.battles,
  };
}

export function summarize(result: Snapshot, seat: number): Stats {
  const {battle, misses, elapsedMs} = result;
  const times = battle ? battle.times[seat] : result.scores;
  const max = battle && Math.max(...battle.points);
  const leader = battle && battle.points[seat] === max;
  const tied = leader && battle.points.filter(p=>p===max).length > 1;
  return {
    games:1, activeMs:elapsedMs??0, hits:times.length, misses:battle?0:misses,
    totalMs:times.reduce((a,b)=>a+b,0),
    best:times.length?times.reduce((a,b)=>Math.min(a,b)):undefined,
    slowest:times.length?times.reduce((a,b)=>Math.max(a,b)):undefined,
    battles:battle?1:0, wins:leader && !tied?1:0, draws:tied?1:0,
  };
}

export function record(data: Library, ids: string[], result: Snapshot): Library {
  const mode = result.lastMode;
  if (!mode || !ids.some(Boolean) || !(result.scores.length || result.misses || result.battle?.points.some(Boolean))) return data;
  const date = Date.now();
  return {...data, players:data.players.map(player=>{
    const seat = ids.indexOf(player.id);
    if (seat < 0) return player;
    const summary = summarize(result,seat);
    const stats = combine(player.games[mode]??empty, summary);
    const session:Session = {date,mode,seat,stats:summary,times:result.battle?.times[seat]??result.scores};
    if (result.battle) {
      session.points = result.battle.points;
      session.opponents = ids;
    }
    return {...player, history:[session,...(player.history??[])], games:{...player.games,[mode]:stats}};
  })};
}

export function addProfile(data: Library, name: string) {
  const next = data.nextId ?? data.players.reduce((n,p)=>Math.max(n,Number(p.id)+1),1);
  const player:Player = {id:String(next),name,games:{},history:[]};
  return {player, data:{...data,nextId:next+1,players:[...data.players,player]}};
}

export function removeProfile(data: Library, id: string): Library {
  const players = data.players.filter(p=>p.id!==id).map(p=>({...p,
    history:p.history?.map(row=>row.opponents?.includes(id)
      ? {...row,opponents:row.opponents.map(other=>other===id?'':other)} : row)
  }));
  return {...data,players};
}

export function reactionSeries(history: Session[], mode: Mode) {
  // History is newest first. Keep original indices for opening a session.
  return history.flatMap((session,index) => {
    if (session.mode !== mode || !session.stats.hits) return [];
    const ms = session.stats.totalMs / session.stats.hits;
    return Number.isFinite(ms) ? [{index, date:session.date, ms:Math.round(ms)}] : [];
  }).reverse();
}
