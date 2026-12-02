/* RBC27 Special Teams AI v3.3.
 * Native kickoff coverage lanes and post-catch pursuit, plus user-controlled
 * kickoff selection/kicking/return coverage. Single script; loaded on main
 * after defense-rework and offense-rework, before GameMaker_Init.
 * Preserve the game's native PAT/FG blocking, ball flight and tackles.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27SpecialTeamsAI) return;

  // Existing live-defense null-path fix: preserve the behavior for valid paths.
  var nativePathExists = root.path_exists;
  if (typeof nativePathExists === 'function' && !root.__rbc27NullPathGuard) {
    root.path_exists = function (path) {
      if (path == null || (typeof path === 'object' && path.id == null))
        return false;
      return nativePathExists.apply(this, arguments);
    };
    root.__rbc27NullPathGuard = true;
  }

  // In the "Both" drive-direction option, bothDirection() describes the
  // KICKING team's normal offensive direction. Native kickoff formations,
  // however, interpret gmldrivedir as the RECEIVER'S direction (they flip
  // the kick/coverage-facing and ball's kickoff target automatically).
  // Apply the receiving direction ONLY while down 99 is being set up.
  // Do not alter possession, fixed-direction modes, or ordinary drives.
  var originalBothSync = root.RBDefense && root.RBDefense.syncBothDirection;
  if (typeof originalBothSync === 'function') {
    root.RBDefense.syncBothDirection = function (cont) {
      if (cont && Number(cont.gmldown) === 99 &&
          typeof this.bothEnabled === 'function' && this.bothEnabled(cont) &&
          typeof this.bothDirection === 'function') {
        var kickerDrive = Number(this.bothDirection(cont));
        if (kickerDrive === 1 || kickerDrive === -1) {
          var receiverDrive = -kickerDrive;
          if (Number(cont.gmldrivedir) === receiverDrive) return false;
          cont.gmldrivedir = receiverDrive;
          return true;
        }
      }
      return originalBothSync.apply(this, arguments);
    };
  }

  // IMPORTANT: The native player Step calls s_get_destination. When the ball
  // has been caught (state 5), the destination pipeline is:
  //   s_get_destination -> s_received_AI_new -> s_received_AI_kickoff
  // It does NOT call s_aim_AI_kickoff at this point. That earlier function
  // handles the in-flight/native lane behavior. Do not replace it.
  var originalReceived = root.gml_Script_s_received_AI_kickoff;
  var originalAim = root.gml_Script_s_aim_AI_kickoff;
  if (typeof originalReceived !== 'function' || typeof originalAim !== 'function') {
    console.warn('[RBC27 special teams] Native kickoff AI hooks unavailable');
    return;
  }

  var ASSET_CONTROLLER = 0x00000069;
  var ASSET_DEFENSE = 0x0000006d;
  var activeReturns = 0;
  var receivedCalls = 0;
  var aimCalls = 0;
  var pursuitApplications = 0;
  var lastReason = 'no kickoff return evaluated';

  function firstInstance(handle) {
    if (handle == null || handle === -4) return null;
    // GameMaker uses instance HANDLES, including reference objects. The handle
    // is not the mutable player/ball instance; GetWithArray must resolve it.
    try {
      var found = root.GetWithArray(handle);
      if (found) {
        if (Array.isArray(found)) {
          if (found.length) return found[0];
        } else {
          var keys = Object.keys(found);
          if (keys.length) return found[keys[0]];
        }
      }
    } catch (_) {}
    // Already-resolved GameMaker instance (not an arbitrary ref wrapper).
    if (typeof handle === 'object' && Number.isFinite(Number(handle.x)) &&
        Number.isFinite(Number(handle.y))) return handle;
    try {
      if (typeof root.yyInst === 'function') {
        var resolved = root.yyInst(null, null, handle);
        if (resolved && Number.isFinite(Number(resolved.x))) return resolved;
      }
    } catch (_) {}
    return null;
  }
  function controller() { return firstInstance(root.YYASSET_REF(ASSET_CONTROLLER)); }
  function ball() {
    if (!root.global) return null;
    // Mirrors the game's own RBDefense.ball() and original receive_ball:
    // GetWithArray(global.gmlmaster_ball)[0]. NEVER return the raw handle.
    var b = firstInstance(root.global.gmlmaster_ball);
    return b && typeof b.gmlstate !== 'undefined' ? b : null;
  }
  function carrierOf(b) { return b ? firstInstance(b.gmlholder) : null; }
  function liveKickReturn(cont, b) {
    return cont && b && Number(cont.gmlstate) === 2 &&
      Number(cont.gmldown) === 99 && Number(b.gmlstate) === 5 &&
      !b.gmlis_dead;
  }
  function coveragePlayer(p, carrier) {
    // The original kickoff puts the coverage team in obj_playerDF, with
    // gmlposition 12. The kicker (position 1) is NOT affected.
    return p && !p.gmloffense && Number(p.gmlposition) === 12 &&
      !p.gmldead && !(p.gmltackling && p.gmltackling !== -4) &&
      carrier && !carrier.gmldead && !!carrier.gmloffense &&
      carrier.gmloffense !== p.gmloffense &&
      Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) &&
      Number.isFinite(Number(carrier.x)) && Number.isFinite(Number(carrier.y));
  }
  function pursue(p, carrier) {
    var dx = Number(carrier.x) - Number(p.x);
    var dy = Number(carrier.y) - Number(p.y);
    var distance = Math.hypot(dx, dy);
    // Lead by at most two animation frames. No lane Y offset after the catch;
    // outside gunners must move UP/DOWN to close on the actual returner.
    var lead = Math.min(2, distance / 130);
    var vx = Number(carrier.hspeed) || 0;
    var vy = Number(carrier.vspeed) || 0;
    var tx = Number(carrier.x) + vx * lead;
    var ty = Math.max(140, Math.min(460, Number(carrier.y) + vy * lead));
    if (typeof root.point_direction === 'function') {
      p.gmljdir = root.point_direction(p.x, p.y, tx, ty);
      p.gmljforce = 1.2;
      pursuitApplications++;
    }
  }

  function correctPostCatchSteering(p) {
    var cont = controller();
    var b = ball();
    if (!liveKickReturn(cont, b)) {
      lastReason = !b ? 'ball handle not resolved' :
        'not live held kickoff (state=' + b.gmlstate + ', down=' +
        (cont && cont.gmldown) + ')';
      return;
    }
    var carrier = carrierOf(b);
    if (!carrier) { lastReason = 'holder handle not resolved'; return; }
    if (!coveragePlayer(p, carrier)) {
      lastReason = 'not an eligible coverage player';
      return;
    }
    lastReason = 'pursuing returner';
    pursue(p, carrier);
    activeReturns++;
  }

  // First route after catch: s_get_destination -> s_received_AI_new ->
  // s_received_AI_kickoff. Apply pursuit after native blockers and returner AI.
  root.gml_Script_s_received_AI_kickoff = function (p, other) {
    var result = originalReceived.apply(this, arguments);
    receivedCalls++;
    correctPostCatchSteering(p);
    return result;
  };

  // IMPORTANT SECOND ROUTE: the custom player Step in RetroBowl.js invokes
  // RBDefenseRework.updateDestination AFTER s_get_destination, and that calls
  // s_aim_AI_defense -> s_aim_AI_kickoff AGAIN even after the catch. Without
  // this second hook it overwrites pursuit with straight horizontal lanes.
  // For the airborne kickoff (state != 5) use 100% original lane behavior.
  root.gml_Script_s_aim_AI_kickoff = function (p, other) {
    var result = originalAim.apply(this, arguments);
    aimCalls++;
    correctPostCatchSteering(p);
    return result;
  };

  root.__rbc27SpecialTeamsAI = true;
  root.RBC27SpecialTeamsAI = {
    version: '3.3',
    debug: function () {
      var cont = controller();
      var b = ball();
      var holder = carrierOf(b);
      var defenders = [];
      try {
        defenders = root.GetWithArray(root.YYASSET_REF(ASSET_DEFENSE)) || [];
      } catch (_) {}
      var coverageCount = 0;
      for (var i = 0; i < defenders.length; i++) {
        if (defenders[i] && !defenders[i].gmloffense &&
            Number(defenders[i].gmlposition) === 12 && !defenders[i].gmldead)
          coverageCount++;
      }
      return {
        version: '3.3',
        kicking: cont ? cont.gmlkicking : null,
        down: cont ? cont.gmldown : null,
        ballState: b ? b.gmlstate : null,
        ballResolved: !!b,
        holderId: b ? b.gmlholder : null,
        holderOffense: holder ? holder.gmloffense : null,
        holderPosition: holder ? { x: holder.x, y: holder.y } : null,
        coverageCount: coverageCount,
        receivedCalls: receivedCalls,
        aimCalls: aimCalls,
        pursuitApplications: pursuitApplications,
        pursuingFrames: pursuitApplications, // Backward-compatible debug field.
        lastReason: lastReason
      };
    }
  };
  console.info('[RBC27 special teams] v3.3 native kickoff pursuit');
})(typeof window !== 'undefined' ? window : null);


/* User-controlled kickoffs, integrated from the prior user-kickoff module.
 * Five randomly offered coverage players (not the kicker), native kick timing,
 * roster kicker ratings, and user post-kick coverage direction.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27UserKickoff) return;

  var CONT = 0x69, MASTER = 0x62, COVERAGE = 0x6d;
  var BALL_HELD = 5, BALL_FLYING = 3;
  var activeBall = null, selected = null, choices = [];
  var phase = 'idle'; // idle -> select -> direction -> power -> launch -> flight -> return
  var lockedDirection = null, aimWidth = 0, kickLimitApplied = false;
  var releaseSelectionInput = false, mouseDrag = null;
  var lastGamepadSelection = null, padAxisLatched = false;
  var userKicks = 0, catches = 0;
  // Manual user kickoffs are retired; use native simulated kickoffs.
  var enabled = false;

  function instances(handle) {
    if (handle == null || handle === -4 || typeof root.GetWithArray !== 'function') return [];
    try {
      var found = root.GetWithArray(handle);
      if (!found) return [];
      if (Array.isArray(found)) return found;
      return Object.keys(found).map(function (key) { return found[key]; });
    } catch (_) { return []; }
  }
  function first(handle) { return instances(handle)[0] || null; }
  function asset(id) { return root.YYASSET_REF(id); }
  function controller() { return first(asset(CONT)); }
  function master() { return first(asset(MASTER)); }
  function ball() { return root.global ? first(root.global.gmlmaster_ball) : null; }
  function clamp(v,lo,hi) {return Math.max(lo,Math.min(hi,v));}
  function numeric(v,fallback) {var n=Number(v);return Number.isFinite(n)?n:fallback;}
  // global.gmlgp is an INPUT STRUCT, not a GameMaker instance handle.
  // Use the exact source/stick mapping already proven by live defense.
  function gp() {
    if (!root.global || !root.global.gmlgamepad) return null;
    if (root.RBDefense && typeof root.RBDefense.gamepad==='function')
      return root.RBDefense.gamepad();
    var gamepad=root.global.gmlgp;
    return gamepad && Number.isFinite(Number(gamepad.gmlslot)) &&
      Number(gamepad.gmlslot)>=0 ? gamepad : null;
  }
  function buttonDown() {
    if (typeof root.mouse_check_button === 'function' && root.mouse_check_button(1)) return true;
    var p=gp();
    return !!(p && root.global && typeof root.gamepad_button_check === 'function' &&
      root.gamepad_button_check(p.gmlslot,root.global.gmlgp_select));
  }
  function isLive(cont) {
    if (!cont || !enabled || Number(cont.gmlstate) !== 2 ||
        !activeBall || ball() !== activeBall || activeBall.gmlis_dead ||
        (root.global && root.global.gmlreplay_do)) return false;
    // A receiving CPU can take possession DURING a playable user kickoff.
    // Native change_possession may clear gmlkicking and advance down to 1
    // at the catch; do not mistake that transition for a finished return.
    var down=Number(cont.gmldown), kicking=Number(cont.gmlkicking);
    if (down===99 && kicking===3) return true;
    return (phase==='flight' || phase==='return') &&
      Number(activeBall.gmlstate)===BALL_HELD &&
      (down===99 || down===1) && (kicking===0 || kicking===3);
  }
  function isManual(cont) {
    return isLive(cont) && phase !== 'idle';
  }
  function userHasKickoff(cont) {
    var m=master();
    if (!enabled || !cont || !m || m.gmlgamepractice || m.gmlqb_mode ||
        Number(cont.gmlquarter) > 4 || root.global && root.global.gmlreplay_do) return false;
    // Preserve the default simulated kickoffs for CPU teams and play-sim.
    if (Number(cont.gmlpossession) !== Number(cont.gmlhuman_team) &&
        !(root.global && root.global.gmlexhibition && Number(m.gmlplayerteamindex) === -1)) return false;
    if (typeof root.gml_Script_s_simming_action === 'function') {
      try { if (root.gml_Script_s_simming_action(cont,cont)) return false; } catch (_) {}
    }
    // Per-phase RBC27 toggle: OFF uses the game's original simulated kickoff.
    if (typeof root.rb_phase_enabled === 'function' &&
        !root.rb_phase_enabled('kickoff')) return false;
    if (root.global && root.global.rbSpecialTeamsMode === false) return false;
    if (m.gmlmap_options && typeof root.ds_map_exists === 'function') {
      try {
        if (root.ds_map_exists(m.gmlmap_options,'rb_special_teams') &&
            !root.ds_map_find_value(m.gmlmap_options,'rb_special_teams')) return false;
      } catch (_) {}
    }
    return true;
  }
  function isOrdinaryKickStage(cont) {
    // Normal kickoff commentary, not the legacy onside-kick choice/results.
    return [0,1,2,3,4,12,13].indexOf(Number(cont.gmlcomm_stage)) >= 0;
  }
  function clear() {
    phase='idle'; activeBall=null; selected=null; choices=[];
    releaseSelectionInput=false; mouseDrag=null; padAxisLatched=false;
    lockedDirection=null; aimWidth=0; kickLimitApplied=false;
    kickOutOfBounds=false;
    lastGamepadSelection=null;
  }
  function eligible(p) {
    return p && !p.gmloffense && Number(p.gmlposition) === 12 &&
      !p.gmldead && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y));
  }
  function makeChoices() {
    var players=instances(asset(COVERAGE)).filter(eligible);
    for (var i=players.length-1;i>0;i--) {
      var j=Math.floor(Math.random()*(i+1));
      var swap=players[j]; players[j]=players[i]; players[i]=swap;
    }
    choices=players.slice(0,5);
    lastGamepadSelection=choices[0]||null;
    return choices.length;
  }
  function useStarKicker(kicker,cont) {
    if (!kicker || !cont || Number(kicker.gmlposition) !== 1 || kicker.gmloffense) return;
    // The native kickoff keeps possession with the KICKING team until the
    // return ends. Its obj_playerDF kicker uses that team's real K roster.
    var rosters=cont.gmlteam_roster;
    var roster=rosters && rosters[Number(cont.gmlpossession)];
    var pmap=-4;
    if (roster != null && roster !== -4 &&
        typeof root.gml_Script_s_get_player_by_position_from_roster === 'function') {
      try {pmap=root.gml_Script_s_get_player_by_position_from_roster(kicker,cont,10,1,roster);} catch (_) {}
    }
    var strength, accuracy;
    if (pmap && pmap !== -4) {
      kicker.gmlpmap=pmap;
      try {
        strength=Number(root.gml_Script_s_get_attribute(kicker,cont,pmap,'strength'));
        accuracy=Number(root.gml_Script_s_get_attribute(kicker,cont,pmap,'skill'));
      } catch (_) {}
      try {
        var fname=String(root.ds_map_find_value(pmap,'fname')||'');
        var lname=String(root.ds_map_find_value(pmap,'lname')||'');
        kicker.gmlpos_name2=(fname?fname.slice(0,1)+'.':'')+lname;
        kicker.gmlpos_name=kicker.gmlpos_name2+' [K]';
        var skin=root.ds_map_find_value(pmap,'skin');
        if (skin != null && typeof root.gml_Script_s_get_skin_colour_by_index === 'function') {
          var color=root.gml_Script_s_get_skin_colour_by_index(kicker,cont,skin);
          kicker.gmlcol_skin_r=root.color_get_red(color)/255;
          kicker.gmlcol_skin_g=root.color_get_green(color)/255;
          kicker.gmlcol_skin_b=root.color_get_blue(color)/255;
        }
      } catch (_) {}
    }
    // Non-star kickers stay serviceable and scale with their team's quality,
    // rather than always receiving the minimum native kickoff values.
    var generic=cont.gmlteam_offense &&
      numeric(cont.gmlteam_offense[Number(cont.gmlpossession)],4);
    strength=clamp(numeric(strength,clamp(generic,2,7)),1,10);
    accuracy=clamp(numeric(accuracy,clamp(generic,2,7)),1,10);
    kicker.gmlmy_kick_power=0.065+0.001235*strength;
    kicker.gmlmy_kick_skill=accuracy;
    kicker.rbUserKickoffKicker=true;
  }
  function bindKicker(cont) {
    var football=ball();
    var kicker=football && first(football.gmlholder);
    if (!kicker || Number(kicker.gmlposition) !== 1 || kicker.gmloffense) {
      kicker=instances(asset(COVERAGE)).filter(function(p){
        return p && !p.gmloffense && Number(p.gmlposition)===1;
      })[0]||null;
      if (football && kicker) football.gmlholder=kicker.id;
    }
    if (kicker) useStarKicker(kicker,cont);
    return kicker;
  }
  // Real kickoff/return units share the punt roster-star convention.
  // Use the fastest ACTIVE skill-position players, never duplicate maps.
  // A school without enough eligible players gets anonymous native actors.
  var kickoffRoles={RB:true,WR:true,TE:true,OLB:true,MLB:true,
    LB:true,DB:true,S:true};
  var kickoffRosterStats={kicking:0,receiving:0};
  function kickoffMapValue(map,key,fallback) {
    try {
      var value=root.ds_map_find_value(map,key);
      return value==null?fallback:value;
    }catch(_){return fallback;}
  }
  function kickoffRole(map) {
    var tag=String(kickoffMapValue(map,'rb_depth_pos','')||'').toUpperCase();
    if(tag)return tag;
    return ({1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',6:'DL',
      7:'OLB',8:'DB',9:'S',10:'K',11:'P'})[
        numeric(kickoffMapValue(map,'position',0),0)]||'';
  }
  function kickoffRating(map,key) {
    var value;
    try {
      if(typeof root.gml_Script_s_get_attribute==='function')
        value=Number(root.gml_Script_s_get_attribute(null,null,map,key));
    }catch(_){}
    if(!Number.isFinite(value))
      value=Number(kickoffMapValue(map,key,1));
    return clamp(numeric(value,1),1,10);
  }
  function kickoffPlayerPool(cont,team) {
    var roster=cont.gmlteam_roster&&cont.gmlteam_roster[team];
    if(!roster||roster===-4||!root.ds_list_size||
       !root.ds_list_find_value)return [];
    var found=[],n=0;
    try {n=root.ds_list_size(roster);}catch(_){return found;}
    for(var i=0;i<n;i++){
      var map;
      try {map=root.ds_list_find_value(roster,i);}catch(_){continue;}
      if(!map||map===-4||!kickoffRoles[kickoffRole(map)])continue;
      if(numeric(kickoffMapValue(map,'condition',1),1)<0 ||
         kickoffMapValue(map,'backup',false) ||
         kickoffMapValue(map,'rb_reserve',false) ||
         kickoffMapValue(map,'redshirt',false))continue;
      if(root.gml_Script_s_player_benched)
        try {if(root.gml_Script_s_player_benched(null,null,map))continue;}catch(_){}
      found.push(map);
    }
    // Speed first; stamina, skill and strength break ties.
    found.sort(function(a,b){
      var keys=['speed','stamina','skill','strength'];
      for(var k=0;k<keys.length;k++){
        var diff=kickoffRating(b,keys[k])-kickoffRating(a,keys[k]);
        if(diff)return diff;
      }
      return 0;
    });
    return found;
  }
  function bindKickoffStar(p,map,cpu) {
    p.gmlpmap=map;
    p.rbKickoffRosterStar=true;
    p.rbCpuRosterStar=cpu;
    p.rbDefensiveRosterStar=false;
    var tag=kickoffRole(map),firstName=String(kickoffMapValue(map,'fname','')||''),
      lastName=String(kickoffMapValue(map,'lname','')||'');
    p.gmlpos_name2=(firstName?firstName.charAt(0)+'.':'')+lastName;
    p.gmlpos_name=p.gmlpos_name2+' ['+tag+']';
    p.gmlpos_name3='';
    var speed=kickoffRating(map,'speed'),strength=kickoffRating(map,'strength'),
      skill=kickoffRating(map,'skill'),stamina=kickoffRating(map,'stamina');
    p.gmlskill=skill;p.gmlstamina=stamina;p.rbGameplaySpeed=speed;
    // Preserve kickoff lanes and return AI; only calibrate the native actor
    // to the chosen player in the same way as punt return stars.
    if(Number(p.gmlposition)===14) {
      p.gmlmy_accel=0.062+0.0058*speed;
      p.gmlstrength=1+0.20*strength;
    } else {
      p.gmlmy_accel=numeric(p.gmlmy_accel,0.085)*(0.78+0.044*speed);
      p.gmlstrength=numeric(p.gmlstrength,5)*(0.73+0.052*strength);
      if(Number.isFinite(Number(p.gmlmy_tackle_limit)))
        p.gmlmy_tackle_limit*=0.84+0.025*skill;
    }
    if(root.gml_Script_s_get_skin_colour_by_index&&root.color_get_red&&
       root.color_get_green&&root.color_get_blue) {
      try {
        var skin=Number(kickoffMapValue(map,'skin',-1));
        if(Number.isFinite(skin)&&skin>=0&&skin<=2) {
          var color=root.gml_Script_s_get_skin_colour_by_index(p,p,skin);
          p.gmlcol_skin_r=root.color_get_red(color)/255;
          p.gmlcol_skin_g=root.color_get_green(color)/255;
          p.gmlcol_skin_b=root.color_get_blue(color)/255;
        }
      }catch(_){}
    }
  }
  function assignKickoffUnit(players,pool,cpu) {
    var assigned=0;
    players.forEach(function(p){
      if(!p||p.gmldead)return;
      // Old native kick-returner maps may already be set. Clear before
      // assignment so missing spots never impersonate a real star.
      p.rbKickoffRosterStar=false;p.rbCpuRosterStar=false;
      p.rbDefensiveRosterStar=false;
      p.gmlpmap=-4;p.gmlpos_name2='';p.gmlpos_name='';
      p.gmlpos_name3='';
      var map=pool.shift();
      if(map){bindKickoffStar(p,map,cpu);assigned++;}
    });
    return assigned;
  }
  function populateKickoffStars(cont) {
    if(!cont||cont.rbLivePunt||Number(cont.gmldown)!==99 ||
       Number(cont.gmlkicking)!==3 ||
       root.global&&root.global.rbSpecialTeamsMode===false)return;
    var m=master();
    if(m&&m.gmlmap_options&&root.ds_map_exists&&root.ds_map_find_value)
      try {
        if(root.ds_map_exists(m.gmlmap_options,'rb_special_teams') &&
           !root.ds_map_find_value(m.gmlmap_options,'rb_special_teams'))return;
      }catch(_){}
    var kickingTeam=Number(cont.gmlpossession),receivingTeam=1-kickingTeam;
    if(kickingTeam!==0&&kickingTeam!==1)return;
    var kickers=instances(asset(COVERAGE)).filter(function(p){
      return p&&!p.gmloffense&&Number(p.gmlposition)!==1;
    });
    var receivers=instances(asset(0x6c)).filter(function(p){
      return p&&p.gmloffense;
    });
    // The primary returner is chosen first so the actual ball carrier has
    // the highest speed; the rest of the unit takes the remaining players.
    receivers.sort(function(a,b){
      return (Number(b.gmlposition)===14?1:0)-
        (Number(a.gmlposition)===14?1:0);
    });
    kickoffRosterStats.kicking=assignKickoffUnit(kickers,
      kickoffPlayerPool(cont,kickingTeam),
      kickingTeam!==Number(cont.gmlhuman_team));
    kickoffRosterStats.receiving=assignKickoffUnit(receivers,
      kickoffPlayerPool(cont,receivingTeam),
      receivingTeam!==Number(cont.gmlhuman_team));
  }
  var originalSetUpKickoff=root.gml_Script_s_set_up_kickoff;
  if(typeof originalSetUpKickoff==='function') {
    root.gml_Script_s_set_up_kickoff=function(cont,other) {
      var result=originalSetUpKickoff.apply(this,arguments);
      populateKickoffStars(cont);
      return result;
    };
    // Engine script_execute may cache the old script pointer.
    if(root.JSON_game&&Array.isArray(root.JSON_game.Scripts))
      for(var kc=0;kc<root.JSON_game.Scripts.length;kc++)
        if(root.JSON_game.Scripts[kc]===originalSetUpKickoff)
          root.JSON_game.Scripts[kc]=root.gml_Script_s_set_up_kickoff;
  }
  // The stock player renderer already draws stars pre-kick, but it omits
  // non-carrier stars once the ball flies. Keep every REAL roster star
  // visible during both kickoff coverage and return, in its proper color.
  var originalKickoffPlayerDraw=root.gml_Object_obj_player_Draw_0;
  if(typeof originalKickoffPlayerDraw==='function')
    root.gml_Object_obj_player_Draw_0=function(p,other) {
      var cont=controller(),b=ball();
      if(p&&p.rbKickoffRosterStar&&cont&&!cont.rbLivePunt&&
         Number(cont.gmldown)===99&&Number(cont.gmlstate)===2&&
         root.draw_sprite_ext&&b) {
        var state=Number(b.gmlstate),cpu=!!p.rbCpuRosterStar;
        var nativeStar=state===0||state===2||
          (state===5&&b.gmlholder===p.id) ||
          (cpu&&!p.gmloffense);
        if(!nativeStar) {
          var alpha=(Math.sin((root.g_pBuiltIn&&
            root.g_pBuiltIn.get_current_time?
            root.g_pBuiltIn.get_current_time():0)/200)+1)/2;
          root.draw_sprite_ext(p,asset(0x01000055),0,
            p.x,numeric(p.y,0)-numeric(p.gmlz,0)-
              numeric(p.sprite_height,0)-6,
            numeric(p.image_xscale,2),numeric(p.image_yscale,2),
            0,cpu?255:65535,alpha);
        }
      }
      return originalKickoffPlayerDraw.apply(this,arguments);
    };
  root.RBC27KickoffStars={debug:function(){
    return {kicking:kickoffRosterStats.kicking,
      receiving:kickoffRosterStats.receiving};
  }};

  function start(cont,other) {
    clear();
    if (root.RBDefense && typeof root.RBDefense.clearScoringTransition==='function')
      root.RBDefense.clearScoringTransition();
    cont.rbKickoffOutOfBoundsPending=null;
    cont.gmldown=99;
    cont.gmlstate=2;
    cont.gmlcomm_proceed=false;
    cont.gmllast_play=1;
    // Stock s_kick_off enters a live return with possession STILL assigned
    // to the kicking side. obj_playerDF is that side; obj_playerOF receives.
    // Flipping possession here instead gave the kick to the CPU, placed our
    // team on return, and reversed the post-return possession again.
    root.gml_Script_s_set_up_play(cont,other,true);
    // Stage-one commentary can leave a pending alarm from the simulated
    // kickoff path; it must not interrupt a live kick in two seconds.
    if (cont.alarm && cont.alarm.length>1)cont.alarm[1]=0;
    activeBall=ball();
    if (!activeBall || Number(cont.gmlkicking)!==3) {
      clear();
      return false;
    }
    bindKicker(cont);
    makeChoices();
    // Direction first; do not let native power timing start until aimed.
    phase=choices.length?'select':'direction';
    releaseSelectionInput=false;
    cont.gmltap_msg=phase==='select'?
      'SELECT A KICKOFF COVERAGE PLAYER':'SELECT KICK DIRECTION';
    userKicks++;
    return true;
  }

  // Before native kickoff power calculation: differentiate user and CPU.
  var originalKickOff=root.gml_Script_s_kick_off;
  if (typeof originalKickOff==='function' && typeof root.gml_Script_s_set_up_play==='function') {
    root.gml_Script_s_kick_off=function(cont,other) {
      if (userHasKickoff(cont) && isOrdinaryKickStage(cont) && start(cont,other)) return;
      return originalKickOff.apply(this,arguments);
    };
  }

  // This stock test is TRUE on ALL kickoffs, so without this override the CPU
  // automatically locks 55 power and immediately kicks even for the user.
  var originalAutoKick=root.gml_Script_s_cpu_is_kicking_off;
  if (typeof originalAutoKick==='function') {
    root.gml_Script_s_cpu_is_kicking_off=function(inst,other) {
      if (isManual(controller())) return phase==='launch' || phase==='flight' || phase==='return';
      return originalAutoKick.apply(this,arguments);
    };
  }

  // Native GameMaker Steps already pause under RBDefense.awaitingSelection.
  // Also freeze the first frame until the circle click/button is released,
  // preventing that selection input from counting as the power-bar click.
  var previousAwait=root.RBDefense && root.RBDefense.awaitingSelection;
  if (typeof previousAwait==='function') {
    root.RBDefense.awaitingSelection=function(cont) {
      if (isManual(cont) && (phase==='select'||phase==='direction'||releaseSelectionInput)) return true;
      return previousAwait.apply(this,arguments);
    };
  }

  function select(p) {
    selected=p;
    phase='direction';
    releaseSelectionInput=true;
    mouseDrag=null;
    var cont=controller();
    if (cont)cont.gmltap_msg='SELECT KICK DIRECTION';
  }
  function padStick(gamepad) {
    if (root.RBDefense && typeof root.RBDefense.padStick==='function')
      return root.RBDefense.padStick(gamepad);
    var x=numeric(gamepad.gmlaxisl_h,0),y=numeric(gamepad.gmlaxisl_v,0);
    if (typeof root.gamepad_axis_value==='function') {
      x=numeric(root.gamepad_axis_value(gamepad.gmlslot,32785),x);
      y=numeric(root.gamepad_axis_value(gamepad.gmlslot,32786),y);
    }
    if (typeof root.gamepad_button_check==='function') {
      if (root.gamepad_button_check(gamepad.gmlslot,32783))x=-1;
      if (root.gamepad_button_check(gamepad.gmlslot,32784))x=1;
      if (root.gamepad_button_check(gamepad.gmlslot,32781))y=-1;
      if (root.gamepad_button_check(gamepad.gmlslot,32782))y=1;
    }
    return {x:x,y:y,mag:Math.hypot(x,y)};
  }
  function previewPlayer(x,y) {
    var origin=choices.indexOf(lastGamepadSelection)>=0?lastGamepadSelection:choices[0];
    if (!origin)return;
    var magnitude=Math.hypot(x,y);
    if (magnitude<0.45)return;
    x/=magnitude;y/=magnitude;
    var candidate=null,best=-Infinity;
    choices.forEach(function(p){
      if (!eligible(p)||p===origin)return;
      var dx=p.x-origin.x,dy=p.y-origin.y;
      var projected=dx*x+dy*y;
      if(projected<=2)return;
      var lateral=Math.abs(dx*y-dy*x);
      var score=projected-1.65*lateral-0.08*Math.hypot(dx,dy);
      if(score>best){best=score;candidate=p;}
    });
    if(candidate)lastGamepadSelection=candidate;
  }
  function padSelect() {
    var gamepad=gp();
    if (!gamepad || typeof root.gamepad_button_check_pressed!=='function'||!choices.length)return;
    var stick=padStick(gamepad);
    if(stick.mag<0.3)padAxisLatched=false;
    else if(stick.mag>=0.55&&!padAxisLatched){
      padAxisLatched=true;
      previewPlayer(stick.x,stick.y);
    }
    // Match defense: stick previews a player, bottom face (Cross/A) selects.
    if(root.gamepad_button_check_pressed(gamepad.gmlslot,32769))
      select(choices.indexOf(lastGamepadSelection)>=0?lastGamepadSelection:choices[0]);
  }
  function padSwitch() {
    var gamepad=gp();
    if(!gamepad||typeof root.gamepad_button_check_pressed!=='function'||
        !root.gamepad_button_check_pressed(gamepad.gmlslot,32769))return;
    var index=choices.indexOf(selected);
    for(var step=1;step<=choices.length;step++){
      var next=choices[(index+step+choices.length)%choices.length];
      if(!eligible(next)||next===selected||
          (typeof root.instance_exists==='function' && !root.instance_exists(next.id)))continue;
      selected=next;
      lastGamepadSelection=next;
      break;
    }
  }
  function pointer() {
    var cont=controller();
    if (!isManual(cont)) return;
    if (phase==='select') {
      padSelect();
      if (typeof root.mouse_check_button_pressed!=='function'||!root.mouse_check_button_pressed(1)) return;
      if (typeof root.g_pBuiltIn==='undefined') return;
      var mx=root.g_pBuiltIn.get_mouse_x(),my=root.g_pBuiltIn.get_mouse_y();
      var nearest=null,score=38;
      choices.forEach(function(p){var d=Math.hypot(p.x-mx,p.y-my);if(d<score){score=d;nearest=p;}});
      if (nearest)select(nearest);
    } else if (releaseSelectionInput) {
      if (!buttonDown())releaseSelectionInput=false;
    } else if (phase==='direction') {
      // Native ball/player steps pause during direction selection. Sweep
      // here in the controller step so the direction locks on the next click.
      if (activeBall) activeBall.gmldirec=
        root.gml_Script_s_get_kick_direction(activeBall,activeBall);
      var pad=gp();
      var padClick=!!(pad && root.global &&
        typeof root.gamepad_button_check_pressed==='function' &&
        root.gamepad_button_check_pressed(pad.gmlslot,32769));
      var mouseClick=typeof root.mouse_check_button_pressed==='function' &&
        root.mouse_check_button_pressed(1);
      if (mouseClick || padClick) {
        lockedDirection=activeBall ? numeric(activeBall.gmldirec,0) : 0;
        phase='power';
        releaseSelectionInput=true;
        if (activeBall) {
          activeBall.gmlstate=0;
          activeBall.gmlkickflip=1;
          activeBall.gmlkickpow=0;
        }
        cont.gmltap_msg='SELECT KICK POWER';
      }
    } else if (phase==='flight'||phase==='return') {
      padSwitch(); // Cross/A cycles the five user-owned coverage defenders.
      if (typeof root.mouse_check_button_pressed==='function'&&root.mouse_check_button_pressed(1) &&
          root.g_pBuiltIn) mouseDrag={x:root.g_pBuiltIn.get_mouse_x(),y:root.g_pBuiltIn.get_mouse_y()};
      if (!buttonDown())mouseDrag=null;
    }
  }
  // Controller Step runs even while player/ball Step are paused. Use the same
  // world's mouse coordinates and ring hit radius as the defense selector.
  var originalControllerStep=root.gml_Object_obj_controller_Step_0;
  if (typeof originalControllerStep==='function') {
    root.gml_Object_obj_controller_Step_0=function(inst,other) {
      var result=originalControllerStep.apply(this,arguments);
      var cont=controller();
      if (phase!=='idle' && (!isLive(cont) ||
          (activeBall && Number(activeBall.gmlstate)>=BALL_FLYING && activeBall.gmlis_dead))) {
        clear();
      } else if (isManual(cont)) {
        pointer();
        if (phase==='power' && activeBall && Number(activeBall.gmlstate)===1) {
          // The power click is the final click: native stage 1->2 performs
          // the run-up, and the kickoff auto trigger releases the kick.
          phase='launch';
          cont.gmltap_msg='';
        }
        if (activeBall && Number(activeBall.gmlstate)===BALL_FLYING) phase='flight';
        if (activeBall && Number(activeBall.gmlstate)===BALL_HELD) {
          if (phase!=='return')catches++;
          phase='return';
        }
      }
      return result;
    };
  }

  // Base kickoff aim is intended to be CPU-only: 9px/frame irrespective of
  // kicker skill. The human version swings slowly for accurate kickers and
  // more rapidly/widely for inaccurate kickers; second click locks the angle.
  var originalDirection=root.gml_Script_s_get_kick_direction;
  if (typeof originalDirection==='function') {
    root.gml_Script_s_get_kick_direction=function(football,other) {
      if (!isManual(controller()) || football!==activeBall) return originalDirection.apply(this,arguments);
      var kicker=first(football.gmlholder);
      if (!kicker) return originalDirection.apply(this,arguments);
      if (lockedDirection!==null) return lockedDirection;
      var rating=clamp(numeric(kicker.gmlmy_kick_skill,4),1,10);
      // Wider swing than stock kickoffs (200px) and prior 120-190px range.
      var speed=clamp(12.7-0.83*rating,4.3,12);
      var width=235+(10-rating)*8;
      aimWidth=width;
      var y=numeric(football.gmlkicky,300);
      var flip=numeric(football.gmlkickflip,1)||1;
      var next=y+flip*speed;
      if (next>300+width) {next=300+width;flip=-1;}
      if (next<300-width) {next=300-width;flip=1;}
      football.gmlkicky=next;
      football.gmlkickflip=flip;
      return -root.point_direction(kicker.x,kicker.y,football.gmlkickx,next);
    };
  }

  // Native power UI should appear only on the third stage.
  var originalDrawPower=root.gml_Script_s_draw_kicking_power;
  if (typeof originalDrawPower==='function') {
    root.gml_Script_s_draw_kicking_power=function(football,other) {
      if (isManual(controller()) &&
          (phase==='select' || phase==='direction')) return;
      return originalDrawPower.apply(this,arguments);
    };
  }

  // Native kickoff drag = 0.9995/frame; vertical gravity = 0.03/frame.
  // Predict first bounce and shorten horizontal travel only when necessary.
  // Endzone backs x=100/2500; goal lines x=300/2300; halfway x=200/2400.
  function capKickDistance(football) {
    var dir=numeric(football.gmldirec,0)*Math.PI/180;
    var speed=numeric(football.gmlvelocity,0);
    var z=numeric(football.gmlzvel,0);
    var h=numeric(football.gmlheight,1);
    if (!(speed>0 && z>0)) return;
    var distance=0;
    for (var i=0;i<1200;i++) {
      speed*=0.9995;
      z-=0.03;
      h+=z;
      distance+=speed;
      if (h<=1) break;
    }
    // Limit full flight distance, not just the x-component.
    var target=Math.cos(dir)>=0?2400:200;
    var maxDistance=Math.abs(target-numeric(football.x,1300))-8;
    if (distance>maxDistance && maxDistance>0)
      football.gmlvelocity*=maxDistance/distance;
    kickLimitApplied=true;
  }

  // Keep native kick animation, holder release, audio and ball states.
  var originalKickBall=root.gml_Script_s_kick_ball;
  if (typeof originalKickBall==='function') {
    root.gml_Script_s_kick_ball=function(football,other) {
      var manual=isManual(controller()) && football===activeBall;
      var power=manual?clamp(numeric(football.gmlkickpow,0),0,55):0;
      var result=originalKickBall.apply(this,arguments);
      if (manual && Number(football.gmlstate)===BALL_FLYING) {
        // Native very-short kick branch randomizes aim; retain user choice.
        if (lockedDirection!==null) football.gmldirec=lockedDirection;
        if (power>=15) {
          var fraction=(power-15)/40;
          football.gmlvelocity*=0.89+0.11*fraction;
          football.gmlzvel*=0.94+0.06*fraction;
        }
        capKickDistance(football);
        phase='flight';
      }
      return result;
    };
  }
  // The native kickoff bar is hidden because CPU_is_kicking_off always true.
  // Overriding that test above automatically restores the original bar HUD.

  // Kickoff OOB: detect the actual live, untouched ball crossing a SIDEline.
  // Never set down/spot while the kick is still live: doing so could let the
  // native controller/replay run the OOB award again during an ordinary drive.
  var kickOutOfBounds=false, outOfBoundsPenalties=0;
  function sidelineKick(cont, football) {
    return !!(cont && !cont.rbLivePunt && football && football === ball() &&
      Number(cont.gmlstate) === 2 && Number(cont.gmlkicking) === 3 &&
      Number(cont.gmldown) === 99 && Number(football.gmlstate) === 8 &&
      // The native ball can retain a GameMaker holder handle while flying;
      // holder is NOT a reliable way to classify a kickoff. Instead require
      // a recorded transition from BALL_FLYING to the native sideline state.
      // A kick beyond either goal line can STILL be outside the sidelines.
      // Do not exclude goal-line corners from the out-of-bounds award.
      (numeric(football.y,300)<132 || numeric(football.y,300)>468));
  }
  function recordSidelineKick(cont,football) {
    if (!sidelineKick(cont,football)) return;
    if (cont.rbKickoffOutOfBoundsPending &&
        cont.rbKickoffOutOfBoundsPending.football === football) return;
    cont.rbKickoffOutOfBoundsPending={
      football:football,kickingTeam:Number(cont.gmlpossession),awarded:false
    };
    kickOutOfBounds=true;
    outOfBoundsPenalties++;
    console.info('[RBC27 kickoff] OOB detected (no possession/down change until dead-ball alarm)',
      'kicker',cont.gmlpossession,'x',football.x,'y',football.y);
  }
  // A kicked ball going over the sideline is a ONE-TIME possession handoff.
  // The native Alarm_0 can change possession itself, sometimes AFTER our old
  // pre-alarm change, which flipped it straight back to the kicking team.
  // Scope every hook to the verified flying-ball -> sideline transition.
  var activeOOBAlarm=null;
  var nativeChangePossession=root.gml_Script_s_change_possession;
  if(typeof nativeChangePossession==='function') {
    root.gml_Script_s_change_possession=function(inst,other) {
      var tx=activeOOBAlarm;
      if(tx && tx.cont===controller() && tx.football===ball()) {
        // Some native branches assign the receiving team directly before
        // calling s_change_possession. Do not flip it BACK to the kicker.
        if(tx.awarded || Number(tx.cont.gmlpossession)!==tx.kickingTeam) {
          tx.awarded=true;
          console.info('[RBC27 kickoff] Duplicate native possession change suppressed');
          return tx.changeResult;
        }
        tx.awarded=true; // mark first: GameMaker callbacks can be reentrant
        var changed=nativeChangePossession.apply(this,arguments);
        tx.changeResult=changed;
        console.info('[RBC27 kickoff] OOB possession changed once',
          'kicker',tx.kickingTeam,'receiver',tx.cont.gmlpossession);
        return changed;
      }
      return nativeChangePossession.apply(this,arguments);
    };
    // GameMaker's script_execute may retain the original function reference.
    // Replace only entries which held THIS exact original implementation.
    var scripts=root.JSON_game && root.JSON_game.Scripts;
    if(Array.isArray(scripts))for(var scriptIdx=0;scriptIdx<scripts.length;scriptIdx++)
      if(scripts[scriptIdx]===nativeChangePossession)
        scripts[scriptIdx]=root.gml_Script_s_change_possession;
  }
  function awardSidelineKick(cont,other,tx) {
    if(!tx || tx.awarded || !cont || tx.football!==ball()) return;
    if(Number(cont.gmlpossession)===tx.kickingTeam &&
       typeof root.gml_Script_s_change_possession==='function')
      root.gml_Script_s_change_possession(cont,other);
    else if(Number(cont.gmlpossession)!==tx.kickingTeam) {
      // Native code might have changed possession via a direct callback.
      tx.awarded=true;
      console.info('[RBC27 kickoff] OOB already belongs to receiving team');
    }
  }
  // The native recorder keeps only 300 samples (about 20 seconds at one
  // sample per four steps). Preserve the same nine-value native snapshots but
  // retain up to 600, allowing longer plays to replay from their first frame.
  // This applies to dynasty, exhibition, and the H2H host's native engine;
  // online continues to skip replay CUTSCENES in its own bridge.
  var originalReplayRecord=root.gml_Script_s_record_frame;
  if(typeof originalReplayRecord==='function' &&
     typeof root.ds_list_add==='function' &&
     typeof root.ds_list_size==='function' &&
     typeof root.ds_list_delete==='function') {
    root.gml_Script_s_record_frame=function(inst,other) {
      if(!inst || inst.gmlmy_replay==null ||
         inst.gmlmy_replay===-1 || inst.gmlmy_replay===-4)
        return originalReplayRecord.apply(this,arguments);
      var history=inst.gmlmy_replay;
      var frame=[inst.x,inst.y,inst.gmlheight,inst.sprite_index,
        inst.image_index,inst.image_xscale,inst.depth,inst.gmlhidden,
        inst.gmlrotation];
      root.ds_list_add(history,frame);
      if(Number(root.ds_list_size(history))>600)
        root.ds_list_delete(history,0);
    };
    var replayScriptList=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(replayScriptList))
      for(var ri=0;ri<replayScriptList.length;ri++)
        if(replayScriptList[ri]===originalReplayRecord)
          replayScriptList[ri]=root.gml_Script_s_record_frame;
  }

  // Native replay controls permit rewinding below zero, while the renderer
  // silently clamps its sample lookup. The negative global clock may then
  // take an unbounded time to catch back up and appears frozen. Keep the
  // actual clock in the recorded range; if a corrupt frame throws, finish
  // through the original game's replay-end/score/possession path.
  var originalReplayControls=root.gml_Script_s_replay_controls;
  if(typeof originalReplayControls==='function') {
    root.gml_Script_s_replay_controls=function(inst,other) {
      var cont=controller(),football=ball();
      if(!cont || Number(cont.gmlstate)!==3 ||
         !football || typeof root.ds_list_size!=='function')
        return originalReplayControls.apply(this,arguments);
      var count=0;
      try{count=Math.max(0,Number(root.ds_list_size(football.gmlmy_replay))||0);}
      catch(_){}
      if(root.global) {
        var prior=Number(root.global.gmlreplay_frame);
        root.global.gmlreplay_frame=Number.isFinite(prior)?
          Math.max(0,Math.min(prior,Math.max(0,count-1))):0;
      }
      var result;
      try{result=originalReplayControls.apply(this,arguments);}
      catch(error) {
        console.warn('[RBC27 replay] Corrupt replay frame; resolving native play',error);
        if(Number(cont.gmlstate)===3 && typeof root.gml_Script_s_end_replay==='function')
          return root.gml_Script_s_end_replay(inst,other);
        throw error;
      }
      if(Number(cont.gmlstate)===3 && root.global)
        root.global.gmlreplay_frame=Math.max(0,
          Math.min(Number(root.global.gmlreplay_frame)||0,Math.max(0,count-1)));
      return result;
    };
    var replayControlsScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(replayControlsScripts))
      for(var rc=0;rc<replayControlsScripts.length;rc++)
        if(replayControlsScripts[rc]===originalReplayControls)
          replayControlsScripts[rc]=root.gml_Script_s_replay_controls;
  }
  var originalReplayEnd=root.gml_Script_s_end_replay;
  if(typeof originalReplayEnd==='function') {
    root.gml_Script_s_end_replay=function(inst,other) {
      var result=originalReplayEnd.apply(this,arguments);
      if(root.global && Number(controller()&&controller().gmlstate)!==3) {
        root.global.gmlreplay_do=false;
        root.global.rbReplaySkipGrace=0;
      }
      return result;
    };
    var replayEndScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(replayEndScripts))
      for(var re=0;re<replayEndScripts.length;re++)
        if(replayEndScripts[re]===originalReplayEnd)
          replayEndScripts[re]=root.gml_Script_s_end_replay;
  }

  // The replay is the last safe point BEFORE the native game initializes the
  // next possession. It is only patched while an OOB kickoff Alarm_0 runs:
  // normal plays, later replays and turnovers never see activeOOBAlarm.
  var nativeStartReplay=root.gml_Script_s_start_replay;
  if(typeof nativeStartReplay==='function') {
    root.gml_Script_s_start_replay=function(inst,other) {
      var tx=activeOOBAlarm;
      if(tx && tx.cont===controller() && tx.football===ball()) {
        tx.replayed=true;
        awardSidelineKick(tx.cont,other,tx);
        if(Number(tx.cont.gmlpossession)!==tx.kickingTeam) {
          // s_change_possession negates scrimmage. Restore the receiving
          // team's own 35 for sideline OOB and own 25 for a real touchback
          // before the native replay starts the next drive.
          tx.cont.gmldown=1;
          tx.cont.gmlyards=10;
          tx.cont.gmlscrimmage=tx.touchback?-25:-15;
        }
        console.info('[RBC27 kickoff] OOB replay boundary',
          'possession',tx.cont.gmlpossession,
          'down',tx.cont.gmldown,'spot',tx.cont.gmlscrimmage);
      }
      var result=nativeStartReplay.apply(this,arguments);
      // The stock starter deliberately jumps to count-80. Start at the
      // first available native recording instead of the final few seconds.
      // Leave immediate replay skips, practice and H2H's own skip untouched.
      var cont=controller(),football=ball();
      if(cont && Number(cont.gmlstate)===3 && football && root.global &&
         typeof root.ds_list_size==='function') {
        var count=0;
        try{count=Number(root.ds_list_size(football.gmlmy_replay))||0;}catch(_){}
        if(count>=2) {
          root.global.gmlreplay_frame=0;
          if(typeof root.gml_Script_s_replay_frame==='function') {
            var instances=root.GetWithArray(root.YYASSET_REF(0x6a))||[];
            for(var i=0;i<instances.length;i++)
              if(instances[i])root.gml_Script_s_replay_frame(instances[i],inst);
          }
        }
      }
      return result;
    };
  }
  // Classify a scrimmage carrier BEFORE the native controller can award a
  // state-20 kickoff touchback. A completed tackle may mark the carrier dead;
  // that is not grounds for ignoring the actual offensive ball carrier.
  function correctOrdinaryGoalTouchback(cont,football,carrier) {
    var ordinaryDown=!!(cont && Number(cont.gmldown)>=1 &&
      Number(cont.gmldown)<=4 && Number(cont.gmlkicking)===0);
    if(!ordinaryDown || !football || Number(football.gmlstate)!==20 ||
       !carrier || !carrier.gmloffense) return false;
    var dir=Number(cont.gmldrivedir)===-1?-1:1;
    var attackGoal=dir===1?2300:300;
    var crossed=(Number(football.x)-attackGoal)*dir>=0 &&
      (Number(carrier.x)-attackGoal)*dir>=0;
    var ownGoal=dir===1?300:2300;
    var ownEnd=(Number(football.x)-ownGoal)*dir<0 &&
      (Number(carrier.x)-ownGoal)*dir<0 &&
      (dir===1?Number(carrier.gmlmax_x)<=300:
        Number(carrier.gmlmin_x)>=2300);
    football.gmlstate=crossed?6:ownEnd?12:4;
    football.gmlxdead=Math.max(300,Math.min(2300,Number(carrier.x)));
    football.gmlydead=Number(carrier.y);
    cont.gmly_down=Number(carrier.y);
    console.warn('[RBC27 goal line] Corrected scrimmage touchback to',
      crossed?'touchdown':ownEnd?'safety':'tackle');
    return true;
  }
  var originalCheckBallPosition=root.gml_Script_s_check_ball_position;
  if(typeof originalCheckBallPosition==='function') {
    root.gml_Script_s_check_ball_position=function(football,other) {
      var cont=controller();
      var airborneKickoff=!!(cont && !cont.rbLivePunt && football &&
        football===ball() && Number(cont.gmlstate)===2 &&
        Number(cont.gmlkicking)===3 && Number(cont.gmldown)===99 &&
        Number(football.gmlstate)===BALL_FLYING && !football.gmlis_dead);
      if(cont && (Number(cont.gmldown)!==99 || Number(cont.gmlkicking)!==3))
        cont.rbKickoffOutOfBoundsPending=null;

      // GameMaker's actual BALL_TOUCHBACK is state 20, NOT state 9.
      // Its kickoff branch tests x>300 && x<2300 before awarding a
      // sideline kick, and uses the OLD holder's Y when it is still valid.
      // Therefore an untouched airborne kick beyond either goal line (or
      // with a stale holder) can be incorrectly marked TOUCHBACK=20.
      // Resolve this rule from the football's actual coordinates BEFORE
      // calling native code; a position shim cannot reliably prevent it.
      var y=numeric(football && football.y,300);
      if(airborneKickoff && (y<132 || y>468)) {
        football.gmlstate=8; // Native BALL_OUT_OF_BOUNDS.
        football.gmlxdead=Math.round(numeric(football.x,1300));
        football.gmlydead=Math.round(y);
        cont.gmly_down=y;
        recordSidelineKick(cont,football);
        console.info('[RBC27 kickoff] Airborne sideline OOB (native state 20 bypassed)',
          'kicker',cont.gmlpossession,'x',football.x,'y',y);
        return; // Avoid native touchback and any false goal-line side effects.
      }
      // Some GameMaker paths classify a carried tackle as state 20 inside
      // this very call, before controller Alarm_0 gets the dead-ball state.
      // Capture the carrier before native code potentially clears the handle.
      var carrierBefore=football&&first(football.gmlholder);
      var result=originalCheckBallPosition.apply(this,arguments);
      correctOrdinaryGoalTouchback(cont,football,carrierBefore);
      return result;
    };
  }
  var originalControllerAlarm=root.gml_Object_obj_controller_Alarm_0;
  if(typeof originalControllerAlarm==='function') {
    root.gml_Object_obj_controller_Alarm_0=function(inst,other) {
      var cont=controller(),football=ball();
      // The native dead-ball alarm can still receive a state-20 tackle if
      // the classification happened outside s_check_ball_position.
      correctOrdinaryGoalTouchback(cont,football,
        football&&first(football.gmlholder));
      var pending=cont && cont.rbKickoffOutOfBoundsPending;
      var valid=!!(pending && pending.football===football &&
        sidelineKick(cont,football));
      // Actual engine touchback state 20: in-bounds kickoffs only.
      // Normal in-bounds touchbacks must also change to the receiving team
      // exactly once. The old OOB-only hook left this path unprotected when
      // native callbacks attempted two possession changes.
      var touchback=!!(cont && !cont.rbLivePunt && football && football===ball() &&
        Number(cont.gmlstate)===2 && Number(cont.gmlkicking)===3 &&
        Number(cont.gmldown)===99 && Number(football.gmlstate)===20 &&
        numeric(football.y,300)>=132 && numeric(football.y,300)<=468);
      var before=activeOOBAlarm;
      var tx=(valid||touchback)?{cont:cont,football:football,
        kickingTeam:valid?pending.kickingTeam:Number(cont.gmlpossession),
        touchback:touchback,awarded:false,
        changeResult:undefined,replayed:false}:null;
      if(tx)activeOOBAlarm=tx;
      try {
        return originalControllerAlarm.apply(this,arguments);
      } finally {
        if(tx) {
          // Alarm_0 normally calls s_start_replay synchronously. If a future
          // native update skips it, report that rather than resetting an
          // unrelated offensive play after the alarm.
          if(!tx.replayed)console.warn('[RBC27 kickoff] OOB alarm without replay',
            'possession',cont.gmlpossession,'down',cont.gmldown);
          if(Number(cont.gmlpossession)===tx.kickingTeam)
            console.warn('[RBC27 kickoff] OOB receiver not awarded',
              'native alarm returned with kicking team');
        }
        activeOOBAlarm=before;
        if(cont)cont.rbKickoffOutOfBoundsPending=null;
      }
    };
  }
  // GameMaker stores ObjAlarm0 as a FUNCTION reference in JSON_game.GMObjects
  // when RetroBowl.js loads. Replacing window.gml_Object_* by itself does not
  // replace the cached event handler executed by the game runtime.
  if (root.JSON_game && Array.isArray(root.JSON_game.GMObjects) &&
      typeof root.gml_Object_obj_controller_Alarm_0 === 'function') {
    var boundAlarm=false;
    root.JSON_game.GMObjects.forEach(function(object) {
      if (object && object.pName === 'obj_controller') {
        object.ObjAlarm0=root.gml_Object_obj_controller_Alarm_0;
        boundAlarm=true;
      }
    });
    console.info('[RBC27 kickoff] Native controller Alarm_0 registration',
      boundAlarm?'updated':'not found');
  }

  // During a manual kickoff the kicking team is the native DEFENSE.
  // The CPU receiving team's returner is an obj_playerOF and must NEVER
  // inherit the user's keyboard, mouse, dive or controller input. This is
  // especially important with the DEFENSE phase OFF: RBDefense.playing()
  // is false, so the native offensive player input path runs every frame.
  function cpuReceivingPlayer(cont,p){return isManual(cont) && p && !!p.gmloffense;}
  var originalHumanControl=root.gml_Script_s_check_human_control;
  if (typeof originalHumanControl==='function') {
    root.gml_Script_s_check_human_control=function(p,other) {
      if(cpuReceivingPlayer(controller(),p))return;
      return originalHumanControl.apply(this,arguments);
    };
  }
  // Reuse the normal CPU offensive ball-carrier AI rather than assigning a
  // straight horizontal run. It scans coverage players, chooses a clear lane,
  // and holds/changes evasive cuts using the same runnerScanMs and rbCutY logic
  // as CPU RBs and receivers. Kickoffs have no regular offensive snap, so pass
  // a kickoff-only context that satisfies that AI's normal-drive guards.
  // Do not change RBDefense.liveSnap/playing globally (other players need them).
  var kickoffCarrierContext=null;
  function steerCpuReturner(p,cont,football) {
    var ai=root.RBDefense;
    if (!ai || typeof ai.steerCarrier!=='function') {
      p.gmljdir=Number(p.gmlfacing)===-1?180:0;
      p.gmljforce=1;
      return;
    }
    if (!kickoffCarrierContext || Object.getPrototypeOf(kickoffCarrierContext)!==ai) {
      kickoffCarrierContext=Object.create(ai);
      kickoffCarrierContext.liveSnap=true;
      kickoffCarrierContext.playing=function(){return true;};
      // A return is a special-teams play, not a normal late-game CPU drive;
      // keep the offensive AI's open-field running and cuts, not clock-running.
      kickoffCarrierContext.clockSituation=function(){
        return {mode:'normal',seconds:Infinity,margin:0};
      };
    }
    ai.steerCarrier.call(kickoffCarrierContext,p,cont,football);
  }
  // The native returner's get_destination reads the gamepad even when human
  // control is disabled. Mask it only during the CPU carrier's update, run the
  // stock movement for blocking/collision, then steer with the offensive AI.
  var originalDestination=root.gml_Script_s_get_destination;
  if (typeof originalDestination==='function') {
    root.gml_Script_s_get_destination=function(p,other) {
      var cont=controller(),football=ball(),pad=gp();
      var cpuReturner=!!(cpuReceivingPlayer(cont,p) &&
        football && Number(football.gmlstate)===BALL_HELD &&
        first(football.gmlholder)===p);
      if (!cpuReturner) {
        // offense-rework's destination wrapper already applies the dropback.
        // Invoking it again here makes it advance twice in a single step.
        return originalDestination.apply(this,arguments);
      }
      var previous=pad&&pad.gmlaxisl_force;
      if(pad)pad.gmlaxisl_force=0;
      try{
        var result=originalDestination.apply(this,arguments);
        if(!p.gmldead)steerCpuReturner(p,cont,football);
        return result;
      }finally{if(pad)pad.gmlaxisl_force=previous;}
    };
  }

  function controlDirection(p) {
    if (!selected||p!==selected||phase!=='flight'&&phase!=='return'||
        p.gmldead || !isManual(controller())) return;
    var dx=0,dy=0;
    if (typeof root.keyboard_check==='function') {
      if (root.keyboard_check(37)||root.keyboard_check(65))dx--;
      if (root.keyboard_check(39)||root.keyboard_check(68))dx++;
      if (root.keyboard_check(38)||root.keyboard_check(87))dy--;
      if (root.keyboard_check(40)||root.keyboard_check(83))dy++;
    }
    var pad=gp();
    if (pad && numeric(pad.gmlaxisl_force,0)>0.2) {
      dx=numeric(pad.gmlaxisl_h,0);
      dy=numeric(pad.gmlaxisl_v,0);
    }
    if (mouseDrag && buttonDown() && root.g_pBuiltIn) {
      var sx=root.g_pBuiltIn.get_mouse_x()-mouseDrag.x;
      var sy=root.g_pBuiltIn.get_mouse_y()-mouseDrag.y;
      if (Math.hypot(sx,sy)>8) {dx=sx;dy=sy;}
    }
    if (Math.hypot(dx,dy)<0.2) return; // AI steers when no input.
    p.gmljdir=root.point_direction(p.x,p.y,p.x+dx,p.y+dy);
    p.gmljforce=1.2;
  }
  // Execute AFTER both native kickoff branches and the v3.1 post-catch AI,
  // including the later RBDefenseRework.updateDestination overwrite.
  ['gml_Script_s_aim_AI_kickoff','gml_Script_s_received_AI_kickoff'].forEach(function(key){
    var original=root[key];
    if (typeof original!=='function') return;
    root[key]=function(p,other){var result=original.apply(this,arguments);controlDirection(p);return result;};
  });

  var originalDrawController=root.gml_Object_obj_controller_Draw_72;
  if (typeof originalDrawController==='function') {
    root.gml_Object_obj_controller_Draw_72=function(inst,other) {
      var result=originalDrawController.apply(this,arguments);
      if (!isManual(controller())) return result;
      choices.forEach(function(p) {
        if (!eligible(p))return;
        var picked=p===selected || (phase==='select' && !!gp() && p===lastGamepadSelection);
        var highlight=picked ? root.make_color_rgb(255,75,75) :
          root.global.gmlc_routes_rb;
        root.draw_sprite_ext(p,asset(0x01000050),0,p.x,p.y,
          picked?3.05:2.75,picked?3.05:2.75,0,highlight,
          phase==='select'?1:picked?0.78:0.23);
      });
      return result;
    };
  }
  var originalDrawMeta=root.gml_Object_obj_metaball_Draw_0;
  if (typeof originalDrawMeta==='function') {
    root.gml_Object_obj_metaball_Draw_0=function(inst,other) {
      var result=originalDrawMeta.apply(this,arguments);
      if (!isManual(controller()) || !activeBall ||
          (phase!=='direction'&&phase!=='power'&&phase!=='launch') ||
          Number(activeBall.gmlstate)>2) return result;
      var kicker=first(activeBall.gmlholder);
      if (!kicker)return result;
      var x=numeric(activeBall.x,kicker.x),y=numeric(activeBall.y,kicker.y);
      var dir=lockedDirection!==null?lockedDirection:numeric(activeBall.gmldirec,0);
      if (!Number.isFinite(dir))return result;
      var len=310, coneLen=480, rad=Math.PI/180;
      var width=aimWidth||280;
      var tx=numeric(activeBall.gmlkickx,x+800);
      var top=-root.point_direction(x,y,tx,300-width);
      var bottom=-root.point_direction(x,y,tx,300+width);
      if (typeof root.draw_triangle==='function') {
        root.draw_set_colour(root.make_color_rgb(218,235,255));
        root.draw_set_alpha(0.21);
        root.draw_triangle(x,y,x+Math.cos(top*rad)*coneLen,
          y+Math.sin(top*rad)*coneLen,
          x+Math.cos(bottom*rad)*coneLen,
          y+Math.sin(bottom*rad)*coneLen,false);
        root.draw_set_alpha(0.45);
        root.draw_line_width(x,y,x+Math.cos(top*rad)*coneLen,
          y+Math.sin(top*rad)*coneLen,2);
        root.draw_line_width(x,y,x+Math.cos(bottom*rad)*coneLen,
          y+Math.sin(bottom*rad)*coneLen,2);
      }
      var ax=x+Math.cos(dir*rad)*len;
      var ay=y+Math.sin(dir*rad)*len;
      root.draw_set_colour(16777215);
      root.draw_set_alpha(0.9);
      root.draw_line_width(x,y,ax,ay,4);
      root.draw_sprite_ext(activeBall,asset(0x0100004d),0,ax,ay,
        0.93,0.93,-dir,16777215,0.95);
      root.draw_set_alpha(1);
      return result;
    };
  }


  // GameMaker records object-event FUNCTION POINTERS in JSON_game.GMObjects
  // before these extension scripts load. Assigning window.gml_Object_* alone
  // does NOT replace the already-registered event. Patch the event records
  // before GameMaker_Init builds the runtime objects.
  function installEvent(objectName,eventName,fn) {
    var objects=root.JSON_game && root.JSON_game.GMObjects;
    if (!objects || typeof fn!=='function') return false;
    for (var i=0;i<objects.length;i++) {
      if (objects[i] && objects[i].pName===objectName) {
        objects[i][eventName]=fn;
        return true;
      }
    }
    return false;
  }
  var controllerTickRegistered=installEvent('obj_controller','StepNormalEvent',
    root.gml_Object_obj_controller_Step_0);
  var controllerRingsRegistered=installEvent('obj_controller','DrawEventBegin',
    root.gml_Object_obj_controller_Draw_72);
  var arrowRegistered=installEvent('obj_metaball','DrawEvent',
    root.gml_Object_obj_metaball_Draw_0);
  if (!controllerTickRegistered||!controllerRingsRegistered||!arrowRegistered)
    console.warn('[RBC27 kickoff] Object event registration missing',
      {controllerTickRegistered:controllerTickRegistered,
       controllerRingsRegistered:controllerRingsRegistered,
       arrowRegistered:arrowRegistered});

  root.__rbc27UserKickoff=true;
  root.RBC27UserKickoff={
    version:'1.4',
    get enabled(){return enabled;},
    set enabled(value){enabled=false;clear();},
    debug:function(){
      var b=ball(),cont=controller(),k=b&&first(b.gmlholder);
      return {phase:phase,enabled:enabled,down:cont&&cont.gmldown,
        kicking:cont&&cont.gmlkicking,ballState:b&&b.gmlstate,
        selectedSlot:selected&&selected.gmlinum,
        previewSlot:lastGamepadSelection&&lastGamepadSelection.gmlinum,
        gamepadSlot:gp()&&gp().gmlslot,
        choices:choices.map(function(p){return p.gmlinum;}),
        kickerName:k&&k.gmlpos_name2,kickerIsStar:!!(k&&k.gmlpmap&&k.gmlpmap!==-4),
        kickerPower:k&&k.gmlmy_kick_power,kickerAccuracy:k&&k.gmlmy_kick_skill,
        barPower:b&&b.gmlkickpow,lockedDirection:lockedDirection,
        currentDirection:b&&b.gmldirec,aimWidth:aimWidth,
        possession:cont&&cont.gmlpossession,human:cont&&cont.gmlhuman_team,
        kickLimitApplied:kickLimitApplied,
        kickOutOfBounds:kickOutOfBounds,outOfBoundsPenalties:outOfBoundsPenalties,
        userKicks:userKicks,returns:catches};
    }
  };
  if (root.RBC27SpecialTeamsAI) root.RBC27SpecialTeamsAI.userKickoff = root.RBC27UserKickoff;
  // Numeric GameMaker script dispatch sometimes holds the original function
  // rather than looking up the patched window property on each invocation.
  if (root.JSON_game && Array.isArray(root.JSON_game.Scripts)) {
    [[1942,'gml_Script_s_kick_off'],
     [131,'gml_Script_s_cpu_is_kicking_off'],
     [1748,'gml_Script_s_check_ball_position'],
     [2109,'gml_Script_s_start_replay'],
     [1846,'gml_Script_s_get_destination'],
     // Native script_execute caches this entry separately from the global
     // function used by player Step. Suppress human input on CPU returners.
     [1848,'gml_Script_s_check_human_control']]
      .forEach(function(entry) {
        if (typeof root[entry[1]] === 'function')
          root.JSON_game.Scripts[entry[0]]=root[entry[1]];
      });
  }
  console.info('[RBC27 special teams] user kickoff v1.4: sideline OOB own 35 + touchback own 25');
})(typeof window!=='undefined'?window:null);

/* RBC27 live CPU punt / user punt return.
 * Shares the kickoff ball, player instances, return catch and replay pipeline.
 * No punt out-of-bounds penalty: the ball is spotted where it goes dead.
 */
(function(root) {
  'use strict';
  if (!root || root.__rbc27PuntReturn || !root.RBDefense ||
      typeof root.gml_Script_s_set_up_kickoff !== 'function') return;

  var CONT=0x69, MASTER=0x62, OFFENSE=0x6c, DEFENSE=0x6d;
  var active=null, punts=0, catches=0, completed=0, userPunts=0;
  var cpuReturnContext=null;
  function num(v, fallback) {
    var n=Number(v); return Number.isFinite(n)?n:fallback;
  }
  function clamp(n,lo,hi) {return Math.max(lo,Math.min(hi,n));}
  function instances(handle) {
    if (handle == null || handle === -4 || !root.GetWithArray) return [];
    try {
      var a=root.GetWithArray(handle);
      return Array.isArray(a)?a:a&&typeof a==='object'?Object.keys(a).map(function(k){return a[k];}):[];
    } catch (_) {return [];}
  }
  function first(handle) {return instances(handle)[0]||null;}
  function asset(id) {return typeof root.YYASSET_REF==='function'?root.YYASSET_REF(id):id;}
  function controller() {return first(asset(CONT));}
  function football() {return root.global?first(root.global.gmlmaster_ball):null;}
  function now() {return root.g_pBuiltIn&&root.g_pBuiltIn.get_current_time?
    root.g_pBuiltIn.get_current_time():0;}
  function onlineHeadToHead() {
    return !!(root.RBC27H2HGameplay && root.RBC27H2HGameplay.active);
  }
  function enabled(phase) {
    // Both online teams are human-controlled. Local dynasty preferences
    // must not turn their live punt into a simulated H/H punt.
    var online=onlineHeadToHead();
    if (!online && typeof root.rb_phase_enabled==='function' &&
        !root.rb_phase_enabled(phase || 'punt_return'))return false;
    if (!online && root.global && root.global.rbSpecialTeamsMode===false) return false;
    var m=first(asset(MASTER));
    if (!m || m.gmlgamepractice || m.gmlqb_mode) return false;
    if (!online && m.gmlmap_options && root.ds_map_exists && root.ds_map_find_value) {
      try {
        if(root.ds_map_exists(m.gmlmap_options,'rb_special_teams') &&
           !root.ds_map_find_value(m.gmlmap_options,'rb_special_teams'))return false;
      } catch (_) {}
    }
    return true;
  }
  // Exhibition live punts require exactly one human controller.
  // -1 means both teams are controlled by people.
  function exhibitionHasCpuOpponent() {
    if (!root.global || !root.global.gmlexhibition) return true;
    // Only the online bridge overrides the offline H/H punt restriction.
    if (onlineHeadToHead()) return true;
    var m = first(asset(MASTER));
    return !!m && (Number(m.gmlplayerteamindex) === 0 ||
      Number(m.gmlplayerteamindex) === 1);
  }
  // Preserve the sideline dead-ball transaction even when native kickoff
  // bookkeeping clears down 99 or the kicking flag before the alarm.
  function pendingPuntOob(cont,tx) {
    if(!cont || !tx || cont.rbLivePunt!==tx || tx.ball!==football() ||
       tx.phase!=='flight')return false;
    if(tx.sidelineOob)return true;
    var b=tx.ball;
    if(num(b.gmlstate,0)===8 && (num(b.y,300)<132||num(b.y,300)>468)){
      queuePuntOob(cont,tx);
      return true;
    }
    return false;
  }
  // Native position checking normally arranges the dead-ball alarm. Since
  // our sideline override bypasses that path, explicitly stop the ball and
  // arm the controller's next alarm. Latch the spot before any other event
  // can move the football, and never re-arm on subsequent position checks.
  function queuePuntOob(cont,tx) {
    if(tx.sidelineOob)return;
    var b=tx.ball;
    tx.sidelineOob=true;
    tx.sidelineX=Math.round(num(b.gmlxdead,0)||num(b.x,tx.lineX));
    tx.sidelineY=Math.round(num(b.y,tx.hashY));
    b.gmlstate=8;
    b.gmlxdead=tx.sidelineX;b.gmlydead=tx.sidelineY;
    b.gmlis_dead=true;b.gmlvelocity=0;b.gmlzvel=0;
    cont.gmly_down=tx.sidelineY;
    if(cont.alarm)cont.alarm[0]=1;
  }
  function live(cont) {
    if(pendingPuntOob(cont,active))return true;
    if(!active || !cont || cont.rbLivePunt!==active ||
       num(cont.gmlstate,0)!==2 || num(cont.gmldown,0)!==99)
      return false;
    var possession=num(cont.gmlpossession,-1);
    var kicking=num(cont.gmlkicking,0);
    if(kicking===3 && possession===active.kickingTeam)return true;
    // The native kickoff code can hand the ball to the receiving team
    // BEFORE a punt is caught (a rolling, unfielded or touchback punt).
    // Requiring a recorded catch here abandons the transaction and lets
    // the native dead-ball alarm award possession a second time.
    return !!(active.ball && (active.phase==='flight' ||
      active.phase==='return') &&
      possession===active.receivingTeam && (kicking===0 || kicking===3));
  }
  // Prevent a native callback from handing the same live punt back to the
  // kicking team after the receiver already owns it. Normal drives and
  // native kickoffs continue to use the original possession handler.
  var previousPuntPossessionChange=root.gml_Script_s_change_possession;
  if(typeof previousPuntPossessionChange==='function'){
    root.gml_Script_s_change_possession=function(cont,other){
      var tx=active;
      if(tx && cont && cont.rbLivePunt===tx &&
         (num(cont.gmldown,0)===99 || pendingPuntOob(cont,tx)) &&
         (tx.phase==='flight'||tx.phase==='return') &&
         num(cont.gmlpossession,-1)===tx.receivingTeam){
        console.info('[RBC27 punt] Suppressed duplicate receiving possession handoff');
        return;
      }
      return previousPuntPossessionChange.apply(this,arguments);
    };
    var puntPossessionScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(puntPossessionScripts))
      for(var pci=0;pci<puntPossessionScripts.length;pci++)
        if(puntPossessionScripts[pci]===previousPuntPossessionChange)
          puntPossessionScripts[pci]=root.gml_Script_s_change_possession;
  }
  // Player strength alone does not govern pancakes: live contact pressure
  // also uses tackleStrengthBonus. Reduce only the PUNTING team's blockers,
  // leaving return-team blocking, normal offense and actual tackles intact.
  var originalPuntContactBonus=root.RBDefense.tackleStrengthBonus;
  if(typeof originalPuntContactBonus==='function')
    root.RBDefense.tackleStrengthBonus=function(attacker,target,ball,cont) {
      var bonus=originalPuntContactBonus.apply(this,arguments);
      if(live(cont||controller()) && attacker && target &&
         attacker.rbPuntSide==='kick' && target.rbPuntSide==='return' &&
         (!ball || ball.gmlholder!==attacker.id)) {
        if(attacker.rbPuntRole==='line')return bonus*0.25;
        if(attacker.rbPuntRole==='shield' ||
           attacker.rbPuntRole==='back-shield')return bonus*0.50;
      }
      return bonus;
    };
  // Resolve the real punting team's name from the game team map.
  function puntTeamName(cont,index) {
    var team=cont && cont.gmlteam && cont.gmlteam[index],name='';
    try {if(team && root.ds_map_find_value)
      name=root.ds_map_find_value(team,'name')||'';
    } catch (_) {}
    if(!name && cont && cont.gmlteam_name)
      name=cont.gmlteam_name[index]||'';
    return String(name||'Opponent').trim();
  }
  // Confirm only on a NEW input, never the click carried over from 4th down.
  function puntConfirmed(tx) {
    var pad=null;
    try {if(root.RBDefense && typeof root.RBDefense.gamepad==='function')
      pad=root.RBDefense.gamepad();} catch (_) {}
    if(!pad && root.global)pad=root.global.gmlgp;
    var slot=pad?num(pad.gmlslot,-1):-1;
    var select=root.global && root.global.gmlgp_select;
    var heldMouse=!!(root.mouse_check_button && root.mouse_check_button(1));
    var heldPad=!!(slot>=0 && root.gamepad_button_check &&
      (root.gamepad_button_check(slot,32769) ||
        (select!=null && root.gamepad_button_check(slot,select))));
    var heldKey=!!(root.keyboard_check &&
      (root.keyboard_check(13)||root.keyboard_check(32)));
    if(!tx.confirmArmed) {
      if(!heldMouse && !heldPad && !heldKey)tx.confirmArmed=true;
      return false;
    }
    var click=!!(root.mouse_check_button_pressed && root.mouse_check_button_pressed(1));
    var padConfirm=!!(slot>=0 && root.gamepad_button_check_pressed &&
      (root.gamepad_button_check_pressed(slot,32769) ||
        (select!=null && root.gamepad_button_check_pressed(slot,select))));
    var keyConfirm=!!(root.keyboard_check_pressed &&
      (root.keyboard_check_pressed(13)||root.keyboard_check_pressed(32)));
    return click||padConfirm||keyConfirm;
  }
  function roleOf(map) {
    var tag='';
    try {tag=String(root.ds_map_find_value(map,'rb_depth_pos')||'').toUpperCase();}catch (_) {}
    var pos=num(root.ds_map_find_value(map,'position'),0);
    if(tag) return tag;
    return ({1:'QB',2:'RB',3:'TE',4:'WR',5:'OL',6:'DL',
      7:'OLB',8:'DB',9:'S',10:'K'})[pos]||'';
  }
  function rating(map,key) {
    if(!map || map===-4) return 1;
    try {
      if(typeof root.gml_Script_s_get_attribute==='function')
        return clamp(num(root.gml_Script_s_get_attribute(null,null,map,key),1),1,10);
    } catch (_) {}
    try {return clamp(num(root.ds_map_find_value(map,key),1),1,10);}catch(_){return 1;}
  }
  function eligibleMap(map) {
    if(!map || map===-4)return false;
    try {
      if (num(root.ds_map_find_value(map,'condition'),1)<0 ||
          root.ds_map_find_value(map,'backup') ||
          root.ds_map_find_value(map,'rb_reserve') ||
          root.ds_map_find_value(map,'redshirt'))return false;
      if(typeof root.gml_Script_s_player_benched==='function' &&
         root.gml_Script_s_player_benched(null,null,map))return false;
    } catch (_) {return false;}
    return true;
  }
  // Unique roster assignment for each special-teams unit.
  function rosterScore(map,priority) {
    var speed=rating(map,'speed'), strength=rating(map,'strength'),
      skill=rating(map,'skill'), stamina=rating(map,'stamina');
    var average=(speed+strength+skill+stamina)/4;
    var metrics={speed:speed,strength:strength,skill:skill,
      stamina:stamina,average:average,shield:strength+average,
      rush:strength+speed};
    return priority.map(function(key){return metrics[key]||0;});
  }
  // Priority values compare lexicographically; PR keeps the previous
  // speed -> stamina -> strength -> skill selection order.
  function bestRosterPlayer(cont,team,roles,used,priority) {
    var roster=cont.gmlteam_roster&&cont.gmlteam_roster[team];
    if (!roster || roster===-4 || !root.ds_list_size || !root.ds_list_find_value)
      return null;
    var best=null,score=null,n=0;
    try {n=root.ds_list_size(roster);}catch(_){return null;}
    for(var i=0;i<n;i++) {
      var map;
      try {map=root.ds_list_find_value(roster,i);}catch(_){continue;}
      if(!eligibleMap(map) || (used&&used.indexOf(map)>=0) ||
         roles.indexOf(roleOf(map))<0)continue;
      var attrs=rosterScore(map,priority||['speed','stamina','strength','skill']);
      var better=!best;
      if(best)for(var k=0;k<attrs.length;k++) {
        if(attrs[k]!==score[k]){better=attrs[k]>score[k];break;}
      }
      if(better){best=map;score=attrs;}
    }
    return best;
  }
  function assignRosterPlayer(cont,team,p,roles,used,priority,label) {
    var map=bestRosterPlayer(cont,team,roles,used,priority);
    if(map) {
      used.push(map);
      bindStar(p,map,label||roles[0]);
    }
    return map;
  }
  function bindStar(p,map,posLabel) {
    if(!p || !map)return;
    p.gmlpmap=map;
    // Native star visuals use this flag for RED CPU roster markers.
    p.rbPuntRosterStar=true;
    p.rbCpuRosterStar=p.rbPuntSide===(active&&active.humanKick?'return':'kick');
    try {
      var firstName=String(root.ds_map_find_value(map,'fname')||'');
      var lastName=String(root.ds_map_find_value(map,'lname')||'');
      p.gmlpos_name2=(firstName?firstName.charAt(0)+'.':'')+lastName;
      p.gmlpos_name=p.gmlpos_name2+' ['+posLabel+']';
    } catch (_) {}
    var speed=rating(map,'speed'),strength=rating(map,'strength'),
      skill=rating(map,'skill'),stamina=rating(map,'stamina');
    p.gmlskill=skill;p.gmlstamina=stamina;
    p.rbGameplaySpeed=speed;
    // The native kickoff initialized appearances before our punt roster
    // assignment; reuse the normal profile skin when one is available.
    if(root.gml_Script_s_get_skin_colour_by_index &&
       root.color_get_red && root.color_get_green && root.color_get_blue) {
      try {
        var skin=Number(root.ds_map_find_value(map,'skin'));
        if(Number.isFinite(skin) && skin>=0 && skin<=2) {
          var color=root.gml_Script_s_get_skin_colour_by_index(p,p,skin);
          p.gmlcol_skin_r=root.color_get_red(color)/255;
          p.gmlcol_skin_g=root.color_get_green(color)/255;
          p.gmlcol_skin_b=root.color_get_blue(color)/255;
        }
      } catch (_) {}
    }
    if(posLabel==='PR') {
      // Keep original returner speed and strength calibration.
      p.gmlmy_accel=0.062+0.0058*speed;
      p.gmlstrength=1+0.20*strength;
    } else if(posLabel==='P') {
      p.gmlmy_kick_skill=skill;
      p.gmlmy_kick_power=0.065+0.001235*strength;
    } else {
      // Native kickoff's 12/13 positions do not use ordinary roster ratings.
      p.gmlmy_accel=num(p.gmlmy_accel,0.085)*(0.78+0.044*speed);
      p.gmlstrength=num(p.gmlstrength,5)*(0.73+0.052*strength);
      if(Number.isFinite(Number(p.gmlmy_tackle_limit)))
        p.gmlmy_tackle_limit*=0.84+0.025*skill;
    }
  }
  function position(p, x, y, facing, role, isPunting) {
    if(!p)return;
    p.x=clamp(x,115,2485);
    p.y=clamp(y,145,455);
    p.hspeed=0;p.vspeed=0;p.gmljforce=0;
    p.rbPuntRole=role;
    p.rbPuntSide=isPunting?'kick':'return';
    p.rbPuntPeelAt=0;p.rbPuntPeeling=false;
    // Reused kickoff actors must not retain a previous player's label.
    // Incomplete roster slots remain nameless generic players.
    p.gmlpmap=-4;p.gmlpos_name2='';p.gmlpos_name='';
    p.gmlpos_name3='';
    p.rbPuntRosterStar=false;p.rbCpuRosterStar=false;
    p.rbDefensiveRosterStar=false;
    // CPU coverage actors all wear the team red marker. A player without
    // a real profile remains generic (no fake player map/name).
    p.rbPuntCpuMarker=isPunting?!active.humanKick:!!active.humanKick;
    p.gmlfacing=facing;
    p.image_xscale=facing*2;
    p.gmlgoalline_attack=facing===1?2300:300;
    p.gmlgoalline_defend=facing===1?300:2300;
    p.gmlposition=role==='punter'?1:role==='returner'?14:isPunting?12:13;
  }
  // Native punt animation helpers; change only the live punt actors.
  function standGunners(tx,cont) {
    if(!tx||!tx.gunners)return;
    tx.gunners.forEach(function(p) {
      if(!p||p.gmldead)return;
      if(num(p.gmlanim,-1)!==0||num(p.image_index,-1)!==0) {
        if(root.gml_Script_s_set_anim)
          try {root.gml_Script_s_set_anim(p,cont,0);}catch(_){}
        p.gmlanim=0;p.image_index=0;p.image_speed=0;
        if(root.gml_Script_s_spr_from_bt)
          try {p.sprite_index=root.gml_Script_s_spr_from_bt(
            p,cont,asset(0x01000025),p.gmlbody_type);}catch(_){}
      }
    });
  }
  function startPunterReach(tx,cont,t) {
    var p=tx.punter;
    if(!p||tx.reachStarted)return;
    tx.reachStarted=t;
    // Native 10: jump high with both arms reaching up for the snap.
    if(root.gml_Script_s_set_anim)
      try {root.gml_Script_s_set_anim(p,cont,10);}catch(_){}
    if(num(p.gmlanim,-1)!==10) {
      p.gmlanim=10;
      if(root.gml_Script_s_spr_from_bt)
        try {p.sprite_index=root.gml_Script_s_spr_from_bt(
          p,cont,asset(0x01000037),p.gmlbody_type);}catch(_){}
      p.image_index=0;
    }
    // Slow the native reaching frames as well as the vertical leap.
    p.image_speed=0.55;
    p.gmljforce=0;
  }
  function updatePunterReach(tx,cont,t) {
    if(!tx.reachStarted||tx.reachFinished)return;
    var p=tx.punter;
    if(!p)return;
    var fraction=clamp((t-tx.reachStarted)/400,0,1);
    if(num(p.gmlanim,-1)===10)p.image_speed=0.55;
    p.gmlz=12*Math.sin(fraction*Math.PI);
    if(fraction>=1) {
      p.gmlz=0;tx.reachFinished=true;
      if(num(p.gmlanim,-1)===10&&root.gml_Script_s_set_anim)
        try {root.gml_Script_s_set_anim(p,cont,0);}catch(_){}
    }
  }
  function formation(cont,tx) {
    var punt=instances(asset(DEFENSE)).sort(function(a,b){return num(a.gmlinum,0)-num(b.gmlinum,0);});
    var ret=instances(asset(OFFENSE)).sort(function(a,b){return num(a.gmlinum,0)-num(b.gmlinum,0);});
    if(punt.length!==11 || ret.length!==11)return false;
    var d=tx.kickerDir, x=tx.lineX, y=tx.hashY;
    var backLimit=(d===1?x-125:2475-x)/20;
    var depth=clamp(Math.min(14,backLimit),2,14);
    var shieldDepth=clamp(Math.min(7,depth-1.5),0.5,7);
    // Third shield is another 2 yards back, unless the endzone is close.
    tx.backShieldDepth=Math.max(shieldDepth+0.5,
      Math.min(shieldDepth+2.5,depth-1));
    tx.punterDepth=depth;
    var ol=[-52,-26,0,26,52];
    position(punt[0],x-d*depth*20,y,d,'punter',true);
    for(var i=0;i<5;i++)
      position(punt[i+1],x-d*10,y+ol[i],d,'line',true);
    // Numbers are 7-10 actual FIELD-WIDTH yards in from the sidelines:
    // playable width is 336px for about 53.3 yards (6.3px per yard).
    position(punt[6],x-d*12,185,d,'gunner',true);
    position(punt[7],x-d*12,415,d,'gunner',true);
    position(punt[8],x-d*shieldDepth*20,y-26,d,'shield',true);
    position(punt[9],x-d*shieldDepth*20,y+26,d,'shield',true);
    position(punt[10],x-d*tx.backShieldDepth*20,
      y+(y<300?26:-26),d,'back-shield',true);

    var rush=[-64,-38,-12,12,38,64];
    for(i=0;i<6;i++)position(ret[i],x+d*22,y+rush[i],-d,'rush',false);
    position(ret[6],x+d*20,185,-d,'jam',false);
    position(ret[7],x+d*20,415,-d,'jam',false);
    position(ret[8],x+d*150,y-50,-d,'safety',false);
    position(ret[9],x+d*150,y+50,-d,'safety',false);
    position(ret[10],x+d*840,y,-d,'returner',false);
    tx.punter=punt[0];tx.returner=ret[10];
    tx.puntPlayers=punt;tx.returnPlayers=ret;
    tx.gunners=[punt[6],punt[7]];
    // Reuse the kickoff selection flow, but only offer two gunners
    // and the central shield: the punter and the returners are AI-owned.
    tx.choices=[punt[6],punt[7],punt[10]];
    tx.selected=null;tx.preview=tx.choices[0];
    tx.jammers=[ret[6],ret[7]];
    var kickingUsed=[],receivingUsed=[];
    var punterMap=assignRosterPlayer(cont,tx.kickingTeam,punt[0],
      ['P'],kickingUsed,['skill','strength'],'P');
    // Retain older/exhibition roster fallback for a missing P position.
    if(!punterMap)punterMap=assignRosterPlayer(cont,tx.kickingTeam,punt[0],
      ['K'],kickingUsed,['skill','strength'],'P');

    // Reserve the returner BEFORE any defensive backs. A DB selected as
    // PR must not also occupy a jammer spot.
    var returnMap=assignRosterPlayer(cont,tx.receivingTeam,ret[10],
      ['WR','RB','DB'],receivingUsed,
      ['speed','stamina','strength','skill'],'PR');

    // Five punt linemen: TE / LB / OL long snapper / LB / LB.
    // Choose the best snapping OL by skill then strength.
    var lineRoles=[['TE'],['OLB','MLB','LB'],['OL'],
      ['OLB','MLB','LB'],['OLB','MLB','LB']];
    for(i=0;i<5;i++) {
      var priority=i===2?['skill','strength','average']:
        i===0?['strength','average','speed']:
        ['rush','average','strength'];
      assignRosterPlayer(cont,tx.kickingTeam,punt[i+1],lineRoles[i],
        kickingUsed,priority,i===2?'LS':i===0?'TE':'LB');
    }
    // Strongest remaining offensive/defensive linemen form the 3-man
    // punt shield. Defensive backs play the two gunner slots.
    for(i=8;i<=10;i++)
      assignRosterPlayer(cont,tx.kickingTeam,punt[i],
        ['OL','DL'],kickingUsed,
        ['shield','strength','average','stamina'],'SH');
    for(i=6;i<=7;i++)
      assignRosterPlayer(cont,tx.kickingTeam,punt[i],
        ['DB'],kickingUsed,['speed','stamina','skill'],'DB');

    // Return unit: two fastest DL and four available linebackers rush,
    // two DBs jam the gunners, and two safeties remain back.
    for(i=0;i<2;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['DL'],receivingUsed,['speed','stamina','strength','skill'],'DL');
    for(i=2;i<6;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['OLB','MLB','LB'],receivingUsed,['rush','average','speed'],'LB');
    for(i=6;i<8;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['DB'],receivingUsed,['speed','stamina','skill'],'DB');
    for(i=8;i<10;i++)
      assignRosterPlayer(cont,tx.receivingTeam,ret[i],
        ['S'],receivingUsed,['speed','skill','stamina'],'S');

    // Do this AFTER star ratings have been bound, so rostered TE/LBs
    // cannot undo the weaker blocking of the five punt linemen.
    for(i=1;i<=5;i++) {
      var lineman=punt[i];
      lineman.gmlstrength=num(lineman.gmlstrength,1)*0.225;
      if(Number.isFinite(Number(lineman.gmlmy_tackle_limit)))
        lineman.gmlmy_tackle_limit*=0.35;
    }
    // The shield's resistance was untouched by the old line-only nerf.
    for(i=8;i<=10;i++) {
      var shield=punt[i];
      if(Number.isFinite(Number(shield.gmlmy_tackle_limit)))
        shield.gmlmy_tackle_limit*=0.55;
    }
    tx.puntStarCount=kickingUsed.length;
    tx.returnStarCount=receivingUsed.length;
    tx.power=punterMap?rating(punterMap,'strength'):5;
    tx.accuracy=punterMap?rating(punterMap,'skill'):5;
    tx.returnSpeed=returnMap?rating(returnMap,'speed'):5;
    standGunners(tx,cont);
    return true;
  }
  function begin(cont,other,humanKick) {
    var d=num(cont.gmldrivedir,1)===-1?-1:1;
    var spot=num(cont.gmlscrimmage,-20);
    var y=clamp(num(cont.gmly_down,cont.gmly_scrim||300),192,408);
    var tx={phase:'setup',humanKick:!!humanKick,
      kickingTeam:num(cont.gmlpossession,0),
      humanTeam:num(cont.gmlhuman_team,-1),
      masterTeam:num((first(asset(MASTER))||{}).gmlplayerteamindex,-1),
      receivingTeam:1-num(cont.gmlpossession,0),kickerDir:d,receiverDir:-d,
      spot:spot,lineX:1300+spot*20*d,hashY:y,started:now(),
      caughtAt:0,flightAt:0,landingX:0,landingY:0,returned:false,
      confirmArmed:false};
    cont.rbLivePunt=tx;active=tx;
    cont.rbKickoffOutOfBoundsPending=null;
    if(cont.alarm&&cont.alarm.length>1)cont.alarm[1]=0;
    if(root.RBDefense&&typeof root.RBDefense.clearScoringTransition==='function')
      root.RBDefense.clearScoringTransition();
    cont.gmldrivedir=-d; // native kickoff player roles face the RECEIVER
    cont.gmldown=99;cont.gmlstate=2;
    try {root.gml_Script_s_set_up_kickoff(cont,other);}catch(e) {
      console.warn('[RBC27 punt] Could not set up live punt',e);
      active=null;cont.rbLivePunt=null;
      cont.gmldrivedir=d;cont.gmldown=4;cont.gmlscrimmage=spot;
      return false;
    }
    cont.gmlkicking=3;
    cont.gmlscrimmage=spot;
    cont.gmlx_scrim=tx.lineX;
    cont.gmlx_yards=tx.lineX+num(cont.gmlyards,10)*20*d;
    cont.gmly_scrim=y;
    if(!formation(cont,tx)) {
      active=null;cont.rbLivePunt=null;
      cont.gmldrivedir=d;cont.gmldown=4;cont.gmlkicking=0;
      cont.gmlscrimmage=spot;
      return false;
    }
    var b=football();
    if(!b) {
      active=null;cont.rbLivePunt=null;
      cont.gmldrivedir=d;cont.gmldown=4;cont.gmlkicking=0;
      cont.gmlscrimmage=spot;
      return false;
    }
    tx.ball=b;
    b.gmlstate=0;b.gmlholder=tx.punter.id;
    b.gmllast_touched_by=-4;b.gmlis_dead=false;
    b.gmlheight=1;b.gmlvelocity=0;b.gmlzvel=0;b.gmlbouncecount=0;
    b.x=tx.lineX;b.y=tx.hashY;
    cont.gmlplaystart_time=now();
    cont.gmlcomm_proceed=false;
    tx.prompt=puntTeamName(cont,tx.kickingTeam)+' DECIDES TO PUNT';
    cont.gmltap_msg=tx.prompt;
    tx.phase=humanKick?'select':'presnap';
    tx.inputArmed=false;tx.releaseInput=false;tx.padLatched=false;
    tx.aimFlip=1;tx.aimY=y;tx.aimDirection=0;
    tx.aimWidth=235+(10-clamp(tx.accuracy,1,10))*8;
    tx.manualPower=55;
    if(humanKick){
      cont.gmltap_msg='SELECT A PUNT COVERAGE PLAYER';
      userPunts++;
    }
    punts++;
    console.info('[RBC27 punt] live return setup',tx.kickingTeam,'to',
      tx.receivingTeam,'LOS',spot,'punter',tx.punter.gmlpos_name2,
      'returner',tx.returner.gmlpos_name2);
    return true;
  }
  function cancel(cont) {
    if(cont && active && cont.rbLivePunt===active) cont.rbLivePunt=null;
    active=null;
  }
  // Same three stages as manual kickoff, with the restricted punt unit.
  function pad() {
    if(root.RBDefense&&typeof root.RBDefense.gamepad==='function')
      try {var p=root.RBDefense.gamepad();if(p)return p;}catch(_){}
    var p=root.global&&root.global.gmlgp;
    return p&&num(p.gmlslot,-1)>=0?p:null;
  }
  function padStick(p) {
    if(root.RBDefense&&typeof root.RBDefense.padStick==='function')
      try {return root.RBDefense.padStick(p);}catch(_){}
    var x=num(p&&p.gmlaxisl_h,0),y=num(p&&p.gmlaxisl_v,0);
    if(root.gamepad_axis_value&&p) {
      x=num(root.gamepad_axis_value(p.gmlslot,32785),x);
      y=num(root.gamepad_axis_value(p.gmlslot,32786),y);
    }
    return {x:x,y:y,mag:Math.hypot(x,y)};
  }
  function pressed() {
    var p=pad(),select=root.global&&root.global.gmlgp_select;
    return !!((root.mouse_check_button_pressed&&root.mouse_check_button_pressed(1)) ||
      (root.keyboard_check_pressed&&(root.keyboard_check_pressed(13) ||
       root.keyboard_check_pressed(32))) ||
      (p&&root.gamepad_button_check_pressed&&
       (root.gamepad_button_check_pressed(p.gmlslot,32769) ||
        (select!=null&&root.gamepad_button_check_pressed(p.gmlslot,select)))));
  }
  function held() {
    var p=pad(),select=root.global&&root.global.gmlgp_select;
    return !!((root.mouse_check_button&&root.mouse_check_button(1)) ||
      (root.keyboard_check&&(root.keyboard_check(13)||root.keyboard_check(32))) ||
      (p&&root.gamepad_button_check&&
       (root.gamepad_button_check(p.gmlslot,32769) ||
        (select!=null&&root.gamepad_button_check(p.gmlslot,select)))));
  }
  function steerSelected(p,tx) {
    if(!tx.humanKick||tx.selected!==p||p.gmldead)return;
    var dx=0,dy=0;
    if(root.keyboard_check){
      if(root.keyboard_check(37)||root.keyboard_check(65))dx--;
      if(root.keyboard_check(39)||root.keyboard_check(68))dx++;
      if(root.keyboard_check(38)||root.keyboard_check(87))dy--;
      if(root.keyboard_check(40)||root.keyboard_check(83))dy++;
    }
    var gp=pad(),stick=gp&&padStick(gp);
    if(stick&&stick.mag>0.2){dx=stick.x;dy=stick.y;}
    if(Math.hypot(dx,dy)<0.2)return;
    drive(p,p.x+dx*100,p.y+dy*100,1.2);
  }
  function steerCpuReturner(p,cont,b) {
    var ai=root.RBDefense;
    if(!ai||typeof ai.steerCarrier!=='function'){
      drive(p,p.x+active.receiverDir*100,p.y,1);return;
    }
    if(!cpuReturnContext||Object.getPrototypeOf(cpuReturnContext)!==ai) {
      cpuReturnContext=Object.create(ai);
      cpuReturnContext.liveSnap=true;
      cpuReturnContext.playing=function(){return true;};
      cpuReturnContext.clockSituation=function(){
        return {mode:'normal',seconds:Infinity,margin:0};
      };
    }
    ai.steerCarrier.call(cpuReturnContext,p,cont,b);
  }
  function userInput(tx,cont,t) {
    if(!tx.humanKick)return;
    if(tx.phase==='flight'||tx.phase==='return') {
      // In online games an ordinary touch/swipe is movement input. The
      // selected coverage player must not cycle on every new swipe.
      // Offline manual punts retain their original cycle-on-confirm behavior.
      if(!onlineHeadToHead() && pressed()) {
        var index=tx.choices.indexOf(tx.selected);
        tx.selected=tx.choices[(index+1+tx.choices.length)%tx.choices.length];
        tx.preview=tx.selected;
      }
      return;
    }
    if(tx.phase!=='select'&&tx.phase!=='direction'&&tx.phase!=='power')return;
    if(!tx.inputArmed) {
      if(!held())tx.inputArmed=true;
      return;
    }
    if(tx.releaseInput) {
      if(!held())tx.releaseInput=false;
      return;
    }
    if(tx.phase==='select') {
      var gp=pad(),stick=gp&&padStick(gp);
      if(stick&&stick.mag<0.3)tx.padLatched=false;
      else if(stick&&stick.mag>=0.55&&!tx.padLatched){
        tx.padLatched=true;
        var origin=tx.preview||tx.choices[0],best=null,score=-Infinity;
        tx.choices.forEach(function(p){
          if(p===origin)return;
          var dx=p.x-origin.x,dy=p.y-origin.y;
          var projected=dx*stick.x+dy*stick.y;
          var lateral=Math.abs(dx*stick.y-dy*stick.x);
          var s=projected-1.65*lateral-0.08*Math.hypot(dx,dy);
          if(projected>2 && s>score){best=p;score=s;}
        });
        if(best)tx.preview=best;
      }
      if(!pressed())return;
      var candidate=null;
      if(root.mouse_check_button_pressed&&root.mouse_check_button_pressed(1)&&
         root.g_pBuiltIn&&root.g_pBuiltIn.get_mouse_x) {
        var mx=root.g_pBuiltIn.get_mouse_x(),my=root.g_pBuiltIn.get_mouse_y();
        var closest=38;
        tx.choices.forEach(function(p) {
          var d=Math.hypot(p.x-mx,p.y-my);
          if(d<closest){closest=d;candidate=p;}
        });
        if(!candidate)return;
      }
      tx.selected=candidate||tx.preview||tx.choices[0];
      tx.phase='direction';tx.releaseInput=true;
      cont.gmltap_msg='SELECT PUNT DIRECTION';
      return;
    }
    if(tx.phase==='direction') {
      // Use kickoff's swinging aim, here based on the punter's accuracy.
      var speed=clamp(12.7-0.83*tx.accuracy,4.3,12);
      tx.aimY+=tx.aimFlip*speed;
      if(tx.aimY>tx.hashY+tx.aimWidth){
        tx.aimY=tx.hashY+tx.aimWidth;tx.aimFlip=-1;
      } else if(tx.aimY<tx.hashY-tx.aimWidth){
        tx.aimY=tx.hashY-tx.aimWidth;tx.aimFlip=1;
      }
      var targetX=tx.punter.x+tx.kickerDir*800;
      tx.aimDirection=Math.atan2(tx.aimY-tx.punter.y,
        targetX-tx.punter.x)*180/Math.PI;
      tx.ball.gmldirec=tx.aimDirection;
      if(pressed()){
        tx.lockedDirection=tx.aimDirection;
        tx.phase='power';tx.releaseInput=true;tx.powerStarted=t;
        tx.ball.gmlkickpow=0;
        cont.gmltap_msg='SELECT PUNT POWER';
      }
      return;
    }
    if(tx.phase==='power') {
      var oscillation=(t-tx.powerStarted)/850;
      var fraction=((oscillation%2)+2)%2;
      tx.ball.gmlkickpow=55*(fraction<=1?fraction:2-fraction);
      if(pressed()) {
        tx.manualPower=clamp(num(tx.ball.gmlkickpow,0),0,55);
        tx.phase='snap';tx.snappedAt=t;tx.releaseInput=true;
        cont.gmltap_msg='';choosePeelers(tx);
      }
    }
  }
  function getDirection(p,x,y) {
    return root.point_direction?root.point_direction(p.x,p.y,x,y):
      Math.atan2(y-p.y,x-p.x)*180/Math.PI;
  }
  function drive(p,x,y,force) {
    if(!p || p.gmldead)return;
    var distance=Math.hypot(x-p.x,y-p.y);
    p.gmljdir=getDirection(p,x,y);
    p.gmljforce=distance<12?0:force;
  }
  function nearestPlayer(p,list,limit) {
    var closest=null,best=limit;
    for(var i=0;i<list.length;i++) {
      var other=list[i];
      if(!other || other.gmldead || other===p)continue;
      var dist=Math.hypot(other.x-p.x,other.y-p.y);
      if(dist<best){best=dist;closest=other;}
    }
    return closest;
  }
  function protect(p,tx) {
    var line=p.rbPuntRole==='line';
    var threat=nearestPlayer(p,tx.returnPlayers,line?54:90);
    if(threat)drive(p,threat.x,threat.y,line?0.40:0.70);
    else p.gmljforce=0;
  }
  // Small, varying per-rusher chance to disengage and retreat to block.
  // Outside rushers peel a little more often; maximum two per punt.
  function choosePeelers(tx) {
    var odds=[0.12,0.085,0.055,0.055,0.085,0.12];
    tx.peelers=[];
    for(var i=0;i<6;i++) {
      var p=tx.returnPlayers[i];
      if(!p || tx.peelers.length>=2)continue;
      if(Math.random()<odds[i]) {
        p.rbPuntPeelAt=tx.snappedAt+320+Math.random()*340;
        tx.peelers.push(p);
      }
    }
  }
  function peelBack(p,tx) {
    // Retreat at least 10.5 yards toward the returner before engaging
    // another coverage player; otherwise the rush can resume immediately.
    if((p.x-tx.lineX)*tx.kickerDir<210)
      drive(p,clamp(tx.returner.x-tx.kickerDir*130,130,2470),
        clamp(tx.returner.y+(p.y<tx.hashY?-45:45),155,445),1.12);
    else block(p,tx);
  }
  function block(p,tx) {
    var carrier=tx.ballCarrier||tx.returner;
    var pursuer=nearestPlayer(p,tx.puntPlayers,130);
    if(pursuer)drive(p,pursuer.x,pursuer.y,0.95);
    else drive(p,carrier.x-tx.kickerDir*70,
      carrier.y+(p.y<carrier.y?-30:30),1);
  }
  function movement(p,tx) {
    if(!p || p.gmldead)return;
    var role=p.rbPuntRole,b=tx.ball;
    var carrier=tx.ballCarrier||tx.returner;
    var snapped=['snap','hold','flight','return'].indexOf(tx.phase)>=0;
    var kicked=tx.phase==='flight'||tx.phase==='return';
    if(!snapped){p.gmljforce=0;return;}
    if(p.rbPuntSide==='kick') {
      if(role==='punter') {
        if(kicked)drive(p,carrier.x,carrier.y,0.97);
        else p.gmljforce=0;
      } else if(role==='gunner') {
        // Gunners on the PUNTING team pursue the opposing RETURNER.
        drive(p,carrier.x,carrier.y,1.15);
      } else if(role==='back-shield'&&!kicked) {
        if(tx.phase==='hold')
          drive(p,tx.lineX-tx.kickerDir*tx.backShieldDepth*20,
            tx.hashY,0.80);
        else p.gmljforce=0;
      } else if(!kicked)protect(p,tx);
      else drive(p,carrier.x,carrier.y,1.08);
      steerSelected(p,tx);
      return;
    }
    if(role==='returner' || (tx.phase==='return' && p===tx.ballCarrier)) {
      var holder=first(b&&b.gmlholder);
      if(tx.phase==='return' && holder!==p) {
        // Another returning-team player may field a short punt instead.
        block(p,tx);
      } else if(kicked && holder!==p) {
        drive(p,clamp(tx.landingX,140,2460),
          clamp(tx.landingY,105,495),0.85);
      } else if(holder===p && tx.phase==='return'){
        // Online receiving controls come from the remote/local H2H input
        // adapter after the native step. Never apply the host's physical
        // keys/gamepad to the other participant's punt returner.
        if(onlineHeadToHead()){p.gmljforce=0;return;}
        // Native kickoff return input is applied first; WASD/arrows and
        // the controller stick can explicitly steer the caught ball.
        var dx=0,dy=0;
        if(root.keyboard_check) {
          if(root.keyboard_check(37)||root.keyboard_check(65))dx--;
          if(root.keyboard_check(39)||root.keyboard_check(68))dx++;
          if(root.keyboard_check(38)||root.keyboard_check(87))dy--;
          if(root.keyboard_check(40)||root.keyboard_check(83))dy++;
        }
        var gp=root.RBDefense&&root.RBDefense.gamepad&&root.RBDefense.gamepad();
        if(gp&&root.RBDefense.padStick){
          var stick=root.RBDefense.padStick(gp);
          if(stick&&stick.mag>0.2){dx=stick.x;dy=stick.y;}
        }
        if(Math.hypot(dx,dy)>0.2)drive(p,p.x+dx*100,p.y+dy*100,1.1);
        // Otherwise native ballcarrier autorun remains in control.
      } else p.gmljforce=0;
      return;
    }
    if(role==='rush') {
      if(!p.rbPuntPeeling && p.rbPuntPeelAt &&
         now()>=p.rbPuntPeelAt)p.rbPuntPeeling=true;
      if(p.rbPuntPeeling)peelBack(p,tx);
      else if(!kicked)drive(p,tx.punter.x,tx.punter.y,1.1);
      else block(p,tx);
    } else if(role==='jam') {
      var idx=tx.jammers.indexOf(p);
      var gunner=tx.gunners[idx]||tx.gunners[0];
      if(!kicked&&now()-tx.snappedAt<300)drive(p,gunner.x,gunner.y,0.85);
      else if(!kicked)drive(p,tx.returner.x+tx.kickerDir*110,gunner.y,1.06);
      else block(p,tx);
    } else if(role==='safety'){
      if(kicked && tx.phase==='return')block(p,tx);
      else drive(p,tx.returner.x-tx.kickerDir*85,
        tx.returner.y+(p.gmlinum===9?-40:40),0.97);
    }
  }
  function kick(cont,other,tx) {
    var b=tx.ball,p=tx.punter,d=tx.kickerDir;
    if(!b || !p)return;
    var maxYards=35+(clamp(tx.power,1,10)-1)*20/9;
    // A full power bar reaches the stat-based maximum. Even a soft punt
    // remains within the intended 35-55 yard window measured from the LOS.
    var yards=tx.humanKick?35+(maxYards-35)*
      clamp(num(tx.manualPower,55)/55,0,1):maxYards;
    tx.landingX=clamp(tx.lineX+d*yards*20,125,2475);
    var lateral=0;
    if(tx.humanKick&&num(tx.lockedDirection,null)!==null)
      lateral=Math.tan(tx.lockedDirection*Math.PI/180)*
        (tx.landingX-p.x);
    // Preserve punt-only sideline behavior (no kickoff OOB penalty).
    tx.landingY=clamp(tx.hashY+lateral+
      (Math.random()*2-1)*(10-tx.accuracy)*11,105,495);
    var dx=tx.landingX-p.x,dy=tx.landingY-p.y;
    // ~3.7 seconds of hangtime at 60fps (formerly ~2.3s).
    // Use the same gravity and drag to preserve the intended punt distance.
    var z=3.3,h=1,flightUnit=0;
    for(var i=0;i<300;i++) {
      z-=0.03;h+=z;flightUnit+=Math.pow(0.9995,i+1);
      if(h<=1)break;
    }
    var speed=Math.hypot(dx,dy)/Math.max(1,flightUnit);
    b.x=p.x;b.y=p.y;b.gmlheight=1;b.gmlbouncecount=0;
    b.gmlholder=p.id;
    b.gmlkickpow=tx.humanKick?tx.manualPower:55;
    b.gmldirec=Math.atan2(dy,dx)*180/Math.PI;
    b.gmlvelocity=speed;b.gmlzvel=3.3;
    if(root.gml_Script_s_kick_ball)
      root.gml_Script_s_kick_ball(b,other);
    // Native kickoff kick_ball adds 2.2 to loft and scales velocity;
    // restore our stat-calibrated punt trajectory after its animation/audio.
    b.gmlvelocity=speed;b.gmlzvel=3.3;
    b.gmldirec=Math.atan2(dy,dx)*180/Math.PI;
    b.gmlstate=3;b.gmlholder=-4;
    b.gmlxthrow=b.x;b.gmlythrow=b.y;
    tx.phase='flight';tx.flightAt=now();
    cont.gmltap_msg='';
  }
  function tick() {
    var cont=controller(),tx=active;
    if(!live(cont) || tx.ball!==football()){
      if(tx)cancel(cont);
      return;
    }
    // Fallback for runtimes which never dispatch the scheduled alarm.
    if(pendingPuntOob(cont,tx)){
      spot(cont,null,tx);
      return;
    }
    var b=tx.ball,t=now();
    if(tx.humanKick)userInput(tx,cont,t);
    if(tx.phase==='select'||tx.phase==='direction'||tx.phase==='power'){
      cont.gmltap_msg=tx.phase==='select'?'SELECT A PUNT COVERAGE PLAYER':
        tx.phase==='direction'?'SELECT PUNT DIRECTION':'SELECT PUNT POWER';
      return;
    }
    if(tx.phase==='presnap') {
      // Hold the formation and notice until a fresh click/confirm press.
      standGunners(tx,cont);
      cont.gmltap_msg=tx.prompt;
      if(puntConfirmed(tx)) {
        cont.gmltap_msg='';
        tx.phase='snap';tx.snappedAt=t;
        choosePeelers(tx);
      }
    }
    if(tx.phase==='snap') {
      if(!tx.reachStarted&&t-tx.snappedAt>=140)
        startPunterReach(tx,cont,t);
      var f=clamp((t-tx.snappedAt)/260,0,1);
      b.x=tx.lineX+(tx.punter.x-tx.lineX)*f;
      b.y=tx.hashY+(tx.punter.y-tx.hashY)*f;
      if(f>=1) {
        tx.phase='hold';tx.caughtAt=t;
        b.gmlstate=5;b.gmlholder=tx.punter.id;
        b.x=tx.punter.x;b.y=tx.punter.y;
      }
    }
    if(tx.reachStarted&&(tx.phase==='snap'||tx.phase==='hold'))
      updatePunterReach(tx,cont,t);
    if(tx.phase==='hold' && tx.reachFinished && t-tx.caughtAt>=
       300+(10-clamp(tx.accuracy,1,10))*1200/9)kick(cont,null,tx);
    if(tx.phase==='flight' && num(b.gmlstate,0)===5) {
      var caughtBy=first(b.gmlholder);
      if(tx.returnPlayers.indexOf(caughtBy)>=0) {
        tx.ballCarrier=caughtBy;
        tx.phase='return';
        if(!tx.returned){tx.returned=true;catches++;}
      }
    }
    if(tx.phase==='return' && b.gmlis_dead) {
      // Native ball alarm will complete the play.
    }
    if(tx.phase==='flight' && num(b.gmlstate,0)===3 &&
       t-tx.flightAt>7500 && !b.gmlis_dead) {
      // Do not let a rolling unfielded punt strand the game indefinitely.
      b.gmlxdead=b.x;b.gmlydead=b.y;b.gmlstate=7;
      if(cont.alarm)cont.alarm[0]=1;
    }
  }
  function spot(cont,other,tx) {
    var b=tx.ball;
    var holder=first(b.gmlholder);
    var x=num(b.gmlxdead,num(b.x,tx.lineX));
    // gmlxdead is initialized to zero before the native first-touch marker.
    if(x===0)x=num(b.x,tx.lineX);
    var sideline=pendingPuntOob(cont,tx);
    var touchdown=!sideline && num(b.gmlstate,0)===6 && holder && holder.gmloffense;
    if(sideline){
      x=tx.sidelineX;
      // Clear only this completed punt's alarm before starting the replay.
      // Otherwise the fallback could leave a second native alarm queued.
      if(cont.alarm)cont.alarm[0]=0;
    }
    var touchback=!sideline && num(b.gmlstate,0)===20;
    var target=touchback?-30:clamp((x-1300)*tx.receiverDir/20,-49,49);
    // A native catch / untouched punt may already have transferred ownership.
    // Only change it when the kicker still owns the ball. Keep the transaction
    // active through the change so a reentrant callback cannot reverse it.
    if(num(cont.gmlpossession,-1)===tx.kickingTeam &&
       root.gml_Script_s_change_possession)
      root.gml_Script_s_change_possession(cont,other);
    if(num(cont.gmlpossession,-1)!==tx.receivingTeam){
      console.warn('[RBC27 punt] Correcting dead-ball possession to receiver',
        tx.receivingTeam);
      cont.gmlpossession=tx.receivingTeam;
    }
    // Do not send an already-awarded offline user sideline punt through
    // native replay resolution: it still sees a kickoff-style ball and can
    // interpret the OOB again after rbLivePunt is cleared. End at the normal
    // possession commentary boundary instead, with the same first-down
    // fields the native sim-to-live handoff uses.
    var directUserSideline=sideline && tx.humanKick && !onlineHeadToHead() &&
      (tx.humanTeam===0||tx.humanTeam===1);
    cancel(cont);
    cont.gmlkicking=0;
    cont.gmldown=1;cont.gmlyards=10;cont.gmlscrimmage=target;
    cont.gmly_down=clamp(sideline?tx.sidelineY:num(b.y,tx.hashY),140,460);
    cont.gmllast_play=5;
    completed++;
    if(directUserSideline){
      if(typeof root.gml_Script_s_destroy_match_objects==='function')
        root.gml_Script_s_destroy_match_objects(cont,other);
      var m=first(asset(MASTER));
      if(m && (tx.masterTeam===0||tx.masterTeam===1))
        m.gmlplayerteamindex=tx.masterTeam;
      // Restore AFTER native cleanup/possession routines, before any new
      // formation is created. The other team owns the ball, not the user.
      cont.gmlhuman_team=tx.humanTeam;
      cont.gmlpossession=tx.receivingTeam;
      cont.gmlkicking=0;
      cont.gmldown=1;cont.gmlyards=10;cont.gmlscrimmage=target;
      cont.gmly_down=clamp(tx.sidelineY,140,460);
      cont.gmllast_play=5;
      cont.gmlphase=0;
      cont.gmlstate=1;
      cont.gmlcomm_stage=2;
      cont.gmlcomm_proceed=true;
      cont.gmltap_msg='';
      if(cont.alarm){
        cont.alarm[0]=0;
        if(cont.alarm.length>1)cont.alarm[1]=0;
      }
      if(root.global){
        root.global.gmlreplay_do=false;
        root.global.rbReplaySkipGrace=0;
      }
      var defense=root.RBDefense;
      if(defense){
        if(typeof defense.clearScoringTransition==='function')
          defense.clearScoringTransition();
        defense.waitingForSelection=false;
        defense.liveSnap=false;
        defense.players=[];
        defense.selected=null;
      }
      return;
    }
    if(touchdown && root.gml_Script_s_action_result) {
      cont.gmlscored_by=tx.receivingTeam;
      root.gml_Script_s_action_result(cont,other,1);
      return;
    }
    if(root.gml_Script_s_start_replay)
      root.gml_Script_s_start_replay(cont,other,0);
  }

  // Freeze players during the same three selection stages as user kickoffs.
  // The controller step remains active to accept clicks and update the HUD.
  var oldAwaitPunt=root.RBDefense.awaitingSelection;
  if(typeof oldAwaitPunt==='function')
    root.RBDefense.awaitingSelection=function(cont) {
      if(active&&active.humanKick&&live(cont)&&
         (active.phase==='select'||active.phase==='direction'||
          active.phase==='power'))return true;
      return oldAwaitPunt.apply(this,arguments);
    };

  // The fourth-down punt button normally calls action_result(..., 5), which
  // skips straight to a simulated result. Intercept the user's actual choice;
  // do not trigger a punt just because the down changes to fourth.
  var oldActionResult=root.gml_Script_s_action_result;
  if(typeof oldActionResult==='function') {
    root.gml_Script_s_action_result=function(cont,other,action) {
      if(num(action,-1)===5 && enabled('punt') && cont &&
         num(cont.gmldown,0)===4 && num(cont.gmlkicking,0)===0 &&
         num(cont.gmlpossession,-1)===num(cont.gmlhuman_team,-2) &&
         !cont.gmlcollege_overtime && exhibitionHasCpuOpponent() &&
         !(root.gml_Script_s_simming_action &&
           root.gml_Script_s_simming_action(cont,cont))) {
        if(begin(cont,other,true))return;
      }
      return oldActionResult.apply(this,arguments);
    };
    var actionScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(actionScripts))
      for(var ai=0;ai<actionScripts.length;ai++)
        if(actionScripts[ai]===oldActionResult)
          actionScripts[ai]=root.gml_Script_s_action_result;
  }
  var originalDecide=root.RBDefense.decideFourth;
  if(typeof originalDecide==='function') {
    root.RBDefense.decideFourth=function(cont,other) {
      if(!enabled('punt_return') || !cont || !this.opponent(cont) ||
         num(cont.gmldown,0)!==4 || num(cont.gmlkicking,0)!==0 ||
         cont.gmlcollege_overtime || !exhibitionHasCpuOpponent())
        return originalDecide.apply(this,arguments);
      if(!root.gml_Script_s_go_for_it_or_not)
        return originalDecide.apply(this,arguments);
      root.gml_Script_s_go_for_it_or_not(cont,other);
      var choice=num(cont.gmlcomm_stage,0);
      cont.gmlgoforit=choice===24;
      if(choice===5 && begin(cont,other))return false;
      if(choice===24) {
        cont.gmlcomm_stage=3;
        return true;
      }
      // Preserve the existing simulated FG or a punt if setup failed,
      // WITHOUT calling the coach a second time and changing its choice.
      if(root.gml_Script_s_destroy_match_objects)
        root.gml_Script_s_destroy_match_objects(cont,other);
      this.players=[];this.selected=null;
      this.waitingForSelection=false;this.liveSnap=false;
      cont.gmlstate=1;cont.gmlcomm_proceed=true;
      return false;
    };
  }

  // When live defense is disabled, the native commentary engine still reaches
  // s_punt on a CPU fourth down. Intercept that path independently so users
  // can play punt returns without enabling full live defense.
  var oldNativePunt=root.gml_Script_s_punt;
  if(typeof oldNativePunt==='function') {
    root.gml_Script_s_punt=function(cont,other) {
      if(enabled('punt_return') && !active && cont &&
         num(cont.gmldown,0)===4 && num(cont.gmlkicking,0)===0 &&
         num(cont.gmlpossession,-1)!==num(cont.gmlhuman_team,-2) &&
         !cont.gmlcollege_overtime &&
         exhibitionHasCpuOpponent() &&
         !(root.gml_Script_s_simming_action &&
           root.gml_Script_s_simming_action(cont,cont))) {
        if(begin(cont,other,false))return;
      }
      return oldNativePunt.apply(this,arguments);
    };
    var nativePuntScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(nativePuntScripts))
      for(var pn=0;pn<nativePuntScripts.length;pn++)
        if(nativePuntScripts[pn]===oldNativePunt)
          nativePuntScripts[pn]=root.gml_Script_s_punt;
  }

  // The native kickoff collision handler changes possession AFTER calling
  // receive_ball. Latch that receive before native clears its kicking flag,
  // so a same-frame catch and tackle cannot cancel the live punt.
  var oldReceiveBall=root.gml_Script_s_receive_ball;
  if(typeof oldReceiveBall==='function') {
    root.gml_Script_s_receive_ball=function(p,other) {
      var cont=controller(),tx=active;
      var puntCatch=!!(tx && live(cont) && tx.phase==='flight' &&
        tx.ball===football() && tx.returnPlayers.indexOf(p)>=0);
      var result=oldReceiveBall.apply(this,arguments);
      if(puntCatch) {
        tx.ballCarrier=p;
        tx.phase='return';
        if(!tx.returned){tx.returned=true;catches++;}
      }
      return result;
    };
    var receiveScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(receiveScripts))
      for(var script=0;script<receiveScripts.length;script++)
        if(receiveScripts[script]===oldReceiveBall)
          receiveScripts[script]=root.gml_Script_s_receive_ball;
  }

  var oldDestination=root.gml_Script_s_get_destination;
  if(typeof oldDestination==='function') {
    root.gml_Script_s_get_destination=function(p,other) {
      if(!live(controller()) || !p || !p.rbPuntRole)
        return oldDestination.apply(this,arguments);
      if(active.returnPlayers.indexOf(p)>=0 && active.phase==='return' &&
         active.ballCarrier===p) {
        if(active.humanKick && onlineHeadToHead()){
          // The offline human-punt receiver is normally a CPU. In H2H,
          // the other human owns the returner, so don't invoke the offline
          // CPU chase/autorun that would overwrite their movement commands.
          p.gmljforce=0;
          return;
        }
        if(active.humanKick) {
          // Native kickoff return reads the pad unconditionally. Zero its
          // force for the CPU carrier, then let kickoff's runner-cut AI drive.
          var gp=pad(),previous=gp&&gp.gmlaxisl_force;
          if(gp)gp.gmlaxisl_force=0;
          try {oldDestination.apply(this,arguments);}
          finally {if(gp)gp.gmlaxisl_force=previous;}
          if(!p.gmldead)steerCpuReturner(p,controller(),active.ball);
          return;
        }
        oldDestination.apply(this,arguments);
      }
      movement(p,active);
    };
  }
  var oldHumanControl=root.gml_Script_s_check_human_control;
  if(typeof oldHumanControl==='function')
    root.gml_Script_s_check_human_control=function(p,other) {
      if(live(controller())&&active.humanKick&&p&&p.rbPuntRole&&
         p!==active.selected)return;
      return oldHumanControl.apply(this,arguments);
    };
  // Defense-rework runs a second AI route after the destination callback.
  var oldDefAim=root.gml_Script_s_aim_AI_defense;
  if(typeof oldDefAim==='function') {
    root.gml_Script_s_aim_AI_defense=function(p,other) {
      if(live(controller()) && p && p.rbPuntSide==='kick'){
        movement(p,active);return;
      }
      return oldDefAim.apply(this,arguments);
    };
    // Preserve the latest wrapper in GameMaker's cached numeric dispatch.
    var aimScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(aimScripts))
      for(var ai=0;ai<aimScripts.length;ai++)
        if(aimScripts[ai]===oldDefAim)
          aimScripts[ai]=root.gml_Script_s_aim_AI_defense;
  }
  // Extend the original GameMaker star renderer through the whole punt.
  // rbCpuRosterStar already makes a rostered CPU player's native star red
  // and persistent; user stars need a supplement while the ball is flying.
  function drawPuntStar(p,other) {
    if(!live(controller()) || !p || !p.rbPuntRole ||
       !root.draw_sprite_ext)return;
    var b=active.ball,stage=num(b&&b.gmlstate,-1);
    var cpu=!!p.rbPuntCpuMarker;
    var hasStar=!!(p.rbPuntRosterStar && p.gmlpmap &&
      p.gmlpmap!==-4);
    if(!cpu && !hasStar)return;
    var y=num(p.y,0)-num(p.gmlz,0);
    var alpha=(Math.sin(now()/200)+1)/2;
    if(cpu && active.phase==='presnap' && !hasStar &&
       root.gml_Script_s_spr_from_bt) {
      // Only unnamed CPU players need a presnap outline. No live trails.
      try {
        var spr=root.gml_Script_s_spr_from_bt(p,other,
          asset(0x01000024),p.gmlbody_type);
        if(spr!=null && spr!==-1)
          root.draw_sprite_ext(p,spr,num(p.image_index,0),
            p.x,y,num(p.image_xscale,2),num(p.image_yscale,2),
            0,255,alpha*0.65+0.25);
      } catch (_) {}
    }
    // Native draw handles every rostered CPU star, stationary ball stars,
    // and the caught human ballcarrier. Avoid duplicate icons there.
    var nativeStar=hasStar && (cpu || stage===0 || stage===2 ||
      (stage===5 && b.gmlholder===p.id));
    if(nativeStar)return;
    // Original game overhead star asset, red for CPU/yellow for user.
    // A missing CPU profile can still carry a red coverage-team marker;
    // missing user profiles never receive a fabricated star.
    root.draw_sprite_ext(p,asset(0x01000055),0,
      p.x,y-num(p.sprite_height,0)-6,
      num(p.image_xscale,2),num(p.image_yscale,2),0,
      cpu?255:65535,alpha);
  }
  var oldPlayerDraw=root.gml_Object_obj_player_Draw_0;
  if(typeof oldPlayerDraw==='function')
    root.gml_Object_obj_player_Draw_0=function(p,other) {
      drawPuntStar(p,other);
      // Native draws the stationary silhouette while the snap ball is
      // state 0. Mask only its draw state and restore immediately.
      var tx=active,b=tx&&tx.ball;
      if(tx&&p&&p.rbPuntRole&&tx.phase==='snap'&&
         live(controller())&&b&&num(b.gmlstate,-1)===0) {
        b.gmlstate=2;
        try {return oldPlayerDraw.apply(this,arguments);}
        finally {b.gmlstate=0;}
      }
      return oldPlayerDraw.apply(this,arguments);
    };
  // Reuse the kickoff rings, direction triangle, and native kicking power HUD.
  var oldControllerDraw=root.gml_Object_obj_controller_Draw_72;
  if(typeof oldControllerDraw==='function')
    root.gml_Object_obj_controller_Draw_72=function(inst,other) {
      var result=oldControllerDraw.apply(this,arguments),tx=active;
      if(!tx||!tx.humanKick||!live(controller())||!root.draw_sprite_ext ||
         (onlineHeadToHead() && !root.RBC27H2HGameplay.localPuntKicker))
        return result;
      tx.choices.forEach(function(p){
        if(!p||p.gmldead)return;
        var picked=p===tx.selected ||
          (tx.phase==='select'&&p===tx.preview);
        var color=picked&&root.make_color_rgb?
          root.make_color_rgb(255,75,75):
          root.global&&root.global.gmlc_routes_rb||16777215;
        root.draw_sprite_ext(p,asset(0x01000050),0,p.x,p.y,
          picked?3.05:2.75,picked?3.05:2.75,0,color,
          tx.phase==='select'?1:picked?0.78:0.23);
      });
      return result;
    };
  // Share the offline punt aim drawing with the remote kicking player.
  // This is the same triangle, arrow and native sprite in both modes.
  function drawPuntGuide(tx) {
      var b=tx.ball,p=tx.punter;
      if(!b||!p)return;
      // Unlike a kickoff, the snap ball begins on the line while the
      // punter is backfield; aim from the punter's feet.
      var x=num(p.x,tx.lineX),y=num(p.y,tx.hashY);
      var a=(tx.phase==='power'?tx.lockedDirection:tx.aimDirection)*
        Math.PI/180;
      var endX=p.x+tx.kickerDir*800;
      var upper=Math.atan2(tx.hashY-tx.aimWidth-p.y,endX-p.x);
      var lower=Math.atan2(tx.hashY+tx.aimWidth-p.y,endX-p.x);
      if(root.draw_triangle&&root.draw_set_colour&&root.make_color_rgb&&
         root.draw_set_alpha&&root.draw_line_width) {
        root.draw_set_colour(root.make_color_rgb(218,235,255));
        root.draw_set_alpha(0.21);
        root.draw_triangle(x,y,x+Math.cos(upper)*480,y+Math.sin(upper)*480,
          x+Math.cos(lower)*480,y+Math.sin(lower)*480,false);
        root.draw_set_alpha(0.45);
        root.draw_line_width(x,y,x+Math.cos(upper)*480,
          y+Math.sin(upper)*480,2);
        root.draw_line_width(x,y,x+Math.cos(lower)*480,
          y+Math.sin(lower)*480,2);
      }
      if(root.draw_line_width&&root.draw_set_colour&&root.draw_set_alpha) {
        root.draw_set_colour(16777215);root.draw_set_alpha(0.9);
        root.draw_line_width(x,y,x+Math.cos(a)*310,y+Math.sin(a)*310,4);
        if(root.draw_sprite_ext)
          root.draw_sprite_ext(b,asset(0x0100004d),0,
            x+Math.cos(a)*310,y+Math.sin(a)*310,0.93,0.93,-a*180/Math.PI,
            16777215,0.95);
        root.draw_set_alpha(1);
      }
  }
  var oldPuntMetaDraw=root.gml_Object_obj_metaball_Draw_0;
  if(typeof oldPuntMetaDraw==='function')
    root.gml_Object_obj_metaball_Draw_0=function(inst,other) {
      var tx=active,preKick=!!(tx&&live(controller())&&
        tx.phase!=='flight'&&tx.phase!=='return');
      var result;
      if(!preKick)result=oldPuntMetaDraw.apply(this,arguments);
      if(preKick&&tx.humanKick&&
         (tx.phase==='direction'||tx.phase==='power')&&
         (!onlineHeadToHead() || root.RBC27H2HGameplay.localPuntKicker))
        drawPuntGuide(tx);
      return result;
    };
  root.RBC27PuntGuide=function(ui) {
    if(!ui || !ui.punter || !football() ||
       (ui.phase!=='direction'&&ui.phase!=='power'))return;
    drawPuntGuide(Object.assign({ball:football()},ui));
  };
  var oldCpuAutoPunt=root.gml_Script_s_cpu_is_kicking_off;
  if(typeof oldCpuAutoPunt==='function') {
    root.gml_Script_s_cpu_is_kicking_off=function(inst,other) {
      if(active&&active.humanKick&&live(controller())&&
         active.phase==='power')return false;
      return oldCpuAutoPunt.apply(this,arguments);
    };
    if(root.JSON_game&&Array.isArray(root.JSON_game.Scripts))
      for(var ki=0;ki<root.JSON_game.Scripts.length;ki++)
        if(root.JSON_game.Scripts[ki]===oldCpuAutoPunt)
          root.JSON_game.Scripts[ki]=root.gml_Script_s_cpu_is_kicking_off;
  }
  // Bypass native kickoff-only ownership/goal-line logic for an untouched
  // punt at the sideline; the punt alarm awards the field spot, no penalty.
  var oldPuntBallPosition=root.gml_Script_s_check_ball_position;
  if(typeof oldPuntBallPosition==='function'){
    root.gml_Script_s_check_ball_position=function(b,other){
      var cont=controller(),tx=active;
      if(pendingPuntOob(cont,tx) && b===tx.ball)return;
      if(tx && live(cont) && tx.phase==='flight' && b===tx.ball &&
         num(b.gmlstate,0)===3 && !b.gmlis_dead &&
         (num(b.y,300)<132||num(b.y,300)>468)){
        b.gmlxdead=Math.round(num(b.x,tx.lineX));
        queuePuntOob(cont,tx);
        return;
      }
      return oldPuntBallPosition.apply(this,arguments);
    };
    var positionScripts=root.JSON_game&&root.JSON_game.Scripts;
    if(Array.isArray(positionScripts)){
      for(var pi=0;pi<positionScripts.length;pi++)
        if(positionScripts[pi]===oldPuntBallPosition)
          positionScripts[pi]=root.gml_Script_s_check_ball_position;
      positionScripts[1748]=root.gml_Script_s_check_ball_position;
    }
  }
  var oldBallStep=root.gml_Object_obj_ball_Step_0;
  if(typeof oldBallStep==='function')
    root.gml_Object_obj_ball_Step_0=function(b,other){
      if(live(controller()) && b===active.ball &&
         (['select','direction','power','presnap','snap','hold']
         .indexOf(active.phase)>=0))
        return;
      return oldBallStep.apply(this,arguments);
    };
  var oldTick=root.gml_Object_obj_controller_Step_0;
  if(typeof oldTick==='function')
    root.gml_Object_obj_controller_Step_0=function(inst,other) {
      // Alarm events normally run before Step. If this sideline punt is
      // still pending, complete it here before native live-play logic can
      // process another kickoff or resume the dead ball.
      var cont=controller();
      if(inst===cont && pendingPuntOob(cont,active)){
        spot(cont,other,active);
        return;
      }
      var result=oldTick.apply(this,arguments);
      if(active)tick();
      return result;
    };
  var oldAlarm=root.gml_Object_obj_controller_Alarm_0;
  if(typeof oldAlarm==='function')
    root.gml_Object_obj_controller_Alarm_0=function(inst,other) {
      if(live(controller()) && active.ball===football()) {
        spot(controller(),other,active);
        return;
      }
      return oldAlarm.apply(this,arguments);
    };

  // GameMaker caches both object event pointers and numeric script pointers
  // before GameMaker_Init; patch both in the same module as user kickoffs.
  var objects=root.JSON_game&&root.JSON_game.GMObjects;
  if(Array.isArray(objects))objects.forEach(function(obj){
    if(!obj)return;
    if(obj.pName==='obj_controller') {
      if(typeof root.gml_Object_obj_controller_Step_0==='function')
        obj.StepNormalEvent=root.gml_Object_obj_controller_Step_0;
      if(typeof root.gml_Object_obj_controller_Draw_72==='function')
        obj.DrawEventBegin=root.gml_Object_obj_controller_Draw_72;
      if(typeof root.gml_Object_obj_controller_Alarm_0==='function')
        obj.ObjAlarm0=root.gml_Object_obj_controller_Alarm_0;
    }
    if(obj.pName==='obj_metaball' &&
       typeof root.gml_Object_obj_metaball_Draw_0==='function')
      obj.DrawEvent=root.gml_Object_obj_metaball_Draw_0;
    if(obj.pName==='obj_ball' &&
       typeof root.gml_Object_obj_ball_Step_0==='function')
      obj.StepNormalEvent=root.gml_Object_obj_ball_Step_0;
    // Helmet-overlay.js subsequently wraps obj_player.DrawEvent;
    // keep our original-player draw wrapper underneath that overlay.
    if(obj.pName==='obj_player' &&
       typeof root.gml_Object_obj_player_Draw_0==='function')
      obj.DrawEvent=root.gml_Object_obj_player_Draw_0;
  });
  var scripts=root.JSON_game&&root.JSON_game.Scripts;
  if(Array.isArray(scripts)) {
    if(typeof root.gml_Script_s_get_destination==='function')
      scripts[1846]=root.gml_Script_s_get_destination;
    // The player's Step event calls human control through numeric script
    // index 1848. Updating the global function alone leaves that cached
    // dispatch pointing at the native handler, which lets the USER steer
    // the CPU receiving team after a manual punt.
    if(typeof root.gml_Script_s_check_human_control==='function')
      scripts[1848]=root.gml_Script_s_check_human_control;
  }

  root.__rbc27PuntReturn=true;
  root.RBC27PuntReturn={
    version:'1.8',
    debug:function() {
      return {active:!!active,phase:active&&active.phase,
        humanKick:!!(active&&active.humanKick),
        selectedRole:active&&active.selected&&active.selected.rbPuntRole,
        choices:active&&active.choices&&active.choices.map(
          function(p){return p.rbPuntRole;}),
        manualPower:active&&active.manualPower,
        aimDirection:active&&active.lockedDirection,
        userPunts:userPunts,
        kickingTeam:active&&active.kickingTeam,
        receivingTeam:active&&active.receivingTeam,
        punter:active&&active.punter&&active.punter.gmlpos_name2,
        returner:active&&active.returner&&active.returner.gmlpos_name2,
        power:active&&active.power,accuracy:active&&active.accuracy,
        lineX:active&&active.lineX,landingX:active&&active.landingX,
        backShieldDepth:active&&active.backShieldDepth,
        earlyBlockers:active&&active.peelers&&active.peelers.length,
        puntStars:active&&active.puntStarCount,
        returnStars:active&&active.returnStarCount,
        redCpuMarkers:active&&active.puntPlayers&&active.puntPlayers.filter(
          function(p){return !!p.rbPuntCpuMarker;}).length,
        userStarMarkers:active&&active.returnPlayers&&active.returnPlayers.filter(
          function(p){return !!p.rbPuntRosterStar;}).length,
        punts:punts,catches:catches,completed:completed};
    }
  };
  console.info('[RBC27 punt] live CPU punts and user returns enabled');
})(typeof window!=='undefined'?window:null);


/* RBC27 independent live/sim phases (saved alongside existing game options).
 * Extend the native RBC27 options menu without rewriting RetroBowl.js and
 * without changing existing dynasty save or kickoff return data.
 */
(function(root) {
  'use strict';
  if(!root || root.__rbc27PhaseToggles || !root.RBDefense)return;
  root.__rbc27PhaseToggles=true;
  // Never honor old saved rb_phase_kickoff values.
  var defaults={punt_return:true,punt:false,defense:true,offense:true};
  var keys=Object.keys(defaults);
  var MASTER=0x62;
  function firstMaster() {
    if(!root.GetWithArray||!root.YYASSET_REF)return null;
    try {
      var list=root.GetWithArray(root.YYASSET_REF(MASTER));
      if(Array.isArray(list))return list[0]||null;
      for(var id in list)if(Object.prototype.hasOwnProperty.call(list,id)&&
         list[id]&&list[id].gmlmap_options!=null)return list[id];
    }catch(_){}
    return null;
  }
  function setting(key) {
    if(!Object.prototype.hasOwnProperty.call(defaults,key))return false;
    // Online H/H is two human players regardless of either device's career
    // settings. These are transient effective values, not saved option writes.
    // No online kickoff controls: kickoffs are handled by native sim instead.
    if(root.RBC27H2HGameplay && root.RBC27H2HGameplay.active &&
       (key==='offense'||key==='defense'||key==='punt'||key==='punt_return'))
      return true;
    var m=firstMaster(),map=m&&m.gmlmap_options;
    if(map!==undefined&&map!==null&&map!==-1 &&
       root.ds_map_exists&&root.ds_map_find_value) {
      try {
        if(root.ds_map_exists(map,'rb_phase_'+key))
          return !!Number(root.ds_map_find_value(map,'rb_phase_'+key));
      }catch(_){}
    }
    return defaults[key];
  }
  root.rb_phase_enabled=setting;
  function setPhase(key,enable,other) {
    if(!Object.prototype.hasOwnProperty.call(defaults,key))return false;
    var m=firstMaster(),map=m&&m.gmlmap_options;
    if(map===undefined||map===null||map===-1||
       !root.ds_map_set)return false;
    try {
      root.ds_map_set(map,'rb_phase_'+key,enable?1:0);
      if(root.gml_Script_s_save_options)
        root.gml_Script_s_save_options(m,other);
      return true;
    }catch(e) {
      console.warn('[RBC27 phases] Unable to save '+key,e);
      return false;
    }
  }

  // Passing controls are a local saved preference, independent of phase toggles.
  function passingStyle() {
    var m=firstMaster(),map=m&&m.gmlmap_options;
    try {
      if(map!=null&&map!==-1&&root.ds_map_exists(map,'rb_passing_style'))
        return Number(root.ds_map_find_value(map,'rb_passing_style'))===1?'new':'original';
    }catch(_){}
    return 'original';
  }
  root.rb_passing_style=passingStyle;
  function togglePassingStyle(other) {
    var m=firstMaster(),map=m&&m.gmlmap_options;
    if(map==null||map===-1)return;
    try {
      root.ds_map_set(map,'rb_passing_style',passingStyle()==='new'?0:1);
      if(root.gml_Script_s_save_options)root.gml_Script_s_save_options(m,other);
    }catch(e){console.warn('[RBC27 passing] Unable to save preference',e);}
  }

  // Native menu page 2 is RBC27 Options; reuse normal stock text buttons.
  // Original page 1 button locations and callbacks are restored on exit.
  // Page 2: native buttons for Punt Return, Punt, Defense and User Offense.
  // The other column begins with Scorebug; all positions are in game pixels
  // (480-wide room). Keep labels right-aligned just LEFT of their buttons.
  var buttons=[
    {key:'punt_return',name:'PUNT RETURN',btn:100298,label:100307,x:138,y:67},
    {key:'punt',name:'PUNT',btn:100297,label:100308,x:138,y:101},
    {key:'defense',name:'DEFENSE',btn:100303,label:100312,x:138,y:135},
    {key:'offense',name:'USER OFFENSE',btn:100301,label:100310,x:138,y:169},
    {key:'passing',name:'PASSING',btn:100293,label:100309,x:138,y:203}
  ];
  var original=Object.create(null);
  function obj(id) {
    if(!root.yyInst)return null;
    try{return root.yyInst(null,null,id)||null;}catch(_){return null;}
  }
  function snapshot() {
    buttons.forEach(function(pair){
      [pair.btn,pair.label].forEach(function(id){
        var o=obj(id);
        if(!o)return;
        original[id]={x:o.x,y:o.y,visible:o.visible,active:o.gmlactive,
          text:o.gmltext,action:o.gmlonClickAction,
          drawBox:o.gmldraw_box,align:o.gmlhalign};
      });
    });
  }
  function restore() {
    buttons.forEach(function(pair){
      [pair.btn,pair.label].forEach(function(id){
        var o=obj(id),s=original[id];
        if(!o||!s)return;
        o.x=s.x;o.y=s.y;o.gmltext=s.text;
        o.gmlonClickAction=s.action;o.gmldraw_box=s.drawBox;
        o.gmlhalign=s.align;
      });
    });
  }
  function render() {
    if(root.rb_options_page!==1||!root.rb_options_ready)return;
    var score=obj(100305),scoreLabel=obj(100314);
    // Match native options layout: label sits before its button on each row.
    if(score){score.x=364;score.y=67;}
    if(scoreLabel){
      scoreLabel.x=356;scoreLabel.y=84;
      scoreLabel.gmldraw_box=false;scoreLabel.gmlhalign=2;
    }
    buttons.forEach(function(pair){
      var b=obj(pair.btn),l=obj(pair.label);
      if(!b||!l)return;
      b.visible=true;b.gmlactive=true;
      b.x=pair.x;b.y=pair.y;
      b.gmltext=pair.key==='passing'?(passingStyle()==='new'?'NEW':'ORIGINAL'):(setting(pair.key)?'ON':'OFF');
      if(!pair.action)pair.action=function(_inst,_other){
        if(pair.key==='passing')togglePassingStyle(_other);
        else setPhase(pair.key,!setting(pair.key),_other);
        render();
      };
      b.gmlonClickAction=pair.action;
      l.visible=true;l.gmlactive=true;
      l.x=pair.x-8;l.y=pair.y+17;
      l.gmldraw_box=false;l.gmlhalign=2;l.gmltext=pair.name;
    });
  }
  var oldApply=root.rb_options_apply_page;
  if(typeof oldApply==='function')
    root.rb_options_apply_page=function(){
      var result=oldApply.apply(this,arguments);
      render();
      return result;
    };
  var oldChange=root.rb_options_change;
  if(typeof oldChange==='function')
    root.rb_options_change=function(delta){
      var before=root.rb_options_page;
      var after=Math.max(0,Math.min(2,before+delta));
      if(before===0&&after!==0)snapshot();
      if(before===1&&after!==1)restore();
      return oldChange.apply(this,arguments);
    };
  // The GameMaker runner caches obj_options.StepNormalEvent. Keep the
  // native controls visible on page 2 after each original room Step.
  var oldOptionsStep=root.gml_Object_obj_options_Step_0;
  if(typeof oldOptionsStep==='function') {
    root.gml_Object_obj_options_Step_0=function(inst,other) {
      var result=oldOptionsStep.apply(this,arguments);
      render();
      return result;
    };
    if(root.JSON_game && Array.isArray(root.JSON_game.GMObjects))
      root.JSON_game.GMObjects.forEach(function(obj){
        if(obj && obj.pName==='obj_options')
          obj.StepNormalEvent=root.gml_Object_obj_options_Step_0;
      });
  }

  // USER OFFENSE OFF uses native commentary Quick Sim for all user drives,
  // including player stats, scoring and turnovers. Never mutate the global
  // quick sim option, so CPU possessions retain their own behavior.
  function autoSimHumanDrive(cont) {
    // Never turn a human-owned online possession into an offline Quick Sim
    // commentary cycle. The host's real native play is the only authority.
    if(root.RBC27H2HGameplay && root.RBC27H2HGameplay.active)return false;
    if(!cont || setting('offense'))return false;
    var human=Number(cont.gmlhuman_team),side=Number(cont.gmlpossession),
      down=Number(cont.gmldown);
    if((human!==0&&human!==1)||side!==human ||
       !((down>=1&&down<=4)||down===6))return false;
    var m=firstMaster();
    return !(m&&m.gmlgamepractice);
  }
  function rebindScript(original,replacement) {
    var scripts=root.JSON_game&&root.JSON_game.Scripts;
    if(!Array.isArray(scripts))return;
    for(var i=0;i<scripts.length;i++)
      if(scripts[i]===original)scripts[i]=replacement;
  }
  var forceSimKickoff=0;
  var originalSimmingAction=root.gml_Script_s_simming_action;
  if(typeof originalSimmingAction==='function') {
    root.gml_Script_s_simming_action=function(cont,other) {
      // Keep native kickoff-return simulation isolated to the kickoff call.
      if(forceSimKickoff>0)return true;
      // Replay-end turnover callbacks may leave replay_do true after the
      // controller has returned to commentary state 1. Only actual REPLAY
      // state 3 should prevent native simulation, not the stale flag.
      if(autoSimHumanDrive(cont) &&
         (Number(cont.gmlstate)===1 ||
          (Number(cont.gmlstate)===2 &&
           !(root.global&&root.global.gmlreplay_do))))return true;
      return originalSimmingAction.apply(this,arguments);
    };
    rebindScript(originalSimmingAction,root.gml_Script_s_simming_action);
  }

  // USER OFFENSE OFF must simulate kick returns too. Native s_kick_off
  // otherwise enables a live return through op_kickoffs/exh_op_kickoffs.
  // Leave all saved options untouched and scope the sim flag to this call.
  var originalKickOffForPhases=root.gml_Script_s_kick_off;
  if(typeof originalKickOffForPhases==='function') {
    root.gml_Script_s_kick_off=function(cont,other) {
      if(!cont||setting('offense'))
        return originalKickOffForPhases.apply(this,arguments);
      forceSimKickoff++;
      try {return originalKickOffForPhases.apply(this,arguments);}
      finally {forceSimKickoff--;}
    };
    rebindScript(originalKickOffForPhases,root.gml_Script_s_kick_off);
  }

  // Live kickoff returns and interceptions can end a replay by calling
  // s_set_up_play DIRECTLY. That function spawns 22 players and a live ball,
  // bypassing the commentary's sim check entirely. Redirect the handoff
  // before spawning anything; keep the existing team and exact field spot.
  var originalSetUpPlay=root.gml_Script_s_set_up_play;
  if(typeof originalSetUpPlay==='function') {
    root.gml_Script_s_set_up_play=function(cont,other,force) {
      if(!autoSimHumanDrive(cont) ||
         (Number(cont.gmlstate)!==1&&Number(cont.gmlstate)!==2))
        return originalSetUpPlay.apply(this,arguments);
      if(typeof root.gml_Script_s_destroy_match_objects==='function')
        root.gml_Script_s_destroy_match_objects(cont,other);
      defense.waitingForSelection=false;
      defense.liveSnap=false;
      defense.players=[];
      defense.selected=null;
      // Stage 2 = possession commentary; stage 16 = simulated two-point try.
      // Preserve down, yardage, possession, score and replay result.
      if(Number(cont.gmldown)===1)cont.gmlphase=0;
      cont.gmlstate=1;
      cont.gmlcomm_stage=Number(cont.gmldown)===6?16:2;
      cont.gmlcomm_proceed=true;
      cont.gmltap_msg='';
      cont.gmlkicking=0;
      if(cont.alarm&&cont.alarm.length)cont.alarm[0]=0;
      if(root.global)root.global.gmlreplay_do=false;
      return;
    };
    rebindScript(originalSetUpPlay,root.gml_Script_s_set_up_play);
  }

  // An intercepted pass can finish through action_result rather than the
  // next set_up_play. Clear the now-stale replay flag only AFTER replay ends.
  var originalEndReplay=root.gml_Script_s_end_replay;
  if(typeof originalEndReplay==='function') {
    root.gml_Script_s_end_replay=function(cont,other) {
      var result=originalEndReplay.apply(this,arguments);
      if(autoSimHumanDrive(cont) && Number(cont.gmlstate)===1 &&
         root.global)root.global.gmlreplay_do=false;
      return result;
    };
    rebindScript(originalEndReplay,root.gml_Script_s_end_replay);
  }

  // Don't merely disable input on CPU offense: use the stock simulated
  // commentary/drive logic by making the opponent ineligible for live defense.
  var defense=root.RBDefense;
  // Keep CPU opponent identification intact even when live defense is
  // disabled: it is also needed to suppress human FG/punt decision dialogs.
  // Only LIVE eligibility changes; native commentary handles simulated plays.
  var oldEligible=defense.eligible;
  if(typeof oldEligible==='function')
    defense.eligible=function(cont) {
      if(!setting('defense'))return false;
      if(cont&&Number(cont.gmldown)===6&&cont.rbCpuTwoPointLive)
        return this.opponent(cont);
      return oldEligible.apply(this,arguments);
    };
  var previousFourth=defense.decideFourth;
  if(typeof previousFourth==='function')
    defense.decideFourth=function(cont,other) {
      var result=previousFourth.apply(this,arguments);
      if(!setting('defense') && cont &&
         Number(cont.gmldown)===4 && cont.gmlgoforit===true &&
         this.opponent(cont)) {
        // The CPU can still choose to go for it, but resolve that choice
        // through the engine's simulated stage-4 drive.
        cont.gmlcomm_stage=4;cont.gmlstate=1;
        cont.gmlcomm_proceed=true;
        this.waitingForSelection=false;this.liveSnap=false;
        this.players=[];this.selected=null;
        return false;
      }
      return result;
    };

  // A live CPU try is one untimed down, independent of the ordinary drive
  // down counter. Preserve its identity through replay/turnover callbacks.
  function beginCpuTwoPoint(cont) {
    cont.rbCpuTwoPointLive=true;
    cont.gmldown=6;
    cont.gmlkicking=0;
    cont.gmlstate=2;
    cont.gmlcomm_proceed=false;
    if(cont.alarm&&cont.alarm.length)cont.alarm[0]=0;
    if(root.global)root.global.gmlreplay_do=false;
    defense.liveSnap=false;
    defense.waitingForSelection=false;
    defense.validatedGoalLine=false;
  }

  // Stock update_commentary stage 16 simulates the CPU two-point try (stage
  // 15 sets the announcement). Redirect only CPU tries with defense enabled.
  var oldCommentary=root.gml_Script_s_update_commentary;
  if(typeof oldCommentary==='function')
    root.gml_Script_s_update_commentary=function(cont,other) {
      if(cont&&Number(cont.gmlcomm_stage)===16&&
         Number(cont.gmlpossession)!==Number(cont.gmlhuman_team) &&
         setting('defense') && defense.opponent(cont) &&
         !cont.rbCpuTwoPointLive && Number(cont.gmlstate)===1) {
        beginCpuTwoPoint(cont);
        // Mirror the native human two-point commentary preamble, without
        // allowing the CPU's random conversion result to run first.
        cont.gmllast_stage=cont.gmlcomm_stage;
        cont.gmltap_msg='';
        if(cont.alarm && cont.alarm.length>1)cont.alarm[1]=100;
        if(typeof defense.debug==='function')
          defense.debug('CPU two-point attempt: live user defense');
        return;
      }
      return oldCommentary.apply(this,arguments);
    };
  // College overtime has a separate CPU touchdown handler which previously
  // auto-awarded the conversion. From round 2 onward the CPU attempts two:
  // hand that snap to live defense instead of rolling a random conversion.
  // The stock down-6 action_result still awards exactly 2 on success and
  // advances the native overtime coordinator on either result.
  var oldCpuOtConversion=defense.finishCpuOvertimeConversion;
  if(typeof oldCpuOtConversion==='function')
    defense.finishCpuOvertimeConversion=function(cont,other) {
      if(setting('defense')&&cont&&cont.gmlcollege_overtime &&
         Number(cont.gmlcollege_overtime_round)>=2&&this.opponent(cont)) {
        if(cont.rbOtCpuTdHandled)return true;
        cont.rbOtCpuTdHandled=true;
        beginCpuTwoPoint(cont);
        return true;
      }
      return oldCpuOtConversion.apply(this,arguments);
    };

  // Normal alarm/replay handling can change down 6 to 7 (incomplete,
  // tackle) or 1 (touchback/first down), and replay result 0 then attempts
  // to set up another scrimmage play. A try must end instead.
  // Native ACTION_RESULT 4 is a missed try at down 6; 1 is a successful
  // try and 2 is a defensive return. Never add or synthesize points here.
  function normalizeTryResult(action) {
    return Number(action)===1?1:Number(action)===2?2:4;
  }
  var oldTryReplay=root.gml_Script_s_start_replay;
  if(typeof oldTryReplay==='function') {
    root.gml_Script_s_start_replay=function(cont,other,action) {
      if(!cont||!cont.rbCpuTwoPointLive)
        return oldTryReplay.apply(this,arguments);
      cont.gmldown=6;
      cont.gmlkicking=0;
      return oldTryReplay.call(this,cont,other,normalizeTryResult(action));
    };
    rebindScript(oldTryReplay,root.gml_Script_s_start_replay);
  }
  // Resolve even if native code already changed the down before dispatch.
  // Retain the latch if native rejects a false touchdown and starts a replay;
  // clear only after the actual scoring/failed-try transition completes.
  var oldAction=root.gml_Script_s_action_result;
  if(typeof oldAction==='function')
    root.gml_Script_s_action_result=function(cont,other,action){
      if(!cont||!cont.rbCpuTwoPointLive)
        return oldAction.apply(this,arguments);
      cont.gmldown=6;
      cont.gmlkicking=0;
      var result=oldAction.call(this,cont,other,normalizeTryResult(action));
      if(Number(cont.gmlstate)===1) {
        cont.rbCpuTwoPointLive=false;
        if(cont.alarm&&cont.alarm.length)cont.alarm[0]=0;
        if(root.global)root.global.gmlreplay_do=false;
        defense.liveSnap=false;
        defense.waitingForSelection=false;
        defense.validatedGoalLine=false;
      }
      return result;
    };
  // Compiled GameMaker scripts may retain numeric function references.
  var scripts=root.JSON_game&&root.JSON_game.Scripts;
  if(Array.isArray(scripts))[
    [oldCommentary,root.gml_Script_s_update_commentary],
    [oldAction,root.gml_Script_s_action_result]
  ].forEach(function(pair){
    if(typeof pair[0]!=='function'||typeof pair[1]!=='function')return;
    for(var i=0;i<scripts.length;i++)if(scripts[i]===pair[0])scripts[i]=pair[1];
  });

  root.RBC27Phases={
    enabled:setting,
    set:setPhase,
    debug:function(){
      return {punt_return:setting('punt_return'),punt:setting('punt'),
        kickoff:setting('kickoff'),defense:setting('defense'),
        offense:setting('offense'),
        optionsPage:root.rb_options_page,optionsReady:root.rb_options_ready};
    }
  };
  console.info('[RBC27 phases] independent phase simulation switches installed');
})(typeof window!=='undefined'?window:null);

/* RBC27 Exhibition: reactivate native pause/quit and enable saved live
 * defense in human-versus-CPU exhibitions only. Leave dynasty and H/H intact.
 * Loaded after the existing game hooks, before GameMaker_Init.
 */
(function(root) {
  'use strict';
  if (!root || root.__rbc27ExhibitionControls || !root.RBDefense) return;
  root.__rbc27ExhibitionControls = true;
  function exhibition() {
    return !!(root.global && root.global.gmlexhibition);
  }
  function master() {
    if (!root.GetWithArray || !root.YYASSET_REF) return null;
    try {
      var all = root.GetWithArray(root.YYASSET_REF(0x00000062));
      return all && all[0] || null;
    } catch (_) { return null; }
  }
  function singleHuman() {
    var m = master(), side = m && Number(m.gmlplayerteamindex);
    return side === 0 || side === 1;
  }
  // The original opponent helper rejects all exhibition matches.
  // In one-human exhibition only, the opposite possession is the CPU.
  var oldOpponent = root.RBDefense.opponent;
  if (typeof oldOpponent === 'function') {
    root.RBDefense.opponent = function(cont) {
      if (!exhibition()) return oldOpponent.apply(this, arguments);
      if (!this.enabled || !singleHuman() || !cont) return false;
      var possession = Number(cont.gmlpossession);
      var human = Number(master().gmlplayerteamindex);
      return Number.isFinite(possession) && (possession === 0 || possession === 1) &&
        possession !== human;
    };
  }
  // The browser flag blocks native pause altogether. Bypass just this
  // restriction for exhibition while preserving native gameplay/modal guards.
  var oldPauseAvailable = root.gml_Script_s_pause_is_available;
  if (typeof oldPauseAvailable === 'function') {
    root.gml_Script_s_pause_is_available = function(inst, other) {
      if (!exhibition() || !root.global.gmlbrowser)
        return oldPauseAvailable.apply(this, arguments);
      var browser = root.global.gmlbrowser;
      try {
        root.global.gmlbrowser = false;
        return oldPauseAvailable.apply(this, arguments);
      } finally {
        root.global.gmlbrowser = browser;
      }
    };
  }
  console.info('[RBC27 exhibition] native pause/quit and single-human defense enabled');
})(typeof window !== 'undefined' ? window : null);

/* The native CPU power-bar stage checks rounded equality with a random
 * target. Some kicker increments skip that rounded value on every cycle.
 * Honor a target crossing too, without touching punts or field goals.
 */
(function(root) {
  'use strict';
  if(!root || root.__rbc27KickoffPowerGuard)return;
  var originalUpdate=root.gml_Script_s_update_ball_fieldgoal;
  if(typeof originalUpdate!=='function')return;
  var recovered=0;
  function controller() {
    if(!root.GetWithArray||!root.YYASSET_REF)return null;
    try {
      var arr=root.GetWithArray(root.YYASSET_REF(0x69));
      if(Array.isArray(arr))return arr[0]||null;
      if(arr&&typeof arr==='object')
        for(var k in arr)if(Object.prototype.hasOwnProperty.call(arr,k))return arr[k];
    }catch(_){}
    return null;
  }
  root.gml_Script_s_update_ball_fieldgoal=function(ball,other) {
    var cont=controller();
    var nativeKickoff=!!(cont&&ball&&!cont.rbLivePunt&&
      Number(cont.gmlstate)===2&&Number(cont.gmldown)===99&&
      Number(cont.gmlkicking)===3&&Number(ball.gmlstate)===0);
    if(!nativeKickoff)return originalUpdate.apply(this,arguments);
    var target=Number(ball.gmlcpu_kickpow);
    if(!Number.isFinite(target)||target<20||target>55) {
      target=48;
      ball.gmlcpu_kickpow=target;
    }
    var previousPower=Number(ball.gmlkickpow);
    var result=originalUpdate.apply(this,arguments);
    var currentPower=Number(ball.gmlkickpow);
    if(Number(ball.gmlstate)===0&&Number.isFinite(previousPower)&&
       Number.isFinite(currentPower)&&currentPower>previousPower&&
       previousPower<=target&&currentPower>=target) {
      ball.gmlstate=1;recovered++;
      console.info('[RBC27 kickoff] CPU power-bar target overshoot recovered');
    }
    return result;
  };
  var scripts=root.JSON_game&&root.JSON_game.Scripts;
  if(Array.isArray(scripts))
    for(var i=0;i<scripts.length;i++)
      if(scripts[i]===originalUpdate)
        scripts[i]=root.gml_Script_s_update_ball_fieldgoal;
  root.__rbc27KickoffPowerGuard=true;
  root.RBC27KickoffPowerGuard={debug:function(){return {recovered:recovered};}};
  console.info('[RBC27 kickoff] Native CPU kick release guard installed');
})(typeof window!=='undefined'?window:null);
