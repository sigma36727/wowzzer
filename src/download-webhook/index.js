(function () {
    "use strict";

    var HOOK_ID = "notify_download_webhook";
    var LAST_STATUS_KEY = "download_webhook_last_status";
    var LEDGER_STORAGE_KEY = "download_webhook_library_ledger";

    var DEFAULT_CONFIG = {
        webhook_url: "",
        payload_format: "discord",
        auth_header: "",
        include_artwork: true,
        notify_on_download: true,
        send_summary_on_start: true,
        silent_on_error: true,
        import_list_url: "",
        import_list_text: ""
    };

    var runtimeConfig = copyConfig(DEFAULT_CONFIG);
    var startupSummarySent = false;

    function copyConfig(src) {
        var fmt = src.payload_format;
        if (fmt !== "discord" && fmt !== "ntfy" && fmt !== "json") {
            fmt = "discord";
        }
        return {
            webhook_url: typeof src.webhook_url === "string" ? src.webhook_url.trim() : "",
            payload_format: fmt,
            auth_header: typeof src.auth_header === "string" ? src.auth_header.trim() : "",
            include_artwork: src.include_artwork !== false,
            notify_on_download: src.notify_on_download !== false,
            send_summary_on_start: src.send_summary_on_start !== false,
            silent_on_error: src.silent_on_error !== false,
            import_list_url: typeof src.import_list_url === "string" ? src.import_list_url.trim() : "",
            import_list_text: typeof src.import_list_text === "string" ? src.import_list_text : ""
        };
    }

    function mergeConfigInto(base, patch) {
        if (!patch || typeof patch !== "object") return base;
        var next = copyConfig(base);
        if (typeof patch.webhook_url === "string") next.webhook_url = patch.webhook_url.trim();
        if (patch.payload_format === "discord" || patch.payload_format === "ntfy" || patch.payload_format === "json") {
            next.payload_format = patch.payload_format;
        }
        if (typeof patch.auth_header === "string") next.auth_header = patch.auth_header.trim();
        if (patch.include_artwork !== undefined) next.include_artwork = patch.include_artwork !== false;
        if (patch.notify_on_download !== undefined) next.notify_on_download = patch.notify_on_download !== false;
        if (patch.send_summary_on_start !== undefined) next.send_summary_on_start = patch.send_summary_on_start !== false;
        if (patch.silent_on_error !== undefined) next.silent_on_error = patch.silent_on_error !== false;
        if (typeof patch.import_list_url === "string") next.import_list_url = patch.import_list_url.trim();
        if (typeof patch.import_list_text === "string") next.import_list_text = patch.import_list_text;
        return next;
    }

    function readConfig(overrideConfig) {
        var merged = mergeConfigInto(runtimeConfig, overrideConfig);
        if (typeof storage !== "undefined" && storage && typeof storage.get === "function") {
            try {
                merged = mergeConfigInto(merged, storage.get("config"));
            } catch (_e) {
                // Ignore storage read errors.
            }
        }
        return merged;
    }

    function saveStatus(statusObj) {
        if (typeof storage !== "undefined" && storage && typeof storage.set === "function") {
            try {
                storage.set(LAST_STATUS_KEY, statusObj);
            } catch (_e) {
                // Ignore storage write errors.
            }
        }
    }

    function loadLedger() {
        if (typeof storage === "undefined" || !storage || typeof storage.get !== "function") {
            return [];
        }
        try {
            var data = storage.get(LEDGER_STORAGE_KEY);
            return Array.isArray(data) ? data : [];
        } catch (_e) {
            return [];
        }
    }

    function saveLedger(entries) {
        if (typeof storage !== "undefined" && storage && typeof storage.set === "function") {
            try {
                storage.set(LEDGER_STORAGE_KEY, entries);
            } catch (_e) {
                // Ignore storage write errors.
            }
        }
    }

    function makeTrackKey(artist, album, title) {
        var norm = function (s) {
            return String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
        };
        return norm(artist) + "||" + norm(album) + "||" + norm(title);
    }

    function addTracksToLedger(tracks) {
        if (!Array.isArray(tracks) || tracks.length === 0) {
            return { added: 0, total: loadLedger().length };
        }
        var ledger = loadLedger();
        var seen = {};
        for (var i = 0; i < ledger.length; i++) {
            var item = ledger[i];
            seen[makeTrackKey(item.artist, item.album, item.title)] = true;
        }

        var added = 0;
        for (var j = 0; j < tracks.length; j++) {
            var t = tracks[j];
            if (!t || !t.title) continue;
            var artist = String(t.artist || "Unknown Artist").trim() || "Unknown Artist";
            var album = String(t.album || "Unknown Album").trim() || "Unknown Album";
            var title = String(t.title || "").trim();
            if (!title) continue;

            var key = makeTrackKey(artist, album, title);
            if (seen[key]) continue;
            seen[key] = true;
            ledger.push({
                artist: artist,
                album: album,
                title: title
            });
            added++;
        }

        if (added > 0) {
            saveLedger(ledger);
        }
        return { added: added, total: ledger.length };
    }

    function summarizeLedger(ledger) {
        var list = Array.isArray(ledger) ? ledger : loadLedger();
        var byArtist = {};
        var artistNames = [];
        var globalAlbums = {};

        for (var i = 0; i < list.length; i++) {
            var entry = list[i];
            if (!entry) continue;
            var artist = String(entry.artist || "Unknown Artist").trim() || "Unknown Artist";
            var album = String(entry.album || "Unknown Album").trim() || "Unknown Album";
            var artistKey = artist.toLowerCase();

            if (!byArtist[artistKey]) {
                byArtist[artistKey] = {
                    artist: artist,
                    song_count: 0,
                    albums_map: {},
                    albums: []
                };
                artistNames.push(artistKey);
            }

            var rec = byArtist[artistKey];
            rec.song_count++;
            var albumKey = album.toLowerCase();
            if (!rec.albums_map[albumKey]) {
                rec.albums_map[albumKey] = true;
                rec.albums.push(album);
            }
            globalAlbums[artistKey + "||" + albumKey] = true;
        }

        var artists = [];
        for (var j = 0; j < artistNames.length; j++) {
            var r = byArtist[artistNames[j]];
            artists.push({
                artist: r.artist,
                album_count: r.albums.length,
                song_count: r.song_count,
                albums: r.albums
            });
        }

        artists.sort(function (a, b) {
            if (b.song_count !== a.song_count) return b.song_count - a.song_count;
            return a.artist.localeCompare(b.artist);
        });

        return {
            totals: {
                artists: artists.length,
                albums: Object.keys(globalAlbums).length,
                songs: list.length
            },
            artists: artists
        };
    }

    function stripAudioExtension(name) {
        return String(name || "").replace(/\.(flac|mp3|m4a|aac|opus|ogg|wav|alac|wma)$/i, "");
    }

    function parsePathMetadata(pathLine) {
        var clean = String(pathLine || "").trim();
        if (!clean || clean.charAt(0) === "#") return null;
        if (/^https?:\/\//i.test(clean)) return null;

        var parts = clean.split(/[\\/]+/).filter(function (p) { return p.length > 0; });
        if (parts.length === 0) return null;

        var fileName = stripAudioExtension(parts[parts.length - 1])
            .replace(/^\d{1,3}\s*[-._]\s*/, "")
            .trim();

        var artist = "";
        var album = "";
        var title = fileName;

        var dashIdx = fileName.indexOf(" - ");
        if (dashIdx > 0) {
            artist = fileName.slice(0, dashIdx).trim();
            title = fileName.slice(dashIdx + 3).trim();
        }

        if (parts.length >= 3) {
            var parentAlbum = parts[parts.length - 2];
            var grandArtist = parts[parts.length - 3];
            if (!/^(music|downloads?|mornye|songs?|audio|files?)$/i.test(parentAlbum)) {
                album = parentAlbum;
            }
            if (!artist && !/^(music|downloads?|mornye|songs?|audio|files?|storage|emulated|0|sdcard)$/i.test(grandArtist)) {
                artist = grandArtist;
            }
        } else if (parts.length === 2) {
            if (!/^(music|downloads?|mornye|songs?|audio|files?)$/i.test(parts[0])) {
                album = parts[0];
            }
        }

        if (!title) return null;
        return {
            artist: artist || "Unknown Artist",
            album: album || "Unknown Album",
            title: title
        };
    }

    function splitCsvRow(line) {
        var out = [];
        var cur = "";
        var inQuotes = false;
        for (var i = 0; i < line.length; i++) {
            var ch = line.charAt(i);
            if (ch === "\"") {
                if (inQuotes && line.charAt(i + 1) === "\"") {
                    cur += "\"";
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (ch === "," && !inQuotes) {
                out.push(cur.trim());
                cur = "";
            } else {
                cur += ch;
            }
        }
        out.push(cur.trim());
        return out;
    }

    function parseJsonEntry(obj) {
        if (!obj || typeof obj !== "object") return null;
        if (obj.row && typeof obj.row === "object") {
            if (obj.part && obj.part !== "statistics.listening" && obj.part !== "statistics.listening_sync") {
                return null;
            }
            obj = obj.row;
        }
        var title = obj.trackName || obj.track_name || obj.title || obj.name || obj.songName || "";
        if (!title) return null;
        var artist = obj.artistName || obj.artist_name || obj.artist || obj.albumArtist || obj.album_artist || "Unknown Artist";
        var album = obj.albumName || obj.album_name || obj.album || "Unknown Album";
        return {
            artist: String(artist).trim() || "Unknown Artist",
            album: String(album).trim() || "Unknown Album",
            title: String(title).trim()
        };
    }

    function extractJsonObjectsFromStream(text) {
        var objects = [];
        var depth = 0;
        var inString = false;
        var escaped = false;
        var startIdx = -1;

        for (var i = 0; i < text.length; i++) {
            var ch = text.charAt(i);
            if (inString) {
                if (escaped) {
                    escaped = false;
                } else if (ch === "\\") {
                    escaped = true;
                } else if (ch === "\"") {
                    inString = false;
                }
                continue;
            }
            if (ch === "\"") {
                inString = true;
            } else if (ch === "{") {
                if (depth === 0) startIdx = i;
                depth++;
            } else if (ch === "}") {
                if (depth > 0) {
                    depth--;
                    if (depth === 0 && startIdx !== -1) {
                        var slice = text.slice(startIdx, i + 1);
                        try {
                            var obj = JSON.parse(slice);
                            var entry = parseJsonEntry(obj);
                            if (entry) objects.push(entry);
                        } catch (_objErr) {
                            // Skip malformed object chunk.
                        }
                        startIdx = -1;
                    }
                }
            }
        }
        return objects;
    }

    /**
     * Parses Mornye backup history.ndjson (including newline-stripped single-line pastes),
     * JSON arrays, M3U8 (#EXTINF + file paths), CSV (Artist,Album,Title), pipe-delimited,
     * semicolon-separated (;;), or plain "Artist - Title" lines.
     */
    function parseSongListText(rawText) {
        if (!rawText || typeof rawText !== "string") return [];
        var trimmedWhole = rawText.trim();

        if (trimmedWhole.charAt(0) === "[") {
            try {
                var arr = JSON.parse(trimmedWhole);
                if (Array.isArray(arr)) {
                    var outArr = [];
                    for (var a = 0; a < arr.length; a++) {
                        var parsedObj = parseJsonEntry(arr[a]);
                        if (parsedObj) outArr.push(parsedObj);
                    }
                    if (outArr.length > 0) return outArr;
                }
            } catch (_jsonArrErr) {
                // Fall through to object stream extraction.
            }
        }

        // Handle NDJSON or concatenated JSON objects (e.g. when iOS TextField strips newlines)
        if (trimmedWhole.indexOf("{") !== -1 && (trimmedWhole.indexOf("\"trackName\"") !== -1 || trimmedWhole.indexOf("\"title\"") !== -1 || trimmedWhole.indexOf("\"artistName\"") !== -1 || trimmedWhole.indexOf("\"albumArtist\"") !== -1)) {
            var jsonEntries = extractJsonObjectsFromStream(trimmedWhole);
            if (jsonEntries.length > 0) {
                return jsonEntries;
            }
        }

        // If newlines were stripped from a ";;"-delimited list, expand back into lines
        var normalizedText = rawText;
        if (normalizedText.indexOf("\n") === -1 && normalizedText.indexOf(";;") !== -1) {
            normalizedText = normalizedText.split(";;").join("\n");
        }

        var lines = normalizedText.split(/\r?\n/);
        var parsed = [];
        var pendingExtInf = null;
        var csvMap = null;

        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (!line) continue;

            // Never misparse raw JSON fragments as CSV
            if (line.charAt(0) === "{" || line.charAt(0) === "[") {
                var inlineObjs = extractJsonObjectsFromStream(line);
                for (var o = 0; o < inlineObjs.length; o++) {
                    parsed.push(inlineObjs[o]);
                }
                continue;
            }

            if (/^#EXTM3U/i.test(line)) continue;

            if (/^#EXTINF:/i.test(line)) {
                var commaIdx = line.indexOf(",");
                var display = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : "";
                var sepIdx = display.indexOf(" - ");
                if (sepIdx > 0) {
                    pendingExtInf = {
                        artist: display.slice(0, sepIdx).trim(),
                        title: display.slice(sepIdx + 3).trim(),
                        album: "Unknown Album"
                    };
                } else if (display) {
                    pendingExtInf = {
                        artist: "Unknown Artist",
                        title: display,
                        album: "Unknown Album"
                    };
                }
                continue;
            }

            if (line.charAt(0) === "#") continue;

            // If we have a pending #EXTINF and this line looks like a path or URL
            if (pendingExtInf) {
                var pathMeta = parsePathMetadata(line);
                if (pathMeta && pathMeta.album && pathMeta.album !== "Unknown Album") {
                    pendingExtInf.album = pathMeta.album;
                }
                parsed.push(pendingExtInf);
                pendingExtInf = null;
                continue;
            }

            // Pipe-separated: Artist | Album | Title
            if (line.indexOf("|") !== -1) {
                var pipeCols = line.split("|").map(function (c) { return c.trim(); });
                if (pipeCols.length >= 3 && pipeCols[2]) {
                    parsed.push({
                        artist: pipeCols[0] || "Unknown Artist",
                        album: pipeCols[1] || "Unknown Album",
                        title: pipeCols[2]
                    });
                    continue;
                }
                if (pipeCols.length === 2 && pipeCols[1]) {
                    parsed.push({
                        artist: pipeCols[0] || "Unknown Artist",
                        album: "Unknown Album",
                        title: pipeCols[1]
                    });
                    continue;
                }
            }

            // CSV detection (header or 3+ comma-separated fields)
            if (line.indexOf(",") !== -1) {
                var cols = splitCsvRow(line);
                if (!csvMap && i === 0) {
                    var lower = cols.map(function (c) { return c.toLowerCase(); });
                    var aIdx = lower.indexOf("artist");
                    var alIdx = lower.indexOf("album");
                    var tIdx = lower.indexOf("title");
                    if (tIdx === -1) tIdx = lower.indexOf("track");
                    if (tIdx === -1) tIdx = lower.indexOf("song");
                    if (aIdx !== -1 || tIdx !== -1) {
                        csvMap = {
                            artist: aIdx !== -1 ? aIdx : 0,
                            album: alIdx !== -1 ? alIdx : -1,
                            title: tIdx !== -1 ? tIdx : (cols.length >= 3 ? 2 : 1)
                        };
                        continue;
                    }
                }
                if (csvMap) {
                    var mappedTitle = cols[csvMap.title] || "";
                    if (mappedTitle) {
                        parsed.push({
                            artist: cols[csvMap.artist] || "Unknown Artist",
                            album: csvMap.album >= 0 ? (cols[csvMap.album] || "Unknown Album") : "Unknown Album",
                            title: mappedTitle
                        });
                    }
                    continue;
                }
                if (cols.length >= 3 && cols[0] && cols[2]) {
                    parsed.push({
                        artist: cols[0],
                        album: cols[1] || "Unknown Album",
                        title: cols[2]
                    });
                    continue;
                }
            }

            // File path without #EXTINF
            if (line.indexOf("/") !== -1 || line.indexOf("\\") !== -1) {
                var barePath = parsePathMetadata(line);
                if (barePath) {
                    parsed.push(barePath);
                    continue;
                }
            }

            // Plain "Artist - Title"
            var plainDash = line.indexOf(" - ");
            if (plainDash > 0) {
                parsed.push({
                    artist: line.slice(0, plainDash).trim(),
                    album: "Unknown Album",
                    title: stripAudioExtension(line.slice(plainDash + 3).trim())
                });
            }
        }

        if (pendingExtInf) {
            parsed.push(pendingExtInf);
        }

        return parsed;
    }

    function extractFileExtension(fileName) {
        var match = String(fileName || "").match(/\.([a-z0-9]+)$/i);
        return match ? match[1].toUpperCase() : "";
    }

    function normalizeTrackInfo(input, metadata) {
        var m = metadata && typeof metadata === "object" ? metadata : {};
        var inp = input && typeof input === "object" ? input : {};

        var title = m.title || m.track_name || m.name || inp.name || "Unknown Track";
        var artist = "";
        if (typeof m.artist === "string" && m.artist) {
            artist = m.artist;
        } else if (typeof m.artist_name === "string" && m.artist_name) {
            artist = m.artist_name;
        } else if (Array.isArray(m.artists) && m.artists.length > 0) {
            var names = [];
            for (var i = 0; i < m.artists.length; i++) {
                var item = m.artists[i];
                if (typeof item === "string" && item) names.push(item);
                else if (item && typeof item.name === "string" && item.name) names.push(item.name);
            }
            artist = names.join(", ");
        }
        if (!artist) artist = "Unknown Artist";

        var album = m.album || m.album_name || (m.album && m.album.name) || "";
        if (album && typeof album === "object") {
            album = album.name || album.title || "";
        }

        var coverUrl = m.cover_url || m.coverUrl || m.artwork_url || m.artworkUrl || m.image || "";
        var isrc = m.isrc || "";
        var durationSec = 0;
        if (typeof m.duration_ms === "number" && m.duration_ms > 0) {
            durationSec = Math.round(m.duration_ms / 1000);
        } else if (typeof m.duration === "number" && m.duration > 0) {
            durationSec = m.duration > 1000 ? Math.round(m.duration / 1000) : Math.round(m.duration);
        }

        var fileName = inp.name || "";
        var mimeType = inp.mime_type || "";
        var format = extractFileExtension(fileName) || (mimeType ? mimeType.split("/").pop().toUpperCase() : "");

        return {
            title: String(title),
            artist: String(artist),
            album: String(album || ""),
            isrc: String(isrc || ""),
            duration_sec: durationSec,
            cover_url: String(coverUrl || ""),
            file_name: String(fileName),
            mime_type: String(mimeType),
            format: String(format || "")
        };
    }

    function formatDuration(seconds) {
        if (!seconds || seconds <= 0) return "";
        var mins = Math.floor(seconds / 60);
        var secs = seconds % 60;
        return mins + ":" + (secs < 10 ? "0" : "") + secs;
    }

    function buildHeaders(cfg) {
        var headers = {
            "User-Agent": "Mornye-Download-Webhook/1.1.0"
        };
        if (cfg.auth_header) {
            headers["Authorization"] = cfg.auth_header;
        }
        return headers;
    }

    function buildRequest(track, cfg, isTest) {
        var headers = buildHeaders(cfg);
        var timestamp = new Date().toISOString();

        if (cfg.payload_format === "ntfy") {
            headers["Content-Type"] = "text/plain; charset=utf-8";
            headers["Title"] = (isTest ? "[Test] " : "") + "Downloaded: " + track.artist + " - " + track.title;
            headers["Tags"] = "musical_note";
            if (cfg.include_artwork && track.cover_url) {
                headers["Attach"] = track.cover_url;
            }
            var parts = [track.artist + " — " + track.title];
            if (track.album) parts.push("Album: " + track.album);
            if (track.format) parts.push("Format: " + track.format);
            if (track.isrc) parts.push("ISRC: " + track.isrc);
            return {
                headers: headers,
                body: parts.join("\n")
            };
        }

        headers["Content-Type"] = "application/json";

        if (cfg.payload_format === "discord") {
            var fields = [
                { name: "Artist", value: track.artist, inline: true },
                { name: "Format", value: track.format || "Unknown", inline: true }
            ];
            if (track.album) fields.push({ name: "Album", value: track.album, inline: true });
            var durText = formatDuration(track.duration_sec);
            if (durText) fields.push({ name: "Duration", value: durText, inline: true });
            if (track.isrc) fields.push({ name: "ISRC", value: track.isrc, inline: true });

            var embed = {
                title: (isTest ? "[Test] " : "") + track.title,
                color: 5814783,
                fields: fields,
                timestamp: timestamp,
                footer: { text: "Mornye Download Activity" }
            };
            if (cfg.include_artwork && track.cover_url) {
                embed.thumbnail = { url: track.cover_url };
            }

            return {
                headers: headers,
                body: JSON.stringify({
                    username: "Mornye",
                    embeds: [embed]
                })
            };
        }

        return {
            headers: headers,
            body: JSON.stringify({
                event: isTest ? "download_webhook_test" : "download_completed",
                timestamp: timestamp,
                track: {
                    title: track.title,
                    artist: track.artist,
                    album: track.album,
                    isrc: track.isrc,
                    duration_sec: track.duration_sec,
                    cover_url: cfg.include_artwork ? track.cover_url : ""
                },
                file: {
                    name: track.file_name,
                    mime_type: track.mime_type,
                    format: track.format
                }
            })
        };
    }

    function buildSummaryRequest(summary, cfg) {
        var headers = buildHeaders(cfg);
        var timestamp = new Date().toISOString();
        var totalsLine = summary.totals.artists + " artists · " + summary.totals.albums + " albums · " + summary.totals.songs + " songs";

        var lines = [];
        for (var i = 0; i < summary.artists.length; i++) {
            var a = summary.artists[i];
            lines.push(
                (i + 1) + ". **" + a.artist + "** — " +
                a.album_count + (a.album_count === 1 ? " album, " : " albums, ") +
                a.song_count + (a.song_count === 1 ? " song" : " songs")
            );
        }

        if (cfg.payload_format === "ntfy") {
            headers["Content-Type"] = "text/plain; charset=utf-8";
            headers["Title"] = "Mornye Library Summary (" + summary.totals.songs + " songs)";
            headers["Tags"] = "bar_chart,musical_note";
            var plainLines = lines.map(function (l) { return l.replace(/\*\*/g, ""); });
            if (plainLines.length === 0) {
                plainLines.push("No songs tracked yet. Download songs or import your M3U8 list in Settings.");
            }
            var ntfyBody = totalsLine + "\n\n" + plainLines.slice(0, 40).join("\n");
            if (plainLines.length > 40) {
                ntfyBody += "\n...and " + (plainLines.length - 40) + " more artists";
            }
            return { headers: headers, body: ntfyBody };
        }

        headers["Content-Type"] = "application/json";

        if (cfg.payload_format === "discord") {
            var desc = "**Totals:** " + totalsLine + "\n\n";
            if (lines.length === 0) {
                desc += "_No songs tracked yet. Download songs or import an M3U8/CSV list in Settings._";
            } else {
                var shown = 0;
                for (var j = 0; j < lines.length; j++) {
                    if (desc.length + lines[j].length + 50 > 3800) {
                        desc += "\n...and " + (lines.length - shown) + " more artists";
                        break;
                    }
                    desc += lines[j] + "\n";
                    shown++;
                }
            }

            return {
                headers: headers,
                body: JSON.stringify({
                    username: "Mornye",
                    embeds: [
                        {
                            title: "Mornye Library Summary",
                            description: desc,
                            color: 3066993,
                            timestamp: timestamp,
                            footer: { text: "Mornye Library Ledger" }
                        }
                    ]
                })
            };
        }

        return {
            headers: headers,
            body: JSON.stringify({
                event: "library_summary",
                timestamp: timestamp,
                totals: summary.totals,
                artists: summary.artists
            })
        };
    }

    function sendHttpRequest(url, req, label) {
        if (!url) {
            return { ok: false, skipped: true, error: "Webhook URL is not configured." };
        }
        if (typeof http === "undefined" || !http || typeof http.post !== "function") {
            return { ok: false, error: "HTTP client is unavailable in this runtime." };
        }
        try {
            var resp = http.post(url, req.body, req.headers);
            var statusCode = resp && typeof resp.status === "number" ? resp.status : (resp && resp.ok ? 200 : 0);
            var ok = Boolean(resp && (resp.ok || (statusCode >= 200 && statusCode < 300)));
            var result = {
                ok: ok,
                status: statusCode,
                label: label,
                timestamp: new Date().toISOString(),
                error: ok ? "" : ("Webhook returned status " + (statusCode || "error"))
            };
            saveStatus(result);
            return result;
        } catch (err) {
            var errResult = {
                ok: false,
                status: 0,
                label: label,
                timestamp: new Date().toISOString(),
                error: String(err)
            };
            saveStatus(errResult);
            return errResult;
        }
    }

    function initialize(config) {
        runtimeConfig = readConfig(config);
        if (!startupSummarySent && runtimeConfig.send_summary_on_start && runtimeConfig.webhook_url) {
            startupSummarySent = true;
            var summary = summarizeLedger(loadLedger());
            if (summary.totals.songs > 0) {
                var req = buildSummaryRequest(summary, runtimeConfig);
                sendHttpRequest(runtimeConfig.webhook_url, req, "startup_summary");
            }
        }
        return true;
    }

    function cleanup() {
        return true;
    }

    function postProcessV2(input, metadata, hookId) {
        if (hookId && hookId !== HOOK_ID) {
            return { success: true };
        }

        var cfg = readConfig();
        var track = normalizeTrackInfo(input, metadata);
        addTracksToLedger([
            {
                artist: track.artist,
                album: track.album || "Unknown Album",
                title: track.title
            }
        ]);

        if (!cfg.webhook_url || !cfg.notify_on_download) {
            return { success: true };
        }

        var req = buildRequest(track, cfg, false);
        var res = sendHttpRequest(cfg.webhook_url, req, track.title);

        if (!res.ok && !cfg.silent_on_error) {
            return {
                success: false,
                error: res.error || "Webhook delivery failed"
            };
        }

        return { success: true };
    }

    function postProcess(filePath, metadata, hookId) {
        var name = "";
        if (typeof filePath === "string" && filePath) {
            var slashIdx = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
            name = slashIdx >= 0 ? filePath.slice(slashIdx + 1) : filePath;
        }
        return postProcessV2({ path: filePath, name: name }, metadata, hookId);
    }

    function importLibraryList() {
        var cfg = readConfig();
        var rawText = "";

        if (cfg.import_list_url) {
            if (typeof http === "undefined" || !http || typeof http.get !== "function") {
                return { success: false, error: "HTTP GET is unavailable to fetch import_list_url." };
            }
            try {
                var resp = http.get(cfg.import_list_url, {
                    headers: { "User-Agent": "Mornye-Download-Webhook/1.1.0" }
                });
                if (!resp || !resp.ok || !resp.body) {
                    return { success: false, error: "Failed to fetch song list from Import URL." };
                }
                rawText = resp.body;
            } catch (e) {
                return { success: false, error: "Import URL error: " + String(e) };
            }
        } else if (cfg.import_list_text && cfg.import_list_text.trim()) {
            rawText = cfg.import_list_text;
        } else {
            return {
                success: false,
                error: "Paste a song list or enter an Import Song List URL first."
            };
        }

        var parsed = parseSongListText(rawText);
        if (parsed.length === 0) {
            return {
                success: false,
                error: "No songs recognized. Use M3U8, CSV (Artist,Album,Title), or 'Artist - Title' lines."
            };
        }

        var stats = addTracksToLedger(parsed);
        return {
            success: true,
            message: "Imported " + stats.added + " new songs (" + stats.total + " total in ledger)."
        };
    }

    function sendLibrarySummary() {
        var cfg = readConfig();
        if (!cfg.webhook_url) {
            return { success: false, error: "Please enter a Webhook URL first." };
        }
        var summary = summarizeLedger(loadLedger());
        var req = buildSummaryRequest(summary, cfg);
        var res = sendHttpRequest(cfg.webhook_url, req, "manual_summary");
        if (res.ok) {
            return {
                success: true,
                message: "Sent summary (" + summary.totals.artists + " artists, " + summary.totals.albums + " albums, " + summary.totals.songs + " songs)."
            };
        }
        return { success: false, error: res.error || "Failed to send library summary." };
    }

    function clearLibraryLedger() {
        saveLedger([]);
        return { success: true, message: "Cleared tracked song ledger." };
    }

    function testWebhook() {
        var cfg = readConfig();
        if (!cfg.webhook_url) {
            return { success: false, error: "Please enter a Webhook URL first." };
        }

        var sampleTrack = normalizeTrackInfo(
            { name: "01 - Sample Track.flac", mime_type: "audio/flac" },
            {
                title: "Sample Track",
                artist: "Sample Artist",
                album: "Sample Album",
                isrc: "USRC17607839",
                duration_ms: 215000
            }
        );

        var req = buildRequest(sampleTrack, cfg, true);
        var res = sendHttpRequest(cfg.webhook_url, req, "test_webhook");
        if (res.ok) {
            return {
                success: true,
                message: "Test notification sent (" + cfg.payload_format + ")."
            };
        }
        return {
            success: false,
            error: res.error || "Failed to send test notification."
        };
    }

    function onSettingButtonClick(key) {
        if (key === "import_library_button") return importLibraryList();
        if (key === "send_summary_button") return sendLibrarySummary();
        if (key === "test_webhook_button") return testWebhook();
        if (key === "clear_ledger_button") return clearLibraryLedger();
        return { success: true };
    }

    function searchTracks() {
        return [];
    }

    var extensionApi = {
        initialize: initialize,
        cleanup: cleanup,
        postProcessV2: postProcessV2,
        postProcess: postProcess,
        importLibraryList: importLibraryList,
        sendLibrarySummary: sendLibrarySummary,
        clearLibraryLedger: clearLibraryLedger,
        testWebhook: testWebhook,
        onSettingButtonClick: onSettingButtonClick,
        searchTracks: searchTracks,
        _parseSongListText: parseSongListText,
        _summarizeLedger: summarizeLedger,
        _buildSummaryRequest: buildSummaryRequest,
        _buildRequest: buildRequest,
        _normalizeTrackInfo: normalizeTrackInfo,
        _resetStartupFlagForTest: function () { startupSummarySent = false; }
    };

    if (typeof registerExtension === "function") {
        registerExtension(extensionApi);
    }

    if (typeof module !== "undefined" && module.exports) {
        module.exports = extensionApi;
    }
})();
