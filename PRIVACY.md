# Tabist privacy policy

_Last updated: 2026-12-16_

Tabist is an open-source browser extension (GPL-3.0-or-later) that saves your tab sessions. This policy describes what data it handles and where that data goes.

## What Tabist stores on your device

Tabist stores the following in your browser's extension storage (`chrome.storage.local`), on your device only:

- Saved sessions: the URLs, titles and favicon addresses of tabs, tab group names and colors, your notes, tags and timestamps (web browsing activity).
- Your settings.
- If you turn on the optional features below: a Google access token for Drive backup, and the address and API key of your own Karakeep server (authentication information).

Tabist does not read the content of web pages, has no content scripts, and requests no host permissions.

## What leaves your device

Nothing, unless you turn on one of these optional features:

- **Google Drive backup.** If you sign in with Google, Tabist uploads backup files of your sessions to the app-private folder (`appDataFolder`, scope `https://www.googleapis.com/auth/drive.appdata`) of your own Google Drive. Only Tabist can see that folder. If you also turn on "Include settings & configuration", the backups hold your Tabist settings, including your Karakeep server address and API key as plain text. Data goes directly from your browser to Google. Tabist does not receive your name, email address or any other Google account data. You can sign out in Tabist's options page, and revoke access at any time in your Google Account settings.
- **Karakeep sync.** If you enter the address and API key of a Karakeep server, Tabist sends session bookmarks to that server. The server is operated by you, not by the Tabist developer.

## What the developer collects

Nothing. The developer runs no server, and Tabist contains no analytics, telemetry, tracking or advertising. Data is never sold, shared with third parties, or used for anything other than the features described above.

## Google API Services User Data Policy

Tabist's use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. Data from Google APIs is used only to provide the Drive backup feature, is not transferred to anyone else, is not used for advertising, and is not read by humans.

## Deleting your data

Removing the extension deletes all locally stored data. Signing out in Tabist's options page forgets the Google token and asks Google to revoke it. Backup files already in the app-private Drive folder stay there until you delete them: in Google Drive, open Settings → Manage apps, find Tabist and choose "Delete hidden app data".

## Changes and contact

Changes to this policy are published in this file's history. Questions: [open an issue](https://github.com/naokiiida/tabist/issues).
