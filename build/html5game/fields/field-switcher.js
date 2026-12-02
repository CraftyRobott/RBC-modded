/* Retro Bowl College field switcher â€” team, bowl, championship and neutral fields.
 * Reads html5game/v2/lookup.csv (tab separated).
 * Normal team rows: 32 / team name / file.png
 * Competition rows: bowl:6002 / championship name / file.png
 * Rivalries: rivalry:141:142 and rivalry:61:64 use their own atlas (style 2).
 * Generic neutral row: neutral / Neutral Site / _basic.png
 * Team colors are exclusively lookup.csv columns "color" and "color2".
 * No legacy helmet/shirt columns are read or required.
 * Field atlases, endzones and overlays are loaded locally from html5game/fields/.
 */
(async () => {
  if (window.__RBCFieldSwitcherLoaded) {
    console.warn('[Field] Switcher is already installed.');
    return;
  }
  window.__RBCFieldSwitcherLoaded = true;

  // Export the debug command immediately, BEFORE lookup.csv and GameMaker's
  // GPU texture are ready. Early console calls wait until initialization.
  const bootstrap = { phase: 'loading', error: null, impl: null, resolve: null };
  bootstrap.ready = new Promise(resolve => { bootstrap.resolve = resolve; });
  window.__RBCFieldBootstrap = bootstrap;
  window.RBC27FieldStatus = () => ({
    phase: bootstrap.phase,
    error: bootstrap.error,
    version: 'pregame-compose-20261116'
  });
  window.forceBowlField = async (...args) => {
    if (bootstrap.phase === 'loading') {
      console.info('[Field] Loading field switcher; queued bowl preview until the game texture is ready.');
    }
    const ready = await bootstrap.ready;
    if (!ready || !bootstrap.impl) {
      console.error('[Field] Cannot preview bowl: field switcher did not initialize.',
        bootstrap.error || '');
      return false;
    }
    return bootstrap.impl(...args);
  };

  const ROOT = 'html5game/fields/';
  const LOOKUP = 'html5game/v2/lookup.csv?v=rbc-field-atlas-1';
  const OVERLAY_ROOT = ROOT + 'overlays/';
  const MUSIC_CITY_OVERLAY = 'musiccityendzones.png';
  const ROSE_BOWL_OVERLAY = 'rosebowlsidelines.png';
  const CFP_LOGO_OVERLAY = 'cfp.png';
  const CFP_QUARTER_FINAL_OVERLAY = 'qfinal.png';
  const CFP_SEMIFINAL_OVERLAYS = ['semifinal.png', 'sfinal.png'];
  const BOWL_ENDZONE_X_OFFSET = 1;
  const CFP_BADGE_LENGTH = 16;
  const CFP_BADGE_WIDTH = 24;
  const ENDZONE_ROOT = ROOT + 'endzones/';
  const CFP_NATIONAL_TITLES = new Set(['1000', '2000', '3000']);
  // Both FCS postseason showcases reuse the original stitched team-field
  // endzones, regardless of whether the engine marks the fixture as neutral.
  const FCS_STITCHED_BOWLS = new Set(['4000', '4001']);
  const ROSE_BOWL_CIDS = new Set(['1001', '2001', '3001']);
  // "cat" values qf and sf from v2/Competitions_CO.txt. The rotating
  // CFP host bowls differ in each of the three years.
  const CFP_QUARTER_FINAL_CIDS = new Set([
    '1001', '1002', '1004', '1006',
    '2001', '2003', '2005', '2006',
    '3001', '3002', '3003', '3005'
  ]);
  const CFP_SEMIFINAL_CIDS = new Set([
    '1003', '1005', '2002', '2004', '3004', '3006'
  ]);
  const CONFERENCE_LEADER_FIELD_CIDS = new Set([
    '6000', // AAC
    '6004', // CUSA
    '6006', // MWC
    '6007', // PAC-12
    '6009', // Sun Belt
    '7000', // SWAC
    '7100', // CIAA
    '7101', // PSAC
    '7102', // SIAC
    '7103'  // Conference Carolinas
  ]);
  const MAC_CHAMPIONSHIP_CID = '6005';
  // The six New Year's Six CFP venues in each tournament year.
  const CFP_NY6_BOWLS = new Set([
    '1001', '1002', '1003', '1004', '1005', '1006',
    '2001', '2002', '2003', '2004', '2005', '2006',
    '3001', '3002', '3003', '3004', '3005', '3006'
  ]);

  // Pixel bounds are inclusive (100px wide x 169px high).
  // Source: first regular field on each team's own 2048x2048 atlas.
  const LEFT_ENDZONE = { x: 52, y: 277, w: 100, h: 169 };
  const RIGHT_ENDZONE = { x: 1153, y: 277, w: 100, h: 169 };
  // Regular team-field variants (the paste positions used by the batch tool).
  const FIELD_ROWS = [244, 725, 966, 1207, 1689];
  const FIRST_FIELD_ROW = 244;
  // The championship/bowl field occupies a SEPARATE atlas region.
  const CHAMPIONSHIP_ENDZONE_Y = 1481; // spans y=1481..1649
  // This row starts 33px before the championship end zone, just like row 244.
  const CHAMPIONSHIP_FIELD_ROW = CHAMPIONSHIP_ENDZONE_Y - (LEFT_ENDZONE.y - FIRST_FIELD_ROW);
  const OVERLAY_FIELD_ROWS = [...FIELD_ROWS, CHAMPIONSHIP_FIELD_ROW];
  const FIELD_TILE_WIDTH = 1300;
  const FIELD_TILE_HEIGHT = 237;

  let resource, gl, texture;
  let activeKey = null;
  let pendingContext = null;
  let lastMatch = null;
  let latestRequest = 0;
  const cachedImages = new Map();
  const loadingImages = new Map();
  const methods = ['log', 'info', 'debug', 'warn'];
  const originals = {};
  const startupConsoleMessages = [];
  let handleConsoleMessage = null;
  for (const method of methods) {
    originals[method] = console[method];
    console[method] = function (...args) {
      originals[method].apply(this, args);
      // Buffer only actual matchup signals, not arbitrary verbose logs.
      // Slow startup can otherwise fill the old 500-message buffer first.
      const message = args.filter(arg => typeof arg === 'string').join(' ');
      if (!/\[Field\] Match CID:|\[Field\] Bowl CID:|Team\s+\d+\s*@\s*Team\s+\d+/i.test(message)) return;
      if (handleConsoleMessage) {
        handleConsoleMessage(args);
      } else {
        startupConsoleMessages.push(args.slice());
        if (startupConsoleMessages.length > 96) startupConsoleMessages.shift();
      }
    };
  }

  // Each decoded 2048x2048 field atlas can occupy ~16 MB of RAM.
  // Bound the LRU cache so a long dynasty does not retain every opponent's atlas.
  // Each 2048x2048 decoded atlas is ~16 MB, before GPU copies. Retaining five
  // backgrounds on phones causes memory pressure after switching matchups.
  // Keep just the active/next field on mobile; desktop retains its 5-slot LRU.
  const mobileMemoryBudget =
    /Android|iPhone|iPad|iPod/i.test(window.navigator?.userAgent || '') ||
    (/Macintosh/i.test(window.navigator?.userAgent || '') &&
      (window.navigator?.maxTouchPoints || 0) > 1);
  const MAX_CACHED_FIELD_ATLASES = mobileMemoryBudget ? 1 : 3;
  function isPostseasonVenue(cid) {
    const n = Number(cid);
    return (n >= 1000 && n <= 4001) || (n >= 5000 && n <= 7000) || n === 4100;
  }

  function imageUrl(file) {
    // D2 textures live under fields/d2/. Keep all other atlas paths at root
    // and reject arbitrary directories or traversal segments.
    const parts = (typeof file === 'string' ? file : '').split('/');
    if (!file || parts.length > 2 ||
        (parts.length === 2 && parts[0] !== 'd2') ||
        parts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
      throw new Error('Invalid field filename: ' + file);
    }
    return ROOT + parts.map(encodeURIComponent).join('/');
  }

  // Start each request without a fixed time limit: slow mobile downloads
  // must not be mistaken for a missing asset. Retry transient network failures.
  async function downloadFieldAtlas(file) {
    const url = imageUrl(file);
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      const image = new Image();
        image.crossOrigin = 'anonymous';
      try {
        await new Promise((resolve,reject) => {
          image.onload = resolve;
          image.onerror = () => reject(new Error('Image failed to load: ' + file));
          image.src = url + (attempt ? '?field-retry=1' : '');
          if (image.complete) {
            if (image.naturalWidth) resolve();
            else reject(new Error('Image failed to load: ' + file));
          }
        });
        // Decode off the render path when the browser supports it.
        if (typeof image.decode === 'function') {
          try { await image.decode(); }
          catch (error) {
            if (!image.naturalWidth) throw error;
          }
        }
        // Pre-game requests may finish before GameMaker creates its GPU atlas.
        // Field replacements are 2048-square; validate without blocking on GL.
        const expectedWidth = resource?._C_1 || 2048;
        const expectedHeight = resource?._D_1 || 2048;
        if (image.naturalWidth !== expectedWidth ||
            image.naturalHeight !== expectedHeight)
          throw new Error(file + ' must be ' + expectedWidth + 'x' + expectedHeight);
        return image;
      } catch (error) {
        lastError = error;
        if (attempt === 0) console.warn('[Field] Retrying asset ' + file, error);
      }
    }
    throw lastError;
  }

  // Pending downloads are separate from decoded LRU images. Evicting a
  // pending Promise used to restart the same 2048px download on a later call.
  function fetchAtlas(file) {
    if (cachedImages.has(file)) {
      const image = cachedImages.get(file);
      cachedImages.delete(file);
      cachedImages.set(file, image);
      return Promise.resolve(image);
    }
    if (loadingImages.has(file)) return loadingImages.get(file);
    const loading = downloadFieldAtlas(file).then(image => {
      if (loadingImages.get(file) === loading) loadingImages.delete(file);
      cachedImages.delete(file);
      cachedImages.set(file, image);
      while (cachedImages.size > MAX_CACHED_FIELD_ATLASES)
        cachedImages.delete(cachedImages.keys().next().value);
      return image;
    }, error => {
      if (loadingImages.get(file) === loading) loadingImages.delete(file);
      throw error;
    });
    loadingImages.set(file, loading);
    return loading;
  }

  // An overlay is a 1300x237 transparent image, not a 2048x2048 atlas.
  let musicCityOverlayPromise;
  function fetchMusicCityOverlay() {
    if (!musicCityOverlayPromise) {
      musicCityOverlayPromise = (async () => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        const url = OVERLAY_ROOT + encodeURIComponent(MUSIC_CITY_OVERLAY);
        image.src = url;
        await new Promise((resolve, reject) => {
          if (image.complete && image.naturalWidth) resolve();
          else if (image.complete) reject(new Error('Missing overlay ' + url));
          else {
            image.onload = resolve;
            image.onerror = () => reject(new Error('Missing overlay ' + url));
          }
        });
        if (image.naturalWidth !== 1300 || image.naturalHeight !== 237) {
          throw new Error('Music City overlay must be 1300x237 pixels');
        }
        return image;
      })().catch(error => {
        musicCityOverlayPromise = null;
        throw error;
      });
    }
    return musicCityOverlayPromise;
  }

  // Lazy-load small bowl assets, independently of the expensive 2048px atlas cache.
  const bowlImages = new Map();
  const MAX_BOWL_IMAGES = mobileMemoryBudget ? 6 : 12;
  function loadBowlImage(url, expectedWidth, expectedHeight) {
    if (!bowlImages.has(url)) {
      const promise = (async () => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.src = url;
        await new Promise((resolve, reject) => {
          if (image.complete && image.naturalWidth) resolve();
          else if (image.complete) reject(new Error('Image failed to load: ' + url));
          else {
            image.onload = resolve;
            image.onerror = () => reject(new Error('Image failed to load: ' + url));
          }
        });
        if (expectedWidth && image.naturalWidth !== expectedWidth ||
            expectedHeight && image.naturalHeight !== expectedHeight) {
          throw new Error('Unexpected image dimensions: ' + url);
        }
        return image;
      })().catch(error => {
        bowlImages.delete(url);
        throw error;
      });
      bowlImages.set(url, promise);
    }
    const promise = bowlImages.get(url);
    bowlImages.delete(url);
    bowlImages.set(url, promise);
    while (bowlImages.size > MAX_BOWL_IMAGES) {
      bowlImages.delete(bowlImages.keys().next().value);
    }
    return promise;
  }
  function loadBowlOverlay(name, width, height) {
    return loadBowlImage(OVERLAY_ROOT + encodeURIComponent(name), width, height);
  }

  // The runner can replace its atlas/GL context during long loading
  // transitions. Never upload into a stale GPU texture handle.
  function refreshGpuAtlas() {
    const nextResource = typeof _F4 !== 'undefined' ? _F4?.[2]?._N8 : undefined;
    const canvas = document.querySelector('canvas');
    const nextGl = canvas && (canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl'));
    const nextTexture = nextResource?._ck1;
    if (!nextResource?.Image || !nextResource._C_1 || !nextResource._D_1 ||
        !nextGl || !nextTexture || !nextGl.isTexture(nextTexture)) return false;
    resource = nextResource;
    gl = nextGl;
    texture = nextTexture;
    return true;
  }

  // Only change the pixels. Preserve GameMaker's WebGL state.
  function uploadAtlas(source) {
    if (!refreshGpuAtlas())
      throw new Error('GameMaker field texture unavailable during upload');
    const binding = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
    const premultiply = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    const alignment = gl.getParameter(gl.UNPACK_ALIGNMENT);
    try {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw new Error('WebGL error ' + error);
      if (mobileMemoryBudget) cachedImages.clear();
    } finally {
      gl.bindTexture(gl.TEXTURE_2D, binding);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, alignment);
    }
  }

  // Load TSV mapping before GameMaker texture becomes available.
  const response = await fetch(LOOKUP);
  if (!response.ok) throw new Error('[Field] Could not load ' + LOOKUP);
  const lines = (await response.text()).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = lines.shift().split('\t').map(s => s.trim().toLowerCase());
  const uidCol = headers.indexOf('uid');
  const fileCol = headers.indexOf('file');
  if (uidCol < 0 || fileCol < 0) throw new Error('[Field] lookup.csv needs uid and file columns');
  const styleCol = headers.indexOf('style');
  const endzoneCol = headers.indexOf('endzone');
  const colorCol = headers.indexOf('color');
  const color2Col = headers.indexOf('color2');
  if (colorCol < 0 || color2Col < 0) {
    throw new Error('[Field] lookup.csv needs color and color2 columns');
  }
  const rows = new Map(lines.map(line => line.split('\t'))
    .filter(row => row[uidCol]?.trim())
    .map(row => [row[uidCol].trim(), row]));
  const files = new Map(Array.from(rows, ([uid, row]) => [uid, row[fileCol]?.trim()])
    .filter(([, file]) => Boolean(file)));
  // Prewarm the artwork actually needed by this fixture. Regular home
  // matches use one atlas, while bowls warm the venue and their much smaller
  // endzone/round overlays instead of two unrelated 2048px team atlases.
  // All requests share the same bounded caches used during live play.
  let lastPregameSignature = '';
  let lastPregamePromise = Promise.resolve([]);
  let original = null;
  let preparedAtlas = null;
  let compositionBuffer = null;
  let previewBuffer = null;
  window.RBC27PreloadMatchArt = function (awayUid, homeUid, context) {
    const away = String(awayUid ?? '').trim();
    const home = String(homeUid ?? '').trim();
    if (!/^\d+$/.test(away) || !/^\d+$/.test(home)) return Promise.resolve([]);
    const cid = context?.cid == null ? '' : String(context.cid);
    const category = context?.category || '';
    const neutral = Boolean(context?.neutral);
    const rivalryPair = [Number(away), Number(home)].sort((a, b) => a - b);
    const rivalry = 'rivalry:' + rivalryPair.join(':');
    const rivalryKey = !cid && files.has(rivalry) ? rivalry : null;
    const isFcsStitched = FCS_STITCHED_BOWLS.has(cid);
    const hostedTitle = CONFERENCE_LEADER_FIELD_CIDS.has(cid);
    const isConferenceField = hostedTitle || cid === MAC_CHAMPIONSHIP_CID;
    const isVenue = neutral || category === 'cc' || isPostseasonVenue(cid) || Boolean(rivalryKey) ||
      isFcsStitched || isConferenceField;
    const venue = cid && isVenue && files.has('bowl:' + cid) ?
      'bowl:' + cid : rivalryKey;
    const style = isFcsStitched ? 1 : venue ? lookupStyle(venue) : 1;
    const leader = hostedTitle &&
      typeof window.RBC27ConferenceTitleTopSeedUid === 'function' ?
      window.RBC27ConferenceTitleTopSeedUid(away, home) : null;
    const seedFile = leader != null ? files.get(String(leader)) : null;
    const baseFile = hostedTitle ? (seedFile || files.get(home)) :
      (venue && files.get(venue)) ||
      (isVenue && files.get('neutral')) || files.get(home);
    const isFbsBowl = cid && ((Number(cid) >= 1000 && Number(cid) < 4000) ||
      (Number(cid) >= 5000 && Number(cid) < 6000));
    const key = [away, home, cid, category, neutral, venue || '',
      seedFile || ''].join('|');
    if (key === lastPregameSignature) return lastPregamePromise;
    lastPregameSignature = key;
    preparedAtlas = null;
    releaseCompositionBuffers();
    const names = [baseFile];
    // Only stitched venues require the home/away 2048px atlas endzones.
    if (isVenue && !isConferenceField && style !== 2 && style !== 3 &&
        !isFbsBowl) names.push(files.get(home), files.get(away));
    const unique = Array.from(new Set(names.filter(Boolean)));
    const tasks = unique.map(file => fetchAtlas(file));
    const extras = new Map();
    function preloadExtra(name, promise) {
      extras.set(name, tasks.length);
      tasks.push(promise);
    }
    if (isVenue && isFbsBowl && (style === 1 || style === 4)) {
      if (ROSE_BOWL_CIDS.has(cid))
        preloadExtra('rose', loadBowlOverlay(ROSE_BOWL_OVERLAY, 1300, 237));
      if (CFP_NY6_BOWLS.has(cid) || CFP_NATIONAL_TITLES.has(cid))
        preloadExtra('cfp', loadBowlOverlay(CFP_LOGO_OVERLAY, 30, 40));
      if (CFP_QUARTER_FINAL_CIDS.has(cid) || CFP_SEMIFINAL_CIDS.has(cid))
        preloadExtra('round', loadCfpRoundOverlay(cid));
      preloadExtra('homeEndzone', fetchTeamBowlEndzone(home, 'home'));
      preloadExtra('awayEndzone', fetchTeamBowlEndzone(away, 'away'));
    } else if (isVenue && style === 3) {
      preloadExtra('musicCity', fetchMusicCityOverlay());
    }
    lastPregamePromise = Promise.allSettled(tasks).then(results => {
      const ready = results.filter(result => result.status === 'fulfilled').length;
      console.info('[Field] Pregame art ready', ready, '/', tasks.length,
        'for', away, '@', home);
      // Build complex fields on the uniform screen, not on the kickoff frame.
      // All three source atlases are still available in these settled results,
      // even when the mobile 2-entry LRU has already evicted one.
      if (!mobileMemoryBudget && key === lastPregameSignature && original &&
          isVenue && !isConferenceField && style !== 2 &&
          results.length && results.every(result => result.status === 'fulfilled')) {
        const images = new Map(unique.map((file, index) => [file, results[index].value]));
        const base = images.get(baseFile);
        const extra = name => extras.has(name) ? results[extras.get(name)].value : null;
        try {
          let prepared = null;
          if (style === 3) {
            prepared = createMusicCityAtlas(base, extra('musicCity'), home, away);
          } else if (isFbsBowl && (style === 1 || style === 4)) {
            const nationalTitle = CFP_NATIONAL_TITLES.has(cid);
            const showCfpLogo = nationalTitle || CFP_NY6_BOWLS.has(cid);
            prepared = createBowlAtlas(base, extra('rose'), extra('round'),
              extra('homeEndzone'), extra('awayEndzone'), extra('cfp'),
              home, away, nationalTitle, showCfpLogo);
          } else if (!isFbsBowl) {
            prepared = createNeutralAtlas(base,
              images.get(files.get(home)) || null,
              images.get(files.get(away)) || null);
          }
          if (prepared) {
            const fieldUid = hostedTitle ?
              (leader != null && files.has(String(leader)) ? String(leader) : home) : null;
            const backgroundKey = fieldUid ||
              (venue && files.has(venue) ? venue :
                isVenue && files.has('neutral') ? 'neutral' : home);
            const signature = [away, home, cid, isVenue, backgroundKey, style,
              'normal'].join('|');
            if (key === lastPregameSignature && activeKey !== signature)
              preparedAtlas = { signature, canvas: prepared };
          }
        } catch (error) {
          console.warn('[Field] Pregame composition deferred to match load:', error);
        }
      }
      // Returning full allSettled results pinned up to three 16 MB images
      // for the entire uniform-screen lifetime. Expose only light statuses.
      return results.map(result => result.status === 'fulfilled' ?
        { status: 'fulfilled' } :
        { status: 'rejected', reason: String(result.reason) });
    });
    return lastPregamePromise;
  };
  window.RBC27FieldPreloadStatus = () => ({
    matchup: lastPregameSignature, cached: cachedImages.size,
    loading: loadingImages.size,
    prepared: preparedAtlas?.signature || null, active: activeKey
  });
  // Hold online loading screens until the correct native stadium texture
  // has actually completed its GPU upload, not just its image download.
  window.RBC27FieldMatchReady = (awayUid,homeUid) => {
    const away=String(awayUid),home=String(homeUid);
    return !!lastMatch && String(lastMatch.away)===away &&
      String(lastMatch.home)===home &&
      String(activeKey||"").startsWith(away+"|"+home+"|") &&
      String(activeKey).endsWith("|normal");
  };
  // Exhibition normally announces the teams through the GameMaker console.
  // Online's H/H initialization can omit that announcement: explicitly apply
  // the known matchup once the real match room is live instead of waiting
  // indefinitely for a log line that never arrives.
  window.RBC27EnsureOnlineMatchField = async (awayUid,homeUid) => {
    const away=String(awayUid),home=String(homeUid);
    if (!/^\d+$/.test(away) || !/^\d+$/.test(home) ||
        !files.has(away) || !files.has(home)) {
      throw new Error('[Field] Online match has invalid team field mapping '+away+' @ '+home);
    }
    if(window.RBC27FieldMatchReady(away,home))return true;
    // Keep a matching native log's context; H/H league games use a regular
    // host stadium when the engine did not announce any neutral-site CID.
    const context=lastMatch && String(lastMatch.away)===away &&
      String(lastMatch.home)===home ? lastMatch.context : null;
    lastMatch={away,home,context,retries:0};
    const request=++latestRequest;
    await applyMatch(away,home,context,request);
    return window.RBC27FieldMatchReady(away,home);
  };


  // Empty style retains legacy neutral behavior (style 1). Style 2 skips
  // all endzone replacement; 3 uses Music City masks; 4 currently equals 1.
  function lookupStyle(key) {
    const value = styleCol >= 0 ? rows.get(key)?.[styleCol]?.trim() : '';
    return /^[1-4]$/.test(value || '') ? Number(value) : 1;
  }

  function parseColor(value) {
    const code = (value || '').trim().replace(/^[$#]/, '');
    return /^[a-f0-9]{6}$/i.test(code) ? '#' + code.toUpperCase() : null;
  }

  // Team-specific colors for special overlays: color = magenta mask,
  // color2 = green mask. These are always read from lookup.csv.
  function teamColors(uid) {
    const row = rows.get(uid);
    const primary = row ? parseColor(row[colorCol]) : null;
    const secondary = row ? parseColor(row[color2Col]) : null;
    if (!primary || !secondary) {
      console.warn('[Field] Missing color/color2 for UID ' + uid +
        '; using white for missing values.');
    }
    return { primary: primary || '#FFFFFF', secondary: secondary || '#FFFFFF' };
  }

  function bowlEndzoneName(uid) {
    const value = endzoneCol >= 0 ? rows.get(uid)?.[endzoneCol]?.trim() : '';
    return /^[A-Z0-9]+_ez_bowl\.png$/.test(value || '') ? value : null;
  }

  async function fetchTeamBowlEndzone(uid, role) {
    const file = bowlEndzoneName(uid);
    if (!file) {
      console.warn('[Field] No bowl endzone asset for ' + role + ' UID ' + uid);
      return null;
    }
    try {
      return await loadBowlImage(ENDZONE_ROOT + encodeURIComponent(file), null, 40);
    } catch (error) {
      console.warn('[Field] Failed bowl endzone ' + file + ':', error);
      return null;
    }
  }

  // Keep matchup messages buffered throughout slow GameMaker boot. A
  // 30-second deadline previously disabled all field changes permanently.
  let nextProgressLog = Date.now() + 30000;
  while (!refreshGpuAtlas()) {
    if (Date.now() >= nextProgressLog) {
      originals.info.call(console, '[Field] Still waiting for GameMaker atlas; field switching remains queued.');
      nextProgressLog = Date.now() + 30000;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  console.log('[Field] GameMaker field texture is ready.');

  original = document.createElement('canvas');
  original.width = resource._C_1;
  original.height = resource._D_1;
  original.getContext('2d').drawImage(resource.Image, 0, 0);

  // A single reusable composition canvas avoids allocating a new 16 MB
  // backing store (and later garbage-collecting it) on each field change.
  // The preview has its own canvas so drawing a preview never overwrites
  // the source atlas while it is being copied.
  function releaseCompositionBuffers() {
    if (preparedAtlas) return;
    if (compositionBuffer) {
      compositionBuffer.width = compositionBuffer.height = 1;
      compositionBuffer = null;
    }
    if (previewBuffer) {
      previewBuffer.width = previewBuffer.height = 1;
      previewBuffer = null;
    }
  }
  function reusableAtlas(preview = false) {
    // Every new composition reuses the pixels, invalidating any earlier
    // pregame result that pointed at this buffer.
    if (!preview) preparedAtlas = null;
    let canvas = preview ? previewBuffer : compositionBuffer;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = original.width;
      canvas.height = original.height;
      if (preview) previewBuffer = canvas;
      else compositionBuffer = canvas;
    }
    return canvas;
  }
  function resetAtlas(canvas, background) {
    const ctx = canvas.getContext('2d');
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 'copy' replaces transparent pixels as well, preventing old masks and
    // art from surviving into the new field's transparent regions.
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(background, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    return ctx;
  }

  // The home team supplies the LEFT slot and the away team the RIGHT slot.
  // Keep source and destination rows aligned for the five team-field variants.
  // Separately copy the REGULAR field artwork to the bowl/championship slot:
  // that slot is located at y=1481 rather than within the five regular rows.
  function overlayEndzone(targetCtx, sourceImage, rect) {
    for (const row of FIELD_ROWS) {
      const y = rect.y + row - FIRST_FIELD_ROW;
      targetCtx.drawImage(
        sourceImage, rect.x, y, rect.w, rect.h,
        rect.x, y, rect.w, rect.h
      );
    }

    // Source: x=52/1153, y=277..445 on the team's normal field.
    // Destination: same x, y=1481..1649 on the neutral championship field.
    targetCtx.drawImage(
      sourceImage, rect.x, rect.y, rect.w, rect.h,
      rect.x, CHAMPIONSHIP_ENDZONE_Y, rect.w, rect.h
    );
  }

  function createNeutralAtlas(background, homeImage, awayImage) {
    const composed = reusableAtlas();
    const ctx = resetAtlas(composed, background);
    if (homeImage) overlayEndzone(ctx, homeImage, LEFT_ENDZONE);
    if (awayImage) overlayEndzone(ctx, awayImage, RIGHT_ENDZONE);
    return composed;
  }

  // Recolor exact magenta with lookup color and exact green with lookup color2.
  // The left half belongs to the
  // home team, the right half to the away team. All other pixels stay clear.
  function createMusicCityAtlas(background, overlayImage, homeUid, awayUid) {
    const composed = reusableAtlas();
    const ctx = resetAtlas(composed, background);

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = overlayImage.naturalWidth;
    maskCanvas.height = overlayImage.naturalHeight;
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    maskCtx.drawImage(overlayImage, 0, 0);
    const pixels = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const home = teamColors(homeUid);
    const away = teamColors(awayUid);
    function rgb(hex) {
      return [parseInt(hex.slice(1, 3), 16),
              parseInt(hex.slice(3, 5), 16),
              parseInt(hex.slice(5, 7), 16)];
    }
    const palettes = [
      { pink: rgb(home.primary), green: rgb(home.secondary) },
      { pink: rgb(away.primary), green: rgb(away.secondary) }
    ];
    const data = pixels.data;
    for (let y = 0; y < maskCanvas.height; y++) {
      for (let x = 0; x < maskCanvas.width; x++) {
        const i = (y * maskCanvas.width + x) * 4;
        if (!data[i + 3]) continue;
        const pink = data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 255;
        const green = data[i] === 0 && data[i + 1] === 255 && data[i + 2] === 0;
        if (!pink && !green) continue;
        const color = palettes[x < maskCanvas.width / 2 ? 0 : 1][pink ? 'pink' : 'green'];
        data[i] = color[0];
        data[i + 1] = color[1];
        data[i + 2] = color[2];
      }
    }
    maskCtx.putImageData(pixels, 0, 0);
    // Keep all atlas field variants coherent, including the separate bowl
    // field at y=1448 whose endzones start at y=1481.
    for (const y of OVERLAY_FIELD_ROWS) ctx.drawImage(maskCanvas, 0, y);
    return composed;
  }

  // New bowl overlays have opaque green #17C823 for HOME and magenta #BA07AA
  // for AWAY. Unlike Music City these are NOT secondary team colors.
  function colorizeBowlMask(image, homeUid, awayUid) {
    const tile = document.createElement('canvas');
    tile.width = image.naturalWidth;
    tile.height = image.naturalHeight;
    const context = tile.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, tile.width, tile.height);
    const home = teamColors(homeUid).primary;
    const away = teamColors(awayUid).primary;
    const rgb = hex => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
    const homeRgb = rgb(home);
    const awayRgb = rgb(away);
    for (let i = 0; i < pixels.data.length; i += 4) {
      if (pixels.data[i + 3] === 0) continue;
      const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2];
      const target = r === 23 && g === 200 && b === 35 ? homeRgb :
        r === 186 && g === 7 && b === 170 ? awayRgb : null;
      if (!target) continue;
      pixels.data[i] = target[0];
      pixels.data[i + 1] = target[1];
      pixels.data[i + 2] = target[2];
      pixels.data[i + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return tile;
  }


  // Shrink long team lettering without discarding whole source columns.
  // High-quality sampling retains thin borders; snap back to the original
  // opaque palette to avoid translucent/blurred intermediate colors.
  const bowlLogoRasterCache = new WeakMap();
  function rasterizeBowlLogo(image, targetLength, targetWidth, direction) {
    const length = Math.max(1, Math.round(targetLength));
    const width = Math.max(1, Math.round(targetWidth));
    const cacheKey = length + ':' + width + ':' + direction;
    let imageCache = bowlLogoRasterCache.get(image);
    if (!imageCache) {
      imageCache = new Map();
      bowlLogoRasterCache.set(image, imageCache);
    }
    if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);

    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = image.naturalWidth;
    sourceCanvas.height = image.naturalHeight;
    const originalCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    originalCtx.imageSmoothingEnabled = false;
    originalCtx.drawImage(image, 0, 0);
    const sourcePixels = originalCtx.getImageData(
      0, 0, sourceCanvas.width, sourceCanvas.height).data;
    const palette = new Map();
    for (let i = 0; i < sourcePixels.length; i += 4) {
      if (sourcePixels[i + 3] < 16) continue;
      const color = (sourcePixels[i] << 16) |
        (sourcePixels[i + 1] << 8) | sourcePixels[i + 2];
      if (!palette.has(color)) palette.set(color, [
        sourcePixels[i], sourcePixels[i + 1], sourcePixels[i + 2]
      ]);
    }
    const colors = [...palette.values()];

    // Resize before rotating. This also keeps the lettering around 40px
    // across the endzone instead of reducing it to a skinny 12-16px strip.
    const reduced = document.createElement('canvas');
    reduced.width = length;
    reduced.height = width;
    const reducedCtx = reduced.getContext('2d', { willReadFrequently: true });
    reducedCtx.imageSmoothingEnabled = true;
    reducedCtx.imageSmoothingQuality = 'high';
    reducedCtx.drawImage(image, 0, 0, length, width);
    const reducedPixels = reducedCtx.getImageData(0, 0, length, width);
    const pixels = reducedPixels.data;
    for (let p = 0; p < pixels.length; p += 4) {
      if (pixels[p + 3] < 24 || colors.length === 0) {
        pixels[p + 3] = 0;
        continue;
      }
      let chosen = colors[0];
      let nearest = Infinity;
      for (const rgb of colors) {
        const dr = pixels[p] - rgb[0];
        const dg = pixels[p + 1] - rgb[1];
        const db = pixels[p + 2] - rgb[2];
        const distance = dr * dr + dg * dg + db * db;
        if (distance < nearest) {
          nearest = distance;
          chosen = rgb;
        }
      }
      pixels[p] = chosen[0];
      pixels[p + 1] = chosen[1];
      pixels[p + 2] = chosen[2];
      pixels[p + 3] = 255;
    }

    // Rotate by addressing pixels directly, not by a fractional canvas
    // transform that can remove another outline column.
    const rotated = document.createElement('canvas');
    rotated.width = width;
    rotated.height = length;
    const rotatedCtx = rotated.getContext('2d', { willReadFrequently: true });
    const rotatedPixels = rotatedCtx.getImageData(0, 0, width, length);
    for (let x = 0; x < length; ++x) {
      for (let y = 0; y < width; ++y) {
        const from = (y * length + x) * 4;
        const rx = direction > 0 ? width - 1 - y : y;
        const ry = direction > 0 ? x : length - 1 - x;
        const to = (ry * width + rx) * 4;
        for (let channel = 0; channel < 4; ++channel) {
          rotatedPixels.data[to + channel] = pixels[from + channel];
        }
      }
    }
    rotatedCtx.putImageData(rotatedPixels, 0, 0);
    imageCache.set(cacheKey, rotated);
    return rotated;
  }

  function stampBowlEndzone(ctx, rect, image, cfpLogo, showCfpLogo, direction) {
    const edge = 3;
    const gap = 4;
    const cfpLength = showCfpLogo && cfpLogo ? CFP_BADGE_LENGTH : 0;
    const teamLength = image ? Math.max(1, rect.h - 2 * edge -
      cfpLength - (cfpLength ? gap : 0)) : 0;
    const total = teamLength + cfpLength + (image && cfpLength ? gap : 0);
    let y = Math.round(rect.y + (rect.h - total) / 2);
    const centerX = rect.x + Math.floor(rect.w / 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    if (image) {
      const logo = rasterizeBowlLogo(image, teamLength,
        Math.min(image.naturalHeight, rect.w - 2 * edge), direction);
      ctx.drawImage(logo, Math.round(centerX - logo.width / 2), y);
      y += teamLength + (cfpLength ? gap : 0);
    }
    if (cfpLength) {
      const badge = rasterizeBowlLogo(cfpLogo, cfpLength,
        Math.min(CFP_BADGE_WIDTH, rect.w - 2 * edge), direction);
      ctx.drawImage(badge, Math.round(centerX - badge.width / 2), y);
    }
    ctx.restore();
  }


  // FBS bowl field atlases now contain the home/away placeholder colors
  // DIRECTLY in their own endzone pixels, so each venue retains its native
  // endzone outline instead of receiving a fixed-size mask.
  // Only visit the six field tile regions; leave unrelated atlas sprites alone.
  function recolorBowlFieldPixels(ctx, homeUid, awayUid, blackEndzones = false) {
    const primaryRgb = hex => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
    // The CFP title uses the SAME exact-mask recolor as other FBS bowls,
    // but maps both team placeholders to black. Preserve the atlas art,
    // markings and venue-specific endzone shapes around those pixels.
    const homeRgb = blackEndzones ? [0, 0, 0] : primaryRgb(teamColors(homeUid).primary);
    const awayRgb = blackEndzones ? [0, 0, 0] : primaryRgb(teamColors(awayUid).primary);
    for (const fieldRow of OVERLAY_FIELD_ROWS) {
      const tile = ctx.getImageData(0, fieldRow, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT);
      const pixels = tile.data;
      let changed = false;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] === 0) continue;
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        const color = r === 23 && g === 200 && b === 35 ? homeRgb :
          r === 186 && g === 7 && b === 170 ? awayRgb : null;
        if (!color) continue;
        pixels[i] = color[0];
        pixels[i + 1] = color[1];
        pixels[i + 2] = color[2];
        changed = true;
      }
      if (changed) ctx.putImageData(tile, 0, fieldRow);
    }
  }


  // The CFP's separate quarterfinal/semifinal artwork is painted into the
  // atlas, not rendered as a screen overlay. Missing optional art does not
  // replace the venue with a fallback or hide the normal team endzones.
  async function loadCfpRoundOverlay(cid) {
    const key = String(cid);
    const names = CFP_QUARTER_FINAL_CIDS.has(key) ?
      [CFP_QUARTER_FINAL_OVERLAY] :
      CFP_SEMIFINAL_CIDS.has(key) ? CFP_SEMIFINAL_OVERLAYS : [];
    for (const name of names) {
      let image;
      try {
        image = await loadBowlOverlay(name);
      } catch (error) {
        continue;
      }
      const tile = image.naturalWidth === FIELD_TILE_WIDTH &&
        image.naturalHeight === FIELD_TILE_HEIGHT;
      const atlas = image.naturalWidth === original.width &&
        image.naturalHeight === original.height;
      if (!tile && !atlas) {
        console.warn('[Field] CFP round overlay ' + name +
          ' must be 1300x237 (field tile) or ' +
          original.width + 'x' + original.height + ' (full atlas)');
        return null;
      }
      return image;
    }
    if (names.length) console.warn('[Field] No CFP round overlay for CID ' + cid +
      '; add html5game/fields/overlays/' + names[0]);
    return null;
  }

  function createBowlAtlas(background, roseImage, roundImage, homeImage,
                           awayImage, cfpImage, homeUid, awayUid, isNationalTitle,
                           showCfpLogo) {
    const composed = reusableAtlas();
    const ctx = resetAtlas(composed, background);
    ctx.imageSmoothingEnabled = false;
    // Recolor only the colored placeholder pixels already in the venue atlas.
    // For CFP title games both placeholders become black, preserving the
    // original endzone geometry instead of painting a rectangular block.
    recolorBowlFieldPixels(ctx, homeUid, awayUid, isNationalTitle);
    const rose = roseImage ? colorizeBowlMask(roseImage, homeUid, awayUid) : null;
    const roundIsAtlas = Boolean(roundImage && roundImage.naturalWidth === original.width &&
      roundImage.naturalHeight === original.height);
    if (roundIsAtlas) ctx.drawImage(roundImage, 0, 0);
    for (const fieldRow of OVERLAY_FIELD_ROWS) {
      if (rose) ctx.drawImage(rose, BOWL_ENDZONE_X_OFFSET, fieldRow);
      if (roundImage && !roundIsAtlas) ctx.drawImage(roundImage, 0, fieldRow);
      for (const [rect, image, direction] of [
        [LEFT_ENDZONE, homeImage, -1], [RIGHT_ENDZONE, awayImage, 1]
      ]) {
        const actual = {
          x: rect.x + BOWL_ENDZONE_X_OFFSET,
          y: rect.y + fieldRow - FIRST_FIELD_ROW,
          w: rect.w, h: rect.h
        };
        stampBowlEndzone(ctx, actual, image, cfpImage, showCfpLogo, direction);
      }
    }
    return composed;
  }

  // Preview the bowl slot (normally not visible during a regular season game)
  // in every regular field slot. Only used by the console testing command.
  function makeBowlPreviewAtlas(source) {
    const preview = reusableAtlas(true);
    const ctx = resetAtlas(preview, source);
    ctx.imageSmoothingEnabled = false;
    for (const row of FIELD_ROWS) {
      ctx.drawImage(source,
        0, CHAMPIONSHIP_FIELD_ROW, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT,
        0, row, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT);
    }
    return preview;
  }

  async function loadMapped(file, key, request) {
    try {
      const img = await fetchAtlas(file);
      if (request !== latestRequest) return null;
      uploadAtlas(img);
      activeKey = key;
      console.log(`[Field] ${key} â†’ ${file}`);
      return true;
    } catch (error) {
      console.error(`[Field] Failed to load ${file}`, error);
      return false;
    }
  }

  async function applyMatch(awayUid, homeUid, context, request) {
    const cid = context?.cid || null;
    const category = context?.category || '';
    const neutral = Boolean(context?.neutral);
    const previewBowl = Boolean(context?.previewBowl);
    const displayAtlas = source => previewBowl ? makeBowlPreviewAtlas(source) : source;

    // Regular-season neutral-site rivalry overrides, regardless of home/away
    // order. A real bowl/championship CID takes priority over rivalry artwork.
    const rivalryPair = [Number(awayUid), Number(homeUid)].sort((a, b) => a - b);
    const possibleRivalryKey = `rivalry:${rivalryPair[0]}:${rivalryPair[1]}`;
    const rivalryKey = !cid && files.has(possibleRivalryKey) ? possibleRivalryKey : null;

    const isFcsStitchedBowl = FCS_STITCHED_BOWLS.has(String(cid));
    const isSeededConferenceTitle = CONFERENCE_LEADER_FIELD_CIDS.has(String(cid));
    const isMacChampionship = String(cid) === MAC_CHAMPIONSHIP_CID;
    const useUnalteredConferenceField = isSeededConferenceTitle || isMacChampionship;
    const isVenueGame = neutral || category === 'cc' || isPostseasonVenue(cid) || Boolean(rivalryKey) ||
      isFcsStitchedBowl || useUnalteredConferenceField;
    const competitionKey = cid && isVenueGame ? `bowl:${cid}` : null;
    const preferredKey = competitionKey || rivalryKey;
    const style = isFcsStitchedBowl ? 1 : preferredKey ? lookupStyle(preferredKey) : 1;
    const specificFile = preferredKey ? files.get(preferredKey) : null;
    // Conference championship teams are not always shown in seed order.
    // Look up the top team from live league standings when available.
    const standingsLeader = isSeededConferenceTitle &&
      typeof window.RBC27ConferenceTitleTopSeedUid === 'function' ?
      window.RBC27ConferenceTitleTopSeedUid(awayUid, homeUid) : null;
    const fieldUid = isSeededConferenceTitle ?
      (standingsLeader != null && files.has(String(standingsLeader)) ?
        String(standingsLeader) : String(homeUid)) : null;
    const backgroundKey = fieldUid ||
      (specificFile ? preferredKey :
        isVenueGame && files.has('neutral') ? 'neutral' : homeUid);
    const signature = [awayUid, homeUid, cid || '', isVenueGame, backgroundKey, style,
      previewBowl ? 'preview' : 'normal'].join('|');
    if (signature === activeKey) return;

    // The uniform screen may already have built the exact venue atlas.
    // One GPU upload replaces three downloads and a CPU recolor/stitch pass.
    if (!previewBowl && preparedAtlas?.signature === signature) {
      try {
        uploadAtlas(preparedAtlas.canvas);
        preparedAtlas = null;
        releaseCompositionBuffers();
        activeKey = signature;
        console.info('[Field] Applied precomposed pregame field for', awayUid, '@', homeUid);
        return;
      } catch (error) {
        console.warn('[Field] Pregame atlas upload deferred; retrying normal path:', error);
      }
    }

    preparedAtlas = null;
    try {
      let background;
      let usedKey = null;
      let usedFile = null;
      // A missing or broken specific venue texture must not break the match.
      // For neutral games, prefer the shared neutral background over the
      // home-team field, so both custom endzones remain at a neutral venue.
      const candidates = [fieldUid, preferredKey, isVenueGame ? 'neutral' : null, homeUid]
        .filter((key, i, list) => key && files.has(key) && list.indexOf(key) === i);
      for (const key of candidates) {
        const file = files.get(key);
        try {
          background = await fetchAtlas(file);
          usedKey = key;
          usedFile = file;
          break;
        } catch (error) {
          console.warn(`[Field] Venue texture ${key} (${file}) unavailable; trying next option.`, error);
        }
      }
      if (!background) {
        background = original;
        usedKey = 'original';
        usedFile = 'original GameMaker atlas';
      }
      if (request !== latestRequest) return;

      if (!isVenueGame) {
        uploadAtlas(displayAtlas(background));
        activeKey = signature;
        console.log(`[Field] Home field ${homeUid} â†’ ${usedFile}`);
        return;
      }

      if (useUnalteredConferenceField) {
        // MAC's built-in endzones and the six top-seed-hosted conference
        // championship fields stay completely untouched: no team endzone
        // sprites, copying, overlays or recoloring.
        uploadAtlas(displayAtlas(background));
        activeKey = signature;
        console.log('[Field] Conference title ' + cid + ': field ' + usedFile +
          (isSeededConferenceTitle ? ' (standings #1 team ' + fieldUid + ')' :
            ' (MAC championship artwork)') + ', no endzone overlays');
        return;
      }

      if (style === 2) {
        // Venue artwork already contains the complete end zones.
        uploadAtlas(displayAtlas(background));
        activeKey = signature;
        console.log(`[Field] Venue ${preferredKey || 'neutral'}: ${usedFile}, style 2 (unmodified endzones)`);
        return;
      }

      if (style === 3) {
        try {
          const overlay = await fetchMusicCityOverlay();
          if (request !== latestRequest) return;
          const composed = createMusicCityAtlas(background, overlay, homeUid, awayUid);
          uploadAtlas(displayAtlas(composed));
          activeKey = signature;
          console.log(`[Field] Venue CID ${cid || 'none'}: ${usedFile}, style 3 (Music City team-color overlay), home ${homeUid}, away ${awayUid}`);
        } catch (error) {
          if (request !== latestRequest) return;
          console.error('[Field] Music City overlay unavailable, showing original venue texture:', error);
          uploadAtlas(displayAtlas(background));
          activeKey = signature;
        }
        return;
      }

      // All FBS bowls use their dedicated 40px artwork, not stitched atlases.
      // CFP NY6 venues show both logos with team-colored endzones; only the
      // CFP national title game uses black endzones.
      // FCS Championship 4000 and Celebration Bowl 4001 both stay on the
      // original stitched-team-atlas system below.
      const bowlNumber = Number(cid);
      const isFbsBowl = cid && ((bowlNumber >= 1000 && bowlNumber < 4000) ||
        (bowlNumber >= 5000 && bowlNumber < 6000));
      if (isFbsBowl && (style === 1 || style === 4)) {
        const nationalTitle = CFP_NATIONAL_TITLES.has(String(cid));
        const isRose = ROSE_BOWL_CIDS.has(String(cid));
        const showCfpLogo = nationalTitle || CFP_NY6_BOWLS.has(String(cid));
        try {
          const [roseImage, roundImage, cfpImage, homeImage, awayImage] = await Promise.all([
            isRose ? loadBowlOverlay(ROSE_BOWL_OVERLAY, 1300, 237) : Promise.resolve(null),
            loadCfpRoundOverlay(cid),
            showCfpLogo ? loadBowlOverlay(CFP_LOGO_OVERLAY, 30, 40) : Promise.resolve(null),
            fetchTeamBowlEndzone(homeUid, 'home'),
            fetchTeamBowlEndzone(awayUid, 'away')
          ]);
          if (request !== latestRequest) return;
          const composed = createBowlAtlas(background, roseImage, roundImage, homeImage,
            awayImage, cfpImage, homeUid, awayUid, nationalTitle, showCfpLogo);
          uploadAtlas(displayAtlas(composed));
          activeKey = signature;
          console.log('[Field] FBS bowl CID ' + cid + ': ' + usedFile +
            ', team endzone assets, ' + (nationalTitle ? 'black CFP national title' :
              isRose ? 'Rose Bowl sideline overlay and field recolor' : 'field texture recolored directly') +
            (roundImage ? ', CFP round overlay baked in' : ''));
        } catch (error) {
          if (request !== latestRequest) return;
          console.error('[Field] FBS bowl artwork unavailable; showing venue background:', error);
          uploadAtlas(displayAtlas(background));
          activeKey = signature;
        }
        return;
      }

      // FCS championship / Celebration Bowl and other neutral-site games
      // retain the original copy-from-team-field compositor.
      const loadEndzone = async (uid, role) => {
        const teamFile = files.get(uid);
        if (!teamFile) {
          console.warn(`[Field] No ${role} team texture for UID ${uid}; leaving base endzone.`);
          return null;
        }
        try {
          return await fetchAtlas(teamFile);
        } catch (error) {
          console.warn(`[Field] ${role} endzone unavailable for UID ${uid}:`, error);
          return null;
        }
      };
      const [homeImage, awayImage] = await Promise.all([
        loadEndzone(homeUid, 'home'), loadEndzone(awayUid, 'away')
      ]);
      if (request !== latestRequest) return;

      const composed = createNeutralAtlas(background, homeImage, awayImage);
      uploadAtlas(displayAtlas(composed));
      activeKey = signature;
      console.log(`[Field] Neutral CID ${cid || 'none'}: ${usedKey} (${usedFile}), ` +
        `home endzone UID ${homeUid} (${homeImage ? files.get(homeUid) : 'unavailable'}), ` +
        `away endzone UID ${awayUid} (${awayImage ? files.get(awayUid) : 'unavailable'}), ` +
        `style ${style}, championship endzones at y=${CHAMPIONSHIP_ENDZONE_Y}`);
    } catch (error) {
      if (request !== latestRequest) return;
      console.error('[Field] Match atlas failed; scheduling recovery.', error);
      activeKey = null;
      // Preserve the intended field if WebGL temporarily disappears or an
      // asset upload is interrupted. A newer matchup cancels this retry.
      if (lastMatch) {
        const current = lastMatch;
        current.retries++;
        // Do not give up after three failures: slow devices can temporarily
        // lose their WebGL atlas during scene transitions. Only the latest
        // matchup may retry, and back off to avoid hammering bad assets.
        const retryDelay = Math.min(15000, 1200 * Math.min(current.retries, 10));
        setTimeout(() => {
          if (request !== latestRequest || lastMatch !== current) return;
          const next = ++latestRequest;
          void applyMatch(current.away,current.home,current.context,next);
        }, retryDelay);
      }
    } finally {
      // GPU upload copies the pixels synchronously; no full-size scratch
      // canvases need to survive the match. Never clear a newer prewarm.
      if (request === latestRequest) releaseCompositionBuffers();
    }
  }

  // Process messages captured before GameMaker finished initializing.
  handleConsoleMessage = function (args) {
    const message = args.filter(arg => typeof arg === 'string').join(' ');
    const matchContext = message.match(/\[Field\] Match CID:\s*(\d+|none);\s*Neutral:\s*(true|false);\s*Category:\s*([^\s;]*)/i);
    if (matchContext) {
      pendingContext = {
        cid: matchContext[1].toLowerCase() === 'none' ? null : matchContext[1],
        neutral: matchContext[2].toLowerCase() === 'true',
        category: matchContext[3].toLowerCase()
      };
      return;
    }
    const oldBowl = message.match(/\[Field\] Bowl CID:\s*(\d+|none)\b/i);
    if (oldBowl) {
      if (!pendingContext) pendingContext = {
        cid: oldBowl[1].toLowerCase() === 'none' ? null : oldBowl[1],
        neutral: oldBowl[1].toLowerCase() !== 'none',
        category: 'b'
      };
      return;
    }
    const match = message.match(/Team\s+(\d+)\s*@\s*Team\s+(\d+)/i);
    if (!match) return;
    const context = pendingContext;
    pendingContext = null;
    lastMatch = {away:match[1],home:match[2],context:context,retries:0};
    const request = ++latestRequest;
    void applyMatch(match[1], match[2], context, request);
  };
  for (const args of startupConsoleMessages) handleConsoleMessage(args);
  startupConsoleMessages.length = 0;

  // In any live regular-season game, force a bowl preview in the visible
  // field sprite without advancing the schedule or changing game state.
  // Example: await window.forceBowlField(1000, 141, 142)
  // Arguments are bowl CID, away team UID, home team UID.
  bootstrap.impl = async (cid, awayUid, homeUid) => {
    const id = String(cid ?? '').trim();
    const away = String(awayUid ?? '').trim();
    const home = String(homeUid ?? '').trim();
    if (!/^\d+$/.test(id) || !rows.has('bowl:' + id) ||
        !/^\d+$/.test(away) || !/^\d+$/.test(home) ||
        !rows.has(away) || !rows.has(home)) {
      console.error('[Field] Invalid bowl/team IDs; example: forceBowlField(1000, 141, 142)');
      return false;
    }
    pendingContext = null;
    const context = { cid: id, neutral: true, category: 'b', previewBowl: true };
    lastMatch = {away:away,home:home,context:context,retries:0};
    const request = ++latestRequest;
    await applyMatch(away, home,context,request);
    const success = request === latestRequest && Boolean(activeKey?.endsWith('|preview'));
    if (success) console.info('[Field] Bowl preview active for CID ' + id +
      '. Restore with restoreOriginalFieldAtlas().');
    return success;
  };

  window.restoreOriginalFieldAtlas = () => {
    ++latestRequest;
    pendingContext = null;
    lastMatch = null;
    activeKey = null;
    preparedAtlas = null;
    lastPregameSignature = '';
    releaseCompositionBuffers();
    cachedImages.clear();
    bowlImages.clear();
    uploadAtlas(original);
    console.log('[Field] Original atlas restored');
  };

  // A context restoration or runner atlas recreation invalidates earlier
  // pixel uploads. Check sparsely (not each frame) and reapply only on change.
  setInterval(() => {
    if (!lastMatch) return;
    const oldTexture = texture, oldGl = gl;
    if (!refreshGpuAtlas()) return;
    if (texture !== oldTexture || gl !== oldGl) {
      const current = lastMatch;
      current.retries = 0;
      activeKey = null;
      const request = ++latestRequest;
      void applyMatch(current.away,current.home,current.context,request);
    }
  }, 2000);

  bootstrap.phase = 'ready';
  bootstrap.resolve(true);
  console.log(`[Field] Watching matchup messages; ${files.size} file mappings loaded.`);
})().catch(error => {
  const state = window.__RBCFieldBootstrap;
  if (state) {
    state.phase = 'error';
    state.error = error instanceof Error ? error.message : String(error);
    state.resolve(false);
  }
  // A failed initialization must not permanently block a corrected reload.
  window.__RBCFieldSwitcherLoaded = false;
  console.error('[Field] Field switcher initialization failed:', error);
});

