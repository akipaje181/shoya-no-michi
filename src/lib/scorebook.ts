// スコアブックの計算：記録（events）を最初から並べ直して、得点・アウト・走者・成績を出す。
// すべて純粋関数。保存は画面側で updateData を使う。
import type { AppData, GameRecord, PaResult, RunnerPlay, ScoreEvent, ScoreLineupSlot, ScorePitch, ScoreRunnerMove, ScoreSheet, ScoreSide } from "./types";
import { nowISO, today, uid } from "./date";

export const POS_JA = ["", "投", "捕", "一", "二", "三", "遊", "左", "中", "右"];
export const POS_NAME = ["未定", "ピッチャー", "キャッチャー", "ファースト", "セカンド", "サード", "ショート", "レフト", "センター", "ライト"];

export const RESULT_LABEL: Record<PaResult, string> = {
  "1B": "ヒット", "2B": "二塁打", "3B": "三塁打", HR: "ホームラン",
  BB: "四球", HBP: "死球",
  K: "三振（空振り）", KL: "見逃し三振", KWP: "振り逃げ",
  GO: "ゴロ", FO: "フライ", LO: "ライナー", FF: "ファウルフライ", DP: "併殺打",
  SAC: "送りバント", SF: "犠牲フライ",
  E: "エラー", FC: "野選",
};
export const PLAY_LABEL: Record<RunnerPlay, string> = { SB: "盗塁", CS: "盗塁死", WP: "暴投", PB: "捕逸", PO: "けん制死", BK: "ボーク", ADV: "その他" };

export const HIT_RESULTS: PaResult[] = ["1B", "2B", "3B", "HR"];
const NO_AB: PaResult[] = ["BB", "HBP", "SAC", "SF"];
const BATTED: PaResult[] = ["1B", "2B", "3B", "HR", "GO", "FO", "LO", "FF", "DP", "SAC", "SF", "E", "FC"];
export const isBatted = (r?: PaResult) => !!r && BATTED.includes(r);
export const isHit = (r?: PaResult) => !!r && HIT_RESULTS.includes(r);

/** 新聞のスコア表の書き方（中安・遊ゴ・三振…） */
export function notation(ev: ScoreEvent): string {
  if (ev.kind === "runs") return `${ev.runs ?? 0}点`;
  if (ev.kind !== "pa" || !ev.result) return "";
  const p = POS_JA[ev.fielders?.[0] || 0] || "";
  switch (ev.result) {
    case "1B": return `${p}安`;
    case "2B": return `${p}2`;
    case "3B": return `${p}3`;
    case "HR": return `${p}本`;
    case "BB": return "四球";
    case "HBP": return "死球";
    case "K": return "三振";
    case "KL": return "見三振";
    case "KWP": return "振逃";
    case "GO": return `${p}ゴ`;
    case "FO": return `${p}飛`;
    case "LO": return `${p}直`;
    case "FF": return `${p}邪飛`;
    case "DP": return `${p}併`;
    case "SAC": return `${p}犠`;
    case "SF": return `${p}犠飛`;
    case "E": return `${p}失`;
    case "FC": return `${p}野選`;
  }
}
/** 6-3 のような守備の流れ */
export const fieldersText = (ev: ScoreEvent) => (ev.fielders && ev.fielders.length > 1 ? ev.fielders.join("-") : "");

// ---- 図の座標（0〜100）。本塁が下。
export const FIELD = {
  home: [50, 92] as const,
  bases: { 1: [67, 75], 2: [50, 58], 3: [33, 75] } as Record<1 | 2 | 3, [number, number]>,
  fielders: [[0, 0], [50, 76], [50, 97], [65, 68], [58, 58], [35, 68], [42, 58], [22, 40], [50, 26], [78, 40]] as [number, number][],
};
/** タップした場所にいちばん近い守備位置 */
export function nearestFielder(x: number, y: number): number {
  let best = 1, bd = Infinity;
  for (let i = 1; i <= 9; i++) {
    const [fx, fy] = FIELD.fielders[i];
    const d = (fx - x) ** 2 + (fy - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
/** 結果と最初の守備位置から、よくある守備の流れを作る（6-3、6-4-3 など） */
export function defaultFielders(result: PaResult, first: number): number[] {
  if (result === "GO" || result === "SAC" || result === "FC") return first === 3 ? [3] : first <= 6 ? [first, 3] : [first];
  if (result === "DP") return first === 4 || first === 3 ? [first, 6, 3] : first <= 6 ? [first, 4, 3] : [first];
  return [first];
}

// ---- 試合の流れ
export const halfKey = (inning: number, side: ScoreSide) => `${inning}:${side}`;
export const halfLabel = (s: ScoreSheet, inning: number, side: ScoreSide) => `${inning}回${side === s.topSide ? "表" : "裏"}`;
export const otherSide = (s: ScoreSide): ScoreSide => (s === "us" ? "them" : "us");
export function nextHalf(s: ScoreSheet, inning: number, side: ScoreSide): { inning: number; side: ScoreSide } {
  return side === s.topSide ? { inning, side: otherSide(side) } : { inning: inning + 1, side: s.topSide };
}

export type Bases = [null, Runner | null, Runner | null, Runner | null];
export interface Runner { key: string; name: string }
export interface HalfStat { inning: number; side: ScoreSide; runs: number; hits: number; errors: number; outs: number; closed: boolean; np: number }
export interface RunnerInfo { furthest: number; scored: boolean; outNo?: number; outKind?: "batter" | "runner" }
export interface Replay {
  halves: Record<string, HalfStat>;
  runners: Record<string, RunnerInfo>; // 打席 id ごと
  cur: { inning: number; side: ScoreSide; outs: number; bases: Bases };
  outsBefore: Record<string, number>; // 各記録の直前のアウト数
  basesBefore: Record<string, Bases>;
  pitchCount: Record<string, number>; // 投手名 → 球数（この試合）
}

const emptyBases = (): Bases => [null, null, null, null];

export function replay(s: ScoreSheet): Replay {
  const halves: Record<string, HalfStat> = {};
  const runners: Record<string, RunnerInfo> = {};
  const outsBefore: Record<string, number> = {};
  const basesBefore: Record<string, Bases> = {};
  const pitchCount: Record<string, number> = {};
  let bases = emptyBases();
  let curKey = "";
  const half = (inning: number, side: ScoreSide) => (halves[halfKey(inning, side)] ||= { inning, side, runs: 0, hits: 0, errors: 0, outs: 0, closed: false, np: 0 });
  let last: ScoreEvent | null = null;
  for (const ev of s.events) {
    const k = halfKey(ev.inning, ev.side);
    if (k !== curKey) { bases = emptyBases(); curKey = k; }
    const h = half(ev.inning, ev.side);
    outsBefore[ev.id] = h.outs;
    basesBefore[ev.id] = [...bases] as Bases;
    last = ev;
    const np = ev.np ?? ev.pitches?.length ?? 0;
    h.np += np;
    if (ev.pitcher && np) pitchCount[ev.pitcher] = (pitchCount[ev.pitcher] || 0) + np;
    if (ev.kind === "runs") { h.runs += ev.runs || 0; h.closed = true; continue; }
    if (ev.kind === "end") { h.closed = true; continue; }
    // 動く走者をいったん塁から外す
    for (const m of ev.moves) if (m.from >= 1 && bases[m.from]?.key === m.runner) bases[m.from] = null;
    for (const m of ev.moves) {
      const info = (runners[m.runner] ||= { furthest: 0, scored: false });
      if (m.to === "out") {
        h.outs++;
        info.outNo = h.outs;
        info.outKind = m.from === 0 ? "batter" : "runner";
        info.furthest = Math.max(info.furthest, m.from);
      } else if (m.to === 4) {
        h.runs++;
        info.scored = true;
        info.furthest = 4;
      } else {
        bases[m.to] = { key: m.runner, name: m.name };
        info.furthest = Math.max(info.furthest, m.to);
      }
    }
    if (ev.kind === "pa") {
      if (isHit(ev.result)) h.hits++;
      if (ev.result === "E") h.errors++;
    }
    if (h.outs >= 3) h.closed = true;
  }
  let cur: Replay["cur"];
  if (!last) cur = { inning: 1, side: s.topSide, outs: 0, bases: emptyBases() };
  else {
    const h = half(last.inning, last.side);
    if (h.closed) { const n = nextHalf(s, last.inning, last.side); cur = { ...n, outs: 0, bases: emptyBases() }; }
    else cur = { inning: last.inning, side: last.side, outs: h.outs, bases };
  }
  return { halves, runners, cur, outsBefore, basesBefore, pitchCount };
}

/** 次の打者（打順） */
export function nextSlot(s: ScoreSheet, side: ScoreSide): number {
  const lineup = side === "us" ? s.lineup : s.oppLineup;
  const n = Math.max(1, lineup.length);
  for (let i = s.events.length - 1; i >= 0; i--) {
    const e = s.events[i];
    if (e.side === side && e.kind === "pa" && e.slot) return (e.slot % n) + 1;
  }
  return 1;
}

export function slotName(s: ScoreSheet, side: ScoreSide, slot: number): string {
  const l = side === "us" ? s.lineup : s.oppLineup;
  return l[slot - 1]?.name || `${slot}番`;
}

/** カウント（ボール・ストライク） */
export function countOf(pitches: ScorePitch[]): { b: number; s: number } {
  let b = 0, st = 0;
  for (const p of pitches) {
    if (p === "B") b++;
    else if (p === "S" || p === "W") st++;
    else if (p === "F" && st < 2) st++;
  }
  return { b: Math.min(4, b), s: Math.min(3, st) };
}

const forced = (bases: Bases, b: 1 | 2 | 3) => b === 1 ? !!bases[1] : b === 2 ? !!bases[1] && !!bases[2] : !!bases[1] && !!bases[2] && !!bases[3];

/** 結果からふつうの走者の動きを作る（あとで画面で直せる） */
export function defaultMoves(result: PaResult, bases: Bases, outs: number, batter: Runner): ScoreRunnerMove[] {
  const on = ([3, 2, 1] as const).filter((b) => bases[b]);
  const mv = (b: 1 | 2 | 3, to: ScoreRunnerMove["to"]): ScoreRunnerMove => ({ runner: bases[b]!.key, name: bases[b]!.name, from: b, to });
  const bat = (to: ScoreRunnerMove["to"]): ScoreRunnerMove => ({ runner: batter.key, name: batter.name, from: 0, to });
  const adv = (b: 1 | 2 | 3, n: number) => mv(b, Math.min(4, b + n) as 1 | 2 | 3 | 4);
  const out: ScoreRunnerMove[] = [];
  switch (result) {
    case "1B": case "2B": case "3B": case "HR": {
      const n = { "1B": 1, "2B": 2, "3B": 3, HR: 4 }[result];
      out.push(bat(n as 1 | 2 | 3 | 4));
      for (const b of on) out.push(adv(b, n));
      break;
    }
    case "BB": case "HBP": case "KWP":
      out.push(bat(1));
      for (const b of on) if (forced(bases, b)) out.push(adv(b, 1));
      break;
    case "E":
      out.push(bat(1));
      for (const b of on) out.push(adv(b, 1));
      break;
    case "FC": {
      out.push(bat(1));
      const victim = bases[1] ? 1 : on[0];
      for (const b of on) out.push(b === victim ? mv(b, "out") : forced(bases, b) ? adv(b, 1) : mv(b, b as 1 | 2 | 3));
      break;
    }
    case "GO":
      out.push(bat("out"));
      for (const b of on) if (forced(bases, b)) out.push(adv(b, 1));
      break;
    case "DP": {
      out.push(bat("out"));
      const victim = bases[1] ? 1 : on[0];
      for (const b of on) out.push(b === victim ? mv(b, "out") : forced(bases, b) ? adv(b, 1) : mv(b, b as 1 | 2 | 3));
      break;
    }
    case "SAC":
      out.push(bat("out"));
      for (const b of on) out.push(adv(b, 1));
      break;
    case "SF":
      out.push(bat("out"));
      if (bases[3]) out.push(mv(3, 4));
      break;
    default:
      out.push(bat("out"));
  }
  // 3アウトになったら、そのプレーで進んだ・かえったことにはしない
  const total = outs + out.filter((m) => m.to === "out").length;
  const moved = out.filter((m) => !(m.from > 0 && m.to !== "out" && m.to === m.from));
  return total >= 3 ? moved.filter((m) => m.from === 0 || m.to === "out") : moved;
}

/** 打点のふつうの数え方（エラー・併殺は打点なし） */
export function defaultRbi(result: PaResult, moves: ScoreRunnerMove[]): number {
  if (result === "E" || result === "DP" || result === "KWP") return 0;
  return moves.filter((m) => m.to === 4).length;
}

/** 走者のプレーのふつうの動き */
export function defaultRunnerMoves(play: RunnerPlay, bases: Bases): ScoreRunnerMove[] {
  const on = ([3, 2, 1] as const).filter((b) => bases[b]);
  const mv = (b: 1 | 2 | 3, to: ScoreRunnerMove["to"]): ScoreRunnerMove => ({ runner: bases[b]!.key, name: bases[b]!.name, from: b, to });
  if (play === "WP" || play === "PB" || play === "BK") return on.map((b) => mv(b, (b + 1) as 2 | 3 | 4));
  const lead = on.find((b) => b === 3 || !bases[(b + 1) as 2 | 3]);
  if (!lead) return [];
  if (play === "SB") return [mv(lead, (lead + 1) as 2 | 3 | 4)];
  if (play === "CS" || play === "PO") return [mv(lead, "out")];
  return [];
}

/** 塁がかさなっていないか（同じ塁に2人） */
export function movesProblem(bases: Bases, moves: ScoreRunnerMove[]): string | null {
  const next = [...bases] as Bases;
  for (const m of moves) if (m.from >= 1 && next[m.from]?.key === m.runner) next[m.from] = null;
  for (const m of moves) {
    if (m.to === "out" || m.to === 4) continue;
    if (next[m.to]) return `${m.to}塁に2人います。走者の動きを直してください`;
    next[m.to] = { key: m.runner, name: m.name };
  }
  return null;
}

// ---- 成績
export interface BatLine { slot: number; names: string[]; me: boolean; pa: number; ab: number; h: number; d2: number; d3: number; hr: number; rbi: number; r: number; bb: number; k: number; sb: number; sac: number }
export function battingLines(s: ScoreSheet, side: ScoreSide): BatLine[] {
  const lineup = side === "us" ? s.lineup : s.oppLineup;
  const lines: BatLine[] = lineup.map((l, i) => ({ slot: i + 1, names: [], me: !!l.me, pa: 0, ab: 0, h: 0, d2: 0, d3: 0, hr: 0, rbi: 0, r: 0, bb: 0, k: 0, sb: 0, sac: 0 }));
  const paSlot: Record<string, number> = {};
  for (const e of s.events) {
    if (e.side !== side) continue;
    if (e.kind === "pa" && e.slot && e.result) {
      paSlot[e.id] = e.slot;
      const L = lines[e.slot - 1];
      if (!L) continue;
      if (e.batter && !L.names.includes(e.batter)) L.names.push(e.batter);
      L.pa++;
      if (!NO_AB.includes(e.result)) L.ab++;
      if (isHit(e.result)) L.h++;
      if (e.result === "2B") L.d2++;
      if (e.result === "3B") L.d3++;
      if (e.result === "HR") L.hr++;
      if (e.result === "BB" || e.result === "HBP") L.bb++;
      if (e.result === "K" || e.result === "KL" || e.result === "KWP") L.k++;
      if (e.result === "SAC" || e.result === "SF") L.sac++;
      L.rbi += e.rbi || 0;
    }
    for (const m of e.moves) {
      const sl = paSlot[m.runner];
      if (!sl) continue;
      if (m.to === 4) lines[sl - 1].r++;
      if (e.kind === "runner" && e.play === "SB" && m.to !== "out") lines[sl - 1].sb++;
    }
  }
  lines.forEach((L, i) => { if (L.names.length === 0) L.names.push(lineup[i]?.name || `${i + 1}番`); });
  return lines;
}

/** 奨也の打席だけの成績（打順が途中で変わっても me の印で数える） */
export function myLine(s: ScoreSheet) {
  const t = { pa: 0, ab: 0, hits: 0, doubles: 0, triples: 0, homeruns: 0, rbi: 0, runs: 0, steals: 0, walks: 0 };
  const mine = new Set<string>();
  for (const e of s.events) {
    if (e.side === "us" && e.kind === "pa" && e.me && e.result) {
      mine.add(e.id);
      t.pa++;
      if (!NO_AB.includes(e.result)) t.ab++;
      if (isHit(e.result)) t.hits++;
      if (e.result === "2B") t.doubles++;
      if (e.result === "3B") t.triples++;
      if (e.result === "HR") t.homeruns++;
      if (e.result === "BB" || e.result === "HBP") t.walks++;
      t.rbi += e.rbi || 0;
    }
    if (e.side !== "us") continue;
    for (const m of e.moves) {
      if (!mine.has(m.runner)) continue;
      if (m.to === 4) t.runs++;
      if (e.kind === "runner" && e.play === "SB" && m.to !== "out") t.steals++;
    }
  }
  return t;
}

export interface PitchLine { name: string; outs: number; np: number; h: number; k: number; bb: number; r: number; bf: number }
/** 投手の成績（守っている側 = 相手の攻撃の記録から） */
export function pitchingLines(s: ScoreSheet, defense: ScoreSide): PitchLine[] {
  const offense = otherSide(defense);
  const map = new Map<string, PitchLine>();
  for (const e of s.events) {
    if (e.side !== offense || !e.pitcher) continue;
    const p = map.get(e.pitcher) || { name: e.pitcher, outs: 0, np: 0, h: 0, k: 0, bb: 0, r: 0, bf: 0 };
    p.np += e.np ?? e.pitches?.length ?? 0;
    if (e.kind === "runs") p.r += e.runs || 0;
    if (e.kind === "pa") {
      p.bf++;
      if (isHit(e.result)) p.h++;
      if (e.result === "K" || e.result === "KL" || e.result === "KWP") p.k++;
      if (e.result === "BB" || e.result === "HBP") p.bb++;
    }
    for (const m of e.moves) { if (m.to === "out") p.outs++; if (m.to === 4) p.r++; }
    map.set(e.pitcher, p);
  }
  return [...map.values()];
}
export const fmtIp = (outs: number) => `${Math.floor(outs / 3)}${outs % 3 ? ` ${outs % 3}/3` : ""}`;

/** 同じ日の別の試合も合わせた球数（1日の上限を見るため） */
export function pitchesToday(d: AppData, sheet: ScoreSheet, name: string): number {
  let n = 0;
  for (const s of d.scoresheets) {
    if (s.date !== sheet.date) continue;
    const src = s.id === sheet.id ? sheet : s;
    for (const e of src.events) if (e.pitcher === name) n += e.np ?? e.pitches?.length ?? 0;
  }
  return n;
}

export function totals(s: ScoreSheet) {
  const r = replay(s);
  const sum = (side: ScoreSide, k: "runs" | "hits" | "errors") => Object.values(r.halves).filter((h) => h.side === side).reduce((a, h) => a + h[k], 0);
  // エラーは守っている側につける
  return { us: { r: sum("us", "runs"), h: sum("us", "hits"), e: sum("them", "errors") }, them: { r: sum("them", "runs"), h: sum("them", "hits"), e: sum("us", "errors") }, replay: r };
}

export function lastInning(s: ScoreSheet): number {
  return Math.max(s.innings, ...s.events.map((e) => e.inning), replay(s).cur.inning);
}

// ---- 作る・保存する
export function blankSheet(d: AppData, prefill?: { date?: string; opponent?: string }): ScoreSheet {
  const prev = [...d.scoresheets].sort((a, b) => b.date.localeCompare(a.date))[0];
  const me = d.profile.nameJa || d.profile.name || "奨也";
  const lineup: ScoreLineupSlot[] = prev
    ? prev.lineup.map((l) => ({ ...l }))
    : Array.from({ length: 9 }, (_, i) => (i === 0 ? { name: me, pos: 0, me: true, number: d.profile.number || undefined } : { name: "", pos: 0 }));
  const now = nowISO();
  return {
    id: uid("sb"), date: prefill?.date || today(), opponent: prefill?.opponent || "", team: prev?.team || d.profile.team || "",
    topSide: "us", innings: 6, lineup, oppLineup: Array.from({ length: 9 }, (_, i) => ({ name: `${i + 1}番`, pos: 0 })), oppMode: "runs",
    ourPitcher: lineup.find((l) => l.pos === 1)?.name || "", pitchLimit: prev?.pitchLimit || 70, events: [], status: "live", createdAt: now, updatedAt: now,
  };
}

export function upsertSheet(d: AppData, s: ScoreSheet): AppData {
  const next = { ...s, updatedAt: nowISO() };
  return { ...d, scoresheets: d.scoresheets.some((x) => x.id === s.id) ? d.scoresheets.map((x) => (x.id === s.id ? next : x)) : [...d.scoresheets, next] };
}

/** 奨也の成績を試合記録に書く（すでにあれば数字だけ上書きし、感想などは残す） */
export function sheetToGame(d: AppData, s: ScoreSheet): GameRecord {
  const t = totals(s);
  const mine = myLine(s);
  const meSlot = s.lineup.findIndex((l) => l.me);
  const existing = d.games.find((g) => g.id === s.gameId);
  const now = nowISO();
  const result = t.us.r > t.them.r ? "win" : t.us.r < t.them.r ? "lose" : "draw";
  const base: GameRecord = existing || { id: uid("gm"), date: s.date, opponent: s.opponent, result: "", pa: 0, ab: 0, hits: 0, rbi: 0, runs: 0, steals: 0, mediaIds: [], createdAt: now, updatedAt: now };
  return {
    ...base, date: s.date, opponent: s.opponent, tournament: s.tournament || base.tournament, result, scoreFor: t.us.r, scoreAgainst: t.them.r,
    ...mine, position: meSlot >= 0 && s.lineup[meSlot].pos ? POS_NAME[s.lineup[meSlot].pos] : base.position, battingOrder: meSlot >= 0 ? meSlot + 1 : base.battingOrder, sheetId: s.id,
  };
}
