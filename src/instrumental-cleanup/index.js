(function () {
    "use strict";

    var HOOK_ID = "cleanup_instrumental_tracks";
    var LOG_STORAGE_KEY = "instrumental_cleanup_log";
    var MAX_LOG_ENTRIES = 200;

    var DEFAULT_CONFIG = {
        filter_instrumental: true,
        filter_off_vocal: true,
        filter_tv_size: false,
        custom_keywords: "",
        cleanup_mode: "delete_file"
    };

    var runtimeConfig = copyConfig(DEFAULT_CONFIG);

    function copyConfig(src) {
        return {
            filter_instrumental: src.filter_instrumental !== false,
            filter_off_vocal: src.filter_off_vocal !== false,
            filter_tv_size: src.filter_tv_size === true,
            custom_keywords: typeof src.custom_keywords === "string" ? src.custom_keywords : "",
            cleanup_mode: src.cleanup_mode === "log_only" ? "log_only" : "delete_file"
        };
    }

    function mergeConfigInto(base, patch) {
        if (!patch || typeof patch !== "object") return base;
        var next = copyConfig(base);
        if (patch.filter_instrumental !== undefined) next.filter_instrumental = patch.filter_instrumental !== false;
        if (patch.filter_off_vocal !== undefined) next.filter_off_vocal = patch.filter_off_vocal !== false;
        if (patch.filter_tv_size !== undefined) next.filter_tv_size = patch.filter_tv_size === true;
        if (typeof patch.custom_keywords === "string") next.custom_keywords = patch.custom_keywords;
        if (patch.cleanup_mode === "log_only" || patch.cleanup_mode === "delete_file") {
            next.cleanup_mode = patch.cleanup_mode;
        }
        return next;
    }

    function readConfig(overrideConfig) {
        var merged = mergeConfigInto(runtimeConfig, overrideConfig);
        if (typeof storage !== "undefined" && storage && typeof storage.get === "function") {
            try {
                merged = mergeConfigInto(merged, storage.get("config"));
            } catch (_e) {
                // Ignore storage read errors in restricted contexts.
            }
        }
        return merged;
    }

    function escapeRegex(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    // Strip audio extension when evaluating a filename like "02 - Song (Inst.).flac".
    function stripExtension(text) {
        return String(text || "").replace(/\.(flac|mp3|m4a|aac|opus|ogg|wav|alac|wma)$/i, "");
    }

    /**
     * Checks whether a track title or filename represents an instrumental / off-vocal version.
     * Uses explicit version-tag boundaries so regular words like "Inside" or "Instrument"
     * are not falsely flagged.
     */
    function detectMatchReason(text, config) {
        var raw = stripExtension(text).trim();
        if (!raw) return null;

        var cfg = config || runtimeConfig;

        if (cfg.filter_instrumental) {
            var instPatterns = [
                {
                    label: "instrumental_tag",
                    regex: /[\(\[\{（【][^)\]}）】]*\b(?:instrumental|inst\.?|ins\.?)\b[^)\]}）】]*[\)\]\}）】]/i
                },
                {
                    label: "instrumental_suffix",
                    regex: /(?:^|[\s\-–—_/|])\b(?:instrumental(?:\s+(?:ver\.?|version|mix|edit|track))?|inst\.?|ins\.?)\s*$/i
                },
                {
                    label: "instrumental_word_version",
                    regex: /\binstrumental\s+(?:ver\.?|version|mix|edit|track)\b/i
                }
            ];

            for (var i = 0; i < instPatterns.length; i++) {
                if (instPatterns[i].regex.test(raw)) {
                    return instPatterns[i].label;
                }
            }
        }

        if (cfg.filter_off_vocal) {
            var offVocalPatterns = [
                {
                    label: "off_vocal",
                    regex: /(?:[\(\[\{（【][^)\]}）】]*|\b)(?:off[\s\-_]*vocal|vocal[\s\-_]*off|no[\s\-_]*vocal|less[\s\-_]*vocal|without[\s\-_]*vocal)\b/i
                },
                {
                    label: "off_vocal_jp",
                    regex: /(?:[\(\[\{（【][^)\]}）】]*|[\s\-–—_/|])(?:オフボーカル|ボーカルなし|歌なし)/
                },
                {
                    label: "karaoke_backing",
                    regex: /(?:[\(\[\{（【][^)\]}）】]*|\-\s*)\b(?:karaoke|backing\s+track|minus\s+one|original\s+karaoke)\b/i
                },
                {
                    label: "karaoke_jp",
                    regex: /(?:[\(\[\{（【][^)\]}）】]*|[\s\-–—_/|])(?:カラオケ|オリジナル・?カラオケ)/
                }
            ];

            for (var j = 0; j < offVocalPatterns.length; j++) {
                if (offVocalPatterns[j].regex.test(raw)) {
                    return offVocalPatterns[j].label;
                }
            }
        }

        if (cfg.filter_tv_size) {
            if (/(?:[\(\[\{（【][^)\]}）】]*|\-\s*)\b(?:tv[\s\-_]*size|short[\s\-_]*ver(?:sion)?\.?)\b/i.test(raw)) {
                return "tv_size";
            }
        }

        if (cfg.custom_keywords && cfg.custom_keywords.trim()) {
            var parts = cfg.custom_keywords.split(",");
            for (var k = 0; k < parts.length; k++) {
                var kw = parts[k].trim();
                if (!kw) continue;
                var kwRegex = new RegExp("(?:^|[\\s\\(\\[\\{（【\\-–—_/|])" + escapeRegex(kw) + "(?:$|[\\s\\)\\]\\}）】\\-–—_/|.])", "i");
                if (kwRegex.test(raw)) {
                    return "custom:" + kw;
                }
            }
        }

        return null;
    }

    function extractTrackTitle(metadata) {
        if (!metadata || typeof metadata !== "object") return "";
        return metadata.title || metadata.track_name || metadata.name || metadata.song_name || "";
    }

    function appendSkipLog(entry) {
        if (typeof storage === "undefined" || !storage || typeof storage.set !== "function") {
            return;
        }
        try {
            var existing = storage.get(LOG_STORAGE_KEY);
            var list = Array.isArray(existing) ? existing : [];
            list.unshift(entry);
            if (list.length > MAX_LOG_ENTRIES) {
                list = list.slice(0, MAX_LOG_ENTRIES);
            }
            storage.set(LOG_STORAGE_KEY, list);
        } catch (_e) {
            // Ignore storage write errors.
        }
    }

    function clearSkipLog() {
        if (typeof storage !== "undefined" && storage && typeof storage.set === "function") {
            try {
                storage.set(LOG_STORAGE_KEY, []);
                return { success: true, message: "Cleared skipped tracks log." };
            } catch (e) {
                return { success: false, error: String(e) };
            }
        }
        return { success: true };
    }

    function initialize(config) {
        runtimeConfig = readConfig(config);
        return true;
    }

    function cleanup() {
        return true;
    }

    /**
     * Post-processing hook v2 (supports Android SAF URIs and local/desktop file paths).
     */
    function postProcessV2(input, metadata, hookId) {
        if (hookId && hookId !== HOOK_ID) {
            return { success: true };
        }

        var cfg = readConfig();
        var title = extractTrackTitle(metadata);
        var fileName = input && input.name ? input.name : "";
        var filePath = input && input.path ? input.path : "";

        var reason = detectMatchReason(title, cfg) || detectMatchReason(fileName, cfg);
        if (!reason) {
            return { success: true };
        }

        var displayTitle = title || fileName || "Unknown Track";
        appendSkipLog({
            title: displayTitle,
            fileName: fileName,
            reason: reason,
            mode: cfg.cleanup_mode,
            timestamp: new Date().toISOString()
        });

        if (cfg.cleanup_mode === "log_only") {
            return {
                success: true,
                message: "Logged instrumental/off-vocal track (" + reason + "): " + displayTitle
            };
        }

        if (filePath && typeof file !== "undefined" && file && typeof file.delete === "function") {
            try {
                if (typeof file.exists !== "function" || file.exists(filePath)) {
                    file.delete(filePath);
                }
            } catch (_deleteErr) {
                // Continue returning skip error even if file was already removed or SAF-managed.
            }
        }

        return {
            success: false,
            error: "Skipped instrumental/off-vocal track (" + reason + "): " + displayTitle
        };
    }

    /**
     * Legacy post-processing hook fallback for older Mornye builds.
     */
    function postProcess(filePath, metadata, hookId) {
        var name = "";
        if (typeof filePath === "string" && filePath) {
            var slashIdx = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
            name = slashIdx >= 0 ? filePath.slice(slashIdx + 1) : filePath;
        }
        return postProcessV2({ path: filePath, name: name }, metadata, hookId);
    }

    /**
     * Custom track matching helper: rejects instrumental/off-vocal candidates
     * unless the source track itself is an instrumental/off-vocal track.
     */
    function matchTrack(sourceTrack, candidates) {
        if (!Array.isArray(candidates) || candidates.length === 0) {
            return null;
        }

        var cfg = readConfig();
        var sourceTitle = extractTrackTitle(sourceTrack);
        var sourceIsInstrumental = Boolean(detectMatchReason(sourceTitle, cfg));

        var filtered = [];
        for (var i = 0; i < candidates.length; i++) {
            var candidate = candidates[i];
            var candidateTitle = extractTrackTitle(candidate);
            var candidateIsInstrumental = Boolean(detectMatchReason(candidateTitle, cfg));

            if (!sourceIsInstrumental && candidateIsInstrumental) {
                continue;
            }
            filtered.push(candidate);
        }

        if (filtered.length === 0) {
            return null;
        }

        if (typeof matching !== "undefined" && matching && typeof matching.normalizeString === "function") {
            var normalizedSource = matching.normalizeString(sourceTitle);
            for (var j = 0; j < filtered.length; j++) {
                if (matching.normalizeString(extractTrackTitle(filtered[j])) === normalizedSource) {
                    return filtered[j];
                }
            }
        }

        return filtered[0];
    }

    function onSettingButtonClick(key) {
        if (key === "clear_skipped_log") {
            return clearSkipLog();
        }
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
        matchTrack: matchTrack,
        searchTracks: searchTracks,
        onSettingButtonClick: onSettingButtonClick,
        clearSkipLog: clearSkipLog,
        clear_skipped_log: clearSkipLog,
        // Exported for unit testing
        _detectMatchReason: detectMatchReason
    };

    if (typeof registerExtension === "function") {
        registerExtension(extensionApi);
    }

    if (typeof module !== "undefined" && module.exports) {
        module.exports = extensionApi;
    }
})();
