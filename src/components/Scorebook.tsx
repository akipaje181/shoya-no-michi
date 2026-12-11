"use client";
// スコアブックの絵：グラウンド図（打球方向）、塁の図、スコアボード、紙のスコア表
import type { ReactNode } from "react";
import type { ScoreEvent, ScoreSheet, ScoreSide } from "@/lib/types";
import { FIELD, POS_JA, fieldersText, halfKey, isHit, lastInning, notation, totals, type Bases, type Replay } from "@/lib/scorebook";

export interface FieldDot { x: number; y: number; color: string; label?: string }

/** グラウンド図。onTap があるとタップで場所を選べる */
export function FieldDiagram({ dots = [], onTap, showPositions, className = "" }: { dots?: FieldDot[]; onTap?: (x: number, y: number) => void; showPositions?: boolean; className?: string }) {
  const [hx, hy] = FIELD.home;
  const b = FIELD.bases;
  return (
    <svg
      viewBox="0 0 100 100"
      className={`w-full rounded-2xl ${onTap ? "tap cursor-crosshair" : ""} ${className}`}
      style={{ touchAction: "manipulation" }}
      onClick={(e) => {
        if (!onTap) return;
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        onTap(Math.round(((e.clientX - r.left) / r.width) * 1000) / 10, Math.round(((e.clientY - r.top) / r.height) * 1000) / 10);
      }}
      role={onTap ? "button" : "img"}
      aria-label="グラウンドの図"
    >
      <rect x="0" y="0" width="100" height="100" fill="#173a2a" />
      <path d={`M ${hx} ${hy} L ${hx - 50} ${hy - 50} A 71 71 0 0 1 ${hx + 50} ${hy - 50} Z`} fill="#2f7d45" stroke="#e8f5e9" strokeWidth="0.5" />
      <path d={`M ${hx} ${hy} L ${hx - 27} ${hy - 27} A 38 38 0 0 1 ${hx + 27} ${hy - 27} Z`} fill="#b9814f" opacity="0.85" />
      <polygon points={`${hx},${hy} ${b[1].join(",")} ${b[2].join(",")} ${b[3].join(",")}`} fill="#3f9a57" stroke="#fff" strokeWidth="0.5" />
      <line x1={hx} y1={hy} x2={hx - 50} y2={hy - 50} stroke="#fff" strokeWidth="0.5" />
      <line x1={hx} y1={hy} x2={hx + 50} y2={hy - 50} stroke="#fff" strokeWidth="0.5" />
      {[b[1], b[2], b[3]].map(([x, y], i) => <rect key={i} x={x - 1.4} y={y - 1.4} width="2.8" height="2.8" fill="#fff" transform={`rotate(45 ${x} ${y})`} />)}
      <polygon points={`${hx - 1.6},${hy - 1} ${hx + 1.6},${hy - 1} ${hx + 1.6},${hy + 0.8} ${hx},${hy + 2} ${hx - 1.6},${hy + 0.8}`} fill="#fff" />
      <circle cx={FIELD.fielders[1][0]} cy={FIELD.fielders[1][1]} r="1.6" fill="#d9b48a" />
      {showPositions && FIELD.fielders.slice(1).map(([x, y], i) => (
        <text key={i} x={x} y={i === 1 ? y - 1 : y + 1.2} textAnchor="middle" fontSize="3.6" fill="#fff" opacity="0.55" fontWeight="bold">{POS_JA[i + 1]}</text>
      ))}
      {dots.map((d, i) => (
        <g key={i}>
          <line x1={hx} y1={hy} x2={d.x} y2={d.y} stroke={d.color} strokeWidth="0.5" opacity="0.5" strokeDasharray="1 1" />
          <circle cx={d.x} cy={d.y} r="2.2" fill={d.color} stroke="#0c1c35" strokeWidth="0.6" />
          {d.label && <text x={d.x} y={d.y - 3} textAnchor="middle" fontSize="3.4" fill="#fff" fontWeight="bold" style={{ paintOrder: "stroke" }} stroke="#0c1c35" strokeWidth="0.8">{d.label}</text>}
        </g>
      ))}
    </svg>
  );
}

/** 打球の色：ヒット＝黄緑、アウト＝青、エラー・野選＝金 */
export function dotColor(ev: ScoreEvent): string {
  if (isHit(ev.result)) return "#a8e66c";
  if (ev.result === "E" || ev.result === "FC") return "#e8b923";
  return "#6aa8ff";
}

/** 塁の図（走者がいる塁を光らせる） */
export function BasesIcon({ bases, size = 64 }: { bases: Bases; size?: number }) {
  const on = (b: 1 | 2 | 3) => (bases[b] ? "#a8e66c" : "rgba(255,255,255,0.12)");
  return (
    <svg viewBox="0 0 40 30" width={size} height={size * 0.75} aria-label={`走者 ${[1, 2, 3].filter((b) => bases[b as 1]).map((b) => `${b}塁`).join("・") || "なし"}`}>
      <rect x="15" y="2" width="10" height="10" transform="rotate(45 20 7)" fill={on(2)} stroke="#fff" strokeWidth="0.8" />
      <rect x="27" y="12" width="10" height="10" transform="rotate(45 32 17)" fill={on(1)} stroke="#fff" strokeWidth="0.8" />
      <rect x="3" y="12" width="10" height="10" transform="rotate(45 8 17)" fill={on(3)} stroke="#fff" strokeWidth="0.8" />
    </svg>
  );
}

export function Lamps({ n, max, color, label }: { n: number; max: number; color: string; label: string }) {
  return (
    <div className="flex items-center gap-1" aria-label={`${label} ${n}`}>
      <span className="font-display text-sm w-4 text-center">{label}</span>
      {Array.from({ length: max }, (_, i) => <span key={i} className="w-3.5 h-3.5 rounded-full border border-white/30" style={{ background: i < n ? color : "rgba(0,0,0,0.3)" }} />)}
    </div>
  );
}

const teamName = (s: ScoreSheet, side: ScoreSide) => (side === "us" ? s.team || "自チーム" : s.opponent || "相手");

/** スコアボード（イニングごとの点・安打・失策） */
export function Linescore({ sheet, paper, highlight }: { sheet: ScoreSheet; paper?: boolean; highlight?: { inning: number; side: ScoreSide } }) {
  const t = totals(sheet);
  const n = lastInning(sheet);
  const sides: ScoreSide[] = [sheet.topSide, sheet.topSide === "us" ? "them" : "us"];
  const cell = paper ? "border border-black/60 px-1.5 py-0.5 text-center" : "px-1.5 py-1 text-center";
  return (
    <div className="scroll-x">
      <table className={`num text-sm w-full ${paper ? "text-black" : ""}`}>
        <thead>
          <tr className={paper ? "" : "text-muted text-[11px]"}>
            <th className={`${cell} text-left`}></th>
            {Array.from({ length: n }, (_, i) => <th key={i} className={cell}>{i + 1}</th>)}
            <th className={`${cell} ${paper ? "" : "text-lime"}`}>計</th>
            <th className={cell}>安</th>
            <th className={cell}>失</th>
          </tr>
        </thead>
        <tbody>
          {sides.map((side) => (
            <tr key={side} className={paper ? "" : "border-t border-white/10"}>
              <td className={`${cell} text-left font-bold whitespace-nowrap max-w-[7rem] truncate`}>{teamName(sheet, side)}</td>
              {Array.from({ length: n }, (_, i) => {
                const h = t.replay.halves[halfKey(i + 1, side)];
                const now = highlight && highlight.inning === i + 1 && highlight.side === side;
                return <td key={i} className={`${cell} ${now ? "bg-[var(--lime)]/25 rounded" : ""}`}>{h ? h.runs : now ? "" : ""}</td>;
              })}
              <td className={`${cell} font-display text-base ${paper ? "" : "text-lime"}`}>{t[side].r}</td>
              <td className={cell}>{t[side].h}</td>
              <td className={cell}>{t[side].e}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 紙のスコアブックの1マスに入れる小さな塁の図。進んだところまで線、かえったら塗る */
function CellDiamond({ furthest, scored }: { furthest: number; scored: boolean }) {
  const P = { h: [12, 22], 1: [22, 12], 2: [12, 2], 3: [2, 12] } as Record<string, number[]>;
  const path = ["h", "1", "2", "3", "h"].slice(0, Math.min(5, furthest + 1)).map((k) => P[k].join(",")).join(" ");
  return (
    <svg viewBox="0 0 24 24" className="w-7 h-7 shrink-0">
      <polygon points="12,22 22,12 12,2 2,12" fill={scored ? "#222" : "none"} stroke="#999" strokeWidth="0.8" />
      {furthest > 0 && !scored && <polyline points={path} fill="none" stroke="#111" strokeWidth="2.2" strokeLinejoin="round" />}
    </svg>
  );
}

const OUT_MARK = ["", "Ⅰ", "Ⅱ", "Ⅲ"];

/** 紙のスコア表（打者×イニング） */
export function PaperSheet({ sheet, side, rep, footer }: { sheet: ScoreSheet; side: ScoreSide; rep: Replay; footer?: ReactNode }) {
  const lineup = side === "us" ? sheet.lineup : sheet.oppLineup;
  const n = lastInning(sheet);
  const pas = sheet.events.filter((e) => e.side === side && e.kind === "pa");
  const byCell = new Map<string, ScoreEvent[]>();
  for (const e of pas) { const k = `${e.slot}:${e.inning}`; byCell.set(k, [...(byCell.get(k) || []), e]); }
  const names = (slot: number) => [...new Set(pas.filter((e) => e.slot === slot).map((e) => e.batter || ""))].filter(Boolean);
  const th = "border border-black/70 px-1 py-0.5 font-bold bg-[#f1ead8]";
  return (
    <div className="scroll-x">
      <table className="text-black text-[11px] num border-collapse min-w-full bg-[#fffdf6]">
        <thead>
          <tr>
            <th className={`${th} w-6`}>順</th>
            <th className={`${th} min-w-[5.5rem] text-left`}>{teamName(sheet, side)}</th>
            <th className={`${th} w-6`}>守</th>
            {Array.from({ length: n }, (_, i) => <th key={i} className={`${th} min-w-[3.6rem]`}>{i + 1}</th>)}
          </tr>
        </thead>
        <tbody>
          {lineup.map((l, i) => {
            const nm = names(i + 1);
            return (
              <tr key={i}>
                <td className="border border-black/70 text-center font-bold">{i + 1}</td>
                <td className={`border border-black/70 px-1 leading-tight ${l.me ? "bg-[#e9f7d9] font-bold" : ""}`}>
                  {(nm.length ? nm : [l.name || "—"]).map((x, j) => <div key={j} className={j > 0 ? "text-[10px] text-black/60" : ""}>{j > 0 ? "↳ " : ""}{x}</div>)}
                  {l.number ? <div className="text-[9px] text-black/50">#{l.number}</div> : null}
                </td>
                <td className="border border-black/70 text-center">{POS_JA[l.pos] || ""}</td>
                {Array.from({ length: n }, (_, k) => {
                  const evs = byCell.get(`${i + 1}:${k + 1}`) || [];
                  return (
                    <td key={k} className="border border-black/70 align-top p-0.5">
                      {evs.map((e) => {
                        const info = rep.runners[e.id] || { furthest: 0, scored: false };
                        return (
                          <div key={e.id} className="flex items-center gap-0.5">
                            <CellDiamond furthest={info.furthest} scored={info.scored} />
                            <div className="leading-tight">
                              <div className={`font-bold ${isHit(e.result) ? "text-[#b3261e]" : ""}`}>{notation(e)}</div>
                              <div className="text-[9px] text-black/60">
                                {fieldersText(e)}
                                {info.outNo ? <span className="ml-0.5 font-bold text-black">{OUT_MARK[info.outNo]}</span> : null}
                                {e.rbi ? <span className="ml-0.5 text-[#b3261e]">{"●".repeat(e.rbi)}</span> : null}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          <tr>
            <td colSpan={3} className="border border-black/70 px-1 font-bold bg-[#f1ead8]">得点</td>
            {Array.from({ length: n }, (_, k) => <td key={k} className="border border-black/70 text-center font-bold">{rep.halves[halfKey(k + 1, side)]?.runs ?? ""}</td>)}
          </tr>
        </tbody>
      </table>
      {footer}
    </div>
  );
}
