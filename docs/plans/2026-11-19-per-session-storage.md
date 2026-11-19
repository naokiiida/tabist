# 計画: ストレージのセッション単位キー分割 (storage schema v2)

- 状態: 提案 (レビュー待ち、未実装)
- 対象バージョン: `0.3.0` (ストレージ形式の変更なので minor。AGENTS.md の ZeroVer 方針どおり)
- 関連コード: `src/storage/db.ts`, `src/composables/useSessions.ts`, `src/background/service-worker.ts`, `src/composables/useBatchActions.ts`, `src/timeline/components/DeduplicationModal.vue`, `src/sidepanel/SidePanel.vue`, `src/options/Options.vue`, `tests/perf/harness.ts`

## 1. 背景と根本原因

今は全セッションを `chrome.storage.local` の 1 キー `tabist_sessions` (`Session[]`) に入れている。`db.ts` の書き込み API (`saveSession` / `saveSessions` / `updateSession` / `deleteSession`) は、どれも次の手順で動く。

1. `getSessions()` で配列全体を読み、デシリアライズしてソートする
2. 1 件だけ書き換える
3. 配列全体を `set()` で書き戻す

この結果、次のコストと問題が出ている。

| 症状 | 原因 |
| --- | --- |
| タブ 1 つにスターを付けるだけで約 3.4 MB を読み書きする | 1 キー構成なので、差分では書けない |
| 開いている全サーフェス (timeline / sidepanel) が毎回 3.4 MB × 2 をデシリアライズする | `storage.onChanged` は `oldValue` と `newValue` を両方渡す。`subscribeToSessions` は `newValue` を丸ごとソートしてから reconcile する |
| 一括操作がセッション数ぶん全体を書き直す | `useBatchActions.removeFromSessions` は、セッションごとに `updateSession` / `deleteSession` を順に await する (N × 3.4 MB) |
| **更新の取りこぼし (lost update) が起きうる** | SW の `save_window` と timeline のスター操作が、どちらも「全体を読む → 全体を書く」。後に書いた側が、先の変更を古い配列で上書きする |
| omnibox はキー入力ごとに全体を読む | `onInputChanged` から毎回 `getSessions()` を呼んでいる |

実測 (perf fixture `REAL_SHAPE`: 234 セッション / 2,477 タブ)。

- JSON 全体: **3,442,776 B**
- そのうち `data:` URI の favicon: **2,802,867 B (81%)**
- 1 セッションの JSON サイズ: 中央値 **8.2 KB**、最大 **173 KB**

キーをセッション単位に分ければ、スター 1 回の I/O は中央値で約 400 分の 1 (3.4 MB → 8 KB) になる。

## 2. 目標と非目標

**目標**

- 1 セッションへの変更では、そのセッションのキーだけを読み書きする
- `onChanged` で各サーフェスに届くデータを、変更されたセッションの分だけにする
- 旧形式からの移行を 1 回で済ませる。移行は冪等で、SW が途中で止められても安全にする
- エクスポート形式 (JSON 配列) と Karakeep 連携の外部仕様は変えない
- 取りこぼし (lost update) をなくす

**非目標 (別 PR / 別リリースで扱う)**

- `data:` favicon の削減。容量の 81% を占める。保存済みセッションのタブ行は `_favicon` API (`utils/favicon.ts`) で描画しており、保存した `favIconUrl` は使っていない。保存した値を読むのは重複検出モーダル (`DeduplicationModal.vue`) のグループ見出しだけで、ここを `getFaviconUrl(url)` に切り替えれば保存値は不要になる。アイコン自体は消えず、表示元がブラウザの favicon キャッシュに変わるだけ (一度も開いていないサイトは地球儀アイコンになりうる)。保存時と import 時に `data:` を捨てれば容量は約 5 分の 1 になる見込み。ただしこれはデータの意味が変わる変更なので、この計画とは切り離す (§12 を参照)
- IndexedDB への移行。`chrome.storage` は SW / ページ間の変更通知 (`onChanged`) を無料で提供してくれるので、今の規模なら使い続けるほうが単純

## 3. 新しいキー設計

| 領域 | キー | 値 | 備考 |
| --- | --- | --- | --- |
| local | `tabist:schema` | `{ version: 2, migratedAt: number, legacy: { count: number; bytes: number; maxUpdatedAt: number } \| null }` | 移行完了のマーカー。**移行の最後に書く**。`legacy` は旧キーの指紋 (ロールバック後の再アップグレード検出に使う、§7) |
| local | `tabist:index` | `string[]` (セッション ID、`createdAt` 降順) | 並び順と存在の一覧。中身は持たない |
| local | `tabist:s:<sessionId>` | `Session` (型は今と同じ) | 正 (source of truth)。1 セッション = 1 キー |
| local | `tabist_settings` | `Settings` | **変更しない**。すでに独立したキーで、サイズも小さいので移行する理由がない |
| local | `tabist_sessions` | `Session[]` (旧形式) | 移行後は**読み取り専用の凍結バックアップ**として残す。§12 の PR 4 で削除する |
| session | `tabist_opened_tabs` | `Record<"sid:tid", number>` | **変更しない**。`storage.session` にあり、その日の分だけに剪定されるので数 KB で済む。キーを分けても得るものがない |

設計上の判断:

- **キー接頭辞を `tabist:` にする理由**: 旧キー (`tabist_…`) と衝突せず、`getKeys()` の結果を接頭辞だけで分類できる
- **index に要約 (タイトルやタブ数) を持たせない理由**: 最初の描画でもタブ行が要るので、要約だけ先に読んでも速くならない。index が太ると、追加・削除のたびの書き込みも重くなる
- **index は「ヒント」、セッションキーが正**: 食い違ったら、セッションキー側に合わせて index を修復する (§5.3)
- **セッション ID はそのままキーにする**: `chrome.storage` のキーには任意の文字列を使える。import で ID が重複したときは、今と同じ「後勝ち」とする

## 4. 読み込み

```ts
// src/storage/sessions.ts (新設。db.ts から分割)
async function getSessions(): Promise<Session[]> {
	await ensureMigrated();
	const { [INDEX_KEY]: ids = [] } = await chrome.storage.local.get(INDEX_KEY);
	const keys = ids.map(sessionKey);
	const rows = await chrome.storage.local.get(keys); // 1 回の IPC でまとめて取る
	// 欠けたキーは読み飛ばし、修復をスケジュールする (§5.3)
}
async function getSession(id: string): Promise<Session | undefined>; // キー 1 つだけ読む
```

- `get(null)` は使わない。凍結バックアップ (3.4 MB) まで読んでしまうため
- 2 往復になるが、`prefetchSessions()` (timeline の最初の描画で使っているもの) はそのまま使える
- SW の `restore_session` と `sync_karakeep` は `getSession(id)` を使う (今は全件読んで `find` している)

## 5. 差分書き込み

### 5.1 API (`db.ts` の公開名はできるだけ残す)

| 関数 | 書き込むキー | ロック |
| --- | --- | --- |
| `updateSession(id, patch)` | `tabist:s:<id>` のみ | `tabist:s:<id>` |
| `updateSessions(patches: Map<id, patch>)` (新設) | 対象セッションのキー (1 回の `set`) | 対象 ID ごと |
| `saveSession(s)` (新規作成または上書き) | `tabist:s:<id>`。新規なら `tabist:index` も | 新規なら `tabist:index` |
| `saveSessions(list)` (import と undo) | 各キーと index (1 回の `set`) | `tabist:index` |
| `deleteSessions(ids)` (`deleteSession` は薄いラッパーとして残す) | `tabist:index` を `set` してから各キーを `remove` | `tabist:index` |

**ロック**: `navigator.locks.request(name, cb)` (Web Locks API) を使う。拡張機能の全コンテキスト (SW / timeline / sidepanel / popup / options) は同じオリジン (`chrome-extension://<id>`) なので、ロックはコンテキストをまたいで効く。read-modify-write はロックの中で行う。

- 1 セッションへの patch は、そのセッションのロックだけを取る。別々のセッションへの同時編集は互いに待たない
- index のロックを取るのは追加・削除・import だけで、頻度は低い
- ロックの中では `await` を storage I/O だけにして、UI の処理を挟まない

### 5.2 呼び出し側の変更

- `useSessions.update()`: 楽観的更新はそのまま。`updateSession` はキー 1 つの RMW になる
- `useBatchActions.removeFromSessions`: ループで 1 件ずつ await していたのを、`updateSessions` と `deleteSessions` の 1 回ずつにまとめる
- `DeduplicationModal`: 「全セッションの重複を解消」を `updateSessions` 1 回にする
- SW の `saveCurrentWindow` / `sleepWindows`: `saveSession` (キー 1 つと index)
- omnibox: 当面は `getSessions()` のまま (読むだけで、書き込みはない)。キャッシュは follow-up とする (SW のメモリは揮発するので、`onChanged` で無効化する前提のキャッシュに限る)

### 5.3 不整合の修復

`set(index)` と `remove(keys)` は別の呼び出しなので、間で落ちることがある。複数キーの `set` が原子的かどうかは仕様に書かれていないので、**原子性には頼らない**。

- **書く順番**
  - 作成: セッションキー → index の順 (同じ `set` 呼び出しに入れる。分かれても、孤児キーが残るだけで済む)
  - 削除: index → `remove(キー)` の順。落ちても、表示から消えた孤児キーが残るだけ
- **孤児キー** (index にないセッションキー): SW の `onStartup` / `onInstalled` で、`chrome.storage.local.getKeys()` (Chrome 130 以降) を使って検出する。削除の途中で落ちたものは削除を完了させ、作成の途中で落ちたものは index に戻す。どちらだったかは区別できないので、**index に戻す (データを失わない側に倒す)**
- **ダングリング ID** (index にあるのにキーがない): 読み込み時に読み飛ばし、index のロックの中で取り除く

## 6. 移行 (v1 → v2)

### 6.1 起動するタイミング

- SW: `runtime.onInstalled` (`reason === "update"`) と `runtime.onStartup` で `ensureMigrated()` を呼ぶ
- 全サーフェス: storage API に最初にアクセスするとき、`ensureMigrated()` を通す (メモ化した Promise)。ブラウザを起動したとき、復元された timeline タブが SW より先に読み込みに来ることがあるため

### 6.2 手順 (排他は `navigator.locks.request("tabist:migrate")`)

```
ensureMigrated():
  lock "tabist:migrate":
    schema = get("tabist:schema")
    if schema?.version === 2:
      maybeRemergeLegacy(schema)        // §7。通常は何もしない
      return
    legacy = get("tabist_sessions") ?? []
    // 1 回の set で、セッションキーと index をまとめて書く (旧キーには触らない)
    set({ ...legacy.map(s => ["tabist:s:"+s.id, s]), "tabist:index": idsSortedByCreatedAtDesc })
    // 最後にマーカーを書く
    set({ "tabist:schema": { version: 2, migratedAt: now, legacy: fingerprint(legacy) } })
```

- **冪等**: 入力は凍結された旧キーだけで、出力は旧キーから決定的に作られる。途中で落ちて何度やり直しても、結果は同じになる
- **中断しても安全**: マーカーは最後に書く。マーカーがなければ、誰も v2 として読み書きしない (すべての API が `ensureMigrated()` を待つ)。中途半端なセッションキーは、次のやり直しで上書きされる
- **SW の停止**: 3.4 MB の `get` と `set` が各 1 回なので、数百 ms で終わる見込み (PR 0 で実測する)。拡張 API の呼び出し中は SW のアイドルタイマーがリセットされる。ブラウザを終了するなどで止まっても、上の性質によりやり直せる
- **競合**: SW とページが同時に移行しようとしても、ロックの中でマーカーを確認し直すので、移行が実行されるのは 1 回だけ
- **空のインストール**: 旧キーがなければ、`index = []` とマーカーだけを書く
- **一時的な容量**: 移行の直後は、旧キーと v2 が両方あるので約 2 倍 (≈ 6.9 MB) になる。上限 10 MB に近いので、`unlimitedStorage` を先に入れる (§10)

### 6.3 旧版のページが開いたままの場合

拡張を更新すると旧コードはアンロードされるので、旧形式に書くコードは残らない前提で設計する。それでも、念のため旧キーは凍結し、v2 のコードは旧キーに一切書かない。

## 7. ロールバック

正式版の配布先はストアではなく unpacked なので、「ダウングレード」は v0.2.x のビルドを手で読み込むことを指す。

1. **v0.2.x に戻した場合**: v0.2.x は凍結された `tabist_sessions` を読む。つまり **移行した時点のデータに戻り、移行後の変更は見えない**。これを避ける手順を README / リリースノートに書いておく: 戻す前に Options → Export JSON → 戻した後に Import する。エクスポート形式は変えないので、この手順は双方向で使える
2. **v0.2.x からもう一度 v0.3 に上げた場合**: v0.2.x の期間に `tabist_sessions` が書き換えられていれば、`tabist:schema.legacy` の指紋 (件数・バイト数・`updatedAt` の最大値) と一致しなくなる。そのときは `maybeRemergeLegacy` が、**セッション単位で `updatedAt` の新しいほうを採用**してマージし、指紋を更新する。v0.2.x の期間に行った削除は復活するが、データは失わない側に倒す
3. **v2 から v1 形式を書き出す**: options の開発者向け操作として `exportLegacySnapshot()` (v2 → `tabist_sessions` へ書き戻す) を用意する。実装は 20 行程度で、上の 1 を手作業なしで行える
4. 凍結バックアップの削除は v0.4 以降の別 PR (§12 PR 4) で行う。そこからは、ロールバックは 1 の Export / Import だけになる

## 8. サーフェス間の変更伝播 (`chrome.storage.onChanged`)

### 8.1 新しい購読 API

```ts
interface SessionsChange {
	upserts: Session[];     // tabist:s:* の newValue
	removed: string[];      // tabist:s:* で newValue === undefined のもの
	order: string[] | null; // tabist:index が変わったときだけ
}
function subscribeToSessionChanges(cb: (c: SessionsChange) => void): () => void;
/** 純関数。identity を保つ reconcile も込み (単体テストしやすい) */
function applySessionsChange(prev: Session[], c: SessionsChange): Session[];
```

- `oldValue` は使わない。ただし `onChanged` は local 領域では常に `oldValue` も渡してくるので、その分の構造化複製のコストは残る。それでも、今後は**変更されたセッション 1 件分**だけになる
- 同じ `set` で書いたセッションキーと index は、同じイベントで届くとは限らない。そこで状態を `Map<id, Session>` と `order: string[]` に分けて持つ
  - index にない upsert は `createdAt` の位置に仮置きする
  - order にあるのにまだ読んでいない ID は `getSession` で補う
- `useSessions`: 楽観的に更新した版と同じ upsert が届いたら、`deepEqual` で比べて identity を保つ (今と同じだが、比べる対象は 1 件だけ)
- `SidePanel.vue`: 自前の `subscribeToSessions` をやめ、`applySessionsChange` を使う
- 互換: `subscribeToSessions(cb: (all) => void)` は `applySessionsChange` 上の薄いラッパーとして残し、PR 3 で呼び出し元がなくなったら消す

### 8.2 SW

SW はセッションの状態をメモリに持たない (AGENTS.md §3-1)。`onChanged` を購読する必要もない。

## 9. エクスポート / インポート / Karakeep

| 機能 | 影響 |
| --- | --- |
| JSON エクスポート (Options / timeline) | 形式は変えない (`Session[]`、`createdAt` 降順)。Options は `getSessions()`、timeline は表示中の `sessions.value` を使う。今と同じ |
| インポート (`parseImportData` → `saveSessions`) | パーサは変えない。保存は `saveSessions(list)`: index のロックを取り、1 回の `set` で全キーと index を書く。同じ ID は上書き (今と同じ) |
| Karakeep 同期 | `syncSessionToKarakeep(session, settings)` は Session オブジェクトを受け取るので、変更不要。SW の `sync_karakeep` ハンドラが全件を読まずに `getSession(id)` を使うようになる |
| Raycast スクリプト | ストレージには触っていないので、影響なし |
| Undo (`store.snapshot` → `saveSessions`) | 削除したセッションを戻すときは index にも戻す。`saveSessions` が新規 ID を index に入れるので、自然にそうなる |

## 10. 容量 (`unlimitedStorage` を入れるか)

**推奨: 入れる (PR 0)。**

- `storage.local` の上限は 10 MB (Chrome 114 以降)。今が約 3.4 MB で、毎晩のスナップショットで単調に増える
- 移行の直後は一時的に約 2 倍になる (§6.2)。キーを分けると、キーごとのオーバーヘッドも少し増える
- `unlimitedStorage` を入れても、インストール時に権限の警告は出ない。ユーザーへの影響はない
- 入れたうえで、`set()` が容量エラーで失敗したときは timeline のトーストに出す (今は握りつぶされている)
- 根本的に容量を減らすのは `data:` favicon の削減 (§2 非目標、§12)

## 11. テスト戦略

既存のテストはすべて Playwright で、拡張機能を実際に読み込んで動かす。この方針は変えない。

### 11.1 ストレージ層 (拡張ページの `page.evaluate` 内で実行)

- 移行:
  - 空の状態からの移行
  - 旧形式だけの状態 (REAL_SHAPE) から移行すると、内容・順序・件数が一致する
  - **2 回実行しても結果が同じ** (冪等)
- 中断からの復帰: マーカーなし + セッションキーの一部だけ、という状態を種として用意し、SW を再起動 (`chrome.runtime.reload` 相当、またはページから `ensureMigrated`) すると、完全な状態になる
- 同時移行: SW と 2 つのページで同時に `ensureMigrated()` を呼んでも、書き込みは 1 回だけ (`set` をフックして数える)
- 修復: 孤児キーやダングリング ID の種から、§5.3 どおりに収束する
- ロールバックからの再アップグレード: 移行 → 旧キーを書き換える (v0.2 の操作を模す) → `ensureMigrated()` で、`updatedAt` の新しいほうが残る
- **取りこぼしの回帰テスト**: SW の `save_window` と timeline のスター操作を同時に走らせ、両方が残ることを確認する (今の形式では失敗するはず。PR 0 で `test.fail` として先に入れておく)

### 11.2 伝播

- `applySessionsChange` の単体テスト: upsert / remove / order の順序がばらばらに届くケース、identity の維持
- 2 つのサーフェス (timeline + sidepanel): 片方でスターを付けると、もう片方が反映する。削除と import も同様

### 11.3 性能予算 (`tests/perf.spec.ts` に追加)

PR 0 で今の値を計測して記録し、PR 2 で予算を有効にする。`SLACK` の扱いは既存と同じ。

| 指標 | 計測方法 | 予算 (案) |
| --- | --- | --- |
| スター 1 回で書き込むバイト数 | `addInitScript` で `chrome.storage.local.set` を包み、引数の JSON 長を合計する | ≤ 対象セッションの JSON 長 + 1 KB (今は約 3.4 MB) |
| スター 1 回で書き込むキー | 同上 | 対象セッションのキーの 1 つだけ |
| 別サーフェスで受け取る `onChanged` のサイズ | sidepanel ページで `changes` の JSON 長を記録する | ≤ 2 × 対象セッション |
| 保存までの遅延 (クリック → 別ページで `onChanged` を受信) | `performance.now()` の差 | < 30 ms × SLACK (PR 0 の実測値で見直す) |
| J1 (最初の行 / 操作可能になるまで) | 既存 | 既存の 200 ms / 500 ms を維持 (読み込みが 2 往復になっても後退させない) |
| 移行時間 | `ensureMigrated()` の実行時間 | REAL_SHAPE < 300 ms、STRESS_SHAPE < 600 ms (PR 0 の実測値で確定) |
| 一括削除 (N セッションにまたがる) | `set` / `remove` の呼び出し回数 | 1 回ずつ (今は N 回) |

`tests/perf/harness.ts` の `seedSessions` は旧形式で種を入れている。これを `seedSessions(page, data, { format: "v1" | "v2" })` にする。J1 / J2 は v2 で種を入れて、定常状態を測る。移行の計測だけ v1 で入れる。

## 12. PR の分け方

すべて `main` から切り、順に main へマージする。リリース (v0.3.0) は PR 3 まで入ってから、AGENTS.md の手順で bump する。リリースコミットの本文に「`tabist_sessions` → `tabist:index` + `tabist:s:<id>` への移行」を明記する。

| PR | 内容 | 形式の変更 |
| --- | --- | --- |
| **PR 0** `chore(storage): baseline` | `unlimitedStorage` を追加。storage I/O の計測フック (`set` の包み込み、`onChanged` サイズ) と今の数値を記録するテスト。取りこぼし回帰テストを `test.fail` で追加。`set()` の失敗をトーストに出す | なし (patch としても出せる) |
| **PR 1** `feat(storage): per-session keys with one-shot migration` | `src/storage/` を `keys.ts` / `migrate.ts` / `sessions.ts` に分割する。`ensureMigrated`、v2 での読み書き、Web Locks、修復処理。`db.ts` の公開 API の名前と型は保ったまま中身を差し替え、呼び出し側はほぼ無変更にする。§11.1 のテスト。取りこぼしテストを `test` に昇格する | **あり** |
| **PR 2** `perf(sessions): propagate per-session changes` | `subscribeToSessionChanges` / `applySessionsChange`。`useSessions` と `SidePanel` を移行する。§11.2 と §11.3 の予算を有効にする | なし |
| **PR 3** `perf(sessions): batch multi-session writes` | `updateSessions` / `deleteSessions` を追加し、`useBatchActions`、`DeduplicationModal`、SW (`getSession(id)`) を移行する。旧 `subscribeToSessions` を削除。README にロールバック手順を書く | なし |
| → `chore(release): v0.3.0` | | |
| **PR 4** (v0.4 以降) `chore(storage): drop the frozen v1 backup` | `tabist_sessions` と `maybeRemergeLegacy` を削除する。`exportLegacySnapshot` は残すかどうかを判断する | あり (削除のみ) |
| (別件) `feat(storage): stop storing data: favicons` | `DeduplicationModal` を `getFaviconUrl()` に切り替えたうえで、保存時と import 時に `data:` favicon を捨て、既存分を剪定する移行を入れる。容量は約 5 分の 1 になる見込み | あり |

## 13. 未決事項 (レビューで決めたいこと)

1. ロールバックからの再アップグレードで、v0.2.x の期間に行った**削除を復活させてよいか** (今の案: データを失わない側に倒して復活させる)
2. `data:` favicon の削減をこの v0.3.0 に含めるか、別のリリースにするか (今の案: 別にする。リスクと差分を分けるため)
3. ~~`getKeys()` (Chrome 130 以降) を前提にしてよいか~~ → **決定**: 最低バージョンは Chromium 157 (使用中の Brave が 157.0.8103.79)。`getKeys()` はそのまま使う。PR 1 で `manifest.json` に `"minimum_chrome_version": "157"` を入れて明示する
4. 凍結バックアップを何リリース残すか (今の案: v0.3.x の期間は残し、v0.4 で削除する)
