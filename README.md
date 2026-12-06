# wowzzer — Mornye Utility Extension

Mornye extension repository containing **Download Activity Webhook** (`extensions/download-webhook.sflx`, v1.2.2):

- Sends download notifications (`discord`, `ntfy`, or `json` for Home Assistant / automations).
- Maintains a persistent **Artist / Album / Song ledger** (recording new downloads plus imported `history.ndjson`, `learning.ndjson`, `.m3u8`, `.csv`, or compact `;;` song lists).
- Sends your **Artist → Album count & Song count** breakdown to your webhook on app launch or via **Send Library Summary Now**.

## How to Export Your Existing Mornye Library & Import It Into the Webhook Extension
1. **Export from Mornye:** Use **Backup & Restore** (`.sflb`, rename to `.zip` and grab `history.ndjson` / `learning.ndjson`) or export **`.m3u8`** from **Library**.
2. **Import into `download-webhook`:**
   - **Option A (No hosting needed):** Paste your song list (compact `Artist | Album | Title ;; ...`, `.m3u8`, or `history.ndjson`) into **Or Paste Song List** in `download-webhook` Settings, and tap **Import Song List Into Ledger**.
   - **Option B (For large libraries):** Upload the file to an unlisted GitHub Gist, copy the **Raw** URL, paste it into **Import Song List URL**, and tap **Import Song List Into Ledger**.
3. **Verify:** Tap **Send Library Summary Now** (or leave **Send Library Summary on App Start** enabled to receive it automatically whenever Mornye loads the extension).

## Build & Test
```powershell
node src/download-webhook/test.js
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

## Install in Mornye
Add this URL in Mornye → **Extension Repo**:
```text
https://raw.githubusercontent.com/sigma36727/wowzzer/main/registry.json
```
