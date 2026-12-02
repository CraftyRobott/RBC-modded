/* RBC27 2026 balance: common difficulty rules and live-play attribute layers.
 * Adjusts only active gameplay and pregame display, never roster generation.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27Balance2026 || !root.RBDefense ||
      !root.RBGameplayRatings) return;
  root.__rbc27Balance2026 = true;
  var defense = root.RBDefense, ratings = root.RBGameplayRatings;
  var replacements = [];
  function replace(name, make) {
    var previous = root[name];
    if (typeof previous !== 'function') return;
    var next = make(previous);
    root[name] = next;
    replacements.push([previous, next]);
  }
  function clamp(x, low, high) {
    return Math.max(low, Math.min(high, Number(x) || 0));
  }
  function master() {
    try {
      var a = root.GetWithArray(root.YYASSET_REF(0x00000062));
      return a && a[0];
    } catch (_) { return null; }
  }
  function controller() {
    try {
      var a = root.GetWithArray(root.YYASSET_REF(0x00000069));
      return a && a[0];
    } catch (_) { return null; }
  }
  function ball() {
    // gmlmaster_ball is usually an instance HANDLE, not the ball instance.
    // Resolve it before examining gmlstate, otherwise the live catch modifiers
    // silently skip every pass on builds that expose numeric GameMaker IDs.
    var handle = root.global && root.global.gmlmaster_ball;
    if (handle && typeof handle === 'object' &&
        handle.gmlstate !== undefined) return handle;
    try {
      var found = root.GetWithArray(handle);
      if (found && found[0] && found[0].gmlstate !== undefined)
        return found[0];
    } catch (_) {}
    try { return defense.ball ? defense.ball() : null; } catch (_) { return null; }
  }
  function playerIsCPU(p, c) { return ratings.playerIsCPU(p, c || controller()); }
  function difficulty() {
    var m = master();
    if (!m) return 2;
    var n = Number(m.gmlop_difficulty);
    if (![1, 2, 3, 4].includes(n)) {
      m.gmlop_difficulty = 2; // Old Dynamic saves migrate to Medium.
      return 2;
    }
    return n;
  }
  function runPlay(c, b) {
    return !!(c && (c.gmlrunning_play || b && Number(b.gmlstate) === 19));
  }
  function noNativeDifficulty() {
    // The old CPU scaling added independent speed, skill and resistance
    // boosts on top of per-player attributes. The ratings module owns these
    // once now; native match controllers retain their existing save values.
    defense.difficultyLevel = function () { return difficulty(); };
    defense.difficultyFactors = function () {
      return {level:difficulty(), acceleration:1, speed:1,
        strength:1, breakTackle:1};
    };
    defense.cpuSkillOffset = function () { return 0; };
    defense.scaledCpuSkill = function (value, c) {
      return difficulty()===4 ? 10 : clamp(value,1,10);
    };
    defense.applyOffenseBalance = function () {};
    defense.applyDefenderBalance = function () {};
    defense.capCpuDefenderVelocity = function () {};
  }
  noNativeDifficulty();

  // Defensive line speed is reduced in gameplay-ratings at spawn. Keep
  // pursuit assists from bypassing the current 60%-of-baseline ceiling.
  // This applies to either team; other defensive positions remain unchanged.
  function capDefensiveLineVelocity(p) {
    if (!p || p.gmloffense || Number(p.gmlposition) !== 6) return;
    var cap = Number(p.rbOffenseSpeedCap);
    if (!Number.isFinite(cap) || cap <= 0) return;
    var vx = Number(p.hspeed) || 0, vy = Number(p.vspeed) || 0;
    var speed = Math.hypot(vx, vy);
    if (speed > cap) {
      p.hspeed = vx * cap / speed;
      p.vspeed = vy * cap / speed;
    }
  }
  // Keep legacy CPU movement boosts disabled, but retain this DL-only cap
  // wherever the native game calls the defender velocity hook.
  defense.capCpuDefenderVelocity = function (p) {
    capDefensiveLineVelocity(p);
  };
  var pursuit = root.RBDefenseRework &&
    root.RBDefenseRework.applyPursuitVelocity;
  if (typeof pursuit === 'function') {
    root.RBDefenseRework.applyPursuitVelocity = function (p) {
      var result = pursuit.apply(this, arguments);
      capDefensiveLineVelocity(p);
      return result;
    };
  }

  // Dynamic is no longer a selectable difficulty in either settings screen.
  // Cycle Easy -> Medium -> Hard -> Extreme -> Easy.
  replace('gml_Script_btn_click_OptionsDifficulty', function () {
    return function (inst, other) {
      var m=master();
      if (!m) return;
      m.gmlop_difficulty = difficulty()%4 + 1;
      if (typeof root.gml_Script_s_update_options === 'function')
        root.gml_Script_s_update_options(inst, other);
    };
  });
  replace('gml_Script_s_college_details_difficulty_btn_action', function () {
    return function (inst, other) {
      var m=master();
      if (!m) return;
      m.gmlop_difficulty = difficulty()%4 + 1;
      if (inst && inst.gmlcol != null &&
          typeof root.yyInst === 'function') {
        try {
          var label=root.yyInst(inst,other,inst.gmlcol);
          if (label) label.gmltext =
            root.gml_Script_s_get_college_details_difficulty_label_text(inst,other);
        } catch (_) {}
      }
    };
  });
  replace('gml_Script_s_get_difficulty_str', function (previous) {
    return function (inst, other, requested) {
      if (requested === 0 || requested == null ||
          inst && requested === inst.undefined) requested = difficulty();
      return previous.call(this, inst, other, requested);
    };
  });
  // The previous interconference and FBS-FCS fixed +/- star offsets
  // were applied by the match-card converter before player skills loaded.
  // Divisional mismatches are handled on live stats instead.
  replace('rb_college_match_offset', function () {
    return function () { return 0; };
  });
  replace('rb_college_match_rating', function () {
    return function (inst,other,base) { return clamp(base,1,10); };
  });
  // Keep the FCS career profile on its actual roster rating instead of the
  // legacy 0.5-1.5-star cap when playing FBS. Extreme preview stays 5 stars.
  ['offense','defense'].forEach(function (side) {
    replace('gml_Script_s_get_team_'+side, function (previous) {
      return function (inst, other, team, extra) {
        var m=master(), c=controller();
        if (!team) return previous.apply(this,arguments);
        if (m && difficulty()===4 && Array.isArray(m.gmlteam)) {
          // Only the actual current opponent, never unrelated league teams,
          // receives the pregame Extreme five-star display.
          var userSide=Number(m.gmlplayerteamindex)===1?1:0;
          var opponent=m.gmlteam[1-userSide];
          if (opponent && (team===opponent ||
              typeof root.ds_map_find_value==='function' &&
              Number(root.ds_map_find_value(team,'uid'))===
              Number(root.ds_map_find_value(opponent,'uid')))) return 10;
        }
        var tier=0;
        try { tier=Number(root.gml_Script_s_get_subdivision(inst,other,team)); }
        catch (_) {}
        if (tier===2 && typeof root.ds_map_find_value==='function') {
          var raw=Number(root.ds_map_find_value(team,side));
          if (Number.isFinite(raw) && raw>0) return clamp(raw,1,10);
        }
        return previous.apply(this,arguments);
      };
    });
  });

  // Per-pass accuracy: one common 8% reduction to the CPU read and the
  // actual pass release skill. No pass strength change is made here.
  if (typeof defense.passAccuracyTarget==='function') {
    var accuracy=defense.passAccuracyTarget;
    defense.passAccuracyTarget=function () {
      return clamp(accuracy.apply(this,arguments)*0.92,0.01,0.99);
    };
  }
  replace('gml_Script_s_throw_ball', function (previous) {
    return function (b,other) {
      var qb=null, held=b && b.gmlholder;
      try {
        var a=root.GetWithArray(held);
        qb=a&&a[0];
      } catch (_) {}
      if (!qb || Number(qb.gmlposition)!==1)
        return previous.apply(this,arguments);
      // Capture the mode before the native launch clears it. A lob has 75%
      // of normal manual placement accuracy (0.92 * 0.75 = 0.69).
      var lob=!!b.rbLobMode && Number(b.gmlstate)===2;
      var nativeSkill=Number(qb.gmlskill), result;
      if (Number.isFinite(nativeSkill)) qb.gmlskill=nativeSkill*0.92*(lob?0.75:1);
      try { result=previous.apply(this,arguments); }
      finally {
        if (Number.isFinite(nativeSkill)) qb.gmlskill=nativeSkill;
      }
      // Reset tipped-ball tracking for the new pass, not each defender check.
      if (b && Number(b.gmlstate)===3) {
        b.rbRbc27DeflectionCount=0;
        b.rbRbc27TipSequence=(Number(b.rbRbc27TipSequence)||0)+1;
      }
      // The native manual pass already chooses a fixed drag direction before
      // throw_ball, so reducing skill here alone would not change accuracy.
      // Normal passes retain their 8% error chance. Lob accuracy is a
      // relative 25% reduction, so the error chance rises to 31%.
      // A remote human's lob is also manual even if roster ownership
      // classifies their QB as CPU on the authoritative host.
      // CPU passes still use the 0.92 passAccuracyTarget multiplier.
      if ((lob || !playerIsCPU(qb,controller())) && b &&
          Number(b.gmlstate)===3 && Number.isFinite(Number(b.gmldirec)) &&
          Math.random()<(lob?0.31:0.08))
        b.gmldirec=Number(b.gmldirec)+
          (Math.random()<0.5?-1:1)*(1.2+Math.random()*1.6);
      return result;
    };
  });

  // Catch balancing applies to the real airborne football, not the engine's
  // instance handle. CPU defenders retain the existing 15% reduction;
  // human-team defenders are cut to 55% of their previous interception reach.
  // CPU offensive receivers gain roughly 25% relative catching reach.
  // Saved skill bars, kickoffs, fumbles and user receiving are untouched.
  replace('gml_Script_s_check_ball_collision', function (previous) {
    return function (p, other) {
      var c=controller(), b=ball();
      if (!p || !c || !b || Number(b.gmlstate)!==3 || b.gmlis_dead ||
          Number(c.gmlkicking)!==0 || Number(c.gmldown)>4)
        return previous.apply(this,arguments);
      // At most two distinct airborne deflections can be contested by the
      // defense; additional defender touches cannot create pinball picks.
      if (!p.gmloffense && Number(b.rbRbc27DeflectionCount)>=2) return false;
      var original=Number(p.gmlballdist), factor=1;
      if (p.gmloffense) {
        if (playerIsCPU(p,c) && [2,3,4].indexOf(Number(p.gmlposition))>=0)
          factor=1/1.25;
      } else {
        factor=playerIsCPU(p,c)?1/0.85:1/(0.85*0.55);
      }
      var beforeDir=Number(b.gmldirec), beforeZ=Number(b.gmlzvel),
          beforeSpeed=Number(b.gmlvelocity), beforeTouch=b.gmllast_touched_by,
          beforeDrop=Number(b.gmldropped_time);
      if(Number.isFinite(original))p.gmlballdist=original*factor;
      var result;
      try { result=previous.apply(this,arguments); }
      finally { if(Number.isFinite(original))p.gmlballdist=original; }
      // Only treat an actual change to the airborne ball's trajectory or
      // touch attribution DURING collision as a tip. Merely checking a
      // nearby player each frame must never exhaust the tip budget.
      if(Number(b.gmlstate)===3 && !b.gmlis_dead) {
        var dir=Number(b.gmldirec),z=Number(b.gmlzvel),
            speed=Number(b.gmlvelocity);
        // Native check_tipped() calls drop_ball(), which updates dropped_time
        // before the ball resumes flight; this is the most reliable marker.
        var dropped=Number(b.gmldropped_time);
        var tipped=(Number.isFinite(dropped) && dropped!==beforeDrop) ||
          (beforeTouch!==b.gmllast_touched_by &&
             b.gmllast_touched_by!==undefined &&
             b.gmllast_touched_by!==null && b.gmllast_touched_by!==-4) ||
          (Number.isFinite(beforeDir)&&Number.isFinite(dir)&&
            Math.abs(((dir-beforeDir+540)%360)-180)>2) ||
          (Number.isFinite(beforeZ)&&Number.isFinite(z)&&
            Math.abs(z-beforeZ)>0.18) ||
          (Number.isFinite(beforeSpeed)&&Number.isFinite(speed)&&
            Math.abs(speed-beforeSpeed)>0.25);
        if(tipped) {
          b.rbRbc27DeflectionCount=(Number(b.rbRbc27DeflectionCount)||0)+1;
          if(b.rbRbc27DeflectionCount>=2) {
            // Kill the second ricochet's hang time so the ball falls rather
            // than floating through a crowd for another easy interception.
            if(Number.isFinite(z))b.gmlzvel=Math.min(z,-0.35);
            if(Number.isFinite(speed))b.gmlvelocity=speed*0.72;
          }
        }
      }
      return result;
    };
  });

  // During every native tackle/contact check, OL gets the play-specific
  // run/pass multiplier on contact strength AND resistance, not just one.
  function updateLineBlocker(p,c,b) {
    if (!p || !p.gmloffense || Number(p.gmlposition)!==5) return 1;
    if (!Number.isFinite(Number(p.rbOLBaseStrength))) {
      p.rbOLBaseStrength=Number(p.gmlstrength) || 0;
      p.rbOLBaseTackleLimit=Number(p.gmlmy_tackle_limit) || 0;
    }
    // Reduce pass protection more than run blocking to restore DL pressure.
    var factor=runPlay(c,b)?1.20:0.80;
    p.rbOLBlockMultiplier=factor;
    p.gmlstrength=p.rbOLBaseStrength*factor;
    p.gmlmy_tackle_limit=p.rbOLBaseTackleLimit*factor;
    return factor;
  }
  replace('gml_Script_s_check_tackling', function (previous) {
    return function (p,other) {
      if (p && Number(p.gmlposition)===5 && p.gmloffense)
        updateLineBlocker(p,controller(),ball());
      // Blocking contact can be credited as a tackle on EITHER side.
      // Preserve native knockdowns, but only keep tackle stats for contact
      // with the actual ball carrier (including sacks and return tackles).
      var live=ball(), map=p&&p.gmlpmap;
      var watch=!!(p&&map!=null&&map!==-4&&
        typeof root.ds_map_find_value==='function'&&typeof root.ds_map_set==='function');
      var old=watch?Number(root.ds_map_find_value(map,'stat_tackles'))||0:0;
      var done=watch?p.gmldone_tackle:null;
      var holder=live&&live.gmlholder, target=p&&p.gmltackling;
      function id(value) {
        return value&&typeof value==='object'&&value.id!=null?value.id:value;
      }
      var holderId=id(holder);
      var result=previous.apply(this,arguments);
      if(watch&&Number(root.ds_map_find_value(map,'stat_tackles'))>old) {
        var actualCarrier=holderId!=null&&holderId!==-4&&holderId!==0&&
          holderId!==id(p)&&
          (id(target)==holderId || id(p.gmltackling)==holderId);
        if(actualCarrier&&p.gmloffense) {
          // Keep the existing offensive-player interception-return guard.
          var carrier=typeof holder==='object'?holder:null;
          if(!carrier) {
            try { var holders=root.GetWithArray(holder); carrier=holders&&holders[0]; }
            catch (_) {}
          }
          actualCarrier=!!(carrier&&!carrier.gmloffense);
        }
        if(!actualCarrier) {
          root.ds_map_set(map,'stat_tackles',old);
          p.gmldone_tackle=done;
        }
      }
      return result;
    };
  });
  replace('gml_Script_s_aim_AI_offense', function (previous) {
    return function (p,other) {
      var result=previous.apply(this,arguments);
      if (p && p.gmloffense && Number(p.gmlposition)===5) {
        var multiplier=updateLineBlocker(p,controller(),ball());
        var force=Number(p.gmljforce);
        if (Number.isFinite(force)) {
          // Some AI ticks preserve last tick's jforce. Rescale its raw
          // value, rather than compounding this bonus every frame.
          var raw=force===Number(p.rbOLLastScaledForce) &&
            Number.isFinite(Number(p.rbOLLastRawForce)) ?
            Number(p.rbOLLastRawForce) : force;
          p.rbOLLastRawForce=raw;
          p.gmljforce=clamp(raw*multiplier,0,1.5);
          p.rbOLLastScaledForce=p.gmljforce;
        }
      }
      return result;
    };
  });
  if (typeof defense.tackleStrengthBonus==='function') {
    var tackleBonus=defense.tackleStrengthBonus;
    defense.tackleStrengthBonus=function (attacker,target,b,c) {
      var value=Number(tackleBonus.apply(this,arguments)) || 1;
      if (attacker && attacker.gmloffense &&
          Number(attacker.gmlposition)===5 && target && !target.gmloffense)
        value*=runPlay(c||controller(),b||ball())?1.20:0.80;
      if (attacker && !attacker.gmloffense &&
          Number(attacker.gmlposition)===7 && target && target.gmloffense)
        value*=1.25;
      return value;
    };
  }
  // RB break-tackle charge generation is distinct from tackle-resistance.
  // Existing once-per-spawn CPU stiff-arm randomization remains capped.
  if (typeof defense.limitCpuStiffArms==='function') {
    var originalStiffArms=defense.limitCpuStiffArms;
    defense.limitCpuStiffArms=function(p,role,rating) {
      var result=originalStiffArms.apply(this,arguments);
      if (role==='runner' && p && Number(p.gmlstiff_arm)===0 &&
          Math.random()<0.016) p.gmlstiff_arm=1;
      return result;
    };
  }

  // Only the opponent receives Extreme's runtime 10/10 plus a +28%
  // difficulty multiplier (Hard now +25%). Show the opponent as five stars in the
  // actual pregame uniform-selection comparison without rewriting team maps.
  var objs=root.JSON_game && root.JSON_game.GMObjects;
  if (Array.isArray(objs)) {
    var prematch=objs.find(function (o) { return o&&o.pName==='obj_prematch'; });
    if (prematch && typeof prematch.DrawGUI==='function') {
      var draw=prematch.DrawGUI;
      prematch.DrawGUI=function (inst,other) {
        var m=master();
        if (!inst || !m || difficulty()!==4 ||
            !Array.isArray(inst.gmloffense) ||
            !Array.isArray(inst.gmldefense))
          return draw.apply(this,arguments);
        var user=Number(m.gmlplayerteamindex);
        var otherSide=user===0?1:0;
        var oldOff=inst.gmloffense[otherSide],oldDef=inst.gmldefense[otherSide];
        inst.gmloffense[otherSide]=10;
        inst.gmldefense[otherSide]=10;
        try { return draw.apply(this,arguments); }
        finally {
          inst.gmloffense[otherSide]=oldOff;
          inst.gmldefense[otherSide]=oldDef;
        }
      };
    }
  }
  // GameMaker dispatches many compiled native functions through numeric
  // script slots; map them to the same wrappers used by direct calls.
  var scripts=root.JSON_game && root.JSON_game.Scripts;
  if (Array.isArray(scripts)) {
    replacements.forEach(function (pair) {
      for(var i=0;i<scripts.length;i++)
        if(scripts[i]===pair[0]) scripts[i]=pair[1];
    });
    var skillSetter=root.gml_Script_s_set_skills_and_skin;
    if (typeof skillSetter==='function') {
      for(var i=0;i<scripts.length;i++) {
        var f=scripts[i];
        if(f && f!==skillSetter && f.name==='gml_Script_s_set_skills_and_skin')
          scripts[i]=skillSetter;
      }
    }
  }
  root.RBC27GameplayBalance = {
    mode:difficulty,
    difficultyMultiplier:function () {
      var d=difficulty();return d===1?0.75:d===3?1.25:d===4?1.28:1;
    },
    divisionMultiplier:ratings.interdivisionMultiplier,
    updateLineBlocker:updateLineBlocker
  };
  console.info('[RBC27] Uniform difficulty and gameplay balance 2026 active.');
})(typeof window!=='undefined'?window:null);
