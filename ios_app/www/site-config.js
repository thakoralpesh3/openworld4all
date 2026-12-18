(function () {
  const BASE = 'https://api.themoviedb.org/3';
  const IMG_S = 'https://image.tmdb.org/t/p/w185';
  const IMG_M = 'https://image.tmdb.org/t/p/w342';
  const IMG_L = 'https://image.tmdb.org/t/p/w780';
  const IMG_XL = 'https://image.tmdb.org/t/p/w1280';

  const MASTER_KEYS = [
    '97b91959714856f6424564c7f0782352',
    '1a5da5e4b6eacfd0b537c1948545a693',
    '3fd2be6f0c70a2a598f084ddfb75487c',
    'e2365287693247f9da9d62d25d194814',
    '4e44d9029b1270a757cddc766a1bcb63',
    'c4014902263435166299f4d3c63ee255',
    '6f3945413009090696752718a0022718',
  ];

  const CACHE_TTL = 10 * 60 * 1000;
  const apiCache = new Map();
  let preferredKey = null;

  function getSVGPlaceholder(title) {
    const escaped = String(title || 'Openworld4all').replace(/["'<>]/g, '');
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="185" height="278" viewBox="0 0 185 278" style="background:#0c0c0f">` +
      `<rect width="100%" height="100%" fill="#0c0c0f"/>` +
      `<g transform="translate(67,100)" fill="#1e1e24">` +
      `<path d="M25 0 C11.2 0 0 11.2 0 25 s11.2 25 25 25 25-11.2 25-25S38.8 0 25 0zm-5 36V14l15 11-15 11z"/>` +
      `</g>` +
      `<text x="50%" y="75%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="11" font-weight="bold" fill="#52525b">${escaped.slice(0, 22)}</text>` +
      `</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function progress(pct) {
    if (typeof window.__ow4aProgress === 'function') window.__ow4aProgress(pct);
  }

  async function tmdbFetch(path, params = {}) {
    const cleanPath = String(path || '').replace(/^\/+/, '');
    const cacheKey = `${cleanPath}?${JSON.stringify(params)}`;
    const cached = apiCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      return cached.data;
    }

    progress(25);
    const custom = localStorage.getItem('ow4a_custom_api_key');
    const keys = [];
    if (custom) keys.push(custom);
    if (preferredKey && !keys.includes(preferredKey)) keys.push(preferredKey);
    for (const k of MASTER_KEYS) {
      if (!keys.includes(k)) keys.push(k);
    }

    let lastErr = null;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const qs = new URLSearchParams({ language: 'en-US' });
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) qs.append(k, String(v));
      }
      qs.set('api_key', key);

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 7000);
      progress(Math.min(85, 45 + i * 8));
      try {
        const res = await fetch(`${BASE}/${cleanPath}?${qs.toString()}`, { signal: ctrl.signal });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        preferredKey = key;
        apiCache.set(cacheKey, { ts: Date.now(), data });
        progress(100);
        return data;
      } catch (e) {
        clearTimeout(timer);
        lastErr = e;
      }
    }
    progress(100);
    throw lastErr || new Error('TMDB fetch failed');
  }

  function mapItem(it, defaultType) {
    const mediaType = it.media_type || defaultType || (it.first_air_date ? 'tv' : 'movie');
    const date = it.release_date || it.first_air_date || '';
    const title = it.title || it.name || 'Untitled';
    return {
      id: it.id,
      mediaType,
      title,
      year: date ? date.slice(0, 4) : '',
      rating: it.vote_average ? Number(it.vote_average).toFixed(1) : '',
      subtitle: mediaType === 'tv' ? 'TV Series' : 'Movie',
      overview: it.overview || '',
      originalLanguage: it.original_language || '',
      poster: it.poster_path ? IMG_M + it.poster_path : getSVGPlaceholder(title),
      posterSmall: it.poster_path ? IMG_S + it.poster_path : getSVGPlaceholder(title),
      backdrop: it.backdrop_path ? IMG_XL + it.backdrop_path : (it.poster_path ? IMG_XL + it.poster_path : ''),
    };
  }

  const SECTIONS_MAP = {
    trending: { title: 'Trending Now', icon: '🔥', path: 'trending/all/day', params: {}, mediaType: 'all', categories: ['home'], ranked: true },
    trending_movies: { title: 'Trending Movies', icon: '🔥', path: 'trending/movie/day', params: {}, mediaType: 'movie', categories: ['home', 'movies'], ranked: true },
    trending_tv: { title: 'Trending TV Shows', icon: '🔥', path: 'trending/tv/day', params: {}, mediaType: 'tv', categories: ['home', 'tv'], ranked: true },

    bollywood: { title: 'Bollywood Superhits', icon: '🍿', path: 'discover/movie', params: { with_original_language: 'hi', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'languages'] },
    hollywood: { title: 'Hollywood Blockbusters', icon: '🎬', path: 'discover/movie', params: { with_original_language: 'en', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'languages'] },
    south: { title: 'South Indian Cinema', icon: '⚡', path: 'discover/movie', params: { with_original_language: 'te|ta|kn|ml', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies'] },
    telugu: { title: 'Telugu Cinema Hits', icon: '⚡', path: 'discover/movie', params: { with_original_language: 'te', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'languages'] },
    tamil: { title: 'Tamil Kollywood Cinema', icon: '🐯', path: 'discover/movie', params: { with_original_language: 'ta', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'languages'] },
    malayalam: { title: 'Malayalam Mollywood Cinema', icon: '🌴', path: 'discover/movie', params: { with_original_language: 'ml', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'languages'] },
    kannada: { title: 'Kannada Sandalwood Cinema', icon: '☕', path: 'discover/movie', params: { with_original_language: 'kn', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'languages'] },
    gujarati: { title: 'Gujarati Cinema Superhits', icon: '🪁', path: 'discover/movie', params: { with_original_language: 'gu', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'languages'] },
    spanish: { title: 'Spanish & International Cinema', icon: '🇪🇸', path: 'discover/movie', params: { with_original_language: 'es', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'languages'] },

    webseries: { title: 'Trending Web Series', icon: '🌟', path: 'discover/tv', params: { sort_by: 'popularity.desc' }, mediaType: 'tv', categories: ['home', 'tv'] },
    romance: { title: 'Hindi Serials & Daily Soaps', icon: '💖', path: 'discover/tv', params: { with_original_language: 'hi', sort_by: 'popularity.desc' }, mediaType: 'tv', categories: ['home', 'tv'] },
    devotional: { title: 'Devotional & Mythological Epics', icon: '🕉️', path: 'search/tv', params: { query: 'Mahabharat' }, mediaType: 'tv', categories: ['home', 'tv'] },
    kdrama: { title: 'K-Drama & Korean Hits', icon: '🫰', path: 'discover/tv', params: { with_original_language: 'ko', sort_by: 'popularity.desc' }, mediaType: 'tv', categories: ['home', 'tv', 'languages'] },
    anime: { title: 'Anime Universe', icon: '🌸', path: 'discover/tv', params: { with_genres: '16', with_original_language: 'ja', sort_by: 'popularity.desc' }, mediaType: 'tv', categories: ['home', 'tv', 'languages', 'genres'] },
    cartoons: { title: 'Cartoons & Kids Animated Shows', icon: '🎨', path: 'discover/tv', params: { with_genres: '16,10762', without_keywords: '210024', sort_by: 'popularity.desc' }, mediaType: 'tv', categories: ['home', 'tv', 'genres'] },

    action: { title: 'Action & Thriller Adrenaline', icon: '💥', path: 'discover/movie', params: { with_genres: '28,53', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'genres'] },
    comedy: { title: 'Comedy Central & Fun', icon: '😂', path: 'discover/movie', params: { with_genres: '35', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'genres'] },
    horror: { title: 'Horror & Suspense Nights', icon: '👻', path: 'discover/movie', params: { with_genres: '27,9648', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'genres'] },
    scifi: { title: 'Sci-Fi & Futuristic Fantasy', icon: '🚀', path: 'discover/movie', params: { with_genres: '878,14', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'tv', 'genres'] },
    romance_movies: { title: 'Romantic Stories & Drama', icon: '💖', path: 'discover/movie', params: { with_genres: '10749,18', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'movies', 'genres'] },
    crime: { title: 'Crime & Mystery Investigation', icon: '🕵️', path: 'discover/tv', params: { with_genres: '80,9648', sort_by: 'popularity.desc' }, mediaType: 'tv', categories: ['home', 'tv', 'genres'] },
    adventure: { title: 'Adventure & Epic Quests', icon: '⚔️', path: 'discover/movie', params: { with_genres: '12', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'genres'] },
    docs: { title: 'Real Stories & Documentaries', icon: '📜', path: 'discover/movie', params: { with_genres: '99,36', sort_by: 'popularity.desc' }, mediaType: 'movie', categories: ['home', 'genres'] },

    toprated: { title: 'Top Rated Global Masterpieces', icon: '⭐', path: 'movie/top_rated', params: {}, mediaType: 'movie', categories: ['home', 'movies'], ranked: true },
    toprated_tv: { title: 'Top Rated Shows of All Time', icon: '⭐', path: 'tv/top_rated', params: {}, mediaType: 'tv', categories: ['home', 'tv'], ranked: true },
  };

  const CHIPS_MAP = {
    home: [
      { id: 'all', label: '✨ All Subsections' },
      { id: 'trending', label: '🔥 Trending' },
      { id: 'trending_movies', label: '🎬 Movies' },
      { id: 'trending_tv', label: '📺 TV Shows' },
      { id: 'toprated', label: '⭐ Top Rated' },
      { id: 'bollywood', label: '🍿 Bollywood' },
      { id: 'hollywood', label: '🎬 Hollywood' },
      { id: 'south', label: '⚡ South Indian' },
      { id: 'telugu', label: '⚡ Telugu' },
      { id: 'tamil', label: '🐯 Tamil' },
      { id: 'malayalam', label: '🌴 Malayalam' },
      { id: 'kannada', label: '☕ Kannada' },
      { id: 'gujarati', label: '🪁 Gujarati' },
      { id: 'webseries', label: '🌟 Web Series' },
      { id: 'romance', label: '💖 Daily Soaps' },
      { id: 'devotional', label: '🕉️ Epics' },
      { id: 'kdrama', label: '🫰 K-Drama' },
      { id: 'anime', label: '🌸 Anime' },
      { id: 'cartoons', label: '🎨 Cartoons' },
      { id: 'action', label: '💥 Action' },
      { id: 'comedy', label: '😂 Comedy' },
      { id: 'horror', label: '👻 Horror' },
      { id: 'scifi', label: '🚀 Sci-Fi' },
      { id: 'romance_movies', label: '💖 Romance' },
      { id: 'crime', label: '🕵️ Crime' },
      { id: 'adventure', label: '⚔️ Adventure' },
      { id: 'docs', label: '📜 Docs' },
      { id: 'spanish', label: '🇪🇸 Spanish' },
    ],
    movies: [
      { id: 'all', label: '✨ All Movies' },
      { id: 'trending_movies', label: '🔥 Trending' },
      { id: 'bollywood', label: '🍿 Bollywood' },
      { id: 'hollywood', label: '🎬 Hollywood' },
      { id: 'south', label: '⚡ South Indian' },
      { id: 'gujarati', label: '🪁 Gujarati' },
      { id: 'action', label: '💥 Action' },
      { id: 'comedy', label: '😂 Comedy' },
      { id: 'horror', label: '👻 Horror' },
      { id: 'scifi', label: '🚀 Sci-Fi' },
      { id: 'romance_movies', label: '💖 Romance' },
      { id: 'toprated', label: '⭐ Top Rated' },
    ],
    tv: [
      { id: 'all', label: '✨ All TV Shows' },
      { id: 'trending_tv', label: '🔥 Trending' },
      { id: 'webseries', label: '🌟 Web Series' },
      { id: 'romance', label: '💖 Hindi Serials' },
      { id: 'kdrama', label: '🫰 K-Drama' },
      { id: 'anime', label: '🌸 Anime' },
      { id: 'cartoons', label: '🎨 Cartoons' },
      { id: 'crime', label: '🕵️ Crime' },
      { id: 'scifi', label: '🚀 Sci-Fi' },
      { id: 'devotional', label: '🕉️ Epics' },
      { id: 'toprated_tv', label: '⭐ Top Rated' },
    ],
    languages: [
      { id: 'all', label: '✨ All Languages' },
      { id: 'bollywood', label: '🇮🇳 Hindi' },
      { id: 'hollywood', label: '🇺🇸 English' },
      { id: 'telugu', label: '⚡ Telugu' },
      { id: 'tamil', label: '🐯 Tamil' },
      { id: 'malayalam', label: '🌴 Malayalam' },
      { id: 'kannada', label: '☕ Kannada' },
      { id: 'gujarati', label: '🪁 Gujarati' },
      { id: 'kdrama', label: '🇰🇷 Korean' },
      { id: 'anime', label: '🇯🇵 Japanese' },
      { id: 'spanish', label: '🇪🇸 Spanish' },
    ],
    genres: [
      { id: 'all', label: '✨ All Genres' },
      { id: 'action', label: '💥 Action' },
      { id: 'comedy', label: '😂 Comedy' },
      { id: 'horror', label: '👻 Horror' },
      { id: 'scifi', label: '🚀 Sci-Fi' },
      { id: 'romance_movies', label: '💖 Romance' },
      { id: 'anime', label: '🌸 Animation' },
      { id: 'cartoons', label: '🎨 Cartoons' },
      { id: 'crime', label: '🕵️ Crime & Mystery' },
      { id: 'adventure', label: '⚔️ Adventure' },
      { id: 'docs', label: '📜 Documentaries' },
    ],
  };

  const SERVER_GROUPS = [
    {
      title: 'Direct CDN Clusters (Instant Play)',
      tone: 'blue',
      items: [
        { id: 'vidzee', label: 'VidZee HD' },
        { id: 'ollyembed', label: 'OllyEmbed' },
        { id: 'vidbolt', label: 'Vidbolt' },
        { id: 'filmu', label: 'Filmu HD' },
        { id: 'embedwave', label: 'Embedwave' },
        { id: 'vidrift', label: 'Vidrift' },
        { id: 'vidlove', label: 'VidLove' },
        { id: 'videm', label: 'Videm' },
        { id: 'cinesrc', label: 'Cinesrc' },
        { id: 'primesrc', label: 'Primesrc' },
      ],
    },
    {
      title: 'High Speed HD Nodes (Multiple Subtitles)',
      tone: 'yellow',
      items: [
        { id: 'hd2', label: 'HD Node-2' },
        { id: 'hd1', label: 'HD Node-1' },
        { id: 'vidfast', label: 'VidFast' },
        { id: 'vidnest', label: 'VidNest' },
      ],
    },
    {
      title: 'Alternative Mirror Gateways',
      tone: 'pink',
      items: [
        { id: 'vidapi', label: 'VidApi' },
        { id: 'videasy', label: 'VidEasy' },
        { id: 'vidphantom', label: 'VidPhantom' },
      ],
    },
  ];

  const ALL_SERVERS = SERVER_GROUPS.flatMap((g) => g.items);

  window.SITE_CONFIG = {
    id: 'openworld4all',
    name: 'Openworld4all',
    subtitle: 'Hybrid Cinema Premium',
    sourceDomain: 'openworld4all.gt.tc',
    githubRepo: 'thakoralpesh3/openworld4all',
    sections: SECTIONS_MAP,
    chipsMap: CHIPS_MAP,
    serverGroups: SERVER_GROUPS,
    servers: ALL_SERVERS,
    getSVGPlaceholder,
    getSectionKeysForTab(tabKey) {
      return Object.keys(SECTIONS_MAP).filter((k) => {
        if (tabKey === 'home') return true;
        return (SECTIONS_MAP[k].categories || []).includes(tabKey);
      });
    },
    async fetchRailSection(key, page = 1) {
      const sec = SECTIONS_MAP[key];
      if (!sec) return { items: [], totalPages: 1 };
      const data = await tmdbFetch(sec.path, { ...sec.params, page });
      const items = (data.results || [])
        .filter((x) => x && x.media_type !== 'person')
        .slice(0, 20)
        .map((x) => mapItem(x, sec.mediaType === 'all' ? undefined : sec.mediaType));
      return { items, totalPages: Math.min(data.total_pages || 1, 500) };
    },
    async fetchPath(path, params = {}) {
      const data = await tmdbFetch(path, params);
      const defaultType = path.includes('/tv') || path === 'search/tv' ? 'tv' : (path.includes('/movie') ? 'movie' : undefined);
      const items = (data.results || [])
        .filter((x) => x && x.media_type !== 'person')
        .slice(0, 20)
        .map((x) => mapItem(x, defaultType));
      return {
        items,
        page: data.page || 1,
        totalPages: Math.min(data.total_pages || 1, 500),
      };
    },
    async fetchSuggestions(query) {
      const data = await tmdbFetch('search/multi', { query, page: 1 });
      return (data.results || [])
        .filter((x) => x && (x.media_type === 'movie' || x.media_type === 'tv'))
        .slice(0, 5)
        .map((x) => mapItem(x, x.media_type));
    },
    async fetchMediaDetails(item) {
      const type = item.mediaType === 'tv' ? 'tv' : 'movie';
      const data = await tmdbFetch(`${type}/${item.id}`, {
        append_to_response: 'credits,videos,recommendations,similar,external_ids',
      });
      let collection = null;
      if (type === 'movie' && data.belongs_to_collection && data.belongs_to_collection.id) {
        try {
          collection = await tmdbFetch(`collection/${data.belongs_to_collection.id}`);
        } catch (e) {
          collection = null;
        }
      }
      const date = data.release_date || data.first_air_date || '';
      const rawSeasons = (data.seasons || []).filter((s) => s.season_number > 0);
      const seasons = type === 'tv'
        ? (rawSeasons.length ? rawSeasons : [{ season_number: 1, episode_count: item.episodes || 10 }])
        : [];
      const title = data.title || data.name || item.title || 'Untitled';
      return {
        id: data.id || item.id,
        mediaType: type,
        title,
        tagline: data.tagline || '',
        overview: data.overview || item.overview || '',
        year: date ? date.slice(0, 4) : (item.year || ''),
        rating: data.vote_average ? Number(data.vote_average).toFixed(1) : (item.rating || ''),
        votePercent: data.vote_average ? Math.round(Number(data.vote_average) * 10) : 0,
        subtitle: type === 'tv' ? 'TV Series' : 'Movie',
        runtime: data.runtime || (Array.isArray(data.episode_run_time) && data.episode_run_time.length ? data.episode_run_time[0] : 0),
        numberOfSeasons: data.number_of_seasons || seasons.length || 0,
        numberOfEpisodes: data.number_of_episodes || 0,
        status: data.status || '',
        originalLanguage: data.original_language || '',
        genres: (data.genres || []).map((g) => ({ id: g.id, name: g.name })),
        poster: data.poster_path ? IMG_M + data.poster_path : (item.poster || getSVGPlaceholder(title)),
        posterSmall: data.poster_path ? IMG_S + data.poster_path : (item.posterSmall || getSVGPlaceholder(title)),
        backdrop: data.backdrop_path ? IMG_L + data.backdrop_path : (item.backdrop || ''),
        imdbId: (data.external_ids && data.external_ids.imdb_id) || '',
        seasons,
        videos: ((data.videos && data.videos.results) || [])
          .filter((v) => v && v.site === 'YouTube' && v.key)
          .slice(0, 6)
          .map((v) => ({ key: v.key, name: v.name || 'Trailer', type: v.type || 'Trailer' })),
        cast: ((data.credits && data.credits.cast) || [])
          .slice(0, 10)
          .map((c) => ({
            id: c.id,
            name: c.name || '',
            character: c.character || '',
            profile: c.profile_path ? IMG_S + c.profile_path : getSVGPlaceholder(c.name || 'Cast'),
          })),
        collection: (collection && Array.isArray(collection.parts) && collection.parts.length > 1) ? {
          id: collection.id,
          name: collection.name || 'Collection',
          parts: collection.parts.map((p) => mapItem(p, 'movie')),
        } : null,
        recommendations: ((data.recommendations && data.recommendations.results) || [])
          .filter((r) => r && r.id !== item.id && r.poster_path)
          .map((r) => mapItem(r, r.media_type || type)),
        similar: ((data.similar && data.similar.results) || [])
          .filter((s) => s && s.id !== item.id && s.poster_path)
          .map((s) => mapItem(s, s.media_type || type)),
      };
    },
    async fetchSeasonEpisodes(tvId, seasonNumber) {
      try {
        const data = await tmdbFetch(`tv/${tvId}/season/${seasonNumber}`);
        return (data.episodes || []).map((ep) => ({
          episode_number: ep.episode_number,
          name: ep.name || `Episode ${ep.episode_number}`,
          overview: ep.overview || '',
          runtime: ep.runtime || 0,
        }));
      } catch (e) {
        return [];
      }
    },
    async fetchRelatedSections(details) {
      const type = details.mediaType === 'tv' ? 'tv' : 'movie';
      const cleanTitle = String(details.title || '')
        .replace(/\s*[\(\[\{].*?[\)\]\}]/g, '')
        .replace(/[:\-–—|].*$/, '')
        .trim();

      const loadUniverse = async () => {
        if (cleanTitle.length < 3) return [];
        try {
          const res = await tmdbFetch('search/multi', { query: cleanTitle, page: 1 });
          const seen = new Set([String(details.id)]);
          const hits = [];
          for (const x of (res.results || [])) {
            if (!x || seen.has(String(x.id))) continue;
            if ((x.media_type === 'movie' || x.media_type === 'tv') && x.poster_path) {
              seen.add(String(x.id));
              hits.push(mapItem(x, x.media_type));
            }
          }
          return hits.slice(0, 18);
        } catch (e) {
          return [];
        }
      };

      const mergeUnique = (base, extra) => {
        const seen = new Set(base.map((x) => String(x.id)));
        seen.add(String(details.id));
        const out = [...base];
        for (const x of extra) {
          if (!seen.has(String(x.id))) {
            seen.add(String(x.id));
            out.push(x);
          }
        }
        return out.slice(0, 18);
      };

      const loadRecommended = async () => {
        const base = details.recommendations || [];
        if (base.length >= 6) return base.slice(0, 18);
        try {
          const params = { sort_by: 'popularity.desc' };
          if (details.originalLanguage) params.with_original_language = details.originalLanguage;
          const topGenres = (details.genres || []).map((g) => g.id).slice(0, 2).join(',');
          if (topGenres) params.with_genres = topGenres;
          const res = await tmdbFetch(`discover/${type}`, params);
          const extra = (res.results || []).filter((x) => x && x.poster_path && x.id !== details.id).map((x) => mapItem(x, type));
          return mergeUnique(base, extra);
        } catch (e) {
          return base.slice(0, 18);
        }
      };

      const loadSimilar = async () => {
        const base = details.similar || [];
        if (base.length >= 6) return base.slice(0, 18);
        try {
          const params = { sort_by: 'vote_count.desc' };
          const allGenres = (details.genres || []).map((g) => g.id).join(',');
          if (allGenres) params.with_genres = allGenres;
          const res = await tmdbFetch(`discover/${type}`, params);
          const extra = (res.results || []).filter((x) => x && x.poster_path && x.id !== details.id).map((x) => mapItem(x, type));
          return mergeUnique(base, extra);
        } catch (e) {
          return base.slice(0, 18);
        }
      };

      const [relatedUniverse, recommended, similar] = await Promise.all([
        loadUniverse(),
        loadRecommended(),
        loadSimilar(),
      ]);
      return { relatedUniverse, recommended, similar };
    },
    getStreamUrl(item, server, s = 1, e = 1) {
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
        default: return type === 'movie' ? `https://player.vidzee.wtf/embed/movie/${id}` : `https://player.vidzee.wtf/embed/tv/${id}/${s}/${e}`;
      }
    },
  };
})();
