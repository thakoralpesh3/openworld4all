(function () {
  const cfg = window.SITE_CONFIG;
  if (!cfg) return;

  const APP_VERSION = '1.2.8';
  const APP_VERSION_CODE = 12;

  // One-time default server migration to Peachify (and replace removed servers)
  if (!localStorage.getItem('ow4a_srv_migrated_peachify')) {
    const savedSrv = localStorage.getItem('ow4a_default_server');
    if (!savedSrv || ['ollyembed', 'vidzee', 'vidlove', 'videm', 'hd1', 'vidphantom'].includes(savedSrv)) {
      localStorage.setItem('ow4a_default_server', 'peachify');
    }
    localStorage.setItem('ow4a_srv_migrated_peachify', '1');
  }

  const state = {
    activeTab: 'home',
    activeChip: 'all',
    homeScrollY: 0,
    appBooted: false,
    prevFocus: null,
    heroItems: [],
    heroIndex: 0,
    heroTimer: null,
    railStates: {},
    gridMode: null, // 'section' | 'search'
    gridPath: '',
    gridParams: {},
    gridPage: 1,
    gridTotalPages: 1,
    gridLoading: false,
    isTheater: false,
    isFullscreen: false,
    detailsReqId: 0,
    currentServer: localStorage.getItem('ow4a_default_server') || 'peachify',
    currentStreamUrl: '',
    currentPlaying: null,
    seasonEpisodes: [],
    theme: localStorage.getItem('ow4a_theme') || 'quartz',
    updateStatus: `Running v${APP_VERSION} • Checking...`,
    updateDownloadUrl: '',
  };

  if (!cfg.servers.some((s) => s.id === state.currentServer)) {
    state.currentServer = 'peachify';
  }

  const qs = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function safeParse(str, fallback) {
    try {
      const val = JSON.parse(str);
      return val !== null && val !== undefined ? val : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function formatRuntime(minutes) {
    const mins = Number(minutes) || 0;
    if (!mins) return '';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  }

  // Top progress bar hook used by site-config.js
  let progressTimer = null;
  window.__ow4aProgress = (pct) => {
    const bar = qs('top-progress-bar');
    if (!bar) return;
    clearTimeout(progressTimer);
    if (pct >= 100) {
      bar.style.width = '100%';
      progressTimer = setTimeout(() => {
        bar.style.opacity = '0';
        setTimeout(() => { bar.style.width = '0%'; }, 250);
      }, 160);
    } else {
      bar.style.opacity = '1';
      bar.style.width = `${pct}%`;
    }
  };

  function dismissPreloader() {
    const el = qs('app-preloader');
    if (!el || el.classList.contains('done')) return;
    el.style.pointerEvents = 'none';
    el.classList.add('done');
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 450);
  }

  function showToast(message) {
    const container = qs('toast-container');
    if (!container) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.innerHTML = `<span><span class="toast-dot"></span>${escapeHtml(message)}</span>`;
    container.appendChild(item);
    setTimeout(() => {
      if (item.parentNode) item.remove();
    }, 3200);
  }

  // Theme management
  function changeTheme(themeName) {
    const allowed = ['quartz', 'amber', 'cyberpunk', 'stealth'];
    const next = allowed.includes(themeName) ? themeName : 'quartz';
    state.theme = next;
    document.body.className = `theme-${next}`;
    localStorage.setItem('ow4a_theme', next);
    document.querySelectorAll('.theme-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.theme === next);
    });
  }

  // Auto-update checker
  function compareVersions(a, b) {
    const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  function openExternalUrl(url) {
    if (!url) return;
    if (window.AndroidNative && typeof window.AndroidNative.openExternal === 'function') {
      try {
        window.AndroidNative.openExternal(url);
        return;
      } catch (e) {}
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function getDefaultApkUrl(plat) {
    if (plat === 'android-tv') return `https://github.com/${cfg.githubRepo}/raw/main/Openworld4All-android-tv.apk`;
    if (plat === 'ios') return `https://github.com/${cfg.githubRepo}/raw/main/Openworld4All-ios.ipa`;
    return `https://github.com/${cfg.githubRepo}/raw/main/Openworld4All-smartphone.apk`;
  }

  function openUpdateDownload(e) {
    if (e) e.preventDefault();
    const url = state.updateDownloadUrl || getDefaultApkUrl(getUpdatePlatformKey());
    showToast('Opening download in external browser...');
    openExternalUrl(url);
  }

  function reloadPage() {
    showToast('Reloading page...');
    setTimeout(() => {
      if (window.AndroidNative && typeof window.AndroidNative.reloadApp === 'function') {
        try {
          window.AndroidNative.reloadApp();
          return;
        } catch (e) {}
      }
      window.location.reload();
    }, 120);
  }

  function getUpdatePlatformKey() {
    if (window.AndroidNative && typeof window.AndroidNative.getAppPlatform === 'function') {
      try {
        const p = String(window.AndroidNative.getAppPlatform() || '').trim();
        if (p) return p;
      } catch (e) {}
    }
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua) && /TV|AFT|BRAVIA|MIBOX|Shield|GoogleTV/i.test(ua)) return 'android-tv';
    if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
    return 'smartphone';
  }

  async function fetchUpdateManifest() {
    const t = Date.now();
    const manifestUrls = [
      `https://raw.githubusercontent.com/${cfg.githubRepo}/main/version.json?t=${t}`,
      `https://cdn.jsdelivr.net/gh/${cfg.githubRepo}@main/version.json?t=${t}`,
    ];
    for (const url of manifestUrls) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          if (data && (data.version || data.versionCode)) return data;
        }
      } catch (e) {}
    }
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const relRes = await fetch(`https://api.github.com/repos/${cfg.githubRepo}/releases/latest`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (relRes.ok) {
        const rel = await relRes.json();
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        const plat = getUpdatePlatformKey();
        const apk = assets.find((a) => a && a.name && a.name.toLowerCase().includes(plat === 'android-tv' ? 'tv' : 'smartphone'));
        return {
          version: (rel.tag_name || '').replace(/^v/i, ''),
          versionCode: 0,
          releaseUrl: rel.html_url || `https://github.com/${cfg.githubRepo}/releases`,
          downloads: { [plat]: (apk && apk.browser_download_url) || rel.html_url },
        };
      }
    } catch (e) {}
    return null;
  }

  function setUpdateBadge(hasUpdate) {
    ['header-settings-btn', 'rail-btn-settings'].forEach((id) => {
      const btn = qs(id);
      if (btn) btn.classList.toggle('has-update', !!hasUpdate);
    });
  }

  async function checkForUpdates(manual = false) {
    const statusEl = qs('setting-update-status');
    const dlBtn = qs('setting-update-download');
    const checkBtn = qs('check-update-btn');
    if (manual) {
      if (statusEl) statusEl.textContent = `Checking for updates (installed v${APP_VERSION})...`;
      if (checkBtn) {
        checkBtn.disabled = true;
        checkBtn.textContent = 'Checking...';
      }
    }
    try {
      const data = await fetchUpdateManifest();
      if (!data || (!data.version && !data.versionCode)) throw new Error('Manifest unavailable');

      const latestVer = String(data.version || APP_VERSION).replace(/^v/i, '');
      const latestCode = Number(data.versionCode) || 0;
      const dl = data.downloads || {};
      const plat = getUpdatePlatformKey();
      const downloadUrl = dl[plat] || dl.smartphone || data.releaseUrl || `https://github.com/${cfg.githubRepo}`;
      const isNewer = compareVersions(latestVer, APP_VERSION) > 0 || latestCode > APP_VERSION_CODE;

      if (isNewer) {
        const notes = data.releaseNotes ? ` • ${data.releaseNotes}` : '';
        state.updateStatus = `Update available: v${latestVer} (installed v${APP_VERSION})${notes}`;
        state.updateDownloadUrl = downloadUrl;
        setUpdateBadge(true);
        const banner = qs('update-banner');
        const txt = qs('update-banner-text');
        const link = qs('update-download-link');
        if (txt) txt.textContent = `Openworld4all v${latestVer} is available (installed: v${APP_VERSION})`;
        if (link && downloadUrl) link.dataset.downloadUrl = downloadUrl;
        if (banner) banner.classList.remove('hidden');
        if (dlBtn && downloadUrl) {
          dlBtn.dataset.downloadUrl = downloadUrl;
          dlBtn.classList.remove('hidden');
        }
        showToast(`New update v${latestVer} available!`);
      } else {
        state.updateStatus = `Up to date (v${APP_VERSION} • Build ${APP_VERSION_CODE})`;
        state.updateDownloadUrl = '';
        setUpdateBadge(false);
        if (dlBtn) dlBtn.classList.add('hidden');
        if (manual) showToast(`You are on the latest version (v${APP_VERSION})`);
      }
    } catch (e) {
      state.updateStatus = manual
        ? `Update check unavailable offline (v${APP_VERSION})`
        : `Running v${APP_VERSION} (Build ${APP_VERSION_CODE})`;
      if (manual) showToast('Could not reach update server');
    } finally {
      if (checkBtn) {
        checkBtn.disabled = false;
        checkBtn.textContent = 'Check for Updates';
      }
    }
    if (statusEl) statusEl.textContent = state.updateStatus;
  }

  // Watchlist & Continue Watching (exact website localStorage keys)
  function getWatchlist() {
    return safeParse(localStorage.getItem('myWatchlist'), []);
  }
  function saveWatchlist(list) {
    localStorage.setItem('myWatchlist', JSON.stringify(list));
  }
  function isInWatchlist(id) {
    return getWatchlist().some((x) => String(x.id) === String(id));
  }
  function toggleWatchlistItem(item) {
    if (!item) return;
    let list = getWatchlist();
    if (isInWatchlist(item.id)) {
      list = list.filter((x) => String(x.id) !== String(item.id));
      saveWatchlist(list);
      showToast('Removed from My List');
    } else {
      list.unshift({
        id: item.id,
        title: item.title,
        poster: item.posterSmall || item.poster,
        mediaType: item.mediaType,
        year: item.year || '',
        rating: item.rating || '',
        overview: item.overview || '',
      });
      saveWatchlist(list);
      showToast(`Added ${item.title} to My List`);
    }
    loadWatchlist();
    updateHeroWatchlistButton();
    updateDetailWatchlistButtons();
  }
  function clearWatchlist() {
    localStorage.removeItem('myWatchlist');
    loadWatchlist();
    updateHeroWatchlistButton();
    updateDetailWatchlistButtons();
    showToast('My List cleared');
  }

  function getHistory() {
    return safeParse(localStorage.getItem('watchHistory'), {});
  }
  function addToHistory(item, season, episode) {
    if (!item || !item.id) return;
    const history = getHistory();
    history[item.id] = {
      type: item.mediaType === 'tv' ? 'tv' : 'movie',
      title: item.title || '',
      poster: item.posterSmall || item.poster || '',
      lastSeason: season || 1,
      lastEpisode: episode || 1,
      timestamp: Date.now(),
    };
    localStorage.setItem('watchHistory', JSON.stringify(history));
    loadContinueWatching();
  }
  function removeFromHistory(id) {
    const history = getHistory();
    if (history[id]) {
      delete history[id];
      localStorage.setItem('watchHistory', JSON.stringify(history));
      loadContinueWatching();
      showToast('Removed from Continue Watching');
    }
  }
  function clearContinueWatching() {
    localStorage.removeItem('watchHistory');
    loadContinueWatching();
    showToast('Continue Watching cleared');
  }

  // Card Factory
  function createMediaCard(item, opts = {}) {
    const card = document.createElement('div');
    card.className = 'media-card focusable';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${item.title}${item.rating ? `, ${item.rating} stars` : ''}`);

    const imgSrc = item.posterSmall || item.poster || cfg.getSVGPlaceholder(item.title);
    const placeholder = cfg.getSVGPlaceholder(item.title);
    const ratingText = item.rating ? `${item.rating} ★` : 'N/A ★';

    card.innerHTML = `
      <div class="media-card-img-wrap">
        <img class="media-card-img" src="${imgSrc}" alt="${escapeHtml(item.title)}" loading="lazy" />
        <div class="card-rating-badge">${escapeHtml(ratingText)}</div>
        ${opts.rank ? `<div class="card-rank-badge">#${opts.rank}</div>` : ''}
        ${opts.progressBadge ? `<div class="card-progress-badge">${escapeHtml(opts.progressBadge)}</div>` : ''}
        ${opts.nowPlaying ? `<div class="card-now-playing">Now Playing</div>` : ''}
      </div>
      <div class="media-card-body">
        <div class="media-card-title">${escapeHtml(item.title)}</div>
      </div>
    `;

    const img = card.querySelector('.media-card-img');
    img.onerror = () => {
      img.onerror = null;
      img.src = placeholder;
    };

    if (opts.onRemove) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'card-remove-btn focusable';
      rmBtn.setAttribute('aria-label', `Remove ${item.title}`);
      rmBtn.innerHTML = '<span>&times;</span>';
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        opts.onRemove();
      });
      card.appendChild(rmBtn);
    }

    card.addEventListener('click', () => openDetails(item));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openDetails(item);
      }
    });
    return card;
  }

  function loadContinueWatching() {
    const section = qs('continue-watching-section');
    const listEl = qs('continue-watching-list');
    if (!section || !listEl) return;
    const entries = Object.entries(getHistory())
      .filter(([, v]) => v && v.title)
      .sort((a, b) => (b[1].timestamp || 0) - (a[1].timestamp || 0))
      .slice(0, 12);

    if (!entries.length || state.gridMode) {
      section.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }
    section.classList.remove('hidden');
    listEl.innerHTML = '';
    entries.forEach(([id, entry]) => {
      const item = {
        id: Number(id) || id,
        mediaType: entry.type === 'tv' ? 'tv' : 'movie',
        title: entry.title,
        poster: entry.poster,
        posterSmall: entry.poster,
      };
      const badge = entry.type === 'tv' ? `S${entry.lastSeason || 1} E${entry.lastEpisode || 1}` : 'Watched';
      listEl.appendChild(createMediaCard(item, {
        progressBadge: badge,
        onRemove: () => removeFromHistory(id),
      }));
    });
  }

  function loadWatchlist() {
    const section = qs('watchlist-section');
    const listEl = qs('watchlist-list');
    if (!section || !listEl) return;
    const list = getWatchlist();
    if (!list.length || state.gridMode) {
      section.classList.add('hidden');
      listEl.innerHTML = '';
      return;
    }
    section.classList.remove('hidden');
    listEl.innerHTML = '';
    list.forEach((it) => {
      const item = {
        id: it.id,
        mediaType: it.mediaType || it.type || 'movie',
        title: it.title,
        poster: it.poster,
        posterSmall: it.poster,
        year: it.year || '',
        rating: it.rating || '',
        overview: it.overview || '',
      };
      listEl.appendChild(createMediaCard(item, {
        onRemove: () => toggleWatchlistItem(item),
      }));
    });
  }

  // Hero Slider
  function updateHeroWatchlistButton() {
    const btn = qs('hero-watchlist-btn');
    if (!btn || !state.heroItems.length) return;
    const item = state.heroItems[state.heroIndex % state.heroItems.length];
    btn.textContent = isInWatchlist(item.id) ? '✓ In My List' : '+ My List';
  }

  function renderHeroSlider() {
    const container = qs('hero-slider-container');
    const slider = qs('hero-slider');
    const dotsWrap = qs('hero-indicators');
    if (!container || !slider || !dotsWrap) return;

    const showHero = ['home', 'movies', 'tv'].includes(state.activeTab) && !state.gridMode && state.heroItems.length > 0;
    container.classList.toggle('hidden', !showHero);
    if (!showHero) return;

    const slides = state.heroItems.slice(0, 5);
    slider.innerHTML = '';
    dotsWrap.innerHTML = '';

    slides.forEach((item, idx) => {
      const slide = document.createElement('div');
      slide.className = 'hero-slide' + (idx === state.heroIndex ? ' active' : '');
      slide.setAttribute('aria-hidden', idx === state.heroIndex ? 'false' : 'true');
      if (item.backdrop) slide.style.backgroundImage = `url('${item.backdrop}')`;
      const score = item.rating ? Math.round(Number(item.rating) * 10) : 0;
      const saved = isInWatchlist(item.id);
      slide.innerHTML = `
        <div class="hero-overlay-content">
          <h1 class="hero-title">${escapeHtml(item.title)}</h1>
          <div class="hero-meta">
            ${score ? `<span class="match-badge">Match: ${score}%</span>` : ''}
            ${item.year ? `<span>${escapeHtml(item.year)}</span>` : ''}
            <span>${escapeHtml(item.subtitle)}</span>
          </div>
          <p class="hero-desc">${escapeHtml(item.overview)}</p>
          <div class="hero-actions">
            <button type="button" class="btn-primary focusable hero-play">▶ Watch Now</button>
            <button type="button" class="btn-secondary focusable hero-list" ${idx === state.heroIndex ? 'id="hero-watchlist-btn"' : ''}>${saved ? '✓ In My List' : '+ My List'}</button>
          </div>
        </div>
      `;
      slide.querySelector('.hero-play').addEventListener('click', () => openDetails(item));
      slide.querySelector('.hero-list').addEventListener('click', () => toggleWatchlistItem(item));
      slider.appendChild(slide);

      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'slider-dot focusable' + (idx === state.heroIndex ? ' active' : '');
      dot.setAttribute('aria-label', `Go to slide ${idx + 1}`);
      dot.addEventListener('click', () => setHeroSlide(idx));
      dotsWrap.appendChild(dot);
    });
  }

  function setHeroSlide(index) {
    if (!state.heroItems.length) return;
    state.heroIndex = index % Math.min(state.heroItems.length, 5);
    const slides = qs('hero-slider').querySelectorAll('.hero-slide');
    const dots = qs('hero-indicators').querySelectorAll('.slider-dot');
    slides.forEach((s, i) => {
      const active = i === state.heroIndex;
      s.classList.toggle('active', active);
      s.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
    dots.forEach((d, i) => d.classList.toggle('active', i === state.heroIndex));
  }

  function startHeroRotation() {
    if (state.heroTimer) clearInterval(state.heroTimer);
    state.heroTimer = setInterval(() => {
      const detailsHidden = qs('details-view').classList.contains('hidden');
      if (detailsHidden && !state.gridMode && state.heroItems.length > 1) {
        setHeroSlide((state.heroIndex + 1) % Math.min(state.heroItems.length, 5));
      }
    }, 6000);
  }

  // JioHotstar Tabs & Subsection Chips
  function syncNavStates() {
    ['home', 'movies', 'tv', 'languages', 'genres'].forEach((t) => {
      const btn = qs(`tab-${t}`);
      if (btn) btn.classList.toggle('active', state.activeTab === t);
    });
    document.querySelectorAll('.nav-btn').forEach((b) => {
      const target = b.dataset.nav;
      const isActive = (target === state.activeTab) || (target === 'home' && ['languages', 'genres'].includes(state.activeTab));
      b.classList.toggle('active', isActive);
    });
  }

  function renderSubsectionChips(tabKey, activeChipId = 'all') {
    state.activeChip = activeChipId;
    const bar = qs('category-pills-bar');
    if (!bar) return;
    const chips = cfg.chipsMap[tabKey] || cfg.chipsMap.home;
    bar.innerHTML = '';
    chips.forEach((chip) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn focusable' + (chip.id === activeChipId ? ' active' : '');
      btn.textContent = chip.label;
      btn.addEventListener('click', () => onSubsectionChipClick(tabKey, chip.id));
      bar.appendChild(btn);
    });
  }

  function onSubsectionChipClick(tabKey, chipId) {
    renderSubsectionChips(tabKey, chipId);
    if (!qs('details-view').classList.contains('hidden')) {
      goBackUI();
    }
    if (chipId === 'all') {
      if (state.gridMode) exitSectionGrid();
      else qs('curated-shelves-container').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (state.gridMode === 'section' && cfg.sections[chipId]) {
      exploreSection(chipId);
      return;
    }
    const rail = qs(`rail-${chipId}`);
    if (rail) {
      rail.scrollIntoView({ behavior: 'smooth', block: 'center' });
      rail.classList.add('highlight-ring');
      setTimeout(() => rail.classList.remove('highlight-ring'), 1800);
    } else if (cfg.sections[chipId]) {
      exploreSection(chipId);
    }
  }

  function switchHotstarTab(tabKey) {
    state.activeTab = tabKey;
    state.gridMode = null;
    syncNavStates();

    qs('details-view').classList.add('hidden');
    qs('home-view').classList.remove('hidden');
    qs('grid-view-container').classList.add('hidden');
    qs('curated-shelves-container').classList.remove('hidden');
    qs('hotstar-main-tabs').classList.remove('hidden');
    qs('category-pills-bar').classList.remove('hidden');

    renderSubsectionChips(tabKey, 'all');
    renderHeroSlider();
    loadContinueWatching();
    loadWatchlist();
    loadCuratedRails();
    window.scrollTo(0, 0);
  }

  // 29 Website Curated Shelves + Per-Rail Pagination
  function buildCuratedShelvesUI() {
    const container = qs('curated-shelves-container');
    if (!container) return;
    const keys = cfg.getSectionKeysForTab(state.activeTab);
    container.innerHTML = '';
    keys.forEach((key) => {
      const sec = cfg.sections[key];
      state.railStates[key] = { page: 1 };
      const section = document.createElement('section');
      section.id = `rail-${key}`;
      section.className = 'rail-section';
      section.innerHTML = `
        <div class="shelf-header">
          <div class="shelf-title-wrap">
            <span>${sec.icon}</span>
            <h3 class="shelf-title">${escapeHtml(sec.title)}</h3>
          </div>
          <div class="rail-actions">
            <div class="rail-pager">
              <button type="button" class="rail-page-btn focusable" aria-label="Previous page for ${escapeHtml(sec.title)}" data-delta="-1">‹</button>
              <span id="rail-page-indicator-${key}" class="rail-page-indicator">Pg 1 (20)</span>
              <button type="button" class="rail-page-btn focusable" aria-label="Next page for ${escapeHtml(sec.title)}" data-delta="1">›</button>
            </div>
            <button type="button" class="btn-secondary focusable rail-explore-btn">Explore All ›</button>
          </div>
        </div>
        <div id="rail-scroller-${key}" class="h-scroller">
          ${'<div class="shimmer-card"></div>'.repeat(6)}
        </div>
      `;
      section.querySelectorAll('.rail-page-btn').forEach((b) => {
        b.addEventListener('click', () => changeRailPage(key, Number(b.dataset.delta)));
      });
      section.querySelector('.rail-explore-btn').addEventListener('click', () => exploreSection(key));
      container.appendChild(section);
    });
  }

  async function loadRailSection(key, page = 1) {
    const sec = cfg.sections[key];
    const scroller = qs(`rail-scroller-${key}`);
    const indicator = qs(`rail-page-indicator-${key}`);
    if (!sec || !scroller) return;

    try {
      const res = await cfg.fetchRailSection(key, page);
      if (!res.items.length) {
        scroller.innerHTML = '<div style="color:#9ca3af;font-size:0.82rem;padding:12px 0;">No titles currently available.</div>';
        return;
      }
      scroller.innerHTML = '';
      res.items.forEach((item, idx) => {
        scroller.appendChild(createMediaCard(item, {
          rank: sec.ranked && page === 1 && idx < 10 ? idx + 1 : null,
        }));
      });
      if (indicator) indicator.textContent = `Pg ${page} (20)`;

      const heroKey = state.activeTab === 'movies' ? 'trending_movies' : (state.activeTab === 'tv' ? 'trending_tv' : 'trending');
      if (key === heroKey && page === 1) {
        state.heroItems = res.items.slice(0, 5);
        state.heroIndex = 0;
        renderHeroSlider();
      }
      dismissPreloader();
    } catch (e) {
      scroller.innerHTML = `
        <div style="color:#ffc107;font-size:0.84rem;padding:8px 0;">
          Could not load ${escapeHtml(sec.title)}.
          <button type="button" class="btn-secondary focusable" style="margin-left:8px;" onclick="App.retryRail('${key}', ${page})">Retry</button>
        </div>
      `;
      dismissPreloader();
    }
  }

  function changeRailPage(key, delta) {
    const st = state.railStates[key] || { page: 1 };
    const next = st.page + delta;
    if (next < 1) return;
    st.page = next;
    state.railStates[key] = st;
    loadRailSection(key, next);
  }

  function loadCuratedRails() {
    buildCuratedShelvesUI();
    const keys = cfg.getSectionKeysForTab(state.activeTab);
    keys.forEach((key) => loadRailSection(key, 1));
  }

  // Explore All & Search Grid View with Numbered Pagination
  function exploreSection(key) {
    const sec = cfg.sections[key];
    if (!sec) return;
    state.gridMode = 'section';
    state.gridPath = sec.path;
    state.gridParams = { ...sec.params };
    state.gridPage = 1;

    qs('details-view').classList.add('hidden');
    qs('home-view').classList.remove('hidden');
    qs('hero-slider-container').classList.add('hidden');
    qs('continue-watching-section').classList.add('hidden');
    qs('watchlist-section').classList.add('hidden');
    qs('curated-shelves-container').classList.add('hidden');
    qs('grid-view-container').classList.remove('hidden');
    qs('home-title').textContent = `${sec.icon} ${sec.title}`;

    renderSubsectionChips(state.activeTab, key);
    window.scrollTo(0, 0);
    loadGridPage();
  }

  function exitSectionGrid() {
    state.gridMode = null;
    qs('grid-view-container').classList.add('hidden');
    qs('curated-shelves-container').classList.remove('hidden');
    qs('hotstar-main-tabs').classList.remove('hidden');
    qs('category-pills-bar').classList.remove('hidden');

    renderSubsectionChips(state.activeTab, 'all');
    renderHeroSlider();
    loadContinueWatching();
    loadWatchlist();
    window.scrollTo(0, 0);
  }

  function renderPagination(page, total) {
    const info = qs('pagination-info');
    const wrap = qs('pagination-controls');
    if (!wrap) return;
    if (info) info.textContent = `Showing 20 items • Page ${page} of ${total}`;

    wrap.innerHTML = '';
    const mkBtn = (label, targetPage, active = false, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pg-btn focusable' + (active ? ' active' : '');
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener('click', () => {
        state.gridPage = targetPage;
        loadGridPage();
        qs('grid-view-container').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return b;
    };

    wrap.appendChild(mkBtn('Prev', page - 1, false, page <= 1));
    const maxVis = 5;
    let start = Math.max(1, page - 2);
    const end = Math.min(total, start + maxVis - 1);
    if (end - start < maxVis - 1) start = Math.max(1, end - maxVis + 1);

    if (start > 1) wrap.appendChild(mkBtn('1', 1, page === 1));
    for (let p = start; p <= end; p++) {
      wrap.appendChild(mkBtn(String(p), p, p === page));
    }
    if (end < total) wrap.appendChild(mkBtn(String(total), total, page === total));
    wrap.appendChild(mkBtn('Next', page + 1, false, page >= total));
  }

  async function loadGridPage() {
    if (state.gridLoading) return;
    state.gridLoading = true;
    qs('loader').classList.remove('hidden');
    const main = qs('main');
    main.innerHTML = '';

    try {
      const res = await cfg.fetchPath(state.gridPath, { ...state.gridParams, page: state.gridPage });
      state.gridTotalPages = res.totalPages || 1;
      if (!res.items.length) {
        main.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;color:#9ca3af;">No results found.</div>';
      } else {
        res.items.forEach((item) => main.appendChild(createMediaCard(item)));
      }
      renderPagination(state.gridPage, state.gridTotalPages);
    } catch (e) {
      main.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px;color:#ffc107;">Failed to load content (${escapeHtml(e.message || e)}).</div>`;
    } finally {
      state.gridLoading = false;
      qs('loader').classList.add('hidden');
    }
  }

  // Search & Live Suggestions
  let searchTimer = null;
  function initSearch() {
    const input = qs('search');
    const form = qs('form');
    const clearBtn = qs('clear-search');
    const sugg = qs('suggestions');

    input.addEventListener('input', () => {
      const q = input.value;
      clearBtn.classList.toggle('hidden', q.length === 0);
      clearTimeout(searchTimer);
      if (q.trim().length > 1) {
        searchTimer = setTimeout(() => loadSuggestions(q.trim()), 180);
      } else {
        sugg.classList.add('hidden');
        sugg.innerHTML = '';
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runSearchQuery(input.value.trim());
    });

    document.addEventListener('click', (e) => {
      if (!sugg.contains(e.target) && e.target !== input) {
        sugg.classList.add('hidden');
      }
    });
  }

  async function loadSuggestions(query) {
    const sugg = qs('suggestions');
    const input = qs('search');
    try {
      const results = await cfg.fetchSuggestions(query);
      if (document.activeElement !== input || !results.length) {
        sugg.classList.add('hidden');
        return;
      }
      sugg.innerHTML = '';
      results.forEach((item) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'suggestion-item focusable';
        row.innerHTML = `
          <img class="suggestion-thumb" src="${item.posterSmall}" alt="${escapeHtml(item.title)}" />
          <div class="suggestion-meta">
            <div class="suggestion-title">${escapeHtml(item.title)}</div>
            <div class="suggestion-sub">${escapeHtml(item.year || '')} • ${item.mediaType.toUpperCase()}</div>
          </div>
        `;
        row.querySelector('img').onerror = (ev) => {
          ev.target.onerror = null;
          ev.target.src = cfg.getSVGPlaceholder(item.title);
        };
        row.addEventListener('click', () => {
          sugg.classList.add('hidden');
          openDetails(item);
        });
        sugg.appendChild(row);
      });
      sugg.classList.remove('hidden');
    } catch (e) {
      sugg.classList.add('hidden');
    }
  }

  function runSearchQuery(q) {
    if (!q) return;
    qs('suggestions').classList.add('hidden');
    qs('search').blur();

    state.gridMode = 'search';
    state.gridPath = 'search/multi';
    state.gridParams = { query: q };
    state.gridPage = 1;

    qs('details-view').classList.add('hidden');
    qs('home-view').classList.remove('hidden');
    qs('hero-slider-container').classList.add('hidden');
    qs('continue-watching-section').classList.add('hidden');
    qs('watchlist-section').classList.add('hidden');
    qs('curated-shelves-container').classList.add('hidden');
    qs('hotstar-main-tabs').classList.add('hidden');
    qs('category-pills-bar').classList.add('hidden');
    qs('grid-view-container').classList.remove('hidden');
    qs('home-title').textContent = `Search: "${q}"`;

    window.scrollTo(0, 0);
    loadGridPage();
  }

  function clearSearch(e) {
    if (e) e.stopPropagation();
    qs('search').value = '';
    qs('clear-search').classList.add('hidden');
    qs('suggestions').classList.add('hidden');
    exitSectionGrid();
  }

  function focusSearch() {
    if (!qs('details-view').classList.contains('hidden')) goBackUI();
    const s = qs('search');
    if (s) {
      s.focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleActorSearch(actorName) {
    const q = String(actorName || '').trim();
    if (!q) return;
    qs('search').value = q;
    qs('clear-search').classList.remove('hidden');
    runSearchQuery(q);
  }

  // Details & Player View
  function updateDetailWatchlistButtons() {
    if (!state.currentPlaying) return;
    const saved = isInWatchlist(state.currentPlaying.id);
    const btn = qs('details-watchlist-btn');
    if (btn) {
      btn.textContent = saved ? '✓ Saved in My List' : '+ Add to List';
      btn.className = (saved ? 'btn-primary' : 'btn-secondary') + ' focusable';
    }
  }

  function loadStreamFrame(url) {
    const iframe = qs('streaming-player');
    const loader = qs('player-loading');
    if (!iframe) return;
    state.currentStreamUrl = url;
    if (loader) loader.classList.remove('hidden');
    iframe.referrerPolicy = state.currentServer === 'embedwave' ? 'no-referrer' : 'no-referrer-when-downgrade';
    iframe.src = url;
    iframe.onload = () => { if (loader) loader.classList.add('hidden'); };
    setTimeout(() => { if (loader) loader.classList.add('hidden'); }, 2600);
  }

  function playEpisode(season, episode) {
    if (!state.currentPlaying) return;
    state.currentPlaying.season = Number(season) || 1;
    state.currentPlaying.episode = Number(episode) || 1;

    const epSelect = qs('episode-select');
    if (epSelect) epSelect.value = String(state.currentPlaying.episode);
    document.querySelectorAll('#ep-pills-row .ep-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.ep) === state.currentPlaying.episode);
    });

    const url = cfg.getStreamUrl(
      state.currentPlaying,
      state.currentServer,
      state.currentPlaying.season,
      state.currentPlaying.episode
    );
    loadStreamFrame(url);
    addToHistory(state.currentPlaying, state.currentPlaying.season, state.currentPlaying.episode);
  }

  function renderServerButtons() {
    const wrap = qs('server-clusters-wrap');
    if (!wrap || !state.currentPlaying) return;
    wrap.innerHTML = '';

    cfg.serverGroups.forEach((grp) => {
      const box = document.createElement('div');
      box.className = 'server-group';
      box.innerHTML = `<span class="server-group-label ${grp.tone}">${escapeHtml(grp.title)}</span><div class="server-pill-row"></div>`;
      const row = box.querySelector('.server-pill-row');
      grp.items.forEach((srv) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'server-btn focusable' + (srv.id === state.currentServer ? ' active' : '');
        btn.textContent = srv.label;
        btn.addEventListener('click', () => {
          state.currentServer = srv.id;
          renderServerButtons();
          playEpisode(state.currentPlaying.season, state.currentPlaying.episode);
        });
        row.appendChild(btn);
      });
      wrap.appendChild(box);
    });
  }

  async function renderSeasonEpisodes(tvId, seasonNum, autoPlay = false) {
    const epSelect = qs('episode-select');
    const pillsRow = qs('ep-pills-row');
    if (!epSelect || !pillsRow) return;

    const episodes = await cfg.fetchSeasonEpisodes(tvId, seasonNum);
    if (!state.currentPlaying || String(state.currentPlaying.id) !== String(tvId)) return;

    const list = episodes.length
      ? episodes
      : Array.from({ length: 12 }, (_, idx) => ({ episode_number: idx + 1, name: `Episode ${idx + 1}` }));
    state.seasonEpisodes = list;

    epSelect.innerHTML = list
      .map((ep) => `<option value="${ep.episode_number}">Ep ${ep.episode_number}: ${escapeHtml(ep.name)}</option>`)
      .join('');
    if (!list.some((ep) => Number(ep.episode_number) === Number(state.currentPlaying.episode))) {
      state.currentPlaying.episode = Number(list[0].episode_number) || 1;
    }
    epSelect.value = String(state.currentPlaying.episode);

    pillsRow.innerHTML = '';
    list.forEach((ep) => {
      const n = Number(ep.episode_number) || 1;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ep-btn focusable' + (n === state.currentPlaying.episode ? ' active' : '');
      b.dataset.ep = String(n);
      b.textContent = ep.name && ep.name !== `Episode ${n}` ? `Ep ${n}: ${ep.name}` : `Ep ${n}`;
      b.addEventListener('click', () => playEpisode(seasonNum, n));
      pillsRow.appendChild(b);
    });

    if (autoPlay) playEpisode(seasonNum, 1);
  }

  function renderDetailsMetadata(details) {
    const container = qs('details-metadata-content');
    if (!container) return;

    const isTv = details.mediaType === 'tv';
    const runtimeStr = isTv
      ? `${details.numberOfSeasons || 1} Season${(details.numberOfSeasons || 1) > 1 ? 's' : ''}`
      : formatRuntime(details.runtime);
    const saved = isInWatchlist(details.id);

    container.innerHTML = `
      <div class="detail-hero-card">
        <img id="detail-hero-poster" class="detail-poster" src="${details.poster}" alt="${escapeHtml(details.title)}" />
        <div class="detail-info">
          <h1 class="detail-title">${escapeHtml(details.title)}</h1>
          ${details.tagline ? `<p class="detail-tagline">${escapeHtml(details.tagline)}</p>` : ''}
          <div class="detail-badges">
            ${details.votePercent ? `<span class="detail-badge score">${details.votePercent}% Score</span>` : ''}
            ${details.rating ? `<span class="detail-badge">★ ${escapeHtml(details.rating)}</span>` : ''}
            ${details.year ? `<span class="detail-badge">${escapeHtml(details.year)}</span>` : ''}
            ${runtimeStr ? `<span class="detail-badge">${escapeHtml(runtimeStr)}</span>` : ''}
            ${details.status ? `<span class="detail-badge">${escapeHtml(details.status)}</span>` : ''}
          </div>
          ${details.genres && details.genres.length ? `<div class="detail-genres">${details.genres.map((g) => `<span class="genre-pill">${escapeHtml(g.name)}</span>`).join('')}</div>` : ''}
          <p class="detail-overview">${escapeHtml(details.overview || 'No overview available.')}</p>
          <div>
            <button id="details-watchlist-btn" type="button" class="${saved ? 'btn-primary' : 'btn-secondary'} focusable">${saved ? '✓ Saved in My List' : '+ Add to List'}</button>
          </div>
        </div>
      </div>
      <div id="detail-trailers-section" class="detail-section hidden"></div>
      <div id="detail-cast-section" class="detail-section hidden"></div>
      <div id="detail-collection-section" class="detail-section hidden"></div>
      <div id="detail-related-section" class="detail-section">
        <div style="color:#9ca3af;font-size:0.86rem;">Loading related titles &amp; universe...</div>
      </div>
      <div id="detail-recommended-section" class="detail-section hidden"></div>
      <div id="detail-similar-section" class="detail-section hidden"></div>
    `;

    const posterImg = qs('detail-hero-poster');
    if (posterImg) {
      posterImg.onerror = () => {
        posterImg.onerror = null;
        posterImg.src = cfg.getSVGPlaceholder(details.title);
      };
    }
    const wlBtn = qs('details-watchlist-btn');
    if (wlBtn) wlBtn.addEventListener('click', () => toggleWatchlistItem(state.currentPlaying));

    if (details.videos && details.videos.length) {
      const sec = qs('detail-trailers-section');
      sec.classList.remove('hidden');
      sec.innerHTML = `<h3 class="detail-section-title">🎬 Official Trailers &amp; Bonus Clips</h3><div class="h-scroller"></div>`;
      const row = sec.querySelector('.h-scroller');
      details.videos.forEach((clip) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'trailer-card focusable';
        b.innerHTML = `
          <div class="trailer-thumb-wrap">
            <img class="trailer-thumb" src="https://img.youtube.com/vi/${escapeHtml(clip.key)}/hqdefault.jpg" alt="${escapeHtml(clip.name)}" loading="lazy" />
            <span class="trailer-play-icon" aria-hidden="true">▶</span>
          </div>
          <div class="trailer-meta">
            <div class="trailer-name">${escapeHtml(clip.name)}</div>
            <div class="trailer-type">${escapeHtml(clip.type)}</div>
          </div>
        `;
        b.querySelector('.trailer-thumb').onerror = (ev) => {
          ev.target.onerror = null;
          ev.target.src = cfg.getSVGPlaceholder(clip.name);
        };
        b.addEventListener('click', () => {
          loadStreamFrame(`https://www.youtube.com/embed/${encodeURIComponent(clip.key)}?autoplay=1&rel=0`);
          state.currentStreamUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(clip.key)}`;
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        row.appendChild(b);
      });
    }

    if (details.cast && details.cast.length) {
      const sec = qs('detail-cast-section');
      sec.classList.remove('hidden');
      sec.innerHTML = `<h3 class="detail-section-title">✨ Top Cast &amp; Crew</h3><div class="h-scroller"></div>`;
      const row = sec.querySelector('.h-scroller');
      details.cast.forEach((actor) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'cast-card focusable';
        b.innerHTML = `
          <img class="cast-avatar" src="${actor.profile}" alt="${escapeHtml(actor.name)}" loading="lazy" />
          <span class="cast-name">${escapeHtml(actor.name)}</span>
          <span class="cast-role">${escapeHtml(actor.character)}</span>
        `;
        b.querySelector('.cast-avatar').onerror = (ev) => {
          ev.target.onerror = null;
          ev.target.src = cfg.getSVGPlaceholder(actor.name);
        };
        b.addEventListener('click', () => handleActorSearch(actor.name));
        row.appendChild(b);
      });
    }

    if (details.collection && details.collection.parts && details.collection.parts.length > 1) {
      renderRailCardSection('detail-collection-section', `📚 ${escapeHtml(details.collection.name)}`, details.collection.parts, details.id);
    }
  }

  function renderRailCardSection(sectionId, heading, items, currentId = null) {
    const sec = qs(sectionId);
    if (!sec) return;
    if (!items || !items.length) {
      sec.innerHTML = '';
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    sec.innerHTML = `<h3 class="detail-section-title">${heading}</h3><div class="h-scroller"></div>`;
    const row = sec.querySelector('.h-scroller');
    items.forEach((it) => {
      row.appendChild(createMediaCard(it, {
        nowPlaying: currentId !== null && String(it.id) === String(currentId),
      }));
    });
  }

  async function openDetails(item) {
    const reqId = ++state.detailsReqId;
    const type = item.mediaType === 'tv' ? 'tv' : 'movie';
    const history = getHistory();
    const savedProgress = history[item.id] && history[item.id].type === 'tv' ? history[item.id] : null;

    state.currentPlaying = {
      ...item,
      mediaType: type,
      season: savedProgress ? (savedProgress.lastSeason || 1) : 1,
      episode: savedProgress ? (savedProgress.lastEpisode || 1) : 1,
    };

    if (qs('details-view').classList.contains('hidden')) {
      state.homeScrollY = window.scrollY || 0;
    }

    qs('suggestions').classList.add('hidden');
    qs('home-view').classList.add('hidden');
    qs('hotstar-main-tabs').classList.add('hidden');
    qs('category-pills-bar').classList.add('hidden');
    qs('details-view').classList.remove('hidden');
    window.scrollTo(0, 0);

    const bgEl = qs('details-backdrop');
    if (bgEl) bgEl.style.backgroundImage = item.backdrop ? `url('${item.backdrop}')` : '';

    const initialUrl = cfg.getStreamUrl(state.currentPlaying, state.currentServer, state.currentPlaying.season, state.currentPlaying.episode);
    const refPolicy = state.currentServer === 'embedwave' ? 'no-referrer' : 'no-referrer-when-downgrade';

    qs('player-dynamic-card').innerHTML = `
      <div id="player-wrapper" class="player-wrapper">
        <iframe id="streaming-player" src="${initialUrl}" allow="autoplay *; fullscreen *; picture-in-picture *; encrypted-media *" allowfullscreen referrerpolicy="${refPolicy}"></iframe>
        <button id="fs-exit-floating-btn" type="button" class="fs-exit-btn focusable" onclick="App.toggleFullScreen()">✕ Exit Fullscreen</button>
        <div id="player-loading" class="player-loading">Loading stream...</div>
      </div>
      <div class="player-controls-panel">
        <div id="server-clusters-wrap"></div>
        <div class="player-action-banner">
          <div class="player-action-copy">
            <span>Active Cluster Node</span>
            <h4>Switch mirrors instantly if buffering or failing</h4>
          </div>
          <div class="player-action-btns">
            <button type="button" class="btn-secondary focusable" onclick="App.reloadPlayerFrame()">↻ Refresh Player</button>
            <button type="button" class="btn-yellow focusable" onclick="App.toggleFullScreen()">⛶ Full Screen</button>
            <button type="button" class="btn-danger focusable" onclick="App.openInNewTab()">↗ Direct Link</button>
          </div>
        </div>
        <div id="tv-episode-panel" class="hidden" style="display:flex;flex-direction:column;gap:10px;">
          <div class="episode-controls-row">
            <select id="season-select" class="select-dark focusable" aria-label="Season"></select>
            <div class="ep-nav-group">
              <button id="ep-prev-btn" type="button" class="ep-arrow-btn focusable" aria-label="Previous episode">‹</button>
              <select id="episode-select" class="select-dark focusable" aria-label="Episode"><option>Loading episodes...</option></select>
              <button id="ep-next-btn" type="button" class="ep-arrow-btn focusable" aria-label="Next episode">›</button>
            </div>
          </div>
          <div id="ep-pills-row" class="ep-pills-row"></div>
        </div>
      </div>
    `;
    state.currentStreamUrl = initialUrl;
    renderServerButtons();

    // Render immediate header from card data while full TMDB payload loads
    renderDetailsMetadata({
      ...state.currentPlaying,
      votePercent: state.currentPlaying.rating ? Math.round(Number(state.currentPlaying.rating) * 10) : 0,
      genres: [],
      videos: [],
      cast: [],
    });

    try {
      const details = await cfg.fetchMediaDetails(state.currentPlaying);
      if (reqId !== state.detailsReqId) return;

      state.currentPlaying = {
        ...state.currentPlaying,
        ...details,
        season: state.currentPlaying.season,
        episode: state.currentPlaying.episode,
      };
      if (bgEl && details.backdrop) bgEl.style.backgroundImage = `url('${details.backdrop}')`;
      renderDetailsMetadata(details);

      if (type === 'tv') {
        const tvPanel = qs('tv-episode-panel');
        tvPanel.classList.remove('hidden');
        const seasons = details.seasons && details.seasons.length ? details.seasons : [{ season_number: 1, episode_count: 10 }];
        const seasonSelect = qs('season-select');
        seasonSelect.innerHTML = seasons.map((s) => `<option value="${s.season_number}">Season ${s.season_number}</option>`).join('');
        if (!seasons.some((s) => Number(s.season_number) === Number(state.currentPlaying.season))) {
          state.currentPlaying.season = Number(seasons[0].season_number) || 1;
        }
        seasonSelect.value = String(state.currentPlaying.season);
        seasonSelect.onchange = () => {
          state.currentPlaying.season = Number(seasonSelect.value) || 1;
          state.currentPlaying.episode = 1;
          renderSeasonEpisodes(details.id, state.currentPlaying.season, true);
        };
        qs('episode-select').onchange = (e) => playEpisode(state.currentPlaying.season, Number(e.target.value) || 1);
        qs('ep-prev-btn').onclick = () => {
          const cur = Number(state.currentPlaying.episode) || 1;
          if (cur > 1) playEpisode(state.currentPlaying.season, cur - 1);
        };
        qs('ep-next-btn').onclick = () => {
          const cur = Number(state.currentPlaying.episode) || 1;
          const max = state.seasonEpisodes.length ? state.seasonEpisodes[state.seasonEpisodes.length - 1].episode_number : 100;
          if (cur < max) playEpisode(state.currentPlaying.season, cur + 1);
        };
        await renderSeasonEpisodes(details.id, state.currentPlaying.season, false);
        addToHistory(state.currentPlaying, state.currentPlaying.season, state.currentPlaying.episode);
      } else {
        addToHistory(state.currentPlaying, 0, 0);
      }

      const related = await cfg.fetchRelatedSections(details);
      if (reqId !== state.detailsReqId) return;
      renderRailCardSection('detail-related-section', '🔗 Related Titles &amp; Universe', related.relatedUniverse);
      renderRailCardSection('detail-recommended-section', '🎯 Recommended For You', related.recommended);
      renderRailCardSection('detail-similar-section', '✨ More Like This', related.similar);
    } catch (e) {
      const rel = qs('detail-related-section');
      if (rel) rel.classList.add('hidden');
    }
  }

  function reloadPlayerFrame() {
    const p = qs('streaming-player');
    if (p && p.src) {
      p.src = p.src;
      showToast('Stream refreshed!');
    }
  }

  function toggleFullScreen() {
    const wrapper = qs('player-wrapper');
    if (!wrapper) return;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (state.isFullscreen || wrapper.classList.contains('pseudo-fullscreen') || fsEl) {
      state.isFullscreen = false;
      wrapper.classList.remove('pseudo-fullscreen');
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (fsEl && exit) try { exit.call(document); } catch (e) {}
      if (screen.orientation && screen.orientation.unlock) try { screen.orientation.unlock(); } catch (e) {}
      return;
    }
    state.isFullscreen = true;
    wrapper.classList.add('pseudo-fullscreen');
    const req = wrapper.requestFullscreen || wrapper.webkitRequestFullscreen;
    if (req) {
      try {
        const p = req.call(wrapper);
        if (p && p.then) {
          p.then(() => {
            if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
          }).catch(() => {});
        }
      } catch (e) {}
    }
  }

  function toggleTheaterMode() {
    state.isTheater = !state.isTheater;
    const wrap = qs('player-theater-wrapper');
    const btn = qs('theater-btn');
    if (wrap) wrap.classList.toggle('theater', state.isTheater);
    if (btn) btn.querySelector('span').textContent = state.isTheater ? 'Default Layout' : 'Theater Layout';
  }

  function openInNewTab() {
    if (state.currentStreamUrl) openExternalUrl(state.currentStreamUrl);
  }

  function goBackUI() {
    if (state.isFullscreen) toggleFullScreen();
    const p = qs('streaming-player');
    if (p) p.src = 'about:blank';
    qs('player-dynamic-card').innerHTML = '';
    qs('details-view').classList.add('hidden');
    qs('home-view').classList.remove('hidden');
    if (!state.gridMode || state.gridMode === 'section') {
      qs('hotstar-main-tabs').classList.remove('hidden');
      qs('category-pills-bar').classList.remove('hidden');
    }
    loadContinueWatching();
    loadWatchlist();
    window.scrollTo(0, state.homeScrollY || 0);
  }

  function goHome(fullReset = true) {
    if (!qs('details-view').classList.contains('hidden')) {
      goBackUI();
    }
    if (fullReset) {
      qs('search').value = '';
      qs('clear-search').classList.add('hidden');
      qs('suggestions').classList.add('hidden');
      switchHotstarTab('home');
    }
  }

  function showWatchlist() {
    const list = getWatchlist();
    if (!list.length) {
      showToast('Your My List is empty! Open a title and tap + Add to List.');
      return;
    }
    if (!qs('details-view').classList.contains('hidden')) goBackUI();
    if (state.gridMode) exitSectionGrid();
    setTimeout(() => {
      const sec = qs('watchlist-section');
      if (sec) {
        sec.classList.remove('hidden');
        sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 100);
  }

  // Settings Modal
  function populateSettings() {
    const srvSel = qs('settings-default-server');
    if (srvSel) {
      srvSel.innerHTML = cfg.servers
        .map((s) => `<option value="${s.id}" ${s.id === state.currentServer ? 'selected' : ''}>${escapeHtml(s.label)}</option>`)
        .join('');
    }
    const keyInput = qs('settings-tmdb-key');
    if (keyInput) keyInput.value = localStorage.getItem('ow4a_custom_api_key') || '';
    const updEl = qs('setting-update-status');
    if (updEl) updEl.textContent = state.updateStatus;
    changeTheme(state.theme);
  }

  function toggleSettingsModal() {
    const modal = qs('settings-modal');
    if (!modal) return;
    const willOpen = modal.classList.contains('hidden');
    if (willOpen) {
      state.prevFocus = document.activeElement;
      populateSettings();
      modal.classList.remove('hidden');
      const first = modal.querySelector('.focusable:not([disabled])');
      if (first) first.focus();
    } else {
      modal.classList.add('hidden');
      if (state.prevFocus && typeof state.prevFocus.focus === 'function') {
        try { state.prevFocus.focus(); } catch (e) {}
      }
      state.prevFocus = null;
    }
  }

  function saveAppSettings() {
    const key = (qs('settings-tmdb-key').value || '').trim();
    const srv = qs('settings-default-server').value;
    localStorage.setItem('ow4a_custom_api_key', key);
    if (srv) {
      state.currentServer = srv;
      localStorage.setItem('ow4a_default_server', srv);
    }
    toggleSettingsModal();
    showToast('Settings saved successfully!');
  }

  // Remote / D-Pad / Hardware Back / Keyboard Navigation
  function handleBackNavigation() {
    const ageGate = qs('age-gate-modal');
    if (ageGate && !ageGate.classList.contains('hidden')) {
      return 'EXIT';
    }
    const wrapper = qs('player-wrapper');
    if (state.isFullscreen || (wrapper && wrapper.classList.contains('pseudo-fullscreen'))) {
      toggleFullScreen();
      return 'HANDLED';
    }
    const settingsModal = qs('settings-modal');
    if (settingsModal && !settingsModal.classList.contains('hidden')) {
      toggleSettingsModal();
      return 'HANDLED';
    }
    if (!qs('details-view').classList.contains('hidden')) {
      goBackUI();
      return 'HANDLED';
    }
    if (state.gridMode) {
      exitSectionGrid();
      return 'HANDLED';
    }
    if (state.activeTab !== 'home') {
      switchHotstarTab('home');
      return 'HANDLED';
    }
    return 'EXIT';
  }

  function setupRemoteAndKeyboard() {
    document.addEventListener('fullscreenchange', () => {
      const wrapper = qs('player-wrapper');
      const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
      state.isFullscreen = active;
      if (!active && wrapper) wrapper.classList.remove('pseudo-fullscreen');
    });

    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') document.activeElement.blur();
        return;
      }

      if (e.key.toLowerCase() === 'f' && !qs('details-view').classList.contains('hidden')) {
        e.preventDefault();
        toggleFullScreen();
        return;
      }
      if (e.key.toLowerCase() === 's' || e.key === '/') {
        e.preventDefault();
        focusSearch();
        return;
      }
      if (e.key === 'Escape' || e.key === 'Backspace') {
        if (handleBackNavigation() === 'HANDLED') {
          e.preventDefault();
          return;
        }
      }

      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) || tag === 'SELECT') return;
      const ageGate = qs('age-gate-modal');
      const ageOpen = ageGate && !ageGate.classList.contains('hidden');
      const preloader = qs('app-preloader');
      const preloaderOpen = preloader && !preloader.classList.contains('hidden');
      const modalOpen = !qs('settings-modal').classList.contains('hidden');
      const scope = ageOpen ? ageGate : (preloaderOpen ? preloader : (modalOpen ? qs('settings-modal') : (!qs('details-view').classList.contains('hidden') ? qs('details-view') : document)));
      const focusables = Array.from(scope.querySelectorAll('.focusable')).filter((el) => el.offsetParent !== null && !el.disabled);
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
        const dx = r.left + r.width / 2 - cx;
        const dy = r.top + r.height / 2 - cy;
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

  function startAppBoot() {
    if (state.appBooted) return;
    state.appBooted = true;
    loadContinueWatching();
    loadWatchlist();
    loadCuratedRails();
    startHeroRotation();
    setTimeout(dismissPreloader, 1800);
    setTimeout(() => checkForUpdates(false), 2000);
  }

  function syncAgeGateButton() {
    const cb = qs('age-gate-checkbox');
    const btn = qs('age-gate-enter-btn');
    if (btn && cb) btn.disabled = !cb.checked;
  }

  function acceptAgeGate() {
    const cb = qs('age-gate-checkbox');
    if (!cb || !cb.checked) {
      showToast('Please check the 18+ confirmation box to continue.');
      return;
    }
    localStorage.setItem('ow4a_age_verified_18', '1');
    const gate = qs('age-gate-modal');
    if (gate) gate.classList.add('hidden');
    startAppBoot();
  }

  function declineAgeGate() {
    if (window.AndroidNative && typeof window.AndroidNative.exitApp === 'function') {
      try {
        window.AndroidNative.exitApp();
        return;
      } catch (e) {}
    }
    showToast('18+ age verification is required per government guidelines.');
  }

  // Capacitor MainActivity bridges
  window.__capToggleFullscreen = toggleFullScreen;
  window.__capHandleBack = handleBackNavigation;
  window.__capMediaKey = () => {};

  window.App = {
    dismissPreloader,
    acceptAgeGate,
    declineAgeGate,
    switchHotstarTab,
    goHome,
    goBackUI,
    exitSectionGrid,
    focusSearch,
    clearSearch,
    showWatchlist,
    clearContinueWatching,
    clearWatchlist,
    toggleSettingsModal,
    saveAppSettings,
    changeTheme,
    toggleTheaterMode,
    toggleFullScreen,
    reloadPlayerFrame,
    openInNewTab,
    checkForUpdates,
    openUpdateDownload,
    reloadPage,
    dismissUpdateBanner: () => qs('update-banner').classList.add('hidden'),
    retryRail: (k, p) => loadRailSection(k, p),
  };

  document.addEventListener('DOMContentLoaded', () => {
    changeTheme(state.theme);
    initSearch();
    setupRemoteAndKeyboard();
    renderSubsectionChips('home', 'all');

    const cb = qs('age-gate-checkbox');
    const checkRow = document.querySelector('.age-gate-check-row');
    if (cb) {
      cb.addEventListener('change', syncAgeGateButton);
    }
    if (checkRow && cb) {
      checkRow.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          cb.checked = !cb.checked;
          syncAgeGateButton();
        }
      });
    }

    if (localStorage.getItem('ow4a_age_verified_18') === '1') {
      const gate = qs('age-gate-modal');
      if (gate) gate.classList.add('hidden');
      startAppBoot();
    } else {
      const gate = qs('age-gate-modal');
      if (gate) gate.classList.remove('hidden');
      syncAgeGateButton();
      if (checkRow) checkRow.focus();
    }

    window.addEventListener('scroll', () => {
      const btn = qs('scrollTopBtn');
      if (btn) btn.classList.toggle('hidden', window.scrollY <= 400);
    }, { passive: true });

    document.addEventListener('focusin', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
        document.body.classList.add('keyboard-open');
      }
    });
    document.addEventListener('focusout', () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (!active || !['INPUT', 'TEXTAREA'].includes(active.tagName)) {
          document.body.classList.remove('keyboard-open');
        }
      }, 80);
    });
  });
})();
