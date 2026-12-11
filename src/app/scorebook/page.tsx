"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, Empty, Field, Modal, NumberStepper, PageHeader, Segmented } from "@/components/ui";
import { BasesIcon, FieldDiagram, Lamps, Linescore, PaperSheet, dotColor, type FieldDot } from "@/components/Scorebook";
import { useAppData, updateData, useHydrated } from "@/lib/store";
import { saveGame } from "@/lib/game";
import { celebrateGain } from "@/lib/celebrate";
import { formatJa, uid } from "@/lib/date";
import {
  PLAY_LABEL, POS_JA, POS_NAME, RESULT_LABEL, battingLines, blankSheet, countOf, defaultFielders, defaultMoves, defaultRbi, defaultRunnerMoves, fieldersText, fmtIp,
  halfLabel, isBatted, movesProblem, myLine, nearestFielder, nextSlot, notation, otherSide, pitchesToday, pitchingLines, replay, sheetToGame, slotName, totals, upsertSheet,
  type Bases, type Replay,
} from "@/lib/scorebook";
import type { AppData, PaResult, RunnerPlay, ScoreEvent, ScoreLineupSlot, ScorePitch, ScoreRunnerMove, ScoreSheet, ScoreSide } from "@/lib/types";

export default function ScorebookPage() {
  return (
    <Suspense fallback={<div className="p-6 text-muted">読み込み中…</div>}>
      <Scorebook />
    </Suspense>
  );
}

/** 最新のデータの中の、このスコアブックを書きかえる */
function mutateSheet(id: string, fn: (s: ScoreSheet, d: AppData) => ScoreSheet) {
  updateData((d) => {
    const s = d.scoresheets.find((x) => x.id === id);
    return s ? upsertSheet(d, fn(s, d)) : d;
  });
}

function Scorebook() {
  const data = useAppData();
  const hydrated = useHydrated();
  const params = useSearchParams();
  const id = params.get("id");
  if (!hydrated) return <div className="p-6 text-muted">読み込み中…</div>;
  const sheet = id ? data.scoresheets.find((s) => s.id === id) : null;
  if (id && !sheet) return (
    <div>
      <PageHeader title="スコアブック" back="/scorebook/" />
      <div className="px-4"><Card><Empty text="このスコアブックは見つかりません" sub="消したか、まだ同期で届いていません" /></Card></div>
    </div>
  );
  if (sheet) return <SheetView sheet={sheet} />;
  const prefill = params.get("date") ? { date: params.get("date")!, opponent: (params.get("title") || "").replace(/^(練習試合|公式戦|試合)\s*(vs\.?\s*)?/i, "") } : undefined;
  return <SheetList prefill={prefill} />;
}

// ============ 一覧
function SheetList({ prefill }: { prefill?: { date: string; opponent: string } }) {
  const data = useAppData();
  const [adding, setAdding] = useState(!!prefill);
  const router = useRouter();
  const sheets = [...data.scoresheets].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  return (
    <div>
      <PageHeader title="スコアブック" sub="チーム全員を1打席ずつ記録" back="/games/" right={<button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>＋ 試合</button>} />
      <div className="px-4 flex flex-col gap-2">
        {sheets.length === 0 ? (
          <Card><Empty text="まだスコアブックがありません" sub="「＋ 試合」で打順を入れると、試合中に1打席ずつ記録できます" /></Card>
        ) : sheets.map((s) => {
          const t = totals(s);
          return (
            <Card key={s.id} onClick={() => router.push(`/scorebook/?id=${s.id}`)}>
              <div className="flex items-center gap-2 mb-1">
                <span className={`chip ${s.status === "live" ? "chip-lime" : ""}`}>{s.status === "live" ? "記録中" : t.us.r > t.them.r ? "勝ち" : t.us.r < t.them.r ? "負け" : "引き分け"}</span>
                <span className="font-bold flex-1 truncate">vs {s.opponent || "？"}</span>
                <span className="text-xs text-muted">{formatJa(s.date)}</span>
              </div>
              <Linescore sheet={s} />
            </Card>
          );
        })}
      </div>
      {adding && <SetupModal sheet={null} prefill={prefill} onClose={() => setAdding(false)} onSaved={(id) => router.push(`/scorebook/?id=${id}`)} />}
    </div>
  );
}

// ============ 1試合
type Tab = "input" | "sheet" | "stats" | "spray";
function SheetView({ sheet }: { sheet: ScoreSheet }) {
  const [tab, setTab] = useState<Tab>("input");
  const [setup, setSetup] = useState(false);
  const router = useRouter();
  return (
    <div>
      <PageHeader title={`vs ${sheet.opponent || "？"}`} sub={`${formatJa(sheet.date)}${sheet.tournament ? `・${sheet.tournament}` : ""}`} back="/scorebook/" right={<button className="btn btn-ghost btn-sm" onClick={() => setSetup(true)}>⚙️ 打順・設定</button>} />
      <div className="px-4">
        <div className="mb-3 no-print">
          <Segmented value={tab} options={[{ v: "input" as Tab, label: "✏️ 入力" }, { v: "sheet" as Tab, label: "📋 スコア表" }, { v: "stats" as Tab, label: "📊 成績" }, { v: "spray" as Tab, label: "🎯 打球" }]} onChange={setTab} />
        </div>
        {tab === "input" && <LiveInput sheet={sheet} />}
        {tab === "sheet" && <SheetTab sheet={sheet} />}
        {tab === "stats" && <StatsTab sheet={sheet} />}
        {tab === "spray" && <SprayTab sheet={sheet} />}
      </div>
      {setup && <SetupModal sheet={sheet} onClose={() => setSetup(false)} onDeleted={() => router.push("/scorebook/")} />}
    </div>
  );
}

// ============ 入力
function LiveInput({ sheet }: { sheet: ScoreSheet }) {
  const data = useAppData();
  const rep = replay(sheet);
  const { cur } = rep;
  const offense = cur.side, defense = otherSide(cur.side);
  const [pitches, setPitches] = useState<ScorePitch[]>([]);
  const [slotOverride, setSlotOverride] = useState<number | null>(null);
  const [result, setResult] = useState<PaResult | null>(null);
  const [runnerOpen, setRunnerOpen] = useState(false);
  const [editEv, setEditEv] = useState<ScoreEvent | null>(null);
  const [finish, setFinish] = useState(false);
  const [pickBatter, setPickBatter] = useState(false);

  const pitcher = defense === "us" ? sheet.ourPitcher : sheet.oppPitcher || "";
  const lineup = offense === "us" ? sheet.lineup : sheet.oppLineup;
  const slot = slotOverride ?? nextSlot(sheet, offense);
  const batter = slotName(sheet, offense, slot);
  const isMe = offense === "us" && !!sheet.lineup[slot - 1]?.me;
  const cnt = countOf(pitches);
  const hasRunners = !!(cur.bases[1] || cur.bases[2] || cur.bases[3]);
  const halfEvents = sheet.events.filter((e) => e.inning === cur.inning && e.side === cur.side);
  const add = (ev: ScoreEvent) => mutateSheet(sheet.id, (s) => ({ ...s, events: [...s.events, ev] }));
  const resetPa = () => { setPitches([]); setSlotOverride(null); };

  if (sheet.status === "final") {
    return (
      <>
        <Card className="mb-3"><Linescore sheet={sheet} /></Card>
        <Card className="text-center">
          <div className="font-display text-xl mb-1">試合終了</div>
          <p className="text-xs text-muted mb-3">奨也くんの成績は試合記録に入っています</p>
          <div className="flex gap-2 justify-center flex-wrap">
            <Link href={`/note/?date=${sheet.date}`} className="btn btn-primary btn-sm">📓 野球ノートを書く</Link>
            <Link href="/games/" className="btn btn-ghost btn-sm">🏟️ 試合記録</Link>
            <button className="btn btn-ghost btn-sm" onClick={() => mutateSheet(sheet.id, (s) => ({ ...s, status: "live" }))}>✏️ 記録を直す（再開）</button>
          </div>
        </Card>
      </>
    );
  }

  const myPitchCount = defense === "us" && pitcher ? pitchesToday(data, sheet, pitcher) + pitches.length : null;
  const limitWarn = myPitchCount !== null && myPitchCount >= sheet.pitchLimit - 10;

  return (
    <div className="flex flex-col gap-3">
      <Card className="!p-3"><Linescore sheet={sheet} highlight={{ inning: cur.inning, side: cur.side }} /></Card>

      <Card className="!p-3">
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="font-display text-2xl leading-none">{halfLabel(sheet, cur.inning, cur.side)}</div>
            <div className="text-xs text-muted mt-1 truncate">攻撃：{offense === "us" ? sheet.team || "自チーム" : sheet.opponent || "相手"}</div>
            <div className="flex gap-3 mt-2">
              <Lamps label="B" n={cnt.b} max={3} color="#a8e66c" />
              <Lamps label="S" n={cnt.s} max={2} color="#e8b923" />
              <Lamps label="O" n={cur.outs} max={2} color="#e5484d" />
            </div>
          </div>
          <BasesIcon bases={cur.bases} size={84} />
        </div>
        <div className="text-[11px] text-muted mt-2">
          {([1, 2, 3] as const).filter((b) => cur.bases[b]).map((b) => `${b}塁 ${cur.bases[b]!.name}`).join("　") || "走者なし"}
        </div>
        {(defense === "us" || pitcher) && (
          <div className={`mt-2 rounded-xl px-3 py-2 text-sm flex items-center gap-2 ${limitWarn ? "bg-[#e5484d]/20 text-[#ffb3b5]" : "bg-black/20"}`}>
            <span className="flex-1 truncate">投手 <b>{pitcher || "（未入力）"}</b>{myPitchCount !== null && <> ・ きょう <b className="num">{myPitchCount}</b> 球{defense === "us" ? ` ／ 上限 ${sheet.pitchLimit}` : ""}</>}</span>
            {myPitchCount !== null && myPitchCount >= sheet.pitchLimit && <span className="chip !bg-[#e5484d] !text-white">上限</span>}
            <PitcherChange sheet={sheet} defense={defense} />
          </div>
        )}
      </Card>

      {offense === "them" && sheet.oppMode === "runs" ? (
        <RunsHalf key={`${cur.inning}`} sheet={sheet} inning={cur.inning} pitcher={pitcher} onAdd={add} />
      ) : (
        <>
          <Card className={`!p-3 ${isMe ? "ring-2 ring-[var(--lime)]" : ""}`}>
            <div className="flex items-center gap-2">
              <div className="font-display text-3xl w-10 text-center">{slot}</div>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-lg truncate">{batter}{isMe && <span className="chip chip-lime ml-2">⭐ 奨也</span>}</div>
                <div className="text-xs text-muted">{POS_NAME[lineup[slot - 1]?.pos || 0]}{lineup[slot - 1]?.number ? `・#${lineup[slot - 1].number}` : ""}</div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setPickBatter(true)}>打者を変える</button>
            </div>
            <div className="grid grid-cols-4 gap-1.5 mt-3">
              {([["B", "ボール"], ["S", "見逃し"], ["W", "空振り"], ["F", "ファウル"]] as [ScorePitch, string][]).map(([p, l]) => (
                <button key={p} className={`btn btn-sm !px-1 ${p === "B" ? "btn-ghost !border-[var(--lime)]/50" : "btn-ghost !border-[var(--gold)]/50"}`} onClick={() => setPitches([...pitches, p])}>{l}</button>
              ))}
            </div>
            <div className="flex items-center gap-2 mt-2 text-xs text-muted">
              <span className="flex-1 truncate">この打席 {pitches.length} 球{pitches.length ? `：${pitches.map((p) => ({ B: "ボ", S: "見", W: "空", F: "フ" })[p]).join(" ")}` : "（数えなくてもOK）"}</span>
              {pitches.length > 0 && <button className="btn btn-ghost btn-sm !min-h-8" onClick={() => setPitches(pitches.slice(0, -1))}>↩ 1球</button>}
            </div>
          </Card>

          <Card className="!p-3">
            <ResultGroup title="ヒット" items={["1B", "2B", "3B", "HR"]} tone="hit" onPick={setResult} hint={[]} />
            <ResultGroup title="アウト" items={["GO", "FO", "LO", "K", "KL", "FF", "DP"]} tone="out" onPick={setResult} hint={cnt.s >= 3 ? [pitches[pitches.length - 1] === "S" ? "KL" : "K"] : []} />
            <ResultGroup title="出塁・そのほか" items={["BB", "HBP", "E", "FC", "SAC", "SF", "KWP"]} tone="etc" onPick={setResult} hint={cnt.b >= 4 ? ["BB"] : []} />
          </Card>
        </>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-ghost btn-sm" disabled={!hasRunners} onClick={() => setRunnerOpen(true)}>🏃 走者のプレー（盗塁など）</button>
        <button className="btn btn-ghost btn-sm" disabled={sheet.events.length === 0} onClick={() => { if (confirm("最後の記録を1つ取り消しますか？")) mutateSheet(sheet.id, (s) => ({ ...s, events: s.events.slice(0, -1) })); }}>↩ 1つ取り消す</button>
        {cur.inning > sheet.innings && halfEvents.length === 0 && !hasRunners && cur.outs === 0 && !(offense === "them" && sheet.oppMode === "runs") ? (
          <button className="btn btn-ghost btn-sm" onClick={() => {
            if (!confirm("タイブレーク：ノーアウト1・2塁から始めますか？（前の打者2人が走者になります）")) return;
            const n = Math.max(1, lineup.length);
            const s2 = ((slot - 2 + n) % n) + 1, s1 = ((slot - 3 + 2 * n) % n) + 1;
            add({ id: uid("ev"), side: offense, inning: cur.inning, kind: "place", moves: [
              { runner: uid("tb"), name: slotName(sheet, offense, s2), from: 0, to: 2 },
              { runner: uid("tb"), name: slotName(sheet, offense, s1), from: 0, to: 1 },
            ] });
          }}>タイブレーク</button>
        ) : (
          <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm(`${halfLabel(sheet, cur.inning, cur.side)}を終わりにして、次の攻撃に進みますか？`)) { add({ id: uid("ev"), side: offense, inning: cur.inning, kind: "end", moves: [] }); resetPa(); } }}>⏭ 手でチェンジ</button>
        )}
        <button className="btn btn-blue btn-sm" onClick={() => setFinish(true)}>🏁 試合終了</button>
      </div>

      <EventLog sheet={sheet} rep={rep} onEdit={setEditEv} />

      {result && (
        <PlayModal
          sheet={sheet} rep={rep} result={result} slot={slot} batter={batter} isMe={isMe} pitches={pitches} pitcher={pitcher}
          onClose={() => setResult(null)}
          onDone={(ev) => { add(ev); setResult(null); resetPa(); }}
        />
      )}
      {runnerOpen && <RunnerModal bases={cur.bases} onClose={() => setRunnerOpen(false)} onDone={(play, moves) => { add({ id: uid("ev"), side: offense, inning: cur.inning, kind: "runner", play, moves, pitcher }); setRunnerOpen(false); }} />}
      {editEv && <EditPaModal sheet={sheet} ev={editEv} onClose={() => setEditEv(null)} />}
      {finish && <FinishModal sheet={sheet} onClose={() => setFinish(false)} />}
      {pickBatter && (
        <Modal open onClose={() => setPickBatter(false)} title="打者を変える">
          <p className="text-xs text-muted mb-2">打順をとばしてしまったときなどに。メンバーの交代は「⚙️ 打順・設定」で名前を変えます。</p>
          <div className="flex flex-col gap-1.5">
            {lineup.map((l, i) => (
              <button key={i} className={`btn btn-sm justify-start ${i + 1 === slot ? "btn-primary" : "btn-ghost"}`} onClick={() => { setSlotOverride(i + 1); setPickBatter(false); }}>{i + 1}番　{l.name || "—"}</button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

const BTN_LABEL: Partial<Record<PaResult, string>> = { K: "三振", KL: "見逃三振", FF: "邪飛", DP: "併殺", SAC: "バント", SF: "犠飛" };
function ResultGroup({ title, items, tone, onPick, hint }: { title: string; items: PaResult[]; tone: "hit" | "out" | "etc"; onPick: (r: PaResult) => void; hint: PaResult[] }) {
  const cls = tone === "hit" ? "!bg-[var(--lime)]/20 !text-[var(--lime)] !border-[var(--lime)]/40" : tone === "out" ? "!bg-[#247bde]/25 !text-[#9cc6ff] !border-[#247bde]/50" : "!bg-[var(--gold)]/15 !text-[var(--gold)] !border-[var(--gold)]/40";
  return (
    <div className="mb-2 last:mb-0">
      <div className="text-[11px] text-muted font-bold mb-1">{title}</div>
      <div className="grid grid-cols-4 gap-1.5">
        {items.map((r) => (
          <button key={r} className={`btn btn-sm btn-ghost !px-1 !text-[13px] border ${cls} ${hint.includes(r) ? "ring-2 ring-white pulse" : ""}`} onClick={() => onPick(r)}>{BTN_LABEL[r] || RESULT_LABEL[r]}</button>
        ))}
      </div>
    </div>
  );
}

function PitcherChange({ sheet, defense }: { sheet: ScoreSheet; defense: ScoreSide }) {
  const [open, setOpen] = useState(false);
  const cur = defense === "us" ? sheet.ourPitcher : sheet.oppPitcher || "";
  const [name, setName] = useState(cur);
  return (
    <>
      <button className="btn btn-ghost btn-sm !min-h-8 !px-2 shrink-0" onClick={() => { setName(cur); setOpen(true); }}>交代</button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={defense === "us" ? "ピッチャー交代（自チーム）" : "ピッチャー交代（相手）"}>
          {defense === "us" && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {sheet.lineup.filter((l) => l.name).map((l, i) => <button key={i} className={`btn btn-sm ${name === l.name ? "btn-primary" : "btn-ghost"}`} onClick={() => setName(l.name)}>{l.name}</button>)}
            </div>
          )}
          <Field label="名前"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={defense === "us" ? "名前" : "例：背番号1"} /></Field>
          <button className="btn btn-primary w-full" onClick={() => { mutateSheet(sheet.id, (s) => (defense === "us" ? { ...s, ourPitcher: name.trim() } : { ...s, oppPitcher: name.trim() })); setOpen(false); }}>この投手にする</button>
        </Modal>
      )}
    </>
  );
}

/** 相手の攻撃を点だけで入れる */
function RunsHalf({ sheet, inning, pitcher, onAdd }: { sheet: ScoreSheet; inning: number; pitcher: string; onAdd: (e: ScoreEvent) => void }) {
  const [runs, setRuns] = useState(0);
  const [np, setNp] = useState(0);
  return (
    <Card className="!p-3">
      <div className="font-bold mb-1">相手の攻撃（{halfLabel(sheet, inning, "them")}）</div>
      <p className="text-xs text-muted mb-2">相手は点だけ記録する設定です。くわしく入れたいときは「⚙️ 打順・設定」で変えられます。</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="この回の相手の点"><NumberStepper value={runs} onChange={setRuns} /></Field>
        <Field label="この回の球数" hint="わからなければ0"><NumberStepper value={np} onChange={setNp} quick={[5, 10]} /></Field>
      </div>
      <button className="btn btn-primary w-full" onClick={() => onAdd({ id: uid("ev"), side: "them", inning, kind: "runs", runs, np, pitcher: pitcher || undefined, moves: [] })}>チェンジ（次の攻撃へ）</button>
    </Card>
  );
}

// ============ 打席の結果を入れる
type Dest = 0 | 1 | 2 | 3 | 4 | "out"; // 0 = そのまま
function PlayModal({ sheet, rep, result, slot, batter, isMe, pitches, pitcher, onClose, onDone }: {
  sheet: ScoreSheet; rep: Replay; result: PaResult; slot: number; batter: string; isMe: boolean; pitches: ScorePitch[]; pitcher: string;
  onClose: () => void; onDone: (ev: ScoreEvent) => void;
}) {
  const { cur } = rep;
  const [batterKey] = useState(() => uid("pa"));
  const [dests, setDests] = useState<Record<string, Dest>>(() => toDests(defaultMoves(result, cur.bases, cur.outs, { key: batterKey, name: batter }), cur.bases, batterKey));
  const [dir, setDir] = useState<[number, number] | undefined>();
  const [fielders, setFielders] = useState<number[]>([]);
  const [rbiTouched, setRbiTouched] = useState<number | null>(null);
  const [np, setNp] = useState(pitches.length);
  const [memo, setMemo] = useState("");
  const moves = fromDests(dests, cur.bases, { key: batterKey, name: batter });
  const problem = movesProblem(cur.bases, moves);
  const rbi = rbiTouched ?? defaultRbi(result, moves);
  const batted = isBatted(result);
  const preview: ScoreEvent = { id: batterKey, side: cur.side, inning: cur.inning, kind: "pa", result, fielders, moves };

  return (
    <Modal open onClose={onClose} title={`${slot}番 ${batter}：${RESULT_LABEL[result]}`} wide>
      {batted && (
        <>
          <div className="text-sm font-bold mb-1">打球が飛んだところをタップ{isMe ? <span className="text-lime">（奨也くんの打球方向に残ります）</span> : <span className="text-muted text-xs">（なくてもOK）</span>}</div>
          <div className="max-w-[360px] mx-auto">
            <FieldDiagram showPositions dots={dir ? [{ x: dir[0], y: dir[1], color: "#ffffff" }] : []} onTap={(x, y) => { setDir([x, y]); setFielders(defaultFielders(result, nearestFielder(x, y))); }} />
          </div>
          <div className="text-sm font-bold mt-3 mb-1">守備（とった人 → 投げた先）<span className="font-display text-lime ml-2">{notation(preview)} {fieldersText(preview)}</span></div>
          <div className="grid grid-cols-9 gap-1">
            {POS_JA.slice(1).map((p, i) => <button key={i} className="btn btn-ghost btn-sm !px-0 !min-h-9" onClick={() => setFielders([...fielders, i + 1])}>{p}</button>)}
          </div>
          {fielders.length > 0 && <button className="btn btn-ghost btn-sm !min-h-8 mt-1" onClick={() => setFielders([])}>守備をクリア</button>}
        </>
      )}

      <div className="text-sm font-bold mt-3 mb-1">走者の動き（ふつうの動きを入れてあります。ちがえば直す）</div>
      <RunnerRows bases={cur.bases} batter={{ key: batterKey, name: batter }} dests={dests} onChange={(k, v) => setDests({ ...dests, [k]: v })} />
      {problem && <p className="text-xs text-[#ff8a8e] mt-1">{problem}</p>}

      <div className="grid grid-cols-2 gap-3 mt-3">
        <Field label="打点"><NumberStepper value={rbi} onChange={setRbiTouched} max={4} /></Field>
        <Field label="この打席の球数"><NumberStepper value={np} onChange={setNp} /></Field>
      </div>
      <Field label="メモ（なくてもOK）"><input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="例：初球をうった" /></Field>
      <button className="btn btn-primary w-full" disabled={!!problem} onClick={() => onDone({
        id: batterKey, side: cur.side, inning: cur.inning, kind: "pa", slot, batter, me: isMe || undefined, result,
        fielders: fielders.length ? fielders : undefined, dir, pitches: pitches.length ? pitches : undefined, np, rbi, moves, pitcher: pitcher || undefined, memo: memo.trim() || undefined,
      })}>きまり</button>
    </Modal>
  );
}

function toDests(moves: ScoreRunnerMove[], bases: Bases, batterKey: string): Record<string, Dest> {
  const out: Record<string, Dest> = {};
  for (const b of [1, 2, 3] as const) if (bases[b]) out[bases[b]!.key] = 0;
  out[batterKey] = "out";
  for (const m of moves) out[m.runner] = m.to;
  return out;
}
function fromDests(dests: Record<string, Dest>, bases: Bases, batter?: { key: string; name: string }): ScoreRunnerMove[] {
  const moves: ScoreRunnerMove[] = [];
  if (batter) { const d = dests[batter.key]; moves.push({ runner: batter.key, name: batter.name, from: 0, to: (d === 0 ? "out" : d) as ScoreRunnerMove["to"] }); }
  for (const b of [3, 2, 1] as const) {
    const r = bases[b];
    if (!r) continue;
    const d = dests[r.key];
    if (d === 0 || d === undefined || d === b) continue;
    moves.push({ runner: r.key, name: r.name, from: b, to: d as ScoreRunnerMove["to"] });
  }
  return moves;
}

function RunnerRows({ bases, batter, dests, onChange }: { bases: Bases; batter?: { key: string; name: string }; dests: Record<string, Dest>; onChange: (key: string, d: Dest) => void }) {
  const rows: { key: string; name: string; from: 0 | 1 | 2 | 3 }[] = [];
  if (batter) rows.push({ ...batter, from: 0 });
  for (const b of [1, 2, 3] as const) if (bases[b]) rows.push({ ...bases[b]!, from: b });
  if (rows.length === 0) return <p className="text-xs text-muted">走者はいません</p>;
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r) => {
        const opts: { v: Dest; label: string }[] = [];
        if (r.from > 0) opts.push({ v: 0, label: "そのまま" });
        for (const b of [1, 2, 3] as const) if (b > r.from) opts.push({ v: b, label: `${b}塁` });
        opts.push({ v: 4, label: "生還" }, { v: "out", label: "アウト" });
        const cur = dests[r.key] ?? (r.from > 0 ? 0 : "out");
        return (
          <div key={r.key} className="rounded-xl bg-black/20 p-2">
            <div className="text-xs font-bold mb-1">{r.from === 0 ? "打者" : `${r.from}塁走者`}　{r.name}</div>
            <div className="flex flex-wrap gap-1">
              {opts.map((o) => (
                <button key={String(o.v)} className={`btn btn-sm !min-h-8 !px-2 !text-xs ${cur === o.v ? (o.v === "out" ? "!bg-[#e5484d] !text-white" : o.v === 4 ? "btn-primary" : "btn-blue") : "btn-ghost"}`} onClick={() => onChange(r.key, o.v)}>{o.label}</button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RunnerModal({ bases, onClose, onDone }: { bases: Bases; onClose: () => void; onDone: (play: RunnerPlay, moves: ScoreRunnerMove[]) => void }) {
  const [play, setPlay] = useState<RunnerPlay>("SB");
  const [dests, setDests] = useState<Record<string, Dest>>(() => toDests(defaultRunnerMoves("SB", bases), bases, "_"));
  const moves = fromDests(dests, bases);
  const problem = movesProblem(bases, moves);
  return (
    <Modal open onClose={onClose} title="走者のプレー">
      <div className="flex flex-wrap gap-1.5 mb-3">
        {(Object.keys(PLAY_LABEL) as RunnerPlay[]).map((p) => (
          <button key={p} className={`btn btn-sm ${play === p ? "btn-primary" : "btn-ghost"}`} onClick={() => { setPlay(p); setDests(toDests(defaultRunnerMoves(p, bases), bases, "_")); }}>{PLAY_LABEL[p]}</button>
        ))}
      </div>
      <RunnerRows bases={bases} dests={dests} onChange={(k, v) => setDests({ ...dests, [k]: v })} />
      {problem && <p className="text-xs text-[#ff8a8e] mt-1">{problem}</p>}
      <button className="btn btn-primary w-full mt-3" disabled={!!problem || moves.length === 0} onClick={() => onDone(play, moves)}>きまり</button>
    </Modal>
  );
}

// ============ これまでの記録
function describe(e: ScoreEvent): string {
  if (e.kind === "pa") return `${e.slot}番 ${e.batter}　${notation(e)}${fieldersText(e) ? `（${fieldersText(e)}）` : ""}${e.rbi ? `　打点${e.rbi}` : ""}`;
  if (e.kind === "runner") return `${PLAY_LABEL[e.play || "ADV"]}：${e.moves.map((m) => `${m.name} ${m.from}塁→${m.to === "out" ? "アウト" : m.to === 4 ? "生還" : `${m.to}塁`}`).join("、")}`;
  if (e.kind === "place") return `タイブレーク：${e.moves.map((m) => `${m.to}塁 ${m.name}`).join("・")}`;
  if (e.kind === "runs") return `相手の攻撃 ${e.runs ?? 0}点${e.np ? `（${e.np}球）` : ""}`;
  return "チェンジ";
}
function EventLog({ sheet, rep, onEdit }: { sheet: ScoreSheet; rep: Replay; onEdit: (e: ScoreEvent) => void }) {
  const [all, setAll] = useState(false);
  const evs = [...sheet.events].reverse();
  const shown = all ? evs : evs.slice(0, 8);
  if (evs.length === 0) return <p className="text-xs text-muted text-center py-2">1球目から記録をはじめましょう。球数を数えないときは、結果のボタンだけ押せばOKです。</p>;
  return (
    <Card className="!p-3">
      <div className="font-bold mb-2">これまでの記録 <span className="text-xs text-muted font-normal">（打席をタップすると直せます）</span></div>
      <div className="flex flex-col divide-y divide-white/10">
        {shown.map((e) => {
          const outs = rep.outsBefore[e.id] ?? 0;
          const outsAfter = outs + e.moves.filter((m) => m.to === "out").length;
          return (
            <div key={e.id} className={`py-1.5 text-sm flex items-center gap-2 ${e.kind === "pa" ? "tap" : ""}`} onClick={() => e.kind === "pa" && onEdit(e)}>
              <span className="text-[11px] text-muted w-12 shrink-0">{halfLabel(sheet, e.inning, e.side)}</span>
              <span className={`flex-1 min-w-0 truncate ${e.me ? "text-lime font-bold" : ""}`}>{describe(e)}</span>
              {e.kind !== "runs" && e.kind !== "end" && outsAfter > outs && <span className="text-[11px] text-[#ff8a8e] shrink-0">{outsAfter}アウト</span>}
            </div>
          );
        })}
      </div>
      {evs.length > 8 && <button className="btn btn-ghost btn-sm w-full mt-2" onClick={() => setAll(!all)}>{all ? "少なく表示" : `ぜんぶ見る（${evs.length}）`}</button>}
    </Card>
  );
}

/** 打席の結果・守備・打球方向・打点・球数・メモを直す（走者の動きは「1つ取り消す」でやり直す） */
function EditPaModal({ sheet, ev, onClose }: { sheet: ScoreSheet; ev: ScoreEvent; onClose: () => void }) {
  const [e, setE] = useState<ScoreEvent>({ ...ev });
  const set = (p: Partial<ScoreEvent>) => setE({ ...e, ...p });
  const results = Object.keys(RESULT_LABEL) as PaResult[];
  return (
    <Modal open onClose={onClose} title={`${halfLabel(sheet, ev.inning, ev.side)} ${ev.slot}番 ${ev.batter} を直す`} wide>
      <p className="text-xs text-muted mb-2">走者の動き・アウトを直したいときは、そこまで「↩ 1つ取り消す」でもどしてから入れ直してください。</p>
      <Field label="結果">
        <select className="input" value={e.result} onChange={(x) => set({ result: x.target.value as PaResult })}>
          {results.map((r) => <option key={r} value={r}>{RESULT_LABEL[r]}</option>)}
        </select>
      </Field>
      {isBatted(e.result) && (
        <>
          <div className="text-sm font-bold mb-1">打球方向 <span className="font-display text-lime ml-2">{notation(e)} {fieldersText(e)}</span></div>
          <div className="max-w-[320px] mx-auto">
            <FieldDiagram showPositions dots={e.dir ? [{ x: e.dir[0], y: e.dir[1], color: "#fff" }] : []} onTap={(x, y) => set({ dir: [x, y], fielders: defaultFielders(e.result!, nearestFielder(x, y)) })} />
          </div>
          <div className="grid grid-cols-9 gap-1 mt-2">
            {POS_JA.slice(1).map((p, i) => <button key={i} className="btn btn-ghost btn-sm !px-0 !min-h-9" onClick={() => set({ fielders: [...(e.fielders || []), i + 1] })}>{p}</button>)}
          </div>
          {(e.fielders?.length || 0) > 0 && <button className="btn btn-ghost btn-sm !min-h-8 mt-1" onClick={() => set({ fielders: undefined })}>守備をクリア</button>}
        </>
      )}
      <div className="grid grid-cols-2 gap-3 mt-3">
        <Field label="打点"><NumberStepper value={e.rbi || 0} onChange={(v) => set({ rbi: v })} max={4} /></Field>
        <Field label="球数"><NumberStepper value={e.np ?? e.pitches?.length ?? 0} onChange={(v) => set({ np: v })} /></Field>
      </div>
      <Field label="メモ"><input className="input" value={e.memo || ""} onChange={(x) => set({ memo: x.target.value })} /></Field>
      <button className="btn btn-primary w-full" onClick={() => { mutateSheet(sheet.id, (s) => ({ ...s, events: s.events.map((x) => (x.id === e.id ? e : x)) })); onClose(); }}>保存</button>
    </Modal>
  );
}

// ============ 試合終了
function FinishModal({ sheet, onClose }: { sheet: ScoreSheet; onClose: () => void }) {
  const data = useAppData();
  const t = totals(sheet);
  const mine = myLine(sheet);
  const meName = sheet.lineup.find((l) => l.me)?.name || data.profile.nameJa || "奨也";
  const finish = () => {
    let r: ReturnType<typeof saveGame> | null = null;
    updateData((d) => {
      const s = d.scoresheets.find((x) => x.id === sheet.id);
      if (!s) return d;
      const g = sheetToGame(d, s);
      r = saveGame(d, g);
      return upsertSheet(r.data, { ...s, status: "final", gameId: g.id });
    });
    if (r) celebrateGain(r, "試合記録");
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="試合終了">
      <Linescore sheet={sheet} />
      <div className="font-display text-2xl text-center my-3">{t.us.r > t.them.r ? "🎉 勝ち！" : t.us.r < t.them.r ? "負け" : "引き分け"}　<span className="num">{t.us.r} - {t.them.r}</span></div>
      <Card className="!bg-black/20 mb-3">
        <div className="font-bold mb-1">⭐ {meName}の成績</div>
        <div className="text-sm num">{mine.pa}打席 {mine.ab}打数 <b className="text-lime">{mine.hits}安打</b> {mine.rbi}打点 {mine.runs}得点 {mine.walks}四死球 {mine.steals}盗塁</div>
        {!sheet.lineup.some((l) => l.me) && <p className="text-xs text-[#ff8a8e] mt-1">打順に「⭐ 奨也」の印がありません。「⚙️ 打順・設定」でつけてください。</p>}
      </Card>
      <p className="text-xs text-muted mb-3">「試合記録」にこの成績が入り、打率などの通算成績・メダル・XP につながります。あとで直して、もう一度押すと数字だけ上書きされます。</p>
      <button className="btn btn-primary w-full" onClick={finish}>試合終了して、試合記録に入れる</button>
    </Modal>
  );
}

// ============ スコア表
function SheetTab({ sheet }: { sheet: ScoreSheet }) {
  const rep = replay(sheet);
  const print = () => {
    document.body.classList.add("printing-sheet");
    const done = () => { document.body.classList.remove("printing-sheet"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
  };
  return (
    <div>
      <div className="flex gap-2 mb-2 no-print">
        <p className="text-xs text-muted flex-1">赤字はヒット、●は打点、Ⅰ Ⅱ Ⅲ はアウトの順。塁の図は進んだところまで線、かえったら黒くぬります。</p>
        <button className="btn btn-ghost btn-sm shrink-0" onClick={print}>🖨 印刷・PDF</button>
      </div>
      <div className="print-area rounded-2xl bg-[#fffdf6] text-black p-3">
        <div className="flex items-baseline gap-2 mb-2">
          <div className="font-bold text-base">{sheet.team || "自チーム"} vs {sheet.opponent || "相手"}</div>
          <div className="text-xs text-black/60">{formatJa(sheet.date)}{sheet.tournament ? `・${sheet.tournament}` : ""}{sheet.place ? `・${sheet.place}` : ""}</div>
        </div>
        <Linescore sheet={sheet} paper />
        <div className="mt-3"><PaperSheet sheet={sheet} side="us" rep={rep} /></div>
        {sheet.oppMode === "detail" && <div className="mt-3"><PaperSheet sheet={sheet} side="them" rep={rep} /></div>}
        <PitchTable sheet={sheet} paper />
      </div>
    </div>
  );
}

function PitchTable({ sheet, paper }: { sheet: ScoreSheet; paper?: boolean }) {
  const ours = pitchingLines(sheet, "us");
  if (ours.length === 0) return null;
  const c = paper ? "border border-black/60 px-1.5 py-0.5 text-center" : "px-1.5 py-1 text-center";
  const detail = sheet.oppMode === "detail";
  return (
    <div className="mt-3 scroll-x">
      <div className={`font-bold mb-1 ${paper ? "text-sm" : ""}`}>投手（{sheet.team || "自チーム"}）</div>
      <table className="num text-xs w-full">
        <thead><tr className={paper ? "bg-[#f1ead8]" : "text-muted"}><th className={`${c} text-left`}>名前</th>{detail && <th className={c}>投球回</th>}<th className={c}>球数</th>{detail && <><th className={c}>打者</th><th className={c}>被安打</th><th className={c}>奪三振</th><th className={c}>四死球</th></>}<th className={c}>失点</th></tr></thead>
        <tbody>
          {ours.map((p) => (
            <tr key={p.name} className={paper ? "" : "border-t border-white/10"}>
              <td className={`${c} text-left font-bold`}>{p.name}</td>{detail && <td className={c}>{fmtIp(p.outs)}</td>}<td className={c}>{p.np || "—"}</td>
              {detail && <><td className={c}>{p.bf}</td><td className={c}>{p.h}</td><td className={c}>{p.k}</td><td className={c}>{p.bb}</td></>}<td className={c}>{p.r}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ============ 成績
function StatsTab({ sheet }: { sheet: ScoreSheet }) {
  const data = useAppData();
  const mine = myLine(sheet);
  const meName = sheet.lineup.find((l) => l.me)?.name || data.profile.nameJa;
  const game = data.games.find((g) => g.id === sheet.gameId);
  const reflect = () => {
    let r: ReturnType<typeof saveGame> | null = null;
    updateData((d) => {
      const s = d.scoresheets.find((x) => x.id === sheet.id);
      if (!s) return d;
      const g = sheetToGame(d, s);
      r = saveGame(d, g);
      return upsertSheet(r.data, { ...s, gameId: g.id });
    });
    if (r) celebrateGain(r, "試合記録");
  };
  return (
    <div className="flex flex-col gap-3">
      <Card className="!p-3 ring-1 ring-[var(--lime)]/40">
        <div className="font-bold mb-1">⭐ {meName}</div>
        <div className="grid grid-cols-4 gap-1 text-center num">
          {[["打席", mine.pa], ["打数", mine.ab], ["安打", mine.hits], ["打点", mine.rbi], ["得点", mine.runs], ["四死球", mine.walks], ["盗塁", mine.steals], ["長打", mine.doubles + mine.triples + mine.homeruns]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl bg-black/20 py-1.5"><div className="font-display text-xl">{v}</div><div className="text-[10px] text-muted">{l}</div></div>
          ))}
        </div>
        <div className="flex gap-2 mt-2 items-center">
          <span className="text-xs text-muted flex-1">{game ? "試合記録に入っています" : "まだ試合記録に入っていません"}</span>
          <button className="btn btn-ghost btn-sm" onClick={reflect}>{game ? "試合記録を更新" : "試合記録に入れる"}</button>
        </div>
      </Card>
      <BatTable sheet={sheet} side="us" />
      {sheet.oppMode === "detail" && <BatTable sheet={sheet} side="them" />}
      <Card className="!p-3"><PitchTable sheet={sheet} /></Card>
    </div>
  );
}

function BatTable({ sheet, side }: { sheet: ScoreSheet; side: ScoreSide }) {
  const lines = battingLines(sheet, side);
  const c = "px-1 py-1 text-center";
  const sum = lines.reduce((a, l) => ({ pa: a.pa + l.pa, ab: a.ab + l.ab, h: a.h + l.h, rbi: a.rbi + l.rbi, r: a.r + l.r, bb: a.bb + l.bb, k: a.k + l.k, sb: a.sb + l.sb }), { pa: 0, ab: 0, h: 0, rbi: 0, r: 0, bb: 0, k: 0, sb: 0 });
  return (
    <Card className="!p-3">
      <div className="font-bold mb-1">打撃（{side === "us" ? sheet.team || "自チーム" : sheet.opponent || "相手"}）</div>
      <div className="scroll-x">
        <table className="num text-xs w-full">
          <thead><tr className="text-muted"><th className={c}>順</th><th className={`${c} text-left`}>名前</th><th className={c}>打席</th><th className={c}>打数</th><th className={c}>安打</th><th className={c}>打点</th><th className={c}>得点</th><th className={c}>四死</th><th className={c}>三振</th><th className={c}>盗塁</th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.slot} className={`border-t border-white/10 ${l.me ? "text-lime font-bold" : ""}`}>
                <td className={c}>{l.slot}</td><td className={`${c} text-left whitespace-nowrap`}>{l.names.join("→")}</td><td className={c}>{l.pa}</td><td className={c}>{l.ab}</td><td className={c}>{l.h}</td><td className={c}>{l.rbi}</td><td className={c}>{l.r}</td><td className={c}>{l.bb}</td><td className={c}>{l.k}</td><td className={c}>{l.sb}</td>
              </tr>
            ))}
            <tr className="border-t border-white/30 font-bold"><td className={c}></td><td className={`${c} text-left`}>計</td><td className={c}>{sum.pa}</td><td className={c}>{sum.ab}</td><td className={c}>{sum.h}</td><td className={c}>{sum.rbi}</td><td className={c}>{sum.r}</td><td className={c}>{sum.bb}</td><td className={c}>{sum.k}</td><td className={c}>{sum.sb}</td></tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ============ 打球方向
function SprayTab({ sheet }: { sheet: ScoreSheet }) {
  const [who, setWho] = useState<"me" | "team">("me");
  const evs = sheet.events.filter((e) => e.side === "us" && e.kind === "pa" && e.dir && (who === "team" || e.me));
  const dots: FieldDot[] = evs.map((e) => ({ x: e.dir![0], y: e.dir![1], color: dotColor(e), label: who === "team" ? `${e.slot}` : notation(e) }));
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={who} options={[{ v: "me" as const, label: "⭐ 奨也くん" }, { v: "team" as const, label: "チーム全員" }]} onChange={setWho} />
      <Card className="!p-3">
        <div className="max-w-[420px] mx-auto"><FieldDiagram dots={dots} showPositions /></div>
        <div className="flex gap-3 justify-center text-xs mt-2">
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#a8e66c] mr-1" />ヒット</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#6aa8ff] mr-1" />アウト</span>
          <span><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#e8b923] mr-1" />エラー・野選</span>
        </div>
        {dots.length === 0 && <p className="text-xs text-muted text-center mt-2">打球方向が入った打席はまだありません</p>}
        {who === "team" && dots.length > 0 && <p className="text-[11px] text-muted text-center mt-1">数字は打順</p>}
      </Card>
      <p className="text-xs text-muted text-center">これまでの全試合の打球方向は「試合記録」で見られます</p>
    </div>
  );
}

// ============ 打順・設定
function SetupModal({ sheet, prefill, onClose, onSaved, onDeleted }: { sheet: ScoreSheet | null; prefill?: { date: string; opponent: string }; onClose: () => void; onSaved?: (id: string) => void; onDeleted?: () => void }) {
  const data = useAppData();
  const [s, setS] = useState<ScoreSheet>(() => (sheet ? { ...sheet, lineup: sheet.lineup.map((l) => ({ ...l })), oppLineup: sheet.oppLineup.map((l) => ({ ...l })) } : blankSheet(data, prefill)));
  const isNew = !sheet;
  const set = (p: Partial<ScoreSheet>) => setS({ ...s, ...p });
  const setSlot = (which: "lineup" | "oppLineup", i: number, p: Partial<ScoreLineupSlot>) => set({ [which]: s[which].map((l, j) => (j === i ? { ...l, ...p } : p.me ? { ...l, me: false } : l)) } as Partial<ScoreSheet>);
  const save = () => {
    const fixed: ScoreSheet = { ...s, opponent: s.opponent.trim(), team: s.team.trim(), lineup: s.lineup.map((l) => ({ ...l, name: l.name.trim() })) };
    updateData((d) => upsertSheet(d, fixed));
    onClose();
    onSaved?.(fixed.id);
  };
  return (
    <Modal open onClose={onClose} title={isNew ? "新しい試合" : "打順・設定"} wide>
      <div className="grid grid-cols-2 gap-2">
        <Field label="試合日"><input className="input" type="date" value={s.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <Field label="大会・種類"><input className="input" value={s.tournament || ""} onChange={(e) => set({ tournament: e.target.value })} placeholder="練習試合／新人戦" /></Field>
        <Field label="自分のチーム"><input className="input" value={s.team} onChange={(e) => set({ team: e.target.value })} placeholder="チーム名" /></Field>
        <Field label="対戦相手"><input className="input" value={s.opponent} onChange={(e) => set({ opponent: e.target.value })} /></Field>
      </div>
      <Field label="球場（なくてもOK）"><input className="input" value={s.place || ""} onChange={(e) => set({ place: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="自分のチームは"><Segmented value={s.topSide} options={[{ v: "us" as ScoreSide, label: "先攻" }, { v: "them" as ScoreSide, label: "後攻" }]} onChange={(v) => set({ topSide: v })} /></Field>
        <Field label="何回まで" hint="学童は6回。延長は自動で増えます"><NumberStepper value={s.innings} onChange={(v) => set({ innings: Math.max(1, v) })} min={1} max={12} /></Field>
      </div>
      <Field label="相手の攻撃の記録" hint="点だけ＝毎回の点を入れるだけ。くわしく＝相手も1打席ずつ（自チームの投手の成績が出ます）">
        <Segmented value={s.oppMode} options={[{ v: "runs" as const, label: "点だけ" }, { v: "detail" as const, label: "くわしく" }]} onChange={(v) => set({ oppMode: v })} />
      </Field>
      <Field label="1日の球数の上限" hint="全軟連：1日70球（4年生以下は60球）">
        <Segmented value={String(s.pitchLimit)} options={[{ v: "70", label: "70球" }, { v: "60", label: "60球（4年以下）" }]} onChange={(v) => set({ pitchLimit: +v })} />
      </Field>

      <div className="font-display text-base mt-3 mb-1">打順（自分のチーム）</div>
      <p className="text-[11px] text-muted mb-2">⭐ をつけた人が奨也くん（成績が試合記録に入ります）。名前のかわりに背番号だけでもOK。途中の交代は名前を書きかえます（それまでの打席は前の人のまま）。</p>
      <LineupEditor slots={s.lineup} withMe onChange={(i, p) => setSlot("lineup", i, p)} onCount={(n) => set({ lineup: resize(s.lineup, n) })} />
      <Field label="自分のチームのピッチャー">
        <input className="input" list="sb-pitchers" value={s.ourPitcher} onChange={(e) => set({ ourPitcher: e.target.value })} placeholder="名前" />
        <datalist id="sb-pitchers">{s.lineup.filter((l) => l.name).map((l, i) => <option key={i} value={l.name} />)}</datalist>
      </Field>
      {s.oppMode === "detail" && (
        <>
          <div className="font-display text-base mt-3 mb-1">相手の打順</div>
          <LineupEditor slots={s.oppLineup} onChange={(i, p) => setSlot("oppLineup", i, p)} onCount={(n) => set({ oppLineup: resize(s.oppLineup, n, true) })} />
          <Field label="相手のピッチャー（なくてもOK）"><input className="input" value={s.oppPitcher || ""} onChange={(e) => set({ oppPitcher: e.target.value })} placeholder="例：背番号1" /></Field>
        </>
      )}
      <div className="flex gap-2 mt-2">
        {!isNew && <button className="btn btn-danger btn-sm" onClick={() => { if (confirm("このスコアブックを消しますか？（試合記録に入れた成績は残ります）")) { updateData((d) => ({ ...d, scoresheets: d.scoresheets.filter((x) => x.id !== s.id) })); onClose(); onDeleted?.(); } }}>消す</button>}
        <button className="btn btn-primary flex-1" onClick={save}>{isNew ? "この打順ではじめる" : "保存"}</button>
      </div>
    </Modal>
  );
}

function resize(slots: ScoreLineupSlot[], n: number, opp?: boolean): ScoreLineupSlot[] {
  const out = slots.slice(0, n);
  while (out.length < n) out.push({ name: opp ? `${out.length + 1}番` : "", pos: 0 });
  return out;
}

function LineupEditor({ slots, withMe, onChange, onCount }: { slots: ScoreLineupSlot[]; withMe?: boolean; onChange: (i: number, p: Partial<ScoreLineupSlot>) => void; onCount: (n: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5 mb-2">
      {slots.map((l, i) => (
        <div key={i} className={`flex items-center gap-1.5 rounded-xl p-1 ${l.me ? "bg-[var(--lime)]/15" : ""}`}>
          <span className="font-display w-6 text-center">{i + 1}</span>
          <input className="input !py-1.5 flex-1 min-w-0" value={l.name} onChange={(e) => onChange(i, { name: e.target.value })} placeholder="名前" aria-label={`${i + 1}番の名前`} />
          <input className="input !py-1.5 !w-14 text-center" value={l.number || ""} onChange={(e) => onChange(i, { number: e.target.value })} placeholder="#" inputMode="numeric" aria-label={`${i + 1}番の背番号`} />
          <select className="input !py-1.5 !w-[4.2rem] !px-1" value={l.pos} onChange={(e) => onChange(i, { pos: +e.target.value })} aria-label={`${i + 1}番の守備`}>
            {POS_JA.map((p, k) => <option key={k} value={k}>{k === 0 ? "守備" : `${k} ${p}`}</option>)}
          </select>
          {withMe && <button className={`btn btn-sm !min-h-9 !px-2 ${l.me ? "btn-primary" : "btn-ghost"}`} onClick={() => onChange(i, { me: !l.me })} aria-label="奨也の印">⭐</button>}
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-ghost btn-sm flex-1" disabled={slots.length <= 1} onClick={() => onCount(slots.length - 1)}>− 1人へらす</button>
        <button className="btn btn-ghost btn-sm flex-1" disabled={slots.length >= 15} onClick={() => onCount(slots.length + 1)}>＋ 1人ふやす</button>
      </div>
    </div>
  );
}
