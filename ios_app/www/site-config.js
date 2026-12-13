(function () {
  const BASE = 'https://api.themoviedb.org/3';
  const IMG_M = 'https://image.tmdb.org/t/p/w342';
  const IMG_L = 'https://image.tmdb.org/t/p/w1280';
  const MASTER_KEYS = [
    '1a5da5e4b6eacfd0b537c1948545a693',
    '3fd2be6f0c70a2a598f084ddfb75487c',
    '4e44d9029b1270a757cddc766a1bcb63',
    '97b91959714856f6424564c7f0782352',
  ];
  let preferredKey = null;

  async function tmdbFetch(path, params = {}) {
    const custom = localStorage.getItem('ow4a_custom_api_key');
    const keys = [];
    if (custom) keys.push(custom);
    if (preferredKey && !keys.includes(preferredKey)) keys.push(preferredKey);
    for (const k of MASTER_KEYS) {
      if (!keys.includes(k)) keys.push(k);
    }
    let lastErr = null;
    for (const key of keys) {
      const qs = new URLSearchParams({ language: 'en-US', ...params, api_key: key });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6500);
      try {
        const res = await fetch(`${BASE}/${path.replace(/^\/+/, '')}?${qs.toString()}`, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        preferredKey = key;
        return await res.json();
      } catch (e) {
        clearTimeout(timer);
        lastErr = e;
      }
    }
    throw lastErr || new Error('TMDB fetch failed');
  }

  function mapItem(it, defaultType) {
    const mediaType = it.media_type || defaultType || (it.first_air_date ? 'tv' : 'movie');
    const date = it.release_date || it.first_air_date || '';
    return {
      id: it.id,
      mediaType,
      title: it.title || it.name || 'Untitled',
      year: date ? date.slice(0, 4) : '',
      rating: it.vote_average ? Number(it.vote_average).toFixed(1) : '',
      subtitle: mediaType === 'tv' ? 'Series' : 'Movie',
      overview: it.overview || '',
      poster: it.poster_path ? IMG_M + it.poster_path : '',
      backdrop: it.backdrop_path ? IMG_L + it.backdrop_path : (it.poster_path ? IMG_L + it.poster_path : ''),
    };
  }

  const RAILS = [
    { key: 'trending', title: 'Trending Now', path: 'trending/all/day', params: {}, type: 'all', cat: ['all'], ranked: true },
    { key: 'trending_movies', title: 'Trending Movies', path: 'trending/movie/day', params: {}, type: 'movie', cat: ['all', 'movies'], ranked: true },
    { key: 'trending_tv', title: 'Trending TV Shows', path: 'trending/tv/day', params: {}, type: 'tv', cat: ['all', 'tv'], ranked: true },
    { key: 'bollywood', title: 'Bollywood Superhits', path: 'discover/movie', params: { with_original_language: 'hi', sort_by: 'popularity.desc' }, type: 'movie', cat: ['all', 'hi'] },
    { key: 'hollywood', title: 'Hollywood Blockbusters', path: 'discover/movie', params: { with_original_language: 'en', sort_by: 'popularity.desc' }, type: 'movie', cat: ['all', 'en'] },
    { key: 'south', title: 'South Indian Cinema', path: 'discover/movie', params: { with_original_language: 'te|ta|kn|ml', sort_by: 'popularity.desc' }, type: 'movie', cat: ['all', 'south'] },
    { key: 'telugu', title: 'Telugu Cinema Hits', path: 'discover/movie', params: { with_original_language: 'te', sort_by: 'popularity.desc' }, type: 'movie', cat: ['south'] },
    { key: 'tamil', title: 'Tamil Kollywood Cinema', path: 'discover/movie', params: { with_original_language: 'ta', sort_by: 'popularity.desc' }, type: 'movie', cat: ['south'] },
    { key: 'malayalam', title: 'Malayalam Mollywood', path: 'discover/movie', params: { with_original_language: 'ml', sort_by: 'popularity.desc' }, type: 'movie', cat: ['south'] },
    { key: 'kannada', title: 'Kannada Sandalwood', path: 'discover/movie', params: { with_original_language: 'kn', sort_by: 'popularity.desc' }, type: 'movie', cat: ['south'] },
    { key: 'gujarati', title: 'Gujarati Cinema Superhits', path: 'discover/movie', params: { with_original_language: 'gu', sort_by: 'popularity.desc' }, type: 'movie', cat: ['all', 'gu'] },
    { key: 'webseries', title: 'Trending Web Series', path: 'discover/tv', params: { sort_by: 'popularity.desc' }, type: 'tv', cat: ['all', 'tv'] },
    { key: 'kdrama', title: 'K-Drama & Korean Hits', path: 'discover/tv', params: { with_original_language: 'ko', sort_by: 'popularity.desc' }, type: 'tv', cat: ['all', 'kdrama', 'tv'] },
    { key: 'anime', title: 'Anime Universe', path: 'discover/tv', params: { with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc' }, type: 'tv', cat: ['all', 'anime', 'tv'] },
  ];

  window.SITE_CONFIG = {
    id: 'openworld4all',
    name: 'Openworld4All',
    sourceDomain: 'openworld4all.gt.tc',
    githubRepo: 'thakoralpesh3/openworld4all',
    seriesLabel: 'TV Shows',
    accent: '#0072ff',
    accent2: '#00d4ff',
    categories: [
      { id: 'all', label: 'All' },
      { id: 'hi', label: 'Bollywood' },
      { id: 'en', label: 'Hollywood' },
      { id: 'south', label: 'South Indian' },
      { id: 'gu', label: 'Gujarati' },
      { id: 'kdrama', label: 'K-Drama' },
      { id: 'anime', label: 'Anime' },
      { id: 'tv', label: 'Web Series' },
    ],
    servers: [
      { id: 'vidbolt', label: 'VidBolt (Hindi)' },
      { id: 'filmu', label: 'Filmu' },
      { id: 'ollyembed', label: 'OllyEmbed' },
      { id: 'embedwave', label: 'Embedwave' },
      { id: 'vidrift', label: 'VidRift' },
      { id: 'vidzee', label: 'VidZee' },
      { id: 'vidlove', label: 'VidLove' },
      { id: 'videm', label: 'VidEm' },
      { id: 'cinesrc', label: 'CineSrc' },
      { id: 'primesrc', label: 'PrimeSrc' },
      { id: 'hd1', label: '2Embed' },
      { id: 'hd2', label: 'EmbedMaster' },
      { id: 'vidfast', label: 'VidFast' },
      { id: 'vidnest', label: 'VidNest' },
      { id: 'vidapi', label: 'VAPlayer' },
      { id: 'videasy', label: 'Videasy' },
      { id: 'vidphantom', label: 'VidPhantom' },
    ],
    async fetchHomeRails(category) {
      const selected = RAILS.filter((r) => category === 'all' ? r.cat.includes('all') : r.cat.includes(category));
      const results = await Promise.all(selected.map(async (r) => {
        try {
          const data = await tmdbFetch(r.path, r.params);
          return {
            title: r.title,
            ranked: !!r.ranked,
            items: (data.results || []).filter((x) => x.media_type !== 'person' && x.poster_path).map((x) => mapItem(x, r.type === 'all' ? undefined : r.type)),
          };
        } catch (e) {
          return { title: r.title, items: [] };
        }
      }));
      return results;
    },
    async fetchGrid(tab, page) {
      const path = tab === 'series' ? 'discover/tv' : 'discover/movie';
      const type = tab === 'series' ? 'tv' : 'movie';
      const data = await tmdbFetch(path, { sort_by: 'popularity.desc', page });
      return {
        items: (data.results || []).filter((x) => x.poster_path).map((x) => mapItem(x, type)),
        hasMore: (data.page || 1) < (data.total_pages || 1),
      };
    },
    async search(query) {
      const data = await tmdbFetch('search/multi', { query, page: 1 });
      return (data.results || []).filter((x) => x.media_type !== 'person' && x.poster_path).map((x) => mapItem(x));
    },
    async fetchSeriesDetails(item) {
      try {
        const data = await tmdbFetch(`tv/${item.id}`);
        const seasons = (data.seasons || []).filter((s) => s.season_number > 0);
        return { seasons: seasons.length ? seasons : [{ season_number: 1, episode_count: 10 }] };
      } catch (e) {
        return { seasons: [{ season_number: 1, episode_count: 10 }] };
      }
    },
    getStreamUrl(item, server, s, e) {
      const id = item.id;
      const type = item.mediaType === 'tv' ? 'tv' : 'movie';
      switch (server) {
        case 'ollyembed': return type === 'movie' ? `https://ollyembed.pages.dev/movie/${id}` : `https://ollyembed.pages.dev/tv/${id}/${s}/${e}`;
        case 'vidbolt': return type === 'movie' ? `https://vidbolt.xyz/movie/${id}?theme=e50914&autoPlay=true&audio=hindi` : `https://vidbolt.xyz/tv/${id}/${s}/${e}?theme=e50914&autoPlay=true&audio=hindi`;
        case 'filmu': return type === 'movie' ? `https://embed.filmu.in/movie/${id}` : `https://embed.filmu.in/tv/${id}/${s}/${e}`;
        case 'embedwave': return type === 'movie' ? `https://embedwave.cc/embed/movie/${id}` : `https://embedwave.cc/embed/tv/${id}/${s}/${e}`;
        case 'vidrift': return type === 'movie' ? `https://embed.vidrift.net/embed/movie/${id}` : `https://embed.vidrift.net/embed/tv/${id}/${s}/${e}`;
        case 'vidzee': return type === 'movie' ? `https://player.vidzee.wtf/embed/movie/${id}` : `https://player.vidzee.wtf/embed/tv/${id}/${s}/${e}`;
        case 'vidlove': return type === 'movie' ? `https://player.vidlove.cc/embed/movie/${id}?autoplay=true&nextbutton=true&download=true&primarycolor=ff4d6d&secondarycolor=c49de8` : `https://player.vidlove.cc/embed/tv/${id}/${s}/${e}?autoplay=true&nextbutton=true&download=true&primarycolor=ff4d6d&secondarycolor=c49de8`;
        case 'videm': return type === 'movie' ? `https://videm.xyz/embed/movie/${id}` : `https://videm.xyz/embed/tv/${id}/${s}/${e}`;
        case 'cinesrc': return type === 'movie' ? `https://cinesrc.st/embed/movie/${id}` : `https://cinesrc.st/embed/tv/${id}?s=${s}&e=${e}`;
        case 'primesrc': return type === 'movie' ? `https://primesrc.me/embed/movie?tmdb=${id}` : `https://primesrc.me/embed/tv?tmdb=${id}&season=${s}&episode=${e}`;
        case 'hd1': return type === 'movie' ? `https://www.2embed.skin/embed/${id}` : `https://www.2embed.skin/embedtv/${id}&s=${s}&e=${e}`;
        case 'hd2': return type === 'movie' ? `https://embedmaster.link/movie/${id}` : `https://embedmaster.link/tv/${id}/${s}/${e}`;
        case 'vidfast': return type === 'movie' ? `https://vidfast.pro/movie/${id}?autoPlay=true` : `https://vidfast.pro/tv/${id}/${s}/${e}?autoPlay=true`;
        case 'vidnest': return type === 'movie' ? `https://vidnest.fun/movie/${id}` : `https://vidnest.fun/tv/${id}/${s}/${e}`;
        case 'vidapi': return type === 'movie' ? `https://vaplayer.ru/embed/movie/${id}` : `https://vaplayer.ru/embed/tv/${id}/${s}/${e}`;
        case 'videasy': return type === 'movie' ? `https://player.videasy.net/movie/${id}` : `https://player.videasy.net/tv/${id}/${s}/${e}`;
        case 'vidphantom': return type === 'movie' ? `https://vidphantom.com/movie/${id}` : `https://vidphantom.com/tv/${id}/${s}/${e}`;
        default: return `https://vidbolt.xyz/movie/${id}`;
      }
    },
    renderExtraSettings() {
      const k = localStorage.getItem('ow4a_custom_api_key') || '';
      return `
        <div class="setting-card">
          <h4>Personal TMDB API Key (Optional)</h4>
          <p>Override default Openworld4All TMDB key if needed.</p>
          <input id="ow4a-key-input" type="text" class="text-input focusable" value="${k}" placeholder="Paste TMDB API key..." />
        </div>`;
    },
    bindExtraSettings() {
      const inp = document.getElementById('ow4a-key-input');
      if (inp) {
        inp.addEventListener('change', (e) => {
          localStorage.setItem('ow4a_custom_api_key', e.target.value.trim());
        });
      }
    },
  };
})();
