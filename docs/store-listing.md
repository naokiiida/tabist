# Chrome Web Store submission kit (Tabist v0.15.0)

Package to upload: a ZIP of `dist/` with `key` removed from `manifest.json`
(the store assigns the extension ID; the repo key is only for local unpacked loads).
Build it with the script, which builds outside `dist/` (a browser with `dist/` loaded is not disturbed):

    scripts/package-store.sh        # writes release/tabist-vX.Y.Z.zip

`scripts/release.sh` (run locally on the tagged release commit) builds the same ZIP, pushes the tag and attaches the ZIP to a GitHub Release. There is no CI.
Store screenshots (1280x800 JPEG, demo data, no masking):

    pnpm build && pnpm exec playwright test -c scripts/store/playwright.config.ts                  # writes store-screenshots/en/
    TABIST_LANG=ja pnpm exec playwright test -c scripts/store/playwright.config.ts                # writes store-screenshots/ja/

The extension name, description and UI follow the browser language (`_locales/en`, `_locales/ja`,
generated from `src/i18n/messages/`); the dashboard listing text per language is below.

## Store listing

**Single purpose** (Privacy tab)
Save and restore browser tab sessions: archive open windows into a searchable timeline, and export or back them up.

**Short description (<=132 chars)**
Lightweight tab session manager: timeline of saved windows, nightly sleep, one-click export, optional Google Drive backup.

**Detailed description**
Tabist saves your open tabs as dated sessions and shows them in a scrollable timeline, so you can find and reopen anything you had open earlier.

- Timeline of saved sessions with search and a live view of your current windows
- Sleep Window (Alt+Shift+Z): archive the current window and start clean
- Nightly sleep: archive open windows at a time you choose and start fresh each morning
- Side panel, popup, omnibox keyword (`t`) and keyboard shortcuts
- Copy a session to the clipboard in the format you prefer, ready to paste into notes or documents
- Optional backup to your own Google Drive (app-private folder) and optional sync to a self-hosted Karakeep server
- Event-driven service worker: no background polling, near-zero idle CPU
- Open source (GPL-3.0-or-later)

Sessions are stored locally in your browser. Nothing is sent anywhere unless you turn on Drive backup or Karakeep sync.

## ja

Store listing text for Japanese (Store listing tab, language: 日本語). Screenshots: `store-screenshots/ja/`.

**Short description (<=132 chars)**
軽量なタブセッション管理。保存したウィンドウをタイムラインで振り返り、夜間スリープ、ワンクリックのエクスポート、Google Drive へのバックアップにも対応。

**Detailed description**
Tabist は開いているタブを日付つきのセッションとして保存し、スクロールできるタイムラインに並べます。少し前に開いていたページも、すぐに見つけてもう一度開けます。

- 保存したセッションのタイムライン。検索や、いま開いているウィンドウの一覧表示にも対応
- ウィンドウをスリープ（Alt+Shift+Z）: 現在のウィンドウをアーカイブして、まっさらな状態から再開
- 夜間スリープ: 指定した時刻に開いているウィンドウをアーカイブし、毎朝新しいウィンドウで始められます
- サイドパネル、ポップアップ、アドレスバーのキーワード（`t`）、キーボードショートカット
- セッションを好きな形式でクリップボードにコピー。メモやドキュメントにそのまま貼り付けられます
- 自分の Google Drive（アプリ専用フォルダ）へのバックアップや、セルフホストの Karakeep サーバーとの同期（どちらも任意）
- イベント駆動の Service Worker で、バックグラウンドのポーリングはなく、待機中の CPU 使用率はほぼゼロ
- オープンソース（GPL-3.0-or-later）

セッションはブラウザ内にのみ保存されます。Drive バックアップや Karakeep 同期をオンにしない限り、データが外部に送信されることはありません。

## Permission justifications

| Permission | Justification |
|---|---|
| `tabs` | Read the URLs, titles and order of tabs in a window to save them as a session, show the live window view, and reopen or close tabs when restoring or sleeping a window. |
| `storage` | Keep saved sessions, settings and backup state in `chrome.storage.local`. |
| `unlimitedStorage` | Session history grows over months and can exceed the default local quota. |
| `alarms` | Run the user-configured daily "sleep and fresh window" routine and periodic backups without keeping the service worker alive. |
| `sidePanel` | Provide the companion side panel (current windows and recent sessions). |
| `tabGroups` | Preserve tab group names and colors in saved sessions and show them in the live window view. |
| `contextMenus` | Add "save to Tabist" style actions to the context menu. |
| `favicon` | Display site icons next to saved tabs using the browser's local favicon cache, so no icon requests go to third-party servers. |
| `clipboardWrite` | Copy sessions to the clipboard in the chosen export format when the user clicks Copy. |
| `identity` | Sign in to Google (`launchWebAuthFlow`) so the optional Drive backup can write to the app-private `drive.appdata` folder. Only used if the user enables Drive backup. |

No host permissions are requested. No remote code is loaded or executed.

## Privacy policy (host this at a public URL, e.g. the repo README or GitHub Pages)

**Tabist privacy policy**

Tabist stores your saved tab sessions (URLs, page titles, tab group names, timestamps) locally in your browser using `chrome.storage.local`. The developer does not operate any server and does not collect, receive or have access to your data. Tabist contains no analytics, tracking or advertising.

Optional features that send data off your device, only when you enable them:

- **Google Drive backup.** If you sign in with Google, Tabist uploads backup files of your sessions to the app-private "appDataFolder" of your own Google Drive (scope `https://www.googleapis.com/auth/drive.appdata`). Only Tabist can see this folder. The data goes directly from your browser to Google; it is not sent to the developer. You can sign out and revoke access at any time from Tabist's options page or your Google account settings.
- **Karakeep sync.** If you enter the address and API key of your own Karakeep server, Tabist sends session bookmarks to that server. The server is operated by you.

Tabist's use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Data from Google APIs is used only to provide the backup feature, is not transferred to anyone else, is not used for advertising, and is not read by humans.

Contact: <support email>

## Dashboard checklist (manual)

1. Account tab: publisher name, contact email (verify it), trader status = not a trader.
2. New item: upload the ZIP. Note the new extension ID.
3. Store listing: text above, 128px icon, 1-5 screenshots at 1280x800, category Productivity, language.
4. Privacy: single purpose, permission justifications, remote code = No, data usage disclosures
   (collects: web history / website content, i.e. tab URLs and titles, stored locally; not sold; not used for unrelated purposes), privacy policy URL.
5. Distribution: visibility = Unlisted. Submit for review.

## After the store ID is known (Drive backup keeps working only if you do this)

- Google Cloud Console, OAuth client (Web application): add authorized redirect URI `https://<new-id>.chromiumapp.org/`.
- OAuth consent screen: set publishing status to "In production" (otherwise only listed test users can sign in).
- Data migration: storage is per extension ID. Export or Drive-backup from the unpacked install first, then restore in the store install.
