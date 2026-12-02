/* RBC27 Android browser/PWA frame pacing.
 * The stock GameMaker runner schedules setTimeout(remaining delay) followed
 * by requestAnimationFrame. Once Android's touch boost expires this double
 * wait frequently misses the display's next VSYNC. The shipped Android APK
 * already patches that native loop; apply the same principle to web builds.
 *
 * Runs ONLY on Android. Patches the two public GameMaker function globals
 * before GameMaker_Init; does not alter touch events, simulation variables,
 * roster data, audio, or desktop/iOS frame scheduling.
 */
(function (root) {
  'use strict';
  if (!root || !/Android/i.test((root.navigator && root.navigator.userAgent) || '') ||
      root.__RBC27WebFramePacing ||
      typeof root.rbc27AndroidRequestFrame === 'function') return;

  // The stock game requests preserveDrawingBuffer for its 480x270 WebGL
  // gameplay surface. Android Chromium must retain/copy that backbuffer on
  // every frame even though GameMaker paints the complete scene again.
  // Turn preservation off BEFORE GameMaker_Init creates the context.
  // Gameplay field atlases, helmet sprites, and broadcast overlays use their
  // own textures/canvases; none require reading the previous screen buffer.
  // Do not change the APK or desktop/iOS WebGL configuration.
  var webglBufferOptimized = false;
  if (root.JSON_game && root.JSON_game.Options &&
      root.JSON_game.Options.WebGLPreserveDrawingBuffer) {
    root.JSON_game.Options.WebGLPreserveDrawingBuffer = 0;
    webglBufferOptimized = true;
  }

  var originalLoop = root._9E3, originalStep = root._EE3;
  var entry = 'function _9E3() {\n  if (_UD3 != 3) window.requestAnimFrame(_9E3);';
  var scheduler = [
    '  if (_XU1 > 4) {',
    '    setTimeout(function () {',
    '      if (window._7E3) {',
    '        window._7E3(_9E3);',
    '      } else {',
    '      }',
    '    }, _XU1);',
    '  } else {',
    '    if (window._7E3) {',
    '      window._7E3(_9E3);',
    '    } else {',
    '      window.postMessage("yyRequestAnimationFrame", "*");',
    '    }',
    '  }'
  ].join('\n');
  function warn(message) {
    if (root.console && root.console.warn)
      root.console.warn('[RBC27 Android pacing] ' + message);
  }
  if (typeof originalLoop !== 'function' || typeof originalStep !== 'function') {
    warn('GameMaker loop not available; retaining native scheduler');
    return;
  }
  var loopSource = Function.prototype.toString.call(originalLoop);
  var stepSource = Function.prototype.toString.call(originalStep);
  if (loopSource.indexOf(entry) !== 0 ||
      stepSource.indexOf('function _EE3() {') !== 0 ||
      stepSource.split(scheduler).length !== 2) {
    warn('GameMaker scheduler signature changed; retaining native scheduler');
    return;
  }

  // Keep every other part of the original engine functions byte-for-byte.
  // Rendering and game logic remain the same; only next-frame scheduling
  // and a maximum 60-update cadence on high-refresh displays change.
  var pacedEntry = [
    'function _9E3(rbcFrameTimestamp) {',
    '  if (_UD3 === 3) {',
    '    var perf = window.__RBC27Perf || (window.__RBC27Perf = {vsyncFrames:0, gameFrames:0, capFps:60});',
    '    perf.vsyncFrames++;',
    '    var roomRate = _v3 ? _x3._y3() : (_t3 ? _t3._u3() : 60);',
    '    if (!(roomRate > 0 && Number.isFinite(roomRate))) roomRate = 60;',
    '    var cap = Math.min(60, roomRate);',
    '    perf.capFps = cap;',
    '    var interval = 1000 / cap;',
    '    var now = Number.isFinite(rbcFrameTimestamp) ? rbcFrameTimestamp : performance.now();',
    '    var next = window.__rbc27AndroidNextStep;',
    '    var last = window.__rbc27AndroidLastGameFrame;',
    '    if (!Number.isFinite(next) || !Number.isFinite(last) ||',
    '        now - last > interval * 3.5 || now - next > interval * 1.5 ||',
    '        next - now > interval * 2) next = now;',
    '    if (now + 0.05 < next && now - last < interval - 0.05) {',
    '      rbc27AndroidRequestFrame();',
    '      return;',
    '    }',
    '    window.__rbc27AndroidLastGameFrame = now;',
    '    window.__rbc27AndroidNextStep = Math.max(next + interval, now);',
    '  }',
    '  if (_UD3 != 3) rbc27AndroidRequestFrame();'
  ].join('\n');
  var pacedLoopSource = loopSource.replace(entry, pacedEntry);
  var pacedStepSource = stepSource.replace(scheduler,
    '  // Direct VSYNC request: do not timer-wait before asking for a frame.\n' +
    '  rbc27AndroidRequestFrame();');
  pacedStepSource = pacedStepSource.replace('function _EE3() {',
    'function _EE3() {\n  if (window.__RBC27Perf) window.__RBC27Perf.gameFrames++;');

  var pacedLoop, pacedStep;
  try {
    pacedLoop = root.Function('return (' + pacedLoopSource + ');')();
    pacedStep = root.Function('return (' + pacedStepSource + ');')();
  } catch (err) {
    warn('Unable to compile Android scheduler; native scheduler preserved: ' + err.message);
    return;
  }

  var pending = false;
  root.rbc27AndroidRequestFrame = function () {
    if (pending) return;
    pending = true;
    root.requestAnimFrame(function (timestamp) {
      pending = false;
      root._9E3(timestamp);
    });
  };
  root._9E3 = pacedLoop;
  root._EE3 = pacedStep;
  root.__RBC27WebFramePacing = {
    enabled: true,
    version: '20261116-mobile-pipeline-v3',
    webglBufferOptimized: webglBufferOptimized,
    status: function () {
      var perf = root.__RBC27Perf || {};
      return {enabled:true, pending:pending,
        webglBufferOptimized:webglBufferOptimized,
        vsyncFrames:perf.vsyncFrames || 0, gameFrames:perf.gameFrames || 0,
        capFps:perf.capFps || 60};
    }
  };

  // The APK has a 1px compositor pulse already; preserve it for Android PWAs.
  // This is CSS-only and does not dispatch synthetic touches or run timers.
  // Never animate while the page is hidden.
  function addCompositorTick() {
    if (!root.document || root.document.getElementById('rbc27-android-tick')) return;
    var style = root.document.createElement('style');
    style.id = 'rbc27-frame-pacing-css';
    style.textContent =
      '@keyframes rbc27NoTouchPulse{from{transform:translate3d(0,0,0)}to{transform:translate3d(.5px,0,0)}}' +
      '#rbc27-android-tick{position:fixed;top:0;left:0;width:1px;height:1px;' +
      'pointer-events:none;opacity:.002;background:#fff;z-index:0;' +
      'will-change:transform;animation:rbc27NoTouchPulse 850ms linear infinite alternate}' +
      '';
    root.document.head.appendChild(style);
    var pixel = root.document.createElement('div');
    pixel.id = 'rbc27-android-tick';
    pixel.setAttribute('aria-hidden', 'true');
    root.document.documentElement.appendChild(pixel);
    function update() {
      pixel.style.animationPlayState = root.document.visibilityState === 'hidden' ? 'paused' : 'running';
      if (root.document.visibilityState === 'visible') {
        root.__rbc27AndroidNextStep = NaN;
        root.__rbc27AndroidLastGameFrame = NaN;
      }
    }
    root.document.addEventListener('visibilitychange', update);
    update();
  }
  addCompositorTick();
  if (root.console && root.console.info)
    root.console.info('[RBC27 Android pacing] Direct VSYNC enabled; ' +
      'WebGL backbuffer persistence disabled: ' + webglBufferOptimized);
})(typeof window !== 'undefined' ? window : null);
