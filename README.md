# wowzzer — Mornye Utility Extensions

Unified Mornye extension repository containing **2 separate `.sflx` extensions**:

1. **Instrumental & Off-Vocal Cleanup** (`extensions/instrumental-cleanup.sflx`, v1.0.1)
   - Detects and removes or logs `(Instrumental)`, `(Inst.)`, `(Ins)`, `(Off Vocal)`, `(Karaoke)`, `(Backing Track)`, and `(Minus One)` tracks.
2. **Download Activity Webhook** (`extensions/download-webhook.sflx`, v1.2.0)
   - Sends download alerts, maintains a persistent **Artist / Album / Song ledger** (for new downloads plus imported `history.ndjson`, `.m3u8`, `.csv`, or text song lists), and sends your Artist → Album count → Song count breakdown to **Discord**, **ntfy**, or **JSON** webhooks on app launch or button tap.

## How to Export Your Existing Mornye Library & Import It Into the Webhook Extension
1. **Export from Mornye:** Use **Backup & Restore** (`.sflb`, rename to `.zip` and grab `history.ndjson`) or export **`.m3u8`** from **Library**.
2. **Import into `download-webhook`:**
   - **Option A (No hosting needed):** Open `history.ndjson` or `.m3u8` in a text/notes app, copy its contents, paste into **Or Paste Song List** in `download-webhook` Settings, and tap **Import Song List Into Ledger**.
   - **Option B (For large libraries):** Upload `history.ndjson` or `.m3u8` to an unlisted GitHub Gist, copy the **Raw** URL, paste it into **Import Song List URL**, and tap **Import Song List Into Ledger**.
3. **Verify:** Tap **Send Library Summary Now** (or leave **Send Library Summary on App Start** enabled to receive it automatically whenever Mornye loads the extension).

## Build & Test
```powershell
node src/instrumental-cleanup/test.js
node src/download-webhook/test.js
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

## Install in Mornye
Add this URL in Mornye → **Extension Repo**:
```text
https://raw.githubusercontent.com/sigma36727/wowzzer/main/registry.json
```
