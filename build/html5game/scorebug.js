
/*
 * Retro Bowl College - CW + ABC + ESPN + FOX + CBS + NBC scorebugs (live game state, records, animations)
 * Put this file at /html5game/scorebug.js and load it after RetroBowl.js.
 *
 * Required assets for CW at /html5game/cw/
 *   overlay.png   (or Overlay.png / cw_overlay.png)
 *   colors.png    (or Colors.png / cw_colors.png)
 *   backing.png   (or Backing.png / cw_backing.png)
 *
 * ABC assets at /html5game/abc/: backing.png, colors.png, overlay.png, awayarrow.png, homearrow.png
 * FOX assets at /html5game/fox/: backing.png, colors.png, overlay.png, awaytimeout.png, hometimeout.png
 * CBS assets at /html5game/cbs/: backing.png, colors.png, overlay.png, cbs.png
 * NBC assets at /html5game/nbc/: backing.png, colors.png, overlay.png,
 *   awayarrow.png, homearrow.png, ticker.png, tickeroverlay.png
 * Other required assets remain the same:
 *   /html5game/PixelPurl.ttf
 *   /html5game/ByteBounce.ttf
 *   /html5game/v2/lookup.csv
 *   /html5game/logos/
 */
(() => {
  'use strict';
  const SCOREBUG_BUILD = 'rbc27-d2-espn-records-logos-20261111';
  if (window.RBCScorebug?.destroy) window.RBCScorebug.destroy();
  // A stale scorebug.js instance (or a second loader) can otherwise leave
  // the previous canvas visible even when force('espn') selects ESPN.
  document.querySelectorAll('canvas#rbc-scorebug').forEach(canvas => canvas.remove());

  const ROOT = new URL('./', document.currentScript.src).href;
  const CW_ROOT = ROOT + 'cw/';
  const ABC_ROOT = ROOT + 'abc/';
  const ESPN_ROOT = ROOT + 'espn/';
  const FOX_ROOT = ROOT + 'fox/';
  const CBS_ROOT = ROOT + 'cbs/';
  const NBC_ROOT = ROOT + 'nbc/';
  const W = 640;
  const H = 56; // CW logical height.
  const CW_W = 640;
  const CW_H = 56;
  const CW_DISPLAY_SCALE = 1.5;
  const RENDER_W = Math.round(CW_W * CW_DISPLAY_SCALE);
  const RENDER_H = Math.round(CW_H * CW_DISPLAY_SCALE);

  const ABC_W = 640;
  const ABC_H = 77;
  const ABC_SCALE = RENDER_H / ABC_H; // same displayed height as CW, proportional width
  const ABC_RENDER_W = Math.round(ABC_W * ABC_SCALE);

  const ESPN_W = 638;
  const ESPN_H = 72;
  const ESPN_SCALE = RENDER_H / ESPN_H; // same displayed height as CW, proportional width
  const ESPN_RENDER_W = Math.round(ESPN_W * ESPN_SCALE);

  // FOX's 528x115 PNGs have a 68px-tall colored main strip. The bottom
  // 47px contain the separate quarter/clock/down panel. The angled logos,
  // nicknames and rankings can extend outside the 528px main strip.
  const FOX_W = 528;
  const FOX_H = 115;
  const FOX_MAIN_H = 68;
  const FOX_CANVAS_W = 840;  // room for logos and labels outside the scorebug
  const FOX_CANVAS_H = 195;  // room above the colored strip for rotated logos
  const FOX_X = Math.round((FOX_CANVAS_W - FOX_W) / 2);
  // The shortened FOX backing now ends at source y=98 instead of y=114.
  // Shift the complete FOX artwork down 16px within its existing canvas,
  // keeping the footer flush with the bottom of the gameplay viewport.
  const FOX_BACKING_TRIM = 16;
  const FOX_Y = FOX_CANVAS_H - FOX_H + FOX_BACKING_TRIM;
  const FOX_SCALE = RENDER_H / FOX_MAIN_H; // 68px colored strip -> 84px like CW
  const FOX_RENDER_W = Math.round(FOX_CANVAS_W * FOX_SCALE);
  const FOX_RENDER_H = Math.round(FOX_CANVAS_H * FOX_SCALE);
  const FOX_MAIN_RENDER_W = Math.round(FOX_W * FOX_SCALE);

  // Match CW's 84px displayed height without distorting CBS's 395x50 art.
  const CBS_W = 395;
  const CBS_H = 50;
  const CBS_SCALE = RENDER_H / CBS_H;
  const CBS_RENDER_W = Math.round(CBS_W * CBS_SCALE);

  // NBC artwork is 638x59, so use CW's displayed 84px height without distortion.
  const NBC_W = 638;
  const NBC_H = 59;
  const NBC_SCALE = RENDER_H / NBC_H;
  const NBC_RENDER_W = Math.round(NBC_W * NBC_SCALE);
  const NBC_TICKER_W = 276;
  const NBC_TICKER_H = 11;
  // Reserve a 9-source-pixel gutter above NBC without changing its 84px bar.
  // The ticker file is 11px high, but rows 9-10 are nearly transparent;
  // its solid body occupies rows 0-8. Align row 8 with the main bar's first
  // colored row (y=1) to prevent a hairline gap at the shared NBC scale.
  const NBC_TICKER_ABOVE = NBC_TICKER_H - 2;
  const NBC_TICKER_Y = 1 - 8; // -7: same NBC_SCALE as every other NBC asset
  const NBC_CANVAS_H = RENDER_H + Math.ceil(NBC_TICKER_ABOVE * NBC_SCALE);
  const NBC_TICKER_UP_MS = 190;
  const NBC_TICKER_DOWN_MS = 145;
  const NBC_TICKER_SWITCH_MS = 55;


  const CW_LOGO_EDGES = [76, 565]; // White backing starts at x=76; last logo starts x=565.

  const TOUCH_MOBILE = /Android|iPhone|iPad|iPod|Mobile|; wv\\b/i.test(
    typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  // Gameplay draws its own frame; scorebug animation is entirely time-based.
  // On phones 30 overlay redraws/sec are enough for the rolling text/ticker
  // without competing with GameMaker's 60/sec render for the same CPU/GPU.
  const SCOREBUG_ANIMATION_MS = TOUCH_MOBILE ? 1000 / 30 : 0;
  const UPDATE_MS = TOUCH_MOBILE ? 160 : 100;
  // GameMaker renders WebGL separately from this Canvas 2D overlay on all platforms.
  // Skip repaints when displayed data has not changed, including Windows wrappers.
  const SKIP_UNCHANGED_FRAMES = true; // Desktop wrappers benefit from skipping unchanged 2D frames too.
  const SCORE_STEP_MS = 145; // CW only: leave its existing roll speed untouched.
  const ABC_SCORE_STEP_MS = SCORE_STEP_MS; // Restore the original 145 ms per point.

  const LAYOUT = {
    awayLogo: [0, 76],
    // Names are centered over the white sections (between logos and scores).
    awayName: [80, 200],
    // Scores stay clear of the central CW panel, with room for two digits.
    awayScore: [196, 274],
    centerQuarter: [268, 326],
    centerClock: [322, 378],
    homeScore: [366, 444],
    homeRank: [438, 476],
    homeName: [438, 562],
    homeLogo: [563, 640],
    awayPoss: [88, 200, 33, 50],
    homePoss: [440, 552, 33, 50],
    // Three small side-by-side timeout bars directly below each name.
    awayTO: [94, 190, 25, 30],
    homeTO: [444, 540, 25, 30],
  };

  const ABC_LAYOUT = {
    awayLogo: [7, 68], homeLogo: [573, 636],
    awayTitle: [10, 193], homeTitle: [450, 633],
    // Exactly 10 original-art pixels inward from v2: away +10, home -10.
    // Away center: 207 -> 217; home center: 433 -> 423.
    awayScore: [178, 256], homeScore: [384, 462],
    awayRecord: [76, 147], homeRecord: [495, 567],
    awayTimeouts: [154, 173], homeTimeouts: [466, 485],
    center: [269, 374]
  };

  const ESPN_LAYOUT = {
    awayLogo: [8, 76], homeLogo: [562, 630],
    awayTitle: [10, 162], homeTitle: [476, 628],
    awayRecord: [80, 126], homeRecord: [512, 558],
    // The scores and timeouts share their centers; shift both 6 source px inward.
    awayScore: [152, 216], homeScore: [422, 486],
    awayTimeouts: [152, 216], homeTimeouts: [422, 486],
    centerTop: [252, 386],
    centerMid: [262, 378],
    centerBottom: [266, 376],
    logo: [286, 352]
  };

  // All numbers below are SOURCE PNG coordinates; the FOX scale applies
  // uniformly to every piece of the artwork. Adjust here to fine-tune FOX.
  const FOX_LAYOUT = {
    awayName: [FOX_X + 83, FOX_X + 211],
    homeName: [FOX_X + 317, FOX_X + 445],
    awayRecord: [FOX_X + 92, FOX_X + 209],
    homeRecord: [FOX_X + 319, FOX_X + 436],
    // Scores are ABOVE the arrows at x=216..253 / 275..310 of the PNG.
    awayScore: [FOX_X + 207, FOX_X + 255],
    homeScore: [FOX_X + 273, FOX_X + 321],
    awayTimeouts: [FOX_X + 125, FOX_X + 198],
    homeTimeouts: [FOX_X + 330, FOX_X + 403],
    footerQuarter: [FOX_X + 122, FOX_X + 201],
    footerClock: [FOX_X + 205, FOX_X + 298],
    footerDown: [FOX_X + 307, FOX_X + 414],
    awayLogo: {x: FOX_X - 18, y: FOX_Y + 30, angle: -18},
    homeLogo: {x: FOX_X + FOX_W + 18, y: FOX_Y + 40, angle: 18}
  };

  // CBS source artwork coordinates. Keep all layout changes here.
  const CBS_LAYOUT = {
    awayName: [5, 85], homeName: [310, 390],
    awayScore: [76, 115], homeScore: [272, 311],
    awayLogo: [1, 48], homeLogo: [347, 394],
    awayRecord: [28, 62], homeRecord: [333, 363],
    awayTimeouts: [65, 125], homeTimeouts: [267, 327],
    down: [141, 254], quarter: [141, 192], clock: [204, 254]
  };

  const NBC_LAYOUT = {
    awayLogo: [5, 54], homeLogo: [581, 636],
    awayTitle: [57, 199], homeTitle: [439, 579],
    awayScore: [205, 273], homeScore: [365, 433],
    awayRecord: [74, 192], homeRecord: [442, 561],
    awayTimeouts: [108, 192], homeTimeouts: [447, 531],
    clock: [281, 358], quarter: [281, 358],
    tickerText: [15, 261]
  };

  const TYPE = {
    name: 26,
    rank: 17,
    score: 76,
    quarter: 20,
    clock: 20,
    down: 21,
  };

  const state = {
    stopped: false,
    lastFrameKey: null,
    timer: null,
    root: null,
    element: null,
    ctx: null,
    rows: new Map(),
    logos: [null, null],
    ranks: [null, null],
    fontsReady: false,
    matchup: '',
    current: null,
    scoreMatchup: '',
    previousScores: [null, null],
    scoreRolls: [null, null],
    animationFrame: null,
    lastAnimationPaint: -Infinity,
    debug: false,
    forcedScorebug: '',
    fixtureRecords: null,
    masterTeams: null,
    masterTeamsSource: null,
    recordDiagnostics: [null, null],
    cw: {
      loaded: false,
      backing: null,
      colorsTemplate: null,
      overlayMultiply: null,
      overlayNormal: null,
      tinted: null,
      tintKey: '',
      lastAssetNames: {}
    },
    abc: {
      loaded: false,
      backing: null, colorsTemplate: null, overlayMultiply: null,
      awayArrow: null, homeArrow: null,
      tinted: null, tintKey: '', lastAssetNames: {}
    },
    espn: {
      loaded: false,
      backing: null, colorsTemplate: null, overlayMultiply: null,
      awayArrow: null, homeArrow: null,
      awayColorTemplate: null, homeColorTemplate: null,
      awayOverlay: null, homeOverlay: null,
      logo: null,
      tinted: null, tintKey: '',
      awayTinted: null, awayTintKey: '',
      homeTinted: null, homeTintKey: '',
      visualPossession: null, fadeFrom: 0, fadeTo: 0, fadeStart: 0, fadeMs: 180,
      lastAssetNames: {}, loadError: '', fadeActive: false
    },
    fox: {
      loaded: false,
      loadError: '',
      backing: null,
      colorsTemplate: null,
      overlayMultiply: null,
      awayDecor: null,
      homeDecor: null,
      tinted: null,
      tintKey: '',
      lastAssetNames: {},
      labelCache: new Map()
    },
    cbs: {
      loaded: false, loadError: '',
      backing: null, colorsTemplate: null, overlayMultiply: null, logo: null,
      tinted: null, tintKey: '', lastAssetNames: {}, recoloredCounts: [0,0,0]
    }    ,
    nbc: {
      loaded: false, loadError: '',
      backing: null, colorsTemplate: null, overlayMultiply: null,
      awayArrowTemplate: null, homeArrowTemplate: null,
      tickerTemplate: null, tickerOverlay: null,
      tinted: null, tintKey: '',
      tickerTint: null, tickerTintKey: '',
      arrowTints: [null, null], arrowTintKeys: ['', ''],
      ticker: {phase: 'hidden', side: null, start: 0, offset: NBC_TICKER_H, active: false},
      lastAssetNames: {}, recoloredCounts: [0, 0]
    }
  };

  function log(...args) { if (state.debug) console.log('[Scorebug]', ...args); }
  function warn(...args) { console.warn('[Scorebug]', ...args); }
  function str(value) { return String(value == null ? '' : value).trim(); }
  function numeric(value, fallback = NaN) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  function rgb(hex) {
    const match = /^#?([0-9a-f]{6})$/i.exec(str(hex));
    if (!match) return null;
    const n = parseInt(match[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function hex(channels) {
    return '#' + channels.map(v => Math.max(0, Math.min(255, Math.round(v)))
      .toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  function gameColor(value) {
    const text = str(value);
    if (!text) return null;
    if (text.startsWith('#')) return rgb(text);
    const match = /^\$?([0-9a-f]{6})$/i.exec(text);
    if (match) {
      const n = parseInt(match[1], 16);
      return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
    }
    if (/^0x[0-9a-f]{1,6}$/i.test(text) || /^\d+$/.test(text)) {
      const n = Number(text);
      if (Number.isInteger(n) && n >= 0 && n <= 0xFFFFFF)
        return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
    }
    return null;
  }
  function lookupColor(text) { return rgb(str(text)); }

  function splitDelimited(line, delimiter) {
    const cells = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (char === delimiter && !quoted) {
        cells.push(value); value = '';
      } else value += char;
    }
    cells.push(value);
    return cells;
  }

  function mapGet(map, key) {
    try {
      if (typeof ds_map_find_value === 'function') {
        const value = ds_map_find_value(map, key);
        if (value !== undefined && value !== null) return value;
      }
      if (map instanceof Map) return map.get(key);
      if (map && Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    } catch (err) { log('map read issue:', key, err); }
    return undefined;
  }

  function instance(id) {
    if (typeof GetWithArray !== 'function' || typeof YYASSET_REF !== 'function') return null;
    try {
      const group = GetWithArray(YYASSET_REF(id));
      if (!group) return null;
      if (Array.isArray(group)) return group.find(x => x && typeof x === 'object') || null;
      return Object.values(group).find(x => x && typeof x === 'object') || null;
    } catch (err) {
      log('GameMaker instance lookup issue:', err);
      return null;
    }
  }

  function simpleModeSelected() {
    // H2H always uses the same full broadcast scorebug as the host.
    if(window.RBC27H2HGameplay?.active)return false;
    const manager = instance(0x00000062);
    if (manager && manager.gmlmap_options !== undefined && manager.gmlmap_options !== null && manager.gmlmap_options !== -1) {
      const option = mapGet(manager.gmlmap_options, 'op_scorebug');
      if (option !== undefined && option !== null) return numeric(option, 1) === 0;
    }
    return false;
  }

  function pickCanvas() {
    const candidates = [...document.querySelectorAll('canvas')];
    return candidates.find(c => c.id === 'canvas') ||
      candidates.find(c => c.width > 400 && c.height > 200) || candidates[0] || null;
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function imageToCanvas(img) {
    const canvas = makeCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return canvas;
  }

  function imageToSizedCanvas(img, width, height) {
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  }

  async function loadLookup() {
    try {
      const res = await fetch(ROOT + 'v2/lookup.csv', { cache: 'no-cache' });
      if (!res.ok) throw Error('HTTP ' + res.status);
      const lines = (await res.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter(x => x.trim());
      if (!lines.length) return;
      const header = lines.shift();
      const delimiter = header.includes('\t') ? '\t' : ',';
      const cols = splitDelimited(header, delimiter).map(x => x.trim().toLowerCase());
      if (!cols.includes('uid')) throw Error('lookup.csv must contain a uid column');
      state.rows.clear();
      for (const line of lines) {
        const cells = splitDelimited(line, delimiter);
        const row = {};
        cols.forEach((key, i) => { row[key] = str(cells[i]); });
        if (row.uid) state.rows.set(row.uid, row);
      }
      log('Loaded', state.rows.size, 'team rows.');
      state.matchup = '';
      tick();
    } catch (err) { warn('Cannot read lookup.csv:', err); }
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load failed: ' + url));
      img.src = url;
    });
  }

  async function loadImageCandidates(candidates, roleLabel) {
    for (const file of candidates) {
      try {
        const img = await loadImage(file);
        return { img, file };
      } catch (_) {}
    }
    throw new Error('Missing ' + roleLabel + ' asset. Tried: ' + candidates.join(', '));
  }

  function splitOverlayCanvases(img, coloredMask) {
    const base = imageToCanvas(img);
    const ctx = base.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, base.width, base.height);
    const src = image.data;
    // overlay.png has white, opaque pixels even outside the NEW rounded logo
    // panels. Under multiply those pixels still become white because the
    // destination is transparent. Clip both ends to the *actual alpha* of
    // colors.png, leaving the central backing/CW logo completely untouched.
    const coloredCtx = coloredMask.getContext('2d', { willReadFrequently: true });
    const coloredAlpha = coloredCtx.getImageData(0, 0, coloredMask.width, coloredMask.height).data;
    const mult = makeCanvas(base.width, base.height);
    const multCtx = mult.getContext('2d', { willReadFrequently: true });
    const normal = makeCanvas(base.width, base.height);
    const normalCtx = normal.getContext('2d', { willReadFrequently: true });
    const multImg = multCtx.createImageData(base.width, base.height);
    const normalImg = normalCtx.createImageData(base.width, base.height);
    for (let i = 0; i < src.length; i += 4) {
      const pixelX = (i / 4) % base.width;
      const isLogoPanel = pixelX < CW_LOGO_EDGES[0] || pixelX >= CW_LOGO_EDGES[1];
      // Keep every clipped / transparent pixel transparent across all layers.
      // Never use a rectangle crop: the mask also contains rounded corners.
      if (isLogoPanel && !coloredAlpha[i + 3]) continue;
      const r = src[i], g = src[i+1], b = src[i+2], a = src[i+3];
      if (!a) continue;
      const isOrange = r > 180 && g > 40 && b < 90 && g < 170;
      const target = isOrange ? normalImg.data : multImg.data;
      target[i] = r; target[i+1] = g; target[i+2] = b; target[i+3] = a;
    }
    multCtx.putImageData(multImg, 0, 0);
    normalCtx.putImageData(normalImg, 0, 0);
    return { multiply: mult, normal };
  }

  async function loadFonts() {
    if (!window.FontFace) return;
    try {
      const fontSpecs = [
        ['RBCPixelPurl', 'PixelPurl.ttf'],
        ['RBCBounce', 'ByteBounce.ttf'],
        ['RBCRasterForge', 'RasterForge.ttf'],
        ['RBCSelika', 'CsSelikaPixelRegularDemo-xRAmq.otf']
      ];
      const results = await Promise.allSettled(fontSpecs.map(([family, filename]) => {
        const face = new FontFace(family, `url("${ROOT}${filename}")`);
        return face.load();
      }));
      results.forEach((result, i) => {
        if (result.status === 'fulfilled') document.fonts.add(result.value);
        else warn('Failed loading', fontSpecs[i][1]);
      });
      state.fontsReady = true;
      state.fox.labelCache.clear();
      draw();
    } catch (err) { warn('Font load problem:', err); }
  }

  async function loadCWAssets() {
    try {
      const overlay = await loadImageCandidates([
        CW_ROOT + 'overlay.png?v=cw5', CW_ROOT + 'Overlay.png?v=cw5', CW_ROOT + 'cw_overlay.png?v=cw5', CW_ROOT + 'CW_overlay.png?v=cw5'
      ], 'cw overlay');
      const colors = await loadImageCandidates([
        CW_ROOT + 'colors.png?v=cw5', CW_ROOT + 'Colors.png?v=cw5', CW_ROOT + 'cw_colors.png?v=cw5', CW_ROOT + 'CW_colors.png?v=cw5', CW_ROOT + 'color.png?v=cw5'
      ], 'cw colors');
      const backing = await loadImageCandidates([
        CW_ROOT + 'backing.png', CW_ROOT + 'Backing.png', CW_ROOT + 'cw_backing.png', CW_ROOT + 'CW_backing.png', CW_ROOT + 'background.png'
      ], 'cw backing');

      state.cw.backing = imageToCanvas(backing.img);
      state.cw.colorsTemplate = imageToCanvas(colors.img);
      const split = splitOverlayCanvases(overlay.img, state.cw.colorsTemplate);
      state.cw.overlayMultiply = split.multiply;
      state.cw.overlayNormal = split.normal;
      state.cw.loaded = true;
      state.cw.lastAssetNames = { overlay: overlay.file, colors: colors.file, backing: backing.file };
      log('CW assets loaded:', state.cw.lastAssetNames);
      draw();
    } catch (err) {
      warn('CW asset load problem:', err);
    }
  }

  // ABC has its own 640x77 art stack. Mask side shading by the actual
  // color layer's alpha so rounded corners remain transparent. The center
  // shading still applies above the dark backing. Arrows are drawn last.
  function maskABCOverlay(img, colorsCanvas) {
    const overlayCanvas = imageToCanvas(img);
    const ctx = overlayCanvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, overlayCanvas.width, overlayCanvas.height);
    const colorData = colorsCanvas.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, colorsCanvas.width, colorsCanvas.height).data;
    for (let y = 0; y < ABC_H; y++) {
      for (let x = 0; x < ESPN_W; x++) {
        const i = (y * ESPN_W + x) * 4;
        if ((x < 260 || x >= 380) && colorData[i + 3] === 0) {
          image.data[i + 3] = 0;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
    return overlayCanvas;
  }

  async function loadABCAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([ABC_ROOT + 'backing.png', ABC_ROOT + 'Backing.png'], 'ABC backing'),
        loadImageCandidates([ABC_ROOT + 'colors.png', ABC_ROOT + 'Colors.png'], 'ABC colors'),
        loadImageCandidates([ABC_ROOT + 'overlay.png', ABC_ROOT + 'Overlay.png'], 'ABC overlay'),
        loadImageCandidates([ABC_ROOT + 'awayarrow.png', ABC_ROOT + 'AwayArrow.png'], 'ABC awayarrow'),
        loadImageCandidates([ABC_ROOT + 'homearrow.png', ABC_ROOT + 'HomeArrow.png'], 'ABC homearrow')
      ]);
      for (const f of files) {
        if (f.img.naturalWidth !== ABC_W || f.img.naturalHeight !== ABC_H) {
          throw Error(`${f.file} must be ${ABC_W}x${ABC_H}; got ${f.img.naturalWidth}x${f.img.naturalHeight}`);
        }
      }
      const abc = state.abc;
      abc.backing = imageToCanvas(files[0].img);
      abc.colorsTemplate = imageToCanvas(files[1].img);
      abc.overlayMultiply = maskABCOverlay(files[2].img, abc.colorsTemplate);
      abc.awayArrow = imageToCanvas(files[3].img);
      abc.homeArrow = imageToCanvas(files[4].img);
      abc.loaded = true;
      abc.lastAssetNames = {
        backing: files[0].file, colors: files[1].file,
        overlay: files[2].file, awayArrow: files[3].file, homeArrow: files[4].file
      };
      log('ABC assets loaded:', abc.lastAssetNames);
      tick();
    } catch (err) { warn('ABC asset load problem:', err); }
  }



  function maskESPNOverlay(img, colorsCanvas) {
    const overlayCanvas = imageToSizedCanvas(img, ESPN_W, ESPN_H);
    const ctx = overlayCanvas.getContext('2d', { willReadFrequently: true });
    const image = ctx.getImageData(0, 0, ESPN_W, ESPN_H);
    const colorData = colorsCanvas.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H).data;
    for (let y = 0; y < ESPN_H; y++) {
      for (let x = 0; x < ESPN_W; x++) {
        const i = (y * ESPN_W + x) * 4;
        if ((x < 250 || x >= 390) && colorData[i + 3] === 0) image.data[i + 3] = 0;
      }
    }
    ctx.putImageData(image, 0, 0);
    return overlayCanvas;
  }

  function tintSingleTemplate(templateCanvas, teamHex, expect) {
    if (!templateCanvas) return null;
    const image = templateCanvas.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H);
    const team = rgb(teamHex) || [255,255,255];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const matches = !expect || (data[i] === expect[0] && data[i+1] === expect[1] && data[i+2] === expect[2]);
      if (matches) {
        data[i] = team[0]; data[i+1] = team[1]; data[i+2] = team[2];
      }
    }
    const out = makeCanvas(ESPN_W, ESPN_H);
    out.getContext('2d').putImageData(image, 0, 0);
    return out;
  }

  async function loadESPNAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([ESPN_ROOT + 'backing.png', ESPN_ROOT + 'Backing.png'], 'ESPN backing'),
        loadImageCandidates([ESPN_ROOT + 'colors.png', ESPN_ROOT + 'color.png', ESPN_ROOT + 'Colors.png', ESPN_ROOT + 'Color.png'], 'ESPN colors'),
        loadImageCandidates([ESPN_ROOT + 'overlay.png', ESPN_ROOT + 'Overlay.png'], 'ESPN overlay'),
        loadImageCandidates([ESPN_ROOT + 'awayarrow.png', ESPN_ROOT + 'AwayArrow.png'], 'ESPN awayarrow'),
        loadImageCandidates([ESPN_ROOT + 'homearrow.png', ESPN_ROOT + 'HomeArrow.png'], 'ESPN homearrow'),
        loadImageCandidates([ESPN_ROOT + 'awaycolor.png', ESPN_ROOT + 'AwayColor.png'], 'ESPN awaycolor'),
        loadImageCandidates([ESPN_ROOT + 'homecolor.png', ESPN_ROOT + 'HomeColor.png'], 'ESPN homecolor'),
        loadImageCandidates([ESPN_ROOT + 'awayoverlay.png', ESPN_ROOT + 'AwayOverlay.png'], 'ESPN awayoverlay'),
        loadImageCandidates([ESPN_ROOT + 'homeoverlay.png', ESPN_ROOT + 'HomeOverlay.png'], 'ESPN homeoverlay'),
        loadImageCandidates([ESPN_ROOT + 'espn.png', ESPN_ROOT + 'ESPN.png'], 'ESPN logo')
      ]);
      const espn = state.espn;
      espn.backing = imageToSizedCanvas(files[0].img, ESPN_W, ESPN_H);
      espn.colorsTemplate = imageToSizedCanvas(files[1].img, ESPN_W, ESPN_H);
      espn.overlayMultiply = maskESPNOverlay(files[2].img, espn.colorsTemplate);
      espn.awayArrow = imageToSizedCanvas(files[3].img, ESPN_W, ESPN_H);
      espn.homeArrow = imageToSizedCanvas(files[4].img, ESPN_W, ESPN_H);
      espn.awayColorTemplate = imageToSizedCanvas(files[5].img, ESPN_W, ESPN_H);
      espn.homeColorTemplate = imageToSizedCanvas(files[6].img, ESPN_W, ESPN_H);
      espn.awayOverlay = imageToSizedCanvas(files[7].img, ESPN_W, ESPN_H);
      espn.homeOverlay = imageToSizedCanvas(files[8].img, ESPN_W, ESPN_H);
      espn.logo = imageToSizedCanvas(files[9].img, ESPN_W, ESPN_H);
      espn.loaded = true;
      espn.loadError = '';
      espn.lastAssetNames = {
        backing: files[0].file, colors: files[1].file, overlay: files[2].file,
        awayArrow: files[3].file, homeArrow: files[4].file,
        awayColor: files[5].file, homeColor: files[6].file,
        awayOverlay: files[7].file, homeOverlay: files[8].file,
        logo: files[9].file
      };
      log('ESPN assets loaded:', espn.lastAssetNames);
      tick();
    } catch (err) {
      state.espn.loaded = false;
      state.espn.loadError = String(err);
      warn('ESPN asset load problem:', err);
    }
  }



  async function loadFOXAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([FOX_ROOT + 'backing.png', FOX_ROOT + 'Backing.png'], 'FOX backing'),
        loadImageCandidates([FOX_ROOT + 'colors.png', FOX_ROOT + 'Colors.png'], 'FOX colors'),
        loadImageCandidates([FOX_ROOT + 'overlay.png', FOX_ROOT + 'Overlay.png'], 'FOX overlay'),
        loadImageCandidates([FOX_ROOT + 'awayarrow.png', FOX_ROOT + 'AwayArrow.png', FOX_ROOT + 'awaytimeout.png'], 'FOX away arrow'),
        loadImageCandidates([FOX_ROOT + 'homearrow.png', FOX_ROOT + 'HomeArrow.png', FOX_ROOT + 'hometimeout.png'], 'FOX home arrow')
      ]);
      const fox = state.fox;
      fox.backing = imageToCanvas(files[0].img);
      fox.colorsTemplate = imageToCanvas(files[1].img);
      fox.overlayMultiply = imageToCanvas(files[2].img);
      fox.awayDecor = imageToCanvas(files[3].img);
      fox.homeDecor = imageToCanvas(files[4].img);
      fox.loaded = true;
      fox.lastAssetNames = { backing: files[0].file, colors: files[1].file, overlay: files[2].file, awayDecor: files[3].file, homeDecor: files[4].file };
      log('FOX assets loaded:', fox.lastAssetNames);
      tick();
    } catch (err) { state.fox.loadError = String(err); warn('FOX asset load problem:', err); }
  }

  function tintFOXColors(awayHex, homeHex) {
    const layout = state.fox;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, FOX_W, FOX_H);
    const away = rgb(awayHex) || [208,0,255];
    const home = rgb(homeHex) || [51,202,78];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 234 && data[i+1] === 81 && data[i+2] === 214) { data[i]=away[0]; data[i+1]=away[1]; data[i+2]=away[2]; }
      else if (data[i] === 50 && data[i+1] === 201 && data[i+2] === 78) { data[i]=home[0]; data[i+1]=home[1]; data[i+2]=home[2]; }
    }
    const out = makeCanvas(FOX_W, FOX_H);
    out.getContext('2d').putImageData(image,0,0);
    layout.tinted = out;
    layout.tintKey = key;
    return out;
  }

  // CBS's overlay shades both colored sides and the center backing. Its
  // transparent corners are defined by colors.png on the sides, and backing.png
  // in the center; white multiply pixels should not create opaque corners.
  function maskCBSOverlay(img, colorMask, backing) {
    const result = imageToCanvas(img);
    const ctx = result.getContext('2d', {willReadFrequently: true});
    const image = ctx.getImageData(0, 0, CBS_W, CBS_H);
    const colors = colorMask.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H).data;
    const center = backing.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H).data;
    for (let y = 0; y < CBS_H; y++) for (let x = 0; x < CBS_W; x++) {
      const i = (y * CBS_W + x) * 4;
      // Only the backing reaches the center of the footer below the red mask.
      const mask = (x < 136 || x >= 259) ? colors : center;
      if (!mask[i + 3]) image.data[i + 3] = 0;
    }
    ctx.putImageData(image, 0, 0);
    return result;
  }

  async function loadCBSAssets() {
    try {
      const files = await Promise.all([
        loadImageCandidates([CBS_ROOT + 'backing.png', CBS_ROOT + 'Backing.png'], 'CBS backing'),
        loadImageCandidates([CBS_ROOT + 'colors.png', CBS_ROOT + 'Colors.png'], 'CBS colors'),
        loadImageCandidates([CBS_ROOT + 'overlay.png', CBS_ROOT + 'Overlay.png'], 'CBS overlay'),
        loadImageCandidates([CBS_ROOT + 'cbs.png', CBS_ROOT + 'CBS.png'], 'CBS logo')
      ]);
      for (const f of files) {
        if (f.img.naturalWidth !== CBS_W || f.img.naturalHeight !== CBS_H) {
          throw Error(`${f.file} must be ${CBS_W}x${CBS_H}, got ${f.img.naturalWidth}x${f.img.naturalHeight}`);
        }
      }
      const cbs = state.cbs;
      cbs.backing = imageToCanvas(files[0].img);
      cbs.colorsTemplate = imageToCanvas(files[1].img);
      cbs.overlayMultiply = maskCBSOverlay(files[2].img, cbs.colorsTemplate, cbs.backing);
      cbs.logo = imageToCanvas(files[3].img);
      cbs.lastAssetNames = { backing: files[0].file, colors: files[1].file,
        overlay: files[2].file, logo: files[3].file };
      cbs.loadError = '';
      cbs.loaded = true;
      log('CBS assets loaded', cbs.lastAssetNames);
      tick();
    } catch(err) {
      state.cbs.loaded = false;
      state.cbs.loadError = String(err);
      warn('CBS asset load problem', err);
    }
  }

  function tintCBSColors(awayHex, homeHex, possession) {
    const cbs = state.cbs;
    const key = `${awayHex}/${homeHex}/${possession}`;
    if (cbs.tinted && cbs.tintKey === key) return cbs.tinted;
    const image = cbs.colorsTemplate.getContext('2d', {willReadFrequently: true})
      .getImageData(0, 0, CBS_W, CBS_H);
    const away = rgb(awayHex) || [178,9,55];
    const home = rgb(homeHex) || [4,36,76];
    const possessed = possession === 1 ? home : away;
    const data = image.data;
    let awayCount = 0, homeCount = 0, possCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i+3]) continue;
      const r = data[i], g = data[i+1], b = data[i+2];
      let newColor = null;
      if (r === 234 && g === 81 && b === 214) { newColor = away; awayCount++; }
      else if (r === 50 && g === 201 && b === 78) { newColor = home; homeCount++; }
      else if (r === 255 && g === 8 && b === 0) { newColor = possessed; possCount++; }
      if (newColor) {
        data[i] = newColor[0]; data[i+1] = newColor[1]; data[i+2] = newColor[2];
      }
    }
    const canvas = makeCanvas(CBS_W, CBS_H);
    canvas.getContext('2d').putImageData(image, 0, 0);
    cbs.tintKey = key;
    cbs.tinted = canvas;
    cbs.recoloredCounts = [awayCount, homeCount, possCount];
    return canvas;
  }


  // NBC assets match the supplied 638x59 source artwork exactly.
  async function loadNBCAssets() {
    try {
      const items = await Promise.all([
        loadImageCandidates([NBC_ROOT + 'backing.png', NBC_ROOT + 'Backing.png'], 'NBC backing'),
        loadImageCandidates([NBC_ROOT + 'colors.png', NBC_ROOT + 'Colors.png'], 'NBC colors'),
        loadImageCandidates([NBC_ROOT + 'overlay.png', NBC_ROOT + 'Overlay.png'], 'NBC overlay'),
        loadImageCandidates([NBC_ROOT + 'awayarrow.png', NBC_ROOT + 'AwayArrow.png'], 'NBC away arrow'),
        loadImageCandidates([NBC_ROOT + 'homearrow.png', NBC_ROOT + 'HomeArrow.png'], 'NBC home arrow'),
        loadImageCandidates([NBC_ROOT + 'ticker.png', NBC_ROOT + 'Ticker.png'], 'NBC ticker'),
        loadImageCandidates([NBC_ROOT + 'tickeroverlay.png', NBC_ROOT + 'TickerOverlay.png'], 'NBC ticker overlay')
      ]);
      for (let i = 0; i < items.length; i++) {
        const img = items[i].img;
        const [w, h] = i < 5 ? [NBC_W, NBC_H] : [NBC_TICKER_W, NBC_TICKER_H];
        if (img.naturalWidth !== w || img.naturalHeight !== h)
          throw Error(`NBC ${items[i].file}: expected ${w}x${h}, got ${img.naturalWidth}x${img.naturalHeight}`);
      }
      const nbc = state.nbc;
      nbc.backing = imageToCanvas(items[0].img);
      nbc.colorsTemplate = imageToCanvas(items[1].img);
      nbc.overlayMultiply = imageToCanvas(items[2].img);
      nbc.awayArrowTemplate = imageToCanvas(items[3].img);
      nbc.homeArrowTemplate = imageToCanvas(items[4].img);
      nbc.tickerTemplate = imageToCanvas(items[5].img);
      nbc.tickerOverlay = imageToCanvas(items[6].img);
      nbc.loaded = true;
      nbc.loadError = '';
      nbc.lastAssetNames = Object.fromEntries(
        ['backing','colors','overlay','awayArrow','homeArrow','ticker','tickerOverlay']
          .map((name, i) => [name, items[i].file]));
      tick();
    } catch (err) {
      state.nbc.loaded = false;
      state.nbc.loadError = String(err);
      warn('NBC asset load problem:', err);
    }
  }

  function tintNBCColors(awayHex, homeHex) {
    const nbc = state.nbc;
    const key = awayHex + '/' + homeHex;
    if (!nbc.colorsTemplate) return null;
    if (nbc.tintKey === key && nbc.tinted) return nbc.tinted;
    const frame = nbc.colorsTemplate.getContext('2d', {willReadFrequently:true}).getImageData(0,0,NBC_W,NBC_H);
    const away = rgb(awayHex) || [160, 0, 40];
    const home = rgb(homeHex) || [0, 45, 100];
    const d = frame.data;
    const counts = [0,0];
    for (let i=0;i<d.length;i+=4) {
      if (!d[i+3]) continue;
      if (d[i]===234 && d[i+1]===81 && d[i+2]===214) {
        d[i]=away[0];d[i+1]=away[1];d[i+2]=away[2];counts[0]++;
      } else if (d[i]===50 && d[i+1]===201 && d[i+2]===78) {
        d[i]=home[0];d[i+1]=home[1];d[i+2]=home[2];counts[1]++;
      }
    }
    const result = makeCanvas(NBC_W,NBC_H);
    result.getContext('2d').putImageData(frame,0,0);
    nbc.tintKey=key;
    nbc.tinted=result;
    nbc.recoloredCounts=counts;
    if (!counts[0] || !counts[1]) warn('NBC colors.png missing expected pink/green placeholders');
    return result;
  }

  // Preserve the alpha of the source arrow and ticker artwork while swapping
  // their placeholder colors to the corresponding team's actual color.
  function recolorNBCSolid(source, colorHex, w, h) {
    if (!source) return null;
    const frame = source.getContext('2d', {willReadFrequently:true}).getImageData(0,0,w,h);
    const color = rgb(colorHex) || [255,255,255];
    const d=frame.data;
    for (let i=0;i<d.length;i+=4) {
      if (!d[i+3]) continue;
      d[i]=color[0];d[i+1]=color[1];d[i+2]=color[2];
    }
    const out=makeCanvas(w,h);
    out.getContext('2d').putImageData(frame,0,0);
    return out;
  }

  function nbcArrow(slot, color) {
    const nbc=state.nbc;
    if (nbc.arrowTintKeys[slot]===color && nbc.arrowTints[slot]) return nbc.arrowTints[slot];
    nbc.arrowTints[slot]=recolorNBCSolid(slot===0 ? nbc.awayArrowTemplate : nbc.homeArrowTemplate, color, NBC_W, NBC_H);
    nbc.arrowTintKeys[slot]=color;
    return nbc.arrowTints[slot];
  }

  function nbcTickerColor(color) {
    const nbc=state.nbc;
    if (nbc.tickerTintKey===color && nbc.tickerTint) return nbc.tickerTint;
    nbc.tickerTint=recolorNBCSolid(nbc.tickerTemplate,color,NBC_TICKER_W,NBC_TICKER_H);
    nbc.tickerTintKey=color;
    return nbc.tickerTint;
  }

  function resetNBCTicker() {
    state.nbc.ticker={phase:'hidden',side:null,start:0,offset:NBC_TICKER_H,active:false};
  }

  // Rankings can be returned for both subdivisions. In mixed FBS/FCS
  // matchups, only the FBS team's ranking should appear on broadcast bugs.
  // Use conference IDs rather than the 'division' field: that field denotes
  // divisions within a conference (often 0 for *both* FBS and FCS teams).
  function isFCSTeam(team) {
    const conference = numeric(mapGet(team, 'conference'));
    return Number.isInteger(conference) && conference >= 20 && conference <= 38;
  }

  function isD2Team(team) {
    const conference = numeric(mapGet(team, 'conference'), -1);
    const uid = numeric(mapGet(team, 'uid'), -1);
    return (conference >= 40 && conference <= 56) ||
      (uid >= 299 && uid <= 458);
  }

  function isD2Game(controller) {
    const teams = controller?.gmlteam;
    return Array.isArray(teams) && teams.length >= 2 &&
      (isD2Team(teams[0]) || isD2Team(teams[1]));
  }

  function rankFor(team, controller, slot) {
    const tag = str(controller.gmlteam_conf_tag?.[slot]);
    const tagged = /^#(\d+)/.exec(tag);
    if (tagged) return Number(tagged[1]);
    const uid = numeric(mapGet(team, 'uid'));
    if (!Number.isFinite(uid)) return null;
    try {
      if (typeof gml_Script_s_subdivision_get_team_ranking === 'function') {
        // Read a school's own subdivision rankings, not the first
        // matching position in a different subdivision.
        for (const division of [isD2Team(team) ? 3 : isFCSTeam(team) ? 2 : 1]) {
          const pos = numeric(gml_Script_s_subdivision_get_team_ranking(controller, controller, division, uid));
          if (pos >= 0 && pos < 25) return pos + 1;
        }
      }
    } catch (err) { log('Rank fetch issue:', err); }
    return null;
  }

  function teamInfo(team, fallbackName) {
    const uid = str(mapGet(team, 'uid'));
    const record = state.rows.get(uid) || {};
    const name = str(mapGet(team, 'name')) || record.name || fallbackName;
    const overrides = [
      ['color', record.color],
      ['primary_color', record.primary_color],
      ['main_color', record.main_color],
      ['colour', record.colour]
    ];
    const selected = overrides.find(([, value]) => lookupColor(value));
    const explicitColor = selected ? lookupColor(selected[1]) : null;
    const shirt = gameColor(mapGet(team, 'colshirt'));
    const helmet = gameColor(mapGet(team, 'colhelmet'));
    const pants = gameColor(mapGet(team, 'colpants'));
    const nearWhite = channels => channels && Math.min(...channels) >= 205 &&
      (Math.max(...channels) - Math.min(...channels)) <= 45;
    const primary = explicitColor ||
      (shirt && !nearWhite(shirt) ? shirt : null) ||
      (helmet && !nearWhite(helmet) ? helmet : null) ||
      (pants && !nearWhite(pants) ? pants : null) ||
      shirt || helmet || pants || [38, 57, 81];
    return { uid, name, color: hex(primary),
      colorSource: selected ? `lookup.csv:${selected[0]}` : 'game fallback',
      teamtext: record.teamtext || record.team_text || record.nickname || record.mascot || '',
      logo: record.logo || record.logo_file || '', record };
  }

  function logoCandidates(info) {
    // All 427 current lookup.csv teams have canonical logo filenames.
    // Do not guess UID.png, slug.png, or row.file: the latter is a FIELD
    // atlas, and probing those names caused spurious 404s on every kickoff.
    const filename = str(info.logo).replace(/\\/g, '/')
      .replace(/^\/?(?:html5game\/)?logos\//i, '');
    return /^(?:d2\/)?[a-z0-9][a-z0-9._ &'()-]*\.(?:png|webp)$/i.test(filename) &&
      !filename.includes('..') ? [filename] : [];
  }
  const matchLogoCache = new Map();
  function loadTeamLogo(filename) {
    let pending = matchLogoCache.get(filename);
    if (!pending) {
      const path = ROOT + 'logos/' + filename.split('/').map(encodeURIComponent).join('/');
      pending = loadImage(path).then(async img => {
        if (typeof img.decode === 'function') await img.decode().catch(() => {});
        return img;
      }).catch(error => { matchLogoCache.delete(filename); throw error; });
      matchLogoCache.set(filename, pending);
      // Small cache for the two currently active teams and a few transitions.
      if (matchLogoCache.size > 12)
        matchLogoCache.delete(matchLogoCache.keys().next().value);
    }
    return pending;
  }

  async function fetchLogo(info, slot, key) {
    const candidates = logoCandidates(info);
    for (const filename of candidates) {
      try {
        const img = await loadTeamLogo(filename);
        if (state.matchup !== key || state.stopped) return;
        state.logos[slot] = img;
        draw();
        return;
      } catch (_) {}
    }
    if (state.matchup === key) log('No logo for', info.name, '(tried', candidates, ')');
  }

  function font(size, family) { return `${Math.round(size)}px "${family}", sans-serif`; }

  function drawText(text, bounds, y, color, family, size, options = {}) {
    if (!text) return;
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2 + (options.xOffset || 0);
    const maxWidth = (bounds[1] - bounds[0] - (options.pad || 4));
    const maxHeight = options.maxHeight || (H - 4);
    ctx.save();
    ctx.fillStyle = color;
    ctx.textAlign = options.align || 'center';
    ctx.textBaseline = 'alphabetic';
    let measurement;
    let min = options.minSize || 10;
    for (; size > min; --size) {
      ctx.font = font(size, family);
      measurement = ctx.measureText(text);
      const glyphHeight = (measurement.actualBoundingBoxAscent || size * 0.72) +
        (measurement.actualBoundingBoxDescent || size * 0.2);
      if (measurement.width <= maxWidth && glyphHeight <= maxHeight) break;
    }
    measurement ||= ctx.measureText(text);
    const ascent = measurement.actualBoundingBoxAscent || size * 0.72;
    const descent = measurement.actualBoundingBoxDescent || size * 0.2;
    const baseY = y + (ascent - descent) / 2 + (options.yOffset || 0);
    ctx.fillText(text, x, baseY);
    ctx.restore();
  }

  function drawLogo(img, range, y0 = 0, y1 = H) {
    if (!img || !img.naturalWidth) return;
    const ctx = state.ctx;
    const maxW = Math.max(1, range[1] - range[0] - 8);
    const maxH = Math.max(1, y1 - y0 - 4);
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    // Pixel-art team crests must remain sharp when fitted inside their panels.
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, Math.round((range[0] + range[1] - w) / 2),
      Math.round(y0 + (y1 - y0 - h) / 2), Math.round(w), Math.round(h));
  }

  function titleCaseOrdinal(text) {
    return str(text).replace(/\b(\d+)(ST|ND|RD|TH)\b/g, (_, num, suf) => num + suf.toLowerCase());
  }

  function downDistance(c) {
    const down = numeric(c.gmldown);
    if (down < 1 || down > 4 || numeric(c.gmlkicking, 0) !== 0) return '';
    const live = numeric(c.gmlstate);
    if (live !== 2 && !(live === 10 && numeric(c.gmlstate_previous) === 2)) return '';
    const suffix = ['1st','2nd','3rd','4th'][down-1];
    const yards = numeric(c.gmlyards, 10);
    const location = numeric(c.gmlx_yards, -1);
    const distance = (location > 0 && (location < 300 || location > 2300)) ? 'Goal' :
      (yards < 1 ? 'Inches' : String(Math.round(yards)));
    return suffix + ' & ' + distance;
  }

  // Some saves return blank/0-0 results for the controller's team maps even
  // though completed fixtures exist in the season schedule. Use live team
  // records first; fall back to completed games in the manager's season schedule.
  // This reads the game database, NOT the static Teams_CO.txt/lookup.csv files.
  function recordValues(team) {
    return {
      wins: Math.max(0, Math.floor(numeric(mapGet(team, 'wins'), 0))),
      losses: Math.max(0, Math.floor(numeric(mapGet(team, 'losses'), 0))),
      confWins: Math.max(0, Math.floor(numeric(mapGet(team, 'wins_cnf'), 0))),
      confLosses: Math.max(0, Math.floor(numeric(mapGet(team, 'losses_cnf'), 0)))
    };
  }

  function hasSeasonResults(record) {
    return record && record.wins + record.losses > 0;
  }

  function formatRecordNumbers(record, showZeroRecord = false) {
    if (!hasSeasonResults(record) && !showZeroRecord) return '';
    const overall = `${record.wins}-${record.losses}`;
    return record.confWins + record.confLosses > 0
      ? `${overall} (${record.confWins}-${record.confLosses})` : overall;
  }

  function safeListSize(list) {
    if (typeof ds_list_size !== 'function' || typeof ds_list_find_value !== 'function') return 0;
    try {
      const n = numeric(ds_list_size(list), 0);
      return n > 0 && n < 50000 ? Math.floor(n) : 0;
    } catch (_) { return 0; }
  }

  function safeListItem(list, index) {
    try { return ds_list_find_value(list, index); }
    catch (_) { return null; }
  }

  // The season fixture references use team LIST INDICES, not necessarily UIDs.
  // Resolve them through manager.gmlteamlist to avoid relying on uid==index.
  // Rebuild only on a new matchup, never each 100 ms overlay update.
  function buildFixtureRecords(manager) {
    const records = new Map();
    const byIndex = [];
    const byUid = new Map();
    if (!manager) return records;
    const teams = manager.gmlteamlist;
    const teamCount = safeListSize(teams);
    for (let i = 0; i < teamCount; i++) {
      const teamMap = safeListItem(teams, i);
      const uid = numeric(mapGet(teamMap, 'uid'));
      if (!Number.isFinite(uid)) continue;
      byIndex[i] = { uid: String(uid), conference: numeric(mapGet(teamMap, 'conference'), -1) };
      byUid.set(uid, byIndex[i]);
    }
    const fixtures = manager.gmlschedule;
    const fixtureCount = safeListSize(fixtures);
    let played = 0;
    for (let i = 0; i < fixtureCount; i++) {
      const fixture = safeListItem(fixtures, i);
      const aIndex = numeric(mapGet(fixture, 'away_team'), -1);
      const hIndex = numeric(mapGet(fixture, 'home_team'), -1);
      // GameMaker's competition schedule stores UIDs (s_get_team_by_id
      // resolves by UID). Retain index fallback for legacy schedules.
      const a = byUid.get(aIndex) || byIndex[aIndex];
      const h = byUid.get(hIndex) || byIndex[hIndex];
      if (!a || !h || a.uid === h.uid) continue;
      const aScore = numeric(mapGet(fixture, 'away_score'));
      const hScore = numeric(mapGet(fixture, 'home_score'));
      // A result exists only when BOTH scores are nonnegative. A -1 means
      // the matchup has not been played; avoid counting future games.
      if (!Number.isFinite(aScore) || !Number.isFinite(hScore) || aScore < 0 || hScore < 0) continue;
      played++;
      const aRec = records.get(a.uid) || { wins: 0, losses: 0, confWins: 0, confLosses: 0 };
      const hRec = records.get(h.uid) || { wins: 0, losses: 0, confWins: 0, confLosses: 0 };
      const sameConf = a.conference >= 0 && a.conference === h.conference;
      if (aScore > hScore) {
        aRec.wins++; hRec.losses++;
        if (sameConf) { aRec.confWins++; hRec.confLosses++; }
      } else if (hScore > aScore) {
        hRec.wins++; aRec.losses++;
        if (sameConf) { hRec.confWins++; aRec.confLosses++; }
      }
      // A tied fixture does not count as a win or loss.
      records.set(a.uid, aRec);
      records.set(h.uid, hRec);
    }
    log('Fixture record fallback scanned', fixtureCount, 'fixtures,', played, 'played');
    return records;
  }

  function formatTeamRecord(team, manager, slot) {
    const uid = str(mapGet(team, 'uid'));
    const d2 = isD2Team(team);
    let record = recordValues(team);
    let source = 'controller team';
    // If controller map has lost its season totals, try the master team list
    // before deriving them from completed results.
    if (!hasSeasonResults(record) && manager) {
      if (!state.masterTeams || state.masterTeamsSource !== manager.gmlteamlist) {
        state.masterTeams = new Map();
        state.masterTeamsSource = manager.gmlteamlist;
        const count = safeListSize(manager.gmlteamlist);
        for (let i = 0; i < count; i++) {
          const row = safeListItem(manager.gmlteamlist, i);
          const id = str(mapGet(row, 'uid'));
          if (id) state.masterTeams.set(id, row);
        }
      }
      const masterTeam = state.masterTeams.get(uid);
      if (masterTeam) {
        const candidate = recordValues(masterTeam);
        if (hasSeasonResults(candidate)) { record = candidate; source = 'master team'; }
      }
    }
    // Recover season results if absent, OR just conference results if the
    // controller carries an overall record but has zero conference totals.
    // No guessing: we only count fixtures with completed nonnegative scores.
    if (manager && (!hasSeasonResults(record) || record.confWins + record.confLosses === 0)) {
      if (!state.fixtureRecords) state.fixtureRecords = buildFixtureRecords(manager);
      const candidate = state.fixtureRecords.get(uid);
      if (candidate) {
        if (!hasSeasonResults(record) && hasSeasonResults(candidate)) {
          record = { ...candidate };
          source = 'completed fixtures';
        } else if (hasSeasonResults(record) && candidate.confWins + candidate.confLosses > 0 &&
                   record.confWins + record.confLosses === 0) {
          record = { ...record, confWins: candidate.confWins, confLosses: candidate.confLosses };
          source += ' + completed conference fixtures';
        }
      }
    }
    state.recordDiagnostics[slot] = {
      uid, source, data: record, display: formatRecordNumbers(record, d2),
      raw: { wins: mapGet(team, 'wins'), losses: mapGet(team, 'losses'),
        wins_cnf: mapGet(team, 'wins_cnf'), losses_cnf: mapGet(team, 'losses_cnf') }
    };
    return formatRecordNumbers(record, d2);
  }

  function getHumanTimeouts(c) {
    // In dynasty, the engine stores the HUMAN team's remaining timeouts in
    // gmltimeouts, regardless of whether that team is away or home. The _p2
    // value is the other team / exhibition player 2, not necessarily human.
    const direct = numeric(c.gmltimeouts);
    if (Number.isFinite(direct)) return Math.max(0, Math.min(3, Math.floor(direct)));
    try {
      if (typeof gml_Script_s_count_timeouts === 'function') {
        const total = numeric(gml_Script_s_count_timeouts(c, c));
        if (Number.isFinite(total)) return Math.max(0, Math.min(3, Math.floor(total)));
      }
    } catch (err) { log('timeout read failed', err); }
    return 0;
  }


  function onlineTimeouts(c) {
    // Exhibition H/H stores away/home in separate native controller fields.
    // Do not change dynasty/exhibition scorebug timeout behavior.
    if(!window.RBC27H2HGameplay?.active)return null;
    return [c.gmltimeouts,c.gmltimeouts_p2].map(value=>
      Math.max(0,Math.min(3,Math.floor(numeric(value,0)))));
  }
  function drawVisibleTimeouts(renderer) {
    const current=state.current;
    if(current?.onlineTimeouts) {
      renderer(0,current.onlineTimeouts[0]);
      renderer(1,current.onlineTimeouts[1]);
    } else if(current) renderer(current.humanTeam,current.humanTimeouts);
  }
  // Trust the match controller before the page-level variable: the latter can
  // hold a network chosen for an earlier matchup after a save/load transition.
  // All-SEC matchups are deterministically ABC, regardless of whether an older
  // cached RetroBowl.js left an outdated network in either location.
  // Mixed-conference games must NOT be forced to ABC: they still use the
  // broadcast selector's normal 50/50 cross-conference selection.
  function isSecBroadcastTeam(team) {
    if (!team) return false;
    const conference = numeric(mapGet(team, 'conference'));
    return conference === 11 || conference === 17;
  }
  function isAllSecMatch(controller) {
    const teams = controller?.gmlteam;
    return Array.isArray(teams) && teams.length >= 2 &&
      isSecBroadcastTeam(teams[0]) && isSecBroadcastTeam(teams[1]);
  }
  function selectedScorebug(controller) {
    // Every matchup involving a D2 school uses ESPN, including D2-FCS
    // exhibitions. Leave the regular network logic untouched for D1.
    const forced = str(state.forcedScorebug).toLowerCase();
    if (forced && window.RBC27H2HGameplay?.active) return forced;
    if (isD2Game(controller)) return 'espn';
    if (forced) return forced;
    const controllerNetwork = str(controller?.gmlscorebug).toLowerCase();
    if (isAllSecMatch(controller)) {
      if (controllerNetwork && controllerNetwork !== 'abc') {
        const key = String(controller?.id ?? '') + ':' +
          String(mapGet(controller.gmlteam[0], 'uid')) + '@' +
          String(mapGet(controller.gmlteam[1], 'uid'));
        if (state.secOverrideNotified !== key) {
          state.secOverrideNotified = key;
          warn('SEC-vs-SEC should be ABC, but RetroBowl.js reported',
            controllerNetwork + '. Rendering ABC; check browser caching of RetroBowl.js.');
        }
      }
      return 'abc';
    }
    return controllerNetwork || str(window.scorebug || window.RBCBroadcast?.scorebug || 'espn').toLowerCase();
  }

  function gameSnapshot(c, manager) {
    const teams = c.gmlteam;
    if (!Array.isArray(teams) || !teams[0] || !teams[1]) return null;
    const away = teamInfo(teams[0], 'Away');
    const home = teamInfo(teams[1], 'Home');
    // Player names replace only online scorebug labels; never rename teams
    // or change logos, colors, possession, records or offline gameplay.
    const onlineNames=window.RBC27H2HGameplay?.scorebugNames;
    const onlineRecords=window.RBC27H2HGameplay?.scorebugRecords;
    const exhibition=!!(window.global?.gmlexhibition||window.global?.rbCollegeExhibition||Array.isArray(onlineNames));
    if(Array.isArray(onlineNames)){
      if(onlineNames[0])away.name=String(onlineNames[0]);
      if(onlineNames[1])home.name=String(onlineNames[1]);
    }
    const matchId = `${away.uid}@${home.uid}:${c.id ?? ''}:${exhibition?'exhibition':'dynasty'}`;
    if (matchId !== state.matchup) {
      state.matchup = matchId;
      state.fixtureRecords = null;
      state.masterTeams = null;
      state.masterTeamsSource = null;
      state.recordDiagnostics = [null, null];
      resetNBCTicker();
      state.logos = [null, null];
      state.ranks = exhibition ? [null,null] : [rankFor(teams[0], c, 0), rankFor(teams[1], c, 1)];
      // Numeric college rankings should not be prefixed to usernames.
      if(Array.isArray(onlineNames)){
        if(onlineNames[0])state.ranks[0]=null;
        if(onlineNames[1])state.ranks[1]=null;
      }
      // Preserve normal rankings in same-subdivision games. When exactly
      // one side is FCS, hide that side's rank across every custom network.
      const awayFCS = isFCSTeam(teams[0]);
      const homeFCS = isFCSTeam(teams[1]);
      if (awayFCS !== homeFCS) {
        if (awayFCS) state.ranks[0] = null;
        if (homeFCS) state.ranks[1] = null;
      }
      // Lookup must complete before teamInfo has the canonical logo filename.
      // Its completion resets matchup and retries with the verified row.
      if (state.rows.size) {
        void fetchLogo(away, 0, matchId);
        void fetchLogo(home, 1, matchId);
      }
      log('Match:', away.name, '@', home.name, 'ranks:', state.ranks);
    }
    const scores = c.gmlteam_score;
    const quarter = numeric(c.gmlquarter, 1);
    const overtime = Boolean(c.gmlcollege_overtime) || quarter > 4;
    const otRound = numeric(c.gmlcollege_overtime_round, 1);
    const quarterText = overtime ? (otRound > 1 ? `${otRound}OT` : 'OT') :
      (['1st','2nd','3rd','4th'][Math.max(0, Math.min(quarter-1, 3))] || '1st');
    const mins = Math.max(0, Math.floor(numeric(c.gmlminutes, 0)));
    const secs = Math.max(0, Math.min(59, Math.floor(numeric(c.gmlseconds, 0))));
    const humanTeam = Math.max(0, Math.min(1, Math.floor(numeric(c.gmlhuman_team, 0))));
    const poss = Math.max(0, Math.min(1, Math.floor(numeric(c.gmlpossession, 0))));
    return {
      away, home,
      awayScore: Math.max(0, Math.floor(numeric(scores?.[0], 0))),
      homeScore: Math.max(0, Math.floor(numeric(scores?.[1], 0))),
      quarterText: titleCaseOrdinal(quarterText),
      clock: overtime ? '' : `${mins}:${String(secs).padStart(2, '0')}`,
      down: titleCaseOrdinal(downDistance(c)),
      downPossession: poss,
      // Per-side season record, hidden until the team has played a game.
      records: Array.isArray(onlineRecords) ? onlineRecords : exhibition ? ["",""] : [formatTeamRecord(teams[0], manager, 0), formatTeamRecord(teams[1], manager, 1)],
      humanTeam,
      humanTimeouts: getHumanTimeouts(c),
      onlineTimeouts: onlineTimeouts(c),
      scorebug: selectedScorebug(c)
    };
  }

  function cancelRollFrame() {
    if (state.animationFrame !== null) {
      cancelAnimationFrame(state.animationFrame);
      state.animationFrame = null;
    }
  }

  function resetScoreAnimations() {
    cancelRollFrame();
    state.scoreMatchup = '';
    state.lastAnimationPaint = -Infinity;
    state.previousScores = [null, null];
    state.scoreRolls = [null, null];
  }

  function trackScoreChanges(snapshot, now) {
    const values = [snapshot.awayScore, snapshot.homeScore];
    if (state.scoreMatchup !== state.matchup) {
      cancelRollFrame();
      state.scoreMatchup = state.matchup;
      state.previousScores = values;
      state.scoreRolls = [null, null];
      return;
    }
    values.forEach((score, slot) => {
      const previous = state.previousScores[slot];
      if (previous === score) return;
      state.previousScores[slot] = score;
      if (previous === null || score < previous) {
        state.scoreRolls[slot] = null;
        return;
      }
      const roll = state.scoreRolls[slot];
      if (roll) roll.target = score;
      else state.scoreRolls[slot] = { startScore: previous, target: score, start: now, position: previous };
    });
  }

  function advanceScoreRolls(now, stepMs = SCORE_STEP_MS) {
    state.scoreRolls.forEach((roll, slot) => {
      if (!roll) return;
      // Drive every point from the same continuous time base. No pauses,
      // no easing restarts, and arriving extra points extend the target.
      roll.position = Math.min(roll.target,
        roll.startScore + Math.max(0, now - roll.start) / stepMs);
      if (roll.position >= roll.target) state.scoreRolls[slot] = null;
    });
  }

  function drawScore(bounds, score, roll, now, settings = {}) {
    const centerY = settings.centerY ?? 27;
    const color = settings.color || '#000000';
    const typeSize = settings.fontSize || TYPE.score;
    const maxHeight = settings.maxHeight || 63;
    const windowHeight = settings.windowHeight || H;
    const clipTop = settings.clipTop ?? 0;
    if (!roll) {
      drawText(String(score), bounds, centerY, color, 'RBCBounce', typeSize, { maxHeight });
      return;
    }
    const lower = Math.floor(roll.position);
    const fractional = roll.position - lower;
    const shift = windowHeight * fractional;
    const ctx = state.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, bounds[1] - bounds[0], windowHeight);
    ctx.clip();
    drawText(String(lower), bounds, centerY - shift, color, 'RBCBounce', typeSize, { maxHeight });
    if (lower < roll.target) {
      drawText(String(lower + 1), bounds, centerY + windowHeight - shift, color, 'RBCBounce', typeSize, { maxHeight });
    }
    ctx.restore();
  }

  function tintCWColors(awayHex, homeHex) {
    const layout = state.cw;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const sourceCtx = layout.colorsTemplate.getContext('2d', { willReadFrequently: true });
    const image = sourceCtx.getImageData(0, 0, layout.colorsTemplate.width, layout.colorsTemplate.height);
    const data = image.data;
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    let recoloredAway = 0;
    let recoloredHome = 0;
    // The revised colors.png uses solid #EA51D6 and #32C94E.
    // Match exact template colors, NEVER flood-fill rectangular boundaries:
    // the new clipped corners have zero alpha and must stay transparent.
    // This also prevents recoloring art, text, shading, or accidental pixels.
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha === 0) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (r === 234 && g === 81 && b === 214) {
        data[i] = away[0]; data[i + 1] = away[1]; data[i + 2] = away[2];
        recoloredAway++;
      } else if (r === 50 && g === 201 && b === 78) {
        data[i] = home[0]; data[i + 1] = home[1]; data[i + 2] = home[2];
        recoloredHome++;
      }
      // Alpha is intentionally unmodified for every pixel, including corners.
    }
    const tinted = makeCanvas(layout.colorsTemplate.width, layout.colorsTemplate.height);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    log('CW color-mask pixel counts:', { away: recoloredAway, home: recoloredHome });
    if (!recoloredAway || !recoloredHome) {
      warn('CW colors.png did not contain both expected template colors (#EA51D6 / #32C94E).');
    }
    return tinted;
  }

  function drawTimeouts(teamIndex, count, color) {
    // Three *horizontal* mini-bars, not three full-width stacked stripes.
    // Only the user's side receives markers. Active bars use the team's
    // lookup.csv scorebug color, while spent timeouts are faint gray slots.
    const zone = teamIndex === 0 ? LAYOUT.awayTO : LAYOUT.homeTO;
    const ctx = state.ctx;
    const [x0, x1, y0, y1] = zone;
    const slots = 3;
    const gap = 4;
    const barW = (x1 - x0 - (slots - 1) * gap) / slots;
    const remaining = Math.max(0, Math.min(slots, Math.floor(numeric(count, 0))));
    ctx.save();
    for (let i = 0; i < slots; i++) {
      ctx.globalAlpha = i < remaining ? 1 : 0.22;
      ctx.fillStyle = i < remaining ? color : '#808080';
      ctx.fillRect(Math.round(x0 + i * (barW + gap)), y0,
        Math.floor(barW), y1 - y0);
    }
    ctx.restore();
  }

  function drawDownPossession(text, possessionIndex) {
    if (!text) return;
    const box = possessionIndex === 0 ? LAYOUT.awayPoss : LAYOUT.homePoss;
    drawText(text, [box[0], box[1]], 40, '#FFFFFF', 'RBCPixelPurl', TYPE.down,
      { maxHeight: 15, minSize: 12, yOffset: 1 });
  }

  function drawCW(now = performance.now()) {
    if (!state.cw.loaded || !state.current) return;
    advanceScoreRolls(now);
    const ctx = state.ctx;
    // The actual canvas is RENDER_W x RENDER_H. Keep authoring coordinates
    // at 640x56; a context transform scales vector glyphs BEFORE rasterization.
    ctx.setTransform(CW_DISPLAY_SCALE, 0, 0, CW_DISPLAY_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(state.cw.backing, 0, 0);
    const tinted = tintCWColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    if (state.cw.overlayMultiply) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(state.cw.overlayMultiply, 0, 0);
      ctx.restore();
    }
    if (state.cw.overlayNormal) ctx.drawImage(state.cw.overlayNormal, 0, 0);

    drawLogo(state.logos[0], LAYOUT.awayLogo, 0, H);
    drawLogo(state.logos[1], LAYOUT.homeLogo, 0, H);

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${state.current.away.name}` : state.current.away.name;
    drawText(awayTitle, LAYOUT.awayName, 12, '#000000', 'RBCPixelPurl', TYPE.name,
      { maxHeight: 18, minSize: 12, yOffset: 1, pad: 6 });
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${state.current.home.name}` : state.current.home.name;
    drawText(homeTitle, LAYOUT.homeName, 12, '#000000', 'RBCPixelPurl', TYPE.name,
      { maxHeight: 18, minSize: 12, yOffset: 1, pad: 6 });

    drawScore(LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0], now);
    drawScore(LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1], now);

    drawText(state.current.quarterText, LAYOUT.centerQuarter, 41, '#FFFFFF', 'RBCPixelPurl', TYPE.quarter,
      { maxHeight: 18, minSize: 14 });
    drawText(state.current.clock, LAYOUT.centerClock, 41, '#FFFFFF', 'RBCPixelPurl', TYPE.clock,
      { maxHeight: 18, minSize: 14 });

    drawDownPossession(state.current.down, state.current.downPossession);
    // The opposite side shows that team's record only during a live down.
    // Use the exact same rectangle, centering, font, and fitting as down & distance.
    if (state.current.down) {
      const defendingSide = 1 - state.current.downPossession;
      drawDownPossession(state.current.records[defendingSide], defendingSide);
    }

    drawVisibleTimeouts((side,count)=>drawTimeouts(side,count,
      side===0?state.current.away.color:state.current.home.color));
  }

  function tintABCColors(awayHex, homeHex) {
    const layout = state.abc;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true })
      .getImageData(0, 0, W, ABC_H);
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    const data = image.data;
    let awayCount = 0, homeCount = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 208 && data[i + 1] === 0 && data[i + 2] === 255) {
        data[i] = away[0]; data[i+1] = away[1]; data[i+2] = away[2];
        awayCount++;
      } else if (data[i] === 51 && data[i + 1] === 202 && data[i + 2] === 78) {
        data[i] = home[0]; data[i+1] = home[1]; data[i+2] = home[2];
        homeCount++;
      }
    }
    const tinted = makeCanvas(W, ABC_H);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    if (!awayCount || !homeCount) warn('ABC colors.png is missing the expected pink/green placeholders.');
    log('ABC recolored pixels:', awayCount, homeCount);
    return tinted;
  }

  // ABC's scoreboard slot stays fixed, while the number *contents* roll
  // upward at a continuous speed. The outgoing and incoming scores have
  // separate vertical positions AND non-overlapping clipping regions. This
  // avoids the old alpha/wipe bug where both digits covered each other.
  // This animation remains at the original 145ms/point, not v3's 90ms.
  function drawABCScore(bounds, score, roll) {
    const centerY = 37;
    const fontSize = 70;
    const clipTop = 17;
    const clipBottom = 75;
    const clipHeight = clipBottom - clipTop;
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const width = bounds[1] - bounds[0];

    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, width, clipHeight);
    ctx.clip();

    // Keep a stable font size during every increment (including 9 -> 10).
    const labels = roll ? [roll.startScore, roll.target] : [score];
    let size = fontSize;
    for (; size > 24; size--) {
      ctx.font = font(size, 'RBCBounce');
      if (labels.every(value => ctx.measureText(String(value)).width <= width - 4)) break;
    }
    ctx.font = font(size, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const outgoing = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - outgoing));
      const next = Math.min(roll.target, outgoing + 1);
      const travel = clipHeight;
      const outgoingY = centerY - fraction * travel;
      const incomingY = centerY + (1 - fraction) * travel;

      // Split the fixed score window at a moving seam. The outgoing digit
      // gets only the top portion and the incoming digit gets only the
      // bottom portion, so they can never overlap even at large font sizes.
      const seam = Math.max(clipTop, Math.min(clipBottom,
        centerY + (0.5 - fraction) * travel));
      ctx.save();
      ctx.beginPath();
      ctx.rect(bounds[0], clipTop, width, Math.max(0, seam - clipTop));
      ctx.clip();
      ctx.fillText(String(outgoing), x, outgoingY);
      ctx.restore();

      if (outgoing < roll.target) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bounds[0], seam, width, Math.max(0, clipBottom - seam));
        ctx.clip();
        ctx.fillText(String(next), x, incomingY);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // The same live record formatter as CW, but ABC has room for two lines.
  // 12-2 (8-1) -> separate overall and conference lines; 0-0 -> no text.
  function drawABCRecord(value, bounds) {
    if (!value) return;
    const match = /^([0-9]+-[0-9]+)(?:\s+\(([0-9]+-[0-9]+)\))?$/.exec(value);
    const overall = match ? match[1] : value;
    const conference = match ? match[2] : '';
    // Larger record text with less space between its two lines.
    drawText(overall, bounds, 40, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 20, minSize: 12 });
    if (conference) {
      drawText(`(${conference})`, bounds, 54, '#FFFFFF', 'RBCPixelPurl', 20,
        { maxHeight: 19, minSize: 12 });
    }
  }

  // ABC: three short WHITE indicators on the human team's side only.
  function drawABCTimeouts(team, remaining) {
    const xRange = team === 0 ? ABC_LAYOUT.awayTimeouts : ABC_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(xRange[0], 39 + i * 9, xRange[1] - xRange[0], 4);
    }
    ctx.restore();
  }

  function drawABC(now = performance.now()) {
    if (!state.abc.loaded || !state.current) return;
    advanceScoreRolls(now, ABC_SCORE_STEP_MS);
    const ctx = state.ctx;
    // Render ABC at CW's exact displayed height, preserving aspect ratio.
    ctx.setTransform(ABC_SCALE, 0, 0, ABC_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, ABC_W, ABC_H);
    // Bottom to top: backing, recolored panels, shading, foreground, possession arrow.
    ctx.drawImage(state.abc.backing, 0, 0);
    const tinted = tintABCColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.abc.overlayMultiply, 0, 0);
    ctx.restore();

    const a = state.current.away;
    const h = state.current.home;
    drawLogo(state.logos[0], ABC_LAYOUT.awayLogo, 29, 72);
    drawLogo(state.logos[1], ABC_LAYOUT.homeLogo, 29, 72);
    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${a.name}` : a.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${h.name}` : h.name;
    drawText(awayTitle, ABC_LAYOUT.awayTitle, 15, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 19, minSize: 12, pad: 8, align: 'left', xOffset: -87 });
    drawText(homeTitle, ABC_LAYOUT.homeTitle, 15, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 19, minSize: 12, pad: 8, align: 'right', xOffset: 86 });
    drawABCRecord(state.current.records[0], ABC_LAYOUT.awayRecord);
    drawABCRecord(state.current.records[1], ABC_LAYOUT.homeRecord);
    drawABCScore(ABC_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0]);
    drawABCScore(ABC_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1]);
    drawText(state.current.down, ABC_LAYOUT.center, 14, '#FFFFFF', 'RBCPixelPurl', 19,
      { maxHeight: 18, minSize: 12 });
    drawText(state.current.clock, ABC_LAYOUT.center, 37, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 22, minSize: 14 });
    drawText(state.current.quarterText, ABC_LAYOUT.center, 56, '#FFFFFF', 'RBCPixelPurl', 20,
      { maxHeight: 20, minSize: 13 });
    drawVisibleTimeouts(drawABCTimeouts);

    // White possession outline MUST be drawn after shading and other art.
    if (state.current.downPossession === 0) ctx.drawImage(state.abc.awayArrow, 0, 0);
    else ctx.drawImage(state.abc.homeArrow, 0, 0);
  }


  function tintESPNColors(awayHex, homeHex) {
    const layout = state.espn;
    if (!layout.colorsTemplate) return null;
    const key = awayHex + '/' + homeHex;
    if (layout.tintKey === key && layout.tinted) return layout.tinted;
    const image = layout.colorsTemplate.getContext('2d', { willReadFrequently: true })
.getImageData(0, 0, ESPN_W, ESPN_H);
    const away = rgb(awayHex) || [178, 9, 55];
    const home = rgb(homeHex) || [4, 36, 76];
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      if (data[i] === 234 && data[i + 1] === 81 && data[i + 2] === 214) {
        data[i] = away[0]; data[i+1] = away[1]; data[i+2] = away[2];
      } else if (data[i] === 50 && data[i + 1] === 201 && data[i + 2] === 78) {
        data[i] = home[0]; data[i+1] = home[1]; data[i+2] = home[2];
      }
    }
    const tinted = makeCanvas(ESPN_W, ESPN_H);
    tinted.getContext('2d').putImageData(image, 0, 0);
    layout.tinted = tinted;
    layout.tintKey = key;
    return tinted;
  }

  function tintESPNPossessionColor(teamIndex, teamHex) {
    const layout = state.espn;
    const keyName = teamIndex === 0 ? 'awayTintKey' : 'homeTintKey';
    const canvasName = teamIndex === 0 ? 'awayTinted' : 'homeTinted';
    const src = teamIndex === 0 ? layout.awayColorTemplate : layout.homeColorTemplate;
    const key = teamHex + ':' + teamIndex;
    if (layout[keyName] === key && layout[canvasName]) return layout[canvasName];
    const expect = teamIndex === 0 ? [234,81,214] : [50,201,78];
    layout[canvasName] = tintSingleTemplate(src, teamHex, expect);
    layout[keyName] = key;
    return layout[canvasName];
  }

  // A linear-opacity crossfade that continues smoothly if possession changes
  // again during the transition. Draw frames until the 180 ms fade completes.
  function getESPNPossessionFade(now) {
    const e = state.espn;
    const target = state.current?.downPossession === 1 ? 1 : 0;
    if (e.visualPossession == null) {
      e.visualPossession = target;
      e.currentAwayOpacity = target === 0 ? 1 : 0;
      e.fromAwayOpacity = e.currentAwayOpacity;
      e.toAwayOpacity = e.currentAwayOpacity;
      e.fadeStart = now;
    } else {
      const progress = Math.max(0, Math.min(1, (now - e.fadeStart) / e.fadeMs));
      const ease = progress * progress * (3 - 2 * progress);
      e.currentAwayOpacity = e.fromAwayOpacity + (e.toAwayOpacity - e.fromAwayOpacity) * ease;
      if (e.visualPossession !== target) {
        e.visualPossession = target;
        e.fromAwayOpacity = e.currentAwayOpacity;
        e.toAwayOpacity = target === 0 ? 1 : 0;
        e.fadeStart = now;
      }
    }
    const progress = Math.max(0, Math.min(1, (now - e.fadeStart) / e.fadeMs));
    const eased = progress * progress * (3 - 2 * progress);
    e.currentAwayOpacity = e.fromAwayOpacity + (e.toAwayOpacity - e.fromAwayOpacity) * eased;
    e.fadeActive = progress < 1 && Math.abs(e.fromAwayOpacity - e.toAwayOpacity) > 0.001;
    return [e.currentAwayOpacity, 1 - e.currentAwayOpacity];
  }

  function drawESPNScore(bounds, score, roll) {
    const centerY = 42;
    const fontSize = 74;
    const clipTop = 21;
    const clipBottom = 64;
    const clipHeight = clipBottom - clipTop;
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const width = bounds[1] - bounds[0];
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], clipTop, width, clipHeight);
    ctx.clip();
    const labels = roll ? [roll.startScore, roll.target] : [score];
    let size = fontSize;
    for (; size > 24; size--) {
      ctx.font = font(size, 'RBCBounce');
      if (labels.every(value => ctx.measureText(String(value)).width <= width - 2)) break;
    }
    ctx.font = font(size, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const outgoing = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - outgoing));
      const next = Math.min(roll.target, outgoing + 1);
      const travel = clipHeight;
      ctx.fillText(String(outgoing), x, centerY - fraction * travel);
      if (outgoing < roll.target) ctx.fillText(String(next), x, centerY + (1 - fraction) * travel);
    }
    ctx.restore();
  }

  function drawESPNRecord(value, bounds, align = 'center') {
    if (!value) return;
    const match = /^([0-9]+-[0-9]+)(?:\s+\(([0-9]+-[0-9]+)\))?$/.exec(value);
    const overall = match ? match[1] : value;
    const conference = match ? match[2] : '';
    drawText(overall, bounds, 40, '#FFFFFF', 'RBCPixelPurl', 18,
      { maxHeight: 17, minSize: 10, align });
    if (conference) drawText(`(${conference})`, bounds, 53, '#FFFFFF', 'RBCPixelPurl', 16,
      { maxHeight: 15, minSize: 10, align });
  }

  function drawESPNTimeouts(team, remaining) {
    const xRange = team === 0 ? ESPN_LAYOUT.awayTimeouts : ESPN_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const center = (xRange[0] + xRange[1]) / 2;
    const barW = 12, barH = 4, gap = 4;
    const totalW = barW * 3 + gap * 2;
    const startX = Math.round(center - totalW / 2);
    const y = 59;
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(startX + i * (barW + gap), y, barW, barH);
    }
    ctx.restore();
  }

  function drawESPN(now = performance.now()) {
    if (!state.espn.loaded || !state.current) { state.element.style.display = 'none'; return; }
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(ESPN_SCALE, 0, 0, ESPN_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, ESPN_W, ESPN_H);
    ctx.drawImage(state.espn.backing, 0, 0);

    const fade = getESPNPossessionFade(now);
    const awayPossColor = tintESPNPossessionColor(0, state.current.away.color);
    const homePossColor = tintESPNPossessionColor(1, state.current.home.color);
    if (awayPossColor && fade[0] > 0.001) {
      ctx.save(); ctx.globalAlpha = fade[0]; ctx.drawImage(awayPossColor, 0, 0); ctx.restore();
      if (state.espn.awayOverlay) { ctx.save(); ctx.globalAlpha = fade[0]; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(state.espn.awayOverlay, 0, 0); ctx.restore(); }
    }
    if (homePossColor && fade[1] > 0.001) {
      ctx.save(); ctx.globalAlpha = fade[1]; ctx.drawImage(homePossColor, 0, 0); ctx.restore();
      if (state.espn.homeOverlay) { ctx.save(); ctx.globalAlpha = fade[1]; ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(state.espn.homeOverlay, 0, 0); ctx.restore(); }
    }

    const tinted = tintESPNColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.espn.overlayMultiply, 0, 0);
    ctx.restore();

    drawLogo(state.logos[0], ESPN_LAYOUT.awayLogo, 29, 68);
    drawLogo(state.logos[1], ESPN_LAYOUT.homeLogo, 29, 68);

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${state.current.away.name}` : state.current.away.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${state.current.home.name}` : state.current.home.name;
    drawText(awayTitle, ESPN_LAYOUT.awayTitle, 16, '#FFFFFF', 'RBCPixelPurl', 19,
      { maxHeight: 15, minSize: 10, align: 'left', xOffset: -72 });
    drawText(homeTitle, ESPN_LAYOUT.homeTitle, 16, '#FFFFFF', 'RBCPixelPurl', 19,
      { maxHeight: 15, minSize: 10, align: 'right', xOffset: 73 });
    drawESPNRecord(state.current.records[0], ESPN_LAYOUT.awayRecord, 'center');
    drawESPNRecord(state.current.records[1], ESPN_LAYOUT.homeRecord, 'center');
    drawESPNScore(ESPN_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0]);
    drawESPNScore(ESPN_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1]);

    if (state.current.down) {
      drawText(state.current.down, ESPN_LAYOUT.centerTop, 16, '#FFFFFF', 'RBCPixelPurl', 18,
        { maxHeight: 15, minSize: 11 });
    } else if (state.espn.logo) {
      ctx.drawImage(state.espn.logo, 0, 0);
    }
    drawText(state.current.clock, ESPN_LAYOUT.centerMid, 41, '#FFFFFF', 'RBCPixelPurl', 21,
      { maxHeight: 18, minSize: 12 });
    drawText(state.current.quarterText, ESPN_LAYOUT.centerBottom, 59, '#F4D91B', 'RBCPixelPurl', 20,
      { maxHeight: 16, minSize: 11 });
    drawVisibleTimeouts(drawESPNTimeouts);

    if (state.current.downPossession === 0) ctx.drawImage(state.espn.awayArrow, 0, 0);
    else ctx.drawImage(state.espn.homeArrow, 0, 0);
  }



  // Render each FOX nickname just once, then trim it to its TRUE visible
  // alpha bounds. Font metrics alone underestimate the overhang of angled
  // script letters and their stroke, which previously caused clipping.
  function foxNicknameSprite(nickname, color, angle) {
    const name = String(nickname || '').toUpperCase();
    if (!name) return null;
    const cache = state.fox.labelCache;
    const key = [name, color, angle, state.fontsReady].join('|');
    if (cache.has(key)) return cache.get(key);

    const scratch = makeCanvas(240, 150);
    const c = scratch.getContext('2d', { willReadFrequently: true });
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    // Smaller than the old 29px default and limited to 108px before rotation.
    let size = 22;
    const maxNameWidth = 108;
    let measured = 0;
    for (; size > 8; --size) {
      c.font = font(size, 'RBCSelika');
      measured = c.measureText(name).width;
      if (measured <= maxNameWidth - 8) break;
    }
    c.font = font(size, 'RBCSelika');
    measured = c.measureText(name).width;
    // Very long nicknames may need further *uniform* reduction below 8px.
    const scale = Math.min(1, (maxNameWidth - 8) / Math.max(measured, 1));
    c.translate(scratch.width / 2, scratch.height / 2);
    c.rotate(angle * Math.PI / 180);
    c.scale(scale, scale);
    c.lineWidth = 4 / scale;
    c.strokeStyle = color || '#000000';
    c.fillStyle = '#FFFFFF';
    c.strokeText(name, 0, 0);
    c.fillText(name, 0, 0);

    const pixels = c.getImageData(0, 0, scratch.width, scratch.height).data;
    let minX = scratch.width, minY = scratch.height, maxX = -1, maxY = -1;
    for (let y = 0; y < scratch.height; y++) {
      for (let x = 0; x < scratch.width; x++) {
        if (pixels[(y * scratch.width + x) * 4 + 3] === 0) continue;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
    if (maxX < 0) return null;
    // Small transparent gutter preserves the colored outline.
    const pad = 2;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(scratch.width - 1, maxX + pad);
    maxY = Math.min(scratch.height - 1, maxY + pad);
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    const sprite = makeCanvas(width, height);
    sprite.getContext('2d').drawImage(scratch, minX, minY, width, height, 0, 0, width, height);
    const data = {
      sprite, width, height, fontSize: size,
      // Real alpha center relative to the requested text anchor.
      offsetX: (minX + maxX) / 2 - scratch.width / 2,
      offsetY: (minY + maxY) / 2 - scratch.height / 2
    };
    if (cache.size >= 64) cache.clear();
    cache.set(key, data);
    return data;
  }

  // Reuse the expensive alpha silhouette across scorebug clock ticks and
  // scoring animations. Weak image keys allow old matchup art to be collected.
  const foxSilhouetteCache = new WeakMap();
  // FOX-specific composition: logos/mascot labels/rankings form ONE rotated
  // group per side. Draw ranks after the logo in black with white outlines,
  // never next to the team's name in the main colored panel.
  function drawFOXLogoGroup(img, nickname, rank, color, layout) {
    if (!img || !(img.naturalWidth || img.width)) return;
    const ctx = state.ctx;
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    const ratio = Math.min(108 / naturalW, 98 / naturalH);
    const logoW = Math.max(1, Math.round(naturalW * ratio));
    const logoH = Math.max(1, Math.round(naturalH * ratio));

    // A white alpha silhouette shifted in eight directions creates a crisp
    // outline without altering the original team logo artwork. The image
    // may be drawn every animation frame: rasterize it only on a cache miss.
    const key = logoW + 'x' + logoH;
    let variants = foxSilhouetteCache.get(img);
    if (!variants) {
      variants = new Map();
      foxSilhouetteCache.set(img, variants);
    }
    let silhouette = variants.get(key);
    if (!silhouette) {
      silhouette = makeCanvas(logoW, logoH);
      const silhouetteCtx = silhouette.getContext('2d');
      silhouetteCtx.imageSmoothingEnabled = false;
      silhouetteCtx.drawImage(img, 0, 0, logoW, logoH);
      silhouetteCtx.globalCompositeOperation = 'source-in';
      silhouetteCtx.fillStyle = '#FFFFFF';
      silhouetteCtx.fillRect(0, 0, logoW, logoH);
      variants.set(key, silhouette);
      if (variants.size > 4) variants.delete(variants.keys().next().value);
    }

    ctx.save();
    ctx.translate(layout.x, layout.y);
    ctx.rotate(layout.angle * Math.PI / 180);
    ctx.imageSmoothingEnabled = false;
    const lx = -logoW / 2;
    const ly = -logoH / 2;
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        if (dx * dx + dy * dy <= 10) ctx.drawImage(silhouette, lx + dx, ly + dy);
      }
    }
    ctx.drawImage(img, lx, ly, logoW, logoH);

    // Rank numbers use ByteBounce, while mascot nicknames keep Selika.
    // Move the black/white-outlined rank into contact with the logo's upper
    // left outline, so it appears attached instead of floating beside it.
    // The whole group is already rotated by 18 degrees.
    if (rank != null) {
      ctx.font = font(28, 'RBCBounce');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.fillStyle = '#000000';
      const text = '#' + rank;
      const x = lx + 5;
      const y = ly + 8;
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    }

    // Draw the nickname as a separate, tightly cropped, already-rotated
    // sprite. This ensures its *actual* lettering/outline cannot bleed below
    // the game canvas when the scorebug touches the bottom of the screen.
    const name = String(nickname || '').toUpperCase();
    ctx.restore(); // End the logo/ranking rotation. The caption is pre-rotated.
    const label = foxNicknameSprite(name, color, layout.angle);
    if (label) {
      const angle = layout.angle * Math.PI / 180;
      const localBelowLogo = logoH / 2 + 1;
      const anchorX = layout.x - Math.sin(angle) * localBelowLogo;
      const anchorY = layout.y + Math.cos(angle) * localBelowLogo;
      const originalX = anchorX + label.offsetX - label.width / 2;
      const originalY = anchorY + label.offsetY - label.height / 2;
      // The entire actual alpha-bounded sprite is guaranteed to stay inside
      // these limits. Reserve 22 source px (~27 display px) at the bottom.
      const safeLeft = 12, safeRight = FOX_CANVAS_W - 12;
      const safeTop = 8, safeBottom = FOX_CANVAS_H - 22;
      const x = Math.max(safeLeft,
        Math.min(safeRight - label.width, originalX));
      const y = Math.max(safeTop,
        Math.min(safeBottom - label.height, originalY));
      ctx.drawImage(label.sprite, Math.round(x), Math.round(y));
    }
  }

  // Both yellow squiggle arrows are original full-size 528x115 textures.
  // Only draw the arrow for the team currently possessing the ball; keep
  // its exact PNG coordinates without changing its placement or scaling.
  function drawFOXArrows() {
    const ctx = state.ctx;
    if (state.current.downPossession === 0) {
      if (state.fox.awayDecor) ctx.drawImage(state.fox.awayDecor, FOX_X, FOX_Y);
    } else if (state.current.downPossession === 1) {
      if (state.fox.homeDecor) ctx.drawImage(state.fox.homeDecor, FOX_X, FOX_Y);
    }
  }

  function drawFOXTimeouts(team, remaining) {
    const bounds = team === 0 ? FOX_LAYOUT.awayTimeouts : FOX_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const barW = 16, barH = 4, gap = 4;
    const groupWidth = barW * 3 + gap * 2;
    const startX = Math.round((bounds[0] + bounds[1] - groupWidth) / 2);
    const y = FOX_Y + 52; // underneath team-name / record, not the arrows
    ctx.save();
    for (let i = 0; i < 3; i++) {
      // Available timeouts are solid white; spent slots are dim white.
      // Only the user-controlled team's side shows indicators.
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.40)';
      ctx.fillRect(startX + i * (barW + gap), y, barW, barH);
    }
    ctx.restore();
  }

  // FOX uses one shared font size for both teams, chosen against a two-digit
  // reference. Thus 0, 7, 10 and 98 never cause an individual score to shrink.
  // If the game reaches triple figures, BOTH sides scale down together.
  function foxSharedScoreSize(snapshot, rolls) {
    const ctx = state.ctx;
    const width = Math.min(
      FOX_LAYOUT.awayScore[1] - FOX_LAYOUT.awayScore[0],
      FOX_LAYOUT.homeScore[1] - FOX_LAYOUT.homeScore[0]
    ) - 3;
    const amounts = [snapshot.awayScore, snapshot.homeScore];
    for (const roll of rolls) {
      if (roll) amounts.push(roll.startScore, roll.target);
    }
    const maxDigits = Math.max(2, ...amounts.map(n => String(Math.max(0, Math.floor(n))).length));
    // The widest numerals are measured, not estimated from character count.
    const reference = '8'.repeat(maxDigits);
    let size = 47;
    while (size > 15) {
      ctx.font = font(size, 'RBCRasterForge');
      if (ctx.measureText(reference).width <= width) break;
      --size;
    }
    return size;
  }

  // Each score sits inside a FIXED clip window. Old digits travel upward out
  // of that window as the next point slides in from below; there are no gaps,
  // no resetting of the animation baseline, and no per-point easing/pause.
  function drawFOXScore(bounds, score, roll, fontSize) {
    const ctx = state.ctx;
    const x = (bounds[0] + bounds[1]) / 2;
    const centerY = FOX_Y + 35;
    const top = FOX_Y + 8;
    const bottom = FOX_Y + 62;
    const travel = bottom - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], top, bounds[1] - bounds[0], travel);
    ctx.clip();
    ctx.font = font(fontSize, 'RBCRasterForge');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) {
      ctx.fillText(String(score), x, centerY);
    } else {
      const previous = Math.floor(roll.position);
      const fraction = Math.max(0, Math.min(1, roll.position - previous));
      ctx.fillText(String(previous), x, centerY - travel * fraction);
      if (previous < roll.target) {
        ctx.fillText(String(previous + 1), x, centerY + travel * (1 - fraction));
      }
    }
    ctx.restore();
  }

  function drawFOX(now = performance.now()) {
    if (!state.fox.loaded || !state.current) return;
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(FOX_SCALE, 0, 0, FOX_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, FOX_CANVAS_W, FOX_CANVAS_H);

    const tinted = tintFOXColors(state.current.away.color, state.current.home.color);
    if (tinted) ctx.drawImage(tinted, FOX_X, FOX_Y);
    ctx.drawImage(state.fox.backing, FOX_X, FOX_Y);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.fox.overlayMultiply, FOX_X, FOX_Y);
    ctx.restore();

    // Place the original arrow textures where they were designed in the PNG.
    drawFOXArrows();

    const a = state.current.away, h = state.current.home;
    drawText(a.name, FOX_LAYOUT.awayName, FOX_Y + 25, '#FFFFFF', 'RBCRasterForge', 22,
      { maxHeight: 20, minSize: 12, pad: 5 });
    drawText(h.name, FOX_LAYOUT.homeName, FOX_Y + 25, '#FFFFFF', 'RBCRasterForge', 22,
      { maxHeight: 20, minSize: 12, pad: 5 });

    // The record display already hides 0-0 teams and conference 0-0.
    if (state.current.records[0]) {
      drawText(state.current.records[0], FOX_LAYOUT.awayRecord, FOX_Y + 44,
        '#FFFFFF', 'RBCRasterForge', 14, { maxHeight: 13, minSize: 9 });
    }
    if (state.current.records[1]) {
      drawText(state.current.records[1], FOX_LAYOUT.homeRecord, FOX_Y + 44,
        '#FFFFFF', 'RBCRasterForge', 14, { maxHeight: 13, minSize: 9 });
    }

    // Shared point size: neither the home nor away score shrinks at 10.
    // Roll positions come from the existing 145 ms/point game animation.
    const foxScoreSize = foxSharedScoreSize(state.current, state.scoreRolls);
    drawFOXScore(FOX_LAYOUT.awayScore, state.current.awayScore, state.scoreRolls[0], foxScoreSize);
    drawFOXScore(FOX_LAYOUT.homeScore, state.current.homeScore, state.scoreRolls[1], foxScoreSize);

    drawVisibleTimeouts(drawFOXTimeouts);

    // New compact FOX backing: footer spans y=71..98 in source coordinates.
    // Keep all three labels centered vertically within its 27px interior.
    // Sizes are FOX-only; CW/ABC/ESPN are unchanged.
    const foxFooterY = FOX_Y + 83;
    drawText(state.current.quarterText, FOX_LAYOUT.footerQuarter, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 19, { maxHeight: 19, minSize: 13, pad: 2 });
    drawText(state.current.clock, FOX_LAYOUT.footerClock, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 20, { maxHeight: 19, minSize: 13, pad: 2 });
    drawText(state.current.down || '', FOX_LAYOUT.footerDown, foxFooterY,
      '#FFFFFF', 'RBCPixelPurl', 19, { maxHeight: 19, minSize: 12, pad: 2 });

    // Outward logo clusters render AFTER all the scorebug UI so they remain
    // above the bar and the special text remains above each logo.
    drawFOXLogoGroup(state.logos[0], a.teamtext || a.name, state.ranks[0], a.color, FOX_LAYOUT.awayLogo);
    drawFOXLogoGroup(state.logos[1], h.teamtext || h.name, state.ranks[1], h.color, FOX_LAYOUT.homeLogo);
  }


  // Keep scores centered in stationary 40px windows. The old number rolls out
  // above as the incoming score rolls in from below, one point at a time.
  function drawCBSScore(bounds, score, roll, fontSize) {
    const ctx = state.ctx;
    const centerX = (bounds[0] + bounds[1]) / 2;
    const centerY = 25;
    const top = 2, bottom = 44;
    const travel = bottom - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds[0], top, bounds[1] - bounds[0], travel);
    ctx.clip();
    ctx.font = font(fontSize, 'RBCBounce');
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!roll) ctx.fillText(String(score), centerX, centerY);
    else {
      const previous = Math.floor(roll.position);
      const t = Math.max(0, Math.min(1, roll.position - previous));
      ctx.fillText(String(previous), centerX, centerY - t * travel);
      if (previous < roll.target)
        ctx.fillText(String(previous + 1), centerX, centerY + (1-t) * travel);
    }
    ctx.restore();
  }

  function cbsSharedScoreSize() {
    const bounds = [CBS_LAYOUT.awayScore, CBS_LAYOUT.homeScore];
    const availableWidth = Math.min(...bounds.map(b => b[1] - b[0])) - 3;
    const numbers = [state.current.awayScore, state.current.homeScore];
    for (const r of state.scoreRolls) if (r) numbers.push(r.startScore, r.target);
    const digitCount = Math.max(2, ...numbers.map(n => String(n).length));
    const sample = '8'.repeat(digitCount);
    const ctx = state.ctx;
    let size = 42;
    while (size > 15) {
      ctx.font = font(size, 'RBCBounce');
      if (ctx.measureText(sample).width <= availableWidth) break;
      size--;
    }
    return size;
  }

  function drawCBSRecord(record, bounds, rightSide) {
    if (!record) return;
    // CBS uses only the season line in its compact team panel.
    const season = record.split(' ')[0];
    drawText(season, bounds, 42, '#FFFFFF', 'RBCPixelPurl', 11,
      { minSize: 8, maxHeight: 10, pad: 1, align: 'center' });
  }

  function drawCBSTimeouts(team, remaining) {
    const bounds = team === 0 ? CBS_LAYOUT.awayTimeouts : CBS_LAYOUT.homeTimeouts;
    const count = Math.max(0, Math.min(3, Math.floor(numeric(remaining, 0))));
    const ctx = state.ctx;
    const width = 13, gap = 4;
    const start = Math.round((bounds[0] + bounds[1] - (width*3 + gap*2))/2);
    ctx.save();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < count ? '#FFFFFF' : 'rgba(255,255,255,0.32)';
      ctx.fillRect(start + i * (width + gap), 42, width, 3);
    }
    ctx.restore();
  }

  function drawCBS(now = performance.now()) {
    if (!state.cbs.loaded || !state.current) return;
    advanceScoreRolls(now, SCORE_STEP_MS);
    const ctx = state.ctx;
    ctx.setTransform(CBS_SCALE, 0, 0, CBS_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, CBS_W, CBS_H);

    const curr = state.current;
    const tinted = tintCBSColors(curr.away.color, curr.home.color, curr.downPossession);
    ctx.drawImage(state.cbs.backing, 0, 0);
    if (tinted) ctx.drawImage(tinted, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(state.cbs.overlayMultiply, 0, 0);
    ctx.restore();

    const awayTitle = state.ranks[0] != null ? `#${state.ranks[0]} ${curr.away.name}` : curr.away.name;
    const homeTitle = state.ranks[1] != null ? `#${state.ranks[1]} ${curr.home.name}` : curr.home.name;
    drawText(awayTitle, CBS_LAYOUT.awayName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
      {minSize:9, maxHeight:13, pad:1, align:'left', xOffset:-39});
    drawText(homeTitle, CBS_LAYOUT.homeName, 9, '#FFFFFF', 'RBCPixelPurl', 14,
      {minSize:9, maxHeight:13, pad:1, align:'right', xOffset:38});
    // Give each team logo about 20% more height and a little more width,
    // while keeping it inside its outer team-colored section.
    drawLogo(state.logos[0], CBS_LAYOUT.awayLogo, 19, 49);
    drawLogo(state.logos[1], CBS_LAYOUT.homeLogo, 19, 49);
    drawCBSRecord(curr.records[0], CBS_LAYOUT.awayRecord, false);
    drawCBSRecord(curr.records[1], CBS_LAYOUT.homeRecord, true);

    const scoreSize = cbsSharedScoreSize();
    drawCBSScore(CBS_LAYOUT.awayScore, curr.awayScore, state.scoreRolls[0], scoreSize);
    drawCBSScore(CBS_LAYOUT.homeScore, curr.homeScore, state.scoreRolls[1], scoreSize);
    drawVisibleTimeouts(drawCBSTimeouts);

    if (curr.down) {
      drawText(curr.down, CBS_LAYOUT.down, 13, '#FFFFFF', 'RBCPixelPurl', 16,
        {minSize:11, maxHeight:17, pad:4});
    } else if (state.cbs.logo) {
      // cbs.png is an artwork-sized asset positioned to cover the center
      // down-and-distance area during kickoffs, PATs and other dead-ball states.
      ctx.drawImage(state.cbs.logo, 0, 0);
    }
    drawText(curr.quarterText, CBS_LAYOUT.quarter, 36, '#FFFFFF', 'RBCPixelPurl', 15,
      {minSize:11, maxHeight:15, pad:2});
    drawText(curr.clock, CBS_LAYOUT.clock, 36, '#FFFFFF', 'RBCPixelPurl', 15,
      {minSize:11, maxHeight:15, pad:2});
  }


  // An NBC ticker always retracts before appearing on the new possession side.
  // No down-and-distance (PAT/kickoff) leaves it fully hidden.
  function updateNBCTicker(now, desired) {
    const t=state.nbc.ticker;
    const smooth=x=>x*x*(3-2*x);
    if (t.phase==='hidden') {
      if (desired!==null) {t.phase='rising';t.side=desired;t.start=now;}
    } else if (t.phase==='shown' && desired!==t.side) {
      t.phase='lowering';t.start=now;
    } else if (t.phase==='rising' && desired!==t.side) {
      // Start retracting from its *current* partial height, avoiding a jump.
      const progress=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_UP_MS));
      t.phase='lowering';
      t.start=now-(1-smooth(progress))*NBC_TICKER_DOWN_MS;
    }
    if (t.phase==='rising') {
      const p=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_UP_MS));
      t.offset=NBC_TICKER_H*(1-smooth(p));
      if (p===1) {t.offset=0;t.phase='shown';}
    } else if (t.phase==='lowering') {
      const p=Math.min(1,Math.max(0,(now-t.start)/NBC_TICKER_DOWN_MS));
      t.offset=NBC_TICKER_H*smooth(p);
      if (p===1) {
        t.offset=NBC_TICKER_H;
        t.phase='pause';t.start=now;
      }
    } else if (t.phase==='pause') {
      t.offset=NBC_TICKER_H;
      if (now-t.start >= NBC_TICKER_SWITCH_MS) {
        t.side=desired;
        if (desired===null) {t.phase='hidden';t.side=null;}
        else {t.phase='rising';t.start=now;}
      }
    } else {
      t.offset=t.phase==='shown'?0:NBC_TICKER_H;
    }
    t.active=t.phase!=='hidden' && t.phase!=='shown';
    return t;
  }

  function drawNBCTicker(now) {
    const nbc = state.nbc, curr = state.current;
    const desired = curr.down ? curr.downPossession : null;
    const t = updateNBCTicker(now, desired);
    if (t.side === null || t.offset >= NBC_TICKER_H) return;
    const ctx = state.ctx;
    // Away ticker moves two *source* pixels toward the center.
    // Home remains flush with its original outer right edge.
    const x = t.side === 1 ? NBC_W - NBC_TICKER_W : 2;
    const y = NBC_TICKER_Y + t.offset;
    const color = t.side === 0 ? curr.away.color : curr.home.color;
    const tinted = nbcTickerColor(color);

    ctx.save();
    // Clip the animated ticker to its own static 11px window. Its visible
    // 9px body now joins the main bar without a seam during its shown state.
    ctx.beginPath();
    ctx.rect(x, NBC_TICKER_Y, NBC_TICKER_W, NBC_TICKER_H);
    ctx.clip();

    ctx.save();
    if (t.side === 0) {
      // Flip both source layers in place, retaining the +2px away shift.
      ctx.translate(x + NBC_TICKER_W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(tinted, 0, y);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(nbc.tickerOverlay, 0, y);
    } else {
      ctx.drawImage(tinted, x, y);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(nbc.tickerOverlay, x, y);
    }
    ctx.restore();

    // Text stays readable (never mirrored) as the ticker slides up or down.
    drawText(curr.down, [x + 8, x + NBC_TICKER_W - 8], y + 5,
      '#FFFFFF', 'RBCPixelPurl', 9, {maxHeight:8, minSize:7, pad:7});
    ctx.restore();
  }

  function drawNBCScore(bounds,score,roll,size) {
    const ctx=state.ctx;
    const x=(bounds[0]+bounds[1])/2;
    const centerY=29,top=6,bottom=51,height=bottom-top;
    ctx.save();
    ctx.beginPath();ctx.rect(bounds[0],top,bounds[1]-bounds[0],height);ctx.clip();
    ctx.font=font(size,'RBCBounce');
    ctx.fillStyle='#FFFFFF';ctx.textBaseline='middle';ctx.textAlign='center';
    if (!roll) ctx.fillText(String(score),x,centerY);
    else {
      const n=Math.floor(roll.position),p=Math.max(0,Math.min(1,roll.position-n));
      ctx.fillText(String(n),x,centerY-p*height);
      if (n<roll.target) ctx.fillText(String(n+1),x,centerY+(1-p)*height);
    }
    ctx.restore();
  }

  function nbcSharedScoreFont() {
    const ctx=state.ctx;
    const numbers=[state.current.awayScore,state.current.homeScore];
    for (const r of state.scoreRolls) if (r) numbers.push(r.startScore,r.target);
    const sample='8'.repeat(Math.max(2,...numbers.map(n=>String(n).length)));
    let size=51;
    while (size>20) {
      ctx.font=font(size,'RBCBounce');
      if (ctx.measureText(sample).width<=60) break;
      size--;
    }
    return size;
  }

  function drawNBCTimeouts(team,remaining) {
    const range=team===0?NBC_LAYOUT.awayTimeouts:NBC_LAYOUT.homeTimeouts;
    const center=(range[0]+range[1])/2;
    const count=Math.max(0,Math.min(3,Math.floor(numeric(remaining,0))));
    const w=17,gap=6,start=Math.round(center-(w*3+gap*2)/2);
    const ctx=state.ctx;
    ctx.save();
    for (let i=0;i<3;i++) {
      ctx.fillStyle=i<count?'#FFFFFF':'rgba(255,255,255,0.27)';
      ctx.fillRect(start+i*(w+gap),55,w,3);
    }
    ctx.restore();
  }

  function drawNBC(now=performance.now()) {
    if (!state.nbc.loaded || !state.current) return;
    const nbc=state.nbc,curr=state.current,ctx=state.ctx;
    advanceScoreRolls(now,SCORE_STEP_MS);
    // Main NBC art begins below the transparent ticker gutter.
    ctx.setTransform(NBC_SCALE,0,0,NBC_SCALE,0,NBC_TICKER_ABOVE * NBC_SCALE);
    ctx.imageSmoothingEnabled=false;
    ctx.clearRect(0,-NBC_TICKER_ABOVE,NBC_W,NBC_H+NBC_TICKER_ABOVE);
    const tinted=tintNBCColors(curr.away.color,curr.home.color);
    if (tinted) ctx.drawImage(tinted,0,0);
    ctx.drawImage(nbc.backing,0,0);
    ctx.save();
    ctx.globalCompositeOperation='multiply';
    ctx.drawImage(nbc.overlayMultiply,0,0);
    ctx.restore();

    drawLogo(state.logos[0],NBC_LAYOUT.awayLogo,5,51);
    drawLogo(state.logos[1],NBC_LAYOUT.homeLogo,5,51);

    // NBC displays ranks without the '#' prefix.
    const awayTitle=state.ranks[0]!=null?`${state.ranks[0]} ${curr.away.name}`:curr.away.name;
    const homeTitle=state.ranks[1]!=null?`${state.ranks[1]} ${curr.home.name}`:curr.home.name;
    drawText(awayTitle,NBC_LAYOUT.awayTitle,22,'#FFFFFF','RBCPixelPurl',18,
      {minSize:10,maxHeight:16,pad:2});
    drawText(homeTitle,NBC_LAYOUT.homeTitle,22,'#FFFFFF','RBCPixelPurl',18,
      {minSize:10,maxHeight:16,pad:2});
    if (curr.records[0]) drawText(curr.records[0],NBC_LAYOUT.awayRecord,42,'#FFFFFF','RBCPixelPurl',16,
      {minSize:10,maxHeight:13,pad:2});
    if (curr.records[1]) drawText(curr.records[1],NBC_LAYOUT.homeRecord,42,'#FFFFFF','RBCPixelPurl',16,
      {minSize:10,maxHeight:13,pad:2});

    const scoreFont=nbcSharedScoreFont();
    drawNBCScore(NBC_LAYOUT.awayScore,curr.awayScore,state.scoreRolls[0],scoreFont);
    drawNBCScore(NBC_LAYOUT.homeScore,curr.homeScore,state.scoreRolls[1],scoreFont);
    drawText(curr.clock,NBC_LAYOUT.clock,34,'#FFFFFF','RBCPixelPurl',21,
      {minSize:13,maxHeight:19,pad:0});
    drawText(curr.quarterText,NBC_LAYOUT.quarter,51,'#FFFFFF','RBCPixelPurl',18,
      {minSize:12,maxHeight:17,pad:0});
    drawVisibleTimeouts(drawNBCTimeouts);
    const arrow=curr.downPossession===0?nbcArrow(0,curr.away.color):nbcArrow(1,curr.home.color);
    if (arrow) ctx.drawImage(arrow,0,0);
    // Ticker is the LAST layer, above backing, tint, shading, logos and text.
    drawNBCTicker(now);
  }

  function requestRollFrame() {
    if (state.animationFrame !== null || state.stopped || !state.current ||
        !(state.scoreRolls.some(Boolean) || (state.current.scorebug === 'espn' && state.espn.fadeActive) ||
          (state.current.scorebug === 'nbc' && state.nbc.ticker.active))) return;
    state.animationFrame = requestAnimationFrame(now => {
      state.animationFrame = null;
      if (state.stopped || !state.current) return;
      if (!SCOREBUG_ANIMATION_MS || !Number.isFinite(state.lastAnimationPaint) ||
          now - state.lastAnimationPaint >= SCOREBUG_ANIMATION_MS - 1) {
        draw(now);
        state.lastAnimationPaint = now;
      }
      requestRollFrame();
    });
  }

  function draw(now = performance.now()) {
    if (!state.element || !state.ctx || !state.current) return;
    const selected = str(state.current.scorebug).toLowerCase();
    if (selected === 'cw') drawCW(now);
    else if (selected === 'abc') drawABC(now);
    else if (selected === 'espn') drawESPN(now);
    else if (selected === 'fox') drawFOX(now);
    else if (selected === 'cbs') drawCBS(now);
    else if (selected === 'nbc') drawNBC(now);
    else state.element.style.display = 'none';
  }

  function getVisibleSize() {
    const selected = str(state.current?.scorebug).toLowerCase();
    if (selected === 'abc') return [ABC_RENDER_W, RENDER_H];
    if (selected === 'espn') return [ESPN_RENDER_W, RENDER_H];
    if (selected === 'fox') return [FOX_RENDER_W, FOX_RENDER_H];
    if (selected === 'cbs') return [CBS_RENDER_W, RENDER_H];
    if (selected === 'nbc') return [NBC_RENDER_W, NBC_CANVAS_H];
    return [RENDER_W, RENDER_H];
  }

  function syncPosition(gameCanvas) {
    const rect = gameCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) { state.element.style.display = 'none'; return; }
    state.element.style.display = 'block';
    const [nativeWidth, nativeHeight] = getVisibleSize();
    if (state.element.width !== nativeWidth || state.element.height !== nativeHeight) {
      state.element.width = nativeWidth;
      state.element.height = nativeHeight;
      state.ctx = state.element.getContext('2d', { alpha: true });
      state.ctx.imageSmoothingEnabled = false;
    }
    // Desktop: preserve exactly the original native 1.5x scorebug dimensions.
    // Mobile WebView: fit the scorebug to the *visible game*, not the canvas
    // backing-store pixels (which can be extremely large on high-DPI phones).
    const hasCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    const touchMobile = hasCoarsePointer || (navigator.maxTouchPoints > 0 &&
      /Android|iPhone|iPad|iPod|Mobile|; wv\b/i.test(navigator.userAgent || ''));
    const viewport = window.visualViewport;
    const viewportWidth = viewport && viewport.width > 0 ? viewport.width : window.innerWidth;
    const viewportHeight = viewport && viewport.height > 0 ? viewport.height : window.innerHeight;
    const usableWidth = Math.min(rect.width, viewportWidth || rect.width);
    const usableHeight = Math.min(rect.height, viewportHeight || rect.height);
    let scale = Math.min(1, rect.width / nativeWidth);
    if (touchMobile) {
      // Use the main scorebar (not the FOX wings/NBC ticker) for the height cap.
      // Keep the mobile bar compact relative to the visible gameplay area.
      const mainHeight = RENDER_H;
      scale = Math.min(scale, (usableWidth * 0.38) / nativeWidth,
        (usableHeight * 0.13) / mainHeight);
    }
    scale = Math.max(0.01, scale);
    const bugWidth = nativeWidth * scale;
    const bugHeight = nativeHeight * scale;
    const el = state.element.style;
    const visibleLeft = touchMobile ? Math.max(rect.left, 0) : rect.left;
    const visibleRight = touchMobile ? Math.min(rect.right, viewportWidth || rect.right) : rect.right;
    const centerX = visibleRight > visibleLeft ? (visibleLeft + visibleRight) / 2 : rect.left + rect.width / 2;
    if (str(state.current?.scorebug).toLowerCase() === 'fox') {
      // The logo wings are outside the centered main FOX bar.
      el.left = Math.round(centerX - bugWidth / 2) + 'px';
    } else {
      el.left = Math.round(centerX - bugWidth / 2) + 'px';
    }
    const visibleBottom = touchMobile ? Math.min(rect.bottom, viewportHeight || rect.bottom) : rect.bottom;
    el.top = Math.round(visibleBottom - bugHeight) + 'px';
    el.width = bugWidth.toFixed(2) + 'px';
    el.height = bugHeight.toFixed(2) + 'px';
  }

  function tick() {
    if (state.stopped || !state.element) return;
    // SIMPLE lets the game's native Draw GUI function render the black scorebar.
    if (simpleModeSelected()) {
      state.element.style.display = 'none';
      state.current = null;
      resetScoreAnimations();
      return;
    }
    const gameCanvas = pickCanvas();
    const controller = instance(0x00000069);
    const manager = instance(0x00000062);
    if (!controller || !manager || manager.gmlgamepractice || !gameCanvas) {
      state.element.style.display = 'none';
      state.current = null;
      state.matchup = '';
      state.fixtureRecords = null;
      resetScoreAnimations();
      return;
    }
    state.current = gameSnapshot(controller, manager);
    if (!state.current) {
      state.element.style.display = 'none';
      resetScoreAnimations();
      return;
    }
    const selectedStyle = str(state.current.scorebug).toLowerCase();
    if (!['cw', 'abc', 'espn', 'fox', 'cbs', 'nbc'].includes(selectedStyle)) {
      state.element.style.display = 'none';
      trackScoreChanges(state.current, performance.now());
      return;
    }
    // No art downloads during menu navigation or dynasty Continue.
    // In online mode the match bridge explicitly preloads this art; hide the
    // scoreboard until the entire native game has passed its two-peer ready
    // handshake, rather than painting over the full-screen loading overlay.
    startAssetsFor(selectedStyle);
    trackScoreChanges(state.current, performance.now());
    if(window.RBC27H2HGameplay?.suppressScorebug){
      state.element.style.display = 'none';
      return;
    }
    // Avoid showing a blank or stale renderer before its art finishes loading.
    if ((selectedStyle === 'cw' && !state.cw.loaded) ||
        (selectedStyle === 'abc' && !state.abc.loaded) ||
        (selectedStyle === 'espn' && !state.espn.loaded) ||
        (selectedStyle === 'fox' && !state.fox.loaded) ||
        (selectedStyle === 'cbs' && !state.cbs.loaded) ||
        (selectedStyle === 'nbc' && !state.nbc.loaded)) {
      state.element.style.display = 'none';
      return;
    }
    const wasVisible = state.element.style.display === 'block';
    syncPosition(gameCanvas);
    if (SKIP_UNCHANGED_FRAMES) {
      // The displayed clock changes once per second. Avoid rebuilding 2D layers
      // 10 times per second on desktop as well as Android.
      // Keep every score-roll/possession/ticker animation at its normal speed.
      const animating = state.scoreRolls.some(Boolean) ||
        (state.current.scorebug === 'espn' && state.espn.fadeActive) ||
        (state.current.scorebug === 'nbc' && state.nbc.ticker.active);
      const frameKey = JSON.stringify([
        state.matchup, state.current, state.ranks,
        state.logos.map(img => img ? img.src : ''),
        state.fontsReady,
        state.cw.loaded, state.abc.loaded, state.espn.loaded,
        state.fox.loaded, state.cbs.loaded, state.nbc.loaded,
        state.element.width, state.element.height,
        state.element.style.width, state.element.style.height
      ]);
      if (wasVisible && !animating && frameKey === state.lastFrameKey) {
        requestRollFrame();
        return;
      }
      state.lastFrameKey = frameKey;
    }
    draw();
    requestRollFrame();
  }

  const overlay = document.createElement('canvas');
  overlay.width = RENDER_W;
  overlay.height = RENDER_H;
  overlay.id = 'rbc-scorebug';
  Object.assign(overlay.style, {
    position: 'fixed', left: '0px', top: '0px', width: '0px', height: '0px',
    zIndex: '2147483646', pointerEvents: 'none', display: 'none',
    userSelect: 'none', imageRendering: 'pixelated'
  });
  const attach = () => { if (!overlay.isConnected) (document.body || document.documentElement).appendChild(overlay); };
  attach();
  state.element = overlay;
  state.ctx = overlay.getContext('2d', { alpha: true });
  state.ctx.imageSmoothingEnabled = false;

  // The hub and Continue/load screens must not decode all six broadcasts
  // up front. Defer fonts/lookup and each art stack until a live game actually
  // selects that broadcast. One-time guards prevent duplicate requests.
  let scorebugCoreStarted = false;
  let scorebugLookupPromise = null;
  let scorebugFontsPromise = null;
  const scorebugStylePromises = new Map();
  function startAssetsFor(style) {
    if (!scorebugCoreStarted) {
      scorebugCoreStarted = true;
      scorebugLookupPromise = loadLookup();
      scorebugFontsPromise = loadFonts();
    }
    if (scorebugStylePromises.has(style)) return;
    const loaders = {
      cw: loadCWAssets, abc: loadABCAssets, espn: loadESPNAssets,
      fox: loadFOXAssets, cbs: loadCBSAssets, nbc: loadNBCAssets
    };
    if (!Object.prototype.hasOwnProperty.call(loaders, style)) return;
    const pending = Promise.resolve().then(() => loaders[style]()).then(() => {
      if (!state[style]?.loaded)
        throw new Error(style.toUpperCase() + ' scorebug assets unavailable: ' +
          (state[style]?.loadError || 'missing required artwork'));
    });
    // Normal offline gameplay starts this without awaiting a promise.
    // A failed asset can be retried by online startup without reloading
    // or rebuilding the other successful broadcast graphics.
    scorebugStylePromises.set(style, pending);
    pending.catch(() => {
      if(scorebugStylePromises.get(style)===pending)
        scorebugStylePromises.delete(style);
    });
  }
  async function prepareOnlineMatch(style, awayUid, homeUid) {
    const selected = str(style).toLowerCase();
    if (!['cw','abc','espn','fox','cbs','nbc'].includes(selected))
      throw new Error('Unsupported online scorebug: ' + selected);
    startAssetsFor(selected);
    await Promise.all([scorebugLookupPromise, scorebugFontsPromise,
      scorebugStylePromises.get(selected)]);
    if (!state.rows.size) {
      // Transient lookup failure must not be cached for an entire match.
      scorebugLookupPromise = loadLookup();
      await scorebugLookupPromise;
    }
    const ids = [awayUid,homeUid].map(String);
    const logos = await Promise.all(ids.map(async uid => {
      const row = state.rows.get(uid);
      if (!row) throw new Error('Missing team data for online UID ' + uid);
      const filenames = logoCandidates({logo:row.logo});
      if (filenames.length !== 1)
        throw new Error('Missing canonical logo for ' + (row.name || uid));
      return loadTeamLogo(filenames[0]);
    }));
    if (logos.some(img => !(img.naturalWidth || img.width)))
      throw new Error('Online scoreboard team logo has no decoded pixels');
    return {network:selected,teams:ids,logos:true};
  }
  state.timer = setInterval(tick, UPDATE_MS);
  window.addEventListener('resize', tick);
  window.addEventListener('scroll', tick, { passive: true });

  function setForcedScorebug(value) {
    state.forcedScorebug = value == null ? '' : str(value).toLowerCase();
    tick();
    if (state.forcedScorebug === 'espn' && !state.espn.loaded) {
      console.warn('[Scorebug] ESPN selected, but artwork not loaded:', state.espn.loadError || 'still loading');
    }
    if (state.forcedScorebug === 'cbs' && !state.cbs.loaded) {
      console.warn('[Scorebug] CBS selected, but artwork not loaded:', state.cbs.loadError || 'still loading');
    }
    if (state.forcedScorebug === 'nbc' && !state.nbc.loaded) {
      console.warn('[Scorebug] NBC selected, but artwork not loaded:', state.nbc.loadError || 'still loading');
    }
    return state.forcedScorebug || '(live game selection)';
  }

  window.RBCScorebug = {
    build: SCOREBUG_BUILD,
    get debug() { return state.debug; },
    set debug(value) { state.debug = !!value; },
    get active() { return !!state.current; },
    get matchup() { return state.matchup; },
    get forced() { return state.forcedScorebug || ''; },
    force(value) { return setForcedScorebug(value); },
    forceScorebug(value) { return setForcedScorebug(value); },
    clearForce() { return setForcedScorebug(''); },
    prepareOnlineMatch,
    inspect() {
      return {
        build: SCOREBUG_BUILD,
        canvasSize: [overlay.width, overlay.height],
        displaySize: [overlay.style.width, overlay.style.height],
        scorebugStyle: simpleModeSelected() ? 'simple' : 'rbc27',
        abcLayout: { sourceHeight: ABC_H, visibleHeight: RENDER_H, bufferWidth: ABC_RENDER_W, bufferHeight: RENDER_H,
          scoreCenters: [ABC_LAYOUT.awayScore, ABC_LAYOUT.homeScore].map(([l, r]) => (l + r) / 2),
          rollMillisecondsPerPoint: ABC_SCORE_STEP_MS },
        cwCornerMask: 'matches colors.png alpha',
        game: state.current,
        recordDiagnostics: state.recordDiagnostics,
        fixtureRecordEntries: state.fixtureRecords?.size ?? null,
        ranks: [...state.ranks],
        logoLoaded: state.logos.map(Boolean),
        rows: state.rows.size,
        cwLoaded: state.cw.loaded,
        cwAssets: state.cw.lastAssetNames,
        abcLoaded: state.abc.loaded,
        abcAssets: state.abc.lastAssetNames,
        espnLoaded: state.espn.loaded,
        espnAssets: state.espn.lastAssetNames,
        espnLoadError: state.espn.loadError,
        foxLoaded: state.fox.loaded,
        foxAssets: state.fox.lastAssetNames,
        foxLoadError: state.fox.loadError,
        cbsLoaded: state.cbs.loaded,
        cbsAssets: state.cbs.lastAssetNames,
        cbsLoadError: state.cbs.loadError,
        nbcLoaded: state.nbc.loaded,
        nbcAssets: state.nbc.lastAssetNames,
        nbcLoadError: state.nbc.loadError,
        nbcLayout: {sourceSize:[NBC_W,NBC_H], displaySize:[NBC_RENDER_W,RENDER_H],
          tickerCanvasHeight:NBC_CANVAS_H, tickerAboveMain:NBC_TICKER_ABOVE,
          tickerTopSourceY:NBC_TICKER_Y, tickerScale:NBC_SCALE,
          awayTickerInset:2,
          tickerSourceSize:[NBC_TICKER_W,NBC_TICKER_H], ticker: {...state.nbc.ticker},
          recoloredCounts: state.nbc.recoloredCounts},
        cbsLayout: {sourceSize:[CBS_W,CBS_H], displaySize:[CBS_RENDER_W,RENDER_H],
          recoloredCounts: state.cbs.recoloredCounts,
          centers:[(CBS_LAYOUT.awayScore[0]+CBS_LAYOUT.awayScore[1])/2,
            (CBS_LAYOUT.homeScore[0]+CBS_LAYOUT.homeScore[1])/2]},
        foxLayout: { mainSourceSize: [FOX_W, FOX_MAIN_H], mainDisplaySize: [FOX_MAIN_RENDER_W, RENDER_H],
          fullCanvasSize: [FOX_RENDER_W, FOX_RENDER_H], arrowsAtOriginalCoordinates: true,
          awayScoreCenter: (FOX_LAYOUT.awayScore[0] + FOX_LAYOUT.awayScore[1]) / 2 - FOX_X,
          homeScoreCenter: (FOX_LAYOUT.homeScore[0] + FOX_LAYOUT.homeScore[1]) / 2 - FOX_X },
        selectedRenderer: state.current?.scorebug || null,
        visible: state.element?.style.display === 'block',
        scorebugCanvasCount: document.querySelectorAll('canvas#rbc-scorebug').length,
        humanTeam: state.current?.humanTeam,
        humanTimeouts: state.current?.humanTimeouts,
        forcedScorebug: state.forcedScorebug,
        autoScorebug: selectedScorebug(instance(0x00000069)),
        allSecMatch: isAllSecMatch(instance(0x00000069)),
        matchupConferences: (() => {
          const controller = instance(0x00000069);
          return controller?.gmlteam?.map(team => ({
            uid: mapGet(team, 'uid'),
            name: mapGet(team, 'name'),
            conference: mapGet(team, 'conference')
          })) || [];
        })(),
        controllerScorebug: str(instance(0x00000069)?.gmlscorebug || ''),
        windowScorebug: str(window.scorebug || ''),
        broadcastSelector: window.RBCBroadcast || null,
        liveScorebug: str(instance(0x00000069)?.gmlscorebug || window.scorebug || ''),
        scoreRolls: state.scoreRolls.map(r => r && ({
          from: Math.floor(r.position),
          to: Math.min(r.target, Math.floor(r.position) + 1),
          target: r.target,
          position: r.position,
          remaining: r.target - r.position
        }))
      };
    },
    refresh() {
      state.fixtureRecords = null;
      state.matchup = '';
      state.cw.tintKey = '';
      state.abc.tintKey = '';
      state.espn.tintKey = '';
      state.espn.awayTintKey = '';
      state.espn.homeTintKey = '';
      state.espn.visualPossession = null;
      state.espn.fadeActive = false;
      state.fox.tintKey = '';
      state.fox.labelCache.clear();
      state.cbs.tintKey = '';
      state.nbc.tintKey = '';
      state.nbc.tickerTintKey = '';
      state.nbc.arrowTintKeys = ['', ''];
      resetNBCTicker();
      resetScoreAnimations();
      tick();
    },
    destroy() {
      state.stopped = true;
      cancelRollFrame();
      clearInterval(state.timer);
      window.removeEventListener('resize', tick);
      window.removeEventListener('scroll', tick);
      overlay.remove();
      if (window.RBCScorebug === this) delete window.RBCScorebug;
    }
  };

  window.forceScorebug = value => window.RBCScorebug?.force(value);
  console.info('[Scorebug]', SCOREBUG_BUILD, 'loaded (CW/ABC/ESPN/FOX/CBS/NBC)');
})();
