(function () {
  const cfg = window.SITE_CONFIG;
  if (!cfg) return;

  const APP_VERSION = '1.1.1';
  const APP_VERSION_CODE = 3;
  const STORAGE_LIST_KEY = cfg.id + '_watchlist_v1';
  const STORAGE_SERVER_KEY = cfg.id + '_server_v1';
  const STORAGE_LANG_KEY = cfg.id + '_lang_v1';

  const state = {
    tab: 'home',
    activeCategory: 'all',
    heroItems: [],
    heroIndex: 0,
    heroTimer: null,
    rails: [],
    gridTab: 'movies',
    gridPage: 1,
    gridFilter: 'all',
    watchlist: [],
    currentItem: null,
    modalRequestId: 0,
    currentStreamUrl: '',
    currentServer: cfg.servers.some((s) => s.id === localStorage.getItem(STORAGE_SERVER_KEY)) ? localStorage.getItem(STORAGE_SERVER_KEY) : cfg.servers[0].id,
    currentLang: localStorage.getItem(STORAGE_LANG_KEY) || (cfg.languages ? cfg.languages[0].id : 'sub'),
    currentSeason: 1,
    currentEpisode: 1,
    isFullscreen: false,
    updateStatus: `Running v${APP_VERSION} • Not checked yet`,
    updateDownloadUrl: '',
  };

  function detectPlatformKey() {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    if (/TV|BRAVIA|AFT|ADT|MIBOX|SHIELD|Android.*AppleWebKit.*(?!Mobile)/i.test(ua) || document.title.includes('TV')) return 'android-tv';
    return 'smartphone';
  }

  function compareVersions(a, b) {
    const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  async function checkForUpdates(manual = false) {
    const statusEl = qs('setting-update-status');
    if (manual && statusEl) statusEl.textContent = 'Checking for updates...';
    if (!cfg.githubRepo) return;
    try {
      let latestVer = '';
      let downloadUrl = '';
      const plat = detectPlatformKey();
      const rawUrl = `https://raw.githubusercontent.com/${cfg.githubRepo}/main/version.json?t=${Date.now()}`;
      try {
        const res = await fetch(rawUrl, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          latestVer = data.version || '';
          const dl = data.downloads || {};
          downloadUrl = dl[plat] || data.releaseUrl || `https://github.com/${cfg.githubRepo}`;
        }
      } catch (e) {}

      if (!latestVer) {
        const relRes = await fetch(`https://api.github.com/repos/${cfg.githubRepo}/releases/latest`);
        if (relRes.ok) {
          const rel = await relRes.json();
          latestVer = (rel.tag_name || '').replace(/^v/i, '');
          downloadUrl = rel.html_url || `https://github.com/${cfg.githubRepo}/releases`;
        }
      }

      if (!latestVer) throw new Error('Update manifest unavailable');
      if (compareVersions(latestVer, APP_VERSION) > 0) {
        state.updateStatus = `Update available: v${latestVer} (current v${APP_VERSION})`;
        state.updateDownloadUrl = downloadUrl;
        const banner = qs('update-banner');
        const txt = qs('update-banner-text');
        const link = qs('update-download-link');
        if (txt) txt.textContent = `${cfg.name} v${latestVer} is available (installed: v${APP_VERSION})`;
        if (link && downloadUrl) link.href = downloadUrl;
        if (banner) banner.classList.remove('hidden');
      } else {
        state.updateStatus = `Up to date (v${APP_VERSION})`;
      }
    } catch (e) {
      state.updateStatus = manual ? `Update check unavailable offline (v${APP_VERSION})` : `v${APP_VERSION}`;
    }
    if (qs('setting-update-status')) qs('setting-update-status').textContent = state.updateStatus;
  }

  try {
    state.watchlist = JSON.parse(localStorage.getItem(STORAGE_LIST_KEY) || '[]');
  } catch (e) {
    state.watchlist = [];
  }

  function qs(id) { return document.getElementById(id); }

  function saveWatchlist() {
    localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(state.watchlist));
  }

  function inWatchlist(id) {
    return state.watchlist.some((x) => String(x.id) === String(id));
  }

  function toggleWatchlistItem(item) {
    if (!item) return;
    if (inWatchlist(item.id)) {
      state.watchlist = state.watchlist.filter((x) => String(x.id) !== String(item.id));
    } else {
      state.watchlist.unshift({
        id: item.id,
        mediaType: item.mediaType,
        title: item.title,
        year: item.year || '',
        rating: item.rating || '',
        subtitle: item.subtitle || '',
        overview: item.overview || '',
        poster: item.poster || '',
        backdrop: item.backdrop || '',
      });
    }
    saveWatchlist();
    if (state.tab === 'mylist') renderMyList();
    renderHero();
    updateModalWatchlistBtn();
  }

  function initBranding() {
    document.title = cfg.name;
    qs('splash-title').textContent = cfg.name;
    qs('mobile-brand-name').textContent = cfg.name;
    if (cfg.seriesLabel) {
      qs('nav-series-label').textContent = cfg.seriesLabel;
    }
    if (cfg.accent) {
      document.documentElement.style.setProperty('--accent', cfg.accent);
    }
    if (cfg.accent2) {
      document.documentElement.style.setProperty('--accent-2', cfg.accent2);
    }
  }

  function hideSplash() {
    setTimeout(() => {
      const sp = qs('splash');
      if (sp) sp.classList.add('hidden');
    }, 650);
  }

  function createCard(item, rank) {
    const card = document.createElement('div');
    card.className = 'card focusable';
    card.tabIndex = 0;
    const poster = item.poster || 'logo.png';
    const badge = item.rating ? `★ ${item.rating}` : (item.year || '');
    card.innerHTML = `
      ${rank ? `<div class="card-rank">#${rank}</div>` : ''}
      ${badge ? `<div class="card-badge">${badge}</div>` : ''}
      <img class="card-poster" src="${poster}" alt="${escapeHtml(item.title)}" loading="lazy" onload="if(this.src.includes('archive.org/services/img/')&&this.naturalWidth===180&&this.naturalHeight===180){this.onerror=null;this.src='logo.png';this.style.objectFit='contain';this.style.padding='16px';}" onerror="this.onerror=null;this.src='logo.png';this.style.objectFit='contain';this.style.padding='16px';" />
      <div class="card-info">
        <div class="card-title">${escapeHtml(item.title)}</div>
        <div class="card-sub">${escapeHtml(item.subtitle || item.year || (item.mediaType === 'tv' ? 'Series' : 'Movie'))}</div>
      </div>
    `;
    card.addEventListener('click', () => openModal(item));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openModal(item);
      }
    });
    return card;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function renderHero() {
    const container = qs('hero-container');
    if (!state.heroItems.length) {
      container.innerHTML = '';
      return;
    }
    const item = state.heroItems[state.heroIndex % state.heroItems.length];
    const bg = item.backdrop || item.poster || 'logo.png';
    const isSaved = inWatchlist(item.id);
    container.innerHTML = `
      <div class="hero-slide">
        <img class="hero-bg" src="${bg}" alt="${escapeHtml(item.title)}" onerror="this.src='logo.png'" />
        <div class="hero-gradient"></div>
        <div class="hero-content">
          <div class="hero-badge">${escapeHtml(cfg.name)} • ${escapeHtml(item.mediaType === 'tv' ? 'Series' : 'Featured')}</div>
          <h1 class="hero-title">${escapeHtml(item.title)}</h1>
          <div class="hero-meta">
            ${item.year ? `<span>${escapeHtml(item.year)}</span>` : ''}
            ${item.rating ? `<span>★ ${escapeHtml(item.rating)}</span>` : ''}
            ${item.subtitle ? `<span>${escapeHtml(item.subtitle)}</span>` : ''}
          </div>
          <p class="hero-desc">${escapeHtml(item.overview || '')}</p>
          <div class="hero-actions">
            <button id="hero-play-btn" class="btn-primary focusable" tabindex="0">▶ Watch Now</button>
            <button id="hero-list-btn" class="btn-secondary focusable" tabindex="0">${isSaved ? '✓ In My List' : '+ My List'}</button>
          </div>
        </div>
        <div class="hero-dots">
          ${state.heroItems.slice(0, 6).map((_, i) => `<button class="hero-dot ${i === state.heroIndex ? 'active' : ''}" data-idx="${i}" aria-label="Slide ${i + 1}"></button>`).join('')}
        </div>
      </div>
    `;
    qs('hero-play-btn').addEventListener('click', () => openModal(item));
    qs('hero-list-btn').addEventListener('click', () => toggleWatchlistItem(item));
    container.querySelectorAll('.hero-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        state.heroIndex = Number(dot.dataset.idx);
        renderHero();
      });
    });
  }

  function startHeroRotation() {
    if (state.heroTimer) clearInterval(state.heroTimer);
    state.heroTimer = setInterval(() => {
      if (state.tab === 'home' && qs('player-modal').classList.contains('hidden') && state.heroItems.length > 1) {
        state.heroIndex = (state.heroIndex + 1) % Math.min(state.heroItems.length, 6);
        renderHero();
      }
    }, 7000);
  }

  function renderCategoryPills() {
    const wrap = qs('category-pills');
    const cats = cfg.categories || [];
    wrap.innerHTML = '';
    cats.forEach((c) => {
      const btn = document.createElement('button');
      btn.className = 'pill-btn focusable' + (state.activeCategory === c.id ? ' active' : '');
      btn.textContent = c.label;
      btn.tabIndex = 0;
      btn.addEventListener('click', () => {
        state.activeCategory = c.id;
        renderCategoryPills();
        loadHomeRails();
      });
      wrap.appendChild(btn);
    });
  }

  async function loadHomeRails(retry = true) {
    const container = qs('rails-container');
    container.innerHTML = '<div style="padding:28px;color:#94a3b8;">Loading catalog...</div>';
    try {
      const rails = await cfg.fetchHomeRails(state.activeCategory);
      if ((!rails || !rails.some((r) => r.items && r.items.length)) && retry) {
        await new Promise((res) => setTimeout(res, 900));
        return loadHomeRails(false);
      }
      state.rails = rails;
      if (rails.length && rails[0].items.length && state.activeCategory === 'all') {
        state.heroItems = rails[0].items.slice(0, 6);
        state.heroIndex = 0;
        renderHero();
      }
      container.innerHTML = '';
      rails.forEach((rail) => {
        if (!rail.items || !rail.items.length) return;
        const sec = document.createElement('div');
        sec.className = 'rail';
        sec.innerHTML = `<div class="rail-header"><h2 class="rail-title">${escapeHtml(rail.title)}</h2></div>`;
        const track = document.createElement('div');
        track.className = 'rail-track';
        rail.items.forEach((item, idx) => {
          track.appendChild(createCard(item, rail.ranked ? idx + 1 : null));
        });
        sec.appendChild(track);
        container.appendChild(sec);
      });
    } catch (err) {
      if (retry) {
        await new Promise((res) => setTimeout(res, 900));
        return loadHomeRails(false);
      }
      container.innerHTML = `<div style="padding:28px;color:#f87171;">Failed to load data: ${escapeHtml(err.message || err)}<div style="margin-top:12px;"><button class="btn-primary focusable" type="button" onclick="App.reloadHome()">Retry Catalog</button></div></div>`;
    }
  }

  async function loadGrid(tab, reset = true) {
    if (reset) {
      state.gridTab = tab;
      state.gridPage = 1;
      qs('grid-results').innerHTML = '<div style="color:#94a3b8;">Loading...</div>';
    }
    qs('grid-title').textContent = tab === 'series' ? (cfg.seriesLabel || 'Series') : 'Movies';
    try {
      const res = await cfg.fetchGrid(tab, state.gridPage);
      if (reset) qs('grid-results').innerHTML = '';
      res.items.forEach((item) => qs('grid-results').appendChild(createCard(item)));
      qs('load-more-btn').style.display = res.hasMore ? 'inline-flex' : 'none';
    } catch (err) {
      qs('grid-results').innerHTML = `<div style="color:#f87171;">Error loading items.</div>`;
    }
  }

  let searchDebounce = null;
  async function runSearch(q) {
    const resEl = qs('search-results');
    if (!q) {
      resEl.innerHTML = '';
      return;
    }
    resEl.innerHTML = '<div style="color:#94a3b8;">Searching...</div>';
    try {
      const items = await cfg.search(q);
      resEl.innerHTML = items.length ? '' : '<div style="color:#94a3b8;">No results found.</div>';
      items.forEach((it) => resEl.appendChild(createCard(it)));
    } catch (e) {
      resEl.innerHTML = '<div style="color:#f87171;">Search failed.</div>';
    }
  }

  function setupSearch() {
    const input = qs('search-input');
    input.addEventListener('input', () => {
      clearTimeout(searchDebounce);
      const q = input.value.trim();
      searchDebounce = setTimeout(() => runSearch(q), 350);
    });
  }

  function searchActor(name) {
    const q = String(name || '').trim();
    if (!q) return;
    closeModal();
    navigate('search');
    const input = qs('search-input');
    if (input) input.value = q;
    runSearch(q);
  }

  function renderMyList() {
    const el = qs('mylist-results');
    el.innerHTML = '';
    if (!state.watchlist.length) {
      el.innerHTML = '<div style="color:#94a3b8;">Your list is empty. Add titles using + My List.</div>';
      return;
    }
    state.watchlist.forEach((item) => el.appendChild(createCard(item)));
  }

  function renderSettings() {
    const panel = qs('settings-panel');
    panel.innerHTML = `
      <div class="setting-card">
        <h4>Default Streaming Server</h4>
        <p>Select preferred playback server for ${escapeHtml(cfg.name)}.</p>
        <select id="setting-server" class="select-input focusable">
          ${cfg.servers.map((s) => `<option value="${s.id}" ${s.id === state.currentServer ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
        </select>
      </div>
      ${cfg.languages ? `
      <div class="setting-card">
        <h4>Preferred Audio / Track</h4>
        <select id="setting-lang" class="select-input focusable">
          ${cfg.languages.map((l) => `<option value="${l.id}" ${l.id === state.currentLang ? 'selected' : ''}>${escapeHtml(l.label)}</option>`).join('')}
        </select>
      </div>` : ''}
      ${cfg.renderExtraSettings ? cfg.renderExtraSettings() : ''}
      <div class="setting-card">
        <h4>My List Data</h4>
        <p>${state.watchlist.length} saved item(s) on this device.</p>
        <button id="clear-list-btn" class="btn-secondary focusable">Clear My List</button>
      </div>
      <div class="setting-card">
        <h4>App Updates (Auto Check Enabled)</h4>
        <p id="setting-update-status">${escapeHtml(state.updateStatus)}</p>
        <div class="hero-actions">
          <button id="check-update-btn" class="btn-secondary focusable" type="button">Check for Updates</button>
          ${state.updateDownloadUrl ? `<a class="btn-primary focusable" target="_blank" rel="noopener noreferrer" href="${escapeHtml(state.updateDownloadUrl)}">Download Update</a>` : ''}
        </div>
      </div>
      <div class="setting-card">
        <h4>About</h4>
        <p>${escapeHtml(cfg.name)} v${APP_VERSION} • Source: ${escapeHtml(cfg.sourceDomain)}</p>
      </div>
    `;
    qs('check-update-btn').addEventListener('click', () => checkForUpdates(true));
    qs('setting-server').addEventListener('change', (e) => {
      state.currentServer = e.target.value;
      localStorage.setItem(STORAGE_SERVER_KEY, state.currentServer);
    });
    if (qs('setting-lang')) {
      qs('setting-lang').addEventListener('change', (e) => {
        state.currentLang = e.target.value;
        localStorage.setItem(STORAGE_LANG_KEY, state.currentLang);
      });
    }
    qs('clear-list-btn').addEventListener('click', () => {
      state.watchlist = [];
      saveWatchlist();
      renderSettings();
    });
    if (cfg.bindExtraSettings) cfg.bindExtraSettings();
  }

  function navigate(tab) {
    state.tab = tab;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    if (tab === 'home') {
      qs('view-home').classList.add('active');
    } else if (tab === 'search') {
      qs('view-search').classList.add('active');
      setTimeout(() => qs('search-input').focus(), 100);
    } else if (tab === 'series' || tab === 'movies') {
      qs('view-grid').classList.add('active');
      loadGrid(tab, true);
    } else if (tab === 'mylist') {
      qs('view-mylist').classList.add('active');
      renderMyList();
    } else if (tab === 'settings') {
      qs('view-settings').classList.add('active');
      renderSettings();
    }
  }

  function updateModalWatchlistBtn() {
    if (!state.currentItem) return;
    const text = inWatchlist(state.currentItem.id) ? '✓ In My List' : '+ My List';
    const topBtn = qs('modal-watchlist-btn');
    const detailBtn = qs('detail-watchlist-btn');
    if (topBtn) topBtn.textContent = text;
    if (detailBtn) detailBtn.textContent = text;
  }

  function renderServerList() {
    const el = qs('server-list');
    el.innerHTML = '';
    cfg.servers.forEach((srv) => {
      const btn = document.createElement('button');
      btn.className = 'pill-btn focusable' + (state.currentServer === srv.id ? ' active' : '');
      btn.textContent = srv.label;
      btn.addEventListener('click', () => {
        state.currentServer = srv.id;
        localStorage.setItem(STORAGE_SERVER_KEY, srv.id);
        renderServerList();
        loadPlayerFrame();
      });
      el.appendChild(btn);
    });
  }

  function renderLangList() {
    const group = qs('lang-group');
    const el = qs('lang-list');
    if (!cfg.languages) {
      group.style.display = 'none';
      return;
    }
    group.style.display = 'flex';
    el.innerHTML = '';
    cfg.languages.forEach((lang) => {
      const btn = document.createElement('button');
      btn.className = 'pill-btn focusable' + (state.currentLang === lang.id ? ' active' : '');
      btn.textContent = lang.label;
      btn.addEventListener('click', () => {
        state.currentLang = lang.id;
        localStorage.setItem(STORAGE_LANG_KEY, lang.id);
        renderLangList();
        loadPlayerFrame();
      });
      el.appendChild(btn);
    });
  }

  async function renderEpisodeControls(item, prefetchedDetails = null) {
    const wrap = qs('episode-controls');
    if (item.mediaType !== 'tv' && !item.episodes) {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';
    const seasonSelect = qs('season-select');
    const epList = qs('episode-list');
    const details = prefetchedDetails || (cfg.fetchSeriesDetails ? await cfg.fetchSeriesDetails(item) : { seasons: [{ season_number: 1, episode_count: item.episodes || 12 }] });
    if (!state.currentItem || String(state.currentItem.id) !== String(item.id)) return;
    const seasons = details.seasons && details.seasons.length ? details.seasons : [{ season_number: 1, episode_count: item.episodes || 12 }];

    seasonSelect.innerHTML = seasons.map((s) => `<option value="${s.season_number}">Season ${s.season_number}</option>`).join('');
    if (!seasons.some((s) => Number(s.season_number) === Number(state.currentSeason))) {
      state.currentSeason = Number(seasons[0].season_number) || 1;
    }
    seasonSelect.value = String(state.currentSeason);

    const drawEpisodes = async (sNum) => {
      const found = seasons.find((s) => Number(s.season_number) === Number(sNum)) || seasons[0];
      let episodes = [];
      if (typeof cfg.fetchSeasonEpisodes === 'function') {
        episodes = await cfg.fetchSeasonEpisodes(item, sNum);
      }
      if (!state.currentItem || String(state.currentItem.id) !== String(item.id) || Number(state.currentSeason) !== Number(sNum)) return;
      if (!episodes.length) {
        const count = Math.min(found.episode_count || 12, 100);
        for (let i = 1; i <= count; i++) {
          episodes.push({ episode_number: i, name: '' });
        }
      }
      epList.innerHTML = '';
      episodes.forEach((ep) => {
        const epNum = Number(ep.episode_number) || 1;
        const b = document.createElement('button');
        b.className = 'ep-btn focusable' + (state.currentEpisode === epNum ? ' active' : '');
        b.textContent = ep.name && ep.name !== `Episode ${epNum}` ? `Ep ${epNum}: ${ep.name}` : `Ep ${epNum}`;
        if (ep.name) b.title = ep.name;
        b.addEventListener('click', () => {
          state.currentEpisode = epNum;
          epList.querySelectorAll('.ep-btn').forEach((btn, idx) => {
            btn.classList.toggle('active', Number(episodes[idx].episode_number) === epNum);
          });
          loadPlayerFrame();
        });
        epList.appendChild(b);
      });
    };

    seasonSelect.onchange = () => {
      state.currentSeason = Number(seasonSelect.value);
      state.currentEpisode = 1;
      drawEpisodes(state.currentSeason);
      loadPlayerFrame();
    };
    await drawEpisodes(state.currentSeason);
  }

  async function loadPlayerFrame() {
    if (!state.currentItem) return;
    const iframe = qs('player-iframe');
    const video = qs('player-video');
    const loader = qs('player-loading');
    loader.classList.remove('hidden');

    let resolved;
    if (typeof cfg.resolveStream === 'function') {
      resolved = await cfg.resolveStream(state.currentItem, state.currentServer, state.currentSeason, state.currentEpisode, state.currentLang);
    } else {
      resolved = {
        kind: 'iframe',
        url: cfg.getStreamUrl(state.currentItem, state.currentServer, state.currentSeason, state.currentEpisode, state.currentLang),
      };
    }
    state.currentStreamUrl = (resolved && resolved.url) ? resolved.url : '';

    if (resolved && resolved.kind === 'video' && video) {
      iframe.classList.add('hidden');
      iframe.src = 'about:blank';
      video.classList.remove('hidden');
      video.src = resolved.url;
      const hideLoader = () => loader.classList.add('hidden');
      video.onloadedmetadata = hideLoader;
      video.onloadeddata = hideLoader;
      video.oncanplay = hideLoader;
      video.onplaying = hideLoader;
      video.ontimeupdate = hideLoader;
      video.onerror = () => {
        // Fallback to Archive.org embed iframe if direct video fails
        video.classList.add('hidden');
        video.pause();
        video.removeAttribute('src');
        iframe.classList.remove('hidden');
        const fallbackUrl = cfg.getStreamUrl(state.currentItem, 'archive_embed', state.currentSeason, state.currentEpisode, state.currentLang);
        state.currentStreamUrl = fallbackUrl;
        iframe.src = fallbackUrl;
        loader.classList.add('hidden');
      };
      video.play().catch(() => {});
      setTimeout(hideLoader, 2200);
    } else {
      if (video) {
        video.classList.add('hidden');
        video.pause();
        video.removeAttribute('src');
      }
      iframe.classList.remove('hidden');
      iframe.referrerPolicy = state.currentServer === 'embedwave' ? 'no-referrer' : 'no-referrer-when-downgrade';
      iframe.src = resolved.url;
      iframe.onload = () => loader.classList.add('hidden');
      setTimeout(() => loader.classList.add('hidden'), 2800);
    }
  }

  function toggleFullscreen() {
    const stage = qs('player-stage');
    if (!stage) return;
    const video = qs('player-video');
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (state.isFullscreen || stage.classList.contains('is-fullscreen')) {
      state.isFullscreen = false;
      stage.classList.remove('is-fullscreen');
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (fsEl && exit) try { exit.call(document); } catch (e) {}
      return;
    }
    state.isFullscreen = true;
    stage.classList.add('is-fullscreen');
    if (video && !video.classList.contains('hidden') && typeof video.webkitEnterFullscreen === 'function') {
      try { video.webkitEnterFullscreen(); return; } catch (e) {}
    }
    const req = stage.requestFullscreen || stage.webkitRequestFullscreen;
    if (req) {
      try {
        const p = req.call(stage);
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    }
  }

  function formatRuntime(minutes) {
    const mins = Number(minutes) || 0;
    if (!mins) return '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  }

  function playTrailer(clip) {
    if (!clip || !clip.key) return;
    const iframe = qs('player-iframe');
    const video = qs('player-video');
    const loader = qs('player-loading');
    if (video) {
      video.classList.add('hidden');
      video.pause();
      video.removeAttribute('src');
    }
    iframe.classList.remove('hidden');
    iframe.referrerPolicy = 'no-referrer-when-downgrade';
    iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(clip.key)}?autoplay=1&rel=0`;
    state.currentStreamUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(clip.key)}`;
    if (loader) {
      loader.classList.remove('hidden');
      iframe.onload = () => loader.classList.add('hidden');
      setTimeout(() => loader.classList.add('hidden'), 2200);
    }
    const modal = qs('player-modal');
    if (modal) modal.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderDetailHeader(info) {
    const isTv = info.mediaType === 'tv';
    const runtimeLabel = isTv
      ? (info.numberOfSeasons ? `${info.numberOfSeasons} Season${info.numberOfSeasons > 1 ? 's' : ''}` : '')
      : formatRuntime(info.runtime);

    qs('modal-title').textContent = info.title || 'Untitled';
    qs('modal-meta').textContent = [
      info.year,
      info.rating ? `★ ${info.rating}` : '',
      runtimeLabel,
      info.subtitle || (isTv ? 'Series' : 'Movie'),
    ].filter(Boolean).join(' • ');

    const poster = qs('detail-poster');
    if (poster) {
      poster.style.objectFit = '';
      poster.style.padding = '';
      poster.onerror = () => {
        poster.onerror = null;
        poster.src = 'logo.png';
        poster.style.objectFit = 'contain';
        poster.style.padding = '12px';
      };
      poster.src = info.poster || 'logo.png';
      poster.alt = info.title || 'Poster';
    }
    qs('detail-title').textContent = info.title || 'Untitled';
    const taglineEl = qs('detail-tagline');
    if (taglineEl) {
      if (info.tagline) {
        taglineEl.textContent = info.tagline;
        taglineEl.classList.remove('hidden');
      } else {
        taglineEl.textContent = '';
        taglineEl.classList.add('hidden');
      }
    }

    const badges = [];
    if (info.votePercent) badges.push(`<span class="detail-badge score">${info.votePercent}% Score</span>`);
    if (info.rating) badges.push(`<span class="detail-badge">★ ${escapeHtml(info.rating)}</span>`);
    if (info.year) badges.push(`<span class="detail-badge">${escapeHtml(info.year)}</span>`);
    if (runtimeLabel) badges.push(`<span class="detail-badge">${escapeHtml(runtimeLabel)}</span>`);
    if (info.status) badges.push(`<span class="detail-badge">${escapeHtml(info.status)}</span>`);
    qs('detail-badges').innerHTML = badges.join('');

    const genres = (info.genres || []).map((g) => `<span class="genre-pill">${escapeHtml(g.name)}</span>`).join('');
    qs('detail-genres').innerHTML = genres;
    qs('modal-overview').textContent = info.overview || 'No overview available.';
  }

  function renderTrailersSection(videos) {
    const sec = qs('detail-trailers-section');
    if (!sec) return;
    if (!videos || !videos.length) {
      sec.innerHTML = '';
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    sec.innerHTML = `<h3 class="detail-section-title">🎬 Official Trailers &amp; Bonus Clips</h3><div class="detail-scroller"></div>`;
    const scroller = sec.querySelector('.detail-scroller');
    videos.forEach((clip) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'trailer-card focusable';
      btn.innerHTML = `
        <div class="trailer-thumb-wrap">
          <img class="trailer-thumb" src="https://img.youtube.com/vi/${escapeHtml(clip.key)}/hqdefault.jpg" alt="${escapeHtml(clip.name)}" loading="lazy" onerror="this.onerror=null;this.src='logo.png';" />
          <span class="trailer-play-icon" aria-hidden="true">▶</span>
        </div>
        <div class="trailer-meta">
          <div class="trailer-name">${escapeHtml(clip.name)}</div>
          <div class="trailer-type">${escapeHtml(clip.type || 'Trailer')}</div>
        </div>
      `;
      btn.addEventListener('click', () => playTrailer(clip));
      scroller.appendChild(btn);
    });
  }

  function renderCastSection(cast) {
    const sec = qs('detail-cast-section');
    if (!sec) return;
    if (!cast || !cast.length) {
      sec.innerHTML = '';
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    sec.innerHTML = `<h3 class="detail-section-title">✨ Top Cast &amp; Crew</h3><div class="detail-scroller"></div>`;
    const scroller = sec.querySelector('.detail-scroller');
    cast.forEach((actor) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cast-card focusable';
      btn.innerHTML = `
        <img class="cast-avatar" src="${actor.profile || 'logo.png'}" alt="${escapeHtml(actor.name)}" loading="lazy" onerror="this.onerror=null;this.src='logo.png';" />
        <span class="cast-name">${escapeHtml(actor.name)}</span>
        <span class="cast-role">${escapeHtml(actor.character || '')}</span>
      `;
      btn.addEventListener('click', () => searchActor(actor.name));
      scroller.appendChild(btn);
    });
  }

  function renderCardSection(sectionId, heading, items, currentId = null) {
    const sec = qs(sectionId);
    if (!sec) return;
    if (!items || !items.length) {
      sec.innerHTML = '';
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    sec.innerHTML = `<h3 class="detail-section-title">${heading}</h3><div class="detail-scroller"></div>`;
    const scroller = sec.querySelector('.detail-scroller');
    items.forEach((it) => {
      const card = createCard(it);
      if (currentId !== null && String(it.id) === String(currentId)) {
        const badge = document.createElement('div');
        badge.className = 'card-now-playing';
        badge.textContent = 'Now Playing';
        card.appendChild(badge);
      }
      scroller.appendChild(card);
    });
  }

  function resetDetailSections() {
    ['detail-trailers-section', 'detail-cast-section', 'detail-collection-section', 'detail-recommended-section', 'detail-similar-section']
      .forEach((id) => {
        const el = qs(id);
        if (el) {
          el.innerHTML = '';
          el.classList.add('hidden');
        }
      });
    const rel = qs('detail-related-section');
    if (rel) {
      rel.classList.remove('hidden');
      rel.innerHTML = '<div class="detail-loading">Loading related titles, cast &amp; trailers...</div>';
    }
  }

  async function openModal(item) {
    const reqId = ++state.modalRequestId;
    state.currentItem = { ...item };
    state.currentSeason = 1;
    state.currentEpisode = 1;

    renderDetailHeader(item);
    resetDetailSections();
    updateModalWatchlistBtn();
    renderServerList();
    renderLangList();

    const modal = qs('player-modal');
    modal.classList.remove('hidden');
    modal.scrollTop = 0;
    qs('modal-fullscreen-btn').focus();
    loadPlayerFrame();

    let details = null;
    if (typeof cfg.fetchMediaDetails === 'function') {
      try {
        details = await cfg.fetchMediaDetails(item);
      } catch (e) {
        details = null;
      }
    }
    if (reqId !== state.modalRequestId) return;

    if (details) {
      state.currentItem = {
        ...state.currentItem,
        ...details,
      };
      renderDetailHeader(state.currentItem);
      updateModalWatchlistBtn();
      renderTrailersSection(details.videos);
      renderCastSection(details.cast);
      if (details.collection && details.collection.parts && details.collection.parts.length > 1) {
        renderCardSection('detail-collection-section', `📚 ${escapeHtml(details.collection.name)}`, details.collection.parts, details.id);
      }
    }

    await renderEpisodeControls(state.currentItem, details);
    if (reqId !== state.modalRequestId) return;

    if (details && typeof cfg.fetchRelatedSections === 'function') {
      try {
        const rel = await cfg.fetchRelatedSections(details);
        if (reqId !== state.modalRequestId) return;
        renderCardSection('detail-related-section', '🔗 Related Titles &amp; Universe', rel.relatedUniverse);
        renderCardSection('detail-recommended-section', '🎯 Recommended For You', rel.recommended);
        renderCardSection('detail-similar-section', '✨ More Like This', rel.similar);
      } catch (e) {
        const relEl = qs('detail-related-section');
        if (relEl) {
          relEl.innerHTML = '';
          relEl.classList.add('hidden');
        }
      }
    } else {
      const relEl = qs('detail-related-section');
      if (relEl) {
        relEl.innerHTML = '';
        relEl.classList.add('hidden');
      }
    }
  }

  function closeModal() {
    const stage = qs('player-stage');
    state.isFullscreen = false;
    if (stage) stage.classList.remove('is-fullscreen');
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) try { exit.call(document); } catch (e) {}
    }
    qs('player-modal').classList.add('hidden');
    qs('player-iframe').src = 'about:blank';
    const video = qs('player-video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }

  function handleBackNavigation() {
    const stage = qs('player-stage');
    if (state.isFullscreen || (stage && stage.classList.contains('is-fullscreen'))) {
      toggleFullscreen();
      return 'HANDLED';
    }
    if (!qs('player-modal').classList.contains('hidden')) {
      closeModal();
      return 'HANDLED';
    }
    if (state.tab !== 'home') {
      navigate('home');
      return 'HANDLED';
    }
    return 'EXIT';
  }

  // Android TV D-Pad Spatial Navigation & Media Remote Keys
  function setupDpadNavigation() {
    document.addEventListener('fullscreenchange', () => {
      const stage = qs('player-stage');
      const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      state.isFullscreen = active;
      if (!active && stage) stage.classList.remove('is-fullscreen');
    });
    document.addEventListener('keydown', (e) => {
      const modalOpen = !qs('player-modal').classList.contains('hidden');
      if ((e.key === 'f' || e.key === 'F') && modalOpen && !(document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName))) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }
      if (e.key === 'Escape' || e.key === 'Backspace') {
        if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
        if (handleBackNavigation() === 'HANDLED') {
          e.preventDefault();
          return;
        }
      }

      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      if (document.activeElement && ['INPUT', 'SELECT'].includes(document.activeElement.tagName)) return;

      const scope = modalOpen ? qs('player-modal') : qs('main-content');
      const focusables = Array.from(document.querySelectorAll('.focusable')).filter((el) => {
        if (el.offsetParent === null) return false;
        if (modalOpen && !qs('player-modal').contains(el)) return false;
        return true;
      });
      if (!focusables.length) return;

      const cur = document.activeElement && focusables.includes(document.activeElement) ? document.activeElement : focusables[0];
      const cr = cur.getBoundingClientRect();
      const cx = cr.left + cr.width / 2;
      const cy = cr.top + cr.height / 2;

      let best = null;
      let bestScore = Infinity;

      for (const el of focusables) {
        if (el === cur) continue;
        const r = el.getBoundingClientRect();
        const ex = r.left + r.width / 2;
        const ey = r.top + r.height / 2;
        const dx = ex - cx;
        const dy = ey - cy;

        if (e.key === 'ArrowRight' && dx <= 8) continue;
        if (e.key === 'ArrowLeft' && dx >= -8) continue;
        if (e.key === 'ArrowDown' && dy <= 8) continue;
        if (e.key === 'ArrowUp' && dy >= -8) continue;

        const primary = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? Math.abs(dx) : Math.abs(dy);
        const secondary = (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ? Math.abs(dy) : Math.abs(dx);
        const score = primary + secondary * 2.5;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }

      if (best) {
        e.preventDefault();
        best.focus({ preventScroll: false });
        best.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    });
  }

  window.__capToggleFullscreen = toggleFullscreen;
  window.__capHandleBack = handleBackNavigation;
  window.__capMediaKey = (keyCode) => {
    const v = qs('player-video');
    if (!v || v.classList.contains('hidden')) return;
    if (keyCode === 85) { v.paused ? v.play() : v.pause(); }
    else if (keyCode === 126) { v.play(); }
    else if (keyCode === 127) { v.pause(); }
    else if (keyCode === 90) { v.currentTime = Math.min(v.duration || 0, v.currentTime + 10); }
    else if (keyCode === 89) { v.currentTime = Math.max(0, v.currentTime - 10); }
  };

  window.App = {
    navigate,
    closeModal,
    toggleFullscreen,
    openExternalPlayer: () => {
      if (state.currentStreamUrl) window.open(state.currentStreamUrl, '_blank', 'noopener,noreferrer');
    },
    reloadHome: () => loadHomeRails(true),
    checkForUpdates,
    dismissUpdateBanner: () => {
      const b = qs('update-banner');
      if (b) b.classList.add('hidden');
    },
    toggleModalWatchlist: () => toggleWatchlistItem(state.currentItem),
    clearSearch: () => {
      qs('search-input').value = '';
      qs('search-results').innerHTML = '';
    },
    loadMoreGrid: () => {
      state.gridPage += 1;
      loadGrid(state.gridTab, false);
    },
  };

  document.addEventListener('DOMContentLoaded', () => {
    initBranding();
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.tab));
    });
    setupSearch();
    setupDpadNavigation();
    renderCategoryPills();
    loadHomeRails().finally(hideSplash);
    setTimeout(hideSplash, 1100);
    startHeroRotation();
    setTimeout(() => checkForUpdates(false), 1800);
  });
})();
