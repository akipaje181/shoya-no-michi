// 「奨也の道」のデータ型。
// 指示書のテーブル名（player_profiles, practice_menus, ...）に対応させてあり、
// 将来 Supabase に移すときは各型がそのままテーブルの1行になる。

export type ISODate = string; // "2026-10-09"（端末のローカル日付）
export type ISOTime = string; // new Date().toISOString()

export type MenuCategory =
  | "swing" // 素振り・バッティング
  | "fielding" // ゴロ捕球・守備
  | "throwing" // キャッチボール・送球
  | "footwork" // 足さばき
  | "running" // 走塁・ダッシュ
  | "stretch" // ストレッチ・体づくり
  | "quiz" // 野球クイズ
  | "care" // 道具の手入れ（グローブ・スパイク・バット）
  | "free"; // 自由練習

export type MenuUnit = "count" | "min";

export interface PracticeMenu {
  id: string;
  name: string;
  icon: string; // 絵文字
  category: MenuCategory;
  unit: MenuUnit;
  defaultTarget: number; // 目安（回 or 分）
  xp: number;
  active: boolean; // 今日のミッションに出すか
  order: number;
  builtin?: boolean;
}

export interface Measured {
  catchTry?: number; // ゴロ捕球 試行
  catchOk?: number; // 成功
  throwTry?: number; // 送球 試行
  throwOk?: number;
  run20m?: number; // 20m走 秒
}

export interface PracticeRecord {
  id: string;
  date: ISODate;
  menuId: string;
  amount: number; // 回数 or 分（同じ日の同じメニューは合算）
  memo?: string;
  measured?: Measured;
  createdAt: ISOTime;
  updatedAt: ISOTime;
}

// 二重付与防止: key = `${date}:${menuId}`
export interface MissionCompletion {
  key: string;
  date: ISODate;
  menuId: string;
  xpGranted: number;
  completedAt: ISOTime;
}

export interface XpTransaction {
  id: string;
  date: ISODate;
  amount: number;
  source: string; // "mission" | "quiz" | "weekly" | "bonus" | "game" | "goal"
  label: string;
  uniqueKey: string; // 同じ uniqueKey は2回入らない
  createdAt: ISOTime;
}

export type GameResult = "win" | "lose" | "draw" | "";

export interface GameRecord {
  id: string;
  date: ISODate;
  opponent: string;
  tournament?: string;
  result: GameResult;
  scoreFor?: number;
  scoreAgainst?: number;
  pa: number; // 打席数
  ab: number; // 打数
  hits: number; // 安打
  doubles?: number;
  triples?: number;
  homeruns?: number;
  rbi: number; // 打点
  runs: number; // 得点
  steals: number; // 盗塁
  walks?: number; // 四死球
  position?: string;
  battingOrder?: number;
  goodPlay?: string; // 守備の良かったプレー
  reflection?: string; // 今日の反省
  didWell?: string; // 今日できたこと
  mediaIds: string[];
  sheetId?: string; // スコアブックから作った試合
  createdAt: ISOTime;
  updatedAt: ISOTime;
}

// ---- スコアブック（チーム全員を1打席ずつ記録）
export type ScoreSide = "us" | "them";
/** 打席の結果 */
export type PaResult =
  | "1B" | "2B" | "3B" | "HR" // ヒット
  | "BB" | "HBP" // 四球・死球
  | "K" | "KL" | "KWP" // 空振り三振・見逃し三振・振り逃げ
  | "GO" | "FO" | "LO" | "FF" | "DP" // ゴロ・フライ・ライナー・ファウルフライ・併殺
  | "SAC" | "SF" // 犠打・犠飛
  | "E" | "FC"; // エラー・野選
/** 1球ごと：B ボール／S 見逃しストライク／W 空振り／F ファウル */
export type ScorePitch = "B" | "S" | "W" | "F";
/** 走者のプレー：盗塁／盗塁死／暴投／捕逸／けん制死／ボーク／その他 */
export type RunnerPlay = "SB" | "CS" | "WP" | "PB" | "PO" | "BK" | "ADV";
/** 走者の動き。runner は打席の id（その打者が走者になる）。from 0 は打者。to 4 は生還 */
export interface ScoreRunnerMove {
  runner: string;
  name: string;
  from: 0 | 1 | 2 | 3;
  to: 1 | 2 | 3 | 4 | "out";
}
export interface ScoreEvent {
  id: string;
  side: ScoreSide; // 攻撃している側
  inning: number;
  kind: "pa" | "runner" | "place" | "runs" | "end"; // 打席／走者のプレー／タイブレークの走者／点だけ（相手）／手でチェンジ
  slot?: number; // 打順（1から）
  batter?: string;
  me?: boolean; // 奨也の打席
  result?: PaResult;
  fielders?: number[]; // 守備位置 1〜9（例 6-3）
  dir?: [number, number]; // 打球方向（0〜100 の図の座標）
  pitches?: ScorePitch[];
  np?: number; // この打席（runs のときはこの回）の球数
  rbi?: number;
  play?: RunnerPlay;
  runs?: number; // kind=runs
  moves: ScoreRunnerMove[];
  pitcher?: string; // 守っている側の投手
  memo?: string;
}
export interface ScoreLineupSlot {
  name: string;
  number?: string; // 背番号
  pos: number; // 守備位置 1〜9、0 は未定
  me?: boolean;
}
export interface ScoreSheet {
  id: string;
  date: ISODate;
  opponent: string;
  tournament?: string;
  place?: string;
  team: string;
  topSide: ScoreSide; // 先攻
  innings: number; // 予定の回数（学童は6回）
  lineup: ScoreLineupSlot[];
  oppLineup: ScoreLineupSlot[];
  oppMode: "detail" | "runs"; // 相手の攻撃：1打席ずつ／点だけ
  ourPitcher: string;
  oppPitcher?: string;
  pitchLimit: number; // 1日の球数の上限（70、4年生以下は60）
  events: ScoreEvent[];
  status: "live" | "final";
  gameId?: string; // 試合記録（奨也の成績）
  createdAt: ISOTime;
  updatedAt: ISOTime;
}

export interface Goal {
  id: string;
  order: number;
  title: string;
  detail?: string;
  achievedAt?: ISODate;
  comment?: string;
  mediaIds: string[];
  builtin?: boolean;
}

export interface Achievement {
  id: string; // 定義は data/achievements.ts
  unlockedAt: ISOTime;
  seen: boolean; // 演出を見たか
}

export interface PlayerInventory {
  itemId: string; // 定義は data/items.ts
  acquiredAt: ISOTime;
  equipped: boolean;
  seen: boolean;
}

export type MediaKind = "photo" | "video";
export type MediaTag = "practice" | "batting" | "fielding" | "running" | "game" | "memory" | "other";

export interface MediaAsset {
  id: string; // IndexedDB のキー
  kind: MediaKind;
  mime: string;
  size: number;
  date: ISODate;
  tag: MediaTag;
  comment?: string;
  cloud?: boolean; // 写真を同期先（Supabase）に送り終えたか
  createdAt: ISOTime;
}

export interface QuizAttempt {
  id: string;
  date: ISODate;
  questionId: string;
  choice: number;
  correct: boolean;
  createdAt: ISOTime;
}

export interface EncouragementMessage {
  id: string;
  date: ISODate;
  text: string;
  from: string; // "お父さん" など
  readAt?: ISOTime;
  createdAt: ISOTime;
}

export type RewardStatus = "proposed" | "approved" | "done";

export interface Reward {
  id: string;
  title: string; // 焼肉 など
  condition: string; // 「Lv.10 になったら」など
  status: RewardStatus;
  createdAt: ISOTime;
  doneAt?: ISOTime;
}

export type Bats = "R" | "L" | "S";
export type Throws = "R" | "L";

export interface AvatarConfig {
  skin: string; // 肌色
  capColor: string;
  uniformColor: string;
  accentColor: string;
  hair: "short" | "spiky" | "cap-only";
  eyes: "normal" | "sharp" | "happy";
  usePhoto: boolean; // （旧）写真を選手カードに使う
  style?: "hero" | "chara" | "photo"; // hero=イラスト（既定）、chara=装備が反映されるキャラ、photo=写真
}

export interface PlayerProfile {
  name: string; // 表示名 "SHOYA"
  nameJa: string; // 奨也
  number: string; // 背番号（未定なら ""）
  team?: string;
  grade: string; // 小4
  bats: Bats;
  throws: Throws;
  positions: string[];
  avatar: AvatarConfig;
  photoId?: string; // media id
  favoritePlayer: string;
  dreamText: string;
  goalThisYear: string;
  goalNextYear: string;
  startedAt?: ISODate; // 野球を始めた日
}

export interface XpRules {
  quizPerfect: number;
  quizEach: number;
  weeklyGoal: number; // 週間目標達成
  weeklyGoalDays: number; // 週に何日練習したら達成か
  gameRecord: number; // 試合を記録
  goalAchieved: number; // ロードマップの目標達成
  note: number; // 野球ノートを書く（1日1回）
}

export interface Settings {
  xpRules: XpRules;
  parentPin?: string; // 4桁
  sound: boolean;
  openingSeen?: boolean;
  parentName: string; // "お父さん"
}

// 育成ステータス（ゲームの値。実測ではない）
export interface GrowthStats {
  meet: number;
  power: number;
  speed: number;
  fielding: number;
  arm: number;
  knowledge: number;
}

export type EventKind = "practice" | "game" | "tournament" | "other";

export interface ScheduleEvent {
  id: string;
  date: ISODate;
  kind: EventKind;
  title: string; // 「チーム練習」「練習試合 vs ○○」「新人戦 1回戦」など
  time?: string; // "09:00"
  place?: string;
  memo?: string; // 持ち物など
  createdAt: ISOTime;
}

export type Mood = "great" | "good" | "soso" | "tough";

export interface DiaryNote {
  id: string;
  date: ISODate;
  practice: string; // きょう練習したこと
  coachWords: string[]; // 監督・コーチに言われたこと（1行ずつ）
  didWell: string; // できたこと
  nextGoal: string; // つぎの課題
  mood?: Mood;
  parentComment?: string; // お父さんのひとこと
  parentCommentAt?: ISOTime; // ひとことを書いた時刻（奨也への通知に使う）
  commentReadAt?: ISOTime; // 奨也がひとことを読んだ時刻
  parentReadAt?: ISOTime; // お父さんがこのノートを読んだ時刻（未読なら通知）
  createdAt: ISOTime;
  updatedAt: ISOTime;
}

export interface ConsultNote {
  id: string;
  text: string;
  tipId?: string; // コーチのアドバイスから入れた場合
  createdAt: ISOTime;
  doneAt?: ISOTime; // お父さんと話した
}

export interface RestDay {
  date: ISODate;
}

// 分析（投球・打撃・守備・走塁・盗塁ごとの分析資料）
export type AnalysisCategory = "pitching" | "batting" | "fielding" | "running" | "stealing";
export type AnalysisFileKind = "pdf" | "photo" | "video" | "slides" | "other";
export interface AnalysisFile {
  id: string; // IndexedDB のキー（ファイルの実体はこの端末だけ）
  name: string;
  mime: string;
  size: number;
  kind: AnalysisFileKind;
  addedAt: ISOTime;
}
export interface AnalysisDoc {
  id: string;
  category: AnalysisCategory;
  date: ISODate;
  title: string;
  memo?: string;
  files: AnalysisFile[];
  createdAt: ISOTime;
  updatedAt: ISOTime;
}

export interface AppData {
  version: number;
  profile: PlayerProfile;
  settings: Settings;
  menus: PracticeMenu[];
  records: PracticeRecord[];
  completions: MissionCompletion[];
  xp: XpTransaction[];
  games: GameRecord[];
  goals: Goal[];
  achievements: Achievement[];
  inventory: PlayerInventory[];
  media: MediaAsset[];
  quiz: QuizAttempt[];
  messages: EncouragementMessage[];
  rewards: Reward[];
  restDays: RestDay[];
  events: ScheduleEvent[];
  rulesRead: string[]; // ルールブックで「読んだ」にした項目 id
  consults: ConsultNote[]; // お父さんと相談すること
  notes: DiaryNote[]; // 野球ノート（1日1件）
  analyses: AnalysisDoc[]; // 分析資料
  scoresheets: ScoreSheet[]; // スコアブック
  stats: GrowthStats;
  tombstones?: string[]; // 消した記録の id（端末間の同期で、消したものが復活しないように）
  updatedAt: ISOTime;
}
