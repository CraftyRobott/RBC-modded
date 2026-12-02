/* Responsive, pixel-aware Retro Bowl College scaling.
 * Adapted from TFM's RBC27 host-page scaler for this repository's 480x270 GUI.
 * This file intentionally contains scaling/input code only; no TFM gameplay mods.
 */
(function () {
    "use strict";

    if (window.__rbcResponsiveScalerInstalled) return;

    var BASE_WIDTH = 480;
    var BASE_HEIGHT = 270;
    var canvas = document.getElementById("canvas");
    if (!canvas) return;

    var originalCreateCamera = (typeof gml_Script_s_create_camera === "function")
        ? gml_Script_s_create_camera : null;
    var originalScaleCanvas = (typeof gml_Script_scale_canvas === "function")
        ? gml_Script_scale_canvas : null;
    var originalUpdateScaling = (typeof gml_Script_s_update_poki_scaling === "function")
        ? gml_Script_s_update_poki_scaling : null;
    var originalBounds = (typeof _ag === "function") ? _ag : null;
    var originalMouseX = (typeof device_mouse_x_to_gui === "function")
        ? device_mouse_x_to_gui : null;
    var originalMouseY = (typeof device_mouse_y_to_gui === "function")
        ? device_mouse_y_to_gui : null;
    var originalCameraSetSize = (typeof camera_set_view_size === "function")
        ? camera_set_view_size : null;
    var lastLayout = "";

    window.__rbcResponsiveScalerInstalled = true;

    function isGameplay() {
        try {
            return typeof global !== "undefined" && global &&
                global.gmlbrowser_match_layout_active === true;
        } catch (_) {
            return false;
        }
    }

    function getViewport(gameplay) {
        var box = {
            width: Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1),
            height: Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1),
            left: 0,
            top: 0
        };

        // Safari's visual viewport is more accurate when its browser chrome moves.
        var vv = window.visualViewport;
        if (vv && vv.width > 0 && vv.height > 0 && Math.abs((vv.scale || 1) - 1) < 0.01) {
            box.width = vv.width;
            box.height = vv.height;
            box.left = Number(vv.offsetLeft) || 0;
            box.top = Number(vv.offsetTop) || 0;
        }
        return box;
    }

    function fit(vw, vh, dpr, gameplay) {
        vw = Math.max(1, Number(vw) || 1);
        vh = Math.max(1, Number(vh) || 1);
        dpr = Math.max(1, Number(dpr) || 1);

        var baseAspect = BASE_WIDTH / BASE_HEIGHT;
        var cssWidth = gameplay ? vw : BASE_WIDTH * Math.min(vw / BASE_WIDTH, vh / BASE_HEIGHT);
        var cssHeight = gameplay ? vh : BASE_HEIGHT * Math.min(vw / BASE_WIDTH, vh / BASE_HEIGHT);
        var pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
        var pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

        // Menus stay at an exact 16:9 integer physical-pixel size.
        if (!gameplay && Math.min(pixelWidth / 16, pixelHeight / 9) >= 1) {
            var integerScale = Math.floor(Math.min(pixelWidth / 16, pixelHeight / 9));
            pixelWidth = 16 * integerScale;
            pixelHeight = 9 * integerScale;
            cssWidth = pixelWidth / dpr;
            cssHeight = pixelHeight / dpr;
        }

        var aspect = pixelWidth / pixelHeight;
        var guiWidth = gameplay && aspect > baseAspect
            ? Math.round(BASE_HEIGHT * aspect) : BASE_WIDTH;
        var guiHeight = gameplay && aspect < baseAspect
            ? Math.round(BASE_WIDTH / aspect) : BASE_HEIGHT;

        return {
            width: cssWidth,
            height: cssHeight,
            left: (vw - cssWidth) / 2,
            top: (vh - cssHeight) / 2,
            renderWidth: pixelWidth,
            renderHeight: pixelHeight,
            guiWidth: guiWidth,
            guiHeight: guiHeight,
            aspect: aspect,
            physicalScale: pixelHeight / guiHeight
        };
    }

    function refreshEngineBounds() {
        if (originalBounds && typeof _bg !== "undefined" && _bg) {
            originalBounds(canvas, _bg);
            _bg.scaleX = canvas.getBoundingClientRect().width / canvas.width || 1;
            _bg.scaleY = canvas.getBoundingClientRect().height / canvas.height || 1;
            _In1 = _bg.top;
            _Jn1 = _bg.left;
            _Kn1 = _bg.right;
            _Ln1 = _bg.bottom;
        }
    }

    function nearestTextures() {
        if (typeof gpu_set_texfilter === "function" &&
            typeof _e8 !== "undefined" && _e8) {
            gpu_set_texfilter(false);
        } else if (typeof _H63 === "function" &&
                   typeof _1a !== "undefined" && _1a) {
            _x63 = false;
            _H63(_1a, false);
        }
    }

    function applyFrame() {
        var gameplay = isGameplay();
        var viewport = getViewport(gameplay);
        var dpr = Number(window.devicePixelRatio) || 1;
        var f = fit(viewport.width, viewport.height, dpr, gameplay);
        f.left += viewport.left;
        f.top += viewport.top;

        var layout = [
            gameplay, f.renderWidth, f.renderHeight, f.guiWidth, f.guiHeight,
            f.width, f.height, f.left, f.top
        ].join(":");

        var style = canvas.style;
        style.position = "fixed";
        style.left = f.left + "px";
        style.top = f.top + "px";
        style.right = "auto";
        style.bottom = "auto";
        style.width = f.width + "px";
        style.height = f.height + "px";
        style.margin = "0";
        style.padding = "0";
        style.border = "0";
        style.transform = "none";
        style.maxWidth = "none";
        style.maxHeight = "none";
        style.imageRendering = "pixelated";
        style.webkitImageRendering = "pixelated";
        style.touchAction = "none";

        document.documentElement.style.overflow = "hidden";
        document.body.style.overflow = "hidden";

        if (typeof g_pBuiltIn === "undefined" || !g_pBuiltIn) return;

        var resized = canvas.width !== f.renderWidth || canvas.height !== f.renderHeight;
        if (resized && typeof window_set_size === "function") {
            window_set_size(f.renderWidth, f.renderHeight);
        }

        if (g_pBuiltIn.view_wport && g_pBuiltIn.view_hport) {
            g_pBuiltIn.view_xport[0] = 0;
            g_pBuiltIn.view_yport[0] = 0;
            g_pBuiltIn.view_wport[0] = f.renderWidth;
            g_pBuiltIn.view_hport[0] = f.renderHeight;
        }

        if (typeof display_get_gui_width === "function" &&
            typeof display_get_gui_height === "function" &&
            typeof display_set_gui_size === "function" &&
            (display_get_gui_width() !== f.guiWidth ||
             display_get_gui_height() !== f.guiHeight)) {
            display_set_gui_size(f.guiWidth, f.guiHeight);
        }

        var surface = g_pBuiltIn.application_surface;
        var surfaceChanged = false;
        if (surface && typeof surface_exists === "function" && surface_exists(surface) &&
            typeof surface_get_width === "function" && typeof surface_get_height === "function" &&
            (surface_get_width(surface) !== f.renderWidth ||
             surface_get_height(surface) !== f.renderHeight)) {
            surfaceChanged = true;
            if (typeof surface_resize === "function") {
                surface_resize(surface, f.renderWidth, f.renderHeight);
            }
        }

        if (resized || surfaceChanged || layout !== lastLayout) nearestTextures();

        // Keep the existing camera controller's tracking/zoom while refreshing
        // its aspect and layout values after a rotation or viewport-size change.
        if (gameplay && (resized || layout !== lastLayout) &&
            typeof GetWithArray === "function" && typeof YYASSET_REF === "function") {
            var cameras = GetWithArray(YYASSET_REF(0x00000063));
            for (var key in cameras) {
                if (!Object.prototype.hasOwnProperty.call(cameras, key) || !cameras[key]) continue;
                var camera = cameras[key];
                camera.gmlaspect_ratio = f.aspect;
                camera.gmlview_width = f.guiWidth;
                camera.gmlview_height = f.guiHeight;
                camera.gmlmax_window_scale = f.physicalScale;
                if (typeof __yy_gml_array_check === "function") {
                    camera.alarm = __yy_gml_array_check(camera.alarm, 2334367499);
                    camera.alarm[__yy_gml_array_check_index_set(0)] = 1;
                }
            }
        }

        refreshEngineBounds();
        lastLayout = layout;
    }

    function getDevicePoint(device, axis) {
        device = typeof yyGetInt32 === "function" ? yyGetInt32(device) : (device | 0);
        if (device === 0) {
            if (axis === "x" && typeof _vg !== "undefined") return Number(_vg);
            if (axis === "y" && typeof _wg !== "undefined") return Number(_wg);
        }
        // This build's touch input array is _og (rather than TFM's _yg).
        if (typeof _og !== "undefined" && _og && _og[device] &&
            typeof _og[device][axis] === "number") {
            return _og[device][axis];
        }
        return null;
    }

    function guiCoordinate(device, axis) {
        var raw = getDevicePoint(device, axis);
        var rect = canvas.getBoundingClientRect();
        var guiSize = axis === "x" ? display_get_gui_width() : display_get_gui_height();
        var start = axis === "x" ? rect.left : rect.top;
        var extent = axis === "x" ? rect.width : rect.height;
        if (raw === null || !(extent > 0) || !(guiSize > 0)) return null;
        return Math.floor((raw - start) * guiSize / extent);
    }

    if (originalMouseX) {
        device_mouse_x_to_gui = function (device) {
            var value = guiCoordinate(device, "x");
            return value === null ? originalMouseX.apply(this, arguments) : value;
        };
    }
    if (originalMouseY) {
        device_mouse_y_to_gui = function (device) {
            var value = guiCoordinate(device, "y");
            return value === null ? originalMouseY.apply(this, arguments) : value;
        };
    }

    if (originalBounds) {
        _ag = function (element, bounds) {
            originalBounds(element, bounds);
            var rect = element.getBoundingClientRect();
            bounds.scaleX = rect.width / element.width || 1;
            bounds.scaleY = rect.height / element.height || 1;
        };
    }

    if (typeof _2g !== "undefined" && _2g.prototype &&
        typeof _2g.prototype._4g === "function") {
        var originalTouchBounds = _2g.prototype._4g;
        _2g.prototype._4g = function (x, y) {
            if (typeof _t3 !== "undefined" && _t3 && canvas &&
                typeof _bg !== "undefined" && _bg) {
                var views = _t3._6g ? _t3._8g : (typeof _7g !== "undefined" ? _7g : []);
                refreshEngineBounds();
                var bx = (x - _bg.left) / (_bg.scaleX || 1);
                var by = (y - _bg.top) / (_bg.scaleY || 1);
                for (var i = 0; i < views.length; i++) {
                    var view = views[i];
                    if (view && view.visible &&
                        bx >= view._cg && bx < view._dg &&
                        by >= view._eg && by < view._fg) {
                        this.x = view._gg(x, y);
                        this.y = view._hg(x, y);
                        return;
                    }
                }
                this.x = bx;
                this.y = by;
                return;
            }
            return originalTouchBounds.apply(this, arguments);
        };
    }

    if (originalCameraSetSize) {
        camera_set_view_size = function (camera, width, height) {
            if (isGameplay() && g_pBuiltIn.view_camera &&
                camera === g_pBuiltIn.view_camera[0] && width > 0 && height > 0) {
                var viewport = getViewport(true);
                var currentFit = fit(viewport.width, viewport.height,
                    Number(window.devicePixelRatio) || 1, true);
                width = height * currentFit.aspect;
            }
            return originalCameraSetSize.apply(this, [camera, width, height]);
        };
    }

    if (originalCreateCamera) {
        gml_Script_s_create_camera = function () {
            var result = originalCreateCamera.apply(this, arguments);
            applyFrame();
            return result;
        };
    }

    if (originalScaleCanvas) {
        gml_Script_scale_canvas = function () {
            applyFrame();
        };
    }

    if (originalUpdateScaling) {
        gml_Script_s_update_poki_scaling = function () {
            applyFrame();
        };
    }

    if (typeof rb_fullframe_styles !== "undefined") {
        rb_fullframe_styles = applyFrame;
    }

    var pending = false;
    function scheduleFrame() {
        if (pending) return;
        pending = true;
        window.requestAnimationFrame(function () {
            pending = false;
            applyFrame();
        });
    }

    window.addEventListener("resize", scheduleFrame);
    window.addEventListener("orientationchange", scheduleFrame);
    window.addEventListener("pageshow", scheduleFrame);
    document.addEventListener("fullscreenchange", scheduleFrame);
    document.addEventListener("webkitfullscreenchange", scheduleFrame);
    if (window.visualViewport && window.visualViewport.addEventListener) {
        window.visualViewport.addEventListener("resize", scheduleFrame);
        window.visualViewport.addEventListener("scroll", scheduleFrame);
    }

    // Keep the pre-existing Settings display-mode bridge from restoring the
    // old canvas sizing routine over this responsive scaler.
    window.__rbcApplyPixelPerfectScale = applyFrame;
    window.__rbcRestorePixelCanvas = applyFrame;

    window.RBCDisplayScale = {
        fit: fit,
        apply: applyFrame,
        status: function () {
            var rect = canvas.getBoundingClientRect();
            return {
                mode: isGameplay() ? "gameplay" : "menu",
                backing: [canvas.width, canvas.height],
                css: [rect.width, rect.height],
                offset: [rect.left, rect.top],
                dpr: Number(window.devicePixelRatio) || 1,
                gui: [
                    typeof display_get_gui_width === "function" ? display_get_gui_width() : null,
                    typeof display_get_gui_height === "function" ? display_get_gui_height() : null
                ]
            };
        }
    };

    console.log("[RBC Display Scaling] Responsive scaler installed.");
    scheduleFrame();
})();