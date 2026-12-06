const assert = require("assert");

// Mock Mornye sandbox globals before loading index.js
const deletedFiles = [];
const mockStorage = new Map();
let registeredApi = null;

global.storage = {
    get(key) {
        return mockStorage.get(key);
    },
    set(key, val) {
        mockStorage.set(key, val);
    }
};

global.file = {
    exists(path) {
        return path.startsWith("downloads/");
    },
    delete(path) {
        deletedFiles.push(path);
    }
};

global.matching = {
    normalizeString(s) {
        return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    }
};

global.registerExtension = function (api) {
    registeredApi = api;
};

const ext = require("./index.js");

assert(registeredApi !== null, "registerExtension should have been called");
assert.strictEqual(ext.initialize({}), true);
assert.strictEqual(ext.fetchLyrics, undefined, "fetchLyrics should not be present");

// 1. Positive matches (should detect and filter)
const shouldMatch = [
    "Idol (Instrumental)",
    "Idol [Instrumental]",
    "Idol - Instrumental",
    "Idol (Inst.)",
    "Idol (Inst)",
    "Idol [Ins]",
    "Idol (Ins.)",
    "Idol - Ins",
    "Idol (Off Vocal)",
    "Idol [off vocal ver.]",
    "Idol (Vocal Off)",
    "Idol (Original Karaoke)",
    "Idol (Backing Track)",
    "Idol (Minus One)",
    "Idol (オフボーカル)",
    "Idol (カラオケ)",
    "03 - Song Name (Inst.).flac"
];

for (const title of shouldMatch) {
    assert.ok(
        ext._detectMatchReason(title),
        `Expected "${title}" to be detected as instrumental/off-vocal`
    );
}

// 2. Negative matches (must NOT false-positive on normal song titles)
const shouldNotMatch = [
    "Inside Out",
    "Instrument of Peace",
    "Instruction",
    "Inspiration",
    "Instant Crush",
    "Institute",
    "Off the Wall",
    "Karaoke Queen",
    "Vocaloid Medley",
    "Backing Down"
];

for (const title of shouldNotMatch) {
    assert.strictEqual(
        ext._detectMatchReason(title),
        null,
        `Did NOT expect "${title}" to be flagged`
    );
}

// 3. postProcessV2 in delete_file mode
deletedFiles.length = 0;
const resDelete = ext.postProcessV2(
    { path: "downloads/track_02.flac", name: "02 - Song (Off Vocal).flac", mime_type: "audio/flac" },
    { title: "Song (Off Vocal)" },
    "cleanup_instrumental_tracks"
);
assert.strictEqual(resDelete.success, false);
assert.deepStrictEqual(deletedFiles, ["downloads/track_02.flac"]);

// 4. postProcessV2 on normal vocal track
deletedFiles.length = 0;
const resKeep = ext.postProcessV2(
    { path: "downloads/track_01.flac", name: "01 - Song.flac", mime_type: "audio/flac" },
    { title: "Song" },
    "cleanup_instrumental_tracks"
);
assert.strictEqual(resKeep.success, true);
assert.strictEqual(deletedFiles.length, 0);

// 5. postProcessV2 in log_only mode
ext.initialize({ cleanup_mode: "log_only" });
deletedFiles.length = 0;
const resLogOnly = ext.postProcessV2(
    { path: "downloads/track_03.flac", name: "03 - Song (Ins).flac", mime_type: "audio/flac" },
    { title: "Song (Ins)" },
    "cleanup_instrumental_tracks"
);
assert.strictEqual(resLogOnly.success, true);
assert.strictEqual(deletedFiles.length, 0);

// 6. Custom keywords + TV Size toggle
ext.initialize({ filter_tv_size: true, custom_keywords: "acapella, demo" });
assert.ok(ext._detectMatchReason("Opening Theme (TV Size)"));
assert.ok(ext._detectMatchReason("Song (Demo)"));
assert.ok(ext._detectMatchReason("Song - Acapella"));

// 7. matchTrack skips instrumental candidates for vocal source track
ext.initialize({ cleanup_mode: "delete_file", filter_tv_size: false, custom_keywords: "" });
const matched = ext.matchTrack(
    { name: "Blue Bird" },
    [
        { name: "Blue Bird (Instrumental)" },
        { name: "Blue Bird (Off Vocal)" },
        { name: "Blue Bird" }
    ]
);
assert.strictEqual(matched.name, "Blue Bird");

const rejectedAll = ext.matchTrack(
    { name: "Blue Bird" },
    [{ name: "Blue Bird (Inst.)" }]
);
assert.strictEqual(rejectedAll, null);

// 8. Clear log button
const logBefore = mockStorage.get("instrumental_cleanup_log");
assert.ok(Array.isArray(logBefore) && logBefore.length > 0);
ext.onSettingButtonClick("clear_skipped_log");
assert.deepStrictEqual(mockStorage.get("instrumental_cleanup_log"), []);

console.log("All instrumental-cleanup extension tests passed!");
