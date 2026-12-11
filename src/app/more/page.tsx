"use client";
import Link from "next/link";
import { Card, Ic, PageHeader } from "@/components/ui";
import { NAV_ICON } from "@/lib/img";
import { useAppData, updateData, useHydrated } from "@/lib/store";
import { unreadNotesForParent } from "@/lib/notify";

// 各画面の「いつ使う・どう使う」。小4本人が読める言葉で書く
interface Item {
  href: string;
  icon: string;
  label: string;
  when: string; // いつ使う（1行）
  steps: string[]; // つかいかた
  tips?: string[]; // ちょっとしたコツ
  parent?: boolean; // 保護者用
}

const TABS: Item[] = [
  {
    href: "/home", icon: "🏠", label: "ホーム",
    when: "毎日さいしょに開く画面",
    steps: ["今日のミッションを確認する", "レベルと XP（けいけんち）を見る", "お父さんからの応援メッセージを読む", "次にもらえるアイテムをチェック"],
  },
  {
    href: "/practice", icon: "🎯", label: "ミッション",
    when: "練習したら、その日のうちに記録する",
    steps: ["練習したメニュー（素振りなど）をタップ", "やった回数や時間を入れる（＋ボタンでかんたん）", "「ミッション達成！」を押すと XP がもらえる"],
    tips: ["同じミッションの XP は1日1回。追加でやった分は回数に足される", "休みの日は「きょうは休養日にする」を押す（れんぞく記録が続く）", "ゴロ捕球・送球・走塁は「実測を入れる」で成功数やタイムも残せる", "「グローブを磨く」「スパイクを磨く」「道具をそろえる」も毎日のミッション。道具を大切にする選手は上手くなる"],
  },
  {
    href: "/player", icon: "🧢", label: "選手",
    when: "自分の選手カードを見たい・直したいとき",
    steps: ["6つの能力（ミート・パワー・走力・守備・送球・野球知識）のレーダーを見る", "装備中のバットやグローブを見る", "右上の「✏️ 編集」で背番号・チーム名・ポジション・写真を入れる"],
    tips: ["能力は練習すると少しずつ上がる（ゲームの数字）", "「カードに使う」でイラスト／キャラクター／写真を選べる"],
  },
  {
    href: "/road", icon: "🛣️", label: "道（夢へのロードマップ）",
    when: "目標を達成したとき・目標を見直すとき",
    steps: ["目標をタップして開く", "できたら「🏁 達成した！」を押す（XP がもらえる）", "写真や動画、そのときの気持ちをコメントに残す"],
    tips: ["「＋ 目標」で自分の目標を足せる", "いちばん上の夢は「選手 → 編集」で変えられる"],
  },
];

const ITEMS: Item[] = [
  {
    href: "/schedule", icon: "📅", label: "予定（スケジュール）",
    when: "チーム練習・試合・大会の日を入れておく",
    steps: ["「＋ 予定」を押す（カレンダーの日を選んでからでもOK）", "種類（練習・試合・大会・そのほか）、時間、場所、持ち物メモを入れる", "ホーム画面に「あした 試合」のように次の予定が出る"],
    tips: ["試合や大会の日になると、予定から「記録」ボタンで試合記録に進める", "練習の履歴カレンダーにも予定のマークが出る"],
  },
  {
    href: "/games", icon: "🏟️", label: "試合記録",
    when: "試合が終わったあとに",
    steps: ["「＋ 試合」を押す", "相手・結果・打数・安打・打点・盗塁などを入れる", "守備の良かったプレー、できたこと、次はこうする、を書く", "保存すると XP がもらえる"],
    tips: ["打率・出塁率・通算成績は自動で計算される", "初ヒット・初盗塁などのメダルは試合記録から判定される"],
  },
  {
    href: "/scorebook", icon: "📋", label: "スコアブック",
    when: "試合を見ながら、チーム全員を1打席ずつ記録する（お父さん向け）",
    steps: ["「＋ 試合」で相手・先攻/後攻・打順を入れる。奨也くんに ⭐ をつける（次からは前の打順が入っている）", "打席ごとに、1球ずつ「ボール・見逃し・空振り・ファウル」を押す（数えなくてもOK）", "結果のボタン（ヒット・ゴロ・三振・四球…）を押し、打球が飛んだところをグラウンドの図でタップ", "走者の動きは自動で入る。ちがうときだけ直して「きまり」。盗塁・暴投は「🏃 走者のプレー」", "3アウトで自動でチェンジ。相手の攻撃は「点だけ」か「くわしく」を選べる", "終わったら「🏁 試合終了」→ 奨也くんの成績が試合記録に入って XP"],
    tips: ["「📋 スコア表」は紙のスコアブックの形。「🖨 印刷・PDF」で監督やコーチに渡せる", "自分のチームの投手は、きょうの球数と上限（70球・4年以下60球）が出る。近づくと赤くなる", "まちがえたら「↩ 1つ取り消す」。打席をタップすると結果・打球方向・打点を直せる", "延長はそのまま続ければ回が増える。タイブレークはボタン1つでノーアウト1・2塁", "奨也くんの打球方向は、全試合ぶんを「試合記録」の画面で見られる", "予定の試合・大会の「📋 スコア」から始めると、日付と相手が入る"],
  },
  {
    href: "/growth", icon: "📈", label: "成長グラフ",
    when: "どれだけ上手くなったか数字で見たいとき",
    steps: ["期間（7日・30日・3か月・1年）を選ぶ", "見たいもの（素振り回数・練習時間・捕球成功率・20m走…）を選ぶ"],
    tips: ["捕球成功率・送球成功率・20m走は、ミッションの「実測を入れる」で記録したものが出る", "安打数・盗塁数は試合記録から"],
  },
  {
    href: "/trophies", icon: "🏅", label: "メダル・アイテム",
    when: "集めたものを見たいとき・装備を変えたいとき",
    steps: ["「メダル」で取ったメダルと、取り方のヒントを見る", "「アイテム」でレベルアップで手に入れたバット・グローブなどを見る", "アイテムをタップすると装備できる"],
    tips: ["装備はキャラクター（選手 → 編集 →「キャラクター」）の絵に反映される"],
  },
  {
    href: "/quiz", icon: "❓", label: "野球クイズ",
    when: "毎日3問、ルールや守備・走塁の判断を覚える",
    steps: ["A・B・C から答えを選ぶ", "正解でも不正解でも、解説を読む", "3問とも正解するとボーナス XP"],
    tips: ["日付が変わると新しい問題になる", "まちがえても、ペナルティはなし"],
  },
  {
    href: "/note", icon: "📓", label: "野球ノート",
    when: "練習や試合のあと、その日のうちに",
    steps: ["「きょう練習したこと」を書く（ミッションの記録は自動で出る）", "「コーチに言われたこと」を1つずつ追加する（あとで見返せる）", "「この日の写真・動画」の「＋ 追加」で、練習の写真や動画を入れる（複数まとめてOK）。タップしてメモを書く", "「できたこと」「つぎの課題」を1行ずつ。保存すると XP"],
    tips: ["「コーチの言葉」タブで、これまで言われたことをまとめて読める（試合の前に見返そう）", "保存すると、お父さんの画面に「新しいノート」のお知らせが出る", "お父さんがひとことを書くと、ホームにお知らせが出る。ノートを開くと消える"],
  },
  {
    href: "/coach", icon: "🎓", label: "コーチのアドバイス",
    when: "何を練習したらいいか迷ったとき・試合の前",
    steps: ["「きょうのアドバイス」を読む（記録や予定を見て、コーチが3つ選ぶ）", "「今日できる練習」を1つやってみる", "気になったアドバイスは「👨 お父さんと相談する」で相談リストに入れる"],
    tips: ["アドバイスはプロ野球のコーチの考え方をもとにした目安。最後はお父さん・監督・コーチと相談して決める", "相談リストは「お父さんの応援 → 記録」にも出る"],
  },
  {
    href: "/rules", icon: "📖", label: "ルールブック",
    when: "ルールがわからないとき・試合の前に",
    steps: ["「学童野球の決まり（全軟連）」「きほん」「バッター」「ランナー」「守る」「ピッチャー」「マナーと道具」から選ぶ", "項目をタップして読む。💡 がおぼえるポイント", "わかったら「✓ 読んだ」を押す（10項目でメダル）"],
    tips: ["🔍 で「タッチアップ」「ボーク」などの言葉からさがせる", "クイズの解説から、関係するページにとべる"],
  },
  {
    href: "/album", icon: "🎬", label: "動画アルバム",
    when: "練習や試合の写真・動画をためて、日付ごとに見返す",
    steps: ["「＋ 追加」で動画や写真を選ぶ（複数まとめてOK）", "日付・種類（練習・バッティング・守備・走塁・試合・思い出）・メモを入れる", "「📅 日付ごと」で日付ごとに見る。「📓 ノート」でその日の野球ノートへ", "「🔁 2つをくらべる」で前の動画と今の動画を並べて見る"],
    tips: ["タップするとメモや日付を直せる", "同期をオンにしていると写真はもう一方の端末にも届く。動画は撮った端末だけ", "容量が大きい動画は保存できないことがある（200MBまで）"],
  },
  {
    href: "/analysis", icon: "📊", label: "分析",
    when: "フォームを分析した資料（PDF・スライド・動画）をとっておく",
    steps: ["上の5つ（投球・打撃・守備・走塁・盗塁）から項目を選ぶ", "「＋ 資料」で題名・日付・メモを入れ、PDF や Keynote・写真・動画のファイルを選ぶ（複数まとめてOK）", "資料をタップすると、ファイルを見たり「共有・保存」で Keynote などのアプリで開いたりできる"],
    tips: ["あとから「✏️ 直す」でファイルを足せる", "ファイルは入れた端末だけに保存される（1つ200MBまで）。題名とメモは同期でもう一方の端末にも届く"],
  },
  {
    href: "/practice/history", icon: "📅", label: "練習の履歴",
    when: "いつ何をやったか、カレンダーで見返す",
    steps: ["月を ◀ ▶ で動かす", "日をタップすると、その日の記録が下に出る", "記録をタップすると回数やメモを直せる"],
    tips: ["● は練習した日、⚾ は試合の日、休 は休養日"],
  },
  {
    href: "/parent", icon: "👨", label: "お父さんの応援（保護者用）", parent: true,
    when: "お父さんが使う画面。4けたの PIN で開く",
    steps: ["💬 応援：メッセージを送る（ホームに表示される）", "📓 ノート：奨也のノートを読んで「ひとこと」を書く（新しいノートは NEW と件数で分かる）", "📋 記録：練習の記録を確認する", "🍖 ご褒美：焼肉などの約束を登録・達成にする", "🎯 メニュー：練習メニューの目安・XP を変える、メニューを足す", "⚙️ XP設定：クイズや週間目標の XP、PIN を変える", "💾 データ：バックアップの書き出し・読み込み"],
    tips: ["💾 データ → ☁️ 端末どうしの同期：「家族コード」で奨也の iPad とお父さんの iPhone を同じ記録にできる（写真は共有、動画は撮った端末だけ）", "記録はときどき「書き出す」でバックアップを", "お知らせは同じ端末の中で出る（ホームの「👨 お父さん」の数字、ホーム画面に追加したアプリのアイコンの数字）。別の端末に通知を送る仕組みは準備中", "iPhone でアイコンの数字と通知を出すには：ホーム画面に追加 → そのアイコンで開く → お父さんの応援 → ⚙️ XP設定 → 「🔔 オンにする」"],
  },
];

function ParentBadge() {
  const data = useAppData();
  const n = unreadNotesForParent(data).length;
  return n > 0 ? <span className="chip chip-lime !text-[10px]">📓 新しいノート {n}</span> : null;
}

function Guide({ item }: { item: Item }) {
  return (
    <details className="card p-0 overflow-hidden group">
      <summary className="list-none p-4 flex items-center gap-3 tap cursor-pointer">
        <Ic name={NAV_ICON[item.href]} emoji={item.icon} size={40} className="shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="font-bold flex items-center gap-2">
            {item.label}
            {item.parent && <span className="chip chip-gold !text-[10px]">保護者</span>}
            {item.parent && <ParentBadge />}
          </div>
          <div className="text-xs text-muted">{item.when}</div>
        </div>
        <span className="text-muted text-sm transition group-open:rotate-90">›</span>
      </summary>
      <div className="px-4 pb-4 -mt-1">
        <div className="text-[11px] font-bold text-lime mb-1">つかいかた</div>
        <ol className="text-sm text-white/90 space-y-1.5">
          {item.steps.map((s, i) => (
            <li key={s} className="flex gap-2">
              <span className="w-5 h-5 rounded-full bg-lime text-navy text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        {item.tips && (
          <>
            <div className="text-[11px] font-bold text-blue-2 mt-3 mb-1">コツ・ちゅうい</div>
            <ul className="text-xs text-white/80 space-y-1 pl-5 list-disc">
              {item.tips.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </>
        )}
        <Link href={item.href} className="btn btn-blue btn-sm w-full mt-3">{item.icon} {item.label.replace(/（.*）/, "")} を開く →</Link>
      </div>
    </details>
  );
}

export default function MorePage() {
  const data = useAppData();
  const hydrated = useHydrated();
  if (!hydrated) return <div className="p-6 text-muted">読み込み中…</div>;
  return (
    <div>
      <PageHeader title="メニュー・つかいかた" sub="タップすると、つかいかたが開きます" />
      <div className="px-4 flex flex-col gap-2">
        <div className="font-display text-base mt-1 px-1">📱 下のタブ</div>
        {TABS.map((it) => <Guide key={it.href} item={it} />)}

        <div className="font-display text-base mt-4 px-1">📂 そのほかの画面</div>
        {ITEMS.map((it) => <Guide key={it.href} item={it} />)}

        <div className="font-display text-base mt-4 px-1">🎮 XP とレベルのしくみ</div>
        <Card>
          <ul className="text-sm text-white/90 space-y-1.5 pl-5 list-disc">
            <li>ミッションをクリアすると XP がたまり、100 XP でレベルアップ（レベルが上がるほど少し多く必要）</li>
            <li>レベルが上がると、新しいバット・グローブ・手袋・スパイク・ユニフォームが手に入る</li>
            <li>称号は 新入部員 → 準レギュラー → レギュラー → チームの主力 → 最強の選手 → レジェンド → 殿堂入り選手 → プロ野球選手</li>
            <li>週に {data.settings.xpRules.weeklyGoalDays} 日 練習すると週間目標ボーナス +{data.settings.xpRules.weeklyGoal} XP</li>
            <li>できなかった日があっても、ペナルティはなし。また今日から！</li>
          </ul>
        </Card>

        <div className="font-display text-base mt-4 px-1">⚙️ 設定</div>
        <Card>
          <label className="flex items-center justify-between py-2">
            <div><div className="font-bold text-sm">効果音</div><div className="text-xs text-muted">XP やレベルアップのときに音を鳴らす</div></div>
            <button className={`w-14 h-8 rounded-full relative transition ${data.settings.sound ? "bg-lime" : "bg-white/20"}`} onClick={() => updateData((d) => ({ ...d, settings: { ...d.settings, sound: !d.settings.sound } }))} aria-label="効果音">
              <span className={`absolute top-1 w-6 h-6 rounded-full bg-white transition ${data.settings.sound ? "left-7" : "left-1"}`} />
            </button>
          </label>
          <Link href="/" className="btn btn-ghost btn-sm w-full mt-2" onClick={() => { try { sessionStorage.removeItem("shoya.opened"); } catch { /* ignore */ } }}>▶ オープニングをもう一度見る</Link>
        </Card>

        <div className="font-display text-base mt-4 px-1">🆘 こまったとき</div>
        <Card>
          <ul className="text-sm text-white/90 space-y-1.5 pl-5 list-disc">
            <li><b>記録はどこに？</b> この iPhone / iPad の中だけ。ネットには送られない</li>
            <li><b>別の端末でも見たい</b> お父さんの応援 → 💾 データ → 「書き出す」→ もう一方で「読み込む」</li>
            <li><b>画面が古いまま</b> アプリを一度閉じて、開き直す</li>
            <li><b>ホーム画面に置きたい</b> Safari の共有ボタン → 「ホーム画面に追加」</li>
            <li><b>PIN を忘れた</b> バックアップがあれば「読み込む」で戻せる。なければお父さんに相談</li>
          </ul>
          <div className="text-[11px] text-muted mt-3">奨也の道 SHOYA&apos;S ROAD v0.5</div>
        </Card>
      </div>
    </div>
  );
}
