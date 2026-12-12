// Modified from Maasea/sgmodule 65075cdb388fc5e3094afd7e7314c67b243f3525.
// Apache License 2.0. See YouTube-iPhone-LICENSE.txt.
// Playback, watch recommendations and Home feed ads. Unknown layouts pass through.
function readLocalVarint(bytes, cursor, end, numeric = true) {
  let value = 0;
  for (let i = 0; i < 10; i++) {
    if (cursor.offset >= end) throw Error("Truncated varint");
    const byte = bytes[cursor.offset++];
    if (numeric) value += (byte & 127) * (2 ** (7 * i));
    if ((byte & 128) === 0) return value;
  }
  throw Error("Invalid varint");
}
function parseLocalFields(bytes) {
  const fields = [];
  const cursor = {offset: 0};
  while (cursor.offset < bytes.length) {
    const start = cursor.offset;
    const key = readLocalVarint(bytes, cursor, bytes.length);
    const tag = Math.floor(key / 8);
    const type = key % 8;
    const keyEnd = cursor.offset;
    if (tag < 1 || tag > 536870911) throw Error("Invalid field tag");
    let begin = keyEnd;
    if (type === 0) readLocalVarint(bytes, cursor, bytes.length, false);
    else if (type === 1) cursor.offset += 8;
    else if (type === 5) cursor.offset += 4;
    else if (type === 2) {
      const size = readLocalVarint(bytes, cursor, bytes.length);
      begin = cursor.offset;
      cursor.offset += size;
    } else throw Error("Unsupported wire type");
    if (!Number.isSafeInteger(cursor.offset) || cursor.offset > bytes.length) throw Error("Truncated field");
    fields.push({tag,type,start,keyEnd,begin,end:cursor.offset});
  }
  return fields;
}
function localVarint(number) {
  const bytes = [];
  while (number >= 128) {
    bytes.push(number % 128 + 128);
    number = Math.floor(number / 128);
  }
  bytes.push(number);
  return Uint8Array.from(bytes);
}
function joinLocalBytes(parts) {
  const result = new Uint8Array(parts.reduce((n,part)=>n+part.length,0));
  let offset = 0;
  for (const part of parts) {
    result.set(part,offset);
    offset += part.length;
  }
  return result;
}
// Only the player ad fields and the player nested in get_watch.
const player = {7: null, 68: null, 9: {18: null}};
function contains(b, s) {
  let i = -1;
  outer: while ((i = b.indexOf(s.charCodeAt(0), i + 1)) >= 0) {
    for (let j = 1; j < s.length; j++)
      if (b[i+j] !== s.charCodeAt(j)) continue outer;
    return true;
  }
  return false;
}
function matches(b, path, check, i = 0) {
  if (i === path.length) return check(b);
  return parseLocalFields(b).some(f => f.type === 2 && f.tag === path[i] &&
    matches(b.subarray(f.begin, f.end), path, check, i + 1));
}
function adCard(item, home = false) {
  return matches(item, [153515154,172660663,1,168777401,5], layout =>
    parseLocalFields(layout).some(f => {
      if (f.type !== 2) return false;
      const v = layout.subarray(f.begin, f.end);
      const view = contains(v, "pagead/adview");
      if (view && (contains(v, "pagead/interaction") || contains(v, "pagead/aclk"))) return true;
      if (f.tag === 491441836 && (view || contains(v, "pagead/aclk"))) return true;
      return home && f.tag === 413471385 && contains(v, "YouTube Premium") &&
        (contains(v, "youtube.com/premium") || contains(v, "SPunlimited"));
    }));
}
// First page, refresh and continuation. Remove the repeated item, including its wrapper.
// Home only: tolerate alternate inner wrappers on a single commercial card.
// Never remove a whole shelf based on markers found in different children.
function homeAd(item) {
  if (matches(item, [50195462,1], card => adCard(card, true))) return true;
  if (!contains(item, "Sponsored")) return false;
  const fields = (b,t) => parseLocalFields(b).filter(f=>f.type===2 && f.tag===t)
    .map(f=>b.subarray(f.begin,f.end));
  const groups = fields(item,50195462);
  if (groups.length !== 1) return false;
  const cards = fields(groups[0],1);
  if (cards.length !== 1) return false;
  const layouts = fields(cards[0],153515154);
  if (layouts.length !== 1) return false;
  const v = layouts[0];
  return contains(v, "Sponsored") && contains(v, "pagead/adview") &&
    (contains(v, "pagead/aclk") || contains(v, "pagead/interaction"));
}
const list = {1: homeAd};
const browse = {
  9: {58173949: {1: {58174010: {4: {49399797: list}}}}},
  10: {49399797: {1: homeAd, 32: {1: {6: list}}}}
};
// Watch groups mix ads and videos. Drop only individual cards.
const group = {1: {50195462: {1: adCard}}};
const next = {
  7: {51779735: {1: {49399797: group}}},
  8: {49399797: group},
  14: {78882851: {3: {29209665: {2: adCard}}}}
};
const byPath = {player, next, get_watch: {1: {2: player}}, browse};
function prune(bytes, rules) {
  const parts = [];
  let changed = false;
  for (const f of parseLocalFields(bytes)) {
    const rule = f.type === 2 ? rules[f.tag] : undefined;
    if (rule === null) { changed = true; continue; }
    if (rule !== undefined) {
      const payload = bytes.subarray(f.begin, f.end);
      if (typeof rule === "function") {
        if (rule(payload)) { changed = true; continue; }
        parts.push(bytes.subarray(f.start, f.end));
        continue;
      }
      const next = prune(payload, rule);
      if (next !== payload) {
        parts.push(bytes.subarray(f.start, f.keyEnd), localVarint(next.length), next);
        changed = true;
        continue;
      }
    }
    parts.push(bytes.subarray(f.start, f.end));
  }
  return changed ? joinLocalBytes(parts) : bytes;
}
function filterPlayback(request, response) {
  const endpoint = request.url.split('?')[0].split('/').pop();
  if (!Object.prototype.hasOwnProperty.call(byPath, endpoint)) return {};
  const ua = request.headers?.['user-agent'] ?? request.headers?.['User-Agent'] ?? '';
  if (/com\.google\.ios\.youtubemusic/i.test(ua)) return {};
  const raw = response.body;
  if (!(raw instanceof Uint8Array) || raw.byteLength > 3000000) return {};
  const bytes = raw;
  try {
    if (endpoint === "browse" && !matches(bytes, [1,6,2,2],
        v => v.length === 15 && contains(v, "FEwhat_to_watch"))) return {};
    const out = prune(bytes, byPath[endpoint]);
    return out === bytes ? {} : {body: out};
  } catch (e) { console.log("YT parse: " + e.message); return {}; }
}
$done(filterPlayback($request, $response));
