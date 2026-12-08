// ============================================================
//  FilmModu — Nuvio Provider
//  CloudStream (Kotlin) → Nuvio (JavaScript) port
//  Kaynak: FilmModu.kt by @keyiflerolsun / @KekikAkademi
//  Sadece Film (movie) destekler
// ============================================================

/* ---------- domain cozumleme (bot bakimli domains.json) ---------- */
var DOMAIN_KEY = "moon-filmmodu";
var DEFAULT_BASE = "https://www.filmmodu.one";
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
var TMDB_API_KEY = '500330721680edb6d5f7f12ba7cd9023';

var HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
  'Referer': BASE_URL + '/'
};

// ── Yardımcı: TMDB'den film bilgisi çek ─────────────────────
function fetchTmdbInfo(tmdbId) {
  var url = 'https://api.themoviedb.org/3/movie/' + tmdbId
    + '?api_key=' + TMDB_API_KEY
    + '&language=tr-TR';

  return fetch(url)
    .then(function(r) {
      if (!r.ok) throw new Error('TMDB yanıt vermedi: ' + r.status);
      return r.json();
    })
    .then(function(data) {
      return {
        titleTr:  data.title || '',
        titleEn:  data.original_title || '',
        year:     data.release_date ? data.release_date.slice(0, 4) : ''
      };
    });
}

// ── Yardımcı: Başlığı URL karşılaştırması için normalize et ─
function normalizeForUrl(str) {
  return str
    .toLowerCase()
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

// ── Yardımcı: Sonuçlar arasından en iyi eşleşmeyi bul ───────
function findBestMatch(results, searchTitle, year) {
  var normalizedSearch = normalizeForUrl(searchTitle);

  // 1. Hem başlık hem yıl URL'de eşleşiyor mu?
  if (year) {
    for (var i = 0; i < results.length; i++) {
      var normalizedHref = normalizeForUrl(results[i].href);
      if (normalizedHref.indexOf(normalizedSearch) !== -1 && results[i].href.indexOf(year) !== -1) {
        console.log('[FilmModu] Başlık+yıl eşleşti: ' + results[i].href);
        return results[i].href;
      }
    }
  }

  // 2. Sadece başlık URL'de eşleşiyor mu?
  for (var j = 0; j < results.length; j++) {
    var normalizedHref2 = normalizeForUrl(results[j].href);
    if (normalizedHref2.indexOf(normalizedSearch) !== -1) {
      console.log('[FilmModu] Başlık eşleşti: ' + results[j].href);
      return results[j].href;
    }
  }

  // 3. Sadece yıl URL'de eşleşiyor mu?
  if (year) {
    for (var k = 0; k < results.length; k++) {
      if (results[k].href.indexOf(year) !== -1) {
        console.log('[FilmModu] Yıl eşleşti: ' + results[k].href);
        return results[k].href;
      }
    }
  }

  // 4. Hiçbiri eşleşmediyse null döndür (yanlış film seçme)
  console.log('[FilmModu] Güvenilir eşleşme bulunamadı, atlanıyor');
  return null;
}

// ── Yardımcı: FilmModu'nda arama yap ────────────────────────
function searchFilmModu(title, year) {
  // Yeni site yapisi: /film-ara artik 404 → /ara?q= (form action + JSON-LD ile dogrulandi)
  var searchUrl = BASE_URL + '/ara?q=' + encodeURIComponent(title);
  console.log('[FilmModu] Aranıyor: ' + searchUrl);

  return fetch(searchUrl, { headers: HEADERS, redirect: 'follow' })
    .then(function(r) {
      if (!r.ok) throw new Error('Arama başarısız: ' + r.status);
      // Tek sonuc varsa direkt film sayfasina yonlendiriliriz
      var finalUrl = r.url;
      if (finalUrl && finalUrl !== searchUrl && /\/film\//.test(finalUrl)) {
        console.log('[FilmModu] Direkt film sayfasına yönlendirildi: ' + finalUrl);
        return { redirectUrl: finalUrl.split('?')[0], html: null };
      }
      return r.text().then(function(html) { return { redirectUrl: null, html: html }; });
    })
    .then(function(result) {
      // Redirect ile direkt film sayfasına geldik
      if (result.redirectUrl) return result.redirectUrl;

      var cheerio = require('cheerio-without-node-native');
      var $ = cheerio.load(result.html);

      // Sayfa zaten bir film sayfasi mi?
      var canonical = $('link[rel="canonical"]').attr('href') || '';
      if (canonical && /\/film\//.test(canonical)) {
        console.log('[FilmModu] Sayfa film sayfası, canonical: ' + canonical);
        return canonical.split('?')[0];
      }

      var results = [];
      $('a[href*="/film/"]').each(function() {
        var href = $(this).attr('href') || '';
        var text = $(this).attr('title') || $(this).text().trim();
        if (href && href.indexOf('/film/') !== -1) results.push({ href: href, text: text });
      });

      // Ayni link birden fazla kez gecebilir
      var seen = {};
      results = results.filter(function(x) {
        if (seen[x.href]) return false;
        seen[x.href] = true;
        return true;
      });

      console.log('[FilmModu] Bulunan sonuç sayısı: ' + results.length);
      if (results.length === 0) return null;

      var matched = findBestMatch(results, title, year);
      if (matched) return matched;

      // Slug'lar Turkce olabildigi icin (Inception → /film/baslangic) baslik
      // eslesmesi tutmayabilir; arama tek sonuc dondurduyse onu al.
      if (results.length === 1) {
        console.log('[FilmModu] Tek sonuç var, onu alıyorum: ' + results[0].href);
        return results[0].href;
      }
      return null;
    });
}

// ── Yardımcı: Film sayfasından kaynak linklerini çek ────────
function fetchAlternateLinks(filmUrl) {
  console.log('[FilmModu] Film sayfası: ' + filmUrl);

  function findSlug(html) {
    var m = String(html).match(/data-pv="([^"]+)"/);
    return m ? m[1] : null;
  }
  function findBase(html) {
    var m = String(html).match(/src="(https?:\/\/[^"]+?\/assets\/js\/core\.js[^"]*)"/);
    if (m) return m[1].replace(/\/assets\/js\/core\.js.*$/, '');
    m = String(html).match(/src="(https?:\/\/[^"]+?\/e\/c\.js[^"]*)"/);
    if (m) return m[1].replace(/\/e\/c\.js.*$/, '');
    return null;
  }

  return fetch(filmUrl, { headers: HEADERS })
    .then(function(r) {
      if (!r.ok) throw new Error('Film sayfası yüklenemedi: ' + r.status);
      return r.text();
    })
    .then(function(html) {
      // Yeni site yapisi: <div data-pv="SLUG"> (core.js bunu player iframe'ine cevirir)
      var slug = findSlug(html);
      var base = findBase(html);
      if (slug) {
        console.log('[FilmModu] Player slug bulundu: ' + slug + (base ? ' @ ' + base : ''));
        return [{ href: slug, name: 'Oynat', base: base }];
      }
      // Slug bazen yalnizca /izle sayfasinda olur
      var izleUrl = String(filmUrl).replace(/\/+$/, '') + '/izle';
      return fetch(izleUrl, { headers: HEADERS })
        .then(function(r2) { return r2.ok ? r2.text() : ''; })
        .then(function(html2) {
          var slug2 = findSlug(html2);
          var base2 = findBase(html2) || base;
          if (slug2) console.log('[FilmModu] Player slug (/izle) bulundu: ' + slug2);
          return slug2 ? [{ href: slug2, name: 'Oynat', base: base2 }] : [];
        });
    });
}

// ── Yardımcı: Tek bir kaynak linkinden stream çek ───────────
function fetchStreamsFromPlayer(altLink, filmUrl) {
  /* Yeni site yapisi: film sayfasindaki data-pv slug'i, Pilavyer player'in
     /assets/js/s.php?s=<slug> sayfasina gider; orada window.__PLAYER__ icinde
     token'li HLS (stream) ve altyazi adresleri vardir. */
  var playerBase = altLink.base || 'https://play2.pilavyerplay.top';
  var pageUrl = playerBase + '/assets/js/s.php?s=' + encodeURIComponent(altLink.href);
  console.log('[FilmModu] Player sayfası: ' + pageUrl);

  // Origin kilidi var: yanlis Referer 403 donurur (dogrulandi)
  var playerHeaders = Object.assign({}, HEADERS, { 'Referer': BASE_URL + '/' });

  return fetch(pageUrl, { headers: playerHeaders })
    .then(function(r) {
      if (!r.ok) {
        console.log('[FilmModu] Player sayfası HTTP ' + r.status);
        return [];
      }
      return r.text();
    })
    .then(function(html) {
      var m = html.match(/window\.__PLAYER__\s*=\s*(\{[\s\S]*?\})\s*;\s*<\/script>/);
      if (!m) {
        console.log('[FilmModu] __PLAYER__ verisi bulunamadı');
        return [];
      }
      var data;
      try {
        data = JSON.parse(m[1]);
      } catch (e) {
        console.log('[FilmModu] __PLAYER__ JSON hatası: ' + e.message);
        return [];
      }
      if (!data || !data.stream) {
        console.log('[FilmModu] Player stream adresi yok');
        return [];
      }

      var unesc = function(s) {
        return String(s).replace(/\\u0026/g, '&').replace(/\\u003d/g, '=').replace(/\\u002f/g, '/');
      };
      var streamUrl = unesc(data.stream);

      var subs = [];
      (data.subs || []).forEach(function(s) {
        if (!s || !s.src) return;
        subs.push({
          url:      unesc(s.src),
          language: s.lang || 'tr',
          label:    s.label || s.lang || 'Türkçe'
        });
      });

      var audioNote = (data.audios || []).map(function(a) { return a.label; }).filter(Boolean).join(' + ');
      var qualityLabel = '1080p';
      var streamObj = {
        name:    'FilmModu',
        title:   (data.title || altLink.name || 'FilmModu') + (audioNote ? ' • ' + audioNote : ''),
        url:     streamUrl,
        quality: qualityLabel,
        type:    'hls',
        headers: {
          // Referer origin'e kilitli (filmmodu.cafe); token ayni IP'ye bagli
          'Referer':    BASE_URL + '/',
          'User-Agent': HEADERS['User-Agent']
        }
      };
      if (subs.length) streamObj.subtitles = subs;

      console.log('[FilmModu] Stream: ' + qualityLabel + ' | ' + streamUrl.slice(0, 90) + '...');
      return [streamObj];
    })
    .catch(function(err) {
      console.error('[FilmModu] Player hatası: ' + err.message);
      return [];
    });
}

// ── Ana fonksiyon ────────────────────────────────────────────
async function getStreams(tmdbId, mediaType, seasonNum, episodeNum) {
  BASE_URL = await resolveBase();
  HEADERS.Referer = BASE_URL + '/';
  // FilmModu sadece film içeriği sunar
  if (mediaType !== 'movie') {
    console.log('[FilmModu] Sadece film destekleniyor, mediaType: ' + mediaType);
    return Promise.resolve([]);
  }

  console.log('[FilmModu] === Başlıyor | TMDB ID: ' + tmdbId + ' ===');

  return fetchTmdbInfo(tmdbId)
    .then(function(info) {
      if (!info.titleEn && !info.titleTr) {
        console.log('[FilmModu] TMDB başlık bulunamadı');
        return [];
      }

      console.log('[FilmModu] Film: ' + info.titleEn + ' / ' + info.titleTr + ' (' + info.year + ')');

      // Önce orijinal (İngilizce) başlıkla ara, bulamazsa Türkçeyle dene
      return searchFilmModu(info.titleEn, info.year)
        .then(function(filmUrl) {
          if (!filmUrl && info.titleTr && info.titleTr !== info.titleEn) {
            console.log('[FilmModu] Orijinal başlıkla bulunamadı, Türkçe deneniyor: ' + info.titleTr);
            return searchFilmModu(info.titleTr, info.year);
          }
          return filmUrl;
        })
        .then(function(filmUrl) {
          if (!filmUrl) {
            console.log('[FilmModu] Film sitede bulunamadı');
            return [];
          }

          return fetchAlternateLinks(filmUrl)
            .then(function(altLinks) {
              if (altLinks.length === 0) {
                console.log('[FilmModu] Hiç kaynak linki yok');
                return [];
              }

              // Tüm kaynak linklerini paralel işle
              var promises = altLinks.map(function(alt) {
                return fetchStreamsFromPlayer(alt, filmUrl);
              });

              return Promise.all(promises).then(function(results) {
                var allStreams = [];
                results.forEach(function(arr) {
                  if (arr && arr.length > 0) {
                    arr.forEach(function(s) { allStreams.push(s); });
                  }
                });
                console.log('[FilmModu] Toplam stream: ' + allStreams.length);
                return allStreams;
              });
            });
        });
    })
    .catch(function(err) {
      console.error('[FilmModu] Genel hata: ' + err.message);
      return [];
    });
}

// ── Export ───────────────────────────────────────────────────
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getStreams };
} else {
  global.getStreams = getStreams;
                    }
