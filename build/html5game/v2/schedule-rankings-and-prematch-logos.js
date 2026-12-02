/* RBC27: division-specific Top 25 labels on the dynasty schedule timeline,
 * plus native team logos behind the two prematch uniform sprites.
 *
 * UI-only GameMaker hooks. No schedule edits, extra ranking recalculations,
 * new canvases, DOM overlays, or per-frame network requests.
 */
(function (root) {
  "use strict";
  if (!root || root.__rbc27ScheduleRankingsAndLogos) return;
  root.__rbc27ScheduleRankingsAndLogos = true;
  // Warm the native crowd loader's OWN promise cache at startup. The stock
  // crowd code previously fetched lookup.csv and one crowd PNG only AFTER
  // the match room opened; sharing its caches avoids that extra wait.
  if (!root.__rbc27NativeCrowdWarmed &&
      typeof root.rb_crowd_load_lookup === "function" &&
      typeof root.rb_crowd_image === "function") {
    root.__rbc27NativeCrowdWarmed = true;
    try {
      root.rb_crowd_load_lookup().catch(function () {});
      for (var crowdLevel = 1; crowdLevel <= 8; crowdLevel++)
        root.rb_crowd_image(crowdLevel).catch(function () {});
    } catch (error) {
      console.warn("[RBC27 Crowd] Native asset warmup unavailable", error);
    }
  }


  var objects = root.JSON_game && root.JSON_game.GMObjects;
  if (!Array.isArray(objects)) return;

  function objectNamed(name) {
    return objects.find(function (obj) { return obj && obj.pName === name; });
  }
  function manager(inst, other) {
    try {
      var g = root.global || {};
      var ref = g.gmlg_m != null ? g.gmlg_m : root.YYASSET_REF(0x00000062);
      return root.yyInst(inst, other, ref);
    } catch (_) { return null; }
  }
  function field(map, key) {
    try { return root.ds_map_find_value(map, key); }
    catch (_) { return undefined; }
  }
  function uidFromRank(inst, other, item) {
    try {
      var team = root.yyInst(inst, other, item);
      return Number(team && team.gmluid);
    } catch (_) { return NaN; }
  }

  // The native ranking arrays are independently sorted for FBS (1),
  // FCS (2) and D2 (3), with index zero representing #1.
  // Never call s_subdivision_get_team_ranking during rendering: it
  // recalculates the whole subdivision even when nothing has changed.
  var rankingCache = null;
  function ranksForPlayerDivision(inst, other, master) {
    if (!master || !master.gmlmyteam || !Array.isArray(master.gmlsubdiv_data))
      return null;
    var tier;
    try {
      tier = Number(root.gml_Script_s_get_subdivision(inst, other, master.gmlmyteam));
    } catch (_) { return null; }
    if (tier !== 1 && tier !== 2 && tier !== 3) return null;
    var subdivision;
    try {
      subdivision = root.yyInst(inst, other, master.gmlsubdiv_data[tier]);
    } catch (_) { return null; }
    var list = subdivision && subdivision.gmlrankings;
    if (!Array.isArray(list) || !list.length) return null;
    var first = uidFromRank(inst, other, list[0]);
    var last = uidFromRank(inst, other, list[Math.min(24, list.length - 1)]);
    var stamp = [tier, master.gmlyear, master.gmlweek,
      subdivision.gmlrankings_week, subdivision.gmlrankings_week_done,
      list.length, first, last].join(":");
    if (rankingCache && rankingCache.master === master &&
        rankingCache.list === list && rankingCache.stamp === stamp)
      return rankingCache.map;
    var map = new Map();
    for (var i = 0; i < Math.min(25, list.length); i++) {
      var uid = uidFromRank(inst, other, list[i]);
      if (Number.isInteger(uid) && uid >= 0) map.set(uid, i + 1);
    }
    rankingCache = { master: master, list: list, stamp: stamp, map: map };
    return map;
  }

  var timeline = objectNamed("obj_matchline");
  if (timeline && typeof timeline.DrawGUI === "function") {
    var originalTimeline = timeline.DrawGUI;
    timeline.DrawGUI = function (inst, other) {
      var master = manager(inst, other), ranks = null;
      try {
        if (root.gml_Script_s_is_co_mode(inst, other))
          ranks = ranksForPlayerDivision(inst, other, master);
      } catch (_) {}
      if (!ranks || !ranks.size ||
          typeof root.gml_Script_draw_hd_text !== "function" ||
          typeof root.gml_Script_draw_hd_text_color !== "function")
        return originalTimeline.apply(this, arguments);

      var plainText = root.gml_Script_draw_hd_text;
      var shadowText = root.gml_Script_draw_hd_text_color;
      var weeks = new Map();
      function opponentRank(week) {
        if (weeks.has(week)) return weeks.get(week);
        var result = 0;
        try {
          var fix = root.gml_Script_s_get_human_fixture_by_week(inst, other, week);
          if (fix && fix !== -4) {
            var away = Number(field(fix, "away_team"));
            var home = Number(field(fix, "home_team"));
            var me = Number(master.gmlmyteam_id);
            var opponent = away === me ? home : home === me ? away : -1;
            result = ranks.get(opponent) || 0;
          }
        } catch (_) {}
        weeks.set(week, result);
        return result;
      }
      function labelAt(x, y, value) {
        if (typeof value !== "string" || !value.trim()) return value;
        var lineY = Number(inst.y) - 8;
        if (Math.abs(Number(y) - lineY) > 0.7) return value;
        var gap = Number(inst.gmlgap);
        if (!(gap > 0)) return value;
        var index = Math.round((Number(x) - Number(inst.x)) / gap);
        var week = index + 1;
        if (week < 1 || week > Number(inst.gmlline_nodes) ||
            Math.abs(Number(x) - (Number(inst.x) + index * gap)) > 1.2)
          return value;
        var rank = opponentRank(week);
        if (rank < 1 || rank > 25 || /#\d+\s/.test(value)) return value;
        // Put the ranking immediately beside the school, after AT/VS.
        var prefix = /^(\s*(?:at|vs\.?|versus)\s+)(.*)$/i.exec(value);
        return prefix ? prefix[1] + "#" + rank + " " + prefix[2] :
          "#" + rank + " " + value;
      }
      root.gml_Script_draw_hd_text = function () {
        arguments[4] = labelAt(arguments[2], arguments[3], arguments[4]);
        return plainText.apply(this, arguments);
      };
      root.gml_Script_draw_hd_text_color = function () {
        // Native opponent shadow is offset -1,+1 from the white label.
        arguments[4] = labelAt(Number(arguments[2]) + 1,
          Number(arguments[3]) - 1, arguments[4]);
        return shadowText.apply(this, arguments);
      };
      try { return originalTimeline.apply(this, arguments); }
      finally {
        root.gml_Script_draw_hd_text = plainText;
        root.gml_Script_draw_hd_text_color = shadowText;
      }
    };
  }

  // Named rivalries use the native prematch matchup label, not schedule logic.
  // One startup request; an unavailable database leaves stock labels intact.
  var rivalryNames = new Map();
  function rivalryKey(a, b) {
    if (a == null || b == null || a === "" || b === "") return null;
    a = Number(a); b = Number(b);
    if (!Number.isInteger(a) || !Number.isInteger(b) ||
        a < 0 || b < 0 || a === b) return null;
    return a < b ? a + ":" + b : b + ":" + a;
  }
  function parseRivalries(text) {
    var names = new Map();
    var lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
    var header = lines.shift().split("\t").map(function (s) {
      return s.trim().toLowerCase();
    });
    if (header[0] !== "uid1" || header[1] !== "uid2" ||
        (header[2] !== "rivarlyname" && header[2] !== "rivalryname"))
      throw new Error("Unexpected rivalry database header");
    lines.forEach(function (line) {
      var row = line.split("\t");
      if (row.length !== 3) return;
      var key = rivalryKey(row[0].trim(), row[1].trim());
      var name = row[2].trim();
      if (key && name && !names.has(key)) names.set(key, name.toUpperCase());
    });
    return names;
  }
  // build-beta injects the canonical database before fingerprinting assets.
  // Local/non-beta builds still use the same file via fetch.
  var bundledRivalryText = null; // RBC27_RIVALRY_DATA
  function installRivalryData(text) {
    var parsed = parseRivalries(text);
    if (!parsed.size) throw new Error("Empty rivalry database");
    rivalryNames = parsed;
    console.info("[RBC27 rivalries] Loaded " + parsed.size + " named matchups");
  }
  if (bundledRivalryText !== null) {
    try { installRivalryData(bundledRivalryText); }
    catch (error) { console.warn("[RBC27 rivalries] Bundled data invalid", error); }
  }
  if (!rivalryNames.size && typeof root.fetch === "function") {
    root.fetch("./html5game/v2/Rivalries_CO.txt", { cache: "no-store", credentials: "same-origin" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.text();
      }).then(function (text) {
        installRivalryData(text);
      }).catch(function (error) {
        console.warn("[RBC27 rivalries] Keeping native matchup labels", error);
      });
  }
  function nameForTeams(away, home) {
    return rivalryNames.get(rivalryKey(field(away, "uid"), field(home, "uid"))) || "";
  }
  // The native prematch Create event obtains gmlstr_type from this function.
  // Hook that exact call as well as the drawing path, including console previews.
  var nativeFixType = root.gml_Script_s_get_fix_type_string_by_values;
  if (typeof nativeFixType === "function") {
    var namedFixType = function (inst, other, away, home) {
      var name = nameForTeams(away, home);
      return name || nativeFixType.apply(this, arguments);
    };
    root.gml_Script_s_get_fix_type_string_by_values = namedFixType;
    if (Array.isArray(root.JSON_game.Scripts)) {
      root.JSON_game.Scripts.forEach(function (script, index, scripts) {
        if (script === nativeFixType) scripts[index] = namedFixType;
      });
    }
  }
  // Read-only console diagnostic for testing deployments and UID pairs.
  root.RBC27Rivalries = {
    count: function () { return rivalryNames.size; },
    name: function (a, b) { return rivalryNames.get(rivalryKey(a,b)) || ""; }
  };
  var prematch = objectNamed("obj_prematch");
  if (prematch && typeof prematch.DrawGUI === "function") {
    var originalPrematch = prematch.DrawGUI;
    prematch.DrawGUI = function (inst, other) {
      if (!inst || !rivalryNames.size ||
          inst.gmlteam0 == null || inst.gmlteam1 == null)
        return originalPrematch.apply(this, arguments);
      var name = nameForTeams(inst.gmlteam0, inst.gmlteam1);
      if (!name) return originalPrematch.apply(this, arguments);

      // Native renderer centers gmlstr_type at (50%, 58%).
      // Swap only this instance's label during drawing. Recheck after loading
      // so even an already-open prematch updates when the database arrives.
      var stockLabel = inst.gmlstr_type;
      var nativeText = root.gml_Script_draw_hd_text;
      var fitText = typeof nativeText === "function" &&
        typeof root.gml_Script_string_hd_width === "function" &&
        typeof root.draw_text_transformed === "function" &&
        typeof root.display_get_gui_width === "function" &&
        typeof root.display_get_gui_height === "function";
      inst.gmlstr_type = name;
      if (fitText) {
        root.gml_Script_draw_hd_text = function (owner, ctx, x, y, value) {
          if (owner === inst && value === name &&
              Math.abs(Number(x) - root.display_get_gui_width() * 0.5) < 0.8 &&
              Math.abs(Number(y) - root.display_get_gui_height() * 0.58) < 0.8) {
            // Keep long names between the team graphics.
            var limit = root.display_get_gui_width() * 0.30;
            var width = Number(root.gml_Script_string_hd_width(owner, ctx, value));
            if (width > limit && limit > 0) {
              var hd = root.global && root.global.gmlhd_fonts;
              var baseScale = (typeof root.yyGetBool === "function" ?
                root.yyGetBool(hd) : !!hd) ? 0.25 : 1;
              var scale = baseScale * limit / width;
              return root.draw_text_transformed(x, y, value, scale, scale, 0);
            }
          }
          return nativeText.apply(this, arguments);
        };
      }
      try { return originalPrematch.apply(this, arguments); }
      finally {
        inst.gmlstr_type = stockLabel;
        if (fitText) root.gml_Script_draw_hd_text = nativeText;
      }
    };
  }

  // The prematch room owns exactly two native uniform instances.
  // Start BOTH team logos as soon as its instances are created/stepped,
  // instead of waiting for their first DrawGUI event and loading sequentially.
  // The shared team-card sprite cache handles duplicate requests.
  var uniforms = objectNamed("obj_uniform");
  function warmPrematchLogos(inst,other) {
    var master = manager(inst,other);
    var cards = root.RBC27TeamCards;
    if (!master || !Array.isArray(master.gmlteam)) return;
    var ids = [];
    for (var side = 0; side < 2; side++) {
      var team = master.gmlteam[side];
      var uid = Number(field(team,"uid"));
      if (team && Number.isInteger(uid) && uid >= 0) {
        ids[side] = uid;
        if (cards && typeof cards.logoForUid === "function")
          cards.logoForUid(uid);
      }
    }
    // The uniform room is the earliest reliable place we know both
    // participants. Start fetching their 2048px atlases *now*, sharing the
    // field-switcher's cache so no duplicate textures are decoded later.
    if (ids.length === 2 && Number.isInteger(ids[0]) &&
        Number.isInteger(ids[1]) &&
        typeof root.RBC27PreloadMatchArt === "function") {
      // The pregame fixture has the precise neutral/CFP/bowl venue metadata.
      // Reuse it so bowl artwork starts loading before the kickoff scene.
      var ctx = master.rbCrowdMatchContext;
      var venue = ctx && Number(ctx.homeUid) === ids[1] &&
        Number(ctx.awayUid) === ids[0] ? ctx : null;
      root.RBC27PreloadMatchArt(ids[0], ids[1], venue);
    }
  }
  if (uniforms) ["Create","Step"].forEach(function(event){
    if (typeof uniforms[event] !== "function") return;
    var nativeEvent = uniforms[event];
    uniforms[event] = function(inst,other){
      warmPrematchLogos(inst,other);
      var result = nativeEvent.apply(this,arguments);
      // Create can populate team instances after our pre-hook runs.
      warmPrematchLogos(inst,other);
      return result;
    };
  });
  if (uniforms && typeof uniforms.DrawGUI === "function") {
    var originalUniform = uniforms.DrawGUI;
    var warned = false;
    uniforms.DrawGUI = function (inst, other) {
      // Request both assets before either sprite is drawn in the prematch room.
      warmPrematchLogos(inst,other);
      try {
        var side = Number(inst && inst.id) === 100393 ? 0 :
          Number(inst && inst.id) === 100394 ? 1 : -1;
        if (side >= 0 && typeof root.display_get_gui_width === "function" &&
            typeof root.draw_sprite_ext === "function") {
          var master = manager(inst, other);
          var team = master && Array.isArray(master.gmlteam) ?
            master.gmlteam[side] : null;
          var uid = Number(field(team, "uid"));
          var cards = root.RBC27TeamCards;
          var logo = team && Number.isInteger(uid) && cards &&
            typeof cards.logoForUid === "function" ? cards.logoForUid(uid) : null;
          if (logo && logo.width > 0 && logo.height > 0) {
            var w = Number(root.display_get_gui_width()) || 853;
            var h = Number(root.display_get_gui_height()) || 480;
            var limitW = Math.min(w * 0.27, 232);
            var limitH = Math.min(h * 0.33, 154);
            var scale = Math.min(limitW / logo.width, limitH / logo.height);
            var drawW = logo.width * scale;
            var x = (side === 0 ? 0.14 : 0.86) * w - drawW / 2;
            x = Math.max(5, Math.min(w - drawW - 5, x));
            var y = h * 0.024;
            root.draw_sprite_ext(inst, logo.sprite, 0,
              x, y, scale, scale, 0, 0xFFFFFF, 0.70);
          }
        }
      } catch (error) {
        if (!warned) {
          warned = true;
          console.warn("[RBC27 uniform logos] Native logo drawing unavailable", error);
        }
      }
      return originalUniform.apply(this, arguments);
    };
  }
  console.info("[RBC27 UI] Division Top 25 timeline and prematch logos installed");
})(typeof window !== "undefined" ? window : null);



// RBC27: home-team crowd selection on the native pre-match screen.
// Existing crowd sprite recoloring, attendance and assets are reused.
(function(root) {
  "use strict";
  if (root.RBC27CrowdThemes) return;
  var labels={default:"DEFAULT CROWD",colorout:"COLOROUT",whiteout:"WHITEOUT",blackout:"BLACKOUT",stripeout:"STRIPEOUT",checkers:"CHECKERS"};
  var themes=new Map(), selection=null;
  var bundledCrowdText = null; // RBC27_CROWD_DATA
  function parse(text) {
    var result=new Map(), lines=text.replace(/^\uFEFF/,"").split(/\r?\n/);
    if (lines.shift()!=="UID\tTeam\tTheme\tPrimary\tSecondary\tSource") throw Error("Invalid crowd theme header");
    lines.forEach(function(line) {
      var row=line.split("\t"), id=Number(row[0]), kind=row[2];
      if (!/^\d+$/.test(row[0]) || !Object.prototype.hasOwnProperty.call(labels,kind) || kind==="default" ||
          !/^[a-f0-9]{6}$/i.test(row[3]) || !/^[a-f0-9]{6}$/i.test(row[4])) return;
      var list=result.get(id)||[];
      if (!list.some(function(t){return t.kind===kind;})) list.push({kind:kind,mode:kind==="stripeout"?"stripe":kind==="checkers"?"checker":"solid",primary:parseInt(row[3],16),secondary:parseInt(row[4],16)});
      result.set(id,list);
    });
    return result;
  }
  function load(text){themes=parse(text);}
  if (bundledCrowdText!==null) load(bundledCrowdText);
  else if (typeof root.fetch==="function") root.fetch("./html5game/v2/CrowdThemes_CO.txt").then(function(r){if(!r.ok)throw Error("HTTP "+r.status);return r.text();}).then(load).catch(function(e){console.warn("[RBC27 Crowd] Using default crowd",e);});
  function options(uid){return [{kind:"default"}].concat(themes.get(Number(uid))||[]);}
  function uid(team){try{return Number(root.ds_map_find_value(team,"uid"));}catch(e){return NaN;}}
  function sync(button){
    if(!button||!selection)return;
    button.gmltext=labels[selection.kind]||labels.default;
  }
  function choose(button){
    if(!selection||!button||button.rbCrowdState!==selection)return;
    var list=options(selection.home), index=list.findIndex(function(t){return t.kind===selection.kind;});
    selection.kind=list[(index+1)%list.length].kind;
    sync(button);
  }
  function existingButtons(){
    var all=root.GetWithArray(root.YYASSET_REF(0x00000023))||[];
    return Array.from(all).filter(function(b){return b&&b.rbCrowdThemeButton;});
  }
  function installButton(inst,other,master,quick){
    var home=uid(inst.gmlteam1),away=uid(inst.gmlteam0),week=Number(master.gmlweek);
    var year=Number(master.gmlyear)||0;
    var buttons=existingButtons(),button=buttons.shift();
    // Uniform/ball changes destroy and recreate obj_prematch in the same room.
    // The native room buttons survive that refresh; our selector must too.
    buttons.forEach(function(duplicate){root.instance_destroy(duplicate);});
    var previous=button&&button.rbCrowdState;
    var same=previous&&previous.home===home&&previous.away===away&&
      previous.week===week&&previous.year===year;
    selection=same?previous:{home:home,away:away,week:week,year:year,kind:"default"};
    if(!button){
      var ref=root.instance_create_layer(quick.x-104,quick.y,quick.layer,root.YYASSET_REF(0x00000023));
      button=root.yyInst(inst,other,ref);
    }
    if(!button)return;
    button.rbCrowdThemeButton=true;
    button.rbCrowdState=selection;
    button.x=quick.x-104;
    button.y=quick.y;
    button.sprite_index=quick.sprite_index;
    button.image_xscale=quick.image_xscale;
    button.image_yscale=quick.image_yscale;
    button.visible=true;
    button.gmlactive=true;
    button.gmlcontinue_icon=-4;
    button.gmlgoto_room=-1;
    button.gmlcolour=quick.gmlcolour;
    button.gmlgp_mapped_button=-1;
    button.gmlgp_mapped_hidden=-1;
    // Read the current state rather than a closure over an obsolete controller.
    button.gmlonClickAction=function(){choose(button);};
    button.gmlclicked=false;
    button.rbCrowdPointerDown=false;
    button.rbCrowdPadDown=false;
    sync(button);
    // Prepare the crowd sprite now that the selection is known. This ensures the
    // crowd uses the user's theme even if obj_controller was created before obj_prematch.
    try{
      var controller=root.yyInst(inst,other,root.YYASSET_REF(0x00000069));
      if(controller&&typeof root.rb_crowd_prepare_match==="function"){
        root.rb_crowd_prepare_match(controller,other);
      }
    }catch(e){console.warn("[RBC27 Crowd] Failed to prepare crowd on install:",e);}
  }
  var objects=root.JSON_game&&root.JSON_game.GMObjects;
  var prematch=objects&&objects.find(function(o){return o&&o.pName==="obj_prematch";});
  var nativeTheme=root.rb_crowd_theme;
  if(typeof nativeTheme==="function"){
    root.rb_crowd_theme=function(context,home,away,homeColors,awayColors,jersey,roll){
      var current=selection, homeId=uid(home), awayId=uid(away);
      var chosen=current&&current.home===homeId&&current.away===awayId&&(!context||Number(context.week)===current.week)
        ? options(homeId).find(function(t){return t.kind===current.kind;}):null;
      if(chosen&&chosen.kind!=="default") return {mode:chosen.mode,primary:chosen.primary,secondary:chosen.secondary};
      // Preserve neutral-site split only in modes that bypass this selector.
      if(!chosen&&typeof root.rb_crowd_neutral_split_theme==="function"){
        var neutral=root.rb_crowd_neutral_split_theme(context,home,away,homeColors,awayColors);
        if(neutral)return neutral;
      }
      return {mode:"standard",primary:homeColors[0],secondary:homeColors[1]};
    };
  }
  if(prematch&&typeof prematch.CreateEvent==="function"){
    var nativeCreate=prematch.CreateEvent;
    prematch.CreateEvent=function(inst,other){
      var result=nativeCreate.apply(this,arguments);
      try{
        if(!inst||inst.gmlteam0==null||inst.gmlteam1==null||!root.gml_Script_s_is_co_mode(inst,other))return result;
        var master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));
        var quick=root.yyInst(inst,other,100400);
        if(!master||!quick||!quick.visible)return result;
        installButton(inst,other,master,quick);
      }catch(e){console.warn("[RBC27 Crowd] Selector unavailable",e);}
      return result;
    };
  }
  var nativeButton=objects&&objects.find(function(o){return o&&o.pName==="obj_button";});
  if(nativeButton&&typeof nativeButton.StepNormalEvent==="function"){
    var nativeStep=nativeButton.StepNormalEvent;
    nativeButton.StepNormalEvent=function(inst,other){
      if(!inst||!inst.rbCrowdThemeButton)return nativeStep.apply(this,arguments);
      if(inst.rbCrowdState!==selection||!inst.visible||!inst.gmlactive){
        inst.rbCrowdPointerDown=inst.rbCrowdPadDown=inst.gmlclicked=false;
        return;
      }
      // Use edge events and a per-button latch, not the generic menu's
      // shared clicked/release history. One completed press = one cycle.
      var hit=root.rb_menu_button_hit(inst,root.device_mouse_x_to_gui(0),root.device_mouse_y_to_gui(0));
      var pressed=!!root.mouse_check_button_pressed(1),held=!!root.mouse_check_button(1),
        released=!!root.mouse_check_button_released(1);
      if(pressed)inst.rbCrowdPointerDown=hit;
      var pointerCycle=!!(released&&hit&&inst.rbCrowdPointerDown);
      if(released||(!held&&!pressed))inst.rbCrowdPointerDown=false;
      var padCycle=false, padHeld=false;
      if(root.yyGetBool(root.global.gmlgamepad)){
        var gp=root.yyInst(inst,other,root.global.gmlgp);
        if(gp&&Number(gp.gmlui_selected)===Number(inst.id)){
          var key=root.global.gmlgp_select;
          var padPressed=!!root.gamepad_button_check_pressed(gp.gmlslot,key);
          padHeld=!!root.gamepad_button_check(gp.gmlslot,key);
          var padReleased=!!root.gamepad_button_check_released(gp.gmlslot,key);
          if(padPressed)inst.rbCrowdPadDown=true;
          padCycle=!!(padReleased&&inst.rbCrowdPadDown);
          if(padReleased||(!padHeld&&!padPressed))inst.rbCrowdPadDown=false;
        }else inst.rbCrowdPadDown=false;
      }else inst.rbCrowdPadDown=false;
      if(pointerCycle||padCycle){
        choose(inst);
        // Regenerate the crowd sprite so the new theme takes effect immediately.
        // rb_crowd_prepare_match is normally only called once (during controller Create),
        // so without this the crowd colors stay frozen at their initial values.
        try{
          var controller=root.yyInst(inst,other,root.YYASSET_REF(0x00000069));
          if(controller&&typeof root.rb_crowd_prepare_match==="function"){
            root.rb_crowd_prepare_match(controller,other);
          }
        }catch(e){console.warn("[RBC27 Crowd] Failed to refresh crowd sprite:",e);}
        var master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));
        if(master&&root.yyGetBool(root.ds_map_find_value(master.gmlmap_options,"op_soundfx")))
          root.audio_play_sound(root.YYASSET_REF(0x02000006),1,false);
      }
      inst.gmlhover=hit;
      inst.gmlclicked=!!((held&&hit&&inst.rbCrowdPointerDown)||(padHeld&&inst.rbCrowdPadDown));
      inst.image_index=inst.gmlclicked?1:0;
      sync(inst);
    };
  }
  if(nativeButton&&typeof nativeButton.DrawGUI==="function"){
    var draw=nativeButton.DrawGUI;
    nativeButton.DrawGUI=function(inst,other){
      if(!inst||!inst.rbCrowdThemeButton)return draw.apply(this,arguments);
      sync(inst);
      var original=root.gml_Script_draw_hd_text;
      if(typeof original!=="function")return draw.apply(this,arguments);
      root.gml_Script_draw_hd_text=function(owner,ctx,x,y,value){
        if(owner===inst&&typeof root.gml_Script_string_hd_width==="function"&&
            typeof root.gml_Script_string_hd_height==="function"&&
            typeof root.gml_Script_draw_hd_text_transformed==="function"&&
            typeof root.draw_get_valign==="function"&&typeof root.draw_set_valign==="function"){
          var width=Number(root.gml_Script_string_hd_width(owner,ctx,value)),
            height=Number(root.gml_Script_string_hd_height(owner,ctx,value)),
            limitW=Number(inst.sprite_width)-10,limitH=Number(inst.sprite_height)-6;
          if(width>0&&height>0&&limitW>0&&limitH>0){
            var scale=Math.min(1,limitW/width,limitH/height);
            var oldAlign=root.draw_get_valign();
            // Center actual text metrics within the face, retaining the native
            // pressed-button offset and never touching the hitbox or cycling.
            root.draw_set_valign(1);
            try{
              return root.gml_Script_draw_hd_text_transformed(owner,ctx,x,y+1,value,scale,scale,0);
            }finally{root.draw_set_valign(oldAlign);}
          }
        }
        return original.apply(this,arguments);
      };
      try{return draw.apply(this,arguments);}finally{root.gml_Script_draw_hd_text=original;}
    };
  }
  root.RBC27CrowdThemes={options:function(id){return options(id).map(function(t){return t.kind;});},selected:function(){return selection?selection.kind:"default";},count:function(){return themes.size;}};
})(typeof window!=="undefined"?window:globalThis);


// RBC27: home-driven crowd density, using the existing native crowd assets.
(function installCrowdAttendance(root) {
  if (typeof root.rb_crowd_attendance!=="function") return;
  var original=root.rb_crowd_attendance;
  root.rb_crowd_attendance=function(_inst,_other,master,home,away) {
    try {
      if (!home || !root.ds_exists(home,1)) return 4;
      var info=root.rb_college_team_info(_inst,_other,home);
      var opp=away&&root.ds_exists(away,1)?root.rb_college_team_info(_inst,_other,away):null;
      var field=root.ds_map_find_value, limit=root.rb_crowd_limit;
      var name=root.rb_nil_norm(field(home,"name"));
      var type=root.rb_crowd_game_type(root.rb_crowd_get_fixture(_inst,_other,master,home,away));
      var rankHome=root.rb_crowd_rank(home),rankAway=root.rb_crowd_rank(away);
      var ranked=!!(rankHome||rankAway),bothRanked=!!(rankHome&&rankAway);
      if (type==="cfp"||type==="conference_title") return 8;
      var fbs=info.tier===1,fcs=info.tier===2,major=fbs&&info.major,sec=fbs&&info.sec;
      var lowerFbs=fbs&&!major&&[8,9,13,15].indexOf(info.conf)>=0;
      var min=sec?5:major?4:fbs?2:(info.mvfc||info.bigSky)?3:2;
      var max=major?8:fbs?7:fcs?6:5;
      if (fcs&&(info.mvfc||info.bigSky)) max=7;
      if (type==="fcs_title") {min=5;max=8;}
      else if (type==="fcs_playoff") {min=4;max=7;}
      else if (type==="bowl") {min=4;max=ranked?8:7;}
      else if (name==="nebraska"&&fbs) return 8;
      else if (major&&(name==="ucla"||name==="miami"||name==="miami fl"||name==="miami florida")) {min=3;max=7;}
      function prestigeOf(team) {
        if (!team||!root.ds_exists(team,1)) return 60;
        var value=Number(field(team,"rb_nil_prestige"));
        if (!Number.isFinite(value)||value<=0) {
          var off=Number(field(team,"offense")),def=Number(field(team,"defense"));
          value=Number.isFinite(off)&&Number.isFinite(def)?limit(60+(off+def-10)*2,20,100):60;
        }
        return limit(value,20,100);
      }
      function recordOf(team) {
        if (!team||!root.ds_exists(team,1)) return null;
        var w=Number(field(team,"wins")),l=Number(field(team,"losses"));
        return Number.isFinite(w)&&Number.isFinite(l)&&w+l>=4?w/(w+l):null;
      }
      var prestige=prestigeOf(home),awayPrestige=prestigeOf(away);
      var winPct=recordOf(home),awayWinPct=recordOf(away);
      var fans=root.rb_crowd_fan_rating(master,home);
      var score=min+(max-min)*limit((prestige-25)/65,0,1)+0.45;
      if (fans<55) score-=limit((55-fans)/35,0,2)*0.75;
      else if (fans>80) score+=limit((fans-80)/20,0,1)*0.65;
      if (winPct!==null) score+=(winPct-0.5)*1.3;
      var history=root.rb_crowd_history_entries(home);
      if (history.length) {
        var weighted=0,weightTotal=0;
        history.forEach(function(entry,i) {
          var games=entry.wins+entry.losses;
          if (games>=4) {var weight=i+1;weighted+=entry.wins/games*weight;weightTotal+=weight;}
        });
        if (weightTotal) score+=(weighted/weightTotal-0.5)*1.4;
      }
      // Home support matters more than visitor quality; never cap mismatches.
      if (type==="regular"&&opp) {
        if ((fbs&&opp.tier>1)||(fcs&&opp.tier>2)||(major&&opp.tier===1&&!opp.major)) score-=0.45;
        else if (opp.tier<info.tier||(!major&&opp.tier===1&&opp.major)) score+=0.75;
        else if (awayPrestige>=75) score+=0.45;
      }
      if (ranked) score+=bothRanked?1.35:0.8;
      var opponentId=away?Number(field(away,"uid"))||0:0;
      var homeId=Number(field(home,"uid"))||0;
      var gameWeek=Number(master.gmlweek)||0,season=Number(master.gmlyear)||1;
      var seed=Math.abs(Math.sin(homeId*12.9898+opponentId*78.233+gameWeek*37.719+season*3.117))*43758.5453;
      var roll=seed-Math.floor(seed);
      score+=(roll-0.5)*0.65;
      // Sparse crowds are rare and require two weak, unranked programs.
      var poorHome=winPct!==null?winPct<=0.25:prestige<=35;
      var poorAway=awayWinPct!==null?awayWinPct<=0.25:awayPrestige<=35;
      var lowInterest=type==="regular"&&!ranked&&opp&&poorHome&&poorAway&&
        ((lowerFbs&&opp.tier===1&&!opp.major&&[8,9,13,15].indexOf(opp.conf)>=0)||
         (!fbs&&opp.tier===info.tier))&&prestige<=55&&awayPrestige<=55;
      if (lowInterest&&roll<0.18) return 1;
      return limit(Math.round(score),min,max);
    } catch(error) {
      console.warn("[RBC27 Crowd] Attendance override unavailable",error);
      return original.apply(this,arguments);
    }
  };
})(typeof window!=="undefined"?window:globalThis);

// RBC27: deterministic, display-only projected score margins for dynasty matchups.
(function installMatchForecast(root) {
  "use strict";
  if (root.RBC27MatchForecast) return;
  var objects=root.JSON_game&&root.JSON_game.GMObjects;
  var prematch=objects&&objects.find(function(o){return o&&o.pName==="obj_prematch";});
  if (!prematch||typeof prematch.DrawGUI!=="function") return;
  var cache=new WeakMap();
  function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
  function field(t,k){try{return root.ds_map_find_value(t,k);}catch(_){return undefined;}}
  function number(t,k,fallback){var v=field(t,k);return v==null||v===""||!Number.isFinite(Number(v))?fallback:Number(v);}
  function valid(t){return t!=null&&t!==-4&&t!==-1&&number(t,"uid",-1)>=0;}
  function profile(inst,other,t) {
    var info=root.rb_college_team_info(inst,other,t);
    var tier=Number(info.tier), conf=Number(info.conf);
    if (tier<1||tier>3) return null;
    // Conference priors follow the game's current division/conference table.
    // Raw 1-10 team strengths avoid double-counting matchup adjustments or difficulty.
    var league=tier===1?0:tier===2?-17:-32;
    if(tier===1) {
      if(info.sec) league+=10;
      else if(conf===5||conf===16) league+=9;
      else if(info.major) league+=7;
      else if(conf===3||conf===12) league+=2;
      else if(conf===8||conf===15||conf===6) league-=1.5;
    } else if(tier===2) {
      if(info.mvfc||info.bigSky) league+=3.5;
      else if(conf===31||conf===35||conf===37) league+=1;
      else if(conf===25||conf===27||conf===30) league-=2;
    } else {
      if([47,48,51,53,54].indexOf(conf)>=0) league+=2;
      else if([40,42,46,56].indexOf(conf)>=0) league-=1.5;
    }
    var off=clamp(number(t,"offense",5),1,10);
    var def=clamp(number(t,"defense",5),1,10);
    var stars=3.0*(0.55*(off-5.5)+0.45*(def-5.5));
    var w=Math.max(0,number(t,"wins",0)), l=Math.max(0,number(t,"losses",0));
    var ties=Math.max(0,number(t,"ties",0)), n=w+l+ties;
    // Four neutral prior games keep September records from swamping team quality.
    var record=13*(w-l)/(n+4);
    return {uid:number(t,"uid",-1),tier:tier,conf:conf,league:league,stars:stars,
      prior:league+stars,record:record,n:n};
  }
  function scheduleAdjustments(inst,other,master,a,h,week) {
    var out=[{games:0,sos:0,form:0},{games:0,sos:0,form:0}];
    if(root.global&&(root.global.gmlexhibition||root.global.rbCollegeExhibition))return out;
    if(!(week>1)||!master||master.gmlschedule==null||master.gmlteamlist==null)return out;
    try {
      var byUid=new Map([[a.uid,a],[h.uid,h]]);
      for(var i=0,n=root.ds_list_size(master.gmlteamlist);i<n;i++){
        var t=root.ds_list_find_value(master.gmlteamlist,i);
        if(!valid(t))continue;
        var p=profile(inst,other,t);
        if(p&&!byUid.has(p.uid))byUid.set(p.uid,p);
      }
      for(var j=0,m=root.ds_list_size(master.gmlschedule);j<m;j++){
        var f=root.ds_list_find_value(master.gmlschedule,j);
        var fw=number(f,"week",-1), as=number(f,"away_score",-1), hs=number(f,"home_score",-1);
        if(fw<1||fw>=week||as<0||hs<0)continue;
        var aid=number(f,"away_team",-1),hid=number(f,"home_team",-1);
        [a,h].forEach(function(p,side){
          if(p.uid!==aid&&p.uid!==hid)return;
          var away=p.uid===aid,opp=byUid.get(away?hid:aid);
          if(!opp||opp.uid===p.uid)return;
          var s=out[side], typical=p.tier===1?3:p.tier===2?-17:-32;
          // Schedule strength uses opponent talent, conference and current record.
          s.sos+=clamp(opp.prior+opp.record*0.55-typical,-24,24);
          // Recent scoring residual is clipped so one blowout cannot dominate.
          var neutral=false;
          if(typeof root.rb_crowd_fixture_is_neutral==="function") {
            try{neutral=!!root.rb_crowd_fixture_is_neutral(inst,other,f);}catch(_){}
          }
          var expected=p.prior-opp.prior+(neutral?0:away?-3:3);
          var observed=away?as-hs:hs-as;
          s.form+=clamp(observed-expected,-24,24);
          s.games++;
        });
      }
    }catch(_){return [{games:0,sos:0,form:0},{games:0,sos:0,form:0}];}
    return out;
  }
  function power(p,s){
    return p.prior+p.record+clamp(0.32*s.sos/(s.games+3),-6,6)+
      clamp(0.20*s.form/(s.games+4),-4.5,4.5);
  }
  function projection(inst,other,master,away,home) {
    if(!valid(away)||!valid(home))return null;
    var a=profile(inst,other,away),h=profile(inst,other,home);
    if(!a||!h||a.uid===h.uid)return null;
    var week=Number(master.gmlweek)||1, neutral=false;
    if(typeof root.rb_crowd_match_context==="function"){
      try{var ctx=root.rb_crowd_match_context(inst,other,master,home,away);neutral=!!(ctx&&ctx.neutral);}catch(_){}
    }
    var names=[String(field(away,"name")||"").toLowerCase().trim(),String(field(home,"name")||"").toLowerCase().trim()];
    if((names.indexOf("florida")>=0&&names.indexOf("georgia")>=0)||
       (names.indexOf("texas")>=0&&names.indexOf("oklahoma")>=0))neutral=true;
    var s=scheduleAdjustments(inst,other,master,a,h,week);
    var ap=power(a,s[0]),hp=power(h,s[1]),hfa=neutral?0:3;
    var raw=clamp(hp-ap+hfa,-70,70);
    var margin=Math.sign(raw)*Math.round(Math.abs(raw)*2)/2;
    return {away:margin===0?0:margin,home:margin===0?0:-margin,
      awayPower:ap,homePower:hp,homeAdvantage:hfa,awayScheduleGames:s[0].games,homeScheduleGames:s[1].games};
  }
  function format(n){return n===0?"EVEN":(n>0?"+":"-")+Math.abs(n).toFixed(1);}
  var nativeDraw=prematch.DrawGUI;
  var warned=false;
  prematch.DrawGUI=function(inst,other){
    var records=inst&&inst.gmlrecord, old0,old1,changed=false;
    if(root.global&&(root.global.gmlexhibition||root.global.rbCollegeExhibition)&&Array.isArray(records)){
      old0=records[0];old1=records[1];records[0]="";records[1]="";
      try{return nativeDraw.apply(this,arguments);}finally{records[0]=old0;records[1]=old1;}
    }
    try{
      if(Array.isArray(records)&&typeof records[0]==="string"&&typeof records[1]==="string"&&
          root.gml_Script_s_is_co_mode(inst,other)&&valid(inst.gmlteam0)&&valid(inst.gmlteam1)){
        var master=root.yyInst(inst,other,root.YYASSET_REF(0x00000062));
        if(master){
          var a=inst.gmlteam0,h=inst.gmlteam1;
          var stamp=[master.gmlyear,master.gmlweek,master.gmlschedule,records[0],records[1],
            number(a,"uid",-1),number(h,"uid",-1),number(a,"offense",5),number(a,"defense",5),
            number(h,"offense",5),number(h,"defense",5),number(a,"conference",-1),number(h,"conference",-1)].join("|");
          var saved=cache.get(inst);
          if(!saved||saved.master!==master||saved.stamp!==stamp){
            saved={master:master,stamp:stamp,result:projection(inst,other,master,a,h)};
            cache.set(inst,saved);
          }
          if(saved.result){
            old0=records[0];old1=records[1];changed=true;
            records[0]=old0+"   "+format(saved.result.away);
            records[1]=old1+"   "+format(saved.result.home);
          }
        }
      }
    }catch(e){
      if(!warned){warned=true;console.warn("[RBC27 forecast] Keeping native record labels",e);}
    }
    try{return nativeDraw.apply(this,arguments);}
    finally{if(changed){records[0]=old0;records[1]=old1;}}
  };
  // Read-only diagnostic for developer testing. No effect on game simulation.
  root.RBC27MatchForecast={preview:projection,format:format};
})(typeof window!=="undefined"?window:globalThis);
