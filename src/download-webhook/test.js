const assert = require("assert");

const postedRequests = [];
const mockStorage = new Map();
let mockPostResponder = () => ({ ok: true, status: 204 });
let mockGetResponder = () => ({ ok: false, body: "" });
let registeredApi = null;

global.storage = {
    get(key) {
        return mockStorage.get(key);
    },
    set(key, val) {
        mockStorage.set(key, val);
    }
};

global.http = {
    post(url, body, headers) {
        postedRequests.push({ url, body, headers });
        return mockPostResponder(url, body, headers);
    },
    get(url, opts) {
        return mockGetResponder(url, opts);
    }
};

global.registerExtension = function (api) {
    registeredApi = api;
};

const ext = require("./index.js");

assert(registeredApi !== null, "registerExtension should have been called");
assert.strictEqual(ext.initialize({ send_summary_on_start: false }), true);

// 1. No webhook_url configured -> still records track in ledger silently
postedRequests.length = 0;
const noopRes = ext.postProcessV2(
    { path: "downloads/song.flac", name: "song.flac", mime_type: "audio/flac" },
    { title: "Song", artist: "Artist", album: "First Album" },
    "notify_download_webhook"
);
assert.strictEqual(noopRes.success, true);
assert.strictEqual(postedRequests.length, 0);

// 2. Discord embed format + ledger recording
ext.initialize({
    webhook_url: "https://discord.com/api/webhooks/123/abc",
    payload_format: "discord",
    include_artwork: true,
    send_summary_on_start: false
});
postedRequests.length = 0;
const discordRes = ext.postProcessV2(
    { path: "downloads/01.flac", name: "01 - Blue Bird.flac", mime_type: "audio/flac" },
    {
        title: "Blue Bird",
        artists: [{ name: "Ikimonogakari" }],
        album: "My Song Your Song",
        isrc: "JPU900800123",
        duration_ms: 216000,
        cover_url: "https://example.com/cover.jpg"
    },
    "notify_download_webhook"
);
assert.strictEqual(discordRes.success, true);
assert.strictEqual(postedRequests.length, 1);
const discordBody = JSON.parse(postedRequests[0].body);
assert.strictEqual(discordBody.embeds[0].title, "Blue Bird");
assert.strictEqual(discordBody.embeds[0].thumbnail.url, "https://example.com/cover.jpg");

// 3. Parse M3U8, CSV, pipe, and Artist - Title formats
const sampleImport = [
    "#EXTM3U",
    "#EXTINF:215,Ikimonogakari - Blue Bird",
    "/storage/emulated/0/Music/Ikimonogakari/My Song Your Song/01 - Blue Bird.flac",
    "#EXTINF:200,Ikimonogakari - Hotaru no Hikari",
    "/storage/emulated/0/Music/Ikimonogakari/Hajimari no Uta/03 - Hotaru no Hikari.flac",
    "Yorushika, Plagiarism, Thoughtcrime",
    "Yorushika | That's Why I Gave Up on Music | Parade",
    "Ado - Usseewa"
].join("\n");

const parsed = ext._parseSongListText(sampleImport);
assert.strictEqual(parsed.length, 5);
assert.strictEqual(parsed[0].artist, "Ikimonogakari");
assert.strictEqual(parsed[0].album, "My Song Your Song");
assert.strictEqual(parsed[1].album, "Hajimari no Uta");
assert.strictEqual(parsed[2].artist, "Yorushika");
assert.strictEqual(parsed[2].album, "Plagiarism");
assert.strictEqual(parsed[2].title, "Thoughtcrime");
assert.strictEqual(parsed[4].artist, "Ado");
assert.strictEqual(parsed[4].title, "Usseewa");

// 4. Import from pasted text deduplicates existing "Blue Bird"
ext.clearLibraryLedger();
ext.postProcessV2(
    { name: "01 - Blue Bird.flac" },
    { title: "Blue Bird", artist: "Ikimonogakari", album: "My Song Your Song" },
    "notify_download_webhook"
);
ext.initialize({
    webhook_url: "https://discord.com/api/webhooks/123/abc",
    payload_format: "discord",
    import_list_text: sampleImport,
    import_list_url: ""
});
const importRes = ext.importLibraryList();
assert.strictEqual(importRes.success, true);
assert.ok(importRes.message.includes("Imported 4 new songs (5 total in ledger)."), importRes.message);

// 5. Import from URL
ext.clearLibraryLedger();
mockGetResponder = (url) => {
    if (url === "https://gist.githubusercontent.com/u/1/raw/library.m3u8") {
        return {
            ok: true,
            body: "#EXTM3U\n#EXTINF:180,Artist X - Song One\n/Music/Artist X/Album One/01 - Song One.flac\n#EXTINF:190,Artist X - Song Two\n/Music/Artist X/Album Two/02 - Song Two.flac\n"
        };
    }
    return { ok: false, body: "" };
};
ext.initialize({
    import_list_url: "https://gist.githubusercontent.com/u/1/raw/library.m3u8",
    import_list_text: ""
});
const urlImportRes = ext.importLibraryList();
assert.strictEqual(urlImportRes.success, true);
assert.ok(urlImportRes.message.includes("Imported 2 new songs"));

// 6. Startup summary fires once on initialize with JSON format
ext._resetStartupFlagForTest();
postedRequests.length = 0;
ext.initialize({
    webhook_url: "http://homeassistant.local:8123/api/webhook/mornye",
    payload_format: "json",
    send_summary_on_start: true,
    import_list_url: ""
});
assert.strictEqual(postedRequests.length, 1);
const summaryBody = JSON.parse(postedRequests[0].body);
assert.strictEqual(summaryBody.event, "library_summary");
assert.strictEqual(summaryBody.totals.artists, 1);
assert.strictEqual(summaryBody.totals.albums, 2);
assert.strictEqual(summaryBody.totals.songs, 2);
assert.strictEqual(summaryBody.artists[0].artist, "Artist X");
assert.strictEqual(summaryBody.artists[0].album_count, 2);
assert.strictEqual(summaryBody.artists[0].song_count, 2);

// Re-initializing within same session shouldn't double-send startup summary
ext.initialize({});
assert.strictEqual(postedRequests.length, 1);

// 7. Manual sendLibrarySummary in Discord format
postedRequests.length = 0;
ext.initialize({
    webhook_url: "https://discord.com/api/webhooks/123/abc",
    payload_format: "discord"
});
const manualRes = ext.sendLibrarySummary();
assert.strictEqual(manualRes.success, true);
const discordSummary = JSON.parse(postedRequests[0].body);
assert.strictEqual(discordSummary.embeds[0].title, "Mornye Library Summary");
assert.ok(discordSummary.embeds[0].description.includes("Artist X"));
assert.ok(discordSummary.embeds[0].description.includes("2 albums, 2 songs"));

// 8. Parse Mornye backup history.ndjson lines (both normal and newline-stripped single-line paste)
ext.clearLibraryLedger();
const ndjsonInput = [
    JSON.stringify({ artistName: "Imperial Circus Dead Decadence", albumName: "Album A", trackName: "Track 1" }),
    JSON.stringify({ artistName: "Imperial Circus Dead Decadence", albumName: "Album B", trackName: "Track 2" }),
    JSON.stringify({ artistName: "Kyiku", albumName: "stray sheep", trackName: "Track 3" }),
    JSON.stringify({ artistName: "kyiku", albumName: "Even if it was a small prayer", trackName: "Track 4" })
].join("\n");
ext.initialize({
    import_list_text: ndjsonInput,
    import_list_url: ""
});
const ndRes = ext.importLibraryList();
assert.strictEqual(ndRes.success, true);
assert.ok(ndRes.message.includes("Imported 4 new songs"));
const ndSummary = ext._summarizeLedger();
assert.strictEqual(ndSummary.totals.artists, 2);
assert.strictEqual(ndSummary.totals.albums, 4);
assert.strictEqual(ndSummary.totals.songs, 4);

// Simulate iOS single-line TextField stripping all newlines + partial trailing JSON + ;; pipe list
ext.clearLibraryLedger();
const strippedNdjson = ndjsonInput.replace(/\r?\n/g, " ") + '{"artistName":"Truncated';
assert.strictEqual(ext._parseSongListText(strippedNdjson).length, 4);

const semiList = "Kyiku | stray sheep | Song A ;; Itsuki Natsume | Cloud9 | Song B";
assert.strictEqual(ext._parseSongListText(semiList).length, 2);

// Parse Mornye backup learning.ndjson lines (statistics.listening + ignore model/taste/outcomes)
const learningInput = [
    JSON.stringify({ version: 1 }),
    JSON.stringify({ model: "{}" }),
    JSON.stringify({ part: "statistics.listening", row: { title: "KYUBI", artist: "9Lana", album: "KYUBI" } }),
    JSON.stringify({ part: "statistics.listening_sync", row: { title: "Odo", artist: "Ado", album: "Kyougen" } }),
    JSON.stringify({ part: "taste.plays", row: { id: 1, song: "9lana|kyubi", artist: "9lana" } })
].join("\n");
const learningParsed = ext._parseSongListText(learningInput);
assert.strictEqual(learningParsed.length, 2);
assert.strictEqual(learningParsed[0].artist, "9Lana");
assert.strictEqual(learningParsed[1].artist, "Ado");

// 9. Test webhook button
const testBtn = ext.testWebhook();
assert.strictEqual(testBtn.success, true);

console.log("All download-webhook v1.2.2 tests passed!");
