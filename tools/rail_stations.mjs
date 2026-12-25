// Fetch rail transit stations around each downtown from OpenStreetMap (Overpass API), classify them by
// service and merge duplicates. Writes raw/osm_rail_stations.json, read by python/transit_planning.py.
//
//   node tools/rail_stations.mjs          (Node 18+, no packages needed)
//
// The committed file was produced with these same rules, run in a browser because public Overpass
// servers refuse our build machine. Overpass servers are often overloaded: the script retries.
import { readFileSync, writeFileSync } from 'node:fs';

const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const PAD_LAT = 0.012, PAD_LON = 0.015;     // about 1.3 km around the downtown's bounding box
const KEEP_M = 850;                          // keep stations within 850 m of the downtown boundary

// ---------------------------------------------------------------- query
export function query([[w, s], [e, n]]) {
  const bb = [s - PAD_LAT, w - PAD_LON, n + PAD_LAT, e + PAD_LON].join(',');
  return `[out:json][timeout:60];(node["railway"~"^(station|halt|tram_stop)$"](${bb});way["railway"~"^(station|halt)$"](${bb});` +
    `nwr["public_transport"="station"](${bb}););out center tags;`;
}
// one compact row per OSM element: [city, name, lat, lon, "railway|station|public_transport|flags|usage|amenity", network, id]
export function rows(city, json) {
  const FLAGS = ['train', 'subway', 'light_rail', 'tram', 'monorail', 'bus'];
  return json.elements.map((el) => {
    const t = el.tags || {}, lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    const flags = FLAGS.filter((f) => t[f] === 'yes').join('+');
    return [city, (t.name || '').slice(0, 48), lat, lon, [t.railway || '', t.station || '', t.public_transport || '', flags, t.usage || '', t.amenity || ''].join('|'),
      (t.network || t.operator || '').slice(0, 28), el.type[0] + el.id];
  }).filter((r) => r[2] != null);
}

// ---------------------------------------------------------------- classify and merge
const INTERCITY = /^(amtrak|brightline|greyhound|via rail|megabus|flixbus)/i;          // every network on the station must be intercity
const NOT_TRANSIT = /museum|zilker|tennessee central|sacramento southern|capitol subway|lynx red line|star plan|proposed|planned|under construction/i; // heritage, tourist, private, unbuilt
const PEOPLE_MOVER = /people mover|metromover|skyway|monorail/i;
const CITY_METRO = /new york city transit|nyc subway/i;              // subway stations tagged only train=yes
const CODE = { metro: 'M', 'light rail': 'L', 'commuter rail': 'C', 'people mover': 'P', streetcar: 'S', 'intercity rail': 'I' };
const norm = (s) => s.toLowerCase().replace(/\b(station|stop|platform|metro|subway|streetcar|light rail|lrt)\b/g, ' ').replace(/[^a-z0-9]+/g, '');

export function classifyAndMerge(all) {
  const byCity = {};
  for (const r of all) {
    const [railway = '', station = '', , flagStr = '', usage = ''] = r[4].split('|');
    const flags = flagStr ? flagStr.split('+') : [], has = (f) => flags.includes(f);
    const name = (r[1] || '').trim(), netStr = r[5] || '', nets = netStr.split(/\s*;\s*/).filter(Boolean);
    if (NOT_TRANSIT.test(name) || NOT_TRANSIT.test(netStr) || usage === 'tourism' || ['funicular', 'historic', 'miniature'].includes(station) ||
      ['proposed', 'construction', 'disused', 'abandoned', 'subway_entrance'].includes(railway)) continue;
    const k = new Set();
    if (PEOPLE_MOVER.test(netStr) || station === 'monorail' || has('monorail')) k.add('people mover');
    else {
      if (station === 'subway' || has('subway') || (CITY_METRO.test(netStr) && (has('train') || station === 'train'))) k.add('metro');
      if (station === 'light_rail' || has('light_rail')) k.add('light rail');
    }
    if ((railway === 'tram_stop' || station === 'tram' || has('tram')) && !k.has('light rail')) k.add('streetcar');
    // a train station is commuter rail unless every network serving it is intercity (Amtrak, Brightline);
    // train=yes on a stop tagged station=subway/light_rail is weak evidence, kept only if a train-only element confirms it
    if (railway !== 'tram_stop' && !CITY_METRO.test(netStr) && (has('train') || station === 'train' || ((railway === 'station' || railway === 'halt') && !k.size && !station))) {
      const intercity = nets.length && nets.every((n) => INTERCITY.test(n));
      k.add(intercity ? 'intercity rail' : ((station === 'subway' || station === 'light_rail') && (k.has('metro') || k.has('light rail')) ? 'commuter rail?' : 'commuter rail'));
    }
    if (!k.size) continue;
    (byCity[r[0]] ||= []).push({ name, lat: r[2], lon: r[3], k, nets, st: railway === 'station' || railway === 'halt' ? 0 : 1, nd: r[6][0] === 'n' ? 0 : 1 });
  }
  const out = [];
  for (const [city, items] of Object.entries(byCity)) {
    items.sort((a, b) => a.st - b.st || a.nd - b.nd);           // station nodes first: they become the merged point
    const merged = [];
    for (const s of items) {
      const key = norm(s.name), kx = 111320 * Math.cos(s.lat * Math.PI / 180);
      const hit = merged.find((m) => { const d = Math.hypot((m.lon - s.lon) * kx, (m.lat - s.lat) * 111320); return (key && key === m.key && d < 350) || d < 40; });
      if (hit) { s.k.forEach((x) => hit.k.add(x)); s.nets.forEach((n) => { if (!hit.nets.includes(n)) hit.nets.push(n); }); if (!hit.name && s.name) { hit.name = s.name; hit.key = key; } continue; }
      merged.push({ ...s, key, k: new Set(s.k), nets: s.nets.slice() });
    }
    for (const m of merged) {
      if (m.k.has('commuter rail?')) { m.k.delete('commuter rail?'); if (!m.k.size) m.k.add('commuter rail'); }
      out.push([city, m.name.slice(0, 36), +m.lat.toFixed(5), +m.lon.toFixed(5), [...m.k].map((x) => CODE[x]).sort().join(''), m.nets.join(';').slice(0, 26)]);
    }
  }
  return out;
}

// keep stations within KEEP_M of the downtown boundary (outline rings from docs/data/cities/<id>.json)
export function nearDowntown(rows, outlines) {
  return rows.filter(([city, , lat, lon]) => {
    const rings = outlines[city]; if (!rings) return false;
    const kx = 111320 * Math.cos(lat * Math.PI / 180);
    let inside = false, best = Infinity;
    for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
      const ax = (xj - lon) * kx, ay = (yj - lat) * 111320, dx = (xi - xj) * kx, dy = (yi - yj) * 111320, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
    return (inside ? 0 : best) <= KEEP_M;
  });
}
const decodeRing = (s) => { const v = s.split(' ').map(Number); let x = v[0], y = v[1]; const r = [[x / 1e5, y / 1e5]]; for (let i = 2; i < v.length; i += 2) { x += v[i]; y += v[i + 1]; r.push([x / 1e5, y / 1e5]); } return r; };

// ---------------------------------------------------------------- run
async function overpass(q) {
  for (let i = 0; i < 40; i++) {
    const url = SERVERS[i % SERVERS.length];
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (r.ok) return await r.json();
    } catch (e) { /* try the next server */ }
    await new Promise((res) => setTimeout(res, 3000 + 1000 * i));
  }
  throw new Error('Overpass unavailable');
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const idx = JSON.parse(readFileSync('docs/data/index.json', 'utf8'));
  const all = [], outlines = {};
  for (const c of idx.cities) {
    all.push(...rows(c.id, await overpass(query(c.bounds))));
    outlines[c.id] = JSON.parse(readFileSync(`docs/data/cities/${c.id}.json`, 'utf8')).outline.map(decodeRing);
    console.log(c.id, all.length);
  }
  const stations = nearDowntown(classifyAndMerge(all), outlines);
  writeFileSync('raw/osm_rail_stations.json', JSON.stringify({ source: 'OpenStreetMap contributors (ODbL) via the Overpass API', fetched: new Date().toISOString().slice(0, 10),
    codes: { M: 'metro', L: 'light rail', C: 'commuter rail', P: 'people mover', S: 'streetcar', I: 'intercity rail (Amtrak, Brightline)' },
    fields: ['city', 'name', 'lat', 'lon', 'kinds', 'network'], stations }));
  console.log('stations', stations.length);
}
