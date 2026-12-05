# Instrumental & Off-Vocal Cleanup (Mornye Extension)

Standalone Mornye extension repository for detecting and cleaning up `(Instrumental)`, `(Inst.)`, `(Ins)`, `(Off Vocal)`, `(Karaoke)`, `(Backing Track)`, and `(Minus One)` tracks.

## Repository Structure
- `manifest.json` & `index.js` — Extension source.
- `extensions/instrumental-cleanup.sflx` — Packaged extension for Mornye.
- `registry.json` — Mornye custom repository index (with SHA-256 checksum).
- `build.ps1` — Rebuilds `.sflx` and updates `registry.json`.
- `test.js` — Node.js unit tests.

## Publish as Your Own GitHub Repository
1. Create a new public repository on GitHub named `mornye-instrumental-cleanup`.
2. Update `registry.json` with your GitHub username (or run in PowerShell):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\build.ps1 -GithubUser YOUR_GITHUB_USERNAME
   ```
3. Upload all tracked files (`manifest.json`, `index.js`, `registry.json`, `extensions/instrumental-cleanup.sflx`, `build.ps1`, `test.js`, `README.md`, `.gitignore`) via GitHub Web UI (**Add file → Upload files**) or push via Git / GitHub Desktop:
   ```powershell
   git init
   git branch -M main
   git add .
   git commit -m "Initial release: instrumental and off-vocal cleanup"
   git remote add origin https://github.com/YOUR_GITHUB_USERNAME/mornye-instrumental-cleanup.git
   git push -u origin main
   ```
4. In Mornye → **Extensions → Repositories**, add:
   ```text
   https://raw.githubusercontent.com/YOUR_GITHUB_USERNAME/mornye-instrumental-cleanup/main/registry.json
   ```

## Important Note
Mornye’s sandboxed extension API runs `postProcessV2` **after** a track is downloaded, while tracklist browsing (`getAlbum` / `getPlaylist` / `searchTracks`) belongs to each provider extension. Keep your primary music providers above this extension in provider priority and enable the **Clean Up Instrumental & Off-Vocal Tracks** post-processing hook.
