(() => {
  // public/nabu-core.js
  var LANGUAGES = Object.freeze([
    ["en", "English", "EN"],
    ["ar", "Arabic", "AR"],
    ["zh-CN", "Chinese", "ZH"],
    ["fr", "French", "FR"],
    ["ru", "Russian", "RU"],
    ["es", "Spanish", "ES"],
    ["de", "German", "DE"],
    ["it", "Italian", "IT"],
    ["ja", "Japanese", "JA"],
    ["ko", "Korean", "KO"],
    ["pt", "Portuguese", "PT"],
    ["tr", "Turkish", "TR"]
  ]);
  var STARTERS = Object.freeze([
    { front: "sobremesa", back: "conversation at the table after a meal", sourceLang: "es", targetLang: "en", context: "La sobremesa se alarg\xF3 hasta las cinco.", note: "A cultural noun; the English explanation is not a one-word equivalent." },
    { front: "prendre son temps", back: "to take one's time", sourceLang: "fr", targetLang: "en", context: "Tu peux prendre ton temps." },
    { front: "\u0635\u0628\u0627\u062D \u0627\u0644\u062E\u064A\u0631", back: "good morning", sourceLang: "ar", targetLang: "en", context: "" },
    { front: "\u4F60\u597D", back: "hello", sourceLang: "zh-CN", targetLang: "en", context: "" },
    { front: "\u0441\u043F\u0430\u0441\u0438\u0431\u043E", back: "thank you", sourceLang: "ru", targetLang: "en", context: "" }
  ]);
  var PRACTICE_MODES = Object.freeze(["recognition", "production", "listening", "cloze"]);

  // public/nabu-source-intake.js
  var MAX_UPLOAD_BYTES = 1e5;
  var MAX_SOURCE_UNITS = 2e4;
  var MAX_CUES = 80;
  var badText = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;
  var fail = (message) => {
    throw new Error(message);
  };
  function checkSourceText(text, { empty = false } = {}) {
    if (typeof text !== "string" || badText.test(text)) fail("Use valid Unicode text without unsupported control characters.");
    if (text.length > MAX_SOURCE_UNITS) fail("The passage exceeds 20,000 UTF-16 units. Nothing was truncated.");
    if (!empty && !text.trim()) fail("Load a file or paste some text first.");
    return text;
  }
  function decodeTextUpload(buffer) {
    if (!buffer || buffer.byteLength > MAX_UPLOAD_BYTES) fail("Choose a UTF-8 TXT, SRT or VTT file of at most 100 KB.");
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer);
    } catch {
      fail("The file is not valid UTF-8. Keep the original and export a UTF-8 text copy.");
    }
  }
  function textareaText(text) {
    return text.replace(/\r\n?/g, "\n");
  }
  function rowsOf(raw) {
    const rows = [];
    let start = 0;
    for (const match of raw.matchAll(/\r\n|\r|\n/g)) {
      rows.push({ text: raw.slice(start, match.index), start, end: match.index });
      start = match.index + match[0].length;
    }
    rows.push({ text: raw.slice(start), start, end: raw.length });
    return rows;
  }
  function seconds(value) {
    const match = value.match(/^(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{3})$/);
    if (!match || +match[2] >= 60 || +match[3] >= 60) fail("Subtitle timestamps need valid hours, minutes and seconds.");
    return (+match[1] || 0) * 3600 + +match[2] * 60 + +match[3] + +match[4] / 1e3;
  }
  function parseTextImport(raw, fileName) {
    if (typeof raw !== "string" || badText.test(raw) || new TextEncoder().encode(raw).length > MAX_UPLOAD_BYTES) fail("Choose valid UTF-8 text of at most 100 KB; the original is unchanged.");
    if (typeof fileName !== "string" || !fileName || fileName.length > 255 || badText.test(fileName)) fail("Use a file name of at most 255 UTF-16 units.");
    const format = fileName.match(/\.(txt|srt|vtt)$/i)?.[1].toLowerCase();
    if (!format) fail("Choose a TXT, SRT or VTT file. Other formats were not imported.");
    const sourceImport = { schemaVersion: 1, format, fileName, rawText: raw, textStatus: "original", cues: [] };
    if (format === "txt") return { text: checkSourceText(raw), segments: null, sourceImport };
    const rows = rowsOf(raw), blocks = [];
    let block = [];
    for (const row2 of rows) {
      if (/^[ \t]*$/.test(row2.text)) {
        if (block.length) {
          blocks.push(block);
          block = [];
        }
      } else block.push(row2);
    }
    if (block.length) blocks.push(block);
    let header = false, text = "";
    const segments = [];
    for (const lines of blocks) {
      const first = lines[0].text.replace(/^\uFEFF/, "");
      if (format === "vtt" && !header) {
        if (!/^WEBVTT(?:[ \t].*)?$/.test(first)) fail("A VTT file must begin with its WEBVTT header.");
        if (lines.some((row2) => row2.text.includes("-->"))) fail("Separate the WEBVTT header and its first cue with a blank line.");
        header = true;
        continue;
      }
      if (format === "vtt" && /^(NOTE|STYLE|REGION)(?:[ \t]|$)/.test(first)) continue;
      const timing = lines.findIndex((row2) => row2.text.includes("-->"));
      if (timing < 0 || timing > 1 || timing === lines.length - 1) fail("A subtitle cue needs its timing line and text.");
      const timingText = lines[timing].start === 0 ? lines[timing].text.replace(/^\uFEFF/, "") : lines[timing].text;
      const match = timingText.match(/^[ \t]*((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{3})[ \t]+-->[ \t]+((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{3})(?:[ \t].*)?$/);
      if (!match) fail("The subtitle timing could not be read. The original is unchanged.");
      const startSeconds = seconds(match[1]), endSeconds = seconds(match[2]);
      if (endSeconds <= startSeconds || endSeconds > 86400) fail("Subtitle timing needs a later end within 24 hours.");
      const sourceStart = lines[timing + 1].start, sourceEnd = lines.at(-1).end, payload = raw.slice(sourceStart, sourceEnd);
      if (!payload.trim()) fail("A subtitle cue needs nonempty text.");
      if (segments.length >= MAX_CUES) fail("The subtitle file exceeds 80 cues. Nothing was truncated.");
      if (segments.length) text += "\n";
      const start = text.length;
      text += payload;
      const end = text.length, id = "cue-" + (segments.length + 1);
      sourceImport.cues.push({ id, sourceStart, sourceEnd, start, end });
      segments.push({ id, start, end, startSeconds, endSeconds, timingStatus: "provided" });
    }
    if (!segments.length) fail("No subtitle cues were found. The original is unchanged.");
    return { text: checkSourceText(text), segments, sourceImport };
  }
  var equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function validateSourceSegments(text, segments) {
    if (segments == null) return null;
    if (!Array.isArray(segments) || segments.length > MAX_CUES) fail("Use at most 80 source segments.");
    const seen = /* @__PURE__ */ new Set();
    let lastEnd = 0;
    for (const s of segments) {
      if (!s || typeof s !== "object" || Array.isArray(s) || Object.keys(s).some((k) => !["id", "start", "end", "startSeconds", "endSeconds", "timingStatus"].includes(k))) fail("A source segment has unsupported fields.");
      if (typeof s.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(s.id) || seen.has(s.id)) fail("Source segments need distinct bounded identifiers.");
      const split = (i) => i > 0 && i < text.length && /[\uD800-\uDBFF]/.test(text[i - 1]) && /[\uDC00-\uDFFF]/.test(text[i]);
      if (!Number.isSafeInteger(s.start) || !Number.isSafeInteger(s.end) || s.start < lastEnd || s.end <= s.start || s.end > text.length || split(s.start) || split(s.end)) fail("Source ranges must be exact, ordered and nonoverlapping.");
      const start = s.startSeconds ?? null, end = s.endSeconds ?? null, status = s.timingStatus ?? "none";
      if (!["provided", "estimated", "none"].includes(status) || start === null !== (end === null) || start === null !== (status === "none") || start !== null && (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > 86400)) fail("Source timings need paired finite bounds within 24 hours and a supplied timing status.");
      seen.add(s.id);
      lastEnd = s.end;
    }
    return segments;
  }
  function validateSourceImport(text, sourceImport, segments = null) {
    validateSourceSegments(text, segments);
    if (sourceImport == null) return null;
    if (typeof sourceImport !== "object" || Array.isArray(sourceImport) || sourceImport.schemaVersion !== 1 || !["original", "edited"].includes(sourceImport.textStatus)) fail("The original-file provenance has an unsupported shape.");
    if (Object.keys(sourceImport).some((key) => !["schemaVersion", "format", "fileName", "rawText", "textStatus", "cues", "timingStatus"].includes(key)) || sourceImport.timingStatus !== void 0 && sourceImport.timingStatus !== "edited") fail("The original-file provenance has unsupported fields.");
    const parsed = parseTextImport(sourceImport.rawText, sourceImport.fileName);
    if (sourceImport.timingStatus === "edited" && !parsed.segments) fail("A timing correction needs an original subtitle file.");
    const cues = Array.isArray(sourceImport.cues) ? sourceImport.cues.map((c) => c && { id: c.id, sourceStart: c.sourceStart, sourceEnd: c.sourceEnd, start: c.start, end: c.end }) : null;
    if (sourceImport.format !== parsed.sourceImport.format || !equal(cues, parsed.sourceImport.cues) || sourceImport.cues.some((c) => Object.keys(c).length !== 5)) fail("The original subtitle cue mapping does not match the retained file.");
    if (sourceImport.textStatus === "original") {
      if (text !== parsed.text) fail("The active passage differs from the retained original; mark it as edited before saving.");
      if (parsed.segments) {
        const timed = Array.isArray(segments) ? segments.map((s) => s && { id: s.id, start: s.start, end: s.end, startSeconds: s.startSeconds, endSeconds: s.endSeconds, timingStatus: s.timingStatus }) : null;
        const rangeOnly = (values) => Array.isArray(values) ? values.map((s) => ({ id: s.id, start: s.start, end: s.end })) : null;
        if (sourceImport.timingStatus === "edited" ? !equal(rangeOnly(timed), rangeOnly(parsed.segments)) : !equal(timed, parsed.segments)) fail("Subtitle ranges or timings do not match the retained original file; explicit timing corrections keep their original text ranges.");
      }
    } else if (segments?.length) fail("An edited transcript cannot inherit the original file\u2019s active cue timings.");
    return sourceImport;
  }
  function intakeDraft(parsed, displayed) {
    if (!parsed) return { text: checkSourceText(displayed), segments: null, sourceImport: null };
    if (displayed === textareaText(parsed.text)) return { text: parsed.text, segments: parsed.segments, sourceImport: parsed.sourceImport };
    return { text: checkSourceText(displayed), segments: null, sourceImport: parsed.sourceImport ? { ...parsed.sourceImport, textStatus: "edited" } : null };
  }

  // public/lexa-core.js
  var languages = LANGUAGES.map(([code, name]) => Object.freeze({ code, name }));
  var MAX_STATE_BYTES = 4 * 1024 * 1024;
  var own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function languageCode(value) {
    const key = String(value || "").trim().toLowerCase();
    return languages.find((x) => x.code.toLowerCase() === key || x.name.toLowerCase() === key)?.code || (key === "simplified chinese" ? "zh-CN" : null);
  }
  function safeSourceUrl(value) {
    if (typeof value !== "string" || !value || value.length > 2e3 || /[\s\x00-\x1f\x7f]/u.test(value)) return false;
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
    } catch {
      return false;
    }
  }
  function scriptOf(language, text = "") {
    const code = languageCode(language);
    if (code === "ar") return "ar";
    if (code === "zh-CN") return /\p{Script=Han}/u.test(text) ? "zh" : "latin";
    return "latin";
  }
  function termKey(s, script, language = "") {
    const key = script === "ar" ? s.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, "") : script === "zh" ? s : s.toLocaleLowerCase(languageCode(language) === "tr" ? "tr" : void 0);
    return ["__proto__", "prototype", "constructor"].includes(key) ? "term:" + key : key;
  }
  function validSpan(text, start, end) {
    const split = (i) => i > 0 && i < text.length && /[\uD800-\uDBFF]/.test(text[i - 1]) && /[\uDC00-\uDFFF]/.test(text[i]);
    return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end > start && end <= text.length && !split(start) && !split(end);
  }
  var wordSegmenters = /* @__PURE__ */ new Map();
  function wordSegmenter(code) {
    const key = code || "";
    if (!wordSegmenters.has(key)) {
      if (wordSegmenters.size >= 16) wordSegmenters.delete(wordSegmenters.keys().next().value);
      wordSegmenters.set(key, new Intl.Segmenter(code, { granularity: "word" }));
    }
    return wordSegmenters.get(key);
  }
  function segmentLine(raw, script, language = "", offset = 0) {
    const code = languageCode(language) || (script === "ar" ? "ar" : script === "zh" ? "zh" : void 0);
    const isWord = (s) => script === "ar" ? /\p{Script=Arabic}/u.test(s) : script === "zh" ? /\p{Script=Han}/u.test(s) : /\p{L}/u.test(s);
    let segs;
    if (typeof Intl.Segmenter === "function") segs = [...wordSegmenter(code).segment(raw)].map((x) => ({ s: x.segment, w: !!x.isWordLike && isWord(x.segment), start: offset + x.index, end: offset + x.index + x.segment.length }));
    else {
      segs = [];
      const re = script === "zh" ? /[\p{Script=Han}]|[^\p{Script=Han}]+/gu : /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*|[^\p{L}\p{M}]+/gu;
      for (const m of raw.matchAll(re)) segs.push({ s: m[0], w: isWord(m[0]), start: offset + m.index, end: offset + m.index + m[0].length });
    }
    return segs;
  }
  function analyzeSourceText(text, script, language = "") {
    const lines = [], freq = /* @__PURE__ */ new Map(), chars = /* @__PURE__ */ new Set(), distinct = /* @__PURE__ */ new Set();
    let total = 0, order = 0, lineCount = 0, gapRun = 0, started = false, hasBig = false, hasAux = false, offset = 0;
    const rawLines = text.split(/\r\n|\r|\n/), endings = [...text.matchAll(/\r\n|\r|\n/g)];
    rawLines.forEach((raw, ix) => {
      const start = offset, end = start + raw.length;
      offset = end + (endings[ix]?.[0].length || 0);
      if (!raw.trim()) {
        gapRun++;
        return;
      }
      if (started && gapRun) {
        lines.push({ type: "gap", n: gapRun });
        if (gapRun > 1) hasBig = true;
      }
      gapRun = 0;
      started = true;
      if (/^\[.*\]$/.test(raw.trim())) {
        lines.push({ type: "label", text: raw.trim().slice(1, -1), start, end });
        return;
      }
      const segs = segmentLine(raw, script, language, start), has = segs.some((x) => x.w), line = { type: has ? "line" : "aux", segs, raw, start, end };
      lines.push(line);
      if (!has) {
        hasAux = true;
        return;
      }
      lineCount++;
      const sig = [];
      for (const x of segs) {
        if (!x.w) continue;
        const key = termKey(x.s, script, language);
        let e = freq.get(key);
        if (!e) {
          e = { key, form: x.s, count: 0, first: order++, occurrences: [] };
          freq.set(key, e);
        }
        e.count++;
        total++;
        sig.push(key);
        e.occurrences.push({ id: "o_" + x.start + "_" + x.end, start: x.start, end: x.end, text: x.s, key });
        for (const ch of x.s) if (/\p{Script=Han}/u.test(ch)) chars.add(ch);
      }
      distinct.add(sig.join(""));
    });
    let block = [];
    const flush = () => {
      const terms2 = block.filter((l) => l.type === "line"), aux = block.filter((l) => l.type === "aux");
      if (terms2.length === 1 && aux.length) {
        terms2[0].help = aux.map((l) => l.raw);
        aux.forEach((l) => l.att = true);
      }
      block = [];
    };
    for (const l of lines) {
      if (l.type === "gap" || l.type === "label") flush();
      else block.push(l);
    }
    flush();
    const terms = [...freq.values()].sort((a, b) => b.count - a.count || a.first - b.first);
    let cum = 0, k50 = null, k80 = null;
    terms.forEach((t, i) => {
      t.rank = i + 1;
      cum += t.count;
      t.cum = cum / total;
      if (k50 === null && t.cum >= 0.5) k50 = i + 1;
      if (k80 === null && t.cum >= 0.8) k80 = i + 1;
    });
    return { lines, terms, byKey: freq, total, chars: chars.size, lineCount, distinct: distinct.size, hasBig, hasAux, once: terms.filter((t) => t.count === 1).length, k50, k80 };
  }
  function inspectSnapshot(input) {
    if (typeof input === "string") {
      if (new TextEncoder().encode(input).length > MAX_STATE_BYTES) throw Error("The import exceeds 4 MiB.");
      input = JSON.parse(input);
    }
    const state2 = input?.snapshot || input?.state || input;
    let nodes = 0;
    const walk = (x, depth = 0) => {
      if (depth > 24 || ++nodes > 2e5) throw Error("Import nesting or element count is too large.");
      if (typeof x === "number" && (!Number.isFinite(x) || Math.abs(x) > Number.MAX_SAFE_INTEGER)) throw Error("Invalid numeric import value.");
      if (x && typeof x === "object") for (const k of Object.keys(x)) {
        if (k.length > 1024 || ["__proto__", "prototype", "constructor"].includes(k)) throw Error("Unsafe import property.");
        walk(x[k], depth + 1);
      }
    };
    walk(state2);
    if (!state2 || state2.v !== 3 || !Array.isArray(state2.texts) || state2.texts.length > 100) throw Error("This import needs a supported Lexa v3 snapshot with at most 100 texts. The original has not been changed.");
    for (const t of state2.texts) if (!t || typeof t.id !== "string" || !t.id || t.id.length > 200 || typeof t.text !== "string" || t.text.length > 2e4 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(t.text)) throw Error("A text in the import is invalid or exceeds 20,000 UTF-16 units.");
    for (const t of state2.texts) validateSourceImport(t.text, t.sourceImport, t.segments);
    if (new TextEncoder().encode(JSON.stringify(state2)).length > MAX_STATE_BYTES) throw Error("The import exceeds 4 MiB.");
    return JSON.parse(JSON.stringify(state2));
  }
  function emptyState() {
    return { v: 3, texts: [], view: "library", sys: "en", seed8: 1, seed8b: 1, seed9: 1 };
  }
  function responseItems(result, requested, field) {
    const items = result?.items;
    if (!Array.isArray(items) || items.length !== requested.length) throw Error("The provider did not return every requested item.");
    const ids = new Set(requested.map((x) => x.id)), seen = /* @__PURE__ */ new Set(), mapped = /* @__PURE__ */ new Map();
    for (const item of items) {
      if (!item || !ids.has(item.id) || seen.has(item.id) || !own(item, field)) throw Error("The provider returned mismatched item identities.");
      seen.add(item.id);
      mapped.set(item.id, item[field]);
    }
    return mapped;
  }
  function mergeCanonical(current, sent, remote) {
    const out = JSON.parse(JSON.stringify(current)), lookup = new Map(remote.texts.map((t) => [t.id, t])), before = new Map(sent.texts.map((t) => [t.id, t]));
    out.texts = out.texts.map((t) => {
      const r = lookup.get(t.id), b = before.get(t.id);
      if (!r || !b) return t;
      for (const key of /* @__PURE__ */ new Set([...Object.keys(b), ...Object.keys(r)])) if (key === "_nabu" || JSON.stringify(t[key]) === JSON.stringify(b[key])) {
        if (own(r, key)) t[key] = JSON.parse(JSON.stringify(r[key]));
        else delete t[key];
      }
      return t;
    });
    for (const r of remote.texts) {
      if (r._nabu?.correction?.historicalDataPreserved !== true || r._nabu.correction.activePositionReset !== true) continue;
      if (out.positions && JSON.stringify(current.positions?.[r.id]) === JSON.stringify(sent.positions?.[r.id])) {
        if (own(remote.positions || {}, r.id)) out.positions[r.id] = JSON.parse(JSON.stringify(remote.positions[r.id]));
        else delete out.positions[r.id];
      }
    }
    return out;
  }
  function contextFor(text, stateOutputLanguage, range) {
    return { id: text.id, documentId: text._nabu?.documentId, revision: text._nabu?.revision, sourceHash: text._nabu?.sourceHash, sourceRef: text._nabu?.sourceRef ? { ...text._nabu.sourceRef } : null, sourceText: text.text, language: text.language, variety: text.variety ?? null, sourceUrl: text.sourceUrl || text.audio || null, sourceImport: text.sourceImport ? JSON.parse(JSON.stringify(text.sourceImport)) : null, segments: text.segments ? JSON.parse(JSON.stringify(text.segments)) : null, media: text.media ? JSON.parse(JSON.stringify(text.media)) : null, outputLanguage: stateOutputLanguage, start: range.start, end: range.end };
  }
  function sameSourceRef(a, b) {
    return a?.contentId === b?.contentId && a?.version === b?.version && a?.language === b?.language;
  }
  var sourceMetadata = (value) => value && typeof value === "object" ? Array.isArray(value) ? value.map(sourceMetadata) : Object.fromEntries(Object.keys(value).sort().map((key) => [key, sourceMetadata(value[key])])) : value;
  function sourceDigest(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(sourceMetadata(value))), padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64), view = new DataView(padded.buffer);
    padded.set(bytes);
    padded[bytes.length] = 128;
    view.setUint32(padded.length - 8, Math.floor(bytes.length / 536870912));
    view.setUint32(padded.length - 4, bytes.length * 8 >>> 0);
    const k = [1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298];
    const h = [1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225], w = new Uint32Array(64), rotr = (x, n) => x >>> n | x << 32 - n;
    for (let offset = 0; offset < padded.length; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i++) {
        const a2 = w[i - 15], b2 = w[i - 2];
        w[i] = w[i - 16] + (rotr(a2, 7) ^ rotr(a2, 18) ^ a2 >>> 3) + w[i - 7] + (rotr(b2, 17) ^ rotr(b2, 19) ^ b2 >>> 10) >>> 0;
      }
      let [a, b, c, d, e, f, g, z] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = z + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + (e & f ^ ~e & g) + k[i] + w[i] >>> 0, t2 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + (a & b ^ a & c ^ b & c) >>> 0;
        z = g;
        g = f;
        f = e;
        e = d + t1 >>> 0;
        d = c;
        c = b;
        b = a;
        a = t1 + t2 >>> 0;
      }
      [a, b, c, d, e, f, g, z].forEach((v, i) => h[i] = h[i] + v >>> 0);
    }
    return h.map((v) => v.toString(16).padStart(8, "0")).join("");
  }
  function positionContext(text) {
    return { text: text.text, language: text.language, variety: text.variety ?? null, sourceUrl: text.sourceUrl || text.audio || null, sourceImport: text.sourceImport ?? null, segments: text.segments ?? null, media: text.media ?? null };
  }
  function positionAnchor(text) {
    return { schemaVersion: 1, contextHash: sourceDigest(positionContext(text)), documentId: text._nabu?.documentId ?? null, sourceHash: text._nabu?.sourceHash ?? null, sourceRef: text._nabu?.sourceRef ? { ...text._nabu.sourceRef } : null };
  }
  function positionAnchorCurrent(anchor, text) {
    return !!text && anchor?.schemaVersion === 1 && anchor.contextHash === sourceDigest(positionContext(text)) && (anchor.documentId == null || anchor.documentId === text._nabu?.documentId) && (anchor.sourceHash == null || anchor.sourceHash === text._nabu?.sourceHash) && (anchor.sourceRef == null || sameSourceRef(anchor.sourceRef, text._nabu?.sourceRef));
  }
  function contextCurrent(ctx, text, outputLanguage) {
    return !!text && ctx.id === text.id && ctx.sourceText === text.text && ctx.language === text.language && ctx.variety === (text.variety ?? null) && ctx.sourceUrl === (text.sourceUrl || text.audio || null) && ["sourceImport", "segments", "media"].every((key) => JSON.stringify(sourceMetadata(ctx[key] ?? null)) === JSON.stringify(sourceMetadata(text[key] ?? null))) && ctx.outputLanguage === outputLanguage && ctx.documentId === text._nabu?.documentId && ctx.sourceHash === text._nabu?.sourceHash && sameSourceRef(ctx.sourceRef, text._nabu?.sourceRef);
  }

  // public/nabu-auth-contract.js
  function accountSession(value) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, "user") || typeof value.csrf !== "string" || (value.user === null ? value.csrf !== "" : !value.user || typeof value.user.id !== "string" || !value.user.id || value.user.id.length > 128 || !value.csrf))
      throw Object.assign(new Error("The account response could not be verified. Your current work was kept; check the connection and retry."), { code: "NABU_INVALID_SESSION", status: 503 });
    return value;
  }
  function accountInput(input, mode = "login") {
    const { handle, password } = input || {};
    if (typeof handle !== "string" || !/^[A-Za-z0-9_]{3,24}$/.test(handle)) throw new Error("Use a handle of 3\u201324 letters (A\u2013Z), numbers or underscores.");
    const length = typeof password === "string" ? Array.from(password).length : 0, min = mode === "login" ? 1 : 12;
    if (length < min || length > 128) throw new Error(mode === "login" ? "Enter your existing password (up to 128 characters)." : "Choose a password of at least 12 characters, up to 128.");
    const body = { handle, password };
    if (mode === "register") {
      const invite = input.invite ?? "";
      if (typeof invite !== "string" || Array.from(invite).length > 128) throw new Error("The invitation code must be at most 128 characters.");
      body.invite = invite;
    }
    if (mode === "recover") {
      const code = input.code;
      if (typeof code !== "string" || Array.from(code).length < 20 || Array.from(code).length > 128) throw new Error("Enter the recovery code saved for this account (20\u2013128 characters).");
      body.code = code;
    }
    return body;
  }

  // public/lexa-client.js
  var clone = (x) => JSON.parse(JSON.stringify(x));
  var canonical = (x) => JSON.stringify(x, (_key, value) => value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value);
  var userState = (value) => {
    const state2 = clone(value);
    for (const text of state2.texts) delete text._nabu;
    return canonical(state2);
  };
  var error = (message, status = 0, code = "LEXA_REQUEST_FAILED") => Object.assign(new Error(message), { status, code });
  var messages = { 401: "Sign in again to continue.", 403: "This action is no longer authorized. Refresh your connection.", 404: "This record is unavailable in this account.", 409: "This record changed. Export local edits and reload before continuing.", 413: "This content exceeds the server limit.", 422: "The submitted content is invalid. Your original is preserved.", 429: "The service limit was reached. Existing work can still be inspected or cancelled.", 503: "The service is unavailable. An accepted command may still have completed; retry the same command." };
  var LexaClient = class {
    constructor({ fetcher = (...args) => globalThis.fetch(...args), storage, uuid = () => globalThis.crypto.randomUUID(), onAccountChanged = () => {
    }, onStatus = () => {
    }, onCanonical = () => {
    } } = {}) {
      if (storage === void 0) {
        try {
          storage = globalThis.localStorage;
        } catch {
          const unavailable = () => {
            throw error("Browser storage is unavailable. Export current work.", 0, "LEXA_STORAGE");
          };
          storage = { getItem: unavailable, setItem: unavailable, removeItem: unavailable };
        }
      }
      Object.assign(this, { fetcher, storage, uuid, onAccountChanged, onStatus, onCanonical });
      this.session = { user: null, csrf: "" };
      this.epoch = 0;
      this.sessionCheck = 0;
      this.revision = 0;
      this.running = null;
      this.desired = null;
      this.paused = false;
      this.controllers = /* @__PURE__ */ new Set();
    }
    key(suffix) {
      if (!this.session.user?.id) throw error("Sign in to synchronize.", 401);
      return "nabu-lexa:account:" + this.session.user.id + ":" + suffix;
    }
    accountInput(input, mode) {
      return accountInput(input, mode);
    }
    stateResult(value, pending = null) {
      const invalid = () => {
        throw error("The server returned an invalid state receipt. Your draft and pending command were kept; retry the same command.", 503, "LEXA_INVALID_RECEIPT");
      };
      if (!value || value.schemaVersion !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0) invalid();
      let checked;
      try {
        checked = inspectSnapshot(value.state);
      } catch {
        invalid();
      }
      if (new Set(checked.texts.map((t) => t.id)).size !== checked.texts.length) invalid();
      if (pending) {
        if (value.revision !== pending.expectedRevision + 1 || checked.texts.length !== pending.state.texts.length) invalid();
        const expected = clone(pending.state), received = clone(checked);
        for (let i = 0; i < expected.texts.length; i++) {
          const t = expected.texts[i], remote = received.texts[i];
          if (remote.id !== t.id || remote.text !== t.text) invalid();
          const correction = remote._nabu?.correction;
          if (correction?.historicalDataPreserved === true && correction?.activeSourceBoundDataReset === true) {
            for (const field of ["gloss", "status", "lines", "notes", "lt", "qa", "gl", "ll", "tl", "lexicalFacts"]) if (Object.hasOwn(t, field)) t[field] = {};
          }
          if (correction?.historicalDataPreserved === true && correction?.activePositionReset === true && expected.positions && typeof expected.positions === "object") delete expected.positions[t.id];
          delete t._nabu;
          delete remote._nabu;
        }
        if (canonical(expected) !== canonical(received)) invalid();
      }
      return { ...value, state: checked };
    }
    persist(key, value) {
      try {
        this.storage.setItem(key, JSON.stringify(value));
      } catch {
        throw error("Browser storage is full or unavailable. Export your work before continuing.", 0, "LEXA_STORAGE");
      }
    }
    read(key) {
      try {
        return JSON.parse(this.storage.getItem(key) || "null");
      } catch {
        throw error("A saved pending command could not be read. Export the browser data before resetting it.", 0, "LEXA_STORAGE");
      }
    }
    setSession(value) {
      const changed = value.user?.id !== this.session.user?.id || value.csrf !== this.session.csrf;
      if (changed) {
        const prior = this.session;
        this.epoch++;
        for (const c of this.controllers) c.abort();
        this.controllers.clear();
        this.desired = null;
        this.running = null;
        this.paused = false;
        this.session = value;
        this.onAccountChanged(value, prior);
      } else this.session = value;
    }
    async refreshSession() {
      const sequence = ++this.sessionCheck, epoch = this.epoch;
      const res = await this.fetcher("/api/session", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw error("The account could not be checked.", res.status);
      const value = accountSession(await res.json());
      if (sequence === this.sessionCheck && epoch === this.epoch) this.setSession(value);
      return this.session;
    }
    async confirm(expected, epoch) {
      if (epoch !== this.epoch) throw error("Your account changed. The old result was discarded.", 409, "LEXA_STALE");
      const res = await this.fetcher("/api/session", { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) throw error("The account could not be checked.", res.status);
      const actual = accountSession(await res.json());
      if (epoch !== this.epoch) throw error("Your account changed.", 409, "LEXA_STALE");
      if (actual.user?.id !== expected.user.id || actual.csrf !== expected.csrf) {
        this.setSession(actual);
        throw error("Your account changed. The old result was discarded.", 409, "LEXA_STALE");
      }
    }
    async request(path, { method = "GET", body, guard } = {}) {
      if (!/^\/api\/(lexa|circuit|research)(?:\/|\?|$)/.test(path) || path.includes("..")) throw error("Invalid request route.", 422);
      if (!this.session.user?.id || !this.session.csrf) throw error("Sign in to use the connected service.", 401);
      const expected = clone(this.session), epoch = this.epoch;
      await this.confirm(expected, epoch);
      if (guard) guard();
      const controller = new AbortController();
      this.controllers.add(controller);
      try {
        const res = await this.fetcher(path, { method, signal: controller.signal, credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json", "X-Nabu-Account": expected.user.id, ...method !== "GET" ? { "X-CSRF-Token": expected.csrf } : {}, ...body !== void 0 ? { "Content-Type": "application/json" } : {} }, ...body !== void 0 ? { body: JSON.stringify(body) } : {} });
        let data;
        try {
          data = await res.json();
        } catch {
          throw error("The response could not be read. Retry the same command.", 503);
        }
        await this.confirm(expected, epoch);
        if (guard) guard();
        if (!res.ok) throw error(messages[res.status] || "The action could not be completed.", res.status);
        return data;
      } finally {
        this.controllers.delete(controller);
      }
    }
    async command(path, body, method = "POST", validate = null, guard = null) {
      const epoch = this.epoch, key = this.key("commands"), pending = this.read(key) || {}, logical = method + " " + path + " " + JSON.stringify(body);
      let saved = pending[logical];
      if (!saved) {
        if (Object.keys(pending).length >= 64) throw error("Too many unresolved commands. Reconcile existing work first.", 429);
        saved = { ...clone(body), requestId: body.requestId || this.uuid() };
        pending[logical] = saved;
        this.persist(key, pending);
      }
      let result;
      try {
        result = await this.request(path, { method, body: saved, guard });
        if (validate) result = validate(result);
      } catch (e) {
        if (epoch === this.epoch && e.status >= 400 && e.status < 500) {
          const now2 = this.read(key) || {};
          delete now2[logical];
          this.persist(key, now2);
        }
        throw e;
      }
      if (epoch !== this.epoch) throw error("Your account changed.", 409, "LEXA_STALE");
      const now = this.read(key) || {};
      delete now[logical];
      this.persist(key, now);
      return result;
    }
    reconcileReceipt(path, body, method = "POST") {
      const key = this.key("commands"), pending = this.read(key) || {};
      delete pending[method + " " + path + " " + JSON.stringify(body)];
      this.persist(key, pending);
    }
    async load() {
      const result = this.stateResult(await this.request("/api/lexa/state"));
      this.revision = result.revision;
      return result;
    }
    async importSnapshot(snapshot) {
      const key = this.key("pending-import"), epoch = this.epoch, checked = inspectSnapshot(snapshot);
      let pending = this.read(key);
      if (pending && JSON.stringify(pending.snapshot) !== JSON.stringify(checked)) throw error("A previous import needs reconciliation. Retry that import before choosing another.", 409);
      if (!pending) {
        pending = { requestId: this.uuid(), expectedRevision: this.revision, snapshot: checked, confirmImport: true };
        this.persist(key, pending);
      }
      let result;
      try {
        result = await this.command("/api/lexa/import", pending, "POST", (value) => {
          const result2 = this.stateResult(value), receipt = result2.importReceipt;
          if (!receipt || typeof receipt.id !== "string" || !Array.isArray(receipt.mapping) || receipt.mapping.length !== checked.texts.length || typeof result2.alreadyImported !== "boolean") throw error("The import receipt could not be verified. Your original and pending import were kept.", 503, "LEXA_INVALID_RECEIPT");
          return result2;
        });
      } catch (e) {
        if (epoch === this.epoch && [400, 404, 409, 413, 422].includes(e.status)) {
          this.persist(this.key("rejected-import"), { pending, error: e.message });
          this.storage.removeItem(key);
        }
        throw e;
      }
      if (epoch !== this.epoch) throw error("Your account changed.", 409, "LEXA_STALE");
      this.revision = result.revision;
      this.storage.removeItem(key);
      return result;
    }
    saveSnapshot(state2) {
      if (!this.session.user) return Promise.reject(error("Sign in to synchronize.", 401));
      this.desired = inspectSnapshot(state2);
      this.persist(this.key("draft"), this.desired);
      if (this.paused) return Promise.reject(error("Synchronization is paused. Export local edits and reload, or retry the pending command.", 409));
      if (this.running) return this.running;
      return this.pump();
    }
    async pump() {
      const epoch = this.epoch, key = this.key("pending-state"), draftKey = this.key("draft");
      const run = async () => {
        let acknowledged = false;
        while (epoch === this.epoch) {
          let pending = this.read(key);
          if (pending && !this.desired) {
            const draft = this.read(draftKey);
            if (draft) {
              const checked = inspectSnapshot(draft);
              if (userState(checked) !== userState(pending.state)) this.desired = checked;
            }
          }
          if (!pending) {
            if (!this.desired) break;
            pending = { requestId: this.uuid(), expectedRevision: this.revision, state: clone(this.desired) };
            this.persist(key, pending);
            this.desired = null;
          }
          this.onStatus("saving");
          const result = this.stateResult(await this.request("/api/lexa/state", { method: "POST", body: pending }), pending);
          if (epoch !== this.epoch) throw error("Your account changed.", 409, "LEXA_STALE");
          if (result.revision < this.revision) throw error("The original save was accepted, but this account has newer changes. Export your local draft and reload the account before continuing.", 409, "LEXA_REVISION_ADVANCED");
          if (this.desired) this.desired = mergeCanonical(this.desired, pending.state, result.state);
          this.persist(draftKey, this.desired || result.state);
          this.onCanonical(result, pending.state);
          this.revision = result.revision;
          if (this.desired) {
            this.persist(key, { requestId: this.uuid(), expectedRevision: this.revision, state: clone(this.desired) });
            this.desired = null;
          } else this.storage.removeItem(key);
          acknowledged = true;
        }
        if (acknowledged && epoch === this.epoch) this.onStatus("saved");
        return this.revision;
      };
      const promise = run().catch((e) => {
        if (epoch === this.epoch) {
          this.paused = true;
          this.onStatus(e.message);
        }
        throw e;
      }).finally(() => {
        if (epoch === this.epoch) this.running = null;
      });
      this.running = promise;
      return promise;
    }
    retry() {
      this.paused = false;
      return this.running || this.pump();
    }
    async discardAndReload() {
      if (this.running) throw error("Wait for the pending save to finish before reloading.", 409);
      const key = this.key("pending-state");
      this.persist(this.key("recovery"), { pending: this.read(key), draft: this.read(this.key("draft")) });
      this.storage.removeItem(key);
      this.desired = null;
      this.paused = false;
      return this.load();
    }
    hasPending() {
      return !!this.running || !!this.desired || !!this.read(this.key("pending-state"));
    }
  };

  // public/lexa-examples.json
  var lexa_examples_default = {
    version: 1,
    lexicon: {
      "ar.k-l-m.candidate": {
        l: "",
        d: []
      },
      "en.look-up": {
        l: "look up",
        d: []
      },
      "en.bank.forms": {
        l: "bank",
        d: [
          {
            k: "plural",
            v: "banks"
          }
        ]
      }
    },
    entries: [
      {
        id: "ar-speech",
        language: "ar",
        title: "\u0641\u0643\u0644\u0645\u062A\u0644\u0643\u064A\u0627\u0647\u0645",
        frame: "\u0641\u0643\u0644\u0645\u062A\u0644\u0643\u064A\u0627\u0647\u0645",
        focus: [
          "\u0641\u0643\u0644\u0645\u062A\u0644\u0643\u064A\u0627\u0647\u0645"
        ],
        lexical: "ar.k-l-m.candidate",
        meaning: "So I spoke to them for you",
        reason: "One written expression brings together the action and its participants.",
        units: [
          {
            id: "connector",
            text: "\u0641",
            label: "So / then",
            detail: "The surrounding discourse determines the relation."
          },
          {
            id: "stem",
            text: "\u0643\u0644\u0645",
            label: "Speech / addressing",
            detail: "One candidate is Form II. The spelling leaves vowels and gemination unresolved."
          },
          {
            id: "person",
            text: "\u062A",
            label: "Who spoke?",
            detail: "One reading has the speaker doing the talking. Another has the person addressed doing it. Dialect, vocalization or dialogue can distinguish them."
          },
          {
            id: "beneficiary",
            text: "\u0644\u0643",
            label: "For / to you",
            detail: "The relation and the addressee\u2019s features depend on the context."
          },
          {
            id: "object",
            text: "\u064A\u0627\u0647\u0645",
            label: "Them",
            detail: "This proposed dialectal object grouping needs review. The spelling alone does not establish a separate vocative."
          }
        ],
        rootAndPattern: {
          root: [
            "\u0643",
            "\u0644",
            "\u0645"
          ],
          pattern: "\u0641\u064E\u0639\u064E\u0651\u0644\u064E",
          status: "candidate",
          spansOverlapStem: true
        },
        mnemonic: "Speech can help you remember this candidate root. The words \u0643\u064E\u0644\u0627\u0645 (speech) and \u0643\u064E\u0644\u0650\u0645\u0629 (word) have different meanings despite their shared consonants.",
        alignment: [
          {
            language: "en",
            text: "So",
            unitIds: [
              "connector"
            ]
          },
          {
            language: "en",
            text: "I spoke",
            unitIds: [
              "stem",
              "person"
            ]
          },
          {
            language: "en",
            text: "to them",
            unitIds: [
              "stem",
              "object"
            ]
          },
          {
            language: "en",
            text: "for you",
            unitIds: [
              "beneficiary"
            ]
          }
        ],
        uncertainty: [
          "One possible reading. Dialect, person, vocalization and attachment need context."
        ],
        alternatives: [
          {
            unit: "person",
            reading: "I spoke",
            condition: "The suffix refers back to the speaker."
          },
          {
            unit: "person",
            reading: "You spoke",
            condition: "The suffix refers to the addressee in this variety and dialogue."
          }
        ]
      },
      {
        id: "en-look-up",
        language: "en",
        title: "Look a word up",
        frame: "She looked the word up.",
        focus: [
          "looked",
          "up",
          "looked the word up"
        ],
        lexical: "en.look-up",
        meaning: "searched for the word in a reference",
        reason: "The verb looked and the particle up work together across the words the word.",
        units: [
          {
            id: "verb",
            text: "looked",
            label: "Verb",
            detail: "The past-tense verb combines with up here."
          },
          {
            id: "object",
            text: "the word",
            label: "Object",
            detail: "This tells us what she searched for."
          },
          {
            id: "particle",
            text: "up",
            label: "Particle",
            detail: "The particle completes look up."
          }
        ],
        alignment: [
          {
            language: "en",
            text: "searched for",
            unitIds: [
              "verb",
              "particle"
            ]
          },
          {
            language: "en",
            text: "the word",
            unitIds: [
              "object"
            ]
          }
        ],
        uncertainty: []
      },
      {
        id: "en-bank-shore",
        language: "en",
        title: "Two uses of bank",
        frame: "the river bank",
        focus: [
          "bank"
        ],
        lexical: "en.bank.forms",
        meaning: "land beside the river",
        reason: "River identifies the land alongside the water.",
        units: [
          {
            id: "noun",
            text: "bank",
            label: "Noun",
            detail: "River identifies the land alongside the water."
          }
        ],
        uncertainty: []
      },
      {
        id: "en-bank-finance",
        language: "en",
        title: "Two uses of bank",
        frame: "the bank opened",
        focus: [
          "bank"
        ],
        lexical: "en.bank.forms",
        meaning: "financial institution",
        reason: "In this passage, opened refers to an institution opening for business.",
        units: [
          {
            id: "noun",
            text: "bank",
            label: "Noun",
            detail: "In this passage, opened refers to an institution opening for business."
          }
        ],
        uncertainty: []
      },
      {
        id: "es-phrase",
        language: "es",
        title: "tomo el pelo",
        frame: "Tomo el pelo a mi hermano.",
        focus: [
          "pelo",
          "el pelo",
          "Tomo el pelo a mi hermano.",
          "Tomo"
        ],
        meaning: "tease or pull someone's leg",
        reason: "Tomo and el pelo have an idiomatic reading together.",
        units: [
          {
            id: "construction",
            text: "Tomo el pelo a mi hermano.",
            label: "Construction",
            detail: "Tomo and el pelo have an idiomatic reading together."
          }
        ],
        uncertainty: []
      },
      {
        id: "fr-phrase",
        language: "fr",
        title: "ne \u2026 pas",
        frame: "Je ne viens pas.",
        focus: [
          "pas",
          "ne",
          "Je ne viens pas."
        ],
        meaning: "I am not coming",
        reason: "Ne and pas mark the negative across the verb.",
        units: [
          {
            id: "construction",
            text: "Je ne viens pas.",
            label: "Construction",
            detail: "Ne and pas mark the negative across the verb."
          }
        ],
        uncertainty: []
      },
      {
        id: "de-phrase",
        language: "de",
        title: "aufstehen",
        frame: "Ich stehe fr\xFCh auf.",
        focus: [
          "auf",
          "stehe",
          "Ich stehe fr\xFCh auf."
        ],
        meaning: "I get up early",
        reason: "Auf belongs to the separable verb stehe \u2026 auf.",
        units: [
          {
            id: "construction",
            text: "Ich stehe fr\xFCh auf.",
            label: "Construction",
            detail: "Auf belongs to the separable verb stehe \u2026 auf."
          }
        ],
        uncertainty: []
      },
      {
        id: "it-phrase",
        language: "it",
        title: "avere bisogno di",
        frame: "Ho bisogno di tempo.",
        focus: [
          "bisogno",
          "Ho",
          "Ho bisogno di tempo."
        ],
        meaning: "I need time",
        reason: "Ho and bisogno di express a need together.",
        units: [
          {
            id: "construction",
            text: "Ho bisogno di tempo.",
            label: "Construction",
            detail: "Ho and bisogno di express a need together."
          }
        ],
        uncertainty: []
      },
      {
        id: "pt-phrase",
        language: "pt",
        title: "ter saudades de",
        frame: "Tenho saudades de casa.",
        focus: [
          "saudades",
          "Tenho",
          "Tenho saudades de casa."
        ],
        meaning: "I miss home",
        reason: "Tenho, saudades and de together express what the speaker misses.",
        units: [
          {
            id: "construction",
            text: "Tenho saudades de casa.",
            label: "Construction",
            detail: "Tenho, saudades and de together express what the speaker misses."
          }
        ],
        uncertainty: []
      },
      {
        id: "tr-phrase",
        language: "tr",
        title: "yard\u0131m etmek",
        frame: "Yard\u0131m etmek istiyorum.",
        focus: [
          "etmek",
          "Yard\u0131m",
          "Yard\u0131m etmek istiyorum."
        ],
        meaning: "I want to help",
        reason: "Yard\u0131m and etmek work together as a verb.",
        units: [
          {
            id: "construction",
            text: "Yard\u0131m etmek istiyorum.",
            label: "Construction",
            detail: "Yard\u0131m and etmek work together as a verb."
          }
        ],
        uncertainty: []
      },
      {
        id: "ru-phrase",
        language: "ru",
        title: "\u041C\u043D\u0435 \u0445\u043E\u043B\u043E\u0434\u043D\u043E",
        frame: "\u041C\u043D\u0435 \u0445\u043E\u043B\u043E\u0434\u043D\u043E.",
        focus: [
          "\u0445\u043E\u043B\u043E\u0434\u043D\u043E",
          "\u041C\u043D\u0435",
          "\u041C\u043D\u0435 \u0445\u043E\u043B\u043E\u0434\u043D\u043E."
        ],
        meaning: "I feel cold",
        reason: "\u041C\u043D\u0435 identifies the person who experiences the cold.",
        units: [
          {
            id: "construction",
            text: "\u041C\u043D\u0435 \u0445\u043E\u043B\u043E\u0434\u043D\u043E.",
            label: "Construction",
            detail: "\u041C\u043D\u0435 identifies the person who experiences the cold."
          }
        ],
        uncertainty: []
      },
      {
        id: "ja-phrase",
        language: "ja",
        title: "\u96E8\u304C\u964D\u308B",
        frame: "\u96E8\u304C\u964D\u308B\u3002",
        focus: [
          "\u96E8",
          "\u964D\u308B",
          "\u96E8\u304C\u964D\u308B\u3002",
          "\u304C"
        ],
        meaning: "It rains",
        reason: "\u96E8 names the rain and \u964D\u308B describes it falling.",
        units: [
          {
            id: "construction",
            text: "\u96E8\u304C\u964D\u308B\u3002",
            label: "Construction",
            detail: "\u96E8 names the rain and \u964D\u308B describes it falling."
          }
        ],
        uncertainty: []
      },
      {
        id: "ko-phrase",
        language: "ko",
        title: "\uBE44\uAC00 \uC640\uC694",
        frame: "\uBE44\uAC00 \uC640\uC694.",
        focus: [
          "\uC640\uC694",
          "\uBE44\uAC00",
          "\uBE44\uAC00 \uC640\uC694."
        ],
        meaning: "It is raining",
        reason: "\uBE44\uAC00 names the rain and \uC640\uC694 describes its coming.",
        units: [
          {
            id: "construction",
            text: "\uBE44\uAC00 \uC640\uC694.",
            label: "Construction",
            detail: "\uBE44\uAC00 names the rain and \uC640\uC694 describes its coming."
          }
        ],
        uncertainty: []
      },
      {
        id: "zh-CN-phrase",
        language: "zh-CN",
        title: "\u4E0B\u96E8\u4E86",
        frame: "\u4E0B\u96E8\u4E86\u3002",
        focus: [
          "\u4E0B\u96E8",
          "\u4E86",
          "\u4E0B\u96E8\u4E86\u3002",
          "\u4E0B",
          "\u96E8"
        ],
        meaning: "It has started raining",
        reason: "\u4E0B\u96E8 expresses raining and \u4E86 can signal the change here.",
        units: [
          {
            id: "construction",
            text: "\u4E0B\u96E8\u4E86\u3002",
            label: "Construction",
            detail: "\u4E0B\u96E8 expresses raining and \u4E86 can signal the change here."
          }
        ],
        uncertainty: []
      }
    ]
  };

  // public/lexa-examples.js
  var bySelection = /* @__PURE__ */ new Map();
  for (const entry of lexa_examples_default.entries) {
    for (const word of /* @__PURE__ */ new Set([entry.frame, ...entry.focus])) {
      const key = entry.language + "|" + word;
      if (!bySelection.has(key)) bySelection.set(key, []);
      bySelection.get(key).push({ entry, offset: entry.frame.indexOf(word) });
    }
  }
  function exampleFor(source, range) {
    if (!range || !validSpan(source.text, range.start, range.end)) return null;
    const key = languageCode(source.language) + "|" + source.text.slice(range.start, range.end);
    for (const { entry, offset } of bySelection.get(key) || []) {
      const start = range.start - offset;
      if (start < 0 || !source.text.startsWith(entry.frame, start)) continue;
      if (entry.language === "en") {
        const word = /[\p{L}\p{N}\p{M}]/u;
        const before = source.text.slice(0, start).match(/.$/u)?.[0] ?? "";
        const after = String.fromCodePoint(source.text.codePointAt(start + entry.frame.length) ?? 0);
        if (word.test(before) && word.test(entry.frame[0]) || word.test(after) && word.test(entry.frame.at(-1))) continue;
      }
      return { entry, start };
    }
    return null;
  }
  function offlineStructure(source, range) {
    const match = exampleFor(source, range);
    const entry = match?.entry, start = match?.start ?? range.start;
    const selection = { start: range.start, end: range.end, text: source.text.slice(range.start, range.end), offsetUnit: "utf16" };
    const frame = entry?.frame ?? selection.text;
    let cursor = 0;
    const units = entry ? entry.units.map((unit) => {
      const offset = frame.indexOf(unit.text, cursor);
      cursor = offset + unit.text.length;
      return { ...unit, start: start + offset, end: start + cursor };
    }) : [{ ...selection, id: "selection", label: "Selected expression", detail: "No morphological segmentation has been verified for this expression." }];
    return {
      schemaVersion: 1,
      language: languageCode(source.language),
      variety: source.variety ?? null,
      selection,
      scope: { start, end: start + frame.length, text: frame, reason: entry?.reason ?? null },
      units,
      artifactId: entry?.id ?? null,
      catalogVersion: lexa_examples_default.version,
      status: entry ? "authored-hypothesis" : "surface-only",
      outputLanguage: "en",
      lexicalId: entry?.lexical ?? null,
      lexical: lexa_examples_default.lexicon[entry?.lexical] ?? null,
      meaning: entry?.meaning ?? null,
      mnemonic: entry?.mnemonic ?? null,
      alignment: entry?.alignment ?? [],
      rootAndPattern: entry?.rootAndPattern ?? null,
      interpretation: entry ? "One possible reading: \u201C" + entry.meaning + ".\u201D" : null,
      alternatives: entry?.alternatives ?? [],
      uncertainty: entry?.uncertainty ?? ["The analysis of this occurrence is open."],
      reviewStatus: "unreviewed",
      learningEvidenceCreated: false,
      providerCalls: 0
    };
  }
  function exampleCard(source, range, output) {
    if (output !== "en") return null;
    const found = exampleFor(source, range);
    if (!found) return null;
    const { entry } = found;
    return {
      ...lexa_examples_default.lexicon[entry.lexical],
      v: 10,
      m: entry.meaning,
      c: entry.reason,
      _example: entry.id,
      lexicalId: entry.lexical,
      explanationLanguage: "en"
    };
  }
  var examples = lexa_examples_default.entries;

  // public/lexa-structure-view.js
  var esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function lexamaMarkup(view) {
    const model = view.lexama;
    if (!model) return "";
    return '<div class="lexama-meta"><span class="lexama-badge">LEXAMA 0.3</span><span>Local analysis \xB7 no provider calls</span></div>' + (view.language === "ar" ? '<div class="lexama-profiles" aria-label="Arabic analysis profile">' + [["msa", "Standard Arabic"], ["levantine", "Levantine \xB7 experimental"]].map(([code, label]) => '<button class="btn" data-nabu="lexama-profile" data-profile="' + code + '" aria-pressed="' + (model.profile === code) + '">' + label + "</button>").join("") + "</div>" : "") + '<p class="lexama-caption">' + (model.dictionaryOnly ? "Dictionary lookup \xB7 " + model.senses.length + " sense candidate" : model.candidates.length + " compatible reading") + (model.candidates.length === 1 ? "" : "s") + (model.candidates.length > 1 ? " \xB7 choose one to inspect" : "") + '</p><div class="lexama-candidates ' + (model.candidates.length === 1 ? "lexama-single" : "") + '">' + model.candidates.map((c) => '<button data-nabu="lexama-choice" data-choice="' + c.index + '" aria-pressed="' + (model.choice === c.index) + '"><b dir="auto">' + esc(c.lemma) + "</b><span>" + esc(c.label) + "</span>" + (c.contextScore ? "<small>" + c.contextScore + " context clue" + (c.contextScore === 1 ? "" : "s") + " \xB7 provisional</small>" : "") + "</button>").join("") + "</div>";
  }
  function evidenceLink(url, label) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:" && ["en.wiktionary.org", "creativecommons.org"].includes(parsed.hostname)) return '<a href="' + esc(parsed.href) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + "</a>";
    } catch {
    }
    return "";
  }
  function sensesMarkup(view) {
    const model = view.lexama;
    if (!model) return "";
    if (!model.dictionaryOnly && !model.candidates.length) return '<p class="lexama-caption">No analysis in this profile for this selection. The original source is preserved.</p>';
    if (!model.dictionaryOnly && model.choice === null) return '<p class="lexama-caption">Multiple analyses remain open. Selecting one explores a possibility.</p>';
    if (!model.senses.length) return '<p class="lexama-caption">No dictionary match for this selection or analysis. No meaning has been invented.</p>';
    const card = (s) => "<article><strong>" + esc(s.gloss || s.id) + "</strong>" + (s.definition !== s.gloss ? "<p>" + esc(s.definition) + "</p>" : "") + '<p class="lexama-caption"><span dir="auto">' + esc((s.canonicalForms ?? [s.lemma]).join(" \xB7 ")) + "</span> \xB7 " + esc(s.pos) + " \xB7 " + esc(s.variety) + (s.language === "ar" ? " \xB7 variety unspecified" : s.language === "zh" ? " \xB7 inspect source for Chinese variety" : "") + (s.tags?.length ? " \xB7 " + esc(s.tags.join(", ")) : "") + "</p>" + (s.contextMatches.length ? '<p class="lexama-clues">Context clues: <span dir="auto">' + esc(s.contextMatches.join(" \xB7 ")) + "</span></p>" : "") + "<details><summary>Source & evidence</summary>" + s.examples.map((e) => '<blockquote dir="auto">' + esc(e.text) + "</blockquote><small>" + esc(e.kind) + " \xB7 " + esc(e.reference) + "</small>").join("") + (s.via?.length ? "<p>Source spelling link: " + s.via.map((v) => evidenceLink(v.sourceUrl, v.from + " \u2192 " + v.target)).join(" \xB7 ") + "</p>" : "") + "<p>" + esc(s.source.title) + " \xB7 " + esc(s.source.license) + "</p><p>" + [evidenceLink(s.sourceUrl, "Dictionary entry"), evidenceLink(s.historyUrl, "Contributors"), evidenceLink(s.source.licenseUrl, "License")].filter(Boolean).join(" \xB7 ") + "</p><p>Review: " + esc(s.reviewStatus) + "</p><small>Sense ID: " + esc(s.id) + "<br>Snapshot: " + esc(s.source.version) + "</small></details></article>";
    return '<section class="lexama-senses"><h3>Meaning & evidence</h3><p class="lexama-caption">English glosses \xB7 possible meanings, not a selected interpretation</p>' + model.senses.slice(0, 8).map(card).join("") + (model.senses.length > 8 ? "<details><summary>Show " + (model.senses.length - 8) + " more senses</summary>" + model.senses.slice(8).map(card).join("") + "</details>" : "") + "<small>Dictionary evidence is separate from morphological analysis and learner knowledge. Doha Dictionary is not connected.</small></section>";
  }
  function rootMarkup(view) {
    const root = view.rootAndPattern;
    if (!view.lexama || !root) return "";
    const scope = view.scope ?? view.selection;
    let at = scope.start, parts = "";
    for (const span2 of root.radicalSpans ?? []) {
      parts += esc(scope.text.slice(at - scope.start, span2.start - scope.start)) + "<mark>" + esc(span2.text) + "</mark>";
      at = span2.end;
    }
    parts += esc(scope.text.slice(at - scope.start));
    return '<div class="lexama-root"><div><small>Root & pattern \xB7 candidate</small><p dir="rtl">' + esc(root.root.join(" \xB7 ")) + " <span>" + esc(root.pattern || "") + '</span></p></div><div dir="rtl" aria-label="Root letters in the original word">' + parts + "</div></div>";
  }
  function checkStructure(value, source, range) {
    const fail2 = () => {
      throw Error("This structure view does not match the selected source. Select the expression again.");
    };
    const binding = value?.binding, expected = source._nabu, scope = value?.scope ?? value?.selection;
    if (value?.schemaVersion !== 1 || !binding || !expected || binding.documentId !== expected.documentId || binding.revision !== expected.revision || binding.sourceHash !== expected.sourceHash || binding.sourceRef && !sameSourceRef(binding.sourceRef, expected.sourceRef) || value.selection?.start !== range.start || value.selection?.end !== range.end || value.selection.text !== source.text.slice(range.start, range.end) || !scope || !validSpan(source.text, scope.start, scope.end) || scope.start > range.start || scope.end < range.end || scope.text !== source.text.slice(scope.start, scope.end) || !Array.isArray(value.units) || !value.units.length || value.units.length > 32 || value.learningEvidenceCreated !== false) fail2();
    let cursor = scope.start;
    const ids = /* @__PURE__ */ new Set();
    for (const unit of value.units) {
      if (!unit || typeof unit.id !== "string" || ids.has(unit.id) || unit.start < cursor || !validSpan(source.text, unit.start, unit.end) || unit.end > scope.end || unit.text !== source.text.slice(unit.start, unit.end)) fail2();
      ids.add(unit.id);
      cursor = unit.end;
    }
    if ((value.alignment ?? []).some((a) => !Array.isArray(a.unitIds) || a.unitIds.some((id) => !ids.has(id)))) fail2();
    if (value.lexama) {
      const model = value.lexama;
      if (value.language === "ar" && !["msa", "levantine"].includes(model.profile) || value.language !== "ar" && model.profile !== null || !Array.isArray(model.candidates) || model.candidates.length > 32 || model.choice !== null && (!Number.isInteger(model.choice) || model.choice < 0 || model.choice >= model.candidates.length) || model.candidates.some((c, i) => c.index !== i || typeof c.id !== "string") || !Array.isArray(model.senses)) fail2();
      let radicalCursor = scope.start;
      for (const span2 of value.rootAndPattern?.radicalSpans ?? []) {
        if (!validSpan(source.text, span2.start, span2.end) || span2.start < radicalCursor || span2.end > scope.end || span2.text !== source.text.slice(span2.start, span2.end)) fail2();
        radicalCursor = span2.end;
      }
    }
    return value;
  }
  function structureMarkup(view, active) {
    const selected = view.units.find((u) => u.id === active) || view.units.find((u) => u.start === view.selection.start && u.end === view.selection.end) || view.units[0];
    const root = view.rootAndPattern, scope = view.scope ?? view.selection;
    const alternatives = (view.alternatives ?? []).filter((a) => a.unit === selected.id);
    const wider = scope.start !== view.selection.start || scope.end !== view.selection.end;
    return '<div class="nabu-structure">' + lexamaMarkup(view) + '<p class="nabu-structure-source" dir="auto">' + esc(view.selection.text) + "</p>" + rootMarkup(view) + (wider ? '<p class="nabu-scope"><b>Read together</b> <span dir="auto">' + esc(scope.text) + "</span><br>" + esc(scope.reason) + "</p>" : "") + '<div class="nabu-structure-pieces" dir="' + (view.language === "ar" ? "rtl" : "auto") + '" role="group" aria-label="Pieces of the selected expression">' + view.units.map((u) => '<button class="nabu-piece" data-nabu="structure-unit" data-unit="' + esc(u.id) + '" aria-pressed="' + (selected.id === u.id) + '"><strong dir="auto">' + esc(u.text) + '</strong><span dir="auto">' + esc(u.label) + "</span></button>").join("") + '</div><div class="nabu-structure-detail" aria-live="polite"><h3>' + esc(selected.label) + "</h3><p>" + esc(selected.detail) + "</p>" + (root && selected.id === "stem" ? '<p>Root <b dir="rtl">' + esc(root.root.join(" \xB7 ")) + '</b> \xB7 Candidate pattern <b dir="rtl">' + esc(root.pattern) + "</b></p><p>The root and pattern work together inside the stem.</p>" + (view.mnemonic ? "<details><summary>Memory aid</summary><p>" + esc(view.mnemonic) + "</p></details>" : "") : "") + (alternatives.length ? "<ul>" + alternatives.map((a) => "<li><strong>" + esc(a.reading) + "</strong> \xB7 " + esc(a.condition) + "</li>").join("") + "</ul>" : "") + "</div>" + (view.alignment?.length ? '<div class="nabu-alignment" aria-label="One possible English alignment">' + view.alignment.map((a) => '<span class="' + (a.unitIds.includes(selected.id) ? "active" : "") + '" lang="' + esc(a.language) + '">' + esc(a.text) + "</span>").join("") + "</div>" : "") + (view.interpretation ? "<p>" + esc(view.interpretation) + "</p>" : "") + (view.units.length > 1 ? '<button class="btn" data-nabu="puzzle-source">Reassemble these pieces</button>' : "") + sensesMarkup(view) + '<p class="nabu-structure-boundary">' + esc((view.uncertainty ?? []).join(" ")) + "</p><small>" + esc(view.lexama ? "Lexama \xB7 " + view.status + " \xB7 English \xB7 no mastery update" : view.status === "authored-hypothesis" ? "Authored hypothesis \xB7 English \xB7 awaiting linguistic review" : "Exact source selection") + "</small></div>";
  }

  // public/lexama-puzzles.json
  var lexama_puzzles_default = {
    schemaVersion: 1,
    version: "lexama-pieces/1",
    reviewStatus: "authored-unreviewed",
    assessmentEvidenceCreated: false,
    packs: [
      {
        id: "en-pieces",
        language: "en",
        title: "Prefixes & suffixes",
        kind: "join",
        note: "These are two declared lexical combinations, not a rule for attaching any affix.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "un",
            text: "un",
            label: "negative prefix"
          },
          {
            id: "help",
            text: "help",
            label: "base"
          },
          {
            id: "ful",
            text: "ful",
            label: "adjective suffix"
          }
        ],
        recipes: [
          {
            id: "helpful",
            order: [
              "help",
              "ful"
            ],
            output: "helpful",
            meaning: "giving help",
            explanation: "The base and suffix join without a spelling change.",
            links: [
              {
                pieceIds: [
                  "help"
                ],
                spans: [
                  [
                    0,
                    4
                  ]
                ]
              },
              {
                pieceIds: [
                  "ful"
                ],
                spans: [
                  [
                    4,
                    7
                  ]
                ]
              }
            ]
          },
          {
            id: "unhelpful",
            order: [
              "un",
              "help",
              "ful"
            ],
            output: "unhelpful",
            meaning: "not helpful",
            explanation: "The negative prefix comes before the base and suffix.",
            links: [
              {
                pieceIds: [
                  "un"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "help"
                ],
                spans: [
                  [
                    2,
                    6
                  ]
                ]
              },
              {
                pieceIds: [
                  "ful"
                ],
                spans: [
                  [
                    6,
                    9
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "ar-pieces",
        language: "ar",
        title: "A root inside a pattern",
        kind: "template",
        note: "Root and pattern contribute to the same stem. These declared words do not license arbitrary roots or meanings.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "ktb",
            text: "\u0643 \xB7 \u062A \xB7 \u0628",
            label: "writing root"
          },
          {
            id: "drs",
            text: "\u062F \xB7 \u0631 \xB7 \u0633",
            label: "studying root"
          },
          {
            id: "past",
            text: "\u0641\u064E\u0639\u064E\u0644\u064E",
            label: "active perfect pattern"
          },
          {
            id: "agent",
            text: "\u0641\u064E\u0627\u0639\u0650\u0644",
            label: "active-participle pattern"
          }
        ],
        recipes: [
          {
            id: "wrote",
            order: [
              "ktb",
              "past"
            ],
            output: "\u0643\u064E\u062A\u064E\u0628\u064E",
            meaning: "he wrote",
            explanation: "The root fills the three consonant positions; the pattern supplies the vowels.",
            links: [
              {
                pieceIds: [
                  "ktb"
                ],
                spans: [
                  [
                    0,
                    1
                  ],
                  [
                    2,
                    3
                  ],
                  [
                    4,
                    5
                  ]
                ]
              },
              {
                pieceIds: [
                  "past"
                ],
                spans: [
                  [
                    1,
                    2
                  ],
                  [
                    3,
                    4
                  ],
                  [
                    5,
                    6
                  ]
                ]
              }
            ]
          },
          {
            id: "studied",
            order: [
              "drs",
              "past"
            ],
            output: "\u062F\u064E\u0631\u064E\u0633\u064E",
            meaning: "he studied",
            explanation: "The same declared pattern combines with a different root.",
            links: [
              {
                pieceIds: [
                  "drs"
                ],
                spans: [
                  [
                    0,
                    1
                  ],
                  [
                    2,
                    3
                  ],
                  [
                    4,
                    5
                  ]
                ]
              },
              {
                pieceIds: [
                  "past"
                ],
                spans: [
                  [
                    1,
                    2
                  ],
                  [
                    3,
                    4
                  ],
                  [
                    5,
                    6
                  ]
                ]
              }
            ]
          },
          {
            id: "writer",
            order: [
              "ktb",
              "agent"
            ],
            output: "\u0643\u064E\u0627\u062A\u0650\u0628",
            meaning: "writer / writing (active participle)",
            explanation: "The long vowel and internal short vowel are supplied by the pattern.",
            links: [
              {
                pieceIds: [
                  "ktb"
                ],
                spans: [
                  [
                    0,
                    1
                  ],
                  [
                    3,
                    4
                  ],
                  [
                    5,
                    6
                  ]
                ]
              },
              {
                pieceIds: [
                  "agent"
                ],
                spans: [
                  [
                    1,
                    3
                  ],
                  [
                    4,
                    5
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "zh-CN-pieces",
        language: "zh-CN",
        title: "Character-based compounds",
        kind: "join",
        note: "Characters, morphemes and words are different units. These are two fixed lexical compounds.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "learn",
            text: "\u5B66",
            label: "learning-related component"
          },
          {
            id: "person",
            text: "\u751F",
            label: "component in student"
          },
          {
            id: "school",
            text: "\u6821",
            label: "school-related component"
          }
        ],
        recipes: [
          {
            id: "student",
            order: [
              "learn",
              "person"
            ],
            output: "\u5B66\u751F",
            meaning: "student",
            explanation: "These components form the lexical word for student.",
            links: [
              {
                pieceIds: [
                  "learn"
                ],
                spans: [
                  [
                    0,
                    1
                  ]
                ]
              },
              {
                pieceIds: [
                  "person"
                ],
                spans: [
                  [
                    1,
                    2
                  ]
                ]
              }
            ]
          },
          {
            id: "school",
            order: [
              "learn",
              "school"
            ],
            output: "\u5B66\u6821",
            meaning: "school",
            explanation: "These components form the lexical word for school.",
            links: [
              {
                pieceIds: [
                  "learn"
                ],
                spans: [
                  [
                    0,
                    1
                  ]
                ]
              },
              {
                pieceIds: [
                  "school"
                ],
                spans: [
                  [
                    1,
                    2
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "fr-pieces",
        language: "fr",
        title: "When pieces fuse",
        kind: "fusion",
        note: "Definite noun phrases in these recipes. The spelling du has other analyses in other contexts.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "de",
            text: "de",
            label: "of / from"
          },
          {
            id: "a",
            text: "\xE0",
            label: "to / at"
          },
          {
            id: "le",
            text: "le",
            label: "definite article"
          },
          {
            id: "book",
            text: "livre",
            label: "book"
          },
          {
            id: "market",
            text: "march\xE9",
            label: "market"
          }
        ],
        recipes: [
          {
            id: "book",
            order: [
              "de",
              "le",
              "book"
            ],
            output: "du livre",
            meaning: "of / from the book",
            explanation: "de + le is written du; the noun remains a separate word.",
            links: [
              {
                pieceIds: [
                  "de",
                  "le"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "book"
                ],
                spans: [
                  [
                    3,
                    8
                  ]
                ]
              }
            ]
          },
          {
            id: "market",
            order: [
              "a",
              "le",
              "market"
            ],
            output: "au march\xE9",
            meaning: "to / at the market",
            explanation: "\xE0 + le is written au in this declared phrase.",
            links: [
              {
                pieceIds: [
                  "a",
                  "le"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "market"
                ],
                spans: [
                  [
                    3,
                    9
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "ru-pieces",
        language: "ru",
        title: "Diminutive & plural",
        kind: "join",
        note: "The isolated plural form does not determine its grammatical case.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "house",
            text: "\u0434\u043E\u043C",
            label: "house"
          },
          {
            id: "small",
            text: "\u0438\u043A",
            label: "diminutive suffix"
          },
          {
            id: "plural",
            text: "\u0438",
            label: "plural ending"
          }
        ],
        recipes: [
          {
            id: "small",
            order: [
              "house",
              "small"
            ],
            output: "\u0434\u043E\u043C\u0438\u043A",
            meaning: "small house",
            explanation: "The diminutive suffix follows the base.",
            links: [
              {
                pieceIds: [
                  "house"
                ],
                spans: [
                  [
                    0,
                    3
                  ]
                ]
              },
              {
                pieceIds: [
                  "small"
                ],
                spans: [
                  [
                    3,
                    5
                  ]
                ]
              }
            ]
          },
          {
            id: "plural",
            order: [
              "house",
              "small",
              "plural"
            ],
            output: "\u0434\u043E\u043C\u0438\u043A\u0438",
            meaning: "small houses",
            explanation: "The plural ending follows the diminutive stem.",
            links: [
              {
                pieceIds: [
                  "house"
                ],
                spans: [
                  [
                    0,
                    3
                  ]
                ]
              },
              {
                pieceIds: [
                  "small"
                ],
                spans: [
                  [
                    3,
                    5
                  ]
                ]
              },
              {
                pieceIds: [
                  "plural"
                ],
                spans: [
                  [
                    5,
                    6
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "es-pieces",
        language: "es",
        title: "Pronouns & written accents",
        kind: "rewrite",
        note: "These are affirmative familiar singular commands with attached pronouns.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "give",
            text: "da",
            label: "give"
          },
          {
            id: "me",
            text: "me",
            label: "to me"
          },
          {
            id: "it",
            text: "lo",
            label: "it"
          }
        ],
        recipes: [
          {
            id: "give",
            order: [
              "give",
              "me"
            ],
            output: "dame",
            meaning: "give me",
            explanation: "The pronoun joins directly to this verb form.",
            links: [
              {
                pieceIds: [
                  "give"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "me"
                ],
                spans: [
                  [
                    2,
                    4
                  ]
                ]
              }
            ]
          },
          {
            id: "give-it",
            order: [
              "give",
              "me",
              "it"
            ],
            output: "d\xE1melo",
            meaning: "give it to me",
            explanation: "Adding the second pronoun requires a written accent on d\xE1 in the complete word.",
            links: [
              {
                pieceIds: [
                  "give"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "me"
                ],
                spans: [
                  [
                    2,
                    4
                  ]
                ]
              },
              {
                pieceIds: [
                  "it"
                ],
                spans: [
                  [
                    4,
                    6
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "de-pieces",
        language: "de",
        title: "Connected across a sentence",
        kind: "discontinuous",
        note: "A related verb particle can be separated in a clause. Spaces and finite inflection matter.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "up",
            text: "auf",
            label: "verb particle"
          },
          {
            id: "stand",
            text: "stehen",
            label: "infinitive"
          },
          {
            id: "i",
            text: "ich",
            label: "I"
          },
          {
            id: "stem",
            text: "steh",
            label: "finite stem"
          },
          {
            id: "ending",
            text: "e",
            label: "first-person ending"
          }
        ],
        recipes: [
          {
            id: "infinitive",
            order: [
              "up",
              "stand"
            ],
            output: "aufstehen",
            meaning: "to get up",
            explanation: "The particle and infinitive are written together.",
            links: [
              {
                pieceIds: [
                  "up"
                ],
                spans: [
                  [
                    0,
                    3
                  ]
                ]
              },
              {
                pieceIds: [
                  "stand"
                ],
                spans: [
                  [
                    3,
                    9
                  ]
                ]
              }
            ]
          },
          {
            id: "finite",
            order: [
              "i",
              "stem",
              "ending",
              "up"
            ],
            output: "ich stehe auf",
            meaning: "I get up",
            explanation: "steh + e makes stehe; auf remains connected to the verb across a word boundary.",
            links: [
              {
                pieceIds: [
                  "i"
                ],
                spans: [
                  [
                    0,
                    3
                  ]
                ]
              },
              {
                pieceIds: [
                  "stem"
                ],
                spans: [
                  [
                    4,
                    8
                  ]
                ]
              },
              {
                pieceIds: [
                  "ending"
                ],
                spans: [
                  [
                    8,
                    9
                  ]
                ]
              },
              {
                pieceIds: [
                  "up"
                ],
                spans: [
                  [
                    10,
                    13
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "it-pieces",
        language: "it",
        title: "Do it again",
        kind: "join",
        note: "These two declared ri- words have the intended repeat reading; other words may behave differently.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "again",
            text: "ri",
            label: "again"
          },
          {
            id: "read",
            text: "leggere",
            label: "read"
          },
          {
            id: "write",
            text: "scrivere",
            label: "write"
          }
        ],
        recipes: [
          {
            id: "reread",
            order: [
              "again",
              "read"
            ],
            output: "rileggere",
            meaning: "to reread",
            explanation: "The prefix attaches to the infinitive.",
            links: [
              {
                pieceIds: [
                  "again"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "read"
                ],
                spans: [
                  [
                    2,
                    9
                  ]
                ]
              }
            ]
          },
          {
            id: "rewrite",
            order: [
              "again",
              "write"
            ],
            output: "riscrivere",
            meaning: "to rewrite",
            explanation: "The same prefix combines with the other declared verb.",
            links: [
              {
                pieceIds: [
                  "again"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "write"
                ],
                spans: [
                  [
                    2,
                    10
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "ja-pieces",
        language: "ja",
        title: "Stem & polite endings",
        kind: "join",
        note: "The ending tiles are teaching chunks. Use the declared stem \u98DF\u3079, not the full dictionary form \u98DF\u3079\u308B.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "eat",
            text: "\u98DF\u3079",
            label: "eat: combining stem"
          },
          {
            id: "polite",
            text: "\u307E\u3059",
            label: "polite non-past"
          },
          {
            id: "past",
            text: "\u307E\u3057\u305F",
            label: "polite past"
          }
        ],
        recipes: [
          {
            id: "nonpast",
            order: [
              "eat",
              "polite"
            ],
            output: "\u98DF\u3079\u307E\u3059",
            meaning: "eat / will eat, politely",
            explanation: "The stem combines with the polite non-past ending.",
            links: [
              {
                pieceIds: [
                  "eat"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "polite"
                ],
                spans: [
                  [
                    2,
                    4
                  ]
                ]
              }
            ]
          },
          {
            id: "past",
            order: [
              "eat",
              "past"
            ],
            output: "\u98DF\u3079\u307E\u3057\u305F",
            meaning: "ate, politely",
            explanation: "The past ending replaces the non-past ending.",
            links: [
              {
                pieceIds: [
                  "eat"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "past"
                ],
                spans: [
                  [
                    2,
                    5
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "ko-pieces",
        language: "ko",
        title: "Stem & tense chunks",
        kind: "join",
        note: "Written composition is shown here, not a prediction of pronunciation. Hangul syllables remain intact.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "eat",
            text: "\uBA39",
            label: "eat: stem"
          },
          {
            id: "past",
            text: "\uC5C8",
            label: "past marker"
          },
          {
            id: "polite",
            text: "\uC5B4\uC694",
            label: "polite ending"
          }
        ],
        recipes: [
          {
            id: "nonpast",
            order: [
              "eat",
              "polite"
            ],
            output: "\uBA39\uC5B4\uC694",
            meaning: "eat / eats, politely",
            explanation: "The stem combines with the declared ending.",
            links: [
              {
                pieceIds: [
                  "eat"
                ],
                spans: [
                  [
                    0,
                    1
                  ]
                ]
              },
              {
                pieceIds: [
                  "polite"
                ],
                spans: [
                  [
                    1,
                    3
                  ]
                ]
              }
            ]
          },
          {
            id: "past",
            order: [
              "eat",
              "past",
              "polite"
            ],
            output: "\uBA39\uC5C8\uC5B4\uC694",
            meaning: "ate, politely",
            explanation: "The past marker precedes the polite ending.",
            links: [
              {
                pieceIds: [
                  "eat"
                ],
                spans: [
                  [
                    0,
                    1
                  ]
                ]
              },
              {
                pieceIds: [
                  "past"
                ],
                spans: [
                  [
                    1,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "polite"
                ],
                spans: [
                  [
                    2,
                    4
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "pt-pieces",
        language: "pt",
        title: "Preposition & article",
        kind: "fusion",
        note: "These are declared definite noun phrases; fused spelling keeps contributions from both pieces.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "de",
            text: "de",
            label: "of / from"
          },
          {
            id: "em",
            text: "em",
            label: "in / on"
          },
          {
            id: "article",
            text: "o",
            label: "definite article"
          },
          {
            id: "book",
            text: "livro",
            label: "book"
          }
        ],
        recipes: [
          {
            id: "of",
            order: [
              "de",
              "article",
              "book"
            ],
            output: "do livro",
            meaning: "of / from the book",
            explanation: "de + o is written do.",
            links: [
              {
                pieceIds: [
                  "de",
                  "article"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "book"
                ],
                spans: [
                  [
                    3,
                    8
                  ]
                ]
              }
            ]
          },
          {
            id: "in",
            order: [
              "em",
              "article",
              "book"
            ],
            output: "no livro",
            meaning: "in the book",
            explanation: "em + o is written no.",
            links: [
              {
                pieceIds: [
                  "em",
                  "article"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "book"
                ],
                spans: [
                  [
                    3,
                    8
                  ]
                ]
              }
            ]
          }
        ]
      },
      {
        id: "tr-pieces",
        language: "tr",
        title: "Suffixes that agree in shape",
        kind: "harmony",
        note: "These two fixed allomorph sequences demonstrate selected vowel-harmony patterns, not the complete Turkish grammar.",
        reviewStatus: "authored-unreviewed",
        pieces: [
          {
            id: "house",
            text: "ev",
            label: "house"
          },
          {
            id: "school",
            text: "okul",
            label: "school"
          },
          {
            id: "front-pl",
            text: "ler",
            label: "plural: front vowel"
          },
          {
            id: "back-pl",
            text: "lar",
            label: "plural: back vowel"
          },
          {
            id: "front-our",
            text: "imiz",
            label: "our: front vowel"
          },
          {
            id: "back-our",
            text: "\u0131m\u0131z",
            label: "our: back vowel"
          },
          {
            id: "front-from",
            text: "den",
            label: "from: front vowel"
          },
          {
            id: "back-from",
            text: "dan",
            label: "from: back vowel"
          }
        ],
        recipes: [
          {
            id: "houses",
            order: [
              "house",
              "front-pl",
              "front-our",
              "front-from"
            ],
            output: "evlerimizden",
            meaning: "from our houses",
            explanation: "After ev, this recipe uses ler + imiz + den.",
            links: [
              {
                pieceIds: [
                  "house"
                ],
                spans: [
                  [
                    0,
                    2
                  ]
                ]
              },
              {
                pieceIds: [
                  "front-pl"
                ],
                spans: [
                  [
                    2,
                    5
                  ]
                ]
              },
              {
                pieceIds: [
                  "front-our"
                ],
                spans: [
                  [
                    5,
                    9
                  ]
                ]
              },
              {
                pieceIds: [
                  "front-from"
                ],
                spans: [
                  [
                    9,
                    12
                  ]
                ]
              }
            ]
          },
          {
            id: "schools",
            order: [
              "school",
              "back-pl",
              "back-our",
              "back-from"
            ],
            output: "okullar\u0131m\u0131zdan",
            meaning: "from our schools",
            explanation: "After okul, this recipe uses lar + \u0131m\u0131z + dan.",
            links: [
              {
                pieceIds: [
                  "school"
                ],
                spans: [
                  [
                    0,
                    4
                  ]
                ]
              },
              {
                pieceIds: [
                  "back-pl"
                ],
                spans: [
                  [
                    4,
                    7
                  ]
                ]
              },
              {
                pieceIds: [
                  "back-our"
                ],
                spans: [
                  [
                    7,
                    11
                  ]
                ]
              },
              {
                pieceIds: [
                  "back-from"
                ],
                spans: [
                  [
                    11,
                    14
                  ]
                ]
              }
            ]
          }
        ]
      }
    ]
  };

  // public/lexama-composition.js
  var puzzleCatalog = lexama_puzzles_default;
  var indexes = /* @__PURE__ */ new WeakMap();
  function index(pack) {
    if (indexes.has(pack)) return indexes.get(pack);
    const pieces = new Map(pack.pieces.map((p) => [p.id, p])), recipes = /* @__PURE__ */ new Map();
    if (pieces.size !== pack.pieces.length || pieces.size > 32) throw Error("Invalid piece identities.");
    for (const recipe of pack.recipes) {
      const key = JSON.stringify(recipe.order);
      if (!recipe.order.length || recipe.order.length > 32 || new Set(recipe.order).size !== recipe.order.length || recipes.has(key) || recipe.order.some((id) => !pieces.has(id))) throw Error("Invalid recipe.");
      for (const link of recipe.links) {
        if (!link.pieceIds.length || link.pieceIds.some((id) => !recipe.order.includes(id)) || link.spans.some(([a, b]) => !validSpan(recipe.output, a, b))) throw Error("Invalid result alignment.");
      }
      recipes.set(key, recipe);
    }
    const result = { pieces, recipes };
    indexes.set(pack, result);
    return result;
  }
  function composePieces(pack, ids) {
    const { pieces, recipes } = index(pack);
    if (!Array.isArray(ids) || ids.length > 32 || new Set(ids).size !== ids.length || ids.some((id) => !pieces.has(id))) throw Error("Choose each available piece at most once.");
    const recipe = recipes.get(JSON.stringify(ids)) ?? null;
    const sameSet = (r) => r.order.length === ids.length && r.order.every((id) => ids.includes(id));
    const status = recipe ? pack.kind === "source" ? "source-match" : "recipe-match" : !ids.length || pack.recipes.some((r) => ids.every((id, i) => r.order[i] === id)) ? "incomplete" : pack.recipes.some(sameSet) ? "order-needed" : "outside-scope";
    return {
      schemaVersion: 1,
      catalogVersion: lexama_puzzles_default.version,
      puzzleId: pack.id,
      language: pack.language,
      pieceIds: [...ids],
      status,
      recipe,
      reviewStatus: pack.reviewStatus,
      assessmentEvidenceCreated: false,
      learningEvidenceCreated: false,
      providerCalls: 0,
      originalSourceChanged: false
    };
  }
  function movePiece(ids, from, to) {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= ids.length || to < 0 || to >= ids.length) throw Error("Invalid piece position.");
    const next = [...ids], item = next.splice(from, 1)[0];
    next.splice(to, 0, item);
    return next;
  }
  function sourcePuzzle(view, source) {
    const scope = view.scope ?? view.selection;
    if (!scope || !validSpan(source.text, scope.start, scope.end) || scope.text !== source.text.slice(scope.start, scope.end) || !Array.isArray(view.units) || view.units.length < 2 || view.units.length > 16) throw Error("Choose a reading with at least two visible pieces first.");
    const pieces = [], links = [];
    let cursor = scope.start;
    function append(text, label, start) {
      if (!text) return;
      const id = "source-" + pieces.length;
      pieces.push({ id, text, label });
      links.push({ pieceIds: [id], spans: [[start - scope.start, start - scope.start + text.length]] });
    }
    for (const unit of view.units) {
      if (!validSpan(source.text, unit.start, unit.end) || unit.start < cursor || unit.end > scope.end || source.text.slice(unit.start, unit.end) !== unit.text) throw Error("The source pieces changed. Select the expression again.");
      append(source.text.slice(cursor, unit.start), "Original spacing / context", cursor);
      append(unit.text, unit.label, unit.start);
      cursor = unit.end;
    }
    append(source.text.slice(cursor, scope.end), "Original spacing / context", cursor);
    if (pieces.length > 32 || scope.text.length > 600) throw Error("Choose a shorter selection to assemble.");
    const pack = {
      id: "source-reassembly",
      language: languageCode(source.language),
      title: "Reassemble this source",
      kind: "source",
      note: "Match the exact original spelling. This checks reconstruction only; it does not establish a correct analysis or learner mastery.",
      reviewStatus: view.reviewStatus ?? "unreviewed",
      pieces,
      recipes: [{ id: "original", order: pieces.map((p) => p.id), output: scope.text, meaning: "Original source reconstructed", explanation: "Every original character, space and written mark is retained.", links }]
    };
    index(pack);
    return pack;
  }
  var esc2 = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function outputMarkup(recipe, active) {
    const points = /* @__PURE__ */ new Set([0, recipe.output.length]);
    for (const link of recipe.links) for (const [a, b] of link.spans) {
      points.add(a);
      points.add(b);
    }
    const bounds = [...points].sort((a, b) => a - b);
    return bounds.slice(0, -1).map((a, i) => {
      const b = bounds[i + 1], lit = active && recipe.links.some((l) => l.pieceIds.includes(active) && l.spans.some(([x, y]) => x <= a && b <= y));
      return '<span class="' + (lit ? "puzzle-lit" : "") + '">' + esc2(recipe.output.slice(a, b)) + "</span>";
    }).join("");
  }
  function puzzleMarkup(model, languages2) {
    const p = model.pack, result = composePieces(p, model.ids), pieces = index(p).pieces, rtl = p.language === "ar";
    const active = pieces.get(model.active), contributions = result.recipe && active ? result.recipe.links.filter((l) => l.pieceIds.includes(active.id)).flatMap((l) => l.spans.map(([a, b]) => result.recipe.output.slice(a, b))) : [];
    const contribution = contributions.length ? '<div class="puzzle-contribution"><span>' + esc2(active.label) + " contributes</span><bdi>" + contributions.map((s) => esc2(/^\p{M}/u.test(s) ? "\u25CC" + s : s)).join(" \xB7 ") + "</bdi></div>" : "";
    const labels = { "recipe-match": "Declared recipe assembled", "source-match": "Exact source reconstructed", "incomplete": "Keep building", "order-needed": "These pieces need a different order", "outside-scope": "No matching recipe in this small collection" };
    return '<div class="lexama-workshop"><div class="puzzle-heading"><span class="lexama-badge">LEXAMA \xB7 PIECES</span><span>Explore \xB7 no mastery score</span></div>' + (p.kind === "source" ? '<p class="puzzle-note">Source reassembly \xB7 ' + esc2(languages2.find((l) => l.code === p.language)?.name || p.language) + "</p>" : '<label class="puzzle-language">Language <select data-puzzle-language>' + languages2.map((l) => '<option value="' + esc2(l.code) + '"' + (l.code === p.language ? " selected" : "") + ">" + esc2(l.name) + "</option>").join("") + "</select></label>") + "<h3>" + esc2(p.title) + '</h3><p class="puzzle-instructions">Tap pieces or drag them into the row. Move them to change the order. Some pieces change shape when they join.</p><div class="puzzle-palette" dir="' + (rtl ? "rtl" : "ltr") + '" aria-label="Available pieces">' + p.pieces.map((piece) => '<button class="puzzle-tile" draggable="true" data-puzzle-drag="' + esc2(piece.id) + '" data-nabu="puzzle-add" data-piece="' + esc2(piece.id) + '"' + (model.ids.includes(piece.id) ? " disabled" : "") + "><bdi>" + esc2(piece.text.trim() || "\u2420") + "</bdi><small>" + esc2(piece.label) + "</small></button>").join("") + '</div><div class="puzzle-tray" data-puzzle-drop="end" dir="' + (rtl ? "rtl" : "ltr") + '" aria-label="Assembly row">' + (model.ids.length ? model.ids.map((id, i) => '<div class="puzzle-slot" draggable="true" data-puzzle-position="' + i + '" data-puzzle-drop="' + i + '"><button class="puzzle-focus" data-nabu="puzzle-focus" data-piece="' + esc2(id) + '" aria-pressed="' + (model.active === id) + '"><bdi>' + esc2(pieces.get(id).text.trim() || "\u2420") + '</bdi></button><div class="puzzle-moves" dir="ltr"><button data-nabu="puzzle-move" data-index="' + i + '" data-delta="-1" aria-label="Move ' + esc2(pieces.get(id).text) + ' earlier"' + (!i ? " disabled" : "") + '>Earlier</button><button data-nabu="puzzle-move" data-index="' + i + '" data-delta="1" aria-label="Move ' + esc2(pieces.get(id).text) + ' later"' + (i === model.ids.length - 1 ? " disabled" : "") + '>Later</button><button data-nabu="puzzle-remove" data-index="' + i + '" aria-label="Remove ' + esc2(pieces.get(id).text) + '">\xD7</button></div></div>').join("") : "<p>Drop or tap a piece to begin</p>") + '</div><div class="puzzle-toolbar"><button class="btn" data-nabu="puzzle-example">' + (model.exampleIndex < 0 ? "Show an example" : "Next example") + '</button><button class="btn" data-nabu="puzzle-clear">Clear row</button></div><section class="puzzle-result" aria-live="polite"><small>' + esc2(labels[result.status]) + "</small>" + (result.recipe ? '<p class="puzzle-output" dir="auto">' + outputMarkup(result.recipe, model.active) + "</p><strong>" + esc2(result.recipe.meaning) + "</strong><p>" + esc2(result.recipe.explanation) + "</p><small>Tap an assembled piece to see where it appears in the result.</small>" : "<p>" + (result.status === "outside-scope" ? "This collection cannot validate that combination. It may still be possible in the language." : "The source stays unchanged while you explore.") + "</p>") + "</section>" + contribution + '<p class="puzzle-note">' + esc2(p.note) + '</p><div class="puzzle-footer"><small>' + esc2(p.kind === "source" ? "Exact-source exercise" : "Authored examples \xB7 awaiting linguistic review") + '</small><button class="btn" data-nabu="puzzle-save"' + (!result.recipe ? " disabled" : "") + ">Save as a new reading</button></div></div>";
  }

  // lexa-entry.js
  var HAN = /[㐀-䶿一-鿿]/;
  var ARL = /[ء-يٮ-ۓ]/;
  var LAT = /[A-Za-zÀ-ɏ]/;
  var AR_MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
  function detectLang(text) {
    var han = 0, ar = 0, lat = 0;
    for (var ch of text) {
      if (HAN.test(ch)) han++;
      else if (ARL.test(ch)) ar++;
      else if (LAT.test(ch)) lat++;
    }
    if (han > 0 && han >= ar) return "zh";
    if (ar > 0) return "ar";
    return lat > 0 ? "latin" : null;
  }
  function keyOf(seg, lang) {
    if (lang === "ar") return seg.replace(AR_MARKS, "");
    if (lang === "latin") return seg.toLowerCase();
    return seg;
  }
  function isTerm(seg, lang) {
    if (lang === "zh") return HAN.test(seg);
    if (lang === "ar") return ARL.test(seg);
    return LAT.test(seg);
  }
  function segmentLine2(line, lang) {
    var out = [];
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      var seg = new Intl.Segmenter(lang === "latin" ? void 0 : lang, { granularity: "word" });
      for (var s of seg.segment(line)) out.push({ s: s.segment, w: !!s.isWordLike && isTerm(s.segment, lang) });
      return out;
    }
    if (lang === "zh") {
      for (var ch of line) out.push({ s: ch, w: HAN.test(ch) });
      return out;
    }
    line.split(/(\s+)/).forEach(function(p) {
      if (p) out.push({ s: p, w: !/^\s+$/.test(p) && isTerm(p, lang) });
    });
    return out;
  }
  function analyze(text, lang) {
    var lines = [], freq = /* @__PURE__ */ new Map(), chars = /* @__PURE__ */ new Set(), distinct = /* @__PURE__ */ new Set(), total = 0, order = 0, lineCount = 0, gapRun = 0, started = false, hasBig = false, hasAux = false;
    text.replace(/\r/g, "").split("\n").forEach(function(raw) {
      var t = raw.trim();
      if (!t) {
        gapRun++;
        return;
      }
      if (started && gapRun) {
        lines.push({ type: "gap", n: gapRun });
        if (gapRun > 1) hasBig = true;
      }
      gapRun = 0;
      started = true;
      if (/^\[.*\]$/.test(t)) {
        lines.push({ type: "label", text: t.slice(1, -1) });
        return;
      }
      var segs = segmentLine2(t, lang);
      var has = segs.some(function(x) {
        return x.w;
      });
      lines.push({ type: has ? "line" : "aux", segs, raw: t });
      if (!has) {
        hasAux = true;
        return;
      }
      lineCount++;
      var sig = [];
      segs.forEach(function(x) {
        if (!x.w) return;
        var k = keyOf(x.s, lang), e = freq.get(k);
        if (!e) {
          e = { key: k, form: x.s, count: 0, first: order++ };
          freq.set(k, e);
        }
        e.count++;
        total++;
        sig.push(k);
        if (lang === "zh") {
          for (var ch of x.s) if (HAN.test(ch)) chars.add(ch);
        }
      });
      distinct.add(sig.join(""));
    });
    var block = [];
    function flush() {
      var term = block.filter(function(l) {
        return l.type === "line";
      }), aux = block.filter(function(l) {
        return l.type === "aux";
      });
      if (term.length === 1 && aux.length) {
        term[0].help = aux.map(function(l) {
          return l.raw;
        });
        aux.forEach(function(l) {
          l.att = true;
        });
      }
      block = [];
    }
    lines.forEach(function(l) {
      if (l.type === "gap" || l.type === "label") flush();
      else block.push(l);
    });
    flush();
    var terms = Array.from(freq.values()).sort(function(a, b) {
      return b.count - a.count || a.first - b.first;
    });
    var cum = 0, k50 = null, k80 = null;
    terms.forEach(function(t, i) {
      t.rank = i + 1;
      cum += t.count;
      t.cum = cum / total;
      if (k50 === null && t.cum >= 0.5) k50 = i + 1;
      if (k80 === null && t.cum >= 0.8) k80 = i + 1;
    });
    return {
      lines,
      terms,
      byKey: freq,
      total,
      chars: chars.size,
      lineCount,
      distinct: distinct.size,
      hasBig,
      hasAux,
      once: terms.filter(function(t) {
        return t.count === 1;
      }).length,
      k50,
      k80
    };
  }
  var RIT = "Stringiamci a coorte,\nsiam pronti alla morte.\nSiam pronti alla morte,\nl\u2019Italia chiam\xF2.";
  var INNO = [
    "Fratelli d\u2019Italia,\nl\u2019Italia s\u2019\xE8 desta,\ndell\u2019elmo di Scipio\ns\u2019\xE8 cinta la testa.\nDov\u2019\xE8 la Vittoria?\nLe porga la chioma,\nch\xE9 schiava di Roma\nIddio la cre\xF2.",
    "Noi fummo da secoli\ncalpesti, derisi,\nperch\xE9 non siam popolo,\nperch\xE9 siam divisi.\nRaccolgaci un\u2019unica\nbandiera, una speme:\ndi fonderci insieme\ngi\xE0 l\u2019ora suon\xF2.",
    "Uniamoci, amiamoci,\nl\u2019unione e l\u2019amore\nrivelano ai popoli\nle vie del Signore.\nGiuriamo far libero\nil suolo natio:\nuniti, per Dio,\nchi vincer ci pu\xF2?",
    "Dall\u2019Alpi a Sicilia\ndovunque \xE8 Legnano,\nogn\u2019uom di Ferruccio\nha il core, ha la mano,\ni bimbi d\u2019Italia\nsi chiaman Balilla,\nil suon d\u2019ogni squilla\ni Vespri suon\xF2.",
    "Son giunchi che piegano\nle spade vendute:\ngi\xE0 l\u2019Aquila d\u2019Austria\nle penne ha perdute.\nIl sangue d\u2019Italia,\nil sangue Polacco,\nbev\xE9, col cosacco,\nma il cor le bruci\xF2."
  ].map(function(s) {
    return s + "\n\n" + RIT;
  }).join("\n\n");
  var REFR = "Aux armes, citoyens,\nformez vos bataillons,\nmarchons, marchons !\nQu\u2019un sang impur\nabreuve nos sillons !";
  var MARS = [
    "Allons enfants de la Patrie,\nle jour de gloire est arriv\xE9 !\nContre nous de la tyrannie,\nl\u2019\xE9tendard sanglant est lev\xE9,\nl\u2019\xE9tendard sanglant est lev\xE9,\nentendez-vous dans les campagnes\nmugir ces f\xE9roces soldats ?\nIls viennent jusque dans vos bras\n\xE9gorger vos fils, vos compagnes !",
    "Que veut cette horde d\u2019esclaves,\nde tra\xEEtres, de rois conjur\xE9s ?\nPour qui ces ignobles entraves,\nces fers d\xE8s longtemps pr\xE9par\xE9s ?\nFran\xE7ais, pour nous, ah ! quel outrage !\nQuels transports il doit exciter !\nC\u2019est nous qu\u2019on ose m\xE9diter\nde rendre \xE0 l\u2019antique esclavage !",
    "Quoi ! des cohortes \xE9trang\xE8res\nferaient la loi dans nos foyers !\nQuoi ! ces phalanges mercenaires\nterrasseraient nos fiers guerriers !\nGrand Dieu ! par des mains encha\xEEn\xE9es\nnos fronts sous le joug se ploieraient !\nDe vils despotes deviendraient\nles ma\xEEtres de nos destin\xE9es !",
    "Tremblez, tyrans et vous perfides,\nl\u2019opprobre de tous les partis,\ntremblez ! vos projets parricides\nvont enfin recevoir leurs prix !\nTout est soldat pour vous combattre,\ns\u2019ils tombent, nos jeunes h\xE9ros,\nla terre en produit de nouveaux,\ncontre vous tout pr\xEAts \xE0 se battre !",
    "Fran\xE7ais, en guerriers magnanimes,\nportez ou retenez vos coups !\n\xC9pargnez ces tristes victimes,\n\xE0 regret s\u2019armant contre nous.\nMais ces despotes sanguinaires,\nmais ces complices de Bouill\xE9,\ntous ces tigres qui, sans piti\xE9,\nd\xE9chirent le sein de leur m\xE8re !",
    "Amour sacr\xE9 de la Patrie,\nconduis, soutiens nos bras vengeurs !\nLibert\xE9, Libert\xE9 ch\xE9rie,\ncombats avec tes d\xE9fenseurs !\nSous nos drapeaux, que la victoire\naccoure \xE0 tes m\xE2les accents !\nQue tes ennemis expirants\nvoient ton triomphe et notre gloire !",
    "Nous entrerons dans la carri\xE8re\nquand nos a\xEEn\xE9s n\u2019y seront plus ;\nnous y trouverons leur poussi\xE8re\net la trace de leurs vertus.\nBien moins jaloux de leur survivre\nque de partager leur cercueil,\nnous aurons le sublime orgueil\nde les venger ou de les suivre !"
  ].map(function(s) {
    return s + "\n\n" + REFR;
  }).join("\n\n");
  var SALUTI = "Ciao!\nBuongiorno, signora.\nBuonasera a tutti.\nPiacere, mi chiamo Anna.\n\nCome stai?\nBene, grazie. E tu?\nNon c\u2019\xE8 male.\nSono un po\u2019 stanco.\n\nPer favore.\nGrazie mille.\nPrego.\nScusi, non ho capito.\n\nArrivederci.\nA presto!\nBuonanotte.\nCi vediamo domani.";
  var DEFAULTS = [
    { id: "jawaz", title: "\u062C\u0648\u0627\u0632 \u0633\u0641\u0631", sub: "Passport \xB7 Mahmoud Darwish", language: "Arabic", lang: "ar", audio: "" },
    { id: "yijianmei", title: "\u4E00\u526A\u6885", sub: "Yi Jian Mei \xB7 Fei Yu-ching", language: "Chinese", lang: "zh", audio: "https://www.youtube.com/watch?v=UFQkmCDa93o" },
    { id: "redsun", title: "Red Sun in the Sky", sub: "Tu Honggang", language: "Chinese", lang: "zh", audio: "" },
    { id: "inno", title: "Il Canto degli Italiani", sub: "Goffredo Mameli \xB7 1847", language: "Italian", lang: "latin", audio: "https://www.youtube.com/watch?v=WBCEsNUYKjk", tags: ["anthem", "song"], text: INNO },
    { id: "marseillaise", title: "La Marseillaise", sub: "Rouget de Lisle \xB7 1792", language: "French", lang: "latin", audio: "https://www.youtube.com/watch?v=tK7B9ItKjoo", tags: ["anthem", "song"], text: MARS },
    { id: "saluti", title: "Saluti", sub: "Lesson \xB7 greetings", language: "Italian", lang: "latin", audio: "", tags: ["lesson"], text: SALUTI }
  ];
  var LANGUAGES2 = ["Arabic", "Chinese", "Italian", "Spanish", "French", "German", "English", "Other"];
  var STATES = ["Unsorted", "Study", "Known"];
  var SORTS = [["opened", "Last opened"], ["added", "Added"], ["az", "A\u2013Z"], ["progress", "Progress"], ["language", "Language"]];
  var STORE = "clickable-reader-v0";
  var state = null;
  var LSORTS = [["freq", "Frequency"], ["read", "Reading order"], ["az", "A\u2013Z"], ["state", "State"]];
  var PARTS = [[1, "Term", null], [2, "Transliteration", "tr"], [3, "Sound", "sound"], [4, "Image", "image"], [5, "Translation", "meaning"], [6, "Grammar tag", "lemma"], [7, "Forms", "root"], [8, "Grammar", "form"], [9, "Interpretation", "context"], [10, "Your call", null], [11, "My note", "note"], [12, "Terms", "chips"], [13, "From the text", "help"]];
  var SIDEKEYS = ["tr", "sound", "image", "meaning", "lemma", "root", "form", "context", "note", "chips", "help"];
  var SCOPE = { tr: "term", sound: "term", image: "term", meaning: "all", lemma: "term", root: "term", form: "term", context: "all", note: "term", chips: "line \xB7 verse", help: "line \xB7 verse" };
  var KEYCAP = { tr: 1, sound: 1, meaning: 1, lemma: 1 };
  var ZONES = [["front", "Key card", "What shows while you read."], ["back", "Full card", "Shows when the card is opened, with the Scribe."], ["off", "Hidden", "Not on the card."]];
  var HUES = [168, 28, 265, 205, 340, 95, 48, 230];
  var CARDV = 10;
  var storageOk = true;
  var A = null;
  var sel = null;
  var selLine = null;
  var tlines = [];
  var sampleState = "pending";
  var busy = null;
  var lineBusy = false;
  var errMsg = "";
  var lineErr = "";
  var blobs = {};
  var drop = "";
  var confirmAct = "";
  var rmode = "line";
  var editing = false;
  var layoutOpen = "";
  var focus = "";
  var lq = "";
  var playerOpen = "";
  var embedBlocked = false;
  var playerSig = "";
  function $(q) {
    return document.querySelector(q);
  }
  function esc3(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function scriptOf2(language, text) {
    if (language === "Arabic") return "ar";
    if (language === "Chinese") return text && !HAN.test(text) ? "latin" : "zh";
    if (language === "Other" && text) return detectLang(text) || "latin";
    return "latin";
  }
  function languageOf(script) {
    return script === "ar" ? "Arabic" : script === "zh" ? "Chinese" : "Other";
  }
  function defLayout(script) {
    var nl = script !== "latin";
    return { v: 16, pad: true, above: nl, sides: { tr: nl ? "front" : "off", sound: "front", image: "off", meaning: "front", lemma: "front", root: "back", form: "back", context: "back", note: "back", chips: "back", help: "back" } };
  }
  function fixLayout(L, owner = state) {
    if (!L.sides) {
      var back = L.meaningTap !== false ? "back" : "front";
      L.sides = { tr: L.tr ? "front" : "off", media: L.media ? "front" : "off", meaning: back, lemma: L.lemma ? back : "off", root: L.root ? back : "off", form: L.form ? back : "off", context: L.context ? back : "off", intext: L.intext ? "front" : "off", note: L.note ? "front" : "off" };
    }
    if (!(L.v >= 9)) {
      if (L.sides.media) L.sides.sound = L.sides.image = L.sides.media;
      delete L.sides.media;
      L.sides.lemma = "front";
      L.v = 9;
    }
    if (!(L.v >= 10)) {
      if (L.sides.root === "off" || !L.sides.root) L.sides.root = "back";
      L.v = 10;
    }
    if (!(L.v >= 11)) {
      delete L.sides.intext;
      L.v = 11;
    }
    if (!(L.v >= 12)) {
      delete L.sides.context;
      L.sides.meaning = "front";
      if (!L.sides.sound || L.sides.sound === "off") L.sides.sound = "front";
      if (L.pad == null) L.pad = true;
      L.v = 12;
    }
    if (!(L.v >= 14)) {
      if (!L.sides.context || L.sides.context === "off") L.sides.context = "back";
      Object.keys(L.sides).forEach(function(k) {
        if (L.sides[k] === "front" && !KEYCAP[k]) L.sides[k] = "back";
      });
      L.v = 14;
    }
    if (!(L.v >= 16)) {
      var LL0 = null;
      if (owner?.lineLay) Object.keys(owner.layouts || {}).forEach(function(n) {
        if (owner.layouts[n] === L) LL0 = owner.lineLay[n];
      });
      L.sides.chips = LL0 && LL0.chips === false ? "off" : "back";
      L.sides.help = LL0 && LL0.help === false ? "off" : "back";
      L.v = 16;
    }
    SIDEKEYS.forEach(function(k) {
      if (!L.sides[k]) L.sides[k] = "off";
    });
    return L;
  }
  function layoutOf(T) {
    if (!state.layouts[T.language]) state.layouts[T.language] = defLayout(T.lang);
    return fixLayout(state.layouts[T.language]);
  }
  function lineLayOf(T) {
    if (!state.lineLay[T.language]) state.lineLay[T.language] = { chips: true, m: true, s: true, i: true, help: true };
    return state.lineLay[T.language];
  }
  function blank(d) {
    return { id: d.id, title: d.title, sub: d.sub || "", language: d.language || "Other", lang: d.lang || "latin", tags: (d.tags || []).slice(), text: d.text || "", audio: d.audio || "", gloss: {}, status: {}, helpers: false, size: d.lang === "ar" ? 28 : 26, order: "read", lines: {}, notes: {}, added: Date.now(), opened: 0 };
  }
  var peek = null;
  function cur() {
    var id = peek || state.view;
    return state.texts.find(function(t) {
      return t.id === id;
    }) || null;
  }
  function load() {
    var raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(STORE) || "null");
    } catch (e) {
      storageOk = false;
    }
    if (raw && raw.v === 3 && Array.isArray(raw.texts)) state = raw;
    else {
      state = { v: 3, view: "library", seed8: 1, seed8b: 1, seed9: 1, seed13: 1, texts: DEFAULTS.map(function(d) {
        var t = blank(d), o = raw && raw.slots && raw.slots[d.id];
        if (o) {
          t.text = o.text || "";
          t.lang = o.lang || t.lang;
          if (o.audio != null) t.audio = o.audio;
          t.gloss = o.gloss || {};
          t.status = o.status || {};
          t.helpers = !!o.helpers;
          if (o.size) t.size = o.size;
        }
        return t;
      }) };
    }
    if (!state.seed8) {
      state.seed8 = 1;
      if (!state.texts.some(function(t) {
        return t.id === "inno";
      })) state.texts.push(blank(DEFAULTS[3]));
    }
    if (!state.seed8b) {
      state.seed8b = 1;
      var inno = state.texts.find(function(t) {
        return t.id === "inno";
      });
      if (inno && !inno.audio) inno.audio = DEFAULTS[3].audio;
    }
    if (!state.seed9) {
      state.seed9 = 1;
      if (!state.texts.some(function(t) {
        return t.id === "marseillaise";
      })) state.texts.push(blank(DEFAULTS[4]));
    }
    if (!state.seed13) {
      state.seed13 = 1;
      if (!state.texts.some(function(t) {
        return t.id === "saluti";
      })) state.texts.push(blank(DEFAULTS[5]));
    }
    if (state.sys !== "de") state.sys = "en";
    if (state.flip == null) state.flip = !!(state.slots && state.slots.L === "text" && state.slots.C === "card");
    state.slots = { L: "card", C: "text" };
    if (!Array.isArray(state.cats)) state.cats = ["Text type"];
    if (!state.lfl) state.lfl = { langs: [], tags: state.tagFilter ? [state.tagFilter] : [] };
    fixTags(state);
    if (!state.slay || state.slay.v !== 15) state.slay = { v: 15, sides: { sound: "front", tr: "back", meaning: "back", tag: "back", forms: "back", line: "back", ltr: "back" } };
    if (!state.hid) state.hid = { L: !!state.hideL, R: !!state.hideR };
    if (["term", "line", "verse"].indexOf(state.unit) < 0) state.unit = "line";
    if (!state.model) state.model = "sonnet";
    if (!state.sort) state.sort = "opened";
    if (!state.lsort) state.lsort = "freq";
    if (!state.layouts) state.layouts = {};
    if (!state.lineLay) state.lineLay = {};
    if (!state.tagc) state.tagc = {};
    state.texts.forEach(function(T, i) {
      T.lines = T.lines || {};
      T.notes = T.notes || {};
      T.tags = T.tags || [];
      if (!T.order) T.order = "read";
      if (!T.lang) T.lang = "latin";
      if (!T.language) T.language = languageOf(T.lang);
      if (!T.added) T.added = Date.now() - i;
      if (!T.opened) T.opened = 0;
      if (!state.layouts[T.language]) {
        var L = defLayout(T.lang), c = state.card;
        if (c && c.tr != null) {
          L.above = c.above !== false && T.lang !== "latin";
          L.sides.tr = c.tr && T.lang !== "latin" ? "front" : "off";
        }
        state.layouts[T.language] = L;
      }
    });
    Object.keys(state.layouts).forEach(function(k) {
      fixLayout(state.layouts[k]);
    });
    if (state.view !== "library" && state.view !== "add" && !cur()) state.view = "library";
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
      storageOk = true;
    } catch (e) {
      storageOk = false;
    }
    $("#banner").hidden = storageOk;
  }
  function okUrl(u) {
    return /^https?:\/\/\S+$/i.test(u || "");
  }
  function host(u) {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch (e) {
      return "link";
    }
  }
  function ytId(u) {
    var m = /(?:youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(u || "");
    return m ? m[1] : "";
  }
  function dirOf(lang) {
    return lang === "ar" ? "rtl" : "ltr";
  }
  function tallyOf(T, a) {
    var k = 0, l = 0, kt = 0, lt = 0, ut = 0;
    a.terms.forEach(function(t) {
      var v = nabuMark(T, t.key);
      if (v === 2) {
        k += t.count;
        kt++;
      } else if (v === 1) {
        l += t.count;
        lt++;
      } else ut++;
    });
    return { pct: a.total ? Math.round(k / a.total * 100) : 0, lpct: a.total ? Math.round(l / a.total * 100) : 0, knownTok: k, learnTok: l, known: kt, learn: lt, unsorted: ut };
  }
  function langCat() {
    return state.langCat || "Language";
  }
  function langsOf(T) {
    var out = [T.language];
    (T.also || []).forEach(function(n) {
      if (out.indexOf(n) < 0) out.push(n);
    });
    return out;
  }
  function listOf(s) {
    var out = [];
    String(s || "").split(",").forEach(function(x) {
      x = x.trim();
      if (!x) return;
      x = x.charAt(0).toUpperCase() + x.slice(1);
      if (out.indexOf(x) < 0) out.push(x);
    });
    return out;
  }
  function normTag(x, cat) {
    x = String(x || "").trim();
    if (!x) return "";
    var i = x.indexOf(":"), c = cat, v = x;
    if (i > 0) {
      c = x.slice(0, i).trim();
      v = x.slice(i + 1).trim();
      if (!v) return "";
    }
    if (!c) {
      if (!state.cats.length) state.cats.push("Tags");
      c = state.cats[0];
    }
    if (c.toLowerCase() === langCat().toLowerCase()) return langCat() + ": " + listOf(v)[0];
    var have = state.cats.filter(function(n) {
      return n.toLowerCase() === c.toLowerCase();
    })[0];
    if (have) c = have;
    else state.cats.push(c);
    return c + ": " + v;
  }
  function parseTags(s, cat) {
    var out = [];
    String(s || "").split(",").forEach(function(x) {
      x = normTag(x, cat);
      if (x && out.indexOf(x) < 0) out.push(x);
    });
    return out;
  }
  function tagCat(g) {
    var i = g.indexOf(":");
    return i > 0 ? g.slice(0, i).trim() : state.cats[0] || "";
  }
  function tagVal(g) {
    var i = g.indexOf(":");
    return i > 0 ? g.slice(i + 1).trim() : g;
  }
  function valsOf(T, cat) {
    return T.tags.filter(function(g) {
      return tagCat(g) === cat;
    }).map(tagVal);
  }
  function putTags(X, list, replace) {
    if (replace) X.tags = [];
    X.also = X.also || [];
    list.forEach(function(g) {
      if (tagCat(g) === langCat()) {
        var n = tagVal(g);
        if (n !== X.language && X.also.indexOf(n) < 0) X.also.push(n);
      } else if (X.tags.indexOf(g) < 0) X.tags.push(g);
    });
  }
  function fixTags(state2) {
    if (!Array.isArray(state2.cats)) state2.cats = ["Text type"];
    state2.tagc = state2.tagc || {};
    var bare = false;
    state2.texts.forEach(function(T) {
      if (!Array.isArray(T.also)) T.also = [];
      if (T.tags.some(function(g) {
        return g.indexOf(":") <= 0;
      })) bare = true;
    });
    if (!bare) return;
    if (!state2.cats.length) state2.cats.push("Text type");
    var first = state2.cats[0], mv = function(g) {
      return g.indexOf(":") > 0 ? g : first + ": " + g;
    };
    state2.texts.forEach(function(T) {
      T.tags = T.tags.map(mv);
    });
    Object.keys(state2.tagc).forEach(function(g) {
      if (g.indexOf(":") <= 0) {
        if (state2.tagc[first + ": " + g] == null) state2.tagc[first + ": " + g] = state2.tagc[g];
        delete state2.tagc[g];
      }
    });
    if (state2.lfl) state2.lfl.tags = state2.lfl.tags.map(mv);
  }
  function retag(from, to) {
    if (from === to) return;
    state.texts.forEach(function(T) {
      var i = T.tags.indexOf(from);
      if (i < 0) return;
      if (T.tags.indexOf(to) >= 0) T.tags.splice(i, 1);
      else T.tags[i] = to;
    });
    if (state.tagc[from] != null) {
      if (state.tagc[to] == null) state.tagc[to] = state.tagc[from];
      delete state.tagc[from];
    }
    state.lfl.tags = state.lfl.tags.map(function(g) {
      return g === from ? to : g;
    }).filter(function(g, i, a) {
      return a.indexOf(g) === i;
    });
  }
  function allTags() {
    var o = [];
    state.texts.forEach(function(T) {
      T.tags.forEach(function(g) {
        if (o.indexOf(g) < 0) o.push(g);
      });
    });
    return o;
  }
  function catTaken(n, but) {
    n = n.toLowerCase();
    return but !== langCat() && langCat().toLowerCase() === n || state.cats.some(function(c) {
      return c !== but && c.toLowerCase() === n;
    });
  }
  function renameCat(old, nw) {
    nw = String(nw || "").trim().replace(/[:,]/g, "");
    if (!nw || nw === old || catTaken(nw, old)) return false;
    if (old === langCat()) {
      Object.keys(state.tagc).forEach(function(g) {
        if (g.indexOf(":") > 0 && tagCat(g) === old) {
          state.tagc[nw + ": " + tagVal(g)] = state.tagc[g];
          delete state.tagc[g];
        }
      });
      state.langCat = nw;
      save();
      return true;
    }
    var i = state.cats.indexOf(old);
    if (i < 0) return false;
    var mine = allTags().filter(function(g) {
      return tagCat(g) === old;
    });
    state.cats[i] = nw;
    mine.forEach(function(g) {
      retag(g, nw + ": " + tagVal(g));
    });
    save();
    return true;
  }
  function moveTag(g, cat) {
    if (!g || cat === langCat() || tagCat(g) === cat || state.cats.indexOf(cat) < 0) return;
    retag(g, cat + ": " + tagVal(g));
    save();
  }
  function delCat(name) {
    var i = state.cats.indexOf(name);
    if (i < 0) return;
    state.texts.forEach(function(T) {
      T.tags = T.tags.filter(function(g) {
        return tagCat(g) !== name;
      });
    });
    state.lfl.tags = state.lfl.tags.filter(function(g) {
      return tagCat(g) !== name;
    });
    state.cats.splice(i, 1);
    save();
  }
  function tagHue(g) {
    if (state.tagc[g] == null) state.tagc[g] = Object.keys(state.tagc).length % HUES.length;
    return HUES[state.tagc[g] % HUES.length];
  }
  function tagChip(g, id) {
    return '<span class="tag tc" style="--h:' + tagHue(g) + '" title="' + esc3(tagCat(g) + ": " + tagVal(g)) + '">' + esc3(tagVal(g)) + '<button data-act="tag-del" data-id="' + esc3(id) + '" data-tag="' + esc3(g) + '" aria-label="Remove tag ' + esc3(g) + '">\xD7</button></span>';
  }
  var tagEdit = "";
  var libEdit = false;
  var catPick = "";
  var catConfirm = "";
  function tagAdd(id) {
    return tagEdit === id ? '<input type="text" class="tagin" data-tagin="' + esc3(id) + '" placeholder="tag" aria-label="New tag">' : '<button class="tagplus" data-act="tag-open" data-id="' + esc3(id) + '" aria-label="Add a tag" title="Add a tag">+ tag</button>';
  }
  function renderTop() {
    var T = cur(), inText = !!(T && A), row2 = $("#crumb"), c = "";
    $("#gear").hidden = false;
    $("#gear").setAttribute("aria-pressed", drop === "more");
    $("#bulb").setAttribute("aria-pressed", layoutOpen === "tips");
    $("#banner").hidden = storageOk;
    row2.hidden = state.view === "library";
    if (!row2.hidden) {
      c = '<button class="btn tolib" data-act="library">\u2190 Library</button>';
      if (T) {
        c += "<b>" + esc3(T.title) + "</b>" + (T.sub ? "<small>" + esc3(T.sub) + "</small>" : "");
        if (inText) c += okUrl(T.audio) ? '<a class="ib src" href="' + esc3(T.audio) + '" target="_blank" rel="noopener" aria-label="Open the source: ' + esc3(host(T.audio)) + '" title="Open the source: ' + esc3(host(T.audio)) + '">' + (/(youtube\.com|youtu\.be|vimeo\.com|soundcloud\.com|spotify\.com)$/i.test(host(T.audio)) ? ICON_PLAY : ICON_LINK) + "</a>" : '<button class="ib src add" data-act="more" aria-label="Add a source link" title="Add a source link">' + ICON_LINK + "</button>";
      } else c += "<b>New text</b>";
      row2.innerHTML = c;
    }
    renderPlayer();
  }
  function renderPlayer() {
    var el = $("#player"), T = cur(), h = "", sig = "";
    if (T && A) {
      var y = ytId(T.audio), lk = '<a href="' + esc3(T.audio) + '" target="_blank" rel="noopener">Open on YouTube \u2197</a>';
      if (playerOpen === T.id && y) {
        sig += "y" + y + embedBlocked;
        h += embedBlocked ? '<div class="small"><b>The player was blocked.</b> This viewer does not let a page show players from other sites, so the video cannot sit inside Lexa here. It will once Lexa runs on its own address. ' + lk + "</div>" : '<iframe src="https://www.youtube-nocookie.com/embed/' + y + '?rel=0" title="YouTube player" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe><div class="small"><b>Embed test.</b> If this box stays empty, the viewer is blocking players from other sites. ' + lk + "</div>";
        h += '<button class="ib" data-act="close-player" aria-label="Close the player" title="Close">\xD7</button>';
      }
      if (blobs[T.id]) {
        sig += "b" + blobs[T.id];
        h += '<audio controls src="' + blobs[T.id] + '"></audio>';
      }
    }
    if (sig === playerSig) return;
    playerSig = sig;
    el.hidden = !h;
    el.innerHTML = h;
  }
  function libCard(T) {
    var stat, prog = "", LC = langCat();
    if (T.text) {
      var a = analyze(T.text, T.lang, T.language), y = tallyOf(T, a), k = y.knownTok / (a.total || 1) * 100, l = y.learnTok / (a.total || 1) * 100, kr = Math.round(k), inside = k >= 14;
      stat = a.terms.length + " terms \xB7 " + a.lineCount + " lines";
      prog = '<div class="lc-prog"><button class="hbar" data-act="lib-study" data-id="' + esc3(T.id) + '" aria-label="' + kr + ' percent of tokens marked Known. Open Study" title="Study this text"><i class="p2" style="width:' + k.toFixed(2) + '%">' + (inside ? "<b>" + kr + "% marked Known</b>" : "") + "</i>" + (inside ? "" : '<b class="out">' + kr + "% marked Known</b>") + '<i class="p1" style="width:' + l.toFixed(2) + '%"></i></button></div>';
    } else stat = "No text yet. Open to add it.";
    return '<div class="libcard"><button class="lc-main" data-open="' + esc3(T.id) + '"><span><b>' + esc3(T.title) + "</b>" + (T.sub ? "<small>" + esc3(T.sub) + "</small>" : "") + '<small class="stat">' + stat + '</small></span></button><div class="lc-tags">' + langsOf(T).map(function(n, i) {
      return '<span class="tag tc lng" style="--h:' + tagHue(LC + ": " + n) + '" title="' + esc3(LC + ": " + n) + '">' + esc3(n) + (i ? '<button data-act="also-del" data-id="' + esc3(T.id) + '" data-v="' + esc3(n) + '" aria-label="Remove ' + esc3(n) + '">\xD7</button>' : "") + "</span>";
    }).join("") + T.tags.map(function(g) {
      return tagChip(g, T.id);
    }).join("") + tagAdd(T.id) + "</div>" + prog + "</div>";
  }
  function pctOf(T) {
    if (!T.text) return -1;
    var a = analyze(T.text, T.lang, T.language);
    return tallyOf(T, a).knownTok / (a.total || 1);
  }
  function libraryView() {
    fixTags(state);
    var F = state.lfl, s = state.sort, LC = langCat(), langs = [], lc = {}, tc = {}, byCat = {};
    state.cats.forEach(function(c) {
      byCat[c] = [];
    });
    state.texts.forEach(function(T) {
      langsOf(T).forEach(function(n2) {
        if (langs.indexOf(n2) < 0) langs.push(n2);
        lc[n2] = (lc[n2] || 0) + 1;
      });
      T.tags.forEach(function(g) {
        var c = tagCat(g);
        if (!byCat[c]) {
          byCat[c] = [];
          state.cats.push(c);
        }
        if (byCat[c].indexOf(g) < 0) byCat[c].push(g);
        tc[g] = (tc[g] || 0) + 1;
      });
    });
    langs.sort();
    state.cats.forEach(function(c) {
      byCat[c].sort();
    });
    F.tags = F.tags.filter(function(g) {
      return tc[g];
    });
    F.langs = F.langs.filter(function(g) {
      return lc[g];
    });
    var want = {};
    F.tags.forEach(function(g) {
      var c = tagCat(g);
      (want[c] = want[c] || []).push(g);
    });
    var list = state.texts.filter(function(T) {
      return (!F.langs.length || langsOf(T).some(function(n2) {
        return F.langs.indexOf(n2) >= 0;
      })) && Object.keys(want).every(function(c) {
        return T.tags.some(function(g) {
          return want[c].indexOf(g) >= 0;
        });
      });
    });
    if (s === "az") list.sort(function(a, b) {
      return a.title.localeCompare(b.title);
    });
    else if (s === "added") list.sort(function(a, b) {
      return b.added - a.added;
    });
    else if (s === "progress") {
      var p = {};
      list.forEach(function(T) {
        p[T.id] = pctOf(T);
      });
      list.sort(function(a, b) {
        return p[b.id] - p[a.id];
      });
    } else if (s === "language") list.sort(function(a, b) {
      return a.language.localeCompare(b.language) || b.opened - a.opened;
    });
    else list.sort(function(a, b) {
      return b.opened - a.opened || b.added - a.added;
    });
    if (state.sortRev) list.reverse();
    var n = F.langs.length + F.tags.length, open = libopen === "filter";
    var chip = function(g, v, label, hk) {
      return '<button class="tag on tc" style="--h:' + tagHue(hk) + '" data-act="lf-toggle" data-g="' + g + '" data-v="' + esc3(v) + '" aria-label="Remove the filter ' + esc3(label) + '">' + esc3(label) + ' <span aria-hidden="true">\xD7</span></button>';
    };
    var rowOf = function(name, isLang, vals) {
      var body;
      if (libEdit) {
        body = vals.map(function(x) {
          return isLang ? '<span class="tag tc fixed" style="--h:' + tagHue(x.g) + '">' + esc3(x.label) + " \xB7 " + x.n + "</span>" : '<button class="tag tc mv' + (catPick === x.g ? " picked" : "") + '" style="--h:' + tagHue(x.g) + '" draggable="true" data-act="tag-pick" data-tag="' + esc3(x.g) + '" aria-pressed="' + (catPick === x.g) + '" title="Drag to another filter, or tap it and choose where it goes">' + esc3(x.label) + " \xB7 " + x.n + "</button>";
        }).join("") + (catPick && !isLang && tagCat(catPick) !== name ? '<button class="btn sm" data-act="cat-drop" data-v="' + esc3(name) + '">Move \u201C' + esc3(tagVal(catPick)) + "\u201D here</button>" : "");
        return '<div class="fgroup ed"' + (isLang ? "" : ' data-drop="' + esc3(name) + '"') + '><input type="text" class="catname" data-v="' + esc3(name) + '" value="' + esc3(name) + '" aria-label="Name of this filter"><span class="fvals">' + (body || '<span class="small">Empty</span>') + "</span>" + (isLang ? '<span class="catx"></span>' : '<button class="ib catx" data-act="cat-del" data-v="' + esc3(name) + '" aria-label="Delete the filter ' + esc3(name) + '" title="Delete this filter">\xD7</button>') + "</div>" + (catConfirm === name ? '<div class="confirm"><span>Delete \u201C' + esc3(name) + "\u201D and its " + vals.length + (vals.length === 1 ? " tag" : " tags") + '? The texts stay. This cannot be undone.</span><span><button class="btn danger" data-act="cat-del-yes" data-v="' + esc3(name) + '">Delete</button> <button class="btn" data-act="cat-del-no">Keep</button></span></div>' : "");
      }
      body = vals.map(function(x) {
        return '<span class="tagf" style="--h:' + tagHue(x.g) + '"><button class="tag tc" data-act="lf-toggle" data-g="' + (isLang ? "langs" : "tags") + '" data-v="' + esc3(x.v) + '" aria-pressed="' + x.on + '">' + esc3(x.label) + " \xB7 " + x.n + '</button><button class="swatch" data-act="tag-color" data-tag="' + esc3(x.g) + '" aria-label="Change the colour of ' + esc3(x.label) + '" title="Change colour"></button></span>';
      }).join("");
      return '<div class="fgroup"><b>' + esc3(name) + '</b><span class="fvals">' + (body || '<span class="small">Empty</span>') + "</span></div>";
    };
    var h = '<div class="page"><div class="col"><div><h2>Your library</h2><div class="small">Songs, poems, articles, lessons: anything to read and understand.</div></div><button class="addbig" data-act="add">+ Add a text</button><div class="lctl"><div class="lbar"><div class="lbar-l"><button class="btn fbtn" data-act="libopen" data-v="filter" aria-expanded="' + open + '">Filter</button><span class="lcount">' + (n ? list.length + " of " + state.texts.length : state.texts.length) + ' texts</span></div><div class="lbar-r"><label class="sortl" for="lib-sort">Sort</label><select id="lib-sort" data-act="sort-sel">' + SORTS.map(function(x) {
      return '<option value="' + x[0] + '"' + (s === x[0] ? " selected" : "") + ">" + x[1] + "</option>";
    }).join("") + '</select><button class="ib" data-act="sort-rev" aria-label="Reverse the order" title="Reverse the order" aria-pressed="' + !!state.sortRev + '">' + (state.sortRev ? "\u2191" : "\u2193") + '</button></div></div><div class="lchips">' + (n ? F.langs.map(function(v) {
      return chip("langs", v, v, LC + ": " + v);
    }).join("") + F.tags.map(function(v) {
      return chip("tags", v, tagVal(v), v);
    }).join("") + '<button class="txtbtn" data-act="lf-clear">Clear</button>' : '<span class="small">No filters</span>') + "</div>";
    if (open) {
      h += '<div class="fpanel' + (libEdit ? " editing" : "") + '">' + rowOf(LC, true, langs.map(function(x) {
        return { g: LC + ": " + x, v: x, label: x, n: lc[x], on: F.langs.indexOf(x) >= 0 };
      }));
      state.cats.forEach(function(c) {
        h += rowOf(c, false, byCat[c].map(function(g) {
          return { g, v: g, label: tagVal(g), n: tc[g], on: F.tags.indexOf(g) >= 0 };
        }));
      });
      if (libEdit) h += '<div class="fgroup fnew"><b>New filter</b><span class="fvals"><input type="text" id="cat-new" placeholder="Level, Topic, Source\u2026" aria-label="Name of a new filter"><button class="btn sm" data-act="cat-add">Add</button></span></div>';
      h += '<div class="fend"><button class="txtbtn" data-act="lib-edit" aria-pressed="' + libEdit + '">' + (libEdit ? "Finish editing" : "Edit filters") + '</button><button class="btn sm" data-act="libopen" data-v="filter">Done</button></div></div>';
    }
    h += "</div>";
    var last = null;
    list.forEach(function(T) {
      if (s === "language" && T.language !== last) {
        last = T.language;
        h += "<h3>" + esc3(last) + "</h3>";
      }
      h += libCard(T);
    });
    if (!list.length) h += '<div class="empty"><b>No text matches these filters.</b><p><button class="btn" data-act="lf-clear">Clear the filters</button></p></div>';
    return h + "</div></div>";
  }
  function langOptions(sel2, withAuto) {
    return (withAuto ? '<option value="">Choose a source language</option>' : "") + LANGUAGES2.map(function(n) {
      return '<option value="' + n + '"' + (n === sel2 ? " selected" : "") + ">" + n + "</option>";
    }).join("");
  }
  function pasteView(T) {
    var h = '<div class="page"><div class="col"><section class="paste">';
    h += "<h2>" + (T ? "Bring the text of " + esc3(T.title) : "Add a text") + "</h2>";
    h += '<div class="row" style="margin:8px 0 10px"><label for="new-title">Title</label><input type="text" id="new-title" value="' + esc3(T ? T.title : "") + '" placeholder="Song, poem or article"><label for="new-sub">By</label><input type="text" id="new-sub" value="' + esc3(T ? T.sub : "") + '" placeholder="optional"></div>';
    h += '<div class="row catrow" style="margin:0 0 10px"><label for="new-lang">' + esc3(langCat()) + '</label><select id="new-lang">' + langOptions(T ? T.language : "", true) + '</select><input type="text" id="new-also" value="' + esc3(T && T.also ? T.also.join(", ") : "") + '" placeholder="more languages, if the text mixes them" aria-label="More languages in this text"></div>';
    h += state.cats.map(function(c, i) {
      return '<div class="row catrow" style="margin:0 0 10px"><label for="new-cat-' + i + '">' + esc3(c) + '</label><input type="text" id="new-cat-' + i + '" data-cat="' + esc3(c) + '" value="' + esc3(T ? valsOf(T, c).join(", ") : "") + '" placeholder="' + (i ? "commas between" : "song, poem, article") + '"></div>';
    }).join("");
    h += '<div class="row" style="margin:0 0 10px"><label for="new-variety">Variety or script, optional</label><input type="text" id="new-variety" maxlength="100" value="' + esc3(T ? T.variety || "" : "") + '" placeholder="Your description; not a reviewed language claim"></div>';
    h += '<div class="row" style="margin:0 0 10px"><label for="paste-file" class="btn">Load TXT, SRT or VTT</label><input type="file" id="paste-file" accept=".txt,.srt,.vtt,text/plain,text/vtt" data-act="load-txt" style="position:absolute;opacity:0;width:1px;height:1px"><span class="small">UTF-8, at most 100 KB; passage at most 20,000 UTF-16 units. Original files and supplied subtitle timings are retained. Guest texts stay in this browser; signed-in texts sync to your account.</span></div><textarea id="paste-text" dir="auto" aria-label="Text to study" placeholder="Paste the text here"></textarea><div class="row"><label for="paste-audio">Source link, optional</label><input type="url" id="paste-audio" value="' + esc3(T ? T.audio : "") + '" placeholder="https://\u2026 a video, a song, an article, a post"></div><div class="row"><button class="btn primary" data-act="use-text">Open the text</button><span class="err" id="paste-err"></span></div></section></div></div>';
    return h;
  }
  function editView(T) {
    return '<div class="page"><div class="col"><section class="paste"><h2>Edit the text</h2><p>Corrections create a new source revision. Your previous notes, cards and marks are kept in source history.</p><textarea id="edit-text" dir="auto" aria-label="The text" style="height:56vh">' + esc3(T.text) + '</textarea><div class="row"><button class="btn primary" data-act="edit-save">Save</button><button class="btn" data-act="edit-cancel">Cancel</button><span class="err" id="paste-err"></span></div></section></div></div>';
  }
  function render() {
    peek = null;
    applyPreview();
    span = null;
    study = null;
    sel = null;
    selLine = null;
    drop = "";
    confirmAct = "";
    errMsg = "";
    lineErr = "";
    rmode = "line";
    layoutOpen = "";
    focus = "";
    lq = "";
    var T = cur(), main = $("#main");
    if (state.view === "library" || state.view === "add" || !T.text || editing) {
      A = null;
      renderTop();
      renderDrops();
      renderProg();
      renderLayout();
      main.innerHTML = state.view === "library" ? libraryView() : editing && T && T.text ? editView(T) : pasteView(T);
      return;
    }
    A = analyze(T.text, T.lang, T.language);
    renderTop();
    renderMain();
    renderDrops();
    renderLayout();
    prepare();
  }
  function ck(act, k, label, on) {
    return '<label class="ck"><input type="checkbox" data-act="' + act + '" data-k="' + k + '"' + (on ? " checked" : "") + ">" + label + "</label>";
  }
  function renderDrops() {
    var more = $("#more"), tips = $("#tips"), T = cur(), inText = !!(T && A);
    $("#gear").setAttribute("aria-pressed", drop === "more");
    $("#bulb").setAttribute("aria-pressed", layoutOpen === "tips");
    tips.hidden = true;
    more.hidden = drop !== "more";
    if (more.hidden) return;
    var keep = more.scrollTop;
    var h = '<div class="set"><h2>Settings</h2>';
    if (inText) {
      var L = layoutOf(T), LL = lineLayOf(T);
      h += '<h3>This text</h3><div class="rowx"><label for="set-title">Title</label><input type="text" id="set-title" data-act="set-title" value="' + esc3(T.title) + '"></div><div class="rowx"><label for="set-sub">By</label><input type="text" id="set-sub" data-act="set-sub" value="' + esc3(T.sub) + '"></div>' + state.cats.map(function(c, i) {
        return '<div class="rowx"><label for="set-cat-' + i + '">' + esc3(c) + '</label><input type="text" id="set-cat-' + i + '" data-cat="' + esc3(c) + '" value="' + esc3(valsOf(T, c).join(", ")) + '" placeholder="' + (i ? "commas between" : "song, poem, article") + '"></div>';
      }).join("") + '<div class="rowx"><label for="audio-url">Source link</label><input type="url" id="audio-url" data-act="set-audio" value="' + esc3(T.audio) + '" placeholder="https://\u2026"></div><div class="rowx"><label for="set-also">Also in</label><input type="text" id="set-also" value="' + esc3((T.also || []).join(", ")) + '" placeholder="more languages, commas between"></div><div class="rowx"><span class="small">Title, by, tags and link</span><button class="btn primary" data-act="set-save">Save</button></div><div class="rowx"><label for="set-lang">Language</label><select id="set-lang" data-act="set-lang">' + langOptions(T.language, false) + '</select></div><div class="rowx"><label for="audio-file">Play a file</label><input type="file" id="audio-file" accept="audio/*,video/mp4" data-act="file" style="max-width:100%"></div><div class="rowx"><span>Typos, changes, your own writing</span><button class="btn" data-act="edit-text">Edit the text</button></div>' + (confirmAct === "reset" ? '<div class="rowx confirm"><span>Reset what you marked in this text? Cards and notes stay. This cannot be undone.</span><span><button class="btn danger" data-act="reset-yes">Reset</button> <button class="btn" data-act="confirm-no">Keep</button></span></div>' : '<div class="rowx"><span class="small">Marks every term of this text as unsorted again</span><button class="txtbtn" data-act="reset-ask">Reset progress</button></div>');
      h += '<h3>Reading \xB7 this text</h3><div class="rowx"><label for="set-size">Text size</label><input type="range" id="set-size" data-act="size-range" min="14" max="48" step="1" value="' + T.size + '"></div>' + ck("lay", "above", "Transliteration above the text", L.above) + ck("ltr", "", "Translation above the lines", T.ltr) + (A.hasAux ? ck("helpers", "", "Line help under each line", T.helpers) : "");
      var f = 0, b = 0;
      SIDEKEYS.forEach(function(k) {
        if (L.sides[k] === "front") f++;
        else if (L.sides[k] === "back") b++;
      });
      h += "<h3>Layouts \xB7 saved for " + esc3(T.language) + '</h3><div class="rowx"><span class="small">One layout for every card: ' + (f + 1) + " parts on the key card, " + b + ' more in the full view</span><button class="btn" data-act="open-layout" data-v="card">Edit the card layout</button></div>';
      h += '<h3>Tables \xB7 this text</h3><div class="rowx"><span class="small">Every term and every line of this text</span><button class="btn" data-act="open-table">Open the tables</button></div><div class="small">The data behind this text, for building and checking rather than for reading.</div>';
    }
    h += "<h3>App \xB7 the same everywhere</h3>" + (realNarrow() ? "" : '<div class="rowx"><span>Preview as</span><span class="duo"><button data-act="preview" data-v="desktop" aria-pressed="' + !phoneOn() + '">Desktop</button><button data-act="preview" data-v="phone" aria-pressed="' + phoneOn() + '">Phone</button></span></div><div class="small">Phone shows the app at a phone\u2019s width on this screen, to test that layout from a laptop.</div>') + (realNarrow() || phoneOn() ? "" : '<div class="rowx"><span>Dictionary</span><span class="duo"><button data-act="side-set" data-v="l" aria-pressed="' + !state.flip + '">Left</button><button data-act="side-set" data-v="r" aria-pressed="' + !!state.flip + '">Right</button></span></div>') + '<div class="rowx"><label for="set-sys">System language</label><select id="set-sys" data-act="set-sys"><option value="en"' + (state.sys !== "de" ? " selected" : "") + '>English</option><option value="de"' + (state.sys === "de" ? " selected" : "") + '>Deutsch</option></select></div><div class="small">The language of the app and of what cards and analyses are written in. Cards are kept for each language, so switching back costs nothing.</div><div class="rowx"><span>Generated help</span><span class="duo"><button data-act="model" data-v="sonnet" aria-pressed="' + (state.model !== "default") + '">Sonnet</button><button data-act="model" data-v="default" aria-pressed="' + (state.model === "default") + '">Default</button></span></div>';
    if (!inText) h += '<div class="small">Open a text for its own settings: title and source, reading, layouts and tables.</div>';
    else {
      h += '<h3>Advanced \xB7 this text</h3><div class="rowx"><span>All cards of this text</span><button class="btn" data-act="rewrite">Write them again</button></div><div class="small">Throws away the cards and analyses Claude wrote for this text and writes fresh ones. What you marked and your notes stay. Use it when cards look wrong or after changing who writes them.</div><div class="small">' + A.terms.length + " different terms \xB7 " + A.total + " with repeats" + (T.lang === "zh" ? " \xB7 " + A.chars + " different characters" : "") + " \xB7 " + A.distinct + " different lines of " + A.lineCount + "</div>";
      if (confirmAct === "remove") h += '<div class="rowx"><span>Take this text out of the library?</span><span><button class="btn" data-act="remove-yes">Take out</button> <button class="btn" data-act="confirm-no">Keep</button></span></div>';
      else h += '<div class="rowx"><button class="btn" data-act="remove">Take out of library</button></div>';
      h += '<div class="small">Removes this text from this browser, with its cards, what you marked and your notes. It cannot be undone.</div>';
    }
    more.innerHTML = h + "</div>";
    more.scrollTop = keep;
  }
  var VIEWS = [["text", "Text", "\xB6"], ["card", "Dictionary", "\u25E7"]];
  var LCOLS = [["form", "Term"], ["tr", "Transliteration"], ["m", "Translation"], ["l", "Lemma"], ["pos", "Tag"], ["forms", "Forms"], ["f", "Grammar note"], ["count", "Frequency"], ["share", "Share of text"], ["line", "First line"], ["verse", "Verse"], ["state", "State"]];
  var ZOOMS = [75, 100, 125, 150, 175];
  var NUM = {};
  PARTS.forEach(function(p) {
    if (p[2]) NUM[p[2]] = p[0];
  });
  var lopen = "";
  var libopen = "";
  var ltBusy = null;
  var dragging = null;
  var span = null;
  var study = null;
  var tableTab = "terms";
  var chatBusy = false;
  var runId = 0;
  var ICON_PEN = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2.5 13.5l.6-3L10.6 3a1.2 1.2 0 0 1 1.7 0l.7.7a1.2 1.2 0 0 1 0 1.7L5.5 12.9z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  function vname(v) {
    var x = VIEWS.filter(function(y) {
      return y[0] === v;
    })[0];
    return x ? x[1] : v;
  }
  function vlet(i) {
    var s = "";
    i++;
    while (i > 0) {
      i--;
      s = String.fromCharCode(65 + i % 26) + s;
      i = Math.floor(i / 26);
    }
    return s;
  }
  function slotOf(v) {
    return ["L", "C", "R"].filter(function(k) {
      return state.slots[k] === v;
    })[0];
  }
  var PHONE_W = 390;
  var MQ = null;
  function realNarrow() {
    return window.matchMedia("(max-width:900px)").matches;
  }
  function phoneOn() {
    return state.preview === "phone" && !realNarrow();
  }
  function narrow() {
    return phoneOn() || realNarrow();
  }
  function applyPreview() {
    var on = phoneOn();
    document.documentElement.classList.toggle("as-phone", on);
    if (!MQ) {
      MQ = [];
      try {
        [].forEach.call(document.styleSheets, function(sh) {
          var rs;
          try {
            rs = sh.cssRules;
          } catch (e) {
            return;
          }
          [].forEach.call(rs, function(r) {
            var m = r.media ? /max-width:\s*(\d+)px/.exec(r.media.mediaText) : null;
            if (m) MQ.push({ r, t: r.media.mediaText, w: +m[1] });
          });
        });
      } catch (e) {
      }
    }
    MQ.forEach(function(q) {
      try {
        q.r.media.mediaText = on && PHONE_W <= q.w ? "all" : q.t;
      } catch (e) {
      }
    });
  }
  function zoomStep(d) {
    var T = cur();
    if (!T) return;
    var z = zoomPct(T), up = ZOOMS.filter(function(p) {
      return p > z + 2;
    }), dn = ZOOMS.filter(function(p) {
      return p < z - 2;
    });
    var nx = d > 0 ? up.length ? up[0] : ZOOMS[ZOOMS.length - 1] : dn.length ? dn[dn.length - 1] : ZOOMS[0];
    T.size = Math.round(baseSize(T) * nx / 100);
    save();
    var sh = $("#sheet");
    if (sh) sh.style.fontSize = T.size + "px";
    var zb = $("#zoomb");
    if (zb) zb.textContent = zoomPct(T) + "%";
  }
  function buildLines() {
    var bi = 0, gap = false;
    tlines = [];
    A.lines.forEach(function(l) {
      if (l.type === "gap" || l.type === "label") {
        gap = true;
        return;
      }
      if (l.type !== "line") return;
      if (gap && tlines.length) bi++;
      gap = false;
      l.bi = bi;
      tlines.push(l);
    });
  }
  function gramTag(g) {
    var pos = (g.pos || "").trim(), f = (g.f || "").trim();
    if (!f) return pos;
    if (!pos) return f;
    var base = /\b(masculine|feminine|neuter|maskulin|feminin|neutrum)\b/i.test(f) ? pos.replace(/\s*\((?:m|f|n|m\/f|f\/m)\)\s*/i, " ").trim() : pos;
    var b0 = base.toLowerCase().split(/[\s(]/)[0].replace(/[^a-zäöüß]/g, "");
    return b0 && new RegExp("(^|[^a-z\xE4\xF6\xFC\xDF])" + b0 + "([^a-z\xE4\xF6\xFC\xDF]|$)", "i").test(f) ? f : base + ", " + f;
  }
  function baseSize(T) {
    return T.lang === "ar" ? 28 : 26;
  }
  function zoomPct(T) {
    var p = Math.round(T.size / baseSize(T) * 100), near = ZOOMS.filter(function(z) {
      return Math.abs(z - p) <= 3;
    })[0];
    return near || p;
  }
  function listLay() {
    var LY = state.listLay;
    if (!LY || !LY.v11) {
      LY = state.listLay = { v11: 1, cols: LCOLS.map(function(c) {
        return c[0];
      }), off: { tr: true, forms: true, f: true, share: true, line: true, verse: true } };
    }
    LCOLS.forEach(function(c) {
      if (LY.cols.indexOf(c[0]) < 0) LY.cols.push(c[0]);
    });
    return LY;
  }
  function lineSig(l, T) {
    return l.segs.filter(function(x) {
      return x.w;
    }).map(function(x) {
      return keyOf(x.s, T.lang);
    }).join(" ");
  }
  function lineTr(T, l) {
    var value = nabuLineHelp(T, l);
    return value ? value.text : "";
  }
  function verseLines(b) {
    var out = [];
    tlines.forEach(function(l, i) {
      if (l.bi === b) out.push(i);
    });
    return out;
  }
  function subj() {
    var T = cur(), nb = tlines.length ? tlines[tlines.length - 1].bi + 1 : 0;
    function words(ix2) {
      var w2 = [];
      ix2.forEach(function(i) {
        tlines[i].segs.forEach(function(x) {
          if (x.w) w2.push({ s: x.s, n: x.n, li: i, key: keyOf(x.s, T.lang) });
        });
      });
      return w2;
    }
    if (span) {
      var parts = [], ix = [], w = [];
      tlines.forEach(function(l, i) {
        var on = false, buf = "", pend = "";
        l.segs.forEach(function(x) {
          if (x.w && x.n >= span.a && x.n <= span.b) {
            buf += (on ? pend : "") + x.s;
            pend = "";
            on = true;
            w.push({ s: x.s, n: x.n, li: i, key: keyOf(x.s, T.lang) });
          } else if (on) pend += x.s;
        });
        if (on) {
          parts.push(buf);
          ix.push(i);
        }
      });
      if (w.length) return {
        kind: "span",
        what: "passage",
        ix,
        words: w,
        text: parts.join("\n"),
        sig: "S|" + w.map(function(x) {
          return x.key;
        }).join(" "),
        label: "Selection \xB7 " + w.length + " terms \xB7 " + (ix.length > 1 ? "lines " + (ix[0] + 1) + "\u2013" + (ix[ix.length - 1] + 1) : "line " + (ix[0] + 1)),
        lit: false
      };
    }
    if (state.unit === "term") {
      if (!sel || !sel.key || sel.li == null || !tlines[sel.li] || !A.byKey.has(sel.key)) return null;
      var t = A.byKey.get(sel.key);
      return { kind: "term", what: "term", ix: [sel.li], words: words([sel.li]), text: t.form, ctx: tlines[sel.li].raw, sig: "T|" + sel.key + "|" + lineSig(tlines[sel.li], T), label: "Term \xB7 " + t.form + " \xB7 line " + (sel.li + 1), lit: false };
    }
    if (selLine == null || !tlines[selLine]) return null;
    if (state.unit === "verse") {
      var b = tlines[selLine].bi, vx = verseLines(b), a = vx[0], z = vx[vx.length - 1];
      return {
        kind: "verse",
        what: "verse",
        ix: vx,
        words: words(vx),
        text: vx.map(function(i) {
          return tlines[i].raw;
        }).join("\n"),
        sig: "V|" + vx.map(function(i) {
          return lineSig(tlines[i], T);
        }).join("|"),
        label: "Verse " + vlet(b) + " of " + vlet(nb - 1) + " \xB7 " + (a === z ? "line " + (a + 1) : "lines " + (a + 1) + "\u2013" + (z + 1)),
        lit: true
      };
    }
    return { kind: "line", what: "line", ix: [selLine], words: words([selLine]), text: tlines[selLine].raw, sig: lineSig(tlines[selLine], T), label: "Line " + (selLine + 1) + " of " + tlines.length, lit: true };
  }
  function renderText() {
    var T = cur(), box = $("#sheet"), n = 0, li = 0, bi = 0, gap = false, lastB = -1;
    if (!box) return;
    var above = layoutOf(T).above && A.terms.some(function(t) {
      var g = nabuCard(T, t.key);
      return g && g.r;
    });
    box.className = "sheet lang-" + T.lang + (above ? " rd" : "");
    box.dir = dirOf(T.lang);
    box.style.fontSize = T.size + "px";
    buildLines();
    if (!A.terms.length) {
      box.innerHTML = '<div class="note">No terms found when reading this as ' + LANGS[T.lang] + ". Open settings and change the language, or replace the text.</div>";
      return;
    }
    var S = subj(), hit = {}, son = selOn();
    if (S && S.lit) S.ix.forEach(function(i) {
      hit[i] = 1;
    });
    box.innerHTML = '<div class="tver"><span class="vlab">Title</span><button type="button" class="thead' + (S ? "" : " lhit") + '" data-act="pick-text" dir="auto">' + esc3(T.title) + (T.sub ? "<small>" + esc3(T.sub) + "</small>" : "") + "</button></div>" + A.lines.map(function(l) {
      if (l.type === "gap") return '<div class="' + (A.hasBig && l.n < 2 ? "gap1" : "gap2") + '"></div>';
      if (l.type === "label") return '<div class="label" dir="ltr">' + esc3(l.text) + "</div>";
      if (l.type === "aux") return T.helpers && !l.att ? '<div class="line aux" dir="auto">' + esc3(l.raw) + "</div>" : "";
      var my = li++;
      var inner = l.segs.map(function(x) {
        if (!x.w) return esc3(x.s);
        var k = keyOf(x.s, T.lang), t = A.byKey.get(k), g = nabuCard(T, k, x), st = nabuMark(T, k);
        var body = above && g && g.r ? "<ruby>" + esc3(x.s) + "<rt>" + esc3(g.r) + "</rt></ruby>" : esc3(x.s);
        x.n = n;
        return '<button type="button" class="t st' + st + (son && sel.key === k ? sel.n === n ? " hit" : " same" : "") + (span && n >= span.a && n <= span.b ? " insp" : "") + '" data-start="' + x.start + '" data-end="' + x.end + '" data-i="' + (t.rank - 1) + '" data-n="' + n++ + '" data-li="' + my + '">' + body + "</button>";
      }).join("");
      var translated = T.ltr ? nabuLineHelp(T, l) : null, tr = translated?.text || "";
      var help = T.helpers && l.help ? '<div class="help" dir="auto">' + l.help.map(esc3).join("<br>") + "</div>" : "";
      var vl = l.bi !== lastB ? '<button type="button" class="vl" data-verse="' + l.bi + '" dir="ltr" aria-label="Verse ' + vlet(l.bi) + '" title="Select this verse">' + vlet(l.bi) + "</button>" : "";
      lastB = l.bi;
      return vl + '<div class="line' + (hit[my] ? " lhit" : "") + '" data-line-row="' + my + '">' + (tr ? '<div class="ltr" dir="auto">' + esc3(tr) + '<small class="nabu-annotation">' + esc3(nabuAnnotationLabel(translated)) + "</small></div>" : "") + '<button type="button" class="ln" data-line="' + my + '" aria-label="Line ' + (my + 1) + '" title="Select this line">' + (my + 1) + "</button>" + inner + help + "</div>";
    }).join("");
  }
  function paintSpan(a, b) {
    document.querySelectorAll("#sheet .t").forEach(function(e) {
      var n = +e.dataset.n;
      e.classList.toggle("insp", a != null && n >= a && n <= b);
    });
  }
  function markHits() {
    document.querySelectorAll(".t.hit,.t.same").forEach(function(e) {
      e.classList.remove("hit", "same");
    });
    document.querySelectorAll(".line.lhit").forEach(function(e) {
      e.classList.remove("lhit");
    });
    paintSpan(span ? span.a : null, span ? span.b : null);
    var S = subj(), th = document.querySelector("#sheet .thead");
    if (th) th.classList.toggle("lhit", !S);
    if (S && S.lit) S.ix.forEach(function(i2) {
      var r = document.querySelector('[data-line-row="' + i2 + '"]');
      if (r) r.classList.add("lhit");
    });
    if (!selOn() || !A.byKey.has(sel.key)) return;
    var i = A.byKey.get(sel.key).rank - 1;
    document.querySelectorAll('.t[data-i="' + i + '"]').forEach(function(e) {
      e.classList.add(+e.dataset.n === sel.n ? "hit" : "same");
    });
  }
  function head(k, v) {
    var T = cur(), x = VIEWS.filter(function(y) {
      return y[0] === v;
    })[0];
    var pen = v === "text" ? 'data-act="edit-text" aria-label="Edit the text" title="Edit the text"' : 'data-act="open-layout" data-v="' + v + '" aria-label="Edit the card layout" title="Edit the card layout"';
    var arrow = narrow() ? "\u2304" : state.flip ? "\u203A" : "\u2039";
    return (v === "card" ? '<button class="ib hideb" data-act="hide" data-v="' + k + '" aria-label="Hide the Dictionary" title="Hide the Dictionary">' + arrow + "</button>" : "") + '<span class="vname">' + x[2] + " " + x[1] + '</span><span class="tools">' + (v === "text" ? '<span class="zoomc" role="group" aria-label="Text size"><button class="zb" data-act="zoom-step" data-d="-1" aria-label="Smaller text" title="Smaller text">\u2212</button><button class="zl" id="zoomb" data-act="zoom-loop" aria-label="Text size" title="Text size: tap to step through">' + zoomPct(T) + '%</button><button class="zb" data-act="zoom-step" data-d="1" aria-label="Larger text" title="Larger text">+</button></span>' : "") + '<button class="ib penb" ' + pen + ">" + ICON_PEN + "</button></span>";
  }
  function shell(v) {
    if (v === "text") return '<div class="text" id="text"><div class="sheet" id="sheet"></div></div>';
    var id = { card: "card", line: "lineb" }[v], f = { card: "cardf", line: "linef" }[v];
    return '<div class="vbody card" id="' + id + '"></div><div class="vfoot" id="' + f + '"></div>';
  }
  function slotHtml(k, nw) {
    var v = state.slots[k];
    if (k !== "C" && state.hid[k])
      return '<div class="rail ' + (state.flip && !nw ? "r" : "l") + '" data-slot="' + k + '"><button class="ib" data-act="show" data-v="' + k + '" aria-label="Show the Dictionary" title="Show the Dictionary">' + (nw ? "\u2303" : state.flip ? "\u2039" : "\u203A") + "</button><span>" + vname(v) + "</span></div>";
    return '<section class="slot s-' + k + " v-" + v + '" data-slot="' + k + '" data-view="' + v + '"><div class="cp-h">' + head(k, v) + "</div>" + shell(v) + "</section>";
  }
  function renderMain() {
    var main = $("#main"), old = $("#text"), keep = old ? old.scrollTop : 0, nw = narrow();
    focus = "";
    main.classList.toggle("flip", !!state.flip && !nw);
    main.innerHTML = slotHtml("L", nw) + '<div class="mid">' + slotHtml("C", nw) + "</div>";
    renderText();
    renderCard();
    renderLine();
    renderProg();
    if ($("#text")) $("#text").scrollTop = keep;
  }
  function showView(v) {
    var k = slotOf(v);
    if (narrow() && k === "R") {
      if (focus !== k) {
        focus = k;
        renderMain();
        return true;
      }
      return false;
    }
    if (k !== "C" && state.hid[k] && focus !== k) {
      state.hid[k] = false;
      save();
      renderMain();
      return true;
    }
    return false;
  }
  function swapSlots(a, b) {
    if (!a || !b || a === b) return;
    state.flip = !state.flip;
    save();
    renderMain();
  }
  function needsCard(t) {
    var g = nabuCard(cur(), t.key);
    return !g || g.v !== CARDV;
  }
  function renderProg() {
    var el = $("#prog"), T = cur();
    if (!A || !T) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    var y = tallyOf(T, A);
    var st = sel && sel.key && A.byKey.has(sel.key) ? A.byKey.get(sel.key) : null, sst = st ? T.status[st.key] || 0 : 2;
    var k = A.total ? y.knownTok / A.total * 100 : 0, l = A.total ? y.learnTok / A.total * 100 : 0, p = 0;
    if (st && sst !== 2) {
      p = st.count / A.total * 100;
      if (sst === 1) l = Math.max(0, l - p);
    }
    var need = A.terms.filter(needsCard).length, kr = Math.round(k);
    var countLabel = y.knownTok + " of " + A.total + " word occurrences marked Known";
    var h = '<button class="hbar" data-act="open-study" aria-label="' + kr + ' percent of tokens manually marked Known. Open Study" title="' + esc3(countLabel) + '"><i class="p2" style="width:' + k.toFixed(2) + '%"></i><i class="pp" style="width:' + p.toFixed(2) + "%" + (p ? "" : ";border:0") + '"></i><i class="p1" style="width:' + l.toFixed(2) + '%"></i><span class="nabu-count">' + esc3(countLabel) + "</span></button>";
    var s2 = "";
    if (busy) s2 = "Writing cards, " + busy.done + " of " + busy.total;
    else if (ltBusy) s2 = "Translating lines, " + ltBusy.done + " of " + ltBusy.total;
    else if (errMsg) s2 = '<span class="err">' + esc3(errMsg) + "</span> " + (need && sampleState === "ready" ? '<button class="btn sm" data-act="prepare">Try again</button>' : "");
    else if (need && sampleState === "ready") s2 = '<button class="btn sm" data-act="prepare">Write ' + need + " cards</button>";
    else if (need && sampleState === "none") s2 = "";
    if (s2) h += '<span class="pstat">' + s2 + "</span>";
    el.innerHTML = h;
  }
  function row(dt, dd) {
    return '<dl class="subs"><dt>' + dt + "</dt><dd>" + dd + "</dd></dl>";
  }
  function orderOf(L) {
    if (!L.order) L.order = SIDEKEYS.slice();
    L.order = L.order.filter(function(k) {
      return SIDEKEYS.indexOf(k) >= 0;
    });
    SIDEKEYS.forEach(function(k) {
      if (L.order.indexOf(k) < 0) L.order.push(k);
    });
    return L.order;
  }
  function padHtml(st, on, act) {
    var dis = on ? "" : " disabled", a = act || "status", s = act ? "study-step" : "step";
    return '<div class="pad"><button class="btn v1" title="Mark this form for Study throughout this text" data-act="' + a + '" data-v="1" aria-pressed="' + (on && st === 1) + '"' + dis + ">" + (on && st === 1 ? "\u2190 Study \u2713" : "\u2190 Study") + '</button><span class="ud"><button class="btn" data-act="' + s + '" data-v="-1" aria-label="Previous term" title="Previous term">\u2191</button><button class="btn" data-act="' + s + '" data-v="1" aria-label="Next term" title="Next term">\u2193</button></span><button class="btn v2" title="Mark this form Known throughout this text" data-act="' + a + '" data-v="2" aria-pressed="' + (on && st === 2) + '"' + dis + ">" + (on && st === 2 ? "Known \u2713 \u2192" : "Known \u2192") + "</button></div>";
  }
  function formsHtml(T, g) {
    var dir = dirOf(T.lang), forms = (g.d || []).filter(function(x) {
      return x && x.v;
    }), fr = "";
    if (g.root) fr += "<div>" + esc3(g.root) + (g.rm ? " \xB7 " + esc3(g.rm) : "") + "</div>";
    if (forms.length) fr += '<div class="d-parts">' + forms.map(function(x) {
      return '<span class="d-p"><small>' + esc3(x.k) + '</small><span dir="' + dir + '">' + esc3(x.v) + "</span></span>";
    }).join("") + "</div>";
    return fr;
  }
  var ICON_SAY = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M2.5 6.2h2.3L8 3.5v9L4.8 9.8H2.5z" fill="currentColor"/><path d="M10.3 5.6a3.4 3.4 0 0 1 0 4.8M12.2 3.9a5.8 5.8 0 0 1 0 8.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  var SPEAK = { Italian: "it-IT", French: "fr-FR", German: "de-DE", Spanish: "es-ES", Portuguese: "pt-PT", English: "en-GB", Arabic: "ar-SA", Chinese: "zh-CN", Russian: "ru-RU", Japanese: "ja-JP", Korean: "ko-KR", Dutch: "nl-NL", Greek: "el-GR", Turkish: "tr-TR" };
  function canSay() {
    try {
      return "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
    } catch (e) {
      return false;
    }
  }
  function sayTerm(key) {
    key = key || sel && sel.key;
    if (!key || !A || !canSay()) return;
    var T = cur(), t = A.byKey.get(key);
    if (!t) return;
    try {
      var range = layoutOpen === "study" ? studyRange(T, key) : sel?.key === key ? nabuSelectedRange() : t.occurrences[0];
      var spoken = range ? T.text.slice(range.start, range.end) : t.form, epoch = nabuClient.epoch;
      var u = new SpeechSynthesisUtterance(spoken), code = SPEAK[T.language] || (T.lang === "ar" ? "ar-SA" : T.lang === "zh" ? "zh-CN" : "");
      if (code) u.lang = code;
      u.onstart = function() {
        if (epoch === nabuClient.epoch && range && cur()?.id === T.id) nabuRecordExposure(range, T, true, "audio", "device-speech", "device:" + sourceDigest([code, spoken]), crypto.randomUUID());
      };
      u.rate = 0.85;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {
    }
  }
  function sayBtn(preview) {
    var ok = canSay();
    return '<button class="ib say" ' + (preview ? "disabled" : 'data-act="say"') + (ok || preview ? "" : " disabled") + ' aria-label="Hear the term as it appears" title="' + (ok ? "Hear the term as it appears (your device\u2019s voice for now)" : "Sound comes later: the term as it appears") + '">' + ICON_SAY + "</button>";
  }
  var SCRV = 14;
  var ICON_PLAY = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6.7 5.4v5.2L10.9 8z" fill="currentColor"/></svg>';
  var ICON_LINK = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.8-.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  function selOn() {
    return !!sel && !!sel.key && state.unit === "term" && !span;
  }
  function nil() {
    return '<span class="nil">\u2014</span>';
  }
  function piecesHtml(dir, p) {
    return '<div class="pcs">' + p.map(function(x) {
      return '<b dir="' + dir + '">' + esc3(x.s) + "</b><span>" + esc3(x.m) + "</span>";
    }).join("") + "</div>";
  }
  function subjTr(T, S) {
    if (S.kind === "line") {
      const help = nabuLineHelp(T, tlines[S.ix[0]]);
      if (help) return help.text;
    }
    return nabuAnalysis(T, S)?.m || "";
  }
  var ICON_ENTER = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M13 3.5v4a2 2 0 0 1-2 2H4M6.8 6.6L3.8 9.5l3 2.9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var KL = "";
  var layoutBack = "";
  function keyTerm(T, L, t, g, o) {
    var dir = dirOf(T.lang), S = L.sides, pv = o.preview;
    function on(k) {
      return S[k] === "front" || o.full && S[k] === "back";
    }
    function num(k) {
      return pv ? '<i class="num">' + NUM[k] + "</i>" : "";
    }
    var say = on("sound") ? '<span class="c-say">' + num("sound") + sayBtn(pv) + "</span>" : "";
    var tr = on("meaning") ? '<div class="kc-tr c-m">' + num("meaning") + (g ? esc3(g.m || "") : "") + "</div>" : "";
    var bits = [], tag = g ? gramTag(g) : "";
    if (on("tr") && g && g.r) bits.push('<span class="c-read">' + num("tr") + esc3(g.r) + (g.h ? " \xB7 " + esc3(g.h) : "") + "</span>");
    if (on("lemma") && tag) bits.push('<span class="kc-tag">' + num("lemma") + esc3(tag) + "</span>");
    var msg = g ? "" : busy ? "Its card is being written\u2026" : sampleState === "pending" ? "Checking help availability\u2026" : sampleState === "ready" ? "Choose Generate for this occurrence." : "No contextual card for this occurrence.";
    return '<div class="kc k-term"><div class="kc-a"><div class="c-line">' + (pv ? '<i class="num">1</i>' : "") + '<div class="c-form lang-' + T.lang + '" dir="' + dir + '">' + esc3(t.form) + "</div>" + say + "</div>" + tr + '</div><div class="kc-b"><span class="kc-bt"' + (tag ? ' title="' + esc3(tag) + '"' : "") + ">" + (bits.join('<i class="sep">\xB7</i>') || '<span class="small">' + (msg || "&nbsp;") + "</span>") + "</span>" + (pv || o.full ? "" : KL) + "</div></div>";
  }
  function keyPassage(T, S) {
    var dir = dirOf(T.lang), tr = subjTr(T, S), whole = S.kind === "text";
    var wait = trErr || (whole ? "Select a passage or open the full card." : "Open the full card for contextual help.");
    return '<div class="kc k-pass"><div class="kc-text' + (whole ? "" : " lang-" + T.lang) + '" dir="' + (whole ? "auto" : dir) + '">' + esc3(whole ? T.title : S.text.replace(/\n/g, " / ")) + '</div><div class="kc-tr2 c-m">' + (tr ? esc3(tr) : '<span class="small">' + esc3(wait) + "</span>") + '</div><div class="kc-b"><span class="kc-bt"><span class="small">' + esc3(S.label) + "</span></span>" + KL + "</div></div>";
  }
  function fullTerm(T, L, t, g, o) {
    var dir = dirOf(T.lang), S = L.sides, H = {}, out = keyTerm(T, L, t, g, { full: true, preview: o.preview });
    if (g) {
      H.root = formsHtml(T, g);
      H.form = g.p && g.p.length > 1 ? piecesHtml(dir, g.p) : "";
      H.context = g.c ? esc3(g.c) : "";
    }
    H.image = "";
    H.note = '<input class="note-in" type="text" ' + (o.preview ? "disabled" : 'id="note-in" data-act="note"') + ' value="' + esc3(o.preview ? "" : nabuNote(T, t.key)) + '" placeholder="My note: a correction or a reminder">';
    var LAB = { image: "Image", root: "Forms", form: "Grammar", context: "Interpretation", note: "My note" };
    orderOf(L).forEach(function(k) {
      if (!LAB[k] || S[k] === "off" || k === "image" && !H.image) return;
      out += '<div class="frow">' + (o.preview ? '<i class="num">' + NUM[k] + "</i>" : "") + row(LAB[k], H[k] || nil()) + "</div>";
    });
    return out;
  }
  function renderCard() {
    var el = $("#card"), ft = $("#cardf"), T = cur();
    if (!el) return;
    var L = layoutOf(T), S = scribeSubj(), pad = L.pad !== false, wrap = '<div class="kwrap" role="button" tabindex="0" data-act="open-scribe" title="Open the full view">';
    if (S.kind === "term") {
      var t = { ...A.byKey.get(sel.key), form: S.text }, g = nabuCard(T, t.key, S);
      el.innerHTML = wrap + keyTerm(T, L, t, g, {}) + "</div>";
      ft.innerHTML = pad ? padHtml(nabuMark(T, t.key), true) : "";
      ft.hidden = !pad;
      return;
    }
    el.innerHTML = wrap + keyPassage(T, S) + "</div>";
    ft.hidden = false;
    if (S.kind === "text") ft.innerHTML = '<div class="nav2"><button class="btn" disabled>\u2039 Line before</button><button class="btn" data-act="line-first">First line \u203A</button></div>';
    else if (S.kind === "span") ft.innerHTML = '<div class="nav2"><button class="btn" data-act="span-clear">Clear the selection</button><button class="btn" data-act="open-scribe">Open the full view</button></div>';
    else {
      var a = S.ix[0], z = S.ix[S.ix.length - 1], vs = S.kind === "verse";
      ft.innerHTML = '<div class="nav2"><button class="btn" data-act="line-step" data-v="-1"' + (a > 0 ? "" : " disabled") + ">" + (vs ? "\u2039 Verse before" : "\u2039 Line before") + '</button><button class="btn" data-act="line-step" data-v="1"' + (z < tlines.length - 1 ? "" : " disabled") + ">" + (vs ? "Next verse \u203A" : "Next line \u203A") + "</button></div>";
    }
  }
  function subjRes(T, S) {
    return nabuAnalysis(T, S);
  }
  function growAsk(b) {
    if (!b) return;
    b.style.height = "auto";
    b.style.height = Math.min(b.scrollHeight + 2, 150) + "px";
  }
  function textSubj() {
    var T = cur(), nb = tlines.length ? tlines[tlines.length - 1].bi + 1 : 0;
    return { kind: "text", what: "text", ix: [], words: [], text: T.text, start: 0, end: T.text.length, sig: "text:0:" + T.text.length + ":" + nabuOutput(), label: "The whole text \xB7 " + tlines.length + " lines" + (nb > 1 ? " \xB7 " + nb + " verses" : ""), lit: false };
  }
  function scribeSubj() {
    return subj() || textSubj();
  }
  function renderLine() {
    var b = $("#lineb"), ft = $("#linef");
    if (!b) return;
    var T = cur(), L = layoutOf(T), S = scribeSubj(), old = $("#ask-in"), draft = old ? old.value : "", hadFocus = old && document.activeElement === old, dir = dirOf(T.lang);
    var can = sampleState === "ready", R = subjRes(T, S), qa = nabuQuestions(T, S), h = "", whole = S.kind === "text", SS = L.sides;
    var ask = '<div class="askrow"><textarea id="ask-in" rows="1" data-ask="1" placeholder="Ask the Scribe anything about this" aria-label="Your question to the Scribe"' + (can ? "" : " disabled") + '></textarea><button class="btn primary askb" data-act="ask-send" aria-label="Ask the Scribe" title="Ask the Scribe (Enter)"' + (can && !chatBusy ? "" : " disabled") + ">" + ICON_ENTER + "</button></div>";
    if (S.kind === "term") {
      var t = A.byKey.get(sel.key);
      h += '<div class="fullc">' + fullTerm(T, L, { ...t, form: S.text }, nabuCard(T, t.key, S), {}) + "</div>";
    } else {
      var tr = subjTr(T, S), nb = tlines.length ? tlines[tlines.length - 1].bi + 1 : 0, help = [], byLine = {};
      var wait = trErr ? '<span class="err">' + esc3(trErr) + "</span>" : trBusy ? '<span class="small">Writing\u2026</span>' : nil();
      S.ix.forEach(function(i) {
        if (tlines[i].help) help = help.concat(tlines[i].help);
      });
      S.words.forEach(function(w) {
        (byLine[w.li] = byLine[w.li] || []).push(w);
      });
      var chips = Object.keys(byLine).map(function(i) {
        return '<div class="chips" dir="' + dir + '">' + byLine[i].map(function(w) {
          var tt = A.byKey.get(w.key), g = nabuCard(T, w.key, tlines[w.li].segs.find((x) => x.w && x.n === w.n)), st = nabuMark(T, w.key);
          return '<button class="chip st' + st + " lang-" + T.lang + '" data-act="chip" data-i="' + (tt.rank - 1) + '" data-n="' + w.n + '" data-li="' + w.li + '">' + esc3(w.s) + (SS.tr !== "off" && g && g.r ? "<small>" + esc3(g.r) + "</small>" : "") + "</button>";
        }).join("") + "</div>";
      }).join("");
      h += '<div class="fullc"><div class="kc-full' + (whole ? "" : " lang-" + T.lang) + '" dir="' + (whole ? "auto" : dir) + '">' + (whole ? esc3(T.title) + (T.sub ? "<small> \xB7 " + esc3(T.sub) + "</small>" : "") : esc3(S.text).replace(/\n/g, "<br>")) + "</div>" + (span ? '<div><button class="tag fl1" data-act="span-clear" title="Clear the selection">Selection \xD7</button></div>' : "") + '<div class="frow">' + row(whole ? "In short" : "Translation", tr ? '<span class="l-m">' + esc3(tr) + "</span>" : wait) + "</div>" + (whole ? '<div class="frow">' + row("Structure", esc3((nb > 1 ? nb + " verses \xB7 " : "") + tlines.length + " lines \xB7 " + A.terms.length + " different terms")) + "</div>" : "") + (!whole && SS.chips !== "off" && chips ? '<div class="frow">' + row("Terms", chips) + "</div>" : "") + (SS.context !== "off" ? '<div class="frow">' + row("Interpretation", R && R.i ? esc3(R.i) : R ? nil() : wait) + "</div>" : "") + (!whole && SS.help !== "off" && help.length ? '<div class="frow">' + row("From the text", '<div class="c-help" dir="auto">' + help.map(esc3).join("<br>") + "</div>") + "</div>" : "") + "</div>";
    }
    if (R) h += '<p class="nabu-annotation">' + esc3(nabuAnnotationLabel(R)) + "</p>";
    if (R?.m && S.kind !== "term" && R.m !== subjTr(T, S)) h += "<p>" + esc3(R.m) + "</p>";
    if (lineErr) h += '<div class="err">' + esc3(lineErr) + "</div>";
    if (qa.length || chatBusy) h += '<div class="chat">' + qa.map(function(x) {
      return '<div class="q"><small>' + esc3(x._nabu?.contextScope === "topic" ? "General discussion" : "About this source") + "</small><br>" + esc3(x.q) + '</div><div class="a">' + esc3(x.a) + "</div><small>" + esc3(nabuAnnotationLabel(x)) + "</small>";
    }).join("") + (chatBusy ? '<div class="small">Thinking\u2026</div>' : "") + "</div>";
    var keep = b.scrollTop, same = b.dataset.sig === S.sig;
    b.innerHTML = h;
    b.dataset.sig = S.sig;
    var nav = "";
    if (S.kind === "line" || S.kind === "verse") {
      var a = S.ix[0], z = S.ix[S.ix.length - 1], vs = S.kind === "verse";
      nav = '<div class="nav2"><button class="btn" data-act="line-step" data-v="-1"' + (a > 0 ? "" : " disabled") + ">" + (vs ? "\u2039 Verse before" : "\u2039 Line before") + '</button><button class="btn" data-act="line-step" data-v="1"' + (z < tlines.length - 1 ? "" : " disabled") + ">" + (vs ? "Next verse \u203A" : "Next line \u203A") + "</button></div>";
    }
    var scopeOptions = [["selection", "Selected text only"], ["line", "Include the surrounding line"], ["nearby", "Include nearby text (up to 8,000 text units)"], ["topic", "Discuss the selection as a general topic"]];
    var sourceControls = '<label class="nabu-scope-control">Context for this request <select id="nabu-scribe-scope">' + scopeOptions.map((o) => '<option value="' + o[0] + '"' + (scribeScope === o[0] ? " selected" : "") + ">" + o[1] + "</option>").join("") + "</select></label>";
    var generate = can && S.kind !== "term" ? '<button class="btn sm" data-nabu="passage-help">Explain this selection</button>' : "";
    ft.innerHTML = sourceControls + ask + generate + nav;
    var box = $("#ask-in");
    if (box) {
      box.value = draft;
      growAsk(box);
      if (hadFocus) box.focus();
    }
    b.scrollTop = chatBusy || same && qa.length && keep > 0 ? b.scrollHeight : same ? keep : 0;
  }
  function pickText() {
    var was = !subj();
    sel = null;
    selLine = null;
    span = null;
    lineErr = "";
    trErr = "";
    if (!showCard()) {
      markHits();
      renderCard();
      renderProg();
      renderLine();
    }
    if (was && layoutOpen !== "scribe") openScribe();
  }
  function openScribe() {
    if (!A) return;
    drop = "";
    layoutOpen = "scribe";
    renderDrops();
    renderLayout();
  }
  function refresh() {
    renderText();
    renderCard();
    renderLine();
    renderProg();
  }
  function previewTerm(T) {
    if (!A) return null;
    if (sel && sel.key && nabuCard(T, sel.key, nabuSelectedRange()) && A.byKey.has(sel.key)) return A.byKey.get(sel.key);
    var best = null, score = -1;
    A.terms.forEach(function(t) {
      var g = nabuCard(T, t.key);
      if (!g) return;
      var s = (g.r ? 1 : 0) + (g.l ? 1 : 0) + (g.root ? 1 : 0) + (g.f ? 1 : 0) + (g.c ? 1 : 0) + (g.p && g.p.length ? 2 : 0) + (g.d && g.d.length ? 1 : 0);
      if (s > score) {
        score = s;
        best = t;
      }
    });
    return best || A.terms[0] || null;
  }
  function nameOf(k) {
    return PARTS.filter(function(p) {
      return p[2] === k;
    })[0];
  }
  function cardLayoutBody(T) {
    var L = layoutOf(T), t = previewTerm(T), g = t && nabuCard(T, t.key), ord = orderOf(L), dir = dirOf(T.lang), S = L.sides;
    var gp = g || { r: "transliteration", m: "translation", l: "headword", pos: "noun (m)", d: [{ k: "sing.", v: "\u2026" }, { k: "pl.", v: "\u2026" }], root: "", rm: "", f: "what this exact form is", c: "how it works in its line, and what it means there", p: [{ s: "stem-", m: "stem of the headword" }, { s: "-ending", m: "what the ending marks" }] };
    var PLACE = { meaning: "(right of the term)", lemma: "(under the term)", sound: "(beside the term)", tr: "(under the term)" };
    var zones = ZONES.map(function(z) {
      var keys = ord.filter(function(k) {
        return S[k] === z[0];
      });
      var rows = (z[0] === "front" ? '<div class="mrow"><i class="num">1</i><span class="ml">Term</span><span class="always">always first</span></div>' : "") + keys.map(function(k, i) {
        var p = nameOf(k);
        return '<div class="mrow" draggable="true" data-k="' + k + '"><i class="num">' + p[0] + '</i><span class="grip" aria-hidden="true">\u22EE\u22EE</span><span class="ml">' + p[1] + (z[0] === "front" && PLACE[k] ? " <em>" + PLACE[k] + "</em>" : "") + (SCOPE[k] !== "all" ? ' <i class="scope">' + SCOPE[k] + "</i>" : "") + '</span><span class="mv"><button data-act="part-nudge" data-k="' + k + '" data-v="-1" aria-label="Move up"' + (i ? "" : " disabled") + '>\u2191</button><button data-act="part-nudge" data-k="' + k + '" data-v="1" aria-label="Move down"' + (i < keys.length - 1 ? "" : " disabled") + '>\u2193</button></span><span class="seg3" role="group">' + [["front", "Key"], ["back", "Full"], ["off", "Hide"]].map(function(o) {
          return '<button data-act="side" data-k="' + k + '" data-v="' + o[0] + '" aria-pressed="' + (S[k] === o[0]) + '"' + (o[0] === "front" && !KEYCAP[k] ? ' disabled title="Too long for the key card"' : "") + ">" + o[1] + "</button>";
        }).join("") + "</span></div>";
      }).join("");
      return '<div class="zone z-' + z[0] + '" data-zone="' + z[0] + '"><div class="zh"><b>' + z[1] + '</b><span class="small">' + z[2] + "</span></div>" + (rows || '<div class="small">Drag a part here.</div>') + "</div>";
    }).join("");
    var l0 = tlines[0], ltr = l0 ? lineTr(T, l0) : "", pass = "";
    if (l0) {
      var hp = l0.help && l0.help.length;
      pass = '<div class="kc k-pass"><div class="kc-text lang-' + T.lang + '" dir="' + dir + '">' + esc3(l0.raw) + '</div><div class="kc-tr2 c-m"><i class="num">5</i>' + esc3(ltr || "translation") + "</div></div>" + (S.chips !== "off" ? '<div class="frow"><i class="num">12</i>' + row("Terms", '<div class="chips" dir="' + dir + '">' + l0.segs.filter(function(x) {
        return x.w;
      }).map(function(x) {
        return '<button class="chip lang-' + T.lang + '" disabled>' + esc3(x.s) + "</button>";
      }).join("") + "</div>") + "</div>" : "") + (S.context !== "off" ? '<div class="frow"><i class="num">9</i>' + row("Interpretation", '<span class="small">what it means beyond its literal words</span>') + "</div>" : "") + (S.help !== "off" && hp ? '<div class="frow"><i class="num">13</i>' + row("From the text", '<div class="c-help" dir="auto">' + l0.help.map(esc3).join("<br>") + "</div>") + "</div>" : "");
    }
    return '<div class="mprev"><div class="small">' + (g ? "Preview" : "Preview (no card written yet, placeholders shown)") + '</div><div class="pvcard"><div class="pvdiv z-front">A term \xB7 key card</div>' + (t ? keyTerm(T, L, t, gp, { preview: true }) : "") + '<div class="pvdiv z-back">A term \xB7 full view</div>' + (t ? fullTerm(T, L, t, gp, { preview: true }) : "") + '<div class="pvdiv">A line, a verse or the text \xB7 key card, then full view</div>' + pass + (L.pad !== false ? '<div class="pvdiv">Fixed at the bottom</div><div class="pv"><i class="num">10</i><div>' + padHtml(0, false) + "</div></div>" : "") + '</div></div><div class="msel">' + zones + '<div class="mrow' + (L.pad === false ? " off" : "") + '"><i class="num">10</i><span class="ml">Your call <em>(fixed at the bottom)</em> <i class="scope">term</i></span><span class="seg3" role="group"><button data-act="pad-set" data-v="1" aria-pressed="' + (L.pad !== false) + '">Show</button><button data-act="pad-set" data-v="0" aria-pressed="' + (L.pad === false) + '">Hide</button></span></div></div>';
  }
  function termRows() {
    var T = cur(), U = A.terms.length, s = state.lsort, list = A.terms.slice(), q = lq.trim().toLowerCase(), lf = state.lf, LY = listLay();
    var cols = LY.cols.filter(function(c) {
      return c === "form" || !LY.off[c];
    });
    if (s === "read") list.sort(function(a, b) {
      return a.first - b.first;
    });
    else if (s === "az") list.sort(function(a, b) {
      return a.form.localeCompare(b.form);
    });
    else if (s === "state") list.sort(function(a, b) {
      return (T.status[a.key] || 0) - (T.status[b.key] || 0) || a.rank - b.rank;
    });
    if (state.lrev) list.reverse();
    if (lf != null) list = list.filter(function(t) {
      return nabuMark(T, t.key) === lf;
    });
    if (q) list = list.filter(function(t) {
      var g = nabuCard(T, t.key) || {};
      return (t.form + " " + (g.r || "") + " " + (g.m || "") + " " + (g.l || "")).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) return '<div class="small" style="padding:10px 6px">No terms match.</div>';
    var firstLine = {};
    tlines.forEach(function(l, i) {
      l.segs.forEach(function(x) {
        if (x.w) {
          var k = keyOf(x.s, T.lang);
          if (firstLine[k] == null) firstLine[k] = i;
        }
      });
    });
    var h = "<table><tr>" + cols.map(function(c) {
      return "<th>" + LCOLS.filter(function(x) {
        return x[0] === c;
      })[0][1] + "</th>";
    }).join("") + "</tr>";
    list.forEach(function(t) {
      var g = nabuCard(T, t.key) || {}, st = nabuMark(T, t.key), fl = firstLine[t.key];
      h += '<tr class="jump' + (sel && sel.key === t.key ? " cur" : "") + '" data-i="' + (t.rank - 1) + '">' + cols.map(function(c) {
        if (c === "form") return '<td class="f lang-' + T.lang + '">' + esc3(t.form) + "</td>";
        if (c === "tr") return '<td class="r">' + esc3(g.r || "") + "</td>";
        if (c === "m") return '<td class="r">' + esc3(g.m || "") + "</td>";
        if (c === "l") return '<td class="r">' + esc3(g.l || "") + "</td>";
        if (c === "pos") return '<td class="r">' + esc3(g.pos || "") + "</td>";
        if (c === "forms") return '<td class="r">' + esc3((g.root ? g.root + " \xB7 " : "") + (g.d || []).map(function(x) {
          return x.v;
        }).join(", ")) + "</td>";
        if (c === "f") return '<td class="r">' + esc3(g.f || "") + "</td>";
        if (c === "count") return '<td class="n">' + t.count + "\xD7</td>";
        if (c === "share") return '<td class="n">' + (t.count / A.total * 100).toFixed(1) + "%</td>";
        if (c === "line") return '<td class="n">' + (fl != null ? fl + 1 : "") + "</td>";
        if (c === "verse") return '<td class="n">' + (fl != null ? vlet(tlines[fl].bi) : "") + "</td>";
        return '<td class="r"><span class="dot d' + st + '"></span> ' + STATES[st] + "</td>";
      }).join("") + "</tr>";
    });
    return h + "</table>";
  }
  function lineRows() {
    var T = cur();
    return "<table><tr><th>Line</th><th>Verse</th><th>Text</th><th>Translation</th><th>Analysed</th></tr>" + tlines.map(function(l, i) {
      var R = nabuAnalysis(T, { kind: "line", sig: lineSig(l, T), start: l.start, end: l.end, ix: [i] });
      return '<tr class="lrow" data-line="' + i + '"><td class="n">' + (i + 1) + '</td><td class="n">' + vlet(l.bi) + '</td><td class="f lang-' + T.lang + '" dir="' + dirOf(T.lang) + '">' + esc3(l.raw) + '</td><td class="r">' + esc3(lineTr(T, l)) + '</td><td class="n">' + (R && R.v === SCRV ? "\u2713" : "") + "</td></tr>";
    }).join("") + "</table>";
  }
  function tableBody(T) {
    var s = state.lsort, lf = state.lf, rv = !!state.lrev, y = tallyOf(T, A), cnt = [y.unsorted, y.learn, y.known], LY = listLay();
    var tabs = '<span class="duo"><button data-act="table-tab" data-v="terms" aria-pressed="' + (tableTab === "terms") + '">Terms \xB7 ' + A.terms.length + '</button><button data-act="table-tab" data-v="lines" aria-pressed="' + (tableTab === "lines") + '">Lines \xB7 ' + tlines.length + "</button></span>";
    if (tableTab === "lines") return '<div class="tbl"><div class="lctl">' + tabs + '<div class="small">Every line as it was brought in, with its verse, its translation when one was written, and whether it was analysed. Tap a row to open that line.</div></div><div class="freq wide" id="ltable">' + lineRows() + "</div></div>";
    var sname = LSORTS.filter(function(x) {
      return x[0] === s;
    })[0][1];
    var dirLabel = { freq: rv ? "rarest first" : "most frequent first", read: rv ? "last to first" : "first to last", az: rv ? "Z to A" : "A to Z", state: rv ? "known first" : "unsorted first" }[s];
    var h = '<div class="tbl"><div class="lctl">' + tabs + '<div class="lsum"><button class="lbtn" data-act="lopen" data-v="filter" aria-expanded="' + (lopen === "filter") + '"><span class="small">Filter</span><span class="tag fl' + (lf == null ? "a" : lf) + '">' + (lf == null ? "All \xB7 " + A.terms.length : STATES[lf] + " \xB7 " + cnt[lf]) + '</span></button><button class="lbtn" data-act="lopen" data-v="sort" aria-expanded="' + (lopen === "sort") + '"><span class="small">Sort</span><span class="tag">' + sname + " " + (rv ? "\u2191" : "\u2193") + '</span><span class="small">' + dirLabel + '</span></button><button class="lbtn" data-act="lopen" data-v="cols" aria-expanded="' + (lopen === "cols") + '"><span class="small">Columns</span><span class="tag">' + LY.cols.filter(function(c) {
      return c === "form" || !LY.off[c];
    }).length + " of " + LCOLS.length + "</span></button></div>";
    if (lopen === "filter") h += '<div class="sorts"><button class="tag fla" data-act="lfilter" data-v="" aria-pressed="' + (lf == null) + '">All \xB7 ' + A.terms.length + "</button>" + [0, 1, 2].map(function(v) {
      return '<button class="tag fl' + v + '" data-act="lfilter" data-v="' + v + '" aria-pressed="' + (lf === v) + '">' + STATES[v] + " \xB7 " + cnt[v] + "</button>";
    }).join("") + "</div>";
    if (lopen === "sort") h += '<div class="sorts">' + LSORTS.map(function(x) {
      return '<button class="tag" data-act="lsort" data-v="' + x[0] + '" aria-pressed="' + (s === x[0]) + '">' + x[1] + "</button>";
    }).join("") + '<button class="tag" data-act="lrev" aria-pressed="' + rv + '" aria-label="Flip the order" title="Flip the order">' + (rv ? "\u2191" : "\u2193") + " Flip</button></div>";
    if (lopen === "cols") h += '<div class="sorts cols">' + LY.cols.map(function(c, i) {
      var nm = LCOLS.filter(function(x) {
        return x[0] === c;
      })[0][1], on = c === "form" || !LY.off[c];
      return '<span class="colp' + (on ? "" : " off") + '"><label><input type="checkbox" data-act="lcol" data-k="' + c + '"' + (on ? " checked" : "") + (c === "form" ? " disabled" : "") + ">" + nm + '</label><span class="mv"><button data-act="col-nudge" data-k="' + c + '" data-v="-1" aria-label="Move left"' + (i ? "" : " disabled") + '>\u2190</button><button data-act="col-nudge" data-k="' + c + '" data-v="1" aria-label="Move right"' + (i < LY.cols.length - 1 ? "" : " disabled") + ">\u2192</button></span></span>";
    }).join("") + "</div>";
    h += '<input class="lq" id="lq" type="search" data-act="lq" value="' + esc3(lq) + '" placeholder="Find a term or a translation" aria-label="Find in the table"></div><div class="freq wide" id="ltable">' + termRows() + "</div></div>";
    return h;
  }
  function inScope(l, scope) {
    return scope === "all" || scope.indexOf(l.bi) >= 0;
  }
  function scopeName(scope) {
    return scope === "all" ? "Full text" : (scope.length > 1 ? "Verses " : "Verse ") + scope.slice().sort(function(a, b) {
      return a - b;
    }).map(vlet).join(", ");
  }
  function studyQueue(mode, scope) {
    var T = cur(), seen = {}, out = [];
    tlines.forEach(function(l) {
      if (!inScope(l, scope)) return;
      l.segs.forEach(function(x) {
        if (!x.w) return;
        var k = keyOf(x.s, T.lang);
        if (seen[k]) return;
        seen[k] = 1;
        var st = nabuMark(T, k);
        if (st === (mode === "sort" ? 0 : mode === "study" ? 1 : 2)) out.push(k);
      });
    });
    return out;
  }
  var SMODES = [["sort", "Sort", "Go through the unsorted terms"], ["study", "Study", "The terms you marked Study"], ["revise", "Revise", "The terms you marked Known"]];
  function lineMarked(T, l, key) {
    var occurrence = studyRange(T, key);
    return l.segs.map(function(x) {
      return x.w && x.start === occurrence?.start ? "<mark>" + esc3(x.s) + "</mark>" : esc3(x.s);
    }).join("");
  }
  var SPARTS = [["sound", "Sound"], ["tr", "Transliteration"], ["meaning", "Translation"], ["tag", "Grammar tag"], ["forms", "Forms"], ["line", "Its line, with the term marked"], ["ltr", "Translation of that line"]];
  function studyRange(T, key) {
    var occurrences = studyOccurrences(T, key), wanted = study?.anchors?.[key] ?? (sel?.key === key ? nabuSelectedRange()?.start : null);
    return occurrences.find((x) => x.start === wanted) || occurrences[0];
  }
  function studyOccurrences(T, key) {
    return tlines.filter((l) => inScope(l, study?.scope || "all")).flatMap((l) => l.segs.filter((x) => x.w && keyOf(x.s, T.lang) === key));
  }
  function studyFace(T, key, side) {
    var S = state.slay.sides, g = nabuCard(T, key, studyRange(T, key)), dir = dirOf(T.lang), out = "";
    function on(k) {
      return S[k] === side;
    }
    if (on("tr") && g && g.r) out += '<span class="c-read">' + esc3(g.r) + "</span>";
    if (on("meaning")) out += g ? '<span class="c-m">' + esc3(g.m || "") + "</span>" : '<span class="small">Its card is not written yet.</span>';
    if (on("tag") && g && gramTag(g)) out += '<span class="c-lem">' + esc3(gramTag(g)) + "</span>";
    if (on("forms") && g) {
      var f = formsHtml(T, g);
      if (f) out += '<div class="ff">' + f + "</div>";
    }
    if (on("line") || on("ltr")) {
      var r = studyRange(T, key), li = tlines.findIndex((l2) => r && l2.start <= r.start && r.end <= l2.end), l = tlines[li], ltr = l ? lineTr(T, l) : "";
      if (l && (on("line") || ltr)) out += '<div class="sline">' + (on("line") ? '<div class="sl-t lang-' + T.lang + '" dir="' + dir + '">' + lineMarked(T, l, key) + "</div>" : "") + (on("ltr") && ltr ? '<div class="sl-m">' + esc3(ltr) + "</div>" : "") + (on("line") ? '<div class="small">line ' + (li + 1) + "</div>" : "") + "</div>";
    }
    return out;
  }
  function studyLayBody(T) {
    var S = state.slay.sides;
    return '<div class="sbody"><div class="small">What a flashcard shows before and after it is turned. The term is always on the front.</div><div class="mrow"><span class="ml">Term</span><span class="always">always on the front</span></div>' + SPARTS.map(function(p) {
      return '<div class="mrow' + (S[p[0]] === "off" ? " off" : "") + '"><span class="ml">' + p[1] + '</span><span class="seg3" role="group">' + [["front", "Front"], ["back", "Back"], ["off", "Hide"]].map(function(o) {
        return '<button data-act="slay" data-k="' + p[0] + '" data-v="' + o[0] + '" aria-pressed="' + (S[p[0]] === o[0]) + '">' + o[1] + "</button>";
      }).join("") + "</span></div>";
    }).join("") + '<div class="small">This is the first exercise. Others will be built the same way, from the parts of the term card.</div></div><div class="vfoot"><div class="nav2"><button class="btn" data-act="slay-reset">Back to the standard</button><button class="btn primary" data-act="study-edit">Done</button></div></div>';
  }
  function studyBody(T) {
    if (study.edit) return studyLayBody(T);
    var nb = tlines.length ? tlines[tlines.length - 1].bi + 1 : 0, sc = study.scope, dir = dirOf(T.lang);
    if (!study.mode) {
      var bar = '<div class="sscope"><button class="sbar" data-act="study-menu" aria-haspopup="true" aria-expanded="' + !!study.menu + '"><span class="small">Study</span><b>' + scopeName(sc) + "</b></button>";
      if (study.menu) {
        bar += '<div class="smenu" role="menu"><button class="sitem" role="menuitemradio" data-act="scope-all" aria-checked="' + (sc === "all") + '"><i class="box"></i><b>Full text</b><span class="small">' + tlines.length + " lines</span></button>";
        for (var b = 0; b < nb && nb > 1; b++) {
          var vx = verseLines(b), on = sc !== "all" && sc.indexOf(b) >= 0;
          bar += '<button class="sitem" role="menuitemcheckbox" data-act="scope-verse" data-v="' + b + '" aria-checked="' + on + '"><i class="box"></i><b>' + vlet(b) + '</b><span class="vsnip lang-' + T.lang + '" dir="' + dir + '">' + esc3(tlines[vx[0]].raw) + '</span><span class="small">' + (vx.length > 1 ? "lines " + (vx[0] + 1) + "\u2013" + (vx[vx.length - 1] + 1) : "line " + (vx[0] + 1)) + "</span></button>";
        }
        bar += '<div class="smend"><button class="btn sm" data-act="study-menu">Done</button></div></div>';
      }
      bar += "</div>";
      return '<div class="sbody">' + bar + SMODES.map(function(m) {
        var n2 = studyQueue(m[0], sc).length;
        return '<button class="sopt" data-act="study-mode" data-v="' + m[0] + '"' + (n2 ? "" : " disabled") + "><b>" + m[1] + '</b><span class="small">' + m[2] + '</span><span class="tag">' + n2 + "</span></button>";
      }).join("") + (confirmAct === "reset" ? '<div class="confirm srst"><span>Reset what you marked in this text? Cards and notes stay. This cannot be undone.</span><span><button class="btn danger" data-act="reset-yes">Reset</button> <button class="btn" data-act="confirm-no">Keep</button></span></div>' : '<div class="srst"><button class="txtbtn" data-act="reset-ask">Reset progress</button></div>') + "</div>";
    }
    var q = study.q, n = q.length, mn = SMODES.filter(function(m) {
      return m[0] === study.mode;
    })[0][1];
    var top = '<div class="srow"><b>' + mn + '</b><span class="small">' + scopeName(sc) + '</span><span class="small">' + (study.i < n ? study.i + 1 + " of " + n : n + " of " + n) + '</span><button class="btn undo" data-act="study-undo"' + (study.hist.length ? "" : " disabled") + ' title="Back to the last card, and take its mark off">\u21B6 Undo</button><button class="link" data-act="study-back">Change</button></div>';
    if (study.i >= n) {
      return '<div class="sbody">' + top + '<div class="fcard done"><b>Done.</b><p>Known: ' + study.k + " \xB7 Study: " + study.s + '</p></div></div><div class="vfoot"><div class="nav2"><button class="btn" data-act="study-back">Choose again</button><button class="btn primary" data-act="layout-close">Close</button></div></div>';
    }
    var key = q[study.i], t = A.byKey.get(key), st = nabuMark(T, key), SS = state.slay.sides;
    var uses = studyOccurrences(T, key), shown = studyRange(T, key), index2 = uses.findIndex((x) => x.start === shown?.start);
    if (uses.length > 1) top += '<button class="btn sm" data-act="study-use">Use ' + (index2 + 1) + " of " + uses.length + " \xB7 Next occurrence</button>";
    var front = studyFace(T, key, "front"), back = studyFace(T, key, "back"), hasBack = !!back || SS.sound === "back";
    var say = SS.sound === "front" || SS.sound === "back" && study.show ? '<button class="ib say" data-act="say" data-key="' + esc3(key) + '"' + (canSay() ? "" : " disabled") + ' aria-label="Hear the term as it appears" title="Hear the term as it appears">' + ICON_SAY + "</button>" : "";
    return '<div class="sbody">' + top + '<div class="fcard" role="button" tabindex="0" data-act="study-flip" aria-label="Turn the card"><span class="fterm"><span class="c-form lang-' + T.lang + '" dir="' + dir + '">' + esc3(t.form) + "</span>" + say + "</span>" + (front ? '<span class="fface">' + front + "</span>" : "") + (study.show ? back ? '<span class="fback">' + back + "</span>" : "" : hasBack ? '<span class="small">Tap to turn</span>' : "") + '</div></div><div class="vfoot">' + padHtml(st, true, "study-mark") + "</div>";
  }
  function resetProgress() {
    var T = cur();
    if (!T) return;
    T.status = {};
    confirmAct = "";
    save();
    if (study) {
      study.mode = null;
      study.hist = [];
    }
    if (A && !peek) refresh();
    renderDrops();
    renderLayout();
  }
  function renderLayout() {
    var el = $("#modal"), T = cur();
    if (layoutOpen === "tips") {
      el.hidden = false;
      el.innerHTML = '<div class="mbox tipbox" role="dialog" aria-label="How to use Lexa"><div class="mh"><b>How to use Lexa</b><span class="small">eight steps, top to bottom</span><button class="btn" data-act="layout-close">Close</button></div><div class="tipgrid">' + TOUR.map(function(s, i) {
        return '<button class="tipc" data-act="tour-go" data-i="' + i + '"><i class="num">' + (i + 1) + '</i><span class="tipt"><b>' + s.t + '</b><span class="small">' + s.d + "</span></span></button>";
      }).join("") + '</div><div class="tipf"><span class="small">Pick a step, or go through them in order.</span><button class="btn primary" data-act="tour-go" data-i="0">Start from the top</button></div></div>';
      return;
    }
    if (!layoutOpen || !A || !T) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    var g = el.querySelector(".mgrid,.freq,.sbody"), keep = g ? g.scrollTop : 0;
    if (layoutOpen === "study") {
      el.innerHTML = '<div class="mbox sbox" role="dialog" aria-label="Study"><div class="mh"><b>Study</b><span class="small">' + esc3(T.title) + '</span><button class="ib" data-act="study-edit" aria-pressed="' + !!study.edit + '" aria-label="Set what the flashcard shows" title="Set what the front and the back show">' + ICON_PEN + '</button><button class="btn" data-act="layout-close">Close</button></div>' + studyBody(T) + "</div>";
      return;
    }
    if (layoutOpen === "scribe") {
      if (!el.querySelector(".scr")) el.innerHTML = '<div class="mbox scr" role="dialog" aria-label="Dictionary, full view"><div class="mh"><b>Dictionary</b><span class="small"></span><button class="ib" data-act="open-layout" data-v="card" aria-label="Edit the card layout" title="Edit the card layout">' + ICON_PEN + '</button><button class="btn" data-act="layout-close">Close</button></div><div class="vbody card" id="lineb"></div><div class="vfoot" id="linef"></div></div>';
      renderLine();
      return;
    }
    if (layoutOpen === "table") {
      el.innerHTML = '<div class="mbox tbox" role="dialog" aria-label="Tables"><div class="mh"><b>Tables</b><span class="small">the data behind ' + esc3(T.title) + '</span><button class="btn primary" data-act="layout-close">Done</button></div>' + tableBody(T) + "</div>";
      var f = el.querySelector(".freq");
      if (f) f.scrollTop = keep;
      return;
    }
    el.innerHTML = '<div class="mbox" role="dialog" aria-label="Card layout"><div class="mh"><b>Card layout</b><span class="small">one layout for every card \xB7 saved for ' + esc3(T.language) + '</span><button class="btn primary" data-act="layout-close">Done</button></div><div class="mgrid">' + cardLayoutBody(T) + "</div></div>";
    el.querySelector(".mgrid").scrollTop = keep;
  }
  function closeWindow() {
    var was = layoutOpen;
    layoutOpen = "";
    study = null;
    if (peek) {
      render();
      return;
    }
    renderLayout();
    if (was === "study" && A) refresh();
  }
  function studyFromLibrary(id) {
    var T = state.texts.find(function(t) {
      return t.id === id;
    });
    if (!T || !T.text) return;
    peek = id;
    A = analyze(T.text, T.lang, T.language);
    buildLines();
    openStudy();
  }
  function openStudy() {
    if (!A) return;
    study = { mode: null, scope: "all", hist: [] };
    drop = "";
    layoutOpen = "study";
    renderDrops();
    renderLayout();
  }
  function studyStart(mode) {
    study.mode = mode;
    study.q = studyQueue(mode, study.scope);
    study.i = 0;
    study.show = false;
    study.k = 0;
    study.s = 0;
    study.hist = [];
    renderLayout();
  }
  function studyMark(v) {
    if (!study || !study.mode || study.i >= study.q.length) return;
    var T = cur(), key = study.q[study.i];
    study.hist.push({ i: study.i, key, had: Object.prototype.hasOwnProperty.call(T.status, key), prev: T.status[key], v });
    T.status[key] = v;
    save();
    if (v === 2) study.k++;
    else study.s++;
    study.i++;
    study.show = false;
    renderLayout();
  }
  function studyUndo() {
    if (!study || !study.mode || !study.hist.length) return;
    var T = cur(), h = study.hist.pop();
    if (h.had) T.status[h.key] = h.prev;
    else delete T.status[h.key];
    save();
    if (h.v === 2) study.k--;
    else study.s--;
    study.i = h.i;
    study.show = false;
    renderLayout();
  }
  function studyStep(d) {
    if (!study || !study.mode) return;
    var j = study.i + d;
    if (j < 0 || j > study.q.length) return;
    study.i = j;
    study.show = false;
    renderLayout();
  }
  function movePart(k, before, side) {
    if (SIDEKEYS.indexOf(k) < 0 || ["front", "back", "off"].indexOf(side) < 0) return;
    if (side === "front" && !KEYCAP[k]) side = "back";
    var L = layoutOf(cur()), o = orderOf(L).filter(function(x) {
      return x !== k;
    });
    if (before && before !== k && o.indexOf(before) >= 0) o.splice(o.indexOf(before), 0, k);
    else {
      var last = -1;
      o.forEach(function(x, i) {
        if (L.sides[x] === side) last = i;
      });
      if (last < 0) o.push(k);
      else o.splice(last + 1, 0, k);
    }
    L.order = o;
    L.sides[k] = side;
    save();
    renderCard();
    renderLine();
    renderLayout();
  }
  function setSide(k, v) {
    var L = layoutOf(cur());
    if (L.sides[k] !== v) movePart(k, null, v);
  }
  function nudgePart(k, d) {
    var L = layoutOf(cur()), o = orderOf(L), same = o.filter(function(x) {
      return L.sides[x] === L.sides[k];
    }), j = same.indexOf(k) + d;
    if (j < 0 || j >= same.length) return;
    var a = o.indexOf(k), b = o.indexOf(same[j]);
    o[a] = same[j];
    o[b] = k;
    save();
    renderCard();
    renderLayout();
  }
  function nudgeCol(c, d) {
    var LY = listLay(), i = LY.cols.indexOf(c), j = i + d;
    if (i < 0 || j < 0 || j >= LY.cols.length) return;
    LY.cols[i] = LY.cols[j];
    LY.cols[j] = c;
    save();
    renderLayout();
  }
  var tries = {};
  function prepare(again) {
    if (!A || busy || sampleState !== "ready") return;
    var id = state.view + "|" + state.sys, need = A.terms.filter(needsCard);
    if (again) need.forEach(function(t) {
      tries[id + t.key] = 0;
    });
    need = need.filter(function(t) {
      return (tries[id + t.key] || 0) < 2;
    });
    need.forEach(function(t) {
      tries[id + t.key] = (tries[id + t.key] || 0) + 1;
    });
    if (need.length) explain(chunks(need, 15));
    else prepareLt();
  }
  function showCard() {
    var ck2 = slotOf("card");
    if (ck2 !== "C" && state.hid[ck2] && focus !== ck2) {
      state.hid[ck2] = false;
      save();
      renderMain();
      return true;
    }
    return false;
  }
  function select(key, n, li, tap) {
    var again = tap && selOn() && sel.key === key && sel.n === n;
    sel = { key, n, li };
    span = null;
    state.unit = "term";
    if (li != null && !isNaN(li) && tlines[li]) {
      selLine = li;
      lineErr = "";
    }
    if (!showCard()) {
      markHits();
      renderCard();
      renderProg();
      renderLine();
    }
    if (again && layoutOpen !== "scribe") openScribe();
  }
  function firstEl(key) {
    return document.querySelector('.t[data-i="' + (A.byKey.get(key).rank - 1) + '"]');
  }
  function jump(key) {
    if (focus) {
      focus = "";
      renderMain();
    }
    var el = firstEl(key);
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    select(key, +el.dataset.n, +el.dataset.li);
  }
  function hop(s, d) {
    var T = cur(), els = Array.from(document.querySelectorAll("#sheet .t")), n = els.length;
    if (!n) return;
    var from = sel && sel.key != null && sel.n != null ? sel.n : d > 0 ? -1 : n;
    for (var j = 1; j <= n; j++) {
      var el = els[((from + d * j) % n + n) % n], k = A.terms[+el.dataset.i].key;
      if ((s < 0 || nabuMark(T, k) === s) && !(sel && k === sel.key)) {
        el.scrollIntoView({ block: "center" });
        select(k, +el.dataset.n, +el.dataset.li);
        return;
      }
    }
  }
  function step(d) {
    hop(-1, d);
  }
  function openLine(i, unit, tap) {
    if (i < 0 || i >= tlines.length) return;
    var u = unit || (state.unit === "term" ? "line" : state.unit);
    var again = tap && !span && state.unit === u && selLine != null && tlines[selLine] && (u === "verse" ? tlines[selLine].bi === tlines[i].bi : selLine === i);
    span = null;
    selLine = i;
    lineErr = "";
    trErr = "";
    state.unit = u;
    if (!showCard()) {
      markHits();
      renderCard();
      renderLine();
    }
    var r = document.querySelector('[data-line-row="' + i + '"]');
    if (r) r.scrollIntoView({ block: "nearest" });
    if (again && layoutOpen !== "scribe") openScribe();
  }
  function setSpan(a, b) {
    span = { a: Math.min(a, b), b: Math.max(a, b) };
    lineErr = "";
    trErr = "";
    if (!showCard()) {
      markHits();
      renderCard();
      renderLine();
    }
  }
  function setStatus(v, keep) {
    var T = cur();
    if (!selOn()) return;
    if (keep && T.status[sel.key] === v) return;
    var prior = T.status[sel.key], next = prior === v ? 0 : v;
    nabuLastMark = { id: T.id, text: T.text, form: sel.key, had: Object.hasOwn(T.status, sel.key), prior, next };
    T.status[sel.key] = next;
    save();
    refresh();
  }
  function chunks(a, n) {
    var out = [];
    for (var i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
    return out;
  }
  var trBusy = false;
  var trErr = "";
  function askJson() {
    throw Error("Direct provider calls are unavailable.");
  }
  function explain() {
    throw Error("Choose Generate in the reader.");
  }
  function askSubj() {
  }
  function askChat() {
  }
  function prepareLt() {
  }
  var TOUR = [
    { k: "library", t: "The library", d: "Every text lives in the library. Add one with a title, a language and tags, then paste it or load a file. Open a text to go on.", q: "#main .page .col" },
    { k: "text", t: "The text", d: "Tap any term you do not know. Line numbers select a line, letters select a verse, and highlighting several terms selects a passage.", q: '.slot[data-view="text"]' },
    { k: "card", t: "The dictionary", d: "The card shows the key information for what you tapped: a term, a line or a verse. With nothing tapped it shows the text as a whole. It never changes size.", q: '.slot[data-view="card"]' },
    { k: "sort", t: "Sorting", d: "Study or Known, fixed at the bottom of the card. On a keyboard: \u2190 study, \u2192 known, \u2191 and \u2193 for the term before and the next term.", q: "#cardf .pad" },
    { k: "progress", t: "Progress and study", d: "The bar fills with what you know. Tap it to open flashcards: sort, study or revise the terms.", q: "#prog" },
    { k: "line", t: "The full view", d: "A second tap on the same thing, a tap on the card, or the space bar opens the full view: the whole card, and the Scribe to ask anything.", q: "#card" },
    { k: "views", t: "Views", d: "Text and Dictionary are two views. The arrow hides the Dictionary. The pen edits a view.", q: ".slot .cp-h" },
    { k: "settings", t: "Settings", d: "Some settings are the same everywhere; others belong to the text that is open: its title and source, reading, layouts and tables.", q: "#gear" }
  ];
  var tour = -1;
  function tourText() {
    if (cur() && A) return true;
    var c = state.texts.filter(function(t) {
      return t.text;
    }).sort(function(a, b) {
      return b.opened - a.opened;
    })[0];
    if (!c) return false;
    editing = false;
    state.view = c.id;
    c.opened = Date.now();
    save();
    render();
    return true;
  }
  function tourGo(i) {
    if (i < 0 || i >= TOUR.length) {
      tour = -1;
      placeTour();
      return;
    }
    if (i === 0) {
      if (state.view !== "library" || editing) {
        editing = false;
        state.view = "library";
        save();
        render();
      } else {
        drop = "";
        layoutOpen = "";
        renderDrops();
        renderLayout();
      }
      tour = 0;
      placeTour();
      return;
    }
    if (!tourText()) {
      tour = -1;
      placeTour();
      return;
    }
    var k = TOUR[i].k, v = { card: "card", sort: "card", line: "card", text: "text" }[k];
    drop = "";
    layoutOpen = "";
    if (focus && (!v || focus !== slotOf(v))) {
      focus = "";
      renderMain();
    }
    if (v) showView(v);
    renderDrops();
    renderLayout();
    if ((k === "card" || k === "sort" || k === "line") && !selOn()) step(1);
    tour = i;
    placeTour();
  }
  function placeTour() {
    var ring = $("#tourring"), tip = $("#tourtip");
    if (tour < 0) {
      ring.hidden = true;
      tip.hidden = true;
      return;
    }
    var s = TOUR[tour], el = document.querySelector(s.q), n = TOUR.length;
    tip.hidden = false;
    var html = '<div class="small">Tutorial \xB7 step ' + (tour + 1) + " of " + n + "</div><b>" + s.t + "</b><p>" + s.d + '</p><div class="trow"><button class="btn sm" data-act="tour-go" data-i="' + (tour - 1) + '"' + (tour ? "" : " disabled") + ">\u2039 Previous</button>" + (tour < n - 1 ? '<button class="btn sm primary" data-act="tour-go" data-i="' + (tour + 1) + '">Next \u203A</button>' : '<button class="btn sm primary" data-act="tour-exit">Finish</button>') + '<button class="link" data-act="tour-exit">Exit the tutorial</button></div>';
    if (tip.dataset.step !== String(tour) + state.sys) {
      tip.dataset.step = String(tour) + state.sys;
      tip.innerHTML = html;
    }
    var B = phoneOn() ? document.body.getBoundingClientRect() : null, ox = B ? B.left : 0, oy = B ? B.top : 0, W = B ? B.width : window.innerWidth, H = B ? B.height : window.innerHeight, r0 = el ? el.getBoundingClientRect() : null, tw = tip.offsetWidth, th = tip.offsetHeight, x, y;
    var r = r0 ? { left: r0.left - ox, right: r0.right - ox, top: r0.top - oy, bottom: r0.bottom - oy, width: r0.width, height: r0.height } : null;
    if (!r || !r.width) {
      ring.hidden = true;
      tip.style.left = Math.max(8, (W - tw) / 2) + "px";
      tip.style.top = Math.max(8, (H - th) / 2) + "px";
      return;
    }
    ring.hidden = false;
    ring.style.left = r.left - 4 + "px";
    ring.style.top = r.top - 4 + "px";
    ring.style.width = r.width + 8 + "px";
    ring.style.height = r.height + 8 + "px";
    if (r.height > H * 0.5) {
      x = r.right + 12 + tw <= W ? r.right + 12 : r.left - 12 - tw >= 0 ? r.left - 12 - tw : Math.max(8, W - tw - 8);
      y = Math.min(Math.max(8, r.top + 24), H - th - 8);
    } else {
      y = r.bottom + 12 + th <= H ? r.bottom + 12 : Math.max(8, r.top - 12 - th);
      x = Math.min(Math.max(8, r.left), W - tw - 8);
    }
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  }
  var DE = {
    "How to use Lexa": "So benutzt du Lexa",
    "Settings": "Einstellungen",
    "This browser is not keeping data for this page. Your texts and progress will be gone when you close it.": "Dieser Browser speichert keine Daten f\xFCr diese Seite. Deine Texte und dein Fortschritt sind weg, sobald du sie schlie\xDFt.",
    "\u2039 Library": "\u2039 Bibliothek",
    "Add an audio link": "Audio-Link hinzuf\xFCgen",
    "\u25B6 Play here": "\u25B6 Hier abspielen",
    "Open on YouTube \u2197": "Auf YouTube \xF6ffnen \u2197",
    "Add": "Hinzuf\xFCgen",
    "New tag": "Neuer Tag",
    "Your library": "Deine Bibliothek",
    "Songs, poems, articles: anything to read and understand.": "Lieder, Gedichte, Artikel: alles, was du lesen und verstehen willst.",
    "+ Add a text": "+ Text hinzuf\xFCgen",
    "Last opened": "Zuletzt ge\xF6ffnet",
    "Added": "Hinzugef\xFCgt",
    "A\u2013Z": "A\u2013Z",
    "Progress": "Fortschritt",
    "Language": "Sprache",
    "Tags": "Tags",
    "All": "Alle",
    "No text yet. Open to add it.": "Noch kein Text. \xD6ffnen, um ihn hinzuzuf\xFCgen.",
    "Change colour": "Farbe \xE4ndern",
    "Add a text": "Text hinzuf\xFCgen",
    "By": "Von",
    "Load a .txt file": ".txt-Datei laden",
    "or paste below. The text stays in this browser.": "oder unten einf\xFCgen. Der Text bleibt in diesem Browser.",
    "Paste the text here": "Text hier einf\xFCgen",
    "Audio or video link, optional": "Audio- oder Video-Link, optional",
    "Open the text": "Text \xF6ffnen",
    "Detect from the text": "Aus dem Text erkennen",
    "Song, poem or article": "Lied, Gedicht oder Artikel",
    "optional": "optional",
    "song, anthem (commas between)": "Lied, Hymne (mit Kommas getrennt)",
    "Load a file or paste some text first.": "Lade zuerst eine Datei oder f\xFCge Text ein.",
    "No letters found in that text.": "In diesem Text wurden keine Buchstaben gefunden.",
    "The text cannot be empty.": "Der Text darf nicht leer sein.",
    "Edit the text": "Text bearbeiten",
    "Fix typos or rewrite it freely. Cards and what you marked stay for every term that is still there.": "Tippfehler korrigieren oder frei umschreiben. Karten und Markierungen bleiben f\xFCr jeden Begriff, der noch da ist.",
    "Save": "Speichern",
    "Cancel": "Abbrechen",
    "Saved \u2713": "Gespeichert \u2713",
    "Arabic": "Arabisch",
    "Chinese": "Chinesisch",
    "Italian": "Italienisch",
    "Spanish": "Spanisch",
    "French": "Franz\xF6sisch",
    "German": "Deutsch",
    "English": "Englisch",
    "Other": "Andere",
    "The player was blocked.": "Der Player wurde blockiert.",
    "This viewer does not let a page show players from other sites, so the video cannot sit inside Lexa here. It will once Lexa runs on its own address.": "Diese Ansicht erlaubt keine Player anderer Seiten, daher kann das Video hier nicht in Lexa laufen. Das geht, sobald Lexa unter eigener Adresse l\xE4uft.",
    "Embed test.": "Einbettungstest.",
    "If this box stays empty, the viewer is blocking players from other sites.": "Bleibt dieses Feld leer, blockiert die Ansicht Player anderer Seiten.",
    "Not sorted": "Unsortiert",
    "Known": "Bekannt",
    "Try again": "Nochmal versuchen",
    "Cards need Claude: open this page on claude.ai while signed in.": "Karten brauchen Claude: \xD6ffne diese Seite angemeldet auf claude.ai.",
    "Card": "Karte",
    "Tap a term you do not know.": "Tippe auf einen Begriff, den du nicht kennst.",
    "Its card opens here. Tap the term again for the second view.": "Seine Karte \xF6ffnet sich hier. Tippe den Begriff erneut an f\xFCr die zweite Ansicht.",
    "Term list": "Begriffsliste",
    "Root": "Wurzel",
    "Pieces": "Bestandteile",
    "Grammar": "Grammatik",
    "Hide the second view": "Zweite Ansicht ausblenden",
    "\u2190 Study": "\u2190 Lernen",
    "\u2190 Study \u2713": "\u2190 Lernen \u2713",
    "Known \u2192": "Bekannt \u2192",
    "Known \u2713 \u2192": "Bekannt \u2713 \u2192",
    "Keys: \u2191 \u2193 move \xB7 \u2190 study \xB7 \u2192 known": "Tasten: \u2191 \u2193 weiter \xB7 \u2190 lernen \xB7 \u2192 bekannt",
    "here": "hier",
    "sound, later": "Ton, sp\xE4ter",
    "image, later": "Bild, sp\xE4ter",
    "Its card is being written\u2026": "Die Karte wird geschrieben\u2026",
    "Connecting to Claude\u2026": "Verbinde mit Claude\u2026",
    "Asking Claude\u2026": "Frage Claude\u2026",
    "Cards need Claude, which is not available in this view.": "Karten brauchen Claude, das in dieser Ansicht nicht verf\xFCgbar ist.",
    "My note: a correction or a reminder": "Meine Notiz: eine Korrektur oder Erinnerung",
    "Previous term": "Vorheriger Begriff",
    "Next term": "N\xE4chster Begriff",
    "Line": "Zeile",
    "Frequency": "H\xE4ufigkeit",
    "Reading order": "Lesereihenfolge",
    "State": "Status",
    "Show": "Zeigen",
    "Find a term or a translation": "Begriff oder \xDCbersetzung finden",
    "\u2193 Most frequent first": "\u2193 H\xE4ufigste zuerst",
    "\u2191 Rarest first": "\u2191 Seltenste zuerst",
    "\u2193 First to last": "\u2193 Vom ersten zum letzten",
    "\u2191 Last to first": "\u2191 Vom letzten zum ersten",
    "\u2193 A to Z": "\u2193 A bis Z",
    "\u2191 Z to A": "\u2191 Z bis A",
    "\u2193 Not sorted first": "\u2193 Unsortierte zuerst",
    "\u2191 Known first": "\u2191 Bekannte zuerst",
    "No terms match.": "Keine passenden Begriffe.",
    "\u2191 half of the text": "\u2191 die H\xE4lfte des Textes",
    "\u2191 80% of the text": "\u2191 80 % des Textes",
    "Tap a term: its card opens on the left.": "Tippe auf einen Begriff: Seine Karte \xF6ffnet sich links.",
    "Translation": "\xDCbersetzung",
    "From the text": "Aus dem Text",
    "Analyse this line": "Diese Zeile analysieren",
    "Analysing the line\u2026": "Zeile wird analysiert\u2026",
    "Ask Claude again": "Claude erneut fragen",
    "Line analysis needs Claude, which is not available in this view.": "Die Zeilenanalyse braucht Claude, das in dieser Ansicht nicht verf\xFCgbar ist.",
    "\u2039 Line before": "\u2039 Zeile davor",
    "Next line \u203A": "N\xE4chste Zeile \u203A",
    "Line layout": "Zeilenlayout",
    "Tap a line number in the text.": "Tippe auf eine Zeilennummer im Text.",
    "That line is analysed here: its translation, its grammar and what it means.": "Diese Zeile wird hier analysiert: \xDCbersetzung, Grammatik und Bedeutung.",
    "Line \xB7 Terms": "Zeile \xB7 Begriffe",
    "Drag a part to another view, or use 1st \xB7 2nd \xB7 Hide. The numbers match the preview.": "Ziehe einen Teil in eine andere Ansicht oder nutze 1. \xB7 2. \xB7 Aus. Die Nummern entsprechen der Vorschau.",
    "First view": "Erste Ansicht",
    "Second view": "Zweite Ansicht",
    "Hidden": "Ausgeblendet",
    "Shows on the first tap.": "Erscheint beim ersten Tippen.",
    "Shows on the second tap.": "Erscheint beim zweiten Tippen.",
    "Not on the card.": "Nicht auf der Karte.",
    "Term": "Begriff",
    "always first": "immer zuerst",
    "always last": "immer zuletzt",
    "Transliteration": "Umschrift",
    "Sound": "Ton",
    "Image": "Bild",
    "Root or pieces": "Wurzel oder Bestandteile",
    "Frequency in this text": "H\xE4ufigkeit in diesem Text",
    "Your call": "Deine Entscheidung",
    "My note": "Meine Notiz",
    "1st": "1.",
    "2nd": "2.",
    "Hide": "Aus",
    "(this term has none)": "(dieser Begriff hat keine)",
    "(right of the term)": "(rechts vom Begriff)",
    "Drag a part here.": "Ziehe einen Teil hierher.",
    "Preview": "Vorschau",
    "Preview (no card written yet, placeholders shown)": "Vorschau (noch keine Karte geschrieben, Platzhalter)",
    "First view \xB7 first tap": "Erste Ansicht \xB7 erstes Tippen",
    "Second view \xB7 second tap": "Zweite Ansicht \xB7 zweites Tippen",
    "Always": "Immer",
    "Choose what the analysis of a line shows. The numbers match the preview.": "W\xE4hle, was die Analyse einer Zeile zeigt. Die Nummern entsprechen der Vorschau.",
    "The line\u2019s terms": "Die Begriffe der Zeile",
    "Help lines from the text": "Hilfszeilen aus dem Text",
    "(this line has none)": "(diese Zeile hat keine)",
    "Preview (this line is not analysed yet, placeholders shown)": "Vorschau (diese Zeile ist noch nicht analysiert, Platzhalter)",
    "What the line says, in plain English.": "Was die Zeile sagt, in einfachen Worten.",
    "How the line is built: which word does what.": "Wie die Zeile gebaut ist: welches Wort was tut.",
    "What it means beyond its literal words.": "Was sie \xFCber den Wortlaut hinaus bedeutet.",
    "This text": "Dieser Text",
    "Audio or video link": "Audio- oder Video-Link",
    "Title, by, tags and link": "Titel, von, Tags und Link",
    "Play a file": "Datei abspielen",
    "Typos, changes, your own writing": "Tippfehler, \xC4nderungen, eigene Texte",
    "Reading": "Lesen",
    "Text size": "Textgr\xF6\xDFe",
    "Transliteration above the text": "Umschrift \xFCber dem Text",
    "Line help under each line": "Zeilenhilfe unter jeder Zeile",
    "Edit the card layout": "Kartenlayout bearbeiten",
    "Edit the line layout": "Zeilenlayout bearbeiten",
    "App": "App",
    "System language": "Systemsprache",
    "The language of the app and of what cards and line analyses are written in. Cards are kept for each language, so switching back costs nothing.": "Die Sprache der App und der Karten und Zeilenanalysen. Karten bleiben je Sprache erhalten, Zur\xFCckschalten kostet also nichts.",
    "Advanced": "Erweitert",
    "Cards written by": "Karten geschrieben von",
    "All cards of this text": "Alle Karten dieses Textes",
    "Write them again": "Neu schreiben",
    "Throws away the cards and line analyses Claude wrote for this text and writes fresh ones. What you marked and your notes stay. Use it when cards look wrong or after changing who writes them.": "Verwirft die Karten und Zeilenanalysen, die Claude f\xFCr diesen Text geschrieben hat, und schreibt neue. Deine Markierungen und Notizen bleiben. Nutze es, wenn Karten falsch wirken oder nach einem Wechsel des Modells.",
    "Take out of library": "Aus der Bibliothek entfernen",
    "Take this text out of the library?": "Diesen Text aus der Bibliothek entfernen?",
    "Take out": "Entfernen",
    "Removes this text from this browser, with its cards, what you marked and your notes. It cannot be undone.": "Entfernt diesen Text aus diesem Browser, mit Karten, Markierungen und Notizen. Das l\xE4sst sich nicht r\xFCckg\xE4ngig machen.",
    "Start the tutorial": "Tutorial starten",
    "A tour of the parts of Lexa, top to bottom. Start it, or go straight to one step.": "Ein Rundgang durch Lexa, von oben nach unten. Starte ihn oder springe direkt zu einem Schritt.",
    "\u2039 Previous": "\u2039 Zur\xFCck",
    "Next \u203A": "Weiter \u203A",
    "Finish": "Fertig",
    "Exit the tutorial": "Tutorial beenden",
    "The library": "Die Bibliothek",
    "Every text lives in the library. Add one with a title, a language and tags, then paste it or load a file.": "Jeder Text liegt in der Bibliothek. F\xFCge einen mit Titel, Sprache und Tags hinzu, dann einf\xFCgen oder Datei laden.",
    "The text": "Der Text",
    "Tap any term you do not know. Tap a line number to analyse that line. A+ and A\u2212 change the size of the text.": "Tippe auf jeden Begriff, den du nicht kennst. Tippe auf eine Zeilennummer, um die Zeile zu analysieren. A+ und A\u2212 \xE4ndern die Textgr\xF6\xDFe.",
    "The card": "Die Karte",
    "The first tap shows the first view: the term and its dictionary entry. Tap the term again, or the button, for the second view.": "Das erste Tippen zeigt die erste Ansicht: den Begriff und seinen W\xF6rterbucheintrag. Tippe den Begriff erneut an, oder den Knopf, f\xFCr die zweite Ansicht.",
    "Sorting": "Sortieren",
    "Study or Known. On a keyboard: \u2190 study, \u2192 known, \u2191 and \u2193 for the term before and the next term.": "Lernen oder Bekannt. Auf der Tastatur: \u2190 lernen, \u2192 bekannt, \u2191 und \u2193 f\xFCr den vorherigen und den n\xE4chsten Begriff.",
    "The bar fills with what you know. Each state shows a count, and its arrows hop to the next term of that kind.": "Der Balken f\xFCllt sich mit dem, was du kennst. Jeder Status zeigt eine Zahl, und seine Pfeile springen zum n\xE4chsten Begriff dieser Art.",
    "The line": "Die Zeile",
    "The right side follows the line of the term you tapped. Once analysed it shows translation, grammar and interpretation.": "Die rechte Seite folgt der Zeile des angetippten Begriffs. Nach der Analyse zeigt sie \xDCbersetzung, Grammatik und Deutung.",
    "The term list": "Die Begriffsliste",
    "Every term of the text. Sort it, flip the order, filter by state, or find a term.": "Jeder Begriff des Textes. Sortieren, Reihenfolge umkehren, nach Status filtern oder einen Begriff suchen.",
    "Hide and focus": "Ausblenden und Fokus",
    "Each side can hide, or pop out to fill the screen.": "Jede Seite l\xE4sst sich ausblenden oder auf den ganzen Bildschirm vergr\xF6\xDFern.",
    "Edit the text, set what each view of the card shows, and change the system language.": "Text bearbeiten, festlegen, was jede Ansicht der Karte zeigt, und die Systemsprache \xE4ndern.",
    "Claude was not allowed on this page, so cards stay empty.": "Claude wurde auf dieser Seite nicht erlaubt, daher bleiben die Karten leer.",
    "Claude is busy. Wait a minute, then try again.": "Claude ist besch\xE4ftigt. Warte eine Minute und versuche es erneut.",
    "Claude's answer could not be read. Try again.": "Claudes Antwort konnte nicht gelesen werden. Versuche es erneut.",
    "Claude did not answer. Try again.": "Claude hat nicht geantwortet. Versuche es erneut.",
    "Change the language in settings": "Sprache in den Einstellungen \xE4ndern",
    "Flip the order": "Reihenfolge umkehren",
    "commas between": "mit Kommas getrennt",
    "noun (m)": "Nomen (m)",
    "sing.": "Sg.",
    "pl.": "Pl.",
    "Show the line and term list": "Zeile und Begriffsliste zeigen",
    "Find in the term list": "In der Begriffsliste suchen",
    "Close the player": "Player schlie\xDFen",
    "Unsorted": "Unsortiert",
    "List": "Liste",
    "Verse": "Strophe",
    "Text": "Text",
    "Forms": "Formen",
    "\xB6 Text": "\xB6 Text",
    "\u25E7 Term": "\u25E7 Begriff",
    "\u2261 Line": "\u2261 Zeile",
    "\u2630 List": "\u2630 Liste",
    "Drag to another place": "An eine andere Stelle ziehen",
    "View shown here": "Ansicht an dieser Stelle",
    "Back to its place": "Zur\xFCck an ihren Platz",
    "Hide this view": "Diese Ansicht ausblenden",
    "Show this view": "Diese Ansicht zeigen",
    "Clear the filter": "Filter aufheben",
    "List: every term, by state": "Liste: alle Begriffe, nach Status",
    "Tap a term or a line number in the text.": "Tippe auf einen Begriff oder eine Zeilennummer im Text.",
    "Its line is analysed here: translation, grammar and what it means. Choose Verse to take the whole verse or paragraph.": "Seine Zeile wird hier analysiert: \xDCbersetzung, Grammatik und Bedeutung. W\xE4hle Strophe f\xFCr die ganze Strophe oder den Absatz.",
    "\u2039 Verse before": "\u2039 Strophe davor",
    "Next verse \u203A": "N\xE4chste Strophe \u203A",
    "Analyse this verse": "Diese Strophe analysieren",
    "Analysing the verse\u2026": "Strophe wird analysiert\u2026",
    "List layout": "Listenlayout",
    "Edit the list layout": "Listenlayout bearbeiten",
    "List: its columns and their order": "Liste: ihre Spalten und Reihenfolge",
    "Translation above the lines": "\xDCbersetzung \xFCber den Zeilen",
    "Translation above the lines, in the text": "\xDCbersetzung \xFCber den Zeilen, im Text",
    "for every text": "f\xFCr jeden Text",
    "Choose the columns of the list and their order, left to right.": "W\xE4hle die Spalten der Liste und ihre Reihenfolge, von links nach rechts.",
    "Count": "Anzahl",
    "fixed at the bottom": "unten fixiert",
    "Fixed at the bottom": "Unten fixiert",
    "Drag a part to reorder it or to move it to another view. The arrows and 1st \xB7 2nd \xB7 Hide do the same. The numbers match the preview.": "Ziehe einen Teil, um ihn umzuordnen oder in eine andere Ansicht zu legen. Die Pfeile und 1. \xB7 2. \xB7 Aus tun dasselbe. Die Nummern entsprechen der Vorschau.",
    "Choose what the analysis of a line or verse shows. The numbers match the preview.": "W\xE4hle, was die Analyse einer Zeile oder Strophe zeigt. Die Nummern entsprechen der Vorschau.",
    "Preview (not analysed yet, placeholders shown)": "Vorschau (noch nicht analysiert, Platzhalter)",
    "What the line says, in plain words.": "Was die Zeile sagt, in einfachen Worten.",
    "Move up": "Nach oben",
    "Move down": "Nach unten",
    "Find in the list": "In der Liste suchen",
    "\u2191 \u2193 move through every term": "\u2191 \u2193 durch alle Begriffe",
    "\u2191 \u2193 move through the filtered terms": "\u2191 \u2193 durch die gefilterten Begriffe",
    "most frequent first": "h\xE4ufigste zuerst",
    "rarest first": "seltenste zuerst",
    "first to last": "vom ersten zum letzten",
    "last to first": "vom letzten zum ersten",
    "A to Z": "A bis Z",
    "Z to A": "Z bis A",
    "known first": "bekannte zuerst",
    "unsorted first": "unsortierte zuerst",
    "\u2193 Flip": "\u2193 Umkehren",
    "\u2191 Flip": "\u2191 Umkehren",
    "Study or Known, fixed at the bottom of the card. On a keyboard: \u2190 study, \u2192 known, \u2191 and \u2193 for the term before and the next term.": "Lernen oder Bekannt, unten an der Karte fixiert. Auf der Tastatur: \u2190 lernen, \u2192 bekannt, \u2191 und \u2193 f\xFCr den vorherigen und den n\xE4chsten Begriff.",
    "The bar fills with what you know. The list button beside it opens every term, by state.": "Der Balken f\xFCllt sich mit dem, was du kennst. Der Listenknopf daneben \xF6ffnet alle Begriffe, nach Status.",
    "This view follows the line of the term you tapped. Choose Line or Verse, then analyse: translation, grammar and interpretation.": "Diese Ansicht folgt der Zeile des angetippten Begriffs. W\xE4hle Zeile oder Strophe und analysiere: \xDCbersetzung, Grammatik und Deutung.",
    "The list": "Die Liste",
    "Every term of the text. Filter by state, sort, flip the order, or find a term. \u2191 and \u2193 then move inside the filter.": "Jeder Begriff des Textes. Nach Status filtern, sortieren, Reihenfolge umkehren oder einen Begriff suchen. \u2191 und \u2193 bewegen sich dann im Filter.",
    "Views": "Ansichten",
    "Text, Term, Line and List are four views. Switch what a place shows, drag a view to another place, hide it, or pop it out.": "Text, Begriff, Zeile und Liste sind vier Ansichten. Wechsle, was ein Platz zeigt, ziehe eine Ansicht an einen anderen Platz, blende sie aus oder vergr\xF6\xDFere sie.",
    "Edit the text, set what each view shows, and change the system language.": "Text bearbeiten, festlegen, was jede Ansicht zeigt, und die Systemsprache \xE4ndern.",
    "Scribe": "Schreiber",
    "\u25E7 Dictionary": "\u25E7 W\xF6rterbuch",
    "\u2261 Scribe": "\u2261 Schreiber",
    "Source link": "Quell-Link",
    "Source link, optional": "Quell-Link, optional",
    "Edit the layout of this view": "Layout dieser Ansicht bearbeiten",
    "Text size: tap to step through": "Textgr\xF6\xDFe: tippen zum Durchschalten",
    "Study: sort, study or revise the terms": "Lernen: Begriffe sortieren, lernen oder wiederholen",
    "Study this text": "Diesen Text lernen",
    "The Scribe analyses it: translation, grammar and what it means. You can also drag across several terms to select a passage, then ask anything about it.": "Der Schreiber analysiert es: \xDCbersetzung, Grammatik und Bedeutung. Du kannst auch \xFCber mehrere Begriffe ziehen, um eine Passage zu w\xE4hlen, und dann alles dazu fragen.",
    "Ask anything about this": "Frag alles dazu",
    "Your question": "Deine Frage",
    "Ask": "Fragen",
    "Analyse": "Analysieren",
    "Analysing\u2026": "Wird analysiert\u2026",
    "Thinking\u2026": "Denkt nach\u2026",
    "The Scribe needs Claude, which is not available in this view.": "Der Schreiber braucht Claude, das in dieser Ansicht nicht verf\xFCgbar ist.",
    "Selection \xD7": "Auswahl \xD7",
    "Scribe layout": "Schreiber-Layout",
    "Edit the Scribe layout": "Schreiber-Layout bearbeiten",
    "Choose what an analysis in the Scribe shows. The numbers match the preview.": "W\xE4hle, was eine Analyse im Schreiber zeigt. Die Nummern entsprechen der Vorschau.",
    "(none here)": "(hier keine)",
    "What it says, in plain words.": "Was es sagt, in einfachen Worten.",
    "How it is built: which word does what.": "Wie es gebaut ist: welches Wort was tut.",
    "Tables": "Tabellen",
    "Every term and every line of this text": "Jeder Begriff und jede Zeile dieses Textes",
    "Open the tables": "Tabellen \xF6ffnen",
    "The data behind this text, for building and checking rather than for reading.": "Die Daten hinter diesem Text, zum Bauen und Pr\xFCfen, nicht zum Lesen.",
    "Columns": "Spalten",
    "Tag": "Wortart",
    "Share of text": "Anteil am Text",
    "First line": "Erste Zeile",
    "Analysed": "Analysiert",
    "Find in the table": "In der Tabelle suchen",
    "Every line as it was brought in, with its verse, its translation when one was written, and whether it was analysed. Tap a row to open that line.": "Jede Zeile, wie sie eingef\xFCgt wurde, mit Strophe, \xDCbersetzung (falls geschrieben) und ob sie analysiert wurde. Tippe auf eine Zeile, um sie zu \xF6ffnen.",
    "Go through the unsorted terms": "Die unsortierten Begriffe durchgehen",
    "The terms you marked Study": "Die Begriffe, die du mit Lernen markiert hast",
    "Revise": "Wiederholen",
    "Known and Study together": "Bekannt und Lernen zusammen",
    "From": "Aus",
    "Full text": "Ganzer Text",
    "Terms come in the order they appear in the text. Tap a card to turn it, then say Study or Known.": "Die Begriffe kommen in der Reihenfolge des Textes. Tippe auf eine Karte, um sie umzudrehen, dann Lernen oder Bekannt.",
    "Tap to turn": "Tippen zum Umdrehen",
    "Done.": "Fertig.",
    "Choose again": "Neu w\xE4hlen",
    "Change": "\xC4ndern",
    "Its card is not written yet.": "Die Karte ist noch nicht geschrieben.",
    "Turn the card": "Karte umdrehen",
    "No tags yet. Add one on a text below.": "Noch keine Tags. F\xFCge unten bei einem Text einen hinzu.",
    "Move left": "Nach links",
    "Move right": "Nach rechts",
    "Select this verse": "Diese Strophe w\xE4hlen",
    "Select this line": "Diese Zeile w\xE4hlen",
    "The dictionary": "Das W\xF6rterbuch",
    "Progress and study": "Fortschritt und Lernen",
    "The Scribe": "Der Schreiber",
    "Tap any term you do not know. Line numbers select a line, letters select a verse, and dragging across terms selects a passage.": "Tippe auf jeden Begriff, den du nicht kennst. Zeilennummern w\xE4hlen eine Zeile, Buchstaben eine Strophe, und Ziehen \xFCber Begriffe w\xE4hlt eine Passage.",
    "The bar fills with what you know. The button beside it opens study: flashcards to sort, study or revise the terms.": "Der Balken f\xFCllt sich mit dem, was du kennst. Der Knopf daneben \xF6ffnet das Lernen: Karteikarten zum Sortieren, Lernen oder Wiederholen.",
    "It follows what you select: a term, a line, a verse or a passage. Press Analyse, or ask it anything in the box at the bottom.": "Er folgt deiner Auswahl: ein Begriff, eine Zeile, eine Strophe oder eine Passage. Dr\xFCcke Analysieren oder frag unten im Feld, was du willst.",
    "Text, Dictionary and Scribe are three views. Switch what a place shows, drag a view to another place, hide it, or pop it out. The pen edits a view.": "Text, W\xF6rterbuch und Schreiber sind drei Ansichten. Wechsle, was ein Platz zeigt, ziehe eine Ansicht an einen anderen Platz, blende sie aus oder vergr\xF6\xDFere sie. Der Stift bearbeitet eine Ansicht.",
    "Edit the text, set what each view shows, open the tables behind the text, and change the system language.": "Text bearbeiten, festlegen, was jede Ansicht zeigt, die Tabellen hinter dem Text \xF6ffnen und die Systemsprache \xE4ndern.",
    "Lemma": "Lemma",
    "Grammar note": "Grammatik-Notiz",
    "\u21B6 Undo": "\u21B6 R\xFCckg\xE4ngig",
    "Back to the last card, and take its mark off": "Zur\xFCck zur letzten Karte, ihre Markierung wird entfernt",
    "Hear the term as it appears": "Den Begriff h\xF6ren, wie er im Text steht",
    "Hear the term as it appears (your device\u2019s voice for now)": "Den Begriff h\xF6ren, wie er im Text steht (vorerst mit der Stimme deines Ger\xE4ts)",
    "Sound comes later: the term as it appears": "Ton kommt sp\xE4ter: der Begriff, wie er im Text steht",
    "(under the term)": "(unter dem Begriff)",
    "(beside the term)": "(neben dem Begriff)",
    "(fixed at the bottom)": "(unten fixiert)",
    "Only the term itself cannot be hidden: without it there is no card. With Your call hidden, the arrow keys and swipes still mark a term.": "Nur der Begriff selbst l\xE4sst sich nicht ausblenden: ohne ihn gibt es keine Karte. Ist Deine Entscheidung ausgeblendet, markieren Pfeiltasten und Wischen weiterhin.",
    "From its card. Analyse goes further, in its line.": "Von der Karte. Analysieren geht weiter, in der Zeile.",
    "Grammar and context in the Scribe \u203A": "Grammatik und Kontext im Schreiber \u203A",
    "Choose a verse": "Strophe w\xE4hlen",
    "A card keeps to the essentials: the term with its sound, its lemma underneath and its translation to the right. Tap the term again, or the button, for the second view. The longer explanation is in the Scribe.": "Eine Karte bleibt beim Wesentlichen: der Begriff mit Ton, darunter das Lemma, rechts die \xDCbersetzung. Tippe erneut auf den Begriff oder auf den Knopf f\xFCr die zweite Ansicht. Die l\xE4ngere Erkl\xE4rung steht im Schreiber.",
    "It follows what you select: a term, a line, a verse or a passage. For a term it shows the grammar and context at once. Press Analyse, or ask it anything in the box at the bottom.": "Er folgt deiner Auswahl: ein Begriff, eine Zeile, eine Strophe oder eine Passage. Bei einem Begriff zeigt er Grammatik und Kontext sofort. Dr\xFCcke Analysieren oder frag unten im Feld, was du willst.",
    "Grammar tag": "Grammatikangabe",
    "Preview as": "Vorschau als",
    "Desktop": "Desktop",
    "Phone": "Handy",
    "Phone shows the app at a phone\u2019s width on this screen, to test that layout from a laptop.": "Handy zeigt die App auf diesem Bildschirm in Handybreite, um dieses Layout am Laptop zu testen.",
    "Every text lives in the library. Add one with a title, a language and tags, then paste it or load a file. Open a text to go on.": "Jeder Text liegt in der Bibliothek. F\xFCge einen mit Titel, Sprache und Tags hinzu, dann einf\xFCgen oder Datei laden. \xD6ffne einen Text, um weiterzugehen.",
    "A card keeps to the essentials: the term with its sound, its grammar tag underneath and its translation to the right. Tap the term again, or the button, for the second view.": "Eine Karte bleibt beim Wesentlichen: der Begriff mit Ton, darunter die Grammatikangabe, rechts die \xDCbersetzung. Tippe erneut auf den Begriff oder auf den Knopf f\xFCr die zweite Ansicht.",
    "Key card": "Kurzkarte",
    "Full card": "Ganze Karte",
    "What shows while you read.": "Was beim Lesen zu sehen ist.",
    "Shows when the card is opened, with the Scribe.": "Zeigt sich, wenn die Karte ge\xF6ffnet wird, mit dem Schreiber.",
    "Key": "Kurz",
    "Full": "Ganz",
    "Too long for the key card": "Zu lang f\xFCr die Kurzkarte",
    "Context": "Kontext",
    "Terms": "Begriffe",
    "In this line": "In dieser Zeile",
    "Open the full card and the Scribe": "Ganze Karte und Schreiber \xF6ffnen",
    "Open the full card": "Ganze Karte \xF6ffnen",
    "Clear the selection": "Auswahl aufheben",
    "Back to the library": "Zur\xFCck zur Bibliothek",
    "Add a source link": "Quellenlink hinzuf\xFCgen",
    "Tap a term, a line number or a verse letter.": "Tippe auf einen Begriff, eine Zeilennummer oder einen Strophenbuchstaben.",
    "Its card opens here. Tap it again, or the loupe, for the full card and the Scribe.": "Die Karte \xF6ffnet sich hier. Tippe noch einmal oder auf die Lupe f\xFCr die ganze Karte und den Schreiber.",
    "Translating\u2026": "\xDCbersetze\u2026",
    "A translation needs Claude, which is not available in this view.": "Eine \xDCbersetzung braucht Claude, das in dieser Ansicht nicht verf\xFCgbar ist.",
    "Nothing is selected.": "Nichts ist ausgew\xE4hlt.",
    "Ask the Scribe anything about this text. For a full card, close this, tap a term, a line number or a verse letter, and open it again.": "Frag den Schreiber alles zu diesem Text. F\xFCr eine ganze Karte: schlie\xDFen, auf einen Begriff, eine Zeilennummer oder einen Strophenbuchstaben tippen und erneut \xF6ffnen.",
    "Ask anything about this text": "Frag alles zu diesem Text",
    "the term at work in its line": "der Begriff in seiner Zeile",
    "how it is built and what it means": "wie es gebaut ist und was es bedeutet",
    "The whole text": "Der ganze Text",
    "Key card \xB7 while you read": "Kurzkarte \xB7 beim Lesen",
    "Full card \xB7 opens with the Scribe": "Ganze Karte \xB7 \xF6ffnet sich mit dem Schreiber",
    "The key card shows while you read and never changes size. The full card opens with the Scribe and holds every part that is not hidden, always in this order. Drag a part, or use Key \xB7 Full \xB7 Hide. The numbers match the preview.": "Die Kurzkarte ist beim Lesen zu sehen und \xE4ndert ihre Gr\xF6\xDFe nie. Die ganze Karte \xF6ffnet sich mit dem Schreiber und enth\xE4lt jeden nicht ausgeblendeten Teil, immer in dieser Reihenfolge. Ziehe einen Teil oder nutze Kurz \xB7 Ganz \xB7 Ausblenden. Die Nummern passen zur Vorschau.",
    "The card shows the key information for what you tapped: a term with its sound, grammar tag and translation, or a line or a verse with its translation. It never changes size.": "Die Karte zeigt das Wichtigste zu dem, was du angetippt hast: einen Begriff mit Ton, Grammatikangabe und \xDCbersetzung, oder eine Zeile oder Strophe mit ihrer \xDCbersetzung. Sie \xE4ndert ihre Gr\xF6\xDFe nie.",
    "The loupe, or a second tap, opens the full card with the Scribe. There you can analyse what is selected, or ask anything.": "Die Lupe oder ein zweites Tippen \xF6ffnet die ganze Karte mit dem Schreiber. Dort kannst du die Auswahl analysieren oder alles fragen.",
    "Text and Dictionary are two views. Drag one to the other\u2019s place, hide the Dictionary, or pop the text out. The pen edits a view.": "Text und W\xF6rterbuch sind zwei Ansichten. Ziehe eine an den Platz der anderen, blende das W\xF6rterbuch aus oder vergr\xF6\xDFere den Text. Der Stift bearbeitet eine Ansicht.",
    "\u2190 Library": "\u2190 Bibliothek",
    "Study": "Lernen",
    "Filter": "Filter",
    "Sort": "Sortieren",
    "Clear": "Zur\xFCcksetzen",
    "Clear the filters": "Filter zur\xFCcksetzen",
    "No text matches these filters.": "Kein Text passt zu diesen Filtern.",
    "Reverse the order": "Reihenfolge umkehren",
    "Pick any number. A text shows when it matches one of the chosen languages and one of the chosen tags.": "W\xE4hle beliebig viele. Ein Text erscheint, wenn er zu einer der gew\xE4hlten Sprachen und einem der gew\xE4hlten Tags passt.",
    "Open the full view": "Ganze Ansicht \xF6ffnen",
    "Analysis": "Analyse",
    "In short": "Kurz gesagt",
    "Structure": "Aufbau",
    "What it says": "Was er sagt",
    "How it is built": "Wie er gebaut ist",
    "ask anything about this, below": "frag unten alles dazu",
    "Ask the Scribe anything about this": "Frag den Schreiber alles dazu",
    "what it says, how it is built, what it means": "was er sagt, wie er gebaut ist, was er bedeutet",
    "Summing it up\u2026": "Fasse zusammen\u2026",
    "A summary needs Claude, which is not available in this view.": "Eine Zusammenfassung braucht Claude, das in dieser Ansicht nicht verf\xFCgbar ist.",
    "The analysis needs Claude, which is not available in this view.": "Die Analyse braucht Claude, das in dieser Ansicht nicht verf\xFCgbar ist.",
    "Hide the Dictionary": "W\xF6rterbuch ausblenden",
    "Show the Dictionary": "W\xF6rterbuch zeigen",
    "New text": "Neuer Text",
    "Front": "Vorne",
    "Back": "Hinten",
    "always on the front": "immer vorne",
    "What a flashcard shows before and after it is turned. The term is always on the front.": "Was eine Lernkarte vor und nach dem Umdrehen zeigt. Der Begriff steht immer vorne.",
    "Back to the standard": "Zur\xFCck zum Standard",
    "This is the first exercise. Others will be built the same way, from the parts of the term card.": "Das ist die erste \xDCbung. Weitere entstehen auf dieselbe Weise, aus den Teilen der Begriffskarte.",
    "Its line, with the term marked": "Seine Zeile, der Begriff markiert",
    "Translation of that line": "\xDCbersetzung dieser Zeile",
    "eight steps, top to bottom": "acht Schritte, von oben nach unten",
    "Pick a step, or go through them in order.": "W\xE4hle einen Schritt oder geh sie der Reihe nach durch.",
    "Start from the top": "Von oben beginnen",
    "App \xB7 the same everywhere": "App \xB7 \xFCberall gleich",
    "Reading \xB7 this text": "Lesen \xB7 dieser Text",
    "Tables \xB7 this text": "Tabellen \xB7 dieser Text",
    "Advanced \xB7 this text": "Erweitert \xB7 dieser Text",
    "Open a text for its own settings: title and source, reading, layouts and tables.": "\xD6ffne einen Text f\xFCr seine eigenen Einstellungen: Titel und Quelle, Lesen, Layouts und Tabellen.",
    "Interpretation": "Deutung",
    "Title": "Titel",
    "No filters": "Keine Filter",
    "New category": "Neue Kategorie",
    "Done": "Fertig",
    "Remove": "Entfernen",
    "Reset progress": "Fortschritt zur\xFCcksetzen",
    "Reset": "Zur\xFCcksetzen",
    "Keep": "Behalten",
    "Reset what you marked in this text? Cards and notes stay. This cannot be undone.": "Alles zur\xFCcksetzen, was du in diesem Text markiert hast? Karten und Notizen bleiben. Das l\xE4sst sich nicht r\xFCckg\xE4ngig machen.",
    "Marks every term of this text as unsorted again": "Setzt jeden Begriff dieses Textes wieder auf unsortiert",
    "Card layout": "Kartenlayout",
    "Ask the Scribe": "Den Schreiber fragen",
    "First line \u203A": "Erste Zeile \u203A",
    "Writing\u2026": "Schreibe\u2026",
    "A term \xB7 key card": "Ein Begriff \xB7 Kurzkarte",
    "A term \xB7 full view": "Ein Begriff \xB7 ganze Ansicht",
    "A line, a verse or the text \xB7 key card, then full view": "Eine Zeile, eine Strophe oder der Text \xB7 Kurzkarte, dann ganze Ansicht",
    "The loupe, a second tap, or the space bar opens the full view: the whole card, and the Scribe to ask anything.": "Die Lupe, ein zweites Tippen oder die Leertaste \xF6ffnet die ganze Ansicht: die ganze Karte und den Schreiber f\xFCr alle Fragen.",
    "Edit filters": "Filter bearbeiten",
    "Finish editing": "Bearbeiten beenden",
    "New filter": "Neuer Filter",
    "Empty": "Leer",
    "Delete": "L\xF6schen",
    "+ tag": "+ Tag",
    "Left": "Links",
    "Right": "Rechts",
    "Also in": "Auch in",
    "Dictionary": "W\xF6rterbuch",
    "The terms you marked Known": "Die Begriffe, die du als bekannt markiert hast",
    "The bar fills with what you know. The bar, or Study beside it, opens flashcards to sort, study or revise the terms.": "Der Balken f\xFCllt sich mit dem, was du kannst. Der Balken oder Lernen daneben \xF6ffnet Karteikarten zum Sortieren, Lernen oder Wiederholen.",
    "The loupe on the card, a second tap, or the space bar opens the full view: the whole card, and the Scribe to ask anything.": "Die Lupe auf der Karte, ein zweites Tippen oder die Leertaste \xF6ffnet die ganze Ansicht: die ganze Karte und den Schreiber f\xFCr alle Fragen.",
    "Text and Dictionary are two views. The arrow hides the Dictionary. The pen edits a view.": "Text und W\xF6rterbuch sind zwei Ansichten. Der Pfeil blendet das W\xF6rterbuch aus. Der Stift bearbeitet eine Ansicht.",
    "The bar fills with what you know. Tap it to open flashcards: sort, study or revise the terms.": "Der Balken f\xFCllt sich mit dem, was du kannst. Tippe darauf f\xFCr Karteikarten: sortieren, lernen oder wiederholen.",
    "A second tap on the same thing, a tap on the card, or the space bar opens the full view: the whole card, and the Scribe to ask anything.": "Ein zweites Tippen auf dasselbe, ein Tippen auf die Karte oder die Leertaste \xF6ffnet die ganze Ansicht: die ganze Karte und den Schreiber f\xFCr alle Fragen.",
    "Show the card": "Karte zeigen",
    "Hide this side": "Diese Seite ausblenden",
    "Focus on this": "Fokus auf diese Seite",
    "Back to the side": "Zur\xFCck zur Seite",
    "Focus: pop this out": "Fokus: vergr\xF6\xDFern",
    "Smaller text": "Kleinerer Text",
    "Larger text": "Gr\xF6\xDFerer Text",
    "Close": "Schlie\xDFen"
  };
  ["Unsorted", "Study", "Known"].forEach(function(s) {
    DE["Previous: " + s] = "Vorheriger: " + DE[s];
    DE["Next: " + s] = "N\xE4chster: " + DE[s];
    DE["Previous term: " + s] = "Vorheriger Begriff: " + DE[s];
    DE["Next term: " + s] = "N\xE4chster Begriff: " + DE[s];
  });
  var DERX = [
    [/^(\d+) texts$/, "$1 Texte"],
    [/^(\d+) of (\d+) texts$/, "$1 von $2 Texten"],
    [/^Filter · (\d+)$/, "Filter \xB7 $1"],
    [/^line (\d+)$/, "Zeile $1"],
    [/^lines (\d+)–(\d+)$/, "Zeilen $1\u2013$2"],
    [/^Verse ([A-Z]+)$/, "Strophe $1"],
    [/^Open the source: (.+) ↗$/, "Quelle \xF6ffnen: $1 \u2197"],
    [/^Scribe: (\d+) of (\d+) parts shown$/, "Schreiber: $1 von $2 Teilen sichtbar"],
    [/^(Terms|Lines) · (\d+)$/, function(m, a, b) {
      return (a === "Terms" ? "Begriffe" : "Zeilen") + " \xB7 " + b;
    }],
    [/^(\d+) of (\d+)$/, "$1 von $2"],
    [/^Selection · (\d+) terms · (lines?) (.+)$/, function(m, a, b, c) {
      return "Auswahl \xB7 " + a + " Begriffe \xB7 " + (b === "line" ? "Zeile " : "Zeilen ") + c;
    }],
    [/^Term · (.+) · line (\d+)$/, "Begriff \xB7 $1 \xB7 Zeile $2"],
    [/^Verse ([A-Z]+) of ([A-Z]+) · (lines?) (.+)$/, function(m, a, b, c, d) {
      return "Strophe " + a + " von " + b + " \xB7 " + (c === "line" ? "Zeile " : "Zeilen ") + d;
    }],
    [/^Verse ([A-Z]+) · (lines?) (.+)$/, function(m, a, c, d) {
      return "Strophe " + a + " \xB7 " + (c === "line" ? "Zeile " : "Zeilen ") + d;
    }],
    [/^Verse ([A-Z]+)$/, "Strophe $1"],
    [/^Known: (\d+) · Study: (\d+)$/, "Bekannt: $1 \xB7 Lernen: $2"],
    [/^the data behind (.+)$/, "die Daten hinter $1"],
    [/^All · (\d+)$/, "Alle \xB7 $1"],
    [/^(Unsorted|Study|Known) · (\d+)$/, function(m, a, b) {
      return DE[a] + " \xB7 " + b;
    }],
    [/^(Unsorted|Study|Known) ×$/, function(m, a) {
      return DE[a] + " \xD7";
    }],
    [/^(Frequency|Reading order|A–Z|State) (↑|↓)$/, function(m, a, b) {
      return DE[a] + " " + b;
    }],
    [/^Verse (\d+) of (\d+) · line (\d+)$/, "Strophe $1 von $2 \xB7 Zeile $3"],
    [/^Verse (\d+) of (\d+) · lines (.+)$/, "Strophe $1 von $2 \xB7 Zeilen $3"],
    [/^Translating lines, (\d+) of (\d+)$/, "Zeilen werden \xFCbersetzt, $1 von $2"],
    [/^(\d+)% known$/, "$1 % bekannt"],
    [/^Writing cards, (\d+) of (\d+)$/, "Karten werden geschrieben, $1 von $2"],
    [/^Write (\d+) cards$/, "$1 Karten schreiben"],
    [/^(\d+) terms · (\d+) lines · (\d+)% known$/, "$1 Begriffe \xB7 $2 Zeilen \xB7 $3 % bekannt"],
    [/^Bring the text of (.+)$/, "Text hinzuf\xFCgen f\xFCr $1"],
    [/^Open audio on (.+) ↗$/, "Audio \xF6ffnen auf $1 \u2197"],
    [/^Second view · (\d+) more$/, "Zweite Ansicht \xB7 $1 weitere"],
    [/^Line (\d+) of (\d+)$/, "Zeile $1 von $2"],
    [/^Tutorial · step (\d+) of (\d+)$/, "Tutorial \xB7 Schritt $1 von $2"],
    [/^Layouts · saved for (.+)$/, "Layouts \xB7 gespeichert f\xFCr $1"],
    [/^saved for (.+)$/, "gespeichert f\xFCr $1"],
    [/^Card: (\d+) parts on the first view, (\d+) on the second$/, "Karte: $1 Teile in der ersten Ansicht, $2 in der zweiten"],
    [/^Line: (\d+) of (\d+) parts shown$/, "Zeile: $1 von $2 Teilen sichtbar"],
    [/^Appears (\d+)× · ([\d.]+)% of the text · number (\d+) of (\d+) by frequency$/, "Kommt $1\xD7 vor \xB7 $2 % des Textes \xB7 Nummer $3 von $4 nach H\xE4ufigkeit"],
    [/^(\d+) different terms · (\d+) with repeats(.*)$/, "$1 verschiedene Begriffe \xB7 $2 mit Wiederholungen$3"],
    [/^Mark the (\d+) unsorted terms as known\?$/, "Die $1 unsortierten Begriffe als bekannt markieren?"]
  ];
  var LANGNAMES = { Arabic: 1, Chinese: 1, Italian: 1, Spanish: 1, French: 1, German: 1, English: 1, Other: 1 };
  var I18N_SKIP = "#sheet,.c-form,.c-read,.c-m,.chip,td.f,td.r,.d-head b,.d-p>span,.subs dd,.pieces,.g-x,.l-m,.ltr,.c-help,script,style,.lc-main b,.lc-main small:not(.stat),.sub>b,.sub>small,.tag.tc,.c-lem,.c-tr,.kc-text,.kc-tr,.kc-tr2,.kc-tag,.kc-full,.pcs,#scr-lab,.ttl,.fgroup .tag,.fgroup>b,.lchips .tag,.catrow label,.thead,.vsnip,.sbar b,.sl-t,.sl-m,.vsnip,.chat .q,.chat .a";
  var i18nText = /* @__PURE__ */ new Map();
  var i18nAttr = /* @__PURE__ */ new Map();
  var I18N_ATTRS = ["placeholder", "title", "aria-label"];
  function deOf(s) {
    var k = s.trim();
    if (!k) return null;
    var v = Object.prototype.hasOwnProperty.call(DE, k) ? DE[k] : null;
    if (v == null) for (var i = 0; i < DERX.length; i++) {
      if (DERX[i][0].test(k)) {
        v = k.replace(DERX[i][0], DERX[i][1]);
        if (/gespeichert für /.test(v)) {
          var m = /für (.+)$/.exec(v);
          if (m && LANGNAMES[m[1]]) v = v.replace(m[1], DE[m[1]]);
        }
        break;
      }
    }
    return v == null ? null : s.replace(k, v);
  }
  function i18nEl(el) {
    I18N_ATTRS.forEach(function(a) {
      var cur2 = el.getAttribute(a);
      if (!cur2) return;
      var v = deOf(cur2);
      if (v == null || v === cur2) return;
      var o = i18nAttr.get(el) || {};
      if (o[a] == null) o[a] = cur2;
      i18nAttr.set(el, o);
      el.setAttribute(a, v);
    });
  }
  function i18nNode(n) {
    if (!state || state.sys !== "de" || !n) return;
    if (n.nodeType === 3) {
      var p = n.parentElement;
      if (!p || p.closest(I18N_SKIP)) return;
      var v = deOf(n.nodeValue);
      if (v != null && v !== n.nodeValue) {
        if (!i18nText.has(n)) i18nText.set(n, n.nodeValue);
        n.nodeValue = v;
      }
      return;
    }
    if (n.nodeType !== 1 || n.closest(I18N_SKIP)) return;
    i18nEl(n);
    var w = document.createTreeWalker(n, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT), x;
    while (x = w.nextNode()) {
      if (x.nodeType === 1) {
        if (!x.closest(I18N_SKIP)) i18nEl(x);
      } else i18nNode(x);
    }
  }
  function applySys() {
    document.documentElement.lang = state.sys === "de" ? "de" : "en";
    if (state.sys === "de") {
      i18nNode(document.body);
      return;
    }
    i18nText.forEach(function(orig, node) {
      if (node.isConnected) node.nodeValue = orig;
    });
    i18nAttr.forEach(function(o, el) {
      if (el.isConnected) Object.keys(o).forEach(function(a) {
        el.setAttribute(a, o[a]);
      });
    });
    i18nText.clear();
    i18nAttr.clear();
  }
  function setSys(v) {
    if (v === state.sys || v !== "de" && v !== "en") return false;
    runId++;
    state.texts.forEach(function(T) {
      T.gl = T.gl || {};
      T.ll = T.ll || {};
      T.tl = T.tl || {};
      T.gl[state.sys] = T.gloss;
      T.ll[state.sys] = T.lines;
      T.tl[state.sys] = T.lt || {};
      T.gloss = T.gl[v] || {};
      T.lines = T.ll[v] || {};
      T.lt = T.tl[v] || {};
      delete T.gl[v];
      delete T.ll[v];
      delete T.tl[v];
    });
    state.sys = v;
    save();
    return true;
  }
  new MutationObserver(function(ms) {
    if (!state || state.sys !== "de") return;
    ms.forEach(function(m) {
      if (m.type === "characterData") i18nNode(m.target);
      else if (m.type === "attributes") {
        if (m.target.nodeType === 1 && !m.target.closest(I18N_SKIP)) i18nEl(m.target);
      } else m.addedNodes.forEach(i18nNode);
    });
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: I18N_ATTRS });
  var skipClick = false;
  var dsel = null;
  var textImportDraft = null;
  var textImportBox = null;
  var textImportSequence = 0;
  function applyText(T, txt, language) {
    var lang = language ? scriptOf2(language, txt) : detectLang(txt);
    T.language = language || languageOf(lang);
    T.lang = lang;
    T.text = txt;
    T.gloss = {};
    T.status = {};
    T.lines = {};
    T.lt = {};
    T.qa = {};
    T.notes = {};
    T.size = lang === "ar" ? 28 : 26;
    T.opened = Date.now();
  }
  function intakeError(message) {
    var box = $("#paste-err");
    if (box) box.textContent = message;
  }
  function validateIntakeDocument(candidate) {
    var trial = JSON.parse(JSON.stringify(state)), at = trial.texts.findIndex(function(t) {
      return t.id === candidate.id;
    });
    if (at < 0) trial.texts.push(candidate);
    else trial.texts[at] = candidate;
    inspectSnapshot(trial);
  }
  function catTags(q) {
    var out = [];
    document.querySelectorAll(q).forEach(function(inp) {
      parseTags(inp.value, inp.dataset.cat).forEach(function(g) {
        if (out.indexOf(g) < 0) out.push(g);
      });
    });
    return out;
  }
  function addTags(id, val) {
    var X = state.texts.find(function(x) {
      return x.id === id;
    }), box = document.querySelector('[data-tagin="' + id + '"]'), s = val != null ? val : box ? box.value : "";
    tagEdit = "";
    if (X && s.trim()) putTags(X, parseTags(s));
    save();
    if (state.view === "library") render();
    else {
      renderTop();
      if (drop === "more") renderDrops();
    }
  }
  function sendAsk() {
    var box = $("#ask-in");
    if (!box || !box.value.trim()) return;
    var q = box.value;
    box.value = "";
    growAsk(box);
    askChat(q);
  }
  document.addEventListener("click", async function(ev) {
    var el = ev.target.closest("[data-open],[data-act],[data-line],[data-verse],.t,.jump");
    if (drop && !ev.target.closest('#more,#tips,[data-act="more"],[data-act="tips"]')) {
      drop = "";
      confirmAct = "";
      renderDrops();
    }
    if (layoutOpen && ev.target.id === "modal") {
      closeWindow();
      return;
    }
    if (libopen && state.view === "library" && !ev.target.closest(".lctl")) {
      libopen = "";
      libEdit = false;
      catPick = "";
      catConfirm = "";
      if (!el) render();
    }
    if (study && study.menu && !ev.target.closest(".sscope")) {
      study.menu = false;
      if (!el) renderLayout();
    }
    if (!el || el.tagName === "SELECT" || el.tagName === "INPUT" && (el.type === "checkbox" || el.type === "text" || el.type === "search")) return;
    var T = cur();
    if (el.dataset.open) {
      editing = false;
      state.view = el.dataset.open;
      T = cur();
      if (T) T.opened = Date.now();
      save();
      render();
      if (tour === 0 && A) tourGo(1);
      return;
    }
    if (el.classList.contains("vl")) {
      var vx = verseLines(+el.dataset.verse);
      if (vx.length) openLine(vx[0], "verse", true);
      return;
    }
    if (el.classList.contains("lrow")) {
      var li = +el.dataset.line;
      closeWindow();
      openLine(li, "line");
      return;
    }
    if (el.dataset.line != null && el.classList.contains("ln")) {
      openLine(+el.dataset.line, "line", true);
      return;
    }
    if (el.classList.contains("t")) {
      if (skipClick) {
        skipClick = false;
        return;
      }
      var tn = +el.dataset.n;
      if (ev.shiftKey && sel && sel.n != null && sel.n !== tn) {
        setSpan(sel.n, tn);
        return;
      }
      select(A.terms[+el.dataset.i].key, tn, +el.dataset.li, true);
      return;
    }
    if (el.classList.contains("jump")) {
      var jk = A.terms[+el.dataset.i].key;
      closeWindow();
      jump(jk);
      return;
    }
    var act = el.dataset.act;
    if (act === "library") {
      editing = false;
      state.view = "library";
      save();
      render();
    } else if (act === "add") {
      editing = false;
      state.view = "add";
      save();
      render();
    } else if (act === "tips") {
      drop = "";
      confirmAct = "";
      layoutOpen = layoutOpen === "tips" ? "" : "tips";
      study = null;
      renderDrops();
      renderLayout();
    } else if (act === "more") {
      drop = drop === "more" ? "" : "more";
      confirmAct = "";
      renderDrops();
    } else if (act === "pick-text") {
      pickText();
    } else if (act === "lf-toggle") {
      var fl = state.lfl[el.dataset.g], fi = fl.indexOf(el.dataset.v);
      if (fi < 0) fl.push(el.dataset.v);
      else fl.splice(fi, 1);
      save();
      render();
    } else if (act === "lf-clear") {
      state.lfl = { langs: [], tags: [] };
      save();
      render();
    } else if (act === "study-edit") {
      if (study) {
        study.edit = !study.edit;
        renderLayout();
      }
    } else if (act === "study-use" && study?.q) {
      var k = study.q[study.i], uses = studyOccurrences(T, k), current = studyRange(T, k);
      if (uses.length) {
        study.anchors ??= /* @__PURE__ */ Object.create(null);
        study.anchors[k] = uses[(uses.findIndex((x) => x.start === current.start) + 1) % uses.length].start;
        study.show = false;
        renderLayout();
      }
    } else if (act === "slay") {
      state.slay.sides[el.dataset.k] = el.dataset.v;
      save();
      renderLayout();
    } else if (act === "slay-reset") {
      state.slay = { v: 15, sides: { sound: "front", tr: "back", meaning: "back", tag: "back", forms: "back", line: "back", ltr: "back" } };
      save();
      renderLayout();
    } else if (act === "open-layout") {
      layoutBack = layoutOpen === "scribe" ? "scribe" : "";
      drop = "";
      layoutOpen = "card";
      renderDrops();
      renderLayout();
    } else if (act === "open-table") {
      drop = "";
      layoutOpen = "table";
      renderDrops();
      renderLayout();
    } else if (act === "table-tab") {
      tableTab = el.dataset.v;
      renderLayout();
    } else if (act === "layout-close") {
      if (layoutOpen === "card" && layoutBack === "scribe") {
        layoutBack = "";
        renderCard();
        openScribe();
      } else closeWindow();
    } else if (act === "side") {
      setSide(el.dataset.k, el.dataset.v);
    } else if (act === "part-nudge") {
      nudgePart(el.dataset.k, +el.dataset.v);
    } else if (act === "col-nudge") {
      nudgeCol(el.dataset.k, +el.dataset.v);
    } else if (act === "libopen") {
      libopen = libopen === el.dataset.v ? "" : el.dataset.v;
      libEdit = false;
      catPick = "";
      catConfirm = "";
      render();
    } else if (act === "lib-edit") {
      libEdit = !libEdit;
      catPick = "";
      catConfirm = "";
      render();
    } else if (act === "tag-pick") {
      catPick = catPick === el.dataset.tag ? "" : el.dataset.tag;
      render();
    } else if (act === "cat-drop") {
      moveTag(catPick, el.dataset.v);
      catPick = "";
      render();
    } else if (act === "cat-del-yes") {
      delCat(el.dataset.v);
      catConfirm = "";
      render();
    } else if (act === "cat-del-no") {
      catConfirm = "";
      render();
    } else if (act === "tag-open") {
      tagEdit = el.dataset.id;
      render();
      var tb = document.querySelector(".tagin");
      if (tb) tb.focus();
    } else if (act === "also-del") {
      var XA = state.texts.find(function(x) {
        return x.id === el.dataset.id;
      });
      if (XA) {
        XA.also = (XA.also || []).filter(function(n) {
          return n !== el.dataset.v;
        });
        save();
        render();
      }
    } else if (act === "side-set") {
      state.flip = el.dataset.v === "r";
      save();
      if (A) renderMain();
      renderDrops();
    } else if (act === "sort") {
      state.sort = el.dataset.v;
      save();
      render();
    } else if (act === "sort-rev") {
      state.sortRev = !state.sortRev;
      save();
      render();
    } else if (act === "tag-filter") {
      state.tagFilter = el.dataset.v;
      save();
      render();
    } else if (act === "tag-color") {
      var g = el.dataset.tag;
      tagHue(g);
      state.tagc[g] = (state.tagc[g] + 1) % HUES.length;
      save();
      render();
    } else if (act === "tag-add") {
      addTags(el.dataset.id);
    } else if (act === "tag-del") {
      var X = state.texts.find(function(x) {
        return x.id === el.dataset.id;
      });
      if (X) {
        X.tags = X.tags.filter(function(g2) {
          return g2 !== el.dataset.tag;
        });
        save();
        if (state.view === "library") render();
        else {
          renderTop();
          if (drop === "more") renderDrops();
        }
      }
    } else if (act === "lib-study") {
      studyFromLibrary(el.dataset.id);
    } else if (act === "use-text") {
      var box = $("#paste-text"), au = $("#paste-audio").value.trim(), language = $("#new-lang").value, draft, candidate;
      try {
        draft = intakeDraft(textImportBox === box ? textImportDraft : null, box.value);
        if (!language) throw Error("Choose the source language; use Other if it is not listed.");
        if (au && !okUrl(au)) throw Error("Use an HTTP(S) source link without credentials, or leave it empty.");
        candidate = T ? JSON.parse(JSON.stringify(T)) : blank({ id: "t" + crypto.randomUUID(), title: "", lang: "latin" });
        candidate.title = $("#new-title").value.trim() || "Untitled text";
        candidate.sub = $("#new-sub").value.trim();
        candidate.also = listOf($("#new-also").value).filter((n) => n !== language);
        putTags(candidate, catTags('[id^="new-cat-"]'), true);
        candidate.variety = $("#new-variety").value.trim() || null;
        if (candidate.variety && candidate.variety.length > 100) throw Error("Keep the declared variety within 100 UTF-16 units.");
        candidate.audio = au;
        applyText(candidate, draft.text, language);
        if (draft.sourceImport) candidate.sourceImport = draft.sourceImport;
        else delete candidate.sourceImport;
        if (draft.segments) candidate.segments = draft.segments;
        else delete candidate.segments;
        validateIntakeDocument(candidate);
      } catch (error2) {
        intakeError(error2.message);
        return;
      }
      if (T && T.text) {
        if (!await nabuBeforeCorrection(T)) return;
        T = cur();
        if (T && T._nabu) candidate._nabu = T._nabu;
      }
      var at = state.texts.findIndex(function(t) {
        return t.id === candidate.id;
      });
      if (at < 0) state.texts.push(candidate);
      else state.texts[at] = candidate;
      T = candidate;
      state.view = T.id;
      layoutOf(T);
      textImportDraft = null;
      textImportBox = null;
      textImportSequence++;
      save();
      render();
    } else if (act === "edit-text") {
      if (busy) return;
      drop = "";
      focus = "";
      editing = true;
      render();
    } else if (act === "edit-cancel") {
      editing = false;
      render();
    } else if (act === "edit-save") {
      var nt = $("#edit-text").value;
      if (nt === textareaText(T.text)) {
        editing = false;
        render();
        return;
      }
      try {
        checkSourceText(nt);
        var edited = JSON.parse(JSON.stringify(T));
        edited.text = nt;
        if (edited.sourceImport) {
          edited.sourceImport.textStatus = "edited";
          delete edited.sourceImport.timingStatus;
        }
        delete edited.segments;
        validateIntakeDocument(edited);
      } catch (error2) {
        intakeError(error2.message);
        return;
      }
      if (!await nabuBeforeCorrection(T)) return;
      T = cur();
      T.text = nt;
      T.lang = scriptOf2(T.language, nt);
      if (T.sourceImport) {
        T.sourceImport.textStatus = "edited";
        delete T.sourceImport.timingStatus;
      }
      delete T.segments;
      editing = false;
      save();
      render();
    } else if (act === "set-save") {
      var ti = $("#set-title").value.trim(), u = $("#audio-url").value.trim();
      if (ti) T.title = ti;
      T.sub = $("#set-sub").value.trim();
      T.also = listOf(($("#set-also") || {}).value).filter(function(n) {
        return n !== T.language;
      });
      putTags(T, catTags('[id^="set-cat-"]'), true);
      if (!u || okUrl(u)) T.audio = u;
      save();
      renderTop();
      el.textContent = "Saved \u2713";
      setTimeout(function() {
        if (el.isConnected) el.textContent = "Save";
      }, 1600);
    } else if (act === "model") {
      state.model = el.dataset.v;
      save();
      renderDrops();
    } else if (act === "rewrite") {
      if (busy) return;
      drop = "";
      save();
      renderDrops();
      refresh();
      prepare(true);
    } else if (act === "prepare") {
      errMsg = "";
      prepare(true);
      renderProg();
    } else if (act === "lopen") {
      lopen = lopen === el.dataset.v ? "" : el.dataset.v;
      renderLayout();
    } else if (act === "lsort") {
      state.lsort = el.dataset.v;
      save();
      renderLayout();
    } else if (act === "lrev") {
      state.lrev = !state.lrev;
      save();
      renderLayout();
    } else if (act === "lfilter") {
      state.lf = el.dataset.v === "" ? null : +el.dataset.v;
      save();
      renderLayout();
    } else if (act === "span-clear") {
      span = null;
      lineErr = "";
      markHits();
      renderCard();
      renderLine();
    } else if (act === "open-scribe") {
      openScribe();
    } else if (act === "hide") {
      state.hid[el.dataset.v] = true;
      focus = "";
      save();
      renderMain();
    } else if (act === "show") {
      state.hid[el.dataset.v] = false;
      save();
      renderMain();
    } else if (act === "focus") {
      focus = el.dataset.v;
      renderMain();
    } else if (act === "unfocus") {
      focus = "";
      renderMain();
    } else if (act === "zoom-step") {
      zoomStep(+el.dataset.d);
    } else if (act === "preview") {
      state.preview = el.dataset.v === "phone" ? "phone" : "desktop";
      save();
      render();
      if (tour >= 0) placeTour();
    } else if (act === "zoom-loop") {
      var z = zoomPct(T), nx = ZOOMS.filter(function(p) {
        return p > z + 2;
      })[0] || ZOOMS[0];
      T.size = Math.round(baseSize(T) * nx / 100);
      save();
      var sh = $("#sheet");
      if (sh) sh.style.fontSize = T.size + "px";
      el.textContent = zoomPct(T) + "%";
    } else if (act === "remove") {
      confirmAct = act;
      renderDrops();
    } else if (act === "confirm-no") {
      confirmAct = "";
      renderDrops();
      if (layoutOpen === "study") renderLayout();
    } else if (act === "reset-ask") {
      confirmAct = "reset";
      renderDrops();
      if (layoutOpen === "study") renderLayout();
    } else if (act === "reset-yes") {
      resetProgress();
    } else if (act === "cat-add") {
      var cn = $("#cat-new"), cv = cn ? cn.value.trim().replace(/[:,]/g, "") : "";
      if (cv && !catTaken(cv, "")) {
        state.cats.push(cv);
        save();
      }
      render();
    } else if (act === "cat-del") {
      var cd = el.dataset.v;
      if (allTags().some(function(g2) {
        return tagCat(g2) === cd;
      })) {
        catConfirm = cd;
      } else delCat(cd);
      render();
    } else if (act === "line-first") {
      openLine(0, "line");
    } else if (act === "remove-yes") {
      if (busy) return;
      state.texts = state.texts.filter(function(x) {
        return x.id !== T.id;
      });
      state.view = "library";
      save();
      render();
    } else if (act === "status") {
      setStatus(+el.dataset.v);
    } else if (act === "tour-go") {
      tourGo(+el.dataset.i);
    } else if (act === "tour-exit") {
      tour = -1;
      placeTour();
    } else if (act === "step") {
      step(+el.dataset.v);
    } else if (act === "line-step") {
      var S = subj();
      if (S && S.lit) openLine(+el.dataset.v > 0 ? S.ix[S.ix.length - 1] + 1 : S.ix[0] - 1);
    } else if (act === "line-ask") {
      askSubj();
    } else if (act === "ask-send") {
      sendAsk();
    } else if (act === "chip") {
      select(A.terms[+el.dataset.i].key, +el.dataset.n, +el.dataset.li);
    } else if (act === "open-study") {
      openStudy();
    } else if (act === "study-mode") {
      studyStart(el.dataset.v);
    } else if (act === "study-back") {
      study.mode = null;
      renderLayout();
    } else if (act === "study-flip") {
      if (study) {
        study.show = !study.show;
        renderLayout();
      }
    } else if (act === "study-mark") {
      studyMark(+el.dataset.v);
    } else if (act === "study-step") {
      studyStep(+el.dataset.v);
    } else if (act === "study-undo") {
      studyUndo();
    } else if (act === "study-menu") {
      if (study) {
        study.menu = !study.menu;
        renderLayout();
      }
    } else if (act === "scope-all") {
      if (study) {
        study.scope = "all";
        renderLayout();
      }
    } else if (act === "scope-verse") {
      if (study) {
        var sv = +el.dataset.v, cur0 = study.scope === "all" ? [] : study.scope.slice(), si = cur0.indexOf(sv);
        if (si < 0) cur0.push(sv);
        else cur0.splice(si, 1);
        study.scope = cur0.length ? cur0 : "all";
        renderLayout();
      }
    } else if (act === "say") {
      sayTerm(el.dataset.key);
    } else if (act === "pad-set") {
      layoutOf(cur()).pad = el.dataset.v === "1";
      save();
      renderCard();
      renderLayout();
    }
  });
  document.addEventListener("change", async function(ev) {
    var el = ev.target, T = cur(), act = el.dataset.act;
    if (act === "lay") {
      layoutOf(T)[el.dataset.k] = el.checked;
      save();
      renderCard();
      renderLine();
      if (el.dataset.k === "above") renderText();
    } else if (act === "llay") {
      lineLayOf(T)[el.dataset.k] = el.checked;
      save();
      renderLine();
      renderLayout();
    } else if (act === "lcol") {
      listLay().off[el.dataset.k] = !el.checked;
      save();
      renderLayout();
    } else if (act === "ltr") {
      T.ltr = el.checked;
      save();
      renderText();
      markHits();
      if (layoutOpen) renderLayout();
      if (drop === "more") renderDrops();
      prepareLt();
    } else if (act === "sort-sel") {
      state.sort = el.value;
      save();
      render();
    } else if (act === "helpers") {
      T.helpers = el.checked;
      save();
      renderText();
    } else if (act === "set-title") {
      T.title = el.value.trim() || T.title;
      save();
      renderTop();
    } else if (act === "set-sub") {
      T.sub = el.value.trim();
      save();
      renderTop();
    } else if (act === "set-audio") {
      var u = el.value.trim();
      if (!u || okUrl(u)) {
        T.audio = u;
        save();
        renderTop();
      }
    } else if (act === "set-lang") {
      if (busy) {
        el.value = T.language;
        return;
      }
      if (!await nabuBeforeCorrection(T)) {
        el.value = T.language;
        return;
      }
      T = cur();
      var ns = scriptOf2(el.value, T.text);
      T.language = el.value;
      T.lang = ns;
      layoutOf(T);
      save();
      render();
    } else if (act === "set-sys") {
      setSys(el.value);
      if (state.sys !== "de") applySys();
      render();
      drop = "more";
      renderDrops();
      applySys();
    } else if (act === "size-range") {
      save();
      var zb = $("#zoomb");
      if (zb) zb.textContent = zoomPct(T) + "%";
    } else if (act === "note") {
      if (sel && sel.key) {
        var r = nabuSelectedRange();
        if (r) {
          var nk = "note:" + r.start + ":" + r.end;
          T.notes[nk] = el.value.trim();
          save();
        }
      }
    } else if (act === "file" && el.files && el.files[0]) {
      if (blobs[T.id]) URL.revokeObjectURL(blobs[T.id]);
      blobs[T.id] = URL.createObjectURL(el.files[0]);
      renderTop();
    } else if (act === "load-txt" && el.files && el.files[0]) {
      var file = el.files[0], box = $("#paste-text"), sequence = ++textImportSequence, epoch = nabuClient.epoch;
      if (!box || box.value) {
        intakeError("Keep or clear the current draft before loading another file.");
        el.value = "";
        return;
      }
      if (file.size > 1e5) {
        intakeError("Choose a UTF-8 TXT, SRT or VTT file of at most 100 KB.");
        el.value = "";
        return;
      }
      var fr = new FileReader();
      fr.onload = function() {
        if (epoch !== nabuClient.epoch || sequence !== textImportSequence || box !== $("#paste-text") || box.value) return;
        try {
          var parsed = parseTextImport(decodeTextUpload(fr.result), file.name);
          textImportDraft = parsed;
          textImportBox = box;
          box.value = parsed.text;
          intakeError("Loaded the original file. Choose its language before opening.");
        } catch (error2) {
          intakeError(error2.message);
        }
      };
      fr.onerror = function() {
        if (sequence === textImportSequence && box === $("#paste-text")) intakeError("The file could not be read. The original and current library are unchanged.");
      };
      fr.readAsArrayBuffer(file);
      el.value = "";
    }
  });
  document.addEventListener("input", function(ev) {
    var el = ev.target, act = el.dataset ? el.dataset.act : "";
    if (el.id === "paste-text") {
      textImportSequence++;
      return;
    }
    if (el.id === "ask-in") {
      growAsk(el);
      return;
    }
    if (act === "size-range") {
      var T = cur();
      T.size = +el.value;
      var s = $("#sheet");
      if (s) s.style.fontSize = T.size + "px";
    } else if (act === "lq") {
      lq = el.value;
      var b = $("#ltable");
      if (b) b.innerHTML = termRows();
    }
  });
  document.addEventListener("paste", function(ev) {
    var box = ev.target;
    if (box.id !== "paste-text" || box.value || !ev.clipboardData) return;
    var raw = ev.clipboardData.getData("text/plain");
    try {
      checkSourceText(raw);
    } catch (error2) {
      ev.preventDefault();
      intakeError(error2.message);
      return;
    }
    ev.preventDefault();
    textImportSequence++;
    textImportBox = box;
    textImportDraft = { text: raw, segments: null, sourceImport: null };
    box.value = raw;
  });
  document.addEventListener("keydown", function(ev) {
    if (ev.target?.classList?.contains("kwrap") && ["Enter", " "].includes(ev.key)) {
      ev.preventDefault();
      openScribe();
      return;
    }
    var tg = ev.target, tn = tg && tg.tagName || "", typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tn), interactive = tg?.closest?.('button,a,input,textarea,select,summary,[contenteditable="true"],[role="button"]'), plain = !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey;
    if (ev.key === "Escape" && tagEdit) {
      tagEdit = "";
      render();
      return;
    }
    if (ev.key === "Escape") {
      if (tour >= 0) {
        tour = -1;
        placeTour();
      } else if (layoutOpen) {
        closeWindow();
      } else if (focus) {
        focus = "";
        renderMain();
      } else if (drop) {
        drop = "";
        confirmAct = "";
        renderDrops();
      }
      return;
    }
    if (ev.key === "Enter" && tg.dataset && tg.dataset.tagin) {
      ev.preventDefault();
      addTags(tg.dataset.tagin);
      return;
    }
    if (ev.key === "Enter" && tg.classList && tg.classList.contains("catname")) {
      ev.preventDefault();
      tg.blur();
      return;
    }
    if (ev.key === "Enter" && tg.id === "cat-new") {
      ev.preventDefault();
      var cb = document.querySelector('[data-act="cat-add"]');
      if (cb) cb.click();
      return;
    }
    if (ev.key === "Enter" && tg.id === "ask-in") {
      if (ev.shiftKey) return;
      ev.preventDefault();
      sendAsk();
      return;
    }
    if (layoutOpen === "study" && study && study.mode && plain && (!interactive || interactive.matches('.fcard[data-act="study-flip"]') && ev.key !== "Enter" && ev.key !== " ")) {
      if (study.edit) return;
      if (ev.key === " " || ev.key === "Enter") {
        ev.preventDefault();
        study.show = !study.show;
        renderLayout();
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        studyMark(1);
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        studyMark(2);
      } else if (ev.key === "ArrowUp") {
        ev.preventDefault();
        studyStep(-1);
      } else if (ev.key === "ArrowDown") {
        ev.preventDefault();
        studyStep(1);
      } else if (ev.key === "Backspace" || ev.key === "z" || ev.key === "u") {
        ev.preventDefault();
        studyUndo();
      }
      return;
    }
    if (ev.key === " " && A && !peek && !typing && plain && !drop && tour < 0 && (!layoutOpen || layoutOpen === "scribe")) {
      ev.preventDefault();
      if (layoutOpen === "scribe") closeWindow();
      else openScribe();
      return;
    }
    if (/^Arrow/.test(ev.key) && A && !layoutOpen && !drop && !typing && plain) {
      ev.preventDefault();
      var Sk = subj(), ln = Sk && Sk.lit;
      if (ev.key === "ArrowDown") {
        if (ln) openLine(Sk.ix[Sk.ix.length - 1] + 1);
        else step(1);
      } else if (ev.key === "ArrowUp") {
        if (ln) openLine(Sk.ix[0] - 1);
        else step(-1);
      } else setStatus(ev.key === "ArrowRight" ? 2 : 1, true);
      if (tour >= 0) setTimeout(placeTour, 30);
    }
  });
  document.addEventListener("pointerdown", function(ev) {
    if (ev.pointerType !== "mouse" || ev.button !== 0 || !ev.target.closest) return;
    var t = ev.target.closest("#sheet .t");
    dsel = t ? { a: +t.dataset.n, b: +t.dataset.n } : null;
  });
  document.addEventListener("pointermove", function(ev) {
    if (!dsel) return;
    if (!(ev.buttons & 1)) {
      dsel = null;
      return;
    }
    var el = document.elementFromPoint(ev.clientX, ev.clientY), t = el && el.closest ? el.closest("#sheet .t") : null;
    if (!t) return;
    var n = +t.dataset.n;
    if (n === dsel.b) return;
    dsel.b = n;
    paintSpan(Math.min(dsel.a, n), Math.max(dsel.a, n));
  });
  document.addEventListener("pointerup", function() {
    var d = dsel;
    dsel = null;
    if (!d || d.a === d.b) return;
    skipClick = true;
    setTimeout(function() {
      skipClick = false;
    }, 80);
    setSpan(d.a, d.b);
  });
  document.addEventListener("dragstart", function(ev) {
    var t = ev.target.closest ? ev.target : null;
    if (!t || !ev.dataTransfer) return;
    var r = t.closest('.mrow[draggable="true"]'), g = t.closest(".grab"), m = t.closest(".tag.mv");
    if (r) dragging = { kind: "part", k: r.dataset.k };
    else if (m) dragging = { kind: "tag", k: m.dataset.tag };
    else if (g) {
      dragging = { kind: "slot", k: g.dataset.dragSlot };
      var s = g.closest(".slot");
      if (s && ev.dataTransfer.setDragImage) ev.dataTransfer.setDragImage(s.querySelector(".cp-h"), 10, 10);
    } else return;
    ev.dataTransfer.setData("text/plain", dragging.kind + ":" + dragging.k);
    ev.dataTransfer.effectAllowed = "move";
  });
  function dropTarget(ev) {
    if (!dragging || !ev.target.closest) return null;
    if (dragging.kind === "tag") return ev.target.closest(".fgroup[data-drop]");
    return dragging.kind === "part" ? ev.target.closest(".mrow[data-k]") || ev.target.closest(".zone") : ev.target.closest("[data-slot]");
  }
  document.addEventListener("dragover", function(ev) {
    var z = dropTarget(ev);
    if (!z) return;
    ev.preventDefault();
    document.querySelectorAll(".over").forEach(function(e) {
      if (e !== z) e.classList.remove("over");
    });
    z.classList.add("over");
  });
  document.addEventListener("drop", function(ev) {
    var z = dropTarget(ev), d = dragging;
    if (!z || !d) return;
    ev.preventDefault();
    dragging = null;
    if (d.kind === "part") {
      if (z.classList.contains("zone")) movePart(d.k, null, z.dataset.zone);
      else movePart(d.k, z.dataset.k, z.closest(".zone").dataset.zone);
    } else if (d.kind === "tag") {
      moveTag(d.k, z.dataset.drop);
      catPick = "";
      render();
    } else swapSlots(d.k, z.dataset.slot);
  });
  document.addEventListener("dragend", function() {
    dragging = null;
    document.querySelectorAll(".over").forEach(function(e) {
      e.classList.remove("over");
    });
  });
  var sw0 = null;
  document.addEventListener("touchstart", function(ev) {
    var c = ev.target.closest ? ev.target.closest("#card,.fcard") : null;
    sw0 = c && ev.touches.length === 1 && !ev.target.closest("input,.pieces") ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, study: c.classList.contains("fcard") } : null;
  }, { passive: true });
  document.addEventListener("touchend", function(ev) {
    if (!sw0 || !ev.changedTouches.length) return;
    var dx = ev.changedTouches[0].clientX - sw0.x, dy = ev.changedTouches[0].clientY - sw0.y, st = sw0.study;
    sw0 = null;
    if (Math.abs(dx) < 70 || Math.abs(dy) > 40) return;
    if (st) {
      skipClick = false;
      studyMark(dx > 0 ? 2 : 1);
    } else setStatus(dx > 0 ? 2 : 1, true);
  }, { passive: true });
  document.addEventListener("click", function() {
    if (tour >= 0) setTimeout(placeTour, 30);
  });
  window.addEventListener("resize", function() {
    if (tour >= 0) placeTour();
  });
  try {
    window.matchMedia("(max-width:900px)").addEventListener("change", function() {
      if (A) {
        focus = "";
        renderMain();
        if (tour >= 0) placeTour();
      }
    });
  } catch (e) {
  }
  document.addEventListener("change", function(ev) {
    var t = ev.target;
    if (!t || !t.classList || !t.classList.contains("catname")) return;
    renameCat(t.dataset.v, t.value);
    render();
  });
  document.addEventListener("focusout", function(ev) {
    var t = ev.target;
    if (!t || !t.classList || !t.classList.contains("tagin")) return;
    var id = t.dataset.tagin, val = t.value;
    setTimeout(function() {
      if (tagEdit !== id || !document.contains(t)) return;
      addTags(id, val);
    }, 160);
  });
  var nabuStandalone = location.protocol === "file:" || document.documentElement.hasAttribute("data-standalone");
  var nabuLastMark = null;
  var scribeScope = "selection";
  var nabuPresented = /* @__PURE__ */ new Map();
  var nabuLegacyLines = /* @__PURE__ */ new WeakMap();
  var nabuGuestKey = "nabu-lexa:guest-v1";
  var nabuStatus = "Guest \xB7 saved in this browser";
  var nabuCaps = null;
  var nabuGuestBlocked = null;
  var nabuConnectSequence = 0;
  var nabuHistoricalVisible = [];
  var nabuPendingGeneration = null;
  var nabuAuthSequence = 0;
  var nabuAuthBusy = false;
  var nabuStructure = null;
  var nabuStructureSequence = 0;
  var nabuJob = null;
  var nabuExposure = /* @__PURE__ */ new Map();
  var nabuExposureError = "";
  var nabuConnected = false;
  var nabuPositionTimer = null;
  var nabuRestoreFocus = null;
  var nabuSelectionKind = "line";
  var nabuOriginalRender = render;
  var nabuOriginalCard = renderCard;
  var nabuOriginalLine = renderLine;
  var nabuOriginalText = renderText;
  var nabuOriginalLayout = renderLayout;
  var nabuOriginalSubj = subj;
  var nabuOriginalSelect = select;
  var nabuClone = function(v) {
    return JSON.parse(JSON.stringify(v));
  };
  LANGUAGES2 = languages.map(function(l) {
    return l.name;
  }).concat("Other");
  scriptOf2 = scriptOf;
  okUrl = safeSourceUrl;
  keyOf = function(s, script) {
    return termKey(s, script, cur() && cur().language);
  };
  analyze = function(text, script, language) {
    return analyzeSourceText(text, script, language || cur() && cur().language);
  };
  detectLang = function(text) {
    return /\p{L}/u.test(text) ? "latin" : null;
  };
  languageOf = function() {
    return "Other";
  };
  var nabuClient = new LexaClient({
    onAccountChanged: function(next, prior) {
      nabuConnected = false;
      nabuCaps = null;
      nabuExposure.clear();
      nabuPresented.clear();
      nabuLastMark = null;
      scribeScope = "selection";
      nabuExposureError = "";
      nabuJob = null;
      nabuHistoricalVisible = [];
      nabuPendingGeneration = null;
      nabuStructure = null;
      nabuPuzzle = null;
      var dialog = $("#nabu-dialog");
      if (dialog) {
        dialog.hidden = true;
        dialog.innerHTML = "";
      }
      nabuRestoreFocus = null;
      clearTimeout(nabuPositionTimer);
      if (prior.user || next.user) {
        state = nabuNormalize(emptyState());
        peek = null;
        study = null;
        span = null;
        layoutOpen = "";
        drop = "";
        confirmAct = "";
        A = null;
        sel = null;
        selLine = null;
        tlines = [];
        editing = false;
        busy = null;
        lineBusy = false;
        chatBusy = false;
        blobs = {};
        nabuStatus = next.user ? "Loading this account\u2026" : "Signed out";
        render();
      }
    },
    onStatus: function(message) {
      nabuStatus = message === "saved" ? "Saved to this account" : message === "saving" ? "Saving\u2026" : message;
      nabuBar();
    },
    onCanonical: function(result, sent) {
      var before = cur(), oldText = before && before.text, oldId = before && before.id;
      state = nabuNormalize(mergeCanonical(state, sent, result.state));
      var changed = state.texts.some(function(t) {
        return t._nabu && t._nabu.correction;
      });
      if (changed && cur() && cur().id === oldId && cur().text === oldText) {
        render();
      }
      nabuBar();
    }
  });
  function nabuNormalize(value) {
    var s = inspectSnapshot(value);
    s.sys = s.sys === "de" ? "de" : "en";
    if (new Set(s.texts.map(function(t) {
      return t.id;
    })).size !== s.texts.length) throw Error("This snapshot has duplicate legacy text IDs. Use an explicit import to preserve and distinguish them.");
    if (!languageCode(s.explanationLanguage)) s.explanationLanguage = s.sys;
    s.flip = s.flip == null ? !!(s.slots && s.slots.L === "text") : !!s.flip;
    s.slots = { L: "card", C: "text" };
    function strings(value2) {
      return Array.isArray(value2) ? value2.filter((x) => typeof x === "string") : [];
    }
    s.cats = Array.isArray(s.cats) ? strings(s.cats) : ["Text type"];
    s.lfl = { langs: strings(s.lfl?.langs), tags: strings(s.lfl?.tags || (s.tagFilter ? [s.tagFilter] : [])) };
    var studySides = { sound: "front", tr: "back", meaning: "back", tag: "back", forms: "back", line: "back", ltr: "back" };
    for (var part of Object.keys(studySides)) if (["front", "back", "off"].includes(s.slay?.sides?.[part])) studySides[part] = s.slay.sides[part];
    s.slay = { v: 15, sides: studySides };
    s.hid = s.hid || { L: false, R: false };
    s.unit = ["term", "line", "verse"].includes(s.unit) ? s.unit : "line";
    s.model = s.model || "server";
    s.sort = s.sort || "opened";
    s.lsort = s.lsort || "freq";
    ["layouts", "lineLay", "tagc", "positions"].forEach(function(k) {
      s[k] = Object.assign(/* @__PURE__ */ Object.create(null), s[k] && typeof s[k] === "object" && !Array.isArray(s[k]) ? s[k] : {});
    });
    s.texts.forEach(function(t) {
      ["gloss", "status", "notes", "lines"].forEach(function(k) {
        t[k] = Object.assign(/* @__PURE__ */ Object.create(null), t[k] && typeof t[k] === "object" && !Array.isArray(t[k]) ? t[k] : {});
      });
      t.also = strings(t.also);
      t.title = t.title || "Untitled text";
      t.sub = t.sub || "";
      t.tags = Array.isArray(t.tags) ? t.tags.filter(function(x) {
        return typeof x === "string";
      }) : [];
      t.language = t.language || "Other";
      t.lang = languageCode(t.language) ? scriptOf(t.language, t.text) : ["ar", "zh", "latin"].includes(t.lang) ? t.lang : "latin";
      t.order = t.order || "read";
      t.size = typeof t.size === "number" && Number.isFinite(t.size) ? Math.max(14, Math.min(56, t.size)) : baseSize(t);
      var key = nabuLanguageKey(t);
      if (!s.layouts[key] || typeof s.layouts[key] !== "object" || Array.isArray(s.layouts[key])) s.layouts[key] = defLayout(t.lang);
      fixLayout(s.layouts[key], s);
    });
    fixTags(s);
    if (s.view !== "library" && s.view !== "add" && !s.texts.some(function(t) {
      return t.id === s.view;
    })) s.view = "library";
    return s;
  }
  function nabuGuest() {
    var raw = localStorage.getItem(nabuGuestKey), legacy = localStorage.getItem("clickable-reader-v0");
    if (raw || legacy) {
      try {
        var normalized = nabuNormalize(raw || legacy);
        nabuGuestBlocked = null;
        return normalized;
      } catch (e) {
        nabuGuestBlocked = { key: raw ? nabuGuestKey : "clickable-reader-v0", raw: raw || legacy };
        throw e;
      }
    }
    return nabuNormalize({ v: 3, view: "library", sys: "en", seed8: 1, seed8b: 1, seed9: 1, texts: DEFAULTS.map(blank) });
  }
  load = function() {
    try {
      state = nabuGuest();
    } catch (e) {
      state = nabuNormalize(emptyState());
      storageOk = false;
      nabuStatus = e.message;
    }
  };
  save = function() {
    try {
      if (nabuClient.session.user) {
        if (!nabuConnected) throw Error("Wait for this account to finish loading.");
        nabuClient.saveSnapshot(state).catch(nabuError);
      } else {
        if (nabuGuestBlocked) throw Error("An unreadable or unsupported guest snapshot is preserved. Export it or archive it in Account & data before saving new work.");
        localStorage.setItem(nabuGuestKey, JSON.stringify(inspectSnapshot(state)));
        nabuStatus = "Guest \xB7 saved in this browser";
        storageOk = true;
      }
    } catch (e) {
      nabuError(e);
    }
    nabuBar();
  };
  function nabuError(error2) {
    if (error2.code === "LEXA_STALE") return;
    nabuStatus = error2.message || "The action could not be completed.";
    storageOk = error2.code !== "LEXA_STORAGE";
    nabuBar();
  }
  async function nabuFlush() {
    clearTimeout(nabuPositionTimer);
    if (!nabuClient.session.user || !nabuConnected) throw Error("Sign in and wait for your account to load.");
    await nabuClient.saveSnapshot(state);
  }
  async function nabuConnect() {
    if (nabuStandalone) return;
    var sequence = ++nabuConnectSequence;
    try {
      var session = await nabuClient.refreshSession(), epoch = nabuClient.epoch;
      if (sequence !== nabuConnectSequence) return;
      if (!session.user) {
        state = nabuGuest();
        nabuConnected = false;
        nabuStatus = "Guest \xB7 saved in this browser";
        render();
        return;
      }
      var result = await nabuClient.load();
      if (epoch !== nabuClient.epoch || sequence !== nabuConnectSequence) return;
      var capabilities = await nabuClient.request("/api/lexa/capabilities");
      if (epoch !== nabuClient.epoch || sequence !== nabuConnectSequence) return;
      state = nabuNormalize(result.state);
      nabuCaps = capabilities;
      nabuConnected = true;
      for (var [logical, body] of Object.entries(nabuClient.read(nabuClient.key("commands")) || {})) {
        if (logical.startsWith("POST /api/lexa/exposures ") && body.sourceHash && body.sourceContentId) {
          var ownerDoc = state.texts.find((t) => t._nabu?.documentId === body.documentId);
          nabuExposure.set("recovered:" + body.requestId, { failed: true, body, sourceHash: body.sourceHash, sourceRef: { contentId: body.sourceContentId, version: body.sourceVersion, language: ownerDoc?._nabu?.sourceRef?.language } });
          nabuExposureError = "A help display needs reconciliation.";
        }
      }
      var pending = nabuClient.read(nabuClient.key("pending-state")), draft = nabuClient.read(nabuClient.key("draft"));
      if (pending) {
        state = nabuNormalize(draft || pending.state);
        nabuClient.paused = true;
        nabuStatus = "A previous save needs reconciliation. Export local edits, then retry or reload.";
      } else nabuStatus = "Saved to this account";
      if (nabuClient.read(nabuClient.key("pending-import"))) nabuStatus = "An import needs reconciliation. Retry it in Account & data; the original is preserved.";
      sampleState = nabuCaps.provider && nabuCaps.provider.available ? "ready" : "none";
      nabuPendingGeneration = nabuClient.read(nabuClient.key("pending-generation"));
      if (nabuPendingGeneration) nabuStatus = "An unacknowledged generation request is preserved. Reconcile it in Account & data.";
      var last = nabuClient.read(nabuClient.key("last-job"));
      if (last && last.id) {
        try {
          var recovered = await nabuClient.request("/api/lexa/jobs/" + encodeURIComponent(last.id));
          if (epoch !== nabuClient.epoch || sequence !== nabuConnectSequence) return;
          nabuAcceptJob(recovered.job, epoch, last.id);
        } catch (e) {
          if (e.code === "LEXA_STALE") return;
        }
      }
      render();
    } catch (e) {
      nabuError(e);
    }
  }
  function nabuOutput() {
    return languageCode(state.explanationLanguage) || state.sys;
  }
  setSys = function(value) {
    if (!["en", "de"].includes(value) || value === state.sys) return false;
    state.sys = value;
    save();
    return true;
  };
  function nabuLanguageKey(T) {
    return ["constructor", "prototype", "__proto__"].includes(T.language) ? "language:" + T.language : T.language;
  }
  layoutOf = function(T) {
    var key = nabuLanguageKey(T);
    if (!state.layouts[key]) state.layouts[key] = defLayout(T.lang);
    return fixLayout(state.layouts[key]);
  };
  lineLayOf = function(T) {
    var key = nabuLanguageKey(T);
    if (!state.lineLay[key]) state.lineLay[key] = { chips: true, m: true, s: true, i: true, help: true };
    return state.lineLay[key];
  };
  function nabuMark(T, key) {
    var value = T.status[key];
    return Number.isInteger(value) && value >= 0 && value <= 2 ? value : 0;
  }
  var nabuOriginalYtId = ytId;
  ytId = function(url) {
    try {
      var parsed = new URL(url);
      return ["http:", "https:"].includes(parsed.protocol) && ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com"].includes(parsed.hostname) ? nabuOriginalYtId(url) : "";
    } catch (e) {
      return "";
    }
  };
  function nabuBar() {
    var bar = $("#nabu-bar");
    if (!bar) return;
    var user = nabuClient.session.user, T = cur(), provider = nabuCaps && nabuCaps.provider;
    bar.innerHTML = '<span class="nabu-status" role="status" aria-live="polite">' + esc3((user ? user.handle + " \xB7 " : "") + nabuStatus) + "</span>" + (nabuStandalone ? '<button class="btn sm" data-nabu="export-local">Export browser data</button>' : '<button class="btn sm" data-nabu="account">' + (user ? "Account & data" : "Sign in / data") + '</button><a class="btn sm" href="/learn" data-nabu="learn">Nabu Read / Saved / Practice</a>') + '<button class="btn sm" data-nabu="puzzle-open">Build with pieces</button>' + (!T && state.view === "library" ? '<button class="btn sm" data-nabu="examples">Try a reading example</button>' : "") + (T && A ? '<label>Help language <select id="nabu-output" aria-label="Explanation language">' + languages.map(function(l) {
      return '<option value="' + l.code + '"' + (nabuOutput() === l.code ? " selected" : "") + ">" + esc3(l.name) + "</option>";
    }).join("") + "</select></label>" + (nabuStandalone ? "" : '<button class="btn sm" data-nabu="keep">Save source</button><button class="btn sm" data-nabu="practice">Optional practice</button><button class="btn sm" data-nabu="history">Source history</button>') : "") + (nabuJob ? "<span>" + esc3("Help: " + nabuJob.status) + '</span><button class="btn sm" data-nabu="job">Inspect generation</button>' + (["queued", "running"].includes(nabuJob.status) ? '<button class="btn sm" data-nabu="cancel">Cancel generation</button>' : "") : "");
    var meta = $("#nabu-source");
    if (meta) {
      meta.textContent = T ? (T._nabu && T._nabu.correction ? "Source corrected. Previous annotations and marks are preserved in source history. " : !languageCode(T.language) ? "Choose a declared source language to use connected help. " : "") + (A ? "Study and Known mark this form throughout this text. " : "") + (provider && provider.available ? "Generated help is unreviewed." : user ? "Provider unavailable; reading, notes and manual organization remain available." : nabuStandalone ? "Offline reader \xB7 browser-local data" : "Guest texts are not uploaded when you sign in.") + (nabuExposureError ? " Help receipt unresolved; optional practice is paused." : "") : "";
    }
  }
  function nabuSelectedRange() {
    if (!sel) return null;
    var line = tlines[sel.li];
    return line && line.segs.find(function(x) {
      return x.w && x.n === sel.n;
    }) || null;
  }
  function nabuRange() {
    if (!A || !cur()) return null;
    var S = subj();
    return S ? { start: S.start, end: S.end } : nabuSelectionKind === "text" ? { start: 0, end: cur().text.length } : nabuSelectedRange();
  }
  function nabuCacheKey(start, end, language) {
    return "occ:" + start + ":" + end + ":" + (language || nabuOutput());
  }
  function nabuAnnotationMatches(T, value, range) {
    var meta = value && value._nabu, source = T && T._nabu;
    return !!(meta && source && meta.sourceRef && source.sourceRef && range && validSpan(T.text, range.start, range.end) && meta.sourceHash === source.sourceHash && sameSourceRef(meta.sourceRef, source.sourceRef) && meta.start === range.start && meta.end === range.end && meta.outputLanguage === nabuOutput() && (!meta.documentId || meta.documentId === source.documentId));
  }
  function nabuAnnotationLabel(value) {
    if (value?._example) return "Authored reading \xB7 unreviewed \xB7 English";
    var meta = value && value._nabu, language = meta && languages.find(function(l) {
      return l.code === meta.outputLanguage;
    });
    return meta ? "Generated help \xB7 unreviewed" + (language ? " \xB7 " + language.name : "") : "Imported or manually supplied help; source context and explanation language are unverified.";
  }
  function nabuLegacyLineKey(T, line) {
    return line.segs.filter(function(x) {
      return x.w;
    }).map(function(x) {
      return keyOf(x.s, T.lang);
    }).join(" ");
  }
  function nabuLegacySubjectKey(T, S) {
    if (S.kind === "text" || !S.ix.length) return "X|all";
    if (S.kind === "span") return "S|" + S.words.map(function(w) {
      return w.key;
    }).join(" ");
    if (S.kind === "verse") return "V|" + S.ix.map(function(i) {
      return nabuLegacyLineKey(T, tlines[i]);
    }).join("|");
    if (S.kind === "term") return "T|" + (sel && sel.key) + "|" + nabuLegacyLineKey(T, tlines[S.ix[0]]);
    return nabuLegacyLineKey(T, tlines[S.ix[0]]);
  }
  function nabuUniqueLine(T, line) {
    if (!line || !A) return false;
    var counts = nabuLegacyLines.get(A);
    if (!counts) {
      counts = /* @__PURE__ */ new Map();
      for (var candidate of tlines) {
        var k = nabuLegacyLineKey(T, candidate);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      nabuLegacyLines.set(A, counts);
    }
    return counts.get(nabuLegacyLineKey(T, line)) === 1;
  }
  function nabuUniqueSubject(T, S) {
    if (S.kind === "text") return true;
    if (!S.ix.length || !S.ix.every((i) => nabuUniqueLine(T, tlines[i]))) return false;
    if (S.kind === "term") return (A.byKey.get(sel?.key)?.count || 0) === 1;
    return S.kind !== "span" || T.text.indexOf(S.text) === T.text.lastIndexOf(S.text);
  }
  function nabuAnalysis(T, S) {
    if (!S) return null;
    var value = T.lines[S.sig];
    if (!value && nabuUniqueSubject(T, S)) {
      var legacy = nabuLegacySubjectKey(T, S);
      value = T.lines[legacy];
    }
    return value && value.v === CARDV && (!value._nabu || nabuAnnotationMatches(T, value, S)) ? value : null;
  }
  function nabuQuestions(T, S) {
    if (!S || !T.qa) return [];
    var values = T.qa[S.sig] || nabuUniqueSubject(T, S) && T.qa[nabuLegacySubjectKey(T, S)] || [];
    return Array.isArray(values) ? values.filter(function(value) {
      return value && typeof value.q === "string" && typeof value.a === "string" && (!value._nabu || nabuAnnotationMatches(T, value, S));
    }) : [];
  }
  function nabuLineHelp(T, line) {
    var sig = lineSig(line, T), legacy = nabuLegacyLineKey(T, line), value = T.lt && (T.lt[sig] || nabuUniqueLine(T, line) && T.lt[legacy]);
    if (typeof value === "string") return { text: value };
    if (value && typeof value.text === "string" && (!value._nabu || nabuAnnotationMatches(T, value, line))) return value;
    var analysis = T.lines[sig] || nabuUniqueLine(T, line) && T.lines[legacy];
    return analysis && analysis.v === CARDV && (!analysis._nabu || nabuAnnotationMatches(T, analysis, line)) ? { text: analysis.m, _nabu: analysis._nabu } : null;
  }
  function nabuNote(T, key) {
    var r = nabuSelectedRange();
    if (!r) return "";
    return T.notes["note:" + r.start + ":" + r.end] ?? (A.byKey.get(key)?.count === 1 ? T.notes[key] : "") ?? "";
  }
  function nabuLinks(T, r) {
    var sheet = $("#sheet");
    if (!sheet) return;
    for (var el of sheet.querySelectorAll(".nabu-partner")) {
      el.classList.remove("nabu-partner");
      el.removeAttribute("aria-description");
    }
    if (!T || !r || !exampleFor(T, r)) return;
    var view = offlineStructure(T, r), selected = view.units.find((u) => u.start === r.start && u.end === r.end);
    if (!selected) return;
    var linked = new Set(view.alignment.filter((a) => a.unitIds.includes(selected.id)).flatMap((a) => a.unitIds));
    for (var unit of view.units) if (linked.has(unit.id) && unit !== selected) {
      for (var el of sheet.querySelectorAll(".t[data-start]")) if (+el.dataset.start >= unit.start && +el.dataset.end <= unit.end) {
        el.classList.add("nabu-partner");
        el.setAttribute("aria-description", "Linked to the selected expression");
      }
    }
  }
  function nabuCard(T, key, range) {
    var t = A && A.byKey.get(key), r = range || t && t.occurrences && t.occurrences[0];
    if (r) {
      var exact = T.gloss[nabuCacheKey(r.start, r.end)];
      if (nabuAnnotationMatches(T, exact, r)) return { ...exact.lexicalId?.startsWith("lexical:") ? T.lexicalFacts?.[exact.lexicalId] : {}, ...exact };
    }
    if (r) {
      var authored = exampleCard(T, r, nabuOutput());
      if (authored) return authored;
    }
    var legacy = T.gloss[key];
    return legacy && !legacy._nabu && t && t.count === 1 ? legacy : null;
  }
  lineSig = function(l) {
    return "line:" + l.start + ":" + l.end + ":" + nabuOutput();
  };
  subj = function() {
    var S = nabuOriginalSubj();
    if (!S) return null;
    S.legacySig = S.sig;
    var T = cur(), start, end;
    if (S.kind === "term") {
      var r = nabuSelectedRange();
      if (!r) return null;
      start = r.start;
      end = r.end;
    } else if (S.kind === "span") {
      var xs = tlines.flatMap(function(l) {
        return l.segs;
      }).filter(function(x) {
        return x.w && x.n >= span.a && x.n <= span.b;
      });
      if (!xs.length) return null;
      start = xs[0].start;
      end = xs[xs.length - 1].end;
    } else {
      start = tlines[S.ix[0]].start;
      end = tlines[S.ix[S.ix.length - 1]].end;
    }
    if (!validSpan(T.text, start, end)) return null;
    S.start = start;
    S.end = end;
    S.text = T.text.slice(start, end);
    S.sig = S.kind + ":" + start + ":" + end + ":" + nabuOutput();
    return S;
  };
  needsCard = function(t) {
    var g = nabuCard(cur(), t.key);
    return !g || !g._nabu && !g._example;
  };
  render = function() {
    nabuOriginalRender();
    nabuRestorePosition();
    nabuBar();
    applySys();
  };
  renderCard = function() {
    nabuOriginalCard();
    var T = cur(), r = nabuSelectedRange(), g = T && sel && nabuCard(T, sel.key, r), el = $("#card");
    nabuLinks(T, subj()?.kind === "term" ? r : null);
    if (!el || !sel || subj()?.kind !== "term") {
      nabuPresent("dictionary", []);
      return;
    }
    var matched = r && exampleFor(T, r);
    if (matched?.entry.alternatives?.length) el.insertAdjacentHTML("beforeend", '<p class="nabu-ambiguity">Who spoke? Both \u201CI spoke\u201D and \u201Cyou spoke\u201D remain possible here.</p>');
    if (r) el.insertAdjacentHTML("beforeend", '<button class="btn wide" data-nabu="structure">Lexama \xB7 See the pieces</button>');
    if (!nabuStandalone) el.insertAdjacentHTML("beforeend", '<button class="btn wide" data-nabu="term"' + (sampleState === "ready" ? "" : " disabled") + ">" + (g && g._nabu ? "Regenerate" : "Generate") + " this term card in " + esc3(languages.find(function(x) {
      return x.code === nabuOutput();
    }).name) + "</button>");
    if (g) {
      var why = g._example ? exampleFor(T, r)?.entry.reason : g._nabu?.context ? "The explanation used source offsets " + g._nabu.context.start + "\u2013" + g._nabu.context.end + "." : "This card belongs to the selected occurrence.";
      el.insertAdjacentHTML("beforeend", '<details class="nabu-why"><summary>Why this answer?</summary><p>' + esc3(why) + '</p></details><p class="nabu-annotation">' + (g._example ? "Authored reading \xB7 unreviewed \xB7 English" : g._nabu ? "Unreviewed annotation for this occurrence. Stored metadata is not assessment evidence." : "Imported or manually supplied annotation; occurrence context and explanation language have not been verified.") + "</p>");
    }
    if (nabuLastMark?.id === T.id && nabuLastMark.form === sel.key && nabuLastMark.text === T.text) el.insertAdjacentHTML("beforeend", '<button class="txtbtn" data-nabu="undo-mark">Undo last mark</button>');
    nabuPresent("dictionary", nabuKeyHelp(r, g));
  };
  function nabuKeyHelp(range, card) {
    if (!range || !card) return [];
    var shown = [["meaning", ".kc-tr"], ["reading", ".c-read"], ["grammar", ".kc-tag"], ["ambiguity", ".nabu-ambiguity"]].filter(([, selector]) => $("#card " + selector)?.textContent.trim()).map(([name]) => name);
    return shown.length ? [{ range, value: card, part: "key-card:" + shown.join("+") }] : [];
  }
  renderLine = function() {
    nabuOriginalLine();
    var T = cur(), S = T && A && scribeSubj(), parts = [];
    if (S && layoutOpen === "scribe" && $("#lineb")) {
      var content = S.kind === "term" ? nabuCard(T, sel.key, S) : subjRes(T, S);
      if (content) parts.push({ range: S, value: content, part: "full-card" });
      for (var answer of nabuQuestions(T, S)) parts.push({ range: S, value: answer, part: "answer" });
    }
    nabuPresent("scribe", parts);
  };
  var nabuRows = /* @__PURE__ */ new Set();
  var nabuRowObserver = null;
  function nabuTextSupport(renew = false) {
    var T = cur(), translations = [], readings = [];
    if (T && A) for (var row2 of nabuRows) {
      if (!row2.isConnected) continue;
      var line = tlines[+row2.dataset.lineRow];
      if (!line) continue;
      if (T.ltr && row2.querySelector(".ltr")) {
        var value = nabuLineHelp(T, line);
        if (value?.text) translations.push({ range: line, value, part: "line" });
      }
      for (var ruby of row2.querySelectorAll(".t rt")) {
        var term = ruby.closest(".t"), r = { start: +term.dataset.start, end: +term.dataset.end }, key = keyOf(T.text.slice(r.start, r.end), T.lang);
        readings.push({ range: r, value: nabuCard(T, key, r), part: "reading" });
      }
    }
    nabuPresent("translation", translations, renew);
    nabuPresent("transliteration", readings, renew);
  }
  renderText = function() {
    nabuOriginalText();
    nabuRowObserver?.disconnect();
    nabuRowObserver = null;
    nabuRows.clear();
    var rows = nabuConnected && $("#sheet") ? [...$("#sheet").querySelectorAll("[data-line-row]:has(.ltr,rt)")] : [];
    if (!rows.length || !window.IntersectionObserver) {
      rows.forEach((row2) => nabuRows.add(row2));
      nabuTextSupport();
      return;
    }
    var observer = new IntersectionObserver((entries) => {
      if (observer !== nabuRowObserver) return;
      for (var entry of entries) {
        if (entry.isIntersecting) nabuRows.add(entry.target);
        else nabuRows.delete(entry.target);
      }
      nabuTextSupport();
    });
    nabuRowObserver = observer;
    rows.forEach((row2) => observer.observe(row2));
  };
  renderLayout = function() {
    nabuOriginalLayout();
    var modal = $("#modal"), T = cur(), studyParts = [], tableParts = [];
    if (modal && !modal.hidden) {
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-label", layoutOpen === "study" ? "Manual study and organization" : layoutOpen === "scribe" ? "Full card and Scribe" : "Reader layout or annotation table");
      if (layoutOpen === "study" && study?.mode && study.i < study.q.length) {
        var key = study.q[study.i], r = studyRange(T, key), card = r && nabuCard(T, key, r);
        for (var side of ["front", "back"]) {
          if (side === "back" && !study.show) continue;
          var settings = state.slay.sides;
          if (r && card && ["meaning", "tr", "forms", "tag"].some((k) => settings[k] === side && { meaning: card.m, tr: card.r, forms: card.d?.length || card.root, tag: card.pos }[k])) studyParts.push({ range: r, value: card, part: side });
          if (r && settings.ltr === side) {
            var line = tlines.find((l) => l.start <= r.start && r.end <= l.end), translated = line && nabuLineHelp(T, line);
            if (translated?.text) studyParts.push({ range: line, value: translated, part: side + "-translation" });
          }
        }
      }
      if (layoutOpen === "table" && A) {
        for (var row2 of modal.querySelectorAll("tr.jump[data-i]")) {
          var t = A.terms[+row2.dataset.i], r = t?.occurrences[0], card = r && nabuCard(T, t.key, r);
          if (card && [...row2.querySelectorAll("td.r")].some((cell) => [card.m, card.r, card.l, card.f, card.pos].some((v) => v && cell.textContent === v))) tableParts.push({ range: r, value: card, part: "term-row" });
        }
        for (var row2 of modal.querySelectorAll("tr[data-line]")) {
          var line = tlines[+row2.dataset.line], value = line && nabuLineHelp(T, line);
          if (value?.text && row2.textContent.includes(value.text)) tableParts.push({ range: line, value, part: "line-row" });
        }
      }
    }
    nabuPresent("study", studyParts);
    nabuPresent("table", tableParts);
    if (layoutOpen !== "scribe") nabuPresent("scribe", []);
  };
  select = function(key, n, li, tap) {
    if (!sel || sel.n !== n || sel.li !== li) scribeScope = "selection";
    nabuSelectionKind = "term";
    nabuOriginalSelect(key, n, li, tap);
    nabuRememberPosition();
  };
  var nabuOpenLine = openLine;
  var nabuSetSpan = setSpan;
  openLine = function(i, unit, tap) {
    if (selLine !== i || state.unit !== unit) scribeScope = "selection";
    nabuSelectionKind = "line";
    nabuOpenLine(i, unit, tap);
    nabuRememberPosition();
  };
  setSpan = function(a, b) {
    scribeScope = "selection";
    nabuSelectionKind = "span";
    nabuSetSpan(a, b);
    nabuRememberPosition();
  };
  var nabuPickText = pickText;
  pickText = function() {
    scribeScope = "selection";
    nabuSelectionKind = "text";
    nabuPickText();
    nabuRememberPosition();
  };
  function nabuRememberPosition() {
    var T = cur(), r = nabuSelectionKind === "text" ? textSubj() : nabuRange(), anchor = nabuSelectionKind === "term" ? nabuSelectedRange() : null;
    if (!T || !r) return;
    state.positions[T.id] = { start: r.start, end: r.end, unit: state.unit, kind: nabuSelectionKind, span: !!span, sourceAnchor: positionAnchor(T), ...anchor ? { anchorStart: anchor.start, anchorEnd: anchor.end } : {} };
    clearTimeout(nabuPositionTimer);
    save();
  }
  function nabuRestorePosition() {
    var T = cur(), p = T && state.positions[T.id];
    if (!A || !p || !validSpan(T.text, p.start, p.end)) return;
    nabuSelectionKind = p.kind || "line";
    if (p.sourceAnchor && !positionAnchorCurrent(p.sourceAnchor, T)) {
      nabuStatus = "The saved reading position belongs to a different source revision. Select a current passage; the old position remains in your export.";
      return;
    }
    if (!p.sourceAnchor) nabuStatus = "Returned to a legacy reading position. Select a passage to bind it to this source.";
    if (p.kind === "text") {
      sel = null;
      selLine = null;
      span = null;
      markHits();
      renderCard();
      return;
    }
    if (p.kind === "line" && !p.span) {
      var i = tlines.findIndex((l) => l.start === p.start);
      if (i >= 0) {
        sel = null;
        selLine = i;
        state.unit = p.unit;
        markHits();
        renderCard();
        renderLine();
        return;
      }
    }
    for (var li = 0; li < tlines.length; li++) {
      var x = tlines[li].segs.find(function(v) {
        return v.w && v.start === (p.anchorStart ?? p.start);
      });
      if (x) {
        sel = { key: keyOf(x.s, T.lang), n: x.n, li, show: false };
        selLine = li;
        state.unit = p.unit || state.unit;
        if (p.span) {
          var all = tlines.flatMap(function(l) {
            return l.segs;
          }).filter(function(v) {
            return v.w && v.start >= p.start && v.end <= p.end;
          });
          if (all.length) span = { a: all[0].n, b: all[all.length - 1].n };
        }
        markHits();
        renderCard();
        renderLine();
        return;
      }
    }
  }
  async function nabuBeforeCorrection(T) {
    try {
      var epoch = nabuClient.epoch, id = T.id, raw = T.text;
      if (nabuClient.session.user) {
        await nabuFlush();
        T = cur();
        if (epoch !== nabuClient.epoch || !T || T.id !== id || T.text !== raw) return false;
      }
      var archive = nabuClient.session.user ? nabuClient.key("source-recovery") : "nabu-lexa:guest-source-recovery";
      var rows = JSON.parse(localStorage.getItem(archive) || "[]");
      rows.push({ at: Date.now(), document: nabuClone(T), position: state.positions[T.id] ? nabuClone(state.positions[T.id]) : null });
      localStorage.setItem(archive, JSON.stringify(rows));
      ["gloss", "status", "lines", "notes", "lt", "qa", "gl", "ll", "tl", "lexicalFacts"].forEach(function(k) {
        if (T[k]) T[k] = {};
      });
      delete state.positions[T.id];
      return true;
    } catch (e) {
      nabuError(Error("The previous source could not be archived. Export your work before correcting it."));
      return false;
    }
  }
  function nabuArtifact(value, part) {
    if (value?._example) return "authored:" + value._example + ":v1";
    if (value?._nabu) return value._nabu.jobId + ":" + value._nabu.requestItemId;
    if (value?.artifactId) return "authored:" + value.artifactId + ":v" + value.catalogVersion;
    return value ? "local:" + sourceDigest(value) : "local:" + part;
  }
  function nabuPresent(view, parts, renew = false) {
    if (!nabuConnected) return;
    var T = cur(), prior = nabuPresented.get(view) || /* @__PURE__ */ new Map(), next = /* @__PURE__ */ new Map();
    for (var { range, value, part } of parts) {
      if (!range || !T?._nabu) continue;
      var artifact = nabuArtifact(value, part), key = [T._nabu.documentId, T._nabu.sourceHash, T._nabu.sourceRef?.contentId, range.start, range.end, artifact, part].join("|");
      var presentation = prior.get(key) || crypto.randomUUID();
      next.set(key, presentation);
      if (!prior.has(key) || renew) nabuRecordExposure(range, T, false, view, part, artifact, presentation);
    }
    nabuPresented.set(view, next);
  }
  function nabuRecordExposure(range, document2, force, view = "history", part = "archive", artifact = "local:history", presentation = "") {
    var T = document2 || cur();
    if (!nabuConnected || !T || !T._nabu || !T._nabu.sourceRef || !validSpan(T.text, range.start, range.end)) return;
    var sourceRef = nabuClone(T._nabu.sourceRef), sourceHash = T._nabu.sourceHash, binding = { sourceRef, sourceHash };
    var key = JSON.stringify([T._nabu.documentId, sourceHash, sourceRef.contentId, sourceRef.version, sourceRef.language, range.start, range.end, view, part, artifact, presentation]), existing = nabuExposure.get(key);
    if (existing && (!existing.complete || !force && Date.now() - existing.at < 6e4)) return;
    var epoch = nabuClient.epoch, body = { documentId: T._nabu.documentId, expectedRevision: T._nabu.revision, kind: "support-viewed", start: range.start, end: range.end, view, part, artifactId: artifact, requestId: crypto.randomUUID(), sourceContentId: sourceRef.contentId, sourceVersion: sourceRef.version, sourceHash };
    var pending = nabuClient.command("/api/lexa/exposures", body).then(function() {
      if (epoch === nabuClient.epoch) {
        nabuExposure.set(key, { ...binding, complete: true, at: Date.now() });
        if ([...nabuExposure.values()].every(function(x) {
          return x.complete;
        })) nabuExposureError = "";
        nabuBar();
      }
    }).catch(function(e) {
      if (epoch === nabuClient.epoch) {
        nabuExposure.set(key, { ...binding, failed: true, body });
        nabuExposureError = e.message;
        nabuBar();
      }
    });
    nabuExposure.set(key, { ...binding, pending, body });
  }
  async function nabuFinishExposures(guard) {
    var epoch = nabuClient.epoch;
    function current() {
      if (epoch !== nabuClient.epoch) throw Object.assign(Error("Your account changed."), { code: "LEXA_STALE" });
      if (guard) guard();
    }
    await Promise.all([...nabuExposure.values()].filter(function(x) {
      return x.pending;
    }).map(function(x) {
      return x.pending;
    }));
    current();
    for (var entry of [...nabuExposure.entries()]) if (entry[1].failed) {
      current();
      var body = entry[1].body;
      if (entry[1].historical) {
        await nabuClient.command("/api/circuit/sources/exposure", body, "POST", null, current);
      } else {
        var original = entry[1], exposureCurrent = function() {
          current();
          var T2 = state.texts.find(function(t) {
            return t._nabu && t._nabu.documentId === body.documentId && t._nabu.sourceHash === original.sourceHash && sameSourceRef(t._nabu.sourceRef, original.sourceRef);
          });
          if (!T2) throw Error("The original source changed and its help receipt remains unresolved. Optional practice is paused; reading, history and export remain available. Viewing history does not resolve this receipt.");
          return T2;
        };
        var T = exposureCurrent();
        try {
          await nabuClient.command("/api/lexa/exposures", body, "POST", null, exposureCurrent);
        } catch (e) {
          if (e.status !== 409 || T._nabu.revision === body.expectedRevision) throw e;
          body = { ...body, expectedRevision: T._nabu.revision, requestId: crypto.randomUUID() };
          entry[1].body = body;
          await nabuClient.command("/api/lexa/exposures", body, "POST", null, exposureCurrent);
        }
      }
      current();
      nabuExposure.set(entry[0], { sourceRef: entry[1].sourceRef, sourceHash: entry[1].sourceHash, complete: true, at: Date.now() });
    }
    nabuExposureError = "";
  }
  function nabuRecordHistorical(ref, force) {
    if (!ref || !nabuConnected) return;
    var key = "historical:" + ref.contentId + ":" + ref.version, prior = nabuExposure.get(key);
    if (prior && (!prior.complete || !force && Date.now() - prior.at < 6e4)) return;
    var epoch = nabuClient.epoch, body = { sourceRef: ref, kind: "lookup-opened" }, pending = nabuClient.command("/api/circuit/sources/exposure", body).then(function() {
      if (epoch === nabuClient.epoch) nabuExposure.set(key, { complete: true, at: Date.now() });
    }).catch(function(e) {
      if (epoch === nabuClient.epoch) {
        nabuExposure.set(key, { failed: true, historical: true, body });
        nabuExposureError = e.message;
        nabuBar();
      }
    });
    nabuExposure.set(key, { pending, body, historical: true });
  }
  function nabuDisplayedSupport() {
    var T = cur(), r = nabuSelectedRange();
    if (!T || !A) return;
    if (r && subj()?.kind === "term" && $("#card")) {
      var g = nabuCard(T, sel.key, r);
      if (g) nabuPresent("dictionary", nabuKeyHelp(r, g), true);
    }
    if (layoutOpen === "scribe") renderLine();
    nabuTextSupport(true);
    nabuHistoricalVisible.forEach(function(ref) {
      nabuRecordHistorical(ref, true);
    });
  }
  function nabuAssertProvider(T) {
    if (!nabuCaps || !nabuCaps.provider || !nabuCaps.provider.available) throw Error("A permitted provider is not configured. Open Build & connection to inspect setup, or continue reading and taking notes. Existing annotations remain available.");
    if (!languageCode(T.language) || !T._nabu || !T._nabu.sourceRef) throw Error("Choose a declared source language and save this text before generating help.");
  }
  function nabuAcceptJob(job, epoch, id) {
    if (epoch !== nabuClient.epoch) throw Object.assign(Error("Your account changed. The old result was discarded."), { code: "LEXA_STALE" });
    if (id && nabuJob && nabuJob.id !== id) throw Object.assign(Error("A different generation is now selected. Inspect its receipt."), { code: "LEXA_STALE" });
    if (!job || typeof job.id !== "string" || !job.id || !Number.isSafeInteger(job.revision) || job.revision < 1 || !["queued", "running", "completed", "failed", "cancelled", "uncertain"].includes(job.status) || id && job.id !== id) throw Error("The generation receipt could not be verified. Inspect the preserved request before retrying.");
    if (nabuJob && nabuJob.id === job.id && nabuJob.revision > job.revision) return nabuJob;
    nabuJob = job;
    return job;
  }
  async function nabuRunJob(body) {
    var epoch = nabuClient.epoch, receipt = await nabuClient.command("/api/lexa/jobs", body);
    nabuAcceptJob(receipt.job, epoch);
    nabuBar();
    var id = nabuJob.id, key = nabuClient.key("last-job");
    nabuClient.persist(key, { ...nabuPendingGeneration, id, documentId: body.documentId });
    nabuClient.storage.removeItem(nabuClient.key("pending-generation"));
    nabuPendingGeneration = null;
    if (nabuJob.status === "completed") {
      if (!nabuJob.applicableToCurrentSource) throw Error("The recovered result belongs to an earlier source. Inspect its receipt.");
      return nabuJob;
    }
    if (nabuJob.status !== "queued") throw Error("The existing generation is " + nabuJob.status + ". Inspect its receipt; it was not dispatched again.");
    var poll = setInterval(async function() {
      try {
        var r = await nabuClient.request("/api/lexa/jobs/" + encodeURIComponent(id));
        if (epoch === nabuClient.epoch && nabuJob && nabuJob.id === id) {
          nabuAcceptJob(r.job, epoch, id);
          nabuBar();
        }
      } catch (e) {
      }
    }, 1e3);
    var runBody = { expectedRevision: nabuJob.revision };
    try {
      var done = await nabuClient.command("/api/lexa/jobs/" + encodeURIComponent(id) + "/run", runBody);
      nabuAcceptJob(done.job, epoch, id);
    } catch (e) {
      if (epoch !== nabuClient.epoch) throw e;
      try {
        nabuAcceptJob((await nabuClient.request("/api/lexa/jobs/" + encodeURIComponent(id))).job, epoch, id);
      } catch (ignore) {
      }
      if (!nabuJob || nabuJob.status !== "completed") throw e;
      nabuClient.reconcileReceipt("/api/lexa/jobs/" + encodeURIComponent(id) + "/run", runBody);
    } finally {
      clearInterval(poll);
      if (epoch === nabuClient.epoch) nabuBar();
    }
    if (nabuJob.status !== "completed") throw Error("Generation is " + nabuJob.status + ". Inspect its receipt before requesting new work.");
    if (!nabuJob.applicableToCurrentSource) throw Error("This result belongs to an earlier source revision. It remains in generation history.");
    return nabuJob;
  }
  function nabuApplyAnnotations(job, body, targets, T) {
    if (!T || !T._nabu || !T._nabu.sourceRef || job.status !== "completed" || !job.applicableToCurrentSource || job.documentId !== T._nabu.documentId || job.sourceHash !== T._nabu.sourceHash || !sameSourceRef(job.sourceRef, T._nabu.sourceRef) || job.outputLanguage !== body.outputLanguage || job.task !== body.task) throw Error("The completed result does not match this exact source and output language.");
    if (JSON.stringify(job.items) !== JSON.stringify(body.items)) throw Error("The generation receipt does not match the original item identities.");
    var field = { "term-cards": "card", "context-analysis": "analysis", "line-translations": "translation", question: "answer" }[body.task], mapped = responseItems(job.result, body.items, field);
    body.items.forEach(function(item, i) {
      var target = targets[i], suffix = ":" + item.start + ":" + item.end + ":" + body.outputLanguage, value = mapped.get(item.id);
      if (!target || target.start !== item.start || target.end !== item.end || !validSpan(T.text, item.start, item.end)) throw Error("The original occurrence mapping is unavailable.");
      if (body.task !== "term-cards" && (typeof target.sig !== "string" || !target.sig.endsWith(suffix) || !["term", "line", "verse", "span", "text"].includes(target.sig.slice(0, -suffix.length)) || body.task === "line-translations" && target.sig !== "line" + suffix)) throw Error("The result cannot be attached to a different occurrence or help language.");
      if (body.task === "term-cards" || body.task === "context-analysis" ? !value || typeof value !== "object" || Array.isArray(value) || value.v !== CARDV || typeof value.m !== "string" : typeof value !== "string" || !value) throw Error("The generated annotation has an invalid format. Its receipt is preserved.");
    });
    body.items.forEach(function(item, i) {
      var value = mapped.get(item.id), meta = { jobId: job.id, requestItemId: item.id, documentId: job.documentId, sourceHash: job.sourceHash, sourceRef: nabuClone(job.sourceRef), sourceRevision: job.sourceRef.version, start: item.start, end: item.end, outputLanguage: job.outputLanguage, reviewStatus: "unreviewed", context: job.result?.context || null, contextScope: body.contextScope || null };
      if (body.task === "term-cards") {
        var { l, d, ...occurrence } = value, lexicalId = "lexical:" + sourceDigest([T.language, T.variety || null, body.outputLanguage, l || "", d || []]);
        T.lexicalFacts ??= {};
        T.lexicalFacts[lexicalId] = { l: l || "", d: d || [] };
        T.gloss[nabuCacheKey(item.start, item.end, body.outputLanguage)] = { ...occurrence, lexicalId, _nabu: meta };
      } else if (body.task === "context-analysis") T.lines[targets[i].sig] = { ...value, _nabu: meta };
      else if (body.task === "line-translations") {
        T.lt = T.lt || {};
        T.lt[targets[i].sig] = { text: value, _nabu: meta };
      } else {
        T.qa = T.qa || {};
        var qa = T.qa[targets[i].sig] || [];
        if (!qa.some(function(x) {
          return x._nabu && x._nabu.jobId === job.id && x._nabu.requestItemId === item.id;
        })) qa.push({ q: body.question, a: value, _nabu: meta });
        T.qa[targets[i].sig] = qa;
      }
    });
  }
  async function nabuGenerate(task, targets, question, contextScope) {
    contextScope = contextScope || (targets.length > 1 ? "nearby" : task === "term-cards" ? "line" : "selection");
    if (busy || lineBusy || chatBusy) throw Error("Wait for or cancel the current generation first.");
    if (nabuJob && ["queued", "running", "uncertain"].includes(nabuJob.status)) throw Error("Inspect or cancel the previous generation before authorizing a new request.");
    var T = cur(), initial = { id: T && T.id, text: T && T.text, language: T && T.language, output: nabuOutput() }, epoch = nabuClient.epoch;
    if (!T || !targets.length) return;
    await nabuFlush();
    T = cur();
    if (epoch !== nabuClient.epoch || !T || T.id !== initial.id || T.text !== initial.text || T.language !== initial.language || nabuOutput() !== initial.output) throw Error("The source or help language changed. Select the passage again.");
    nabuAssertProvider(T);
    var ctx = contextFor(T, nabuOutput(), targets[0]), max = nabuCaps.provider.limits.taskItems[task];
    if (targets.length > max) throw Error("Choose at most " + max + " items for this request.");
    targets.forEach(function(r) {
      if (!validSpan(T.text, r.start, r.end)) throw Error("The source selection is stale.");
    });
    if (Math.max(...targets.map(function(x) {
      return x.end;
    })) - Math.min(...targets.map(function(x) {
      return x.start;
    })) > nabuCaps.provider.limits.maxContextUtf16) throw Error("Choose a shorter nearby passage for this request.");
    var pending = nabuClient.read(nabuClient.key("pending-generation")), items, body;
    if (pending) {
      body = pending.body;
      if (!body || body.documentId !== T._nabu.documentId || pending.sourceHash !== T._nabu.sourceHash || !sameSourceRef(pending.sourceRef, T._nabu.sourceRef) || body.task !== task || body.contextScope && body.contextScope !== contextScope || body.outputLanguage !== nabuOutput() || body.question !== question || JSON.stringify(body.items.map(function(x) {
        return [x.start, x.end];
      })) !== JSON.stringify(targets.map(function(x) {
        return [x.start, x.end];
      }))) throw Error("An earlier generation request needs reconciliation in Account & data before starting different work.");
      items = body.items;
      nabuPendingGeneration = pending;
    } else {
      items = targets.map(function(r) {
        return { id: "i-" + crypto.randomUUID(), start: r.start, end: r.end };
      });
      body = { requestId: crypto.randomUUID(), documentId: T._nabu.documentId, expectedRevision: T._nabu.revision, task, contextScope, outputLanguage: nabuOutput(), items };
      if (question) body.question = question;
      nabuPendingGeneration = { body, sourceHash: T._nabu.sourceHash, sourceRef: nabuClone(T._nabu.sourceRef), targets: targets.map(function(r) {
        return { start: r.start, end: r.end, ...r.sig ? { sig: r.sig } : {} };
      }) };
      nabuClient.persist(nabuClient.key("pending-generation"), nabuPendingGeneration);
    }
    if (task === "term-cards") busy = { done: 0, total: items.length };
    else if (task === "question") chatBusy = true;
    else lineBusy = true;
    renderProg();
    renderLine();
    nabuBar();
    try {
      var job = await nabuRunJob(body);
      if (epoch !== nabuClient.epoch || !contextCurrent(ctx, cur(), nabuOutput())) throw Error("The result belongs to a previous view or revision. Inspect it in generation history.");
      T = cur();
      nabuApplyAnnotations(job, body, targets, T);
      await nabuClient.saveSnapshot(state);
      if (epoch !== nabuClient.epoch) throw Object.assign(Error("Your account changed."), { code: "LEXA_STALE" });
      nabuStatus = "Generated annotation saved \xB7 unreviewed";
    } catch (e) {
      if (epoch === nabuClient.epoch && [404, 409, 413, 422, 429].includes(e.status) && nabuPendingGeneration) {
        nabuClient.storage.removeItem(nabuClient.key("pending-generation"));
        nabuPendingGeneration = null;
      }
      throw e;
    } finally {
      if (epoch === nabuClient.epoch) {
        busy = null;
        lineBusy = false;
        chatBusy = false;
        if (cur() && cur().id === initial.id) {
          refresh();
        }
        nabuBar();
      }
    }
  }
  prepare = function(explicit) {
    if (!explicit || !A) return;
    var r = nabuSelectedRange();
    if (r) return nabuGenerate("term-cards", [r]).catch(nabuError);
    var terms = A.terms.filter(needsCard).map(function(t) {
      return t.occurrences[0];
    }).sort(function(a, b) {
      return a.start - b.start;
    });
    if (terms.length) {
      var start = terms[0].start;
      terms = terms.filter(function(t) {
        return t.end - start <= 7e3;
      }).slice(0, 15);
      return nabuGenerate("term-cards", terms).catch(nabuError);
    }
  };
  explain = function() {
    throw Error("Generation requires the explicit Nabu action.");
  };
  askJson = function() {
    throw Error("Direct browser provider calls are disabled.");
  };
  askSubj = function() {
    var S = scribeSubj();
    if (S) return nabuGenerate("context-analysis", [S]).catch(nabuError);
  };
  askChat = function(q) {
    var S = scribeSubj(), id = cur() && cur().id, epoch = nabuClient.epoch;
    if (S && String(q).trim()) return nabuGenerate("question", [S], String(q).trim(), scribeScope).catch(function(e) {
      if (epoch === nabuClient.epoch && cur() && cur().id === id && $("#ask-in")) $("#ask-in").value = q;
      nabuError(e);
    });
  };
  prepareLt = function(explicit) {
    if (!explicit || !A) return;
    var first = tlines.find(function(l) {
      return !lineTr(cur(), l);
    });
    if (!first) return;
    var rows = tlines.filter(function(l) {
      return !lineTr(cur(), l) && l.end - first.start <= 7e3;
    }).slice(0, 25).map(function(l) {
      return { start: l.start, end: l.end, sig: lineSig(l) };
    });
    return nabuGenerate("line-translations", rows).catch(nabuError);
  };
  async function nabuInspectJob() {
    if (!nabuJob) throw Error("There is no selected generation receipt.");
    var epoch = nabuClient.epoch, id = nabuJob.id, fresh = await nabuClient.request("/api/lexa/jobs/" + encodeURIComponent(id));
    fresh.job = nabuAcceptJob(fresh.job, epoch, id);
    var saved = nabuClient.read(nabuClient.key("last-job")), document2 = state.texts.find(function(t) {
      return t._nabu && t._nabu.documentId === nabuJob.documentId && t._nabu.sourceHash === nabuJob.sourceHash && sameSourceRef(t._nabu.sourceRef, nabuJob.sourceRef);
    });
    var notice = { queued: "This request is queued. The provider has not been dispatched.", running: "The provider is running. Cancel stops local application of the result; upstream work may still complete.", completed: nabuJob.applicableToCurrentSource ? "The completed result is available for its exact source and help language." : "This completed result belongs to an earlier source. It remains in history.", failed: "This request failed. Inspect the reason before authorizing a new request.", cancelled: "This request was cancelled locally. Existing work is preserved; upstream execution may already have occurred.", uncertain: "The provider outcome is uncertain. Inspect this receipt before authorizing new work; retry does not dispatch it again." }[nabuJob.status];
    nabuDialog("Generation receipt", "<p>" + esc3(notice) + "</p><p>Generated help is unreviewed. An uncertain request may already have incurred provider cost.</p><pre>" + esc3(JSON.stringify(fresh, null, 2)) + "</pre>" + (nabuJob.status === "queued" ? '<button class="btn primary" data-nabu="resume-job">Run this queued request</button>' : "") + (nabuJob.status === "completed" && document2 && saved && saved.id === nabuJob.id && saved.body && saved.targets ? '<button class="btn primary" data-nabu="apply-job">Apply this exact completed result</button>' : "") + (!["queued", "running"].includes(nabuJob.status) ? '<button class="btn" data-nabu="dismiss-job">Keep this receipt and allow a new request</button>' : ""));
    if (document2 && nabuJob.result) nabuJob.items.forEach(function(item) {
      nabuRecordExposure(item, document2);
    });
  }
  async function nabuReconcileGeneration() {
    var pending = nabuClient.read(nabuClient.key("pending-generation")), epoch = nabuClient.epoch;
    if (!pending || !pending.body) throw Error("There is no preserved generation request to reconcile.");
    try {
      var receipt = await nabuClient.command("/api/lexa/jobs", pending.body);
      nabuAcceptJob(receipt.job, epoch);
      nabuClient.persist(nabuClient.key("last-job"), { ...pending, id: nabuJob.id, documentId: pending.body.documentId });
      nabuClient.storage.removeItem(nabuClient.key("pending-generation"));
      nabuPendingGeneration = null;
      await nabuInspectJob();
      nabuBar();
    } catch (e) {
      if (epoch === nabuClient.epoch && [404, 409, 413, 422, 429].includes(e.status)) {
        nabuClient.persist(nabuClient.key("rejected-generation"), pending);
        nabuClient.storage.removeItem(nabuClient.key("pending-generation"));
        nabuPendingGeneration = null;
      }
      throw e;
    }
  }
  async function nabuResumeJob() {
    if (!nabuJob) throw Error("There is no selected generation receipt.");
    var epoch = nabuClient.epoch, id = nabuJob.id, fresh = nabuAcceptJob((await nabuClient.request("/api/lexa/jobs/" + encodeURIComponent(id))).job, epoch, id);
    if (fresh.status !== "queued") return nabuInspectJob();
    var result = await nabuClient.command("/api/lexa/jobs/" + encodeURIComponent(fresh.id) + "/run", { expectedRevision: fresh.revision });
    nabuAcceptJob(result.job, epoch, id);
    await nabuInspectJob();
    nabuBar();
  }
  async function nabuApplyRecovered() {
    var epoch = nabuClient.epoch, id = nabuJob && nabuJob.id;
    await nabuFlush();
    if (epoch !== nabuClient.epoch) throw Object.assign(Error("Your account changed."), { code: "LEXA_STALE" });
    var saved = nabuClient.read(nabuClient.key("last-job"));
    if (!saved || saved.id !== id || !nabuJob || id !== nabuJob.id || !saved.body || !saved.targets) throw Error("The original request mapping is unavailable.");
    var job = (await nabuClient.request("/api/lexa/jobs/" + encodeURIComponent(saved.id))).job, T = state.texts.find(function(t) {
      return t._nabu && t._nabu.documentId === job.documentId;
    });
    if (!T) throw Error("This source is no longer present.");
    nabuApplyAnnotations(job, saved.body, saved.targets, T);
    state.view = T.id;
    state.explanationLanguage = job.outputLanguage;
    var first = job.items[0];
    state.positions[T.id] = { start: first.start, end: first.end, anchorStart: first.start, anchorEnd: first.end, unit: "term", kind: "term", sourceAnchor: positionAnchor(T) };
    await nabuClient.saveSnapshot(state);
    if (epoch !== nabuClient.epoch) throw Object.assign(Error("Your account changed."), { code: "LEXA_STALE" });
    nabuClose();
    render();
  }
  async function nabuShowStructure(choice = null, profile = null) {
    var sequence = ++nabuStructureSequence;
    var T = cur(), r = nabuRange() || nabuSelectedRange();
    if (!T || !r) throw Error("Select an expression first.");
    var ctx = contextFor(T, nabuOutput(), r), epoch = nabuClient.epoch;
    function sameSelection() {
      var now = nabuRange();
      return sequence === nabuStructureSequence && now && now.start === r.start && now.end === r.end && epoch === nabuClient.epoch && contextCurrent(ctx, cur(), nabuOutput());
    }
    if (nabuConnected && languageCode(T.language)) {
      if (!T._nabu) await nabuFlush();
      else if (nabuClient.hasPending()) await nabuClient.retry();
      T = cur();
      if (!ctx.documentId && T?._nabu) {
        ctx.documentId = T._nabu.documentId;
        ctx.sourceHash = T._nabu.sourceHash;
        ctx.sourceRef = T._nabu.sourceRef;
      }
    }
    if (!sameSelection()) throw Error("The source changed. Select the current expression again.");
    if (!nabuConnected || !T._nabu?.sourceRef) {
      var local = offlineStructure(T, r);
      nabuStructure = { view: local, context: ctx, epoch };
      nabuDialog("Lexama \xB7 See the pieces", structureMarkup(local));
      return;
    }
    var meta = T._nabu, query = new URLSearchParams({ start: r.start, end: r.end, revision: meta.revision, sourceHash: meta.sourceHash });
    if (choice !== null) query.set("choice", choice);
    if (profile) query.set("profile", profile);
    var view = await nabuClient.request("/api/lexa/documents/" + encodeURIComponent(meta.documentId) + "/structure?" + query);
    if (!sameSelection()) return;
    checkStructure(view, cur(), r);
    nabuStructure = { view, context: ctx, epoch };
    nabuDialog("Lexama \xB7 See the pieces", structureMarkup(view));
    var pressed = $('#nabu-dialog [aria-pressed="true"]')?.dataset.unit || view.units[0].id;
    nabuPresent("structure", [{ range: r, value: view, part: pressed }]);
  }
  function nabuStructureUnit(id) {
    if (!nabuStructure || nabuStructure.epoch !== nabuClient.epoch || !contextCurrent(nabuStructure.context, cur(), nabuOutput())) throw Error("Select the current expression again.");
    var panel = $("#nabu-dialog .nabu-structure");
    if (!panel) return;
    panel.outerHTML = structureMarkup(nabuStructure.view, id);
    nabuPresent("structure", [{ range: nabuStructure.view.selection, value: nabuStructure.view, part: id }]);
    Array.from(document.querySelectorAll("#nabu-dialog [data-unit]")).find(function(el) {
      return el.dataset.unit === id;
    })?.focus();
  }
  function nabuDialog(title, content) {
    nabuRestoreFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : $('[data-nabu="account"]');
    var dialog = $("#nabu-dialog");
    dialog.innerHTML = '<section role="dialog" aria-modal="true" aria-labelledby="nabu-dialog-title"><h2 id="nabu-dialog-title">' + esc3(title) + "</h2>" + content + '<div class="row"><button class="btn" data-nabu="close">Close</button></div><div id="nabu-dialog-message" role="status" aria-live="polite"></div></section>';
    dialog.hidden = false;
    var first = dialog.querySelector("input,button,select,a[href]");
    if (first) first.focus();
  }
  function nabuClose() {
    nabuPuzzle = null;
    ++nabuStructureSequence;
    nabuPresented.delete("structure");
    nabuHistoricalVisible.forEach(function(ref) {
      nabuRecordHistorical(ref, true);
    });
    nabuHistoricalVisible = [];
    var d = $("#nabu-dialog");
    d.hidden = true;
    d.innerHTML = "";
    var target = nabuRestoreFocus && nabuRestoreFocus.isConnected ? nabuRestoreFocus : $('[data-nabu="account"]');
    if (target) target.focus();
  }
  function nabuAccount() {
    var user = nabuClient.session.user;
    nabuDialog("Nabu account and Lexa data", (user ? "<p>Signed in as <b>" + esc3(user.handle) + '</b>. Guest texts are kept separately.</p><button class="btn" data-nabu="logout">Sign out</button><button class="btn" data-nabu="rotate-recovery">Replace recovery code</button>' : '<form id="nabu-auth"><label>Handle<input name="handle" autocomplete="username" autocapitalize="none" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" aria-describedby="nabu-handle-help" required></label><p class="small" id="nabu-handle-help">Use 3\u201324 letters (A\u2013Z), numbers or underscores.</p><label>Password<input name="password" type="password" autocomplete="current-password" minlength="1" maxlength="256" aria-describedby="nabu-password-help" required></label><p class="small" id="nabu-password-help">New accounts require at least 12 characters, up to 128. To sign in, use your existing password.</p><label>Invitation code, if required for a new account<input name="invite" autocomplete="off" maxlength="128" aria-describedby="nabu-invite-help"></label><p class="small" id="nabu-invite-help">Enter the code provided by this server\u2019s operator. An invitation is not needed to sign in to an existing account.</p><div class="row"><button class="btn primary" type="submit">Sign in</button><button class="btn" type="button" data-nabu="register">Create account</button><button class="btn" type="button" data-nabu="recover-account">Forgot password?</button></div></form>') + '<p>Export preserves notes, manual marks, cached annotations and settings. Import is explicit. An imported annotation never creates assessment evidence.</p><div class="row"><button class="btn" data-nabu="export-local">Export current browser draft</button>' + (user ? '<button class="btn" data-nabu="export-server">Export account and history</button><button class="btn" data-nabu="guest-import">Preview guest import</button>' : "") + '</div><label>Import a Lexa JSON export<input id="nabu-import-file" type="file" accept="application/json,.json"></label>' + (user ? '<div class="row"><button class="btn" data-nabu="retry-import">Review pending import</button><button class="btn" data-nabu="retry">Retry pending save</button><button class="btn" data-nabu="reload">Archive local draft and reload account</button></div>' + (nabuPendingGeneration ? '<button class="btn" data-nabu="reconcile-generation">Reconcile the preserved generation request</button><p>This retrieves or records the original queued request. It does not dispatch the provider.</p>' : "") + "<p>Reload preserves a browser recovery copy. It never forces a conflicting overwrite.</p>" : "<p>For a draft saved on another origin, export JSON there and choose that file here. This page cannot read another origin\u2019s browser storage.</p>" + (nabuGuestBlocked ? '<p>The unreadable original is retained in the browser export.</p><button class="btn" data-nabu="reset-guest">Archive unsupported snapshot and start empty</button>' : "")));
  }
  function nabuRecovery(rotate) {
    nabuDialog(rotate ? "Replace recovery code" : "Recover your account", "<p>" + (rotate ? "Your old code stops working immediately. Your password stays the same." : "Use the one-use recovery code you saved for this server. Resetting the password signs out previous sessions. Older accounts without a saved code cannot use self-service recovery.") + '</p><form id="' + (rotate ? "nabu-rotate-recovery" : "nabu-recover") + '">' + (rotate ? "" : '<label>Handle<input name="handle" autocomplete="username" pattern="[A-Za-z0-9_]{3,24}" required></label><label>Recovery code<input name="code" autocomplete="off" minlength="20" maxlength="128" required></label>') + "<label>" + (rotate ? "Current password" : "New password") + '<input name="password" type="password" autocomplete="' + (rotate ? "current-password" : "new-password") + '" minlength="' + (rotate ? 1 : 12) + '" maxlength="256" required></label><p>Keep the replacement code private. It is shown once and is not included in exports.</p><button class="btn primary" type="submit">' + (rotate ? "Create replacement code" : "Reset password") + "</button></form>");
  }
  async function nabuRecover(rotate) {
    var form = $("#" + (rotate ? "nabu-rotate-recovery" : "nabu-recover"));
    if (nabuAuthBusy || !form || !form.reportValidity()) return;
    var expected = nabuClone(nabuClient.session), epoch = nabuClient.epoch, sequence = ++nabuAuthSequence;
    var body = rotate ? { password: form.elements.password.value } : nabuClient.accountInput({ handle: form.elements.handle.value, code: form.elements.code.value, password: form.elements.password.value }, "recover");
    if (rotate && !expected.user) throw Error("Sign in before replacing a recovery code.");
    var button = form.querySelector("button");
    button.disabled = true;
    nabuAuthBusy = true;
    form.elements.password.value = "";
    if (form.elements.code) form.elements.code.value = "";
    try {
      var response = await fetch(rotate ? "/api/account/recovery" : "/api/recover", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", ...rotate ? { "X-CSRF-Token": expected.csrf, "X-Nabu-Account": expected.user.id } : {} }, body: JSON.stringify(body) }), result = null;
      try {
        result = await response.json();
      } catch (e) {
      }
      if (epoch !== nabuClient.epoch || sequence !== nabuAuthSequence) throw Object.assign(Error("The account changed. The recovery result was discarded."), { code: "LEXA_STALE" });
      if (!response.ok) {
        var detail = result && result.detail, safe = response.status >= 400 && response.status < 500 && typeof detail === "string" && detail.length <= 400 && !/[\x00-\x1f\x7f]/.test(detail);
        throw Error(safe ? detail : "Recovery could not be confirmed. Check your account access before retrying.");
      }
      if (!result || typeof result.recoveryCode !== "string" || result.recoveryCode.length < 20 || result.recoveryCode.length > 128) throw Error("The recovery response could not be verified. Check your account access before retrying.");
      var session = await nabuClient.refreshSession(), verified = nabuClient.epoch;
      if (sequence !== nabuAuthSequence || (rotate ? session.user?.id !== expected.user.id || session.csrf !== expected.csrf : !!session.user)) throw Object.assign(Error("The account changed. The replacement code was not displayed."), { code: "LEXA_STALE" });
      await nabuConnect();
      if (verified !== nabuClient.epoch || sequence !== nabuAuthSequence) return;
      nabuDialog("Save your replacement recovery code", "<p>" + (rotate ? "Your previous recovery code is now invalid." : "Your password was changed and previous sessions were signed out. Sign in using the new password.") + '</p><p><code id="nabu-recovery-code">' + esc3(result.recoveryCode) + "</code></p><p>Save this one-use code somewhere private. It is not stored in Lexa\u2019s browser data or exports.</p>");
    } finally {
      nabuAuthBusy = false;
      if (button.isConnected) button.disabled = false;
    }
  }
  function nabuDownload(value, name) {
    var blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }), url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function() {
      URL.revokeObjectURL(url);
    }, 1e3);
  }
  function nabuLocalExport() {
    var archive = nabuClient.session.user ? nabuClient.key("source-recovery") : "nabu-lexa:guest-source-recovery";
    var read = function(key) {
      try {
        return localStorage.getItem(key);
      } catch (e) {
        return null;
      }
    };
    var pending = {};
    if (nabuClient.session.user) ["pending-state", "draft", "commands", "pending-import", "rejected-import", "pending-generation", "recovery"].forEach(function(suffix) {
      pending[suffix] = read(nabuClient.key(suffix));
    });
    return { schemaVersion: 1, state: nabuClone(state), pendingAccountWork: pending, rawLocalSourceRecovery: read(archive), rawGuestImportArchives: !nabuClient.session.user ? read("nabu-lexa:guest-import-archives") : null, originalLegacySnapshot: !nabuClient.session.user ? read("clickable-reader-v0") : null, rawGuestSnapshot: !nabuClient.session.user ? read(nabuGuestKey) : null };
  }
  function nabuImportGuest(checked) {
    if (nabuGuestBlocked) throw Error("Archive or export the unsupported guest snapshot before importing. The original is unchanged.");
    var archiveKey = "nabu-lexa:guest-import-archives", archives = JSON.parse(localStorage.getItem(archiveKey) || "[]");
    if (!Array.isArray(archives)) throw Error("The guest import archive is unreadable. Export it before retrying.");
    var encoded = JSON.stringify(checked), record = archives.find(function(a) {
      return a.id && Array.isArray(a.mapping) && JSON.stringify(a.snapshot) === encoded;
    }), candidate = nabuClone(state);
    var receipts = Array.isArray(candidate.guestImportReceipts) ? candidate.guestImportReceipts.slice() : [];
    if (record && receipts.includes(record.id)) {
      nabuStatus = "This exact guest snapshot was already imported.";
      return;
    }
    if (!record) {
      record = { id: crypto.randomUUID(), at: Date.now(), snapshot: nabuClone(checked), mapping: checked.texts.map(function(t, i) {
        return { index: i, legacyId: t.id, clientId: "import-" + crypto.randomUUID() };
      }) };
      archives.push(record);
    }
    var used = new Set(candidate.texts.map(function(t) {
      return t.id;
    }));
    record.mapping.forEach(function(m) {
      if (used.has(m.clientId)) throw Error("This import identity already exists. Export and reconcile the guest data before retrying.");
      used.add(m.clientId);
      var copy = nabuClone(checked.texts[m.index]);
      copy.id = m.clientId;
      delete copy._nabu;
      candidate.texts.push(copy);
    });
    Object.keys(checked).forEach(function(k) {
      if (!["v", "texts", "_nabu", "positions", "guestImportReceipts"].includes(k) && !Object.prototype.hasOwnProperty.call(candidate, k)) candidate[k] = nabuClone(checked[k]);
    });
    if (checked.positions && typeof checked.positions === "object" && !Array.isArray(checked.positions)) {
      candidate.positions = candidate.positions || {};
      record.mapping.forEach(function(m) {
        if (record.mapping.filter(function(x) {
          return x.legacyId === m.legacyId;
        }).length === 1 && Object.prototype.hasOwnProperty.call(checked.positions, m.legacyId)) candidate.positions[m.clientId] = nabuClone(checked.positions[m.legacyId]);
      });
    }
    candidate.guestImportReceipts = receipts.concat(record.id);
    candidate = nabuNormalize(candidate);
    localStorage.setItem(archiveKey, JSON.stringify(archives));
    localStorage.setItem(nabuGuestKey, JSON.stringify(candidate));
    state = candidate;
    storageOk = true;
    nabuStatus = "Guest import saved in this browser; original archived.";
  }
  async function nabuPreview(snapshot) {
    var checked = inspectSnapshot(snapshot), epoch = nabuClient.epoch, result = nabuClient.session.user ? await nabuClient.request("/api/lexa/import/preview", { method: "POST", body: { snapshot: checked } }) : { counts: { texts: checked.texts.length }, issues: [] };
    if (epoch !== nabuClient.epoch) return;
    nabuDialog("Review this import", "<p>" + checked.texts.length + " texts. Existing texts and exact original import data will be preserved. Manual marks remain manual.</p><pre>" + esc3(JSON.stringify(result, null, 2)) + '</pre><button class="btn primary" id="nabu-confirm-import">Import these texts</button>');
    $("#nabu-confirm-import").onclick = async function() {
      var button = this;
      if (button.disabled) return;
      button.disabled = true;
      try {
        if (epoch !== nabuClient.epoch) throw Error("Your account changed. Preview again.");
        if (nabuClient.session.user) {
          if (!nabuClient.read(nabuClient.key("pending-import"))) await nabuFlush();
          var receipt = await nabuClient.importSnapshot(checked);
          if (epoch !== nabuClient.epoch) throw Object.assign(Error("Your account changed."), { code: "LEXA_STALE" });
          state = nabuNormalize(receipt.state);
          nabuStatus = "Import saved to this account; original archived.";
        } else nabuImportGuest(checked);
        nabuClose();
        render();
      } catch (e) {
        nabuDialogError(e);
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    };
  }
  function nabuDialogError(e) {
    if (e.code === "LEXA_STALE") return;
    nabuError(e);
    var target = $("#nabu-dialog-message");
    if (target) target.textContent = e.message;
  }
  async function nabuAuth(register) {
    var form = $("#nabu-auth");
    if (nabuAuthBusy || !form || !form.reportValidity()) return;
    var body = nabuClient.accountInput({ handle: form.elements.handle.value, password: form.elements.password.value, invite: form.elements.invite.value }, register ? "register" : "login");
    var epoch = nabuClient.epoch, sequence = ++nabuAuthSequence, buttons = Array.from(form.querySelectorAll("button"));
    nabuAuthBusy = true;
    buttons.forEach(function(button) {
      button.disabled = true;
    });
    form.elements.password.value = "";
    try {
      var response = await fetch(register ? "/api/register" : "/api/login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), result = null;
      try {
        result = await response.json();
      } catch (e) {
      }
      if (epoch !== nabuClient.epoch || sequence !== nabuAuthSequence) throw Object.assign(Error("Your account changed. The earlier sign-in result was discarded."), { code: "LEXA_STALE" });
      if (!response.ok) {
        var detail = result && result.detail, safe = response.status >= 400 && response.status < 500 && typeof detail === "string" && detail.length <= 400 && !/[\x00-\x1f\x7f]/.test(detail);
        throw Error(safe ? detail : register ? "Account creation could not be confirmed. Check the details or try signing in." : "Sign-in failed. Check the account details and try again.");
      }
      if (!result || !result.user || typeof result.user.id !== "string" || typeof result.csrf !== "string" || !result.csrf) throw Error("The account response could not be verified. Try signing in to check the account.");
      var session = await nabuClient.refreshSession();
      if (sequence !== nabuAuthSequence || session.user?.id !== result.user.id || session.csrf !== result.csrf) throw Object.assign(Error("Your account changed. The recovery code was not displayed."), { code: "LEXA_STALE" });
      var verifiedEpoch = nabuClient.epoch;
      nabuClose();
      await nabuConnect();
      if (register && typeof result.recoveryCode === "string" && result.recoveryCode.length > 0 && result.recoveryCode.length <= 256 && verifiedEpoch === nabuClient.epoch && sequence === nabuAuthSequence && nabuClient.session.user?.id === result.user.id && nabuClient.session.csrf === result.csrf) {
        nabuDialog("Save your recovery code", '<p>Your account was created. Save this recovery code somewhere private so you can recover access if you forget your password.</p><p><code id="nabu-recovery-code">' + esc3(result.recoveryCode) + "</code></p><p>This code is shown once here. It is not saved in Lexa\u2019s browser data or exports.</p>");
      }
    } finally {
      nabuAuthBusy = false;
      if (form.isConnected) buttons.forEach(function(button) {
        button.disabled = false;
      });
    }
  }
  async function nabuCircuit(practice) {
    var T = cur(), epoch = nabuClient.epoch, output = nabuOutput();
    if (!T) throw Error("Open the source you want to save or practise.");
    function range() {
      var current2 = cur();
      return current2 && ((!practice && nabuSelectionKind === "term" ? nabuSelectedRange() : nabuRange()) || { start: 0, end: current2.text.length });
    }
    var r = range(), ctx = contextFor(T, output, r), hadAuthority = !!T._nabu;
    function unchanged() {
      if (epoch !== nabuClient.epoch) throw Object.assign(Error("Your account changed. The original action was stopped."), { code: "LEXA_STALE" });
      var selected = range();
      if (!contextCurrent(ctx, cur(), nabuOutput()) || !selected || selected.start !== r.start || selected.end !== r.end) throw Error("The source, selection or help language changed. The original work is preserved; choose the action again for this view.");
    }
    await nabuFlush();
    T = cur();
    if (!hadAuthority && T && T._nabu) {
      ctx.documentId = T._nabu.documentId;
      ctx.sourceHash = T._nabu.sourceHash;
      ctx.sourceRef = T._nabu.sourceRef;
    }
    unchanged();
    if (!T._nabu || !T._nabu.sourceRef) throw Error("Choose a registered source language and save this text first.");
    if (!validSpan(T.text, r.start, r.end)) throw Error("Select a passage first.");
    if (practice) {
      nabuDisplayedSupport();
      await nabuFinishExposures(unchanged);
    }
    unchanged();
    var ref = nabuClone(T._nabu.sourceRef);
    var command = function(path, body, method) {
      unchanged();
      return nabuClient.command(path, body, method || "POST", null, unchanged);
    };
    if (!practice) {
      if (r.end - r.start > 600) throw Error("Choose a shorter excerpt (up to 600 text units) to save in Nabu. The full text stays in Lexa.");
      var contentId = ref.contentId;
      if (r.start !== 0 || r.end !== T.text.length) {
        var title = Array.from(T.title || "My Lexa source").reduce(function(s, c) {
          return s.length + c.length <= 100 ? s + c : s;
        }, "");
        var intake = { parentSourceRef: ref, language: ref.language, text: T.text, title, origin: "highlight", selectionStart: r.start, selectionEnd: r.end };
        if (typeof T.variety === "string" && T.variety.trim() && T.variety.length <= 100) intake.variety = T.variety;
        if (okUrl(T.sourceUrl || T.audio)) intake.sourceUrl = T.sourceUrl || T.audio;
        if (T.sourceImport) intake.sourceImport = nabuClone(T.sourceImport);
        if (T.segments) intake.segments = nabuClone(T.segments);
        if (T.media) intake.media = Object.fromEntries(["kind", "url", "mimeType"].filter(function(key) {
          return T.media[key] != null;
        }).map(function(key) {
          return [key, T.media[key]];
        }));
        var created = await command("/api/circuit/intake", intake);
        contentId = created.contentId || created.source.contentId;
      }
      await command("/api/circuit/keep", { contentId, mode: "reference" });
      unchanged();
      nabuStatus = "Saved in Nabu as a reference \xB7 original position retained";
      nabuBar();
      return;
    }
    var current = await nabuClient.request("/api/circuit/workspace", { guard: unchanged });
    unchanged();
    await command("/api/circuit/workspace", { expectedRevision: current.revision, workspace: { ...current.workspace, space: "practice", productMode: null, sourceRef: ref, position: { selectionStart: r.start, selectionEnd: r.end }, explanationLanguage: output } }, "PUT");
    unchanged();
    window.location.assign("/learn");
  }
  document.querySelector(".top").insertAdjacentHTML("afterend", '<div class="nabu-bar" id="nabu-bar"></div><div class="nabu-source" id="nabu-source"></div>');
  document.body.insertAdjacentHTML("beforeend", '<div class="nabu-dialog" id="nabu-dialog" hidden></div>');
  document.addEventListener("click", async function(ev) {
    var control = ev.target.closest("[data-nabu]");
    if (!control) return;
    var action = control.dataset.nabu;
    if (action === "learn") ev.preventDefault();
    try {
      if (action === "examples") {
        var menu = examples.filter((e) => e.id !== "en-bank-finance").map((e) => '<button class="btn example-choice" data-nabu="open-example" data-example="' + esc3(e.id) + '"><span>' + esc3(e.title) + "</span><small>" + esc3(languages.find((l) => l.code === e.language)?.name || e.language) + "</small></button>").join("");
        nabuDialog("Reading examples", '<div class="nabu-examples">' + menu + "</div>");
      } else if (action === "open-example") {
        var entry = examples.find((e) => e.id === control.dataset.example);
        if (!entry) return;
        var raw = entry.id === "en-bank-shore" ? "I waited on the river bank until the bank opened." : entry.frame, language = languages.find((l) => l.code === entry.language).name;
        var demo = state.texts.find((t) => t.councilExample === entry.id && t.text === raw && t.language === language);
        if (!demo) {
          demo = blank({ id: "example-" + crypto.randomUUID(), language, lang: scriptOf(language, raw), text: raw, title: entry.title });
          demo.councilExample = entry.id;
          state.texts.push(demo);
        }
        var openingEpoch = nabuClient.epoch;
        state.view = demo.id;
        editing = false;
        nabuClose();
        save();
        render();
        if (nabuConnected) {
          await nabuFlush();
          if (openingEpoch !== nabuClient.epoch || cur()?.id !== demo.id || cur().text !== raw) return;
        }
        var at = raw.indexOf(entry.id === "en-look-up" ? "up" : entry.focus[0]), focusToken = tlines.flatMap((l, i) => l.segs.map((x) => ({ x, i }))).find((v) => v.x.w && v.x.start <= at && at < v.x.end);
        if (focusToken) select(keyOf(focusToken.x.s, demo.lang), focusToken.x.n, focusToken.i);
      } else if (action === "undo-mark") {
        var T = cur(), last = nabuLastMark;
        if (last && T?.id === last.id && T.text === last.text && T.status[last.form] === last.next) {
          if (last.had) T.status[last.form] = last.prior;
          else delete T.status[last.form];
          nabuLastMark = null;
          save();
          refresh();
        }
      } else if (action === "account") nabuAccount();
      else if (action === "close") nabuClose();
      else if (action === "register") await nabuAuth(true);
      else if (action === "recover-account") nabuRecovery(false);
      else if (action === "rotate-recovery") nabuRecovery(true);
      else if (action === "retry-import") {
        var pendingImport = nabuClient.read(nabuClient.key("pending-import"));
        if (!pendingImport) throw Error("There is no unresolved import.");
        await nabuPreview(pendingImport.snapshot);
      } else if (action === "logout") {
        nabuClient.persist(nabuClient.key("draft"), inspectSnapshot(state));
        var response = await fetch("/api/logout", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": nabuClient.session.csrf, "X-Nabu-Account": nabuClient.session.user.id }, body: "{}" });
        if (!response.ok) throw Error("Sign-out was not accepted. Your local draft is preserved.");
        nabuClose();
        await nabuConnect();
      } else if (action === "export-local") nabuDownload(nabuLocalExport(), "Nabu-Lexa-browser-export.json");
      else if (action === "export-server") nabuDownload(await nabuClient.request("/api/lexa/export"), "Nabu-Lexa-account-export.json");
      else if (action === "guest-import") await nabuPreview(nabuGuest());
      else if (action === "reset-guest" && !nabuClient.session.user && nabuGuestBlocked) {
        localStorage.setItem("nabu-lexa:guest-recovery:" + crypto.randomUUID(), JSON.stringify(nabuGuestBlocked));
        nabuGuestBlocked = null;
        state = nabuNormalize(emptyState());
        save();
        nabuClose();
        render();
      } else if (action === "retry") {
        await nabuClient.retry();
        nabuClose();
        render();
      } else if (action === "reload") {
        var result = await nabuClient.discardAndReload();
        state = nabuNormalize(result.state);
        nabuClose();
        render();
      } else if (action === "keep") await nabuCircuit(false);
      else if (action === "practice") await nabuCircuit(true);
      else if (action === "learn") {
        if (nabuClient.session.user) {
          await nabuFlush();
          nabuDisplayedSupport();
          await nabuFinishExposures();
        }
        window.location.assign("/learn");
      } else if (action === "structure") await nabuShowStructure();
      else if (action === "structure-unit") nabuStructureUnit(control.dataset.unit);
      else if (action === "lexama-choice") await nabuShowStructure(Number(control.dataset.choice), nabuStructure?.view.lexama?.profile);
      else if (action === "lexama-profile") await nabuShowStructure(null, control.dataset.profile);
      else if (action === "passage-help") {
        var current = scribeSubj();
        if (current) await nabuGenerate("context-analysis", [current], void 0, scribeScope === "topic" ? "selection" : scribeScope);
      } else if (action === "term") {
        var r = nabuSelectedRange();
        if (r) await nabuGenerate("term-cards", [r]);
      } else if (action === "translate") await prepareLt(true);
      else if (action === "cancel") {
        if (!nabuJob) throw Error("There is no selected generation to cancel.");
        var jobEpoch = nabuClient.epoch, jobId = nabuJob.id, job = nabuAcceptJob((await nabuClient.request("/api/lexa/jobs/" + encodeURIComponent(jobId))).job, jobEpoch, jobId);
        nabuAcceptJob((await nabuClient.command("/api/lexa/jobs/" + encodeURIComponent(job.id) + "/cancel", { expectedRevision: job.revision })).job, jobEpoch, jobId);
        nabuBar();
      } else if (action === "job") await nabuInspectJob();
      else if (action === "reconcile-generation") await nabuReconcileGeneration();
      else if (action === "resume-job") await nabuResumeJob();
      else if (action === "apply-job") await nabuApplyRecovered();
      else if (action === "dismiss-job") {
        nabuClient.persist(nabuClient.key("last-job"), null);
        nabuJob = null;
        nabuClose();
        nabuBar();
      } else if (action === "history") {
        var T = cur(), history = T._nabu ? await nabuClient.request("/api/lexa/documents/" + encodeURIComponent(T._nabu.documentId) + "/history") : { document: T, rawLocalSourceRecovery: nabuLocalExport().rawLocalSourceRecovery };
        nabuDialog("Source and annotation history", "<p>Previous source revisions, cached help and manual marks are historical records. They are not assessment outcomes.</p><pre>" + esc3(JSON.stringify(history, null, 2)) + "</pre>");
        if (T.text && Object.keys(T.gloss || {}).length) nabuRecordExposure({ start: 0, end: T.text.length }, T, true);
        nabuHistoricalVisible = [];
        [history.current, ...history.history || []].filter(Boolean).forEach(function(row2) {
          try {
            var ref = typeof row2.source_ref === "string" ? JSON.parse(row2.source_ref) : row2.source_ref, payload = typeof row2.payload === "string" ? JSON.parse(row2.payload) : row2.payload, doc = payload && (payload.document || payload);
            if (ref && doc && ["gloss", "lines", "lt", "qa", "gl", "ll", "tl", "notes"].some(function(k) {
              return doc[k] && Object.keys(doc[k]).length;
            })) {
              nabuHistoricalVisible.push(ref);
              nabuRecordHistorical(ref, true);
            }
          } catch (e) {
          }
        });
      }
    } catch (e) {
      nabuDialogError(e);
    }
  });
  document.addEventListener("toggle", function(ev) {
    var el = ev.target;
    if (!el.open || !nabuConnected || !A) return;
    var T = cur(), r = nabuSelectedRange();
    if (r && el.classList.contains("nabu-why")) {
      var card = nabuCard(T, sel.key, r);
      nabuRecordExposure(r, T, false, "dictionary", "reason", nabuArtifact(card, "reason"), crypto.randomUUID());
    } else if (el.closest(".nabu-structure-detail") && nabuStructure?.view.mnemonic) {
      var view = nabuStructure.view;
      nabuRecordExposure(view.selection, T, false, "structure", "memory-aid", nabuArtifact(view, "memory-aid"), crypto.randomUUID());
    }
  }, true);
  document.addEventListener("submit", function(ev) {
    if (ev.target.id === "nabu-auth") {
      ev.preventDefault();
      nabuAuth(false).catch(nabuDialogError);
    } else if (ev.target.id === "nabu-recover" || ev.target.id === "nabu-rotate-recovery") {
      ev.preventDefault();
      nabuRecover(ev.target.id === "nabu-rotate-recovery").catch(nabuDialogError);
    }
  });
  document.addEventListener("change", async function(ev) {
    try {
      if (ev.target.id === "nabu-scribe-scope") {
        scribeScope = ev.target.value;
      } else if (ev.target.id === "nabu-output") {
        state.explanationLanguage = ev.target.value;
        save();
        if (A) refresh();
        nabuBar();
      } else if (ev.target.id === "nabu-import-file" && ev.target.files[0]) {
        var file = ev.target.files[0];
        if (file.size > MAX_STATE_BYTES) throw Error("The import exceeds 4 MiB.");
        await nabuPreview(await file.text());
      }
    } catch (e) {
      nabuDialogError(e);
    }
  });
  document.addEventListener("keydown", function(ev) {
    var d = $("#nabu-dialog");
    if (d.hidden) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      nabuClose();
    } else if (ev.key === "Tab") {
      var controls = [...d.querySelectorAll("input,button,select,a[href]")].filter(function(x) {
        return !x.disabled;
      });
      if (!controls.length) return;
      var first = controls[0], last = controls[controls.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    }
  }, true);
  var nabuOriginalDrops = renderDrops;
  renderDrops = function() {
    nabuOriginalDrops();
    var more = $("#more");
    if (more && !more.hidden && cur() && A) more.insertAdjacentHTML("beforeend", '<button class="btn" data-nabu="translate"' + (sampleState === "ready" ? "" : " disabled") + '>Generate missing line translations</button><p class="nabu-manual">System language changes the interface. Help language is selected above. Device speech uses available browser voices; it is not source audio alignment or a pronunciation assessment.</p>');
  };
  function nabuResumeConnection() {
    if (nabuStandalone) return;
    var previous = nabuClient.epoch;
    nabuClient.refreshSession().then(function() {
      if (previous !== nabuClient.epoch || !nabuConnected) nabuConnect();
      else nabuBar();
    }).catch(function(e) {
      if (e.code === "LEXA_STALE") return;
      nabuStatus = "Reconnecting \xB7 your reading position is preserved";
      nabuBar();
    });
  }
  window.addEventListener("focus", nabuResumeConnection);
  window.addEventListener("online", nabuResumeConnection);
  window.addEventListener("offline", function() {
    if (!nabuStandalone) {
      nabuStatus = "Reconnecting \xB7 your reading position is preserved";
      nabuBar();
    }
  });
  window.addEventListener("storage", function(ev) {
    if (ev.key && ev.key.startsWith("nabu-lexa:account:")) nabuResumeConnection();
  });
  window.addEventListener("beforeunload", function(ev) {
    if (nabuClient.session.user && (nabuClient.running || nabuClient.paused || nabuClient.desired)) {
      ev.preventDefault();
      ev.returnValue = "";
    }
  });
  load();
  sampleState = "none";
  render();
  window.NabuLexa = { ready: nabuConnect(), snapshot: function() {
    return nabuClone(state);
  }, source: function() {
    return cur() && nabuClone(cur());
  }, selection: function() {
    var r = nabuRange();
    return r && { start: r.start, end: r.end };
  }, flush: nabuFlush, previewImport: nabuPreview, generate: nabuGenerate, client: nabuClient };
  var nabuLayoutShowing = false;
  var nabuLayoutOpener = null;
  var nabuLayoutOpenerKey = null;
  var nabuLayoutBackground = /* @__PURE__ */ new Map();
  function nabuControlKey(el) {
    if (!el || el === document.body) return null;
    var attrs = {};
    ["id", "data-act", "data-v", "data-k", "data-id", "data-nabu", "data-n", "data-li"].forEach(function(k) {
      if (el.hasAttribute(k)) attrs[k] = el.getAttribute(k);
    });
    return Object.keys(attrs).length ? { tag: el.tagName, attrs } : null;
  }
  function nabuFindControl(root, key) {
    if (!root || !key) return null;
    return Array.from(root.querySelectorAll("button,input,select,textarea,a[href],[tabindex]")).find(function(el) {
      return el.tagName === key.tag && Object.keys(key.attrs).every(function(k) {
        return el.getAttribute(k) === key.attrs[k];
      }) && !el.disabled && !el.closest("[hidden]");
    }) || null;
  }
  function nabuLayoutControls(root) {
    return Array.from(root.querySelectorAll("button,input,select,textarea,a[href],[tabindex]")).filter(function(el) {
      return !el.disabled && el.tabIndex >= 0 && !el.closest("[hidden]") && el.getAttribute("aria-hidden") !== "true";
    });
  }
  function nabuLayoutInert(active) {
    if (active) {
      Array.from(document.body.children).forEach(function(el) {
        if (el.id === "modal" || el.id === "nabu-dialog" || /^(SCRIPT|STYLE)$/.test(el.tagName)) return;
        if (!nabuLayoutBackground.has(el)) nabuLayoutBackground.set(el, el.hasAttribute("inert"));
        el.setAttribute("inert", "");
      });
    } else {
      nabuLayoutBackground.forEach(function(was, el) {
        if (!was) el.removeAttribute("inert");
      });
      nabuLayoutBackground.clear();
    }
  }
  document.addEventListener("click", function(ev) {
    var el = ev.target.closest && ev.target.closest("[data-act]");
    if (el && !nabuLayoutShowing && ["open-layout", "open-table", "open-study", "lib-study"].includes(el.dataset.act)) {
      nabuLayoutOpener = el;
      nabuLayoutOpenerKey = nabuControlKey(el);
    }
  }, true);
  var nabuAccessibleLayout = renderLayout;
  renderLayout = function() {
    var outer = $("#modal"), active = document.activeElement, previous = nabuControlKey(active), wasInside = outer && outer.contains(active);
    if (!nabuLayoutShowing && !nabuLayoutOpener) {
      nabuLayoutOpener = active;
      nabuLayoutOpenerKey = previous;
    }
    nabuAccessibleLayout();
    outer = $("#modal");
    if (!outer || outer.hidden) {
      nabuLayoutShowing = false;
      nabuLayoutInert(false);
      return;
    }
    var dialog = outer.querySelector('[role="dialog"]');
    if (!dialog) return;
    dialog.setAttribute("aria-modal", "true");
    if (outer.getAttribute("aria-label")) dialog.setAttribute("aria-label", outer.getAttribute("aria-label"));
    outer.removeAttribute("role");
    outer.removeAttribute("aria-modal");
    outer.removeAttribute("aria-label");
    nabuLayoutInert(true);
    if (!nabuLayoutShowing || wasInside) {
      var focusTarget = wasInside && nabuFindControl(dialog, previous) || nabuLayoutControls(dialog)[0];
      if (!focusTarget) {
        dialog.tabIndex = -1;
        focusTarget = dialog;
      }
      focusTarget.focus({ preventScroll: true });
    }
    nabuLayoutShowing = true;
  };
  var nabuAccessibleClose = closeWindow;
  closeWindow = function() {
    var previous = nabuLayoutOpener, key = nabuLayoutOpenerKey;
    nabuAccessibleClose();
    nabuLayoutOpener = null;
    nabuLayoutOpenerKey = null;
    var target = previous && previous.isConnected ? previous : nabuFindControl(document, key);
    if (!target || target.closest("[hidden]")) target = $("#sheet .t.hit") || $('[data-act="open-study"]') || $('[data-nabu="account"]');
    if (target) target.focus({ preventScroll: true });
  };
  document.addEventListener("keydown", function(ev) {
    var outer = $("#modal"), account = $("#nabu-dialog");
    if (!outer || outer.hidden || account && !account.hidden) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      closeWindow();
      return;
    }
    if (ev.key !== "Tab") return;
    var dialog = outer.querySelector('[role="dialog"]'), list = dialog && nabuLayoutControls(dialog);
    if (!list || !list.length) {
      ev.preventDefault();
      return;
    }
    var first = list[0], last = list[list.length - 1], current = document.activeElement;
    if (ev.shiftKey && (current === first || !dialog.contains(current))) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && (current === last || !dialog.contains(current))) {
      ev.preventDefault();
      first.focus();
    }
  }, true);
  var nabuPuzzle = null;
  function nabuPuzzleOpen(language, fromSource = false) {
    var pack, context = null, source = null, parentScope = null;
    if (fromSource) {
      if (!nabuStructure || nabuStructure.epoch !== nabuClient.epoch || !contextCurrent(nabuStructure.context, cur(), nabuOutput())) throw Error("Select the current source again.");
      source = nabuClone(cur());
      context = nabuClone(nabuStructure.context);
      pack = sourcePuzzle(nabuStructure.view, source);
      parentScope = nabuClone(nabuStructure.view.scope ?? nabuStructure.view.selection);
    } else pack = puzzleCatalog.packs.find((p) => p.language === language) || puzzleCatalog.packs[0];
    nabuPuzzle = { pack, ids: [], active: null, exampleIndex: -1, epoch: nabuClient.epoch, context, source, parentScope, saving: false };
    nabuDialog("Build with pieces", puzzleMarkup(nabuPuzzle, languages));
  }
  function nabuPuzzleGuard(model) {
    if (!model || model !== nabuPuzzle || model.epoch !== nabuClient.epoch || $("#nabu-dialog").hidden || model.context && !contextCurrent(model.context, cur(), nabuOutput())) throw Object.assign(Error("The account or source changed. Open the workshop again."), { code: "LEXA_STALE" });
  }
  function nabuPuzzleRender(focus2) {
    nabuPuzzleGuard(nabuPuzzle);
    var panel = $(".lexama-workshop");
    if (!panel) return;
    panel.outerHTML = puzzleMarkup(nabuPuzzle, languages);
    var target = focus2 === "language" ? $("[data-puzzle-language]") : Array.from(document.querySelectorAll('[data-nabu="puzzle-focus"]')).find((el) => el.dataset.piece === nabuPuzzle.active);
    (target || $('[data-nabu="puzzle-add"]:not(:disabled)'))?.focus();
  }
  async function nabuPuzzleSave() {
    var model = nabuPuzzle;
    nabuPuzzleGuard(model);
    if (model.saving) return;
    var result = composePieces(model.pack, model.ids);
    if (!result.recipe) throw Error("Assemble a declared result first.");
    var signature = JSON.stringify(model.ids), originalText = result.recipe.output;
    function guard() {
      nabuPuzzleGuard(model);
      if (JSON.stringify(model.ids) !== signature) throw Error("The pieces changed. Save the current assembly again.");
    }
    model.saving = true;
    try {
      if (nabuConnected && model.pack.kind !== "source") {
        var verified = await nabuClient.command("/api/lexa/compose", { puzzleId: model.pack.id, pieceIds: model.ids.slice(), catalogVersion: puzzleCatalog.version }, "POST", null, guard);
        guard();
        if (verified.status !== "recipe-match" || verified.recipe?.output !== originalText || verified.assessmentEvidenceCreated !== false) throw Error("The recipe changed. Reload the workshop.");
      }
      await nabuFlush();
      guard();
      var language = languages.find((l) => l.code === model.pack.language)?.name;
      if (!language) throw Error("This language is not registered.");
      var copy = blank({ id: "pieces-" + crypto.randomUUID(), language, lang: scriptOf(language, originalText), text: originalText, title: "Pieces \xB7 " + model.pack.title });
      copy.composition = { schemaVersion: 1, catalogVersion: puzzleCatalog.version, puzzleId: model.pack.id, recipeId: result.recipe.id, pieceIds: model.ids.slice(), kind: model.pack.kind, reviewStatus: model.pack.reviewStatus, assisted: true, assessmentEvidenceCreated: false };
      if (model.source) {
        copy.composition.parent = { clientId: model.source.id, start: model.parentScope.start, end: model.parentScope.end, sourceRef: model.source._nabu?.sourceRef ?? null, sourceHash: model.source._nabu?.sourceHash ?? null };
        copy.variety = model.source.variety ?? null;
      }
      var trial = nabuClone(state);
      trial.texts.push(copy);
      trial.view = copy.id;
      inspectSnapshot(trial);
      state = trial;
      editing = false;
      nabuClose();
      save();
      render();
      if (nabuConnected) await nabuFlush();
    } finally {
      model.saving = false;
    }
  }
  document.addEventListener("click", async function(ev) {
    var control = ev.target.closest("[data-nabu]");
    if (!control) return;
    var action = control.dataset.nabu;
    if (!action.startsWith("puzzle-")) return;
    try {
      if (action === "puzzle-open") {
        nabuPuzzleOpen(languageCode(cur()?.language) || "ar");
        return;
      }
      if (action === "puzzle-source") {
        nabuPuzzleOpen(null, true);
        return;
      }
      nabuPuzzleGuard(nabuPuzzle);
      var model = nabuPuzzle;
      if (action === "puzzle-save") {
        await nabuPuzzleSave();
        return;
      }
      if (model.saving) return;
      if (action === "puzzle-add") {
        if (!model.pack.pieces.some((p) => p.id === control.dataset.piece) || model.ids.includes(control.dataset.piece)) return;
        model.ids.push(control.dataset.piece);
        model.active = control.dataset.piece;
      } else if (action === "puzzle-focus") model.active = control.dataset.piece;
      else if (action === "puzzle-remove") {
        model.ids.splice(Number(control.dataset.index), 1);
        model.active = model.ids.at(-1) || null;
      } else if (action === "puzzle-move") model.ids = movePiece(model.ids, Number(control.dataset.index), Number(control.dataset.index) + Number(control.dataset.delta));
      else if (action === "puzzle-clear") {
        model.ids = [];
        model.active = null;
      } else if (action === "puzzle-example") {
        model.exampleIndex = (model.exampleIndex + 1) % model.pack.recipes.length;
        model.ids = model.pack.recipes[model.exampleIndex].order.slice();
        model.active = model.ids[0];
      }
      composePieces(model.pack, model.ids);
      nabuPuzzleRender();
    } catch (e) {
      nabuDialogError(e);
    }
  });
  document.addEventListener("change", function(ev) {
    if (!ev.target.matches("[data-puzzle-language]")) return;
    try {
      nabuPuzzleGuard(nabuPuzzle);
      if (nabuPuzzle.saving) return;
      nabuPuzzleOpen(ev.target.value);
      $("[data-puzzle-language]")?.focus();
    } catch (e) {
      nabuDialogError(e);
    }
  });
  document.addEventListener("dragstart", function(ev) {
    var tile = ev.target.closest('.lexama-workshop [draggable="true"]');
    if (!tile || !ev.dataTransfer) return;
    try {
      nabuPuzzleGuard(nabuPuzzle);
      if (nabuPuzzle.saving) {
        ev.preventDefault();
        return;
      }
      var payload = tile.dataset.puzzlePosition != null ? { position: Number(tile.dataset.puzzlePosition) } : { piece: tile.dataset.puzzleDrag };
      ev.dataTransfer.setData("application/x-lexama-piece", JSON.stringify(payload));
      ev.dataTransfer.effectAllowed = "move";
    } catch (e) {
      ev.preventDefault();
    }
  });
  document.addEventListener("dragover", function(ev) {
    if (ev.target.closest(".lexama-workshop [data-puzzle-drop]")) ev.preventDefault();
  });
  document.addEventListener("drop", function(ev) {
    var target = ev.target.closest(".lexama-workshop [data-puzzle-drop]");
    if (!target) return;
    ev.preventDefault();
    try {
      nabuPuzzleGuard(nabuPuzzle);
      if (nabuPuzzle.saving) return;
      var payload = JSON.parse(ev.dataTransfer.getData("application/x-lexama-piece")), model = nabuPuzzle;
      if (payload.piece) {
        if (!model.pack.pieces.some((p) => p.id === payload.piece) || model.ids.includes(payload.piece)) throw Error("Choose a piece from this language.");
        var to = target.dataset.puzzleDrop === "end" ? model.ids.length : Number(target.dataset.puzzleDrop);
        if (!Number.isInteger(to) || to < 0 || to > model.ids.length) throw Error("Invalid drop position.");
        model.ids.splice(to, 0, payload.piece);
        model.active = payload.piece;
      } else {
        var to = target.dataset.puzzleDrop === "end" ? model.ids.length - 1 : Number(target.dataset.puzzleDrop);
        model.ids = movePiece(model.ids, payload.position, to);
      }
      composePieces(model.pack, model.ids);
      nabuPuzzleRender();
    } catch (e) {
      nabuDialogError(e);
    }
  });
})();
