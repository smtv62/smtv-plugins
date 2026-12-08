/**
 * FullHDFilmizlesene Nuvio Scraper - v29.4
 * Sadece eşleşme mantığı ve görsel etiketler güncellendi.
 */

var cheerio = require("cheerio-without-node-native");

/* ---------- domain cozumleme (bot bakimli domains.json) ---------- */
var DOMAIN_KEY = "moon-fullhdfilmizlesene";
var DEFAULT_BASE = "https://www.fullhdfilmizlesene.now";
var DOMAINS_URL = "https://raw.githubusercontent.com/smtv62/smtv-plugins/main/domains.json";
var _baseCache = null;
async function resolveBase() {
  if (_baseCache) return _baseCache;
  try {
    var r = await fetch(DOMAINS_URL, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
    if (r.ok) {
      var j = JSON.parse(await r.text());
      var v = j && j[DOMAIN_KEY];
      if (typeof v === "string" && /^https:\/\//.test(v)) {
        _baseCache = v.replace(/\/+$/, "");
        return _baseCache;
      }
    }
  } catch (e) {}
  _baseCache = DEFAULT_BASE;
  return _baseCache;
}
var BASE_URL = DEFAULT_BASE;
var API_BASE = BASE_URL + "/player/api.php";

const WORKING_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Referer': BASE_URL + '/',
    'Origin': BASE_URL
};

function universalAtob(str) {
    try {
        if (typeof atob === 'function') return atob(str);
        var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
        var out = ''; str = String(str).replace(/[=]+$/, '');
        for (var bc = 0, bs, buffer, idx = 0; buffer = str.charAt(idx++); ~buffer && (bs = bc % 4 ? bs * 64 + buffer : buffer, bc++ % 4) ? out += String.fromCharCode(255 & bs >> (-2 * bc & 6)) : 0) {
            buffer = chars.indexOf(buffer);
        }
        return out;
    } catch (e) { return null; }
}

function decodeRapidVid(encodedData) {
    try {
        if (!encodedData) return null;
        var reversed = encodedData.split('').reverse().join('');
        var decodedBinary = universalAtob(reversed.replace(/[^A-Za-z0-9+/=]/g, ""));
        var key = "K9L"; var adjusted = "";
        for (var i = 0; i < decodedBinary.length; i++) {
            var charCode = decodedBinary.charCodeAt(i);
            var shift = (key.charCodeAt(i % key.length) % 5) + 1;
            adjusted += String.fromCharCode(charCode - shift);
        }
        var finalUrl = universalAtob(adjusted);
        return (finalUrl && finalUrl.startsWith('http')) ? finalUrl.replace(/\\/g, "").trim() : null;
    } catch (e) { return null; }
}

// rapidvid.org sayfasindaki window._p8 obfuscation cozucu.
// Cozulum bir JSON config; icindeki cm/tm degerleri HLS master playlist URL'idir.
function decodeP8Config(encodedData) {
    try {
        if (!encodedData) return null;
        var reversed = encodedData.split('').reverse().join('');
        var step1 = universalAtob(reversed.replace(/[^A-Za-z0-9+/=]/g, ""));
        var key = "K9L"; var adjusted = "";
        for (var i = 0; i < step1.length; i++) {
            var charCode = step1.charCodeAt(i);
            var shift = (key.charCodeAt(i % key.length) % 5) + 1;
            adjusted += String.fromCharCode(charCode - shift);
        }
        var json = universalAtob(adjusted.replace(/[^A-Za-z0-9+/=]/g, ""));
        return JSON.parse(json);
    } catch (e) { return null; }
}

// rapidvid player sayfasindan m3u8 kaynagini uret
function extractRapidVidM3u8(playerHtml) {
    if (!playerHtml) return null;
    var m = playerHtml.match(/window\._p8\s*=\s*'([^']+)'/);
    if (m) {
        var cfg = decodeP8Config(m[1]);
        if (cfg && typeof cfg.cm === 'string' && /^https?:\/\//.test(cfg.cm)) return cfg.cm;
        if (cfg && typeof cfg.tm === 'string' && /^https?:\/\//.test(cfg.tm)) return cfg.tm;
    }
    var av = playerHtml.match(/av\(['"]([^'"]+)['"]\)/);
    if (av) return decodeRapidVid(av[1]);
    return null;
}

async function getStreamsFromAPI(vidid, movieTitle) {
    // v28.6'daki çalışan stabil mantık
    const fetchAtom = async () => {
        try {
            let res = await fetch(API_BASE + '?id=' + vidid + '&type=t&name=atom&get=video&format=json', { headers: WORKING_HEADERS });
            let data = await res.json();
            if (data && data.html) {
                let playerRes = await fetch(data.html.replace(/\\/g, ''), { headers: WORKING_HEADERS });
                let playerHtml = await playerRes.text();
                let url = extractRapidVidM3u8(playerHtml);
                if (url) {
                    return { 
                        name: movieTitle, 
                        title: "⌜ FULLHDFILM ⌟ | Atom | 🇹🇷 Dublaj", 
                        url: url, 
                        quality: "Auto", 
                        headers: { 
                            'User-Agent': WORKING_HEADERS['User-Agent'],
                            'Referer': data.html.replace(/\\/g, ''),
                            'Origin': BASE_URL
                        } 
                    };
                }
            }
        } catch (e) { }
        return null;
    };

    const fetchTurbo = async () => {
        try {
            let res = await fetch(API_BASE + '?id=' + vidid + '&type=t&name=advid&get=video&pno=tr&format=json', { headers: WORKING_HEADERS });
            let data = await res.json();
            if (data && data.html && data.html.includes('/watch/')) {
                let watchId = data.html.match(/\/watch\/(.*?)"/)[1];
                let playRes = await fetch('https://turbo.imgz.me/play/' + watchId + '?autoplay=true', { headers: Object.assign({}, WORKING_HEADERS, { 'Referer': BASE_URL }) });
                let playHtml = await playRes.text();
                let m3u8 = playHtml.match(/file:\s*"(.*?\.m3u8.*?)"/i);
                if (m3u8) return { 
                    name: movieTitle, 
                    title: "⌜ FULLHDFILM ⌟ | Turbo | 🇹🇷 Dublaj", 
                    url: m3u8[1], 
                    quality: "Auto", 
                    headers: Object.assign({}, WORKING_HEADERS, { 'Referer': 'https://turbo.imgz.me/' }) 
                };
            }
        } catch (e) { }
        return null;
    };

    let results = await Promise.all([fetchAtom(), fetchTurbo()]);
    return results.filter(r => r !== null);
}

async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
    BASE_URL = await resolveBase();
    API_BASE = BASE_URL + "/player/api.php";
    WORKING_HEADERS.Referer = BASE_URL + '/';
    WORKING_HEADERS.Origin = BASE_URL;
    return new Promise(function(resolve) {
        if (mediaType !== 'movie') return resolve([]);

        fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?language=tr-TR&api_key=4ef0d7355d9ffb5151e987764708ce96&append_to_response=alternative_titles`)
            .then(res => res.json())
            .then(data => {
                const targetYear = data.release_date ? data.release_date.split('-')[0] : "";
                const titles = new Set([data.title.toLowerCase(), data.original_title.toLowerCase()]);
                if (data.alternative_titles && data.alternative_titles.titles) {
                    data.alternative_titles.titles.forEach(t => titles.add(t.title.toLowerCase()));
                }

                console.error(`[NUVIO] Hedef: ${data.title} (${targetYear})`);
                return Promise.all([fetch(`${BASE_URL}/arama/${encodeURIComponent(data.title)}`, { headers: WORKING_HEADERS }), targetYear, Array.from(titles)]);
            })
            .then(async ([res, targetYear, allTitles]) => {
                let $ = cheerio.load(await res.text());
                let candidates = [];

                $("ul.list li.film").each((i, el) => {
                    let link = $(el).find("a.tt").attr("href");
                    let siteTitle = $(el).find(".film-title").text().trim().toLowerCase();
                    let siteYear = $(el).find(".film-yil").text().trim();

                    // 1. YIL KONTROLÜ: Kesin tutmalı
                    if (!siteYear.includes(targetYear)) return;

                    // 2. PUANLAMA
                    let score = 0;
                    allTitles.forEach(t => {
                        if (siteTitle === t) score += 100;
                        else if (siteTitle.includes(t) || t.includes(siteTitle)) score += 50;
                    });

                    if (score > 0) candidates.push({ link, score, title: siteTitle });
                });

                candidates.sort((a, b) => b.score - a.score);
                let bestMatch = candidates[0];

                if (bestMatch && bestMatch.link) {
                    console.error(`[NUVIO] DOĞRU EŞLEŞME: ${bestMatch.title} (${bestMatch.score} Puan)`);
                    let fRes = await fetch(bestMatch.link.startsWith('http') ? bestMatch.link : BASE_URL + bestMatch.link, { headers: WORKING_HEADERS });
                    let filmHtml = await fRes.text();
                    let vidMatch = filmHtml.match(/vidid\s*=\s*['"](\d+)['"]/);
                    
                    if (vidMatch) {
                        let streams = await getStreamsFromAPI(vidMatch[1], bestMatch.title.toUpperCase());
                        return resolve(streams);
                    }
                }
                resolve([]);
            })
            .catch(() => resolve([]));
    });
}

if (typeof module !== 'undefined' && module.exports) { 
    module.exports = { getStreams: getStreams }; 
} else { 
    globalThis.getStreams = getStreams; 
}
