/* RBC27 live H2H: native GameMaker play state and WebRTC bridge.
 * Only loaded by test-build. The host's native match resolves ALL contact,
 * scoring, ball movement and clock; the guest never runs another simulation.
 */
(() => {
  "use strict";
  if (window.RBC27H2HGameplay || typeof JSON_game === "undefined") return;
  const byName = name => JSON_game.GMObjects.find(obj => obj.pName === name);
  const entities = id => {
    try { return GetWithArray(YYASSET_REF(id)) || []; } catch (_) { return []; }
  };
  const first = id => entities(id)[0] || null;
  const ctl = () => first(0x69);
  const master = () => first(0x62);
  const ball = () => {
    try { return GetWithArray(global.gmlmaster_ball)[0] || null; } catch (_) { return null; }
  };
  const players = () => entities(0x6c).concat(entities(0x6d));
  const finite = (value, fallback=0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const clamp = (number, min, max) => Math.min(max, Math.max(min, finite(number)));
  const native = Object.create(null);
  const PRESNAP_MS = 10000, REPLAY_DELAY_MS = 65, REPLAY_DELAY_MAX_MS = 145;
  let replayFrames = [], replayOffset = Infinity, replayTime = -Infinity;
  let replayDelayMs=REPLAY_DELAY_MS, replayJitterMs=0;
  let replayLastArrival=-Infinity, replayLastHostTime=-Infinity;
  // Immutable host snapshots: reuse per-snapshot lookups on every render.
  let replayPlayerMaps=new WeakMap();
  let guestBindingRoster=[];
  const guestPerf={fps:0,snapshotHz:0,renderMs:0,applyMs:0,stalledPercent:0};
  let perfSince=0,perfFrames=0,perfSnapshots=0,perfRenderMs=0;
  let perfApplies=0,perfApplyMs=0,perfStalls=0;
  let perfSkippedSnapshots=0;
  function sampleGuestPerf(now){
    if(!perfSince)perfSince=now;
    const elapsed=now-perfSince;
    if(elapsed<1000)return;
    const sec=elapsed/1000;
    guestPerf.fps=Math.round(perfFrames/sec);
    guestPerf.snapshotHz=Math.round(perfSnapshots/sec);
    guestPerf.renderMs=Number((perfRenderMs/Math.max(1,perfFrames)).toFixed(2));
    guestPerf.applyMs=Number((perfApplyMs/Math.max(1,perfApplies)).toFixed(2));
    guestPerf.stalledPercent=Math.round(100*perfStalls/Math.max(1,perfFrames));
    perfSince=now;perfFrames=perfSnapshots=perfApplies=perfStalls=0;
    perfRenderMs=perfApplyMs=0;
  }
  function framePlayersById(frame){
    let lookup=replayPlayerMaps.get(frame);
    if(!lookup){
      lookup=new Map((frame.players||[]).map(p=>[hostVisualId(p),p]));
      replayPlayerMaps.set(frame,lookup);
    }
    return lookup;
  }
  let guestRoutesPlay="",guestRoutesFormation=null;
  const nativeMetaIndex=JSON_game.GMObjects.findIndex(o=>o?.pName==="obj_metaball");
  const nativeMetaDraw=byName("obj_metaball")?.DrawEvent;
  const nativeMetaDrawEnd=byName("obj_metaball")?.DrawEventEnd;
  const nativeMatchMessageDraw=byName("obj_match_msg")?.DrawGUI;
  const nativeBallGuiDraw=byName("obj_ball")?.DrawGUI;
  let guestVisualPlay="",guestVisualBindings=new Map(),guestVisualLast=new Map();
  let choiceMenu = null, menuSerial = 0, guestMenuId = null, nativeUiDepth = 0;
  let guestReplicatingMenu = false;
  let nativeChoicePopupId=null;
  let pointerOnUI = false;
  let guestFormation = null, guestFormationKey = "", guestFormationAttempts = 0;
  let guestFormationAttemptAt = -Infinity;
  let guestSceneReady=false, released=false, guestReadySentAt=-Infinity;
  let networkRttMs=0, paceCredit=0, paceHolding=false;
  let pointerSeq=0, receivedPointerSeq=-1;
  let fieldAttemptAt=-Infinity, fieldInFlight=false, fieldLastError="";
  let loadingStartedAt=0, lastLoadingNoteAt=-Infinity;
  let scorebugReadyKey="", scorebugPendingKey="", scorebugError="";
  let scorebugAttemptAt=-Infinity;
  let openingKickoffDone=false, priorExhibitionKickoffs=null;
  let priorExhibitionDrive=null;
  let nativeReturnRoom=null, lastExitAt=-Infinity;
  let finalCandidateAt=0, finalRoomAt=0, lastPresnapAlignKey="";
  let game = null, ticker = 0, boot = 0, latest = null, lastPacket = 0;
  let priorOnlineDifficulty=null;
  function enforceOnlineMedium(m){
    if(!m)return;
    if(!priorOnlineDifficulty){
      priorOnlineDifficulty={master:m,
        hadOwn:Object.prototype.hasOwnProperty.call(m,"gmlop_difficulty"),
        value:m.gmlop_difficulty};
    }
    // The existing RBC27 balance module maps 2 to native Medium (1x stats).
    // Only force this for online games; do not overwrite offline preferences.
    m.gmlop_difficulty=2;
  }
  function restoreOfflineDifficulty(){
    const saved=priorOnlineDifficulty;
    priorOnlineDifficulty=null;
    if(!saved)return;
    try{
      if(saved.hadOwn)saved.master.gmlop_difficulty=saved.value;
      else delete saved.master.gmlop_difficulty;
    }catch(e){console.warn("[H2H] Restoring offline difficulty:",e);}
  }
  let phase = null, playId = "", prompt = null, keys = Object.create(null);
  let pointer = {x:1300,y:300,down:false,press:0,release:0};
  let pointerVector = {x:0,y:0};
  // Network keyboard/controller state is input only; gameplay physics and
  // native player movement always run on the host.
  const guestKeySources={keyboard:new Set(),gamepad:new Set()};
  const guestConfirmSources={keyboard:new Set(),gamepad:new Set()};
  let virtualConfirmHeld=false;
  let controllerAim={normX:.5,normY:.5};
  let guestLobHeld=false,guestBulletHeld=false,guestScrambleHeld=false;
  let guestRunPadDirection="",guestRunPointerStart=null;
  let scopedGuestHandoff=null;
  const remoteKeysHeld=new Set(),remoteKeysPressed=new Set();
  const nativeKeys={Enter:13,Space:32,ArrowLeft:37,ArrowUp:38,ArrowRight:39,
    ArrowDown:40,KeyA:65,KeyD:68,KeyS:83,KeyW:87};
  let activeRemoteDefenderKeys=null,localDefenderNativeStep=false,
    guestKeySequence=0,receivedGuestKeySequence=-1;
  let lastPadConfirm=false,lastPadJump=false,lastPadDive=false;
  // Pad axes are polled from the browser even when GameMaker's local
  // gamepad flag is disabled in the guest's presentation-only room.
  let remotePointer = {x:1300,y:300,normX:.5,normY:.5,down:false,press:0,release:0};
  let localSelection = null, localPreviewSlot=null,padSelectLatched=false,
    localDefenseInput = null, remoteDefense = null, sequence = 0, receivedSequence = -1;
  let swipeStart=null,defenderSwipe={dx:0,dy:0,held:false,release:false};
  let defenderSeq=0,receivedDefenderSeq=-1,lastDefenderSentAt=-Infinity,lastDefenderSignature="";
  let lastRoutesPlay="",lastRoutesSentAt=-Infinity;
  let guestReadyAt = 0, lastNetwork = "", matchFinished = false;
  let pauseStarted = 0, pauseReturnState = 2, nextReplayAttempt = 0, lastPauseRequest = -1000;
  const announcement = document.createElement("div");
  announcement.id = "rbc-h2h-announcement";
  announcement.setAttribute("role","status");
  announcement.style.cssText = "position:fixed;top:13%;left:50%;transform:translateX(-50%);z-index:99990;display:none;max-width:90vw;padding:5px 12px;background:rgba(8,25,53,.77);border:1px solid rgba(255,255,255,.55);border-radius:3px;color:#fff;font:clamp(10px,1.35vw,14px) RBCPixel,monospace;text-align:center;white-space:nowrap;pointer-events:none;text-shadow:1px 1px #13213f";
  document.body.appendChild(announcement);
  const pauseOverlay = document.createElement("div");
  pauseOverlay.id = "rbc-h2h-pause";
  pauseOverlay.setAttribute("role","dialog");
  pauseOverlay.setAttribute("aria-label","Online game paused");
  pauseOverlay.style.cssText = "position:fixed;inset:0;z-index:99999;display:none;align-items:center;justify-content:center;background:rgba(7,16,39,.91);color:white;font-family:RBCOperator8,monospace;text-align:center;pointer-events:auto";
  pauseOverlay.innerHTML = '<div style="padding:22px;display:flex;flex-direction:column;align-items:center;gap:18px"><h2 style="font:clamp(27px,5vw,52px) RBCByte,monospace;margin:0">GAME PAUSED</h2><button id="rbc-h2h-quit-game" type="button" style="font:clamp(19px,3vw,29px) RBCByte,monospace;background:#86182c;color:white;border:4px solid white;padding:12px 27px;cursor:pointer">QUIT GAME</button><p style="font:17px RBCPixel,monospace;margin:0">TAP OUTSIDE TO RESUME</p></div>';
  document.body.appendChild(pauseOverlay);
  // Native s_update_ball's switch CASE 5 maps to BALL_DOWN (4) and
  // BALL_SACKED (11), NOT BALL_CARRIER (5). Only show Stop Clock in
  // that post-tackle, clock-running window, before the next formation.
  const timeoutObjectIndex=JSON_game.GMObjects.findIndex(o=>o?.pName==="obj_btn_timeout");
  const timeoutButtons=()=>timeoutObjectIndex<0?[]:entities(timeoutObjectIndex);
  const localTimeoutTeam=()=>isHost()?1:0;
  let authorizedTimeoutDepth=0,timeoutTeamOverride=null;
  let timeoutPendingAt=-Infinity,timeoutPendingPlay="";
  function withTimeoutTeam(c,side,callback){
    if(!c)return;
    const originalPossession=c.gmlpossession,previousTeam=timeoutTeamOverride;
    const before=[finite(c.gmltimeouts),finite(c.gmltimeouts_p2)];
    authorizedTimeoutDepth++;timeoutTeamOverride=side;
    try{
      c.gmlpossession=side;
      const result=callback();
      if(c.gmltimeout_called){
        c.gmltimeouts=Math.max(0,before[0]-(side===0?1:0));
        c.gmltimeouts_p2=Math.max(0,before[1]-(side===1?1:0));
      }
      return result;
    }finally{
      c.gmlpossession=originalPossession;timeoutTeamOverride=previousTeam;
      authorizedTimeoutDepth--;
    }
  }
  function timeoutOpportunity(c,b){
    if(!game || !released || matchFinished || !c || pauseStarted ||
       Number(c.gmlstate)!==2 || Number(c.gmldown)<1 ||
       Number(c.gmldown)>4 || finite(c.gmlminutes)+finite(c.gmlseconds)<=0 ||
       c.gmltimeout_called || choiceMenu || livePunt(c) || waiting(c) ||
       Number(c.gmlkicking)!==0 || c.gmlcollege_overtime ||
       ![4,11].includes(Number(b?.gmlstate)) || !b?.gmlholder)
      return false;
    // Match the native clock's holder/turnover eligibility as well.
    const holder=entities(0x6c).find(p=>p.id===b.gmlholder && !!p.gmloffense);
    if(!holder)return false;
    if(typeof window.gml_Script_s_is_kickoff==="function" &&
       window.gml_Script_s_is_kickoff(b,c,true))return false;
    return !(Number(b.gmlstate)===4 &&
      Number(c.gmldown)===4 && finite(holder.gmlremaining_dist)>0);
  }
  function timeoutWindow(c,b,side){
    return timeoutOpportunity(c,b) &&
      finite(side===0?c.gmltimeouts:c.gmltimeouts_p2)>0;
  }
  function guestTimeoutAllowed(){
    return !!game && released && !matchFinished && !isHost() && !pauseStarted &&
      !latest?.presnap && !!latest?.timeoutAction && !!latest?.timeoutOpportunity &&
      Number(latest?.state)===2 && [4,11].includes(Number(latest?.ball?.[3])) &&
      !latest?.timeoutCalled && !latest?.menu && !latest?.punt &&
      Number(latest?.kicking)===0 && finite(latest?.timeouts?.[0])>0 &&
      (latest.play!==timeoutPendingPlay || performance.now()-timeoutPendingAt>900);
  }
  function localTimeoutAllowed(){
    // gmltimeouts is exclusively away/guest; gmltimeouts_p2 is
    // exclusively home/host. The shared timeout_called flag only stops
    // this play's clock, not either side's independent remaining count.
    return isHost()?timeoutWindow(ctl(),ball(),1):guestTimeoutAllowed();
  }
  function syncGuestTimeoutButton(){
    if(!game || !ready())return;
    const c=ctl();if(!c)return;
    const buttons=timeoutButtons().filter(b=>b&&!b.gmldead);
    if(!localTimeoutAllowed()){
      for(const b of buttons)b.visible=false;
      return;
    }
    let btn=buttons[0];
    if(!btn && timeoutObjectIndex>=0 && typeof instance_create_layer==="function"){
      const x=Number(c.gmldrivedir)===-1?
        display_get_gui_width()-32-sprite_get_width(YYASSET_REF(0x01000059)):32;
      const id=instance_create_layer(x,48,"Text",YYASSET_REF(timeoutObjectIndex));
      btn=timeoutButtons().find(b=>b&&!b.gmldead);
      if(!btn && typeof yyInst==="function")
        try{btn=yyInst(c,c,id);}catch(_){}
      if(btn)btn.gmlgp_mapped_button=global.gmlgp_timeout;
    }
    if(!btn)return;
    btn.visible=true;
    btn.gmlnum_tos=finite(isHost()?c.gmltimeouts_p2:latest?.timeouts?.[0]);
    btn.x=Number(c.gmldrivedir)===-1?
      display_get_gui_width()-32-sprite_get_width(YYASSET_REF(0x01000059)):32;
    btn.y=48;
    for(const other of buttons)if(other!==btn)other.visible=false;
  }
  function audibleOpportunity(c,b){
    return !!game && released && !matchFinished && !pauseStarted && !!c &&
      Number(c.gmlstate)===2 && Number(c.gmlkicking)===0 &&
      ([1,2,3,4,6].includes(Number(c.gmldown))) &&
      Number(b?.gmlstate)===0 && !choiceMenu && !livePunt(c);
  }
  function audibleCount(c){
    return finite(Number(c?.gmlpossession)===1?c?.gmlaudibles_p2:c?.gmlaudibles);
  }
  function localAudibleAllowed(){
    if(!game || !released || matchFinished || !localOffense())return false;
    return isHost()?audibleOpportunity(ctl(),ball()) && audibleCount(ctl())>0:
      !!latest?.audibleHud?.visible && finite(latest.audibleHud.remaining)>0 &&
      Number(latest.state)===2 && Number(latest.ball?.[3])===0 &&
      Number(latest.kicking)===0 && !latest.punt && !latest.menu;
  }
  function syncAudibleButton(){
    if(!game || !ready())return;
    const c=ctl();if(!c)return;
    const buttons=entities(0x7a).filter(b=>b&&!b.gmldead);
    if(!localAudibleAllowed()){
      for(const b of buttons)b.visible=false;
      return;
    }
    let btn=buttons[0];
    const x=Number(c.gmldrivedir)===-1?
      display_get_gui_width()-32-sprite_get_width(YYASSET_REF(0x01000059)):32;
    if(!btn){
      const id=instance_create_layer(x,48,"Text",YYASSET_REF(0x7a));
      btn=entities(0x7a).find(b=>b&&!b.gmldead);
      if(!btn && typeof yyInst==="function")try{btn=yyInst(c,c,id);}catch(_){}
    }
    if(!btn)return;
    btn.gmlgp_mapped_button=global.gmlgp_timeout;
    btn.gmlnum_auds=isHost()?audibleCount(c):finite(latest.audibleHud.remaining);
    if(!isHost()){
      if(Number(c.gmlpossession)===1)c.gmlaudibles_p2=btn.gmlnum_auds;
      else c.gmlaudibles=btn.gmlnum_auds;
    }
    if(typeof gml_Script_s_str==="function")
      btn.gmltxt=gml_Script_s_str(btn,c,"match_ChangePlay");
    btn.x=x;btn.y=48;btn.visible=true;
    for(const other of buttons)if(other!==btn)other.visible=false;
  }
  const loadingOverlay=document.createElement("div");
  loadingOverlay.id="rbc-h2h-loading";
  loadingOverlay.setAttribute("role","status");
  loadingOverlay.style.cssText="position:fixed;inset:0;z-index:100001;display:none;align-items:center;justify-content:center;background:#0b3069;color:#fff;text-align:center;font-family:RBCOperator8,monospace;pointer-events:auto";
  loadingOverlay.innerHTML='<div style="padding:24px"><h2 style="font:clamp(25px,4vw,42px) RBCByte,monospace">LOADING ONLINE MATCH</h2><p id="rbc-h2h-loading-status" style="font:16px RBCPixel,monospace">Preparing the field and both players...</p><button type="button" id="rbc-h2h-loading-quit" style="font:19px RBCByte,monospace;padding:12px 20px;border:3px solid white;background:#86182c;color:white">QUIT MATCH</button></div>';
  loadingOverlay.addEventListener("click",event=>{
    if(event.target.closest?.("#rbc-h2h-loading-quit"))window.RBC27Online?.quitGame?.();
  });
  document.body.appendChild(loadingOverlay);
  function showLoading(visible,detail){
    loadingOverlay.style.display=visible?"flex":"none";
    const status=loadingOverlay.querySelector?.("#rbc-h2h-loading-status");
    if(status && detail)status.textContent=detail;
  }
  function nativeMatchRoom(){
    try {
      if(typeof g_pBuiltIn?.get_current_room!=="function" || typeof yyfequal!=="function")
        return true; // Test harness; live GameMaker exposes both functions.
      return yyfequal(g_pBuiltIn.get_current_room(),YYASSET_REF(0x03000011));
    }catch(_){return false;}
  }
  function ensureOnlineField(){
    if(!game || !ready() || !nativeMatchRoom())return;
    const readyField=window.RBC27FieldMatchReady;
    if(typeof readyField==="function" && readyField(game.guestTeam,game.hostTeam))return;
    const ensure=window.RBC27EnsureOnlineMatchField;
    const now=performance.now();
    if(typeof ensure!=="function" || fieldInFlight || now-fieldAttemptAt<1200)return;
    fieldAttemptAt=now;fieldInFlight=true;
    Promise.resolve().then(()=>ensure(game.guestTeam,game.hostTeam)).then(ok=>{
      if(ok)fieldLastError="";
    }).catch(error=>{
      fieldLastError=String(error?.message||error);
      console.warn("[H2H] Online stadium activation:",error);
    }).finally(()=>{fieldInFlight=false;});
  }
  function desiredOnlineNetwork(){
    if(!game || !ready() || !nativeMatchRoom())return "";
    return isHost()?networkName(ctl()):String(latest?.network||"").toLowerCase();
  }
  function scoreboardKey(){
    const network=desiredOnlineNetwork();
    return NETWORKS.has(network)?[network,game.guestTeam,game.hostTeam].join("|"):"";
  }
  function ensureOnlineScorebug(){
    const key=scoreboardKey();
    if(!key || key===scorebugReadyKey || key===scorebugPendingKey)return;
    const scorebug=window.RBCScorebug;
    if(typeof scorebug?.prepareOnlineMatch!=="function")return;
    const now=performance.now();
    if(now-scorebugAttemptAt<1200)return;
    scorebugAttemptAt=now;scorebugPendingKey=key;scorebugError="";
    const network=key.split("|")[0],match=game;
    // The same host-selected network is prepared on both devices. Neither
    // side is exposed to a blank scorebug or missing team logos at kickoff.
    applyNetwork(network);
    Promise.resolve().then(()=>scorebug.prepareOnlineMatch(network,
      match.guestTeam,match.hostTeam)).then(()=>{
      if(game===match && scorebugPendingKey===key){
        scorebugReadyKey=key;scorebugPendingKey="";scorebugError="";
        if(isHost())tryRelease();
        else reportGuestScene();
      }
    }).catch(error=>{
      if(game===match && scorebugPendingKey===key){
        scorebugPendingKey="";
        scorebugError=String(error?.message||error);
        console.warn("[H2H] Scoreboard preloading:",error);
      }
    });
  }
  function sceneReady(){
    // Field images were preloaded by both peers before entering the match.
    // A simulated kickoff can precede the native ball/player creation, so
    // never turn formation counts (or optional scoreboard GPU timing) into a
    // second gate that traps both players on the loading overlay.
    return !!game && ready() && nativeMatchRoom();
  }
  function loadingProgress(){
    if(!game || released)return;
    const now=performance.now();
    if(now-lastLoadingNoteAt<600)return;
    lastLoadingNoteAt=now;
    let detail="STARTING ONLINE MATCH...";
    if(!ready() || !nativeMatchRoom())detail="OPENING MATCH...";
    else if(isHost() && !guestSceneReady)detail="CONNECTING OTHER PLAYER...";
    else if(!isHost() && !latest)detail="CONNECTING TO HOST...";
    showLoading(true,detail);
    if(now-loadingStartedAt>45000){
      console.error("[H2H] Native ready timeout",{
        role:game.role,room:nativeMatchRoom(),controller:ready(),
        ball:!!ball(),players:players().length,field:
        window.RBC27FieldPreloadStatus?.(),guestSceneReady,receivedSequence,
        error:fieldLastError,openingKickoffDone,
        scorebug:{
          requested:scoreboardKey(),ready:scorebugReadyKey,
          pending:scorebugPendingKey,error:scorebugError,
          info:window.RBCScorebug?.inspect?.()
        }
      });
      quitNative(true); // Fail cleanly; never leave a permanent opaque overlay.
    }
  }
  function tryRelease(){
    if(!isHost() || released || !guestSceneReady || !sceneReady())return;
    released=true;paceCredit=0;paceHolding=false;
    broadcast({type:"native-release"},true);
    showLoading(false);
    sendState(true,true);
  }
  function reportGuestScene(){
    if(isHost() || released || !latest || !sceneReady())return;
    const now=performance.now();
    if(now-guestReadySentAt<450)return;
    guestReadySentAt=now;
    broadcast({type:"native-guest-render-ready",play:latest.play},true);
  }
  pauseOverlay.addEventListener("pointerdown",ev=>ev.stopPropagation());
  pauseOverlay.addEventListener("pointerup",ev=>ev.stopPropagation());
  pauseOverlay.addEventListener("click",ev=>{
    ev.stopPropagation();
    if(ev.target.closest("#rbc-h2h-quit-game"))window.RBC27Online?.quitGame?.();
    else if(ev.target===pauseOverlay)requestPauseToggle();
  });
  function syncPauseOverlay() {
    const paused=!!game && (isHost() ? !!pauseStarted : Number(ctl()?.gmlstate)===10);
    pauseOverlay.style.display=paused?"flex":"none";
    if(paused)syncGuestTimeoutButton();
  }
  // The original GameMaker pause also zeroes player velocities and stops
  // animations/shadow sprites. H2H previously changed controller state only,
  // so built-in hspeed/vspeed continued integrating outside Step callbacks.
  // Save and restore exactly those native motion values on the host.
  let pauseMotion=[];
  function freezeNativeMotion(){
    if(pauseMotion.length)return;
    const actors=entities(0x6b);
    const movable=actors.length?actors:players();
    for(const p of movable){
      if(!p || p.gmldead)continue;
      pauseMotion.push({p,hspeed:p.hspeed,vspeed:p.vspeed,
        image_speed:p.image_speed,shadow:true});
      p.hspeed=0;p.vspeed=0;p.image_speed=0;
      if(p.gmlmy_shadow!=null && p.gmlmy_shadow!==-1 &&
         typeof layer_sprite_speed==="function")
        try{layer_sprite_speed(p.gmlmy_shadow,0);}catch(_){}
    }
    for(const p of entities(0x6f)){
      if(!p || p.gmldead)continue;
      pauseMotion.push({p,image_speed:p.image_speed,shadow:false});
      p.image_speed=0;
    }
  }
  function restoreNativeMotion(){
    for(const saved of pauseMotion){
      const p=saved.p;
      if(!p)continue;
      if(saved.shadow){
        p.hspeed=saved.hspeed;p.vspeed=saved.vspeed;
        p.image_speed=saved.image_speed;
        if(p.gmlmy_shadow!=null && p.gmlmy_shadow!==-1 &&
           typeof layer_sprite_speed==="function")
          try{layer_sprite_speed(p.gmlmy_shadow,p.image_speed);}catch(_){}
      }else p.image_speed=saved.image_speed;
    }
    pauseMotion=[];
  }
  function requestPauseToggle() {
    if(!game)return;
    if(!isHost()){broadcast({type:"native-pause-request"},true);return;}
    const c=ctl();
    if(!c)return;
    const now=performance.now();
    if(now-lastPauseRequest<250)return;
    lastPauseRequest=now;
    // Own online pause state: native pause Step can immediately clear state 10.
    if(!pauseStarted){
      pauseReturnState=Number(c.gmlstate)===10?2:Number(c.gmlstate);
      pauseStarted=performance.now()||0.001;
      if(pauseReturnState===2)freezeNativeMotion();
      c.gmlstate=10;
    }else{
      if(phase?.waiting)phase.since+=performance.now()-pauseStarted;
      restoreNativeMotion();
      pauseStarted=0;
      c.gmlstate=pauseReturnState;
    }
    syncPauseOverlay();
    sendState(true,true);
  }
  let cachedNetwork = "", networkCheckedAt = 0;
  const ready = () => !!game && !!ctl();
  const isHost = () => !!game && game.role === "host";
  // During a live punt GameMaker can award receiving possession while the
  // return is still running. The kicking side keeps its original role until
  // the punt transaction finishes; otherwise the returner's controls switch
  // off mid-return on both devices.
  const offenseRole = c => {
    const kickingTeam = isHost() ? c?.rbLivePunt?.kickingTeam :
      (latest?.punt ? latest.puntKickingTeam : null);
    return Number(kickingTeam ?? c?.gmlpossession) === 1 ? "host" : "guest";
  };
  const localOffense = () => !!game && (choiceMenu?.owner ?? offenseRole(ctl())) === game.role;
  const localDefense = () => !!game && !localOffense();
  const selectable = () => {
    const ds=entities(0x6d).filter(p=>!p.gmldead);
    // Same selectable personnel as offline: two OLBs, two corner/DBs,
    // and the deep safety. Slot 9 is the rotating safety, not the 2nd DB.
    const slots=[5,6,7,8,11];
    const selected=slots.map(slot=>ds.find(p=>Number(p.gmlinum)===slot)).filter(Boolean);
    // Native formations may number defenders differently.
    for(const p of ds)if(selected.length<5 && !selected.includes(p))selected.push(p);
    return selected.slice(0,5);
  };
  const canDefend = c => !!c && Number(c.gmlstate)===2 &&
    ((Number(c.gmldown)>=1 && Number(c.gmldown)<=4) || Number(c.gmldown)===6) &&
    ![1,2].includes(Number(c.gmlkicking)); // 1=FG; 2=PAT. Punt remains enabled.
  const waiting = c => isHost() && canDefend(c) && phase && phase.waiting;
  const livePunt = c => !!(isHost()?c?.rbLivePunt:latest?.punt);
  const localPuntKicker = () => livePunt(ctl()) && localOffense();
  function chosenKit(uid,label,away,inst){
    const kind=String(label||"").trim().toUpperCase().replace(/\s+/g,"");
    const selection=kind==="HOME"?(away?1:0):
      kind==="AWAY"?(away?0:1):
      /^ALT(?:10|[1-9])$/.test(kind)?Number(kind.slice(3))+1:0;
    const file=gml_Script_get_ex_uniform_file(inst,inst,
      away?global.gmlexh_teamset_p0:global.gmlexh_teamset_p1);
    const choices=rb_uni_choices(inst,inst,Number(uid),file);
    return choices.includes(selection)?selection:0;
  }

  const NETWORKS=new Set(["cw","abc","espn","fox","cbs","nbc"]);
  function networkName(c){
    if(!game)return "";
    // Respect the network the host actually renders (including the SEC
    // or D2 rules), but avoid expensive scorebug inspection every frame.
    const now=performance.now();
    if(!cachedNetwork || now-networkCheckedAt>750){
      networkCheckedAt=now;
      let selected="";
      try{selected=window.RBCScorebug?.inspect?.()?.selectedRenderer || "";}catch(_){}
      const network=String(selected||c?.gmlscorebug||window.scorebug||
        window.RBCBroadcast?.scorebug||"espn").toLowerCase();
      cachedNetwork=NETWORKS.has(network)?network:"espn";
    }
    return cachedNetwork;
  }
  function applyNetwork(network){
    const value=String(network||"").toLowerCase();
    if(!game || !NETWORKS.has(value))return;
    // The scorebug loader starts after GameMaker. Retry the force if it
    // wasn't yet installed when the first snapshot arrived.
    if(!window.RBCScorebug?.force)return;
    if(lastNetwork===value && window.RBCScorebug.forced===value)return;
    window.RBCScorebug.force(value);
    lastNetwork=value;
  }
  function camera(){
    try {
      const cam=g_pBuiltIn.view_camera[0];
      return {x:camera_get_view_x(cam),y:camera_get_view_y(cam),
        w:camera_get_view_width(cam),h:camera_get_view_height(cam)};
    }catch(_){return {x:0,y:0,w:853,h:480};}
  }
  function gamePoint(ev) {
    const canvas=document.getElementById("canvas"),rect=canvas?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return {x:1300,y:300};
    const view=camera();
    return {x:view.x+clamp((ev.clientX-rect.left)/rect.width,0,1)*view.w,
      y:view.y+clamp((ev.clientY-rect.top)/rect.height,0,1)*view.h};
  }
  function broadcast(data, reliable=false) {
    if (!game) return;
    (reliable ? game.transport.sendEvent : game.transport.sendControl)(data);
  }
  function message(small, seconds=null) {
    if (!game) return;
    const value=String(small||"")+
      (seconds==null ? "" : "  "+Math.max(1,Math.ceil(seconds)));
    if(announcement.textContent!==value)announcement.textContent=value;
    announcement.style.display="block";
  }
  function clearMessage() {
    announcement.style.display="none";
    announcement.textContent="";
  }
  function snapKey(c,b){
    return [finite(c.gmlquarter),finite(c.gmlpossession),finite(c.gmldown),b?.id||0].join(":");
  }
  function choose(slot,fromNetwork=false) {
    if (!game || !canDefend(ctl())) return;
    const found=selectable().find(p=>Number(p.gmlinum)===Number(slot));
    if (!found) return;
    if (isHost()) {
      if (phase && phase.waiting && (fromNetwork ? game.role==="host" && offenseRole(ctl())==="host" : localDefense()))
        phase.selected=Number(slot);
      if(phase?.waiting && phase.selected!==null){
        phase.waiting=false;clearMessage();
        sendState(true,true);
      }
    } else if (localDefense() && latest?.presnap) {
      localSelection=Number(slot);
      broadcast({type:"defender-select",slot:localSelection,play:latest.play},true);
    }
  }
  function selectingDefender(){
    const c=ctl();
    return !!game && localDefense() && canDefend(c) && !livePunt(c) &&
      (isHost()?!!phase?.waiting:!!latest?.presnap);
  }
  // Selecting a defender ends the ten-second selection wait; it does NOT
  // snap the football. Never treat phase.waiting=false as permission to move.
  // Both devices use the same authoritative ball state (the guest's is sent
  // in native-state), while punt-return controls retain their own lifecycle.
  // Native BALL_SET (0), BALL_AIM_DEADZONE (1) and the set/held
  // transition (18) are not live scrimmage. Aiming starts the real play
  // at BALL_AIM (2); a handoff (19) is live immediately.
  const ballBeforeSnap=state=>state==null || !Number.isFinite(Number(state)) ||
    [0,1,18].includes(Number(state));
  function defenderPreSnap(){
    if(!game || livePunt(ctl()))return false;
    return ballBeforeSnap(isHost()?ball()?.gmlstate:latest?.ball?.[3]);
  }
  function cycleDefenderPreview(direction){
    const options=selectable();
    if(!options.length)return;
    const current=options.findIndex(p=>Number(p.gmlinum)===localPreviewSlot);
    const index=current<0?0:(current+(direction<0?-1:1)+options.length)%options.length;
    localPreviewSlot=Number(options[index].gmlinum);
  }
  function confirmDefenderPreview(){
    const slot=localPreviewSlot??selectable()[0]?.gmlinum;
    if(slot!=null)choose(slot);
  }
  function currentSelected() {
    const slot=phase?.selected;
    return selectable().find(p=>Number(p.gmlinum)===slot) || null;
  }
  function collectHostRoutes(c) {
    // The two native engines choose routes independently. Only the guest
    // actually playing offense may receive the host's authoritative paths.
    if(offenseRole(c)!=="guest" || ![0,1,2,18,19].includes(Number(ball()?.gmlstate)) ||
       typeof path_exists!=="function" || typeof path_get_number!=="function")
      return [];
    return players().filter(p=>p.gmloffense && !p.gmldead).map(p=>{
      try{
        if(!path_exists(p.gmlmy_route))return null;
        const n=Math.min(48,Math.max(0,finite(path_get_number(p.gmlmy_route))));
        if(!n)return null;
        const points=[];
        for(let i=0;i<n;i++)points.push([
          finite(path_get_point_x(p.gmlmy_route,i)),
          finite(path_get_point_y(p.gmlmy_route,i))]);
        return [finite(p.gmlinum),finite(p.gmlmy_route_startx),
          finite(p.gmlmy_route_starty),finite(p.gmlmy_route_alpha,1),
          !!p.gmlte_blocking,points,String(p.gmlmy_route_name||"")];
      }catch(_){return null;}
    }).filter(Boolean);
  }
  function applyGuestRoutes(state,incomingPlay,formationChanged){
    if(!Array.isArray(state.routes) || !state.routes.length ||
       typeof path_exists!=="function" || typeof path_add!=="function" ||
       typeof path_clear_points!=="function" || typeof path_add_point!=="function")return;
    if(!formationChanged && guestRoutesPlay===incomingPlay &&
       guestRoutesFormation===state.formation)return;
    ensureGuestVisualBindings(state);
    let applied=0;
    for(const route of state.routes){
      const hostPlayer=(state.players||[]).find(player=>
        Number(player[0])===1 && Number(player[1])===Number(route[0]));
      const nativeId=hostPlayer?hostVisualId(hostPlayer):null;
      const p=players().find(player=>nativeId!=null &&
        guestVisualBindings.get(player.id)===nativeId) ||
        players().find(player=>player.gmloffense &&
          Number(player.gmlinum)===Number(route[0]));
      if(!p || !Array.isArray(route[5]))continue;
      try{
        if(!path_exists(p.gmlmy_route))p.gmlmy_route=path_add();
        path_clear_points(p.gmlmy_route);
        for(const point of route[5])if(Array.isArray(point) &&
            Number.isFinite(point[0]) && Number.isFinite(point[1]))
          path_add_point(p.gmlmy_route,point[0],point[1],100);
        p.gmlmy_route_startx=route[1];p.gmlmy_route_starty=route[2];
        p.gmlmy_route_alpha=route[3];p.gmlte_blocking=!!route[4];
        // New custom paths include the host route name; accept older
        // six-element snapshots as well.
        if(typeof route[6]==="string" && route[6])p.gmlmy_route_name=route[6];
        applied++;
      }catch(e){console.warn("[H2H] Guest route synchronization:",e);}
    }
    if(applied){
      guestRoutesPlay=incomingPlay;guestRoutesFormation=state.formation;
    }
  }
  // The stock obj_metaball draws the QB trajectory and target from these
  // exact points; never invent a separate projectile or new art asset.
  function originalAimState(c){
    if(offenseRole(c)!=="guest" || Number(c.gmlstate)!==2 ||
       Number(c.gmlkicking)!==0 || phase?.waiting || c.rbLivePunt ||
       nativeMetaIndex<0)return null;
    const meta=entities(nativeMetaIndex).find(p=>p?.gmldraw_arc || p?.gmldraw_bounce);
    if(!meta)return null;
    const length=Math.min(50,Math.max(0,finite(meta.gmlplot_len)));
    const points=[];
    if(meta.gmldraw_arc)for(let i=0;i<length;i++){
      const x=Number(meta.gmlplot_x?.[i]);
      const y=Number(meta.gmlplot_y?.[i]);
      const z=Number(meta.gmlplot_z?.[i]);
      if(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
        points.push([x,y,z]);
    }
    return {points,bounce:meta.gmldraw_bounce?
      [finite(meta.gmlbounce_x),finite(meta.gmlbounce_y),finite(meta.gmlbounce_alf,1)]:null};
  }
  function originalKickGuide(c){
    if(offenseRole(c)!=="guest" || Number(c.gmlstate)!==2 ||
       ![1,2].includes(Number(c.gmlkicking)) || nativeMetaIndex<0)return null;
    // Capture the host's ORIGINAL GameMaker metaball plot instead of asking
    // the guest's non-simulating metaball to calculate a direction locally.
    const meta=entities(nativeMetaIndex).find(p=>p?.gmldraw_arc &&
      finite(p.gmlplot_len)>0 && p.gmlplot_x && p.gmlplot_y);
    if(!meta)return null;
    const points=[];
    for(let i=0;i<Math.min(50,finite(meta.gmlplot_len));i++){
      const x=Number(meta.gmlplot_x[i]),y=Number(meta.gmlplot_y[i]),
        z=Number(meta.gmlplot_z?.[i] ?? 0);
      if(Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(z))
        points.push([x,y,z]);
    }
    return points.length?{points,bounce:meta.gmldraw_bounce?
      [finite(meta.gmlbounce_x),finite(meta.gmlbounce_y),
        finite(meta.gmlbounce_alf,1)]:null}:null;
  }
  function originalMatchMessage(){
    const m=entities(0x71).find(p=>p?.gmltext && p.visible!==false);
    if(!m)return null;
    return {text:String(m.gmltext),sub:String(m.gmlsub_text||""),
      color:finite(m.gmlcol,16777215),flash:!!m.gmlflash,
      bg:finite(m.gmlbg_alpha,.8),y:finite(m.gmlty)/Math.max(1,finite(m.gmlh,480))};
  }
  // The host records real native scoring deltas, by quarter, while the match
  // runs. No guest simulation or reconstructed/fabricated scoring is involved.
  function trackNativeScores(c){
    if(!game || !isHost() || !c || !Array.isArray(c.gmlteam_score))return;
    const current=[Math.max(0,finite(c.gmlteam_score[0])),
      Math.max(0,finite(c.gmlteam_score[1]))];
    game.lastQuarter=Math.max(game.lastQuarter,finite(c.gmlquarter));
    game.lastMinutes=finite(c.gmlminutes);
    game.lastSeconds=finite(c.gmlseconds);
    const period=c.gmlcollege_overtime || finite(c.gmlquarter)>4 ? 4 :
      clamp(Math.floor(finite(c.gmlquarter,1))-1,0,3);
    for(let side=0;side<2;side++){
      const delta=current[side]-game.lastRecordedScore[side];
      if(delta)game.periodScores[side][period]+=delta;
      if(delta>0)game.lastScoringTeam=side;
    }
    game.lastRecordedScore=current;
  }
  function finalResult(){
    const c=isHost() && nativeMatchRoom()?ctl():null;
    if(c)trackNativeScores(c);
    const scores=c?.gmlteam_score || (isHost()?game?.lastRecordedScore:latest?.score) || [0,0];
    return {
      awayTeam:Number(game?.guestTeam),homeTeam:Number(game?.hostTeam),
      scores:[Math.max(0,finite(scores[0])),Math.max(0,finite(scores[1]))],
      overtime:!!(c?.gmlcollege_overtime || finite(c?.gmlquarter)>4 ||
        latest?.overtime),
      otRound:Math.max(1,finite(c?.gmlcollege_overtime_round || latest?.otRound,1)),
      periods:isHost()?game.periodScores.map(row=>row.slice()):null
    };
  }
  // A dead ball is not necessarily a settled play: GameMaker schedules
  // controller Alarm 0 after a result (including made/missed kicks), and
  // only action_result commits the score. The alarm can outlast 1200 ms.
  function nativePlayPending(c,b){
    if(!c)return false;
    const state=Number(c.gmlstate),ballState=Number(b?.gmlstate);
    if(state===3)return true;
    if(state===2){
      if(Number(c.alarm?.[0])>0 || b?.gmlis_dead)return true;
      if(b && ([1,2,3,4,5,6,18,19].includes(ballState) ||
         [1,2].includes(Number(c.gmlkicking))))return true;
      // A touchdown's untimed conversion choice/setup must also settle.
      if(Number(c.gmldown)===6 && Number(c.gmlkicking)!==3)return true;
    }
    return state===1 && [10,11,15,16].includes(Number(c.gmlcomm_stage));
  }
  function regulationLiveBall(c,b){
    return !!c && Number(c.gmlquarter)===4 &&
      finite(c.gmlminutes)<=0 && finite(c.gmlseconds)<=0 &&
      !c.gmlcollege_overtime && nativePlayPending(c,b);
  }
  // Final regulation must not be mistaken for an active last-second play or
  // a tied game entering college OT. State 10 is also used by native pause;
  // the caller excludes actual user-initiated pauses.
  function nativeFinalCandidate(c,b){
    if(!c || !Array.isArray(c.gmlteam_score) ||
       finite(c.gmlteam_score[0])===finite(c.gmlteam_score[1]))return false;
    // Do not finalize while the live play OR its scoring callback is pending.
    if(nativePlayPending(c,b))return false;
    if(c.gmlcollege_overtime || finite(c.gmlquarter)>4)
      return Number(c.gmlstate)===10 &&
        !!c.gmlhad_ot_possession?.[0] && !!c.gmlhad_ot_possession?.[1];
    return finite(c.gmlquarter)===4 &&
      finite(c.gmlminutes)<=0 && finite(c.gmlseconds)<=0;
  }
  function checkNativeFinish(){
    if(!game || !isHost() || matchFinished || !released ||
       !openingKickoffDone || pauseStarted)return;
    const now=performance.now();
    if(!nativeMatchRoom()){
      // Halftime or an auxiliary native room is not a final whistle.
      // Only finish after the host has actually reached the last quarter
      // and its regulation clock has expired (or overtime was reached).
      if(game.lastQuarter<4 || (game.lastQuarter===4 &&
         (game.lastMinutes>0 || game.lastSeconds>0)))return;
      if(!finalRoomAt)finalRoomAt=now;
      if(now-finalRoomAt>=350)finishNative(true);
      return;
    }
    finalRoomAt=0;
    if(nativeFinalCandidate(ctl(),ball())){
      if(!finalCandidateAt)finalCandidateAt=now;
      if(now-finalCandidateAt>=1200)finishNative(true);
    }else finalCandidateAt=0;
  }
  function sendState(force=false,reliable=false) {
    if (!isHost() || !ready()) return;
    const now=performance.now();
    const timeoutNow=timeoutOpportunity(ctl(),ball());
    // A short post-tackle window cannot rely on a lossy snapshot. Send
    // both its opening and closing immediately on the reliable channel.
    if(game.lastTimeoutOpportunity!==timeoutNow){
      game.lastTimeoutOpportunity=timeoutNow;force=true;reliable=true;
    }
    if (!force && now-lastPacket<45) return;
    // Drop only optional visual samples when the unreliable data channel
    // is backed up. Forced transitions and all player inputs remain intact.
    if(!force && !reliable && game.transport.canSendState &&
       !game.transport.canSendState()){
      perfSkippedSnapshots++;return;
    }
    lastPacket=now;
    const c=ctl(),b=ball(),view=camera();
    trackNativeScores(c);
    const roster=players();
    const holder=b?.gmlholder?roster.find(p=>p.id===b.gmlholder):null;
    // Routes don't move during a formation. Periodic resends recover packet loss.
    const routeKey=playId+"|"+String(b?.id??"");
    const routes=(routeKey!==lastRoutesPlay || now-lastRoutesSentAt>=300)?
      collectHostRoutes(c):[];
    if(routes.length){lastRoutesPlay=routeKey;lastRoutesSentAt=now;}
    const puntTx=c.rbLivePunt;
    // Only the kicking guest receives direction, power and coverage UI.
    // A returning guest never receives private kicking targets.
    const puntUi=puntTx?.humanKick && offenseRole(c)==="guest" ? {
      phase:puntTx.phase,
      choices:(puntTx.choices||[]).filter(Boolean).map(p=>
        [finite(p.x),finite(p.y),p===puntTx.selected,p===puntTx.preview]),
      punter:puntTx.punter?{x:finite(puntTx.punter.x),y:finite(puntTx.punter.y)}:null,
      lineX:finite(puntTx.lineX),hashY:finite(puntTx.hashY),
      aimWidth:finite(puntTx.aimWidth),aimDirection:finite(puntTx.aimDirection),
      lockedDirection:finite(puntTx.lockedDirection,puntTx.aimDirection),
      kickerDir:finite(puntTx.kickerDir,1),
      power:finite(b?.gmlkickpow)
    } : null;
    const state={
      type:"native-state",seq:++sequence,time:now,play:playId,formation:b?.id??null,view,menu:choiceMenu,
      state:finite(c.gmlstate),possession:finite(c.gmlpossession),
      quarter:finite(c.gmlquarter),minutes:finite(c.gmlminutes),
      seconds:finite(c.gmlseconds),down:finite(c.gmldown),yards:finite(c.gmlyards),
      scrimmage:finite(c.gmlscrimmage),kicking:finite(c.gmlkicking),
      dir:finite(c.gmldrivedir),score:[finite(c.gmlteam_score?.[0]),finite(c.gmlteam_score?.[1])],
      // Mirror the host's native commentary and team timeout counters, not
      // the stale "GET READY" values from the guest's separate GameMaker room.
      commText:String(c.gmlcomm_txt || ""),commStage:finite(c.gmlcomm_stage),
      tapMessage:String(c.gmltap_msg || ""),
      timeouts:[finite(c.gmltimeouts,0),finite(c.gmltimeouts_p2,0)],
      timeoutCalled:!!c.gmltimeout_called,
      timeoutOpportunity:timeoutNow,
      timeoutAction:timeoutCallbacks.has("gml_Script_s_do_timeout")?
        "gml_Script_s_do_timeout":timeoutCallbacks.keys().next().value || null,
      // Visibility belongs to the possessing peer, not the host's locally
      // hidden sprite. Native counters remain the source of truth.
      audibleHud:{remaining:audibleCount(c),
        visible:audibleOpportunity(c,b) && audibleCount(c)>0},
      network:networkName(c),
      presnap:!!phase?.waiting,remaining:phase?.waiting ? Math.max(0,PRESNAP_MS-(now-phase.since)+(pauseStarted?now-pauseStarted:0)) : 0,
      selected:phase?.selected ?? -1,
      punt:!!c.rbLivePunt,
      puntKickingTeam:c.rbLivePunt ? finite(c.rbLivePunt.kickingTeam) : null,
      puntPhase:c.rbLivePunt?.phase || "",
      puntUi,
      // Carry the authoritative native kick-meter values through the same
      // state stream as the actual football, so the guest never runs another
      // kicking meter or invents a separate timing calculation.
      kick:([1,2].includes(Number(c.gmlkicking)) || !!puntTx) && b ? {
        power:finite(b.gmlkickpow),
        flip:finite(b.gmlkickflip),x:finite(b.gmlkickx),
        y:finite(b.gmlkicky),
        direction:finite(b.gmldirec),state:finite(b.gmlstate),
        guide:originalKickGuide(c)
      }:null,
      // Only the defending guest may receive its coverage call. When the
      // guest is offense, the already-sent native player positions are enough
      // to render the defense without revealing hidden coverage/blitz choices.
      defensePlan:c.rbDefensePreset && Number(c.gmlkicking)===0 &&
        offenseRole(c)==="host" ? {
        preset:String(c.rbDefensePreset),
        coverage:finite(c.rbDefenseCoverage),
        cover:finite(c.gmldefensive_cover),
        serial:finite(c.rbDefensePlanSerial),
        situation:String(c.rbDefenseSituation||""),
        looks:c.rbDefenseLooks?{...c.rbDefenseLooks}:null,
        strongSide:finite(c.rbDefenseStrongSide),
        blitz:c.rbDefenseBlitz?{name:String(c.rbDefenseBlitz.name||""),
          slots:[...(c.rbDefenseBlitz.slots||[])]}:null,
        blitzSlots:[...(c.rbDefenseBlitzSlots||[])]
      }:null,
      aim:originalAimState(c),
      matchMessage:originalMatchMessage(),
      routes,
      // The knocked-down animation can continue after the native dead flag.
      players:roster.map(p=>[p.gmloffense?1:0,finite(p.gmlinum),
        finite(p.x),finite(p.y),finite(p.hspeed),finite(p.vspeed),
        finite(p.gmlz),finite(p.gmlanim),finite(p.image_index),finite(p.image_xscale,2),
        finite(p.sprite_index?.value ?? p.sprite_index,-1),finite(p.image_yscale,2),
        finite(p.image_number,1),finite(p.gmlfacing,1),finite(p.id,-1),
        finite(p.depth,-finite(p.y)*10),finite(p.gmlrandyards,0),
        finite(p.gmlbody_type,0),finite(p.gmlposition,0),
        finite(p.image_blend,16777215),finite(p.image_alpha,1),
        finite(p.image_angle,0),p.visible!==false]),
      ball:b ? [finite(b.x),finite(b.y),finite(b.gmlheight),finite(b.gmlstate),
        finite(b.gmlvelocity),finite(b.gmldirec),finite(b.gmlrotation),
        b.gmlholder ? (holder?.gmloffense?1:0) : -1,
        b.gmlholder ? finite(holder?.gmlinum,-1) : -1,
        !!b.gmlhidden,finite(b.sprite_index?.value ?? b.sprite_index,-1),finite(b.image_index),
        finite(b.depth,-finite(b.y)*10),finite(b.image_xscale,1),
        finite(b.image_yscale,1),finite(b.image_angle,0)] : null
    };
    // Never include the aiming arc, target coordinates, QB crosshair,
    // input pointer, or receiver read data in a defense-bound packet.
    broadcast(state,reliable);
  }
  function applyState(state) {
    if (isHost() || !game || state.seq<=receivedSequence) return;
    const applyStarted=performance.now();
    // Keep the newest packet until the guest's real match controller exists.
    // GameMaker room transitions are asynchronous, especially on phones.
    const previous=latest;
    latest=state;
    const c=ctl();
    // The uniform room may still own a controller while the peer is loading.
    // Never consume a snapshot against the wrong room: keep it pending until
    // the real match controller exists and can present the host's live state.
    if(!c || !nativeMatchRoom())return;
    receivedSequence=state.seq;
    const incomingPlay=state.play || ["native",state.quarter,state.possession,state.down,state.scrimmage].join(":");
    const hasPlayers=Array.isArray(state.players) && state.players.length>0;
    // The guest is a presentation-only peer. A snapshot is NEVER a request to
    // start gameplay. Native constructors are used only to obtain the game's
    // actual sprites/objects once when the host starts a different play.
    // Empty/missing local objects must not trigger a constructor every packet.
    const playableFrame=hasPlayers && Number(state.state)!==10 &&
      (Number(state.state)===2 || !!state.punt ||
       [1,2].includes(Number(state.kicking)));
    // A field-goal/PAT may reuse the last scrimmage play ID and even the
    // existing ball object. Its native formation is still a new formation.
    const formationKey=incomingPlay+"|"+String(state.formation)+"|"+
      (state.punt?"punt":Number(state.kicking)||0);
    const newPlay=playableFrame && formationKey!==guestFormationKey;
    if(newPlay){
      guestFormationKey=formationKey;
      guestFormationAttempts=0;
      localSelection=null;localPreviewSlot=null;padSelectLatched=false;
      // A fresh play must not inherit a held confirm from the previous drive.
      guestConfirmSources.keyboard.clear();guestConfirmSources.gamepad.clear();
      virtualConfirmHeld=false;controllerAim={normX:.5,normY:.5};
      guestRunPadDirection="";guestRunPointerStart=null;
    }
    const reconstruct=playableFrame && (newPlay ||
      (players().length===0 && guestFormationAttempts<2 &&
       performance.now()-guestFormationAttemptAt>=1800));
    const discontinuity=newPlay || !previous ||
      previous.possession!==state.possession ||
      (previous.view && state.view &&
       (Math.abs(previous.view.x-state.view.x)>250 ||
        Math.abs(previous.view.y-state.view.y)>250));
    c.gmlstate=state.state;c.gmlpossession=state.possession;
    c.gmlhuman_team=state.possession;
    c.gmlquarter=state.quarter;c.gmlminutes=state.minutes;c.gmlseconds=state.seconds;
    c.gmldown=state.down;c.gmlyards=state.yards;
    c.gmlscrimmage=state.scrimmage;c.gmlkicking=state.kicking;
    c.gmldrivedir=state.dir;
    if(!Array.isArray(c.gmlteam_score))c.gmlteam_score=[0,0];
    if(Array.isArray(state.score)){
      c.gmlteam_score[0]=state.score[0];
      c.gmlteam_score[1]=state.score[1];
    }
    c.gmlcomm_txt=state.commText || "";c.gmlcomm_stage=finite(state.commStage);
    c.gmltap_msg=state.tapMessage || "";
    c.gmltimeout_called=!!state.timeoutCalled;
    if(Array.isArray(state.timeouts)){
      c.gmltimeouts=finite(state.timeouts[0],0);
      c.gmltimeouts_p2=finite(state.timeouts[1],0);
    }
    if(state.network)applyNetwork(state.network);
    // The guest never chooses a separate coverage. Its native formation
    // exists only for sprite/render setup, using the exact offline defensive
    // preset chosen by the host's original GameMaker/DefenseRework code.
    if(state.defensePlan){
      const plan=state.defensePlan;
      c.rbDefensePreset=plan.preset;
      c.rbDefenseCoverage=plan.coverage;
      c.gmldefensive_cover=plan.cover;
      c.rbDefenseSituation=plan.situation;
      c.rbDefenseLooks=plan.looks?{...plan.looks}:null;
      c.rbDefenseStrongSide=plan.strongSide;
      c.rbDefenseBlitz=plan.blitz?{name:plan.blitz.name,
        slots:[...(plan.blitz.slots||[])]}:null;
      c.rbDefenseBlitzSlots=[...(plan.blitzSlots||[])];
      if(Number(c.rbDefensePlanSerial)!==Number(plan.serial)){
        c.rbDefensePlanSerial=plan.serial;
        c.rbDefenseAssignments=null;
        c.rbDefenseDeepLanes=null;
      }
    }
    if(reconstruct){
      guestFormationAttemptAt=performance.now();
      guestFormationAttempts++;
      try{
        // Use native GameMaker objects as a visual template only.
        // Never run their physics or spawn additional formations per packet.
        if(state.punt){
          c.rbH2HPuntReplay=true;
          c.gmldown=99;
          gml_Script_s_set_up_kickoff(c,c);
        }else if([1,2].includes(Number(state.kicking))){
          gml_Script_s_set_up_fieldgoal(c,c,state.kicking);
        }else{
          gml_Script_s_set_up_play(c,c,false);
        }
        playId=incomingPlay;
        guestFormation=state.formation;
        if(players().length===0 && guestFormationAttempts===2)
          console.warn("[H2H] Guest renderer has no native player templates for",formationKey);
      }catch(e){
        console.warn("[H2H] Guest visual template:",formationKey,e);
      }finally{
        c.rbH2HPuntReplay=false;
      }
      // The constructor may randomly choose a local coverage as part of its
      // normal setup. Restore the host's *existing offline* plan, then reuse
      // the same alignment function for the guest's static visual sprites.
      if(state.defensePlan && window.RBDefenseRework?.alignDefender){
        const plan=state.defensePlan;
        c.rbDefensePreset=plan.preset;c.rbDefenseCoverage=plan.coverage;
        c.gmldefensive_cover=plan.cover;c.rbDefenseSituation=plan.situation;
        c.rbDefenseLooks=plan.looks?{...plan.looks}:null;
        c.rbDefenseStrongSide=plan.strongSide;
        c.rbDefenseBlitz=plan.blitz?{name:plan.blitz.name,
          slots:[...(plan.blitz.slots||[])]}:null;
        c.rbDefenseBlitzSlots=[...(plan.blitzSlots||[])];
        c.rbDefensePlanSerial=plan.serial;
        c.rbDefenseAssignments=null;c.rbDefenseDeepLanes=null;
        for(const defender of entities(0x6d))
          if(defender && !defender.gmldead && !defender.gmloffense)
            window.RBDefenseRework.alignDefender(defender,c);
      }
    }
    // Native kickoff/formation constructors overwrite down and field position.
    // The guest is renderer-only: always restore host-owned gameplay fields.
    c.gmlstate=state.state;c.gmlpossession=state.possession;
    c.gmlhuman_team=state.possession;
    c.gmldown=state.down;c.gmlyards=state.yards;
    c.gmlscrimmage=state.scrimmage;c.gmlkicking=state.kicking;
    c.gmldrivedir=state.dir;
    if(state.kick){
      const b=ball();
      if(b){
        b.gmlkickpow=finite(state.kick.power);
        b.gmlkickflip=finite(state.kick.flip);
        b.gmlkickx=finite(state.kick.x);
        b.gmlkicky=finite(state.kick.y,b.gmlkicky);
        b.gmldirec=finite(state.kick.direction);
        if([1,2].includes(Number(state.kicking)))
          b.gmlstate=finite(state.kick.state);
      }
    }
    // Formation constructors can reset native counters. Restore host values
    // before syncing the original HUD instances.
    c.gmltimeout_called=!!state.timeoutCalled;
    if(Array.isArray(state.timeouts)){
      c.gmltimeouts=finite(state.timeouts[0]);
      c.gmltimeouts_p2=finite(state.timeouts[1]);
    }
    syncAudibleButton();
    syncGuestTimeoutButton();
    if(playableFrame && players().length>0)
      applyGuestRoutes(state,incomingPlay,reconstruct);
    syncChoiceMenu(state.menu,c);
    queueReplay(state,discontinuity);
    if(discontinuity)renderReplay();
    if(state.menu && localDefense())message("WAITING FOR DECISION");
    else if(state.presnap && state.state!==10)message(localDefense()?"CHOOSE A DEFENDER":"WAITING ON DEFENSE",state.remaining/1000);
    else clearMessage();
    syncPauseOverlay();
    reportGuestScene();
    perfApplies++;perfApplyMs+=performance.now()-applyStarted;
    sampleGuestPerf(performance.now());
  }
  function queueReplay(state,reset=false) {
    const now=performance.now();
    const time=finite(state.time,now);
    if(reset){
      replayFrames=[];replayTime=-Infinity;
      replayDelayMs=REPLAY_DELAY_MS;replayJitterMs=0;
      replayLastArrival=replayLastHostTime=-Infinity;
    }
    // Buffer visual states only. No change to host simulation or input timing.
    if(Number.isFinite(replayLastArrival) && Number.isFinite(replayLastHostTime)){
      const arrivalStep=now-replayLastArrival,hostStep=time-replayLastHostTime;
      if(arrivalStep>0 && arrivalStep<1000 && hostStep>0 && hostStep<1000){
        const deviation=Math.min(220,Math.abs(arrivalStep-hostStep));
        replayJitterMs=replayJitterMs*.8+deviation*.2;
        const target=clamp(REPLAY_DELAY_MS+2.1*replayJitterMs,
          REPLAY_DELAY_MS,REPLAY_DELAY_MAX_MS);
        replayDelayMs+=(target-replayDelayMs)*(target>replayDelayMs?.55:.06);
      }
    }
    replayLastArrival=now;replayLastHostTime=time;
    replayOffset=Math.min(replayOffset,now-time);
    replayFrames.push({state,time});
    if(replayFrames.length>12)replayFrames.shift();
    perfSnapshots++;
    sampleGuestPerf(now);
  }
  // Preserve a one-to-one host/guest sprite identity across every snapshot
  // of a native play. Array positions are NOT player identities.
  const hostVisualId=data=>String(data[14] ?? (data[0]+":"+data[1]));
  function ensureGuestVisualBindings(state,local=players()){
    const play=String(state.play||"")+"|"+String(state.formation)+"|"+
      (state.punt?"punt":Number(state.kicking)||0);
    if(guestVisualPlay!==play){
      guestVisualPlay=play;
      guestVisualBindings.clear();
      guestVisualLast.clear();
      guestBindingRoster=[];
    }
    // Native sprite IDs remain stable throughout the play; avoid rebuilding
    // ID sets and sorting candidates when the local sprites are unchanged.
    if(guestVisualBindings.size===local.length &&
       guestBindingRoster.length===local.length &&
       local.every((p,i)=>p.id===guestBindingRoster[i]))return;
    guestBindingRoster=local.map(p=>p.id);
    const hostPlayers=state.players||[];
    const live=new Set(guestBindingRoster);
    for(const [localId] of guestVisualBindings){
      // A host player disappearing during a live play does not free the
      // corresponding guest sprite for some other teammate. Hide it instead.
      if(!live.has(localId))guestVisualBindings.delete(localId);
    }
    const used=new Set(guestVisualBindings.values());
    for(const p of local){
      if(guestVisualBindings.has(p.id))continue;
      const pool=hostPlayers.filter(v=>!used.has(hostVisualId(v)));
      if(!pool.length)break;
      const role=p.gmloffense?1:0,slot=Number(p.gmlinum);
      pool.sort((a,b)=>{
        const score=v=>(Number(v[0])===role?0:100000)+
          (Number(v[1])===slot?0:20000)+
          Math.hypot(finite(p.x)-finite(v[2]),finite(p.y)-finite(v[3]));
        return score(a)-score(b);
      });
      const key=hostVisualId(pool[0]);
      guestVisualBindings.set(p.id,key);used.add(key);
    }
  }
  function renderReplay() {
    if(isHost() || !replayFrames.length)return;
    const drawStarted=performance.now();
    const newest=replayFrames[replayFrames.length-1];
    replayTime=Math.max(replayTime,Math.min(newest.time,
      drawStarted-replayOffset-replayDelayMs));
    while(replayFrames.length>2 && replayFrames[1].time<=replayTime)replayFrames.shift();
    const a=replayFrames[0],b=replayFrames[1]||a;
    const t=a===b?0:clamp((replayTime-a.time)/(b.time-a.time||1),0,1);
    const state=t===1?b.state:a.state;
    const lerp=(x,y)=>finite(x)+(finite(y,finite(x))-finite(x))*t;
    try{
      const cam=g_pBuiltIn.view_camera[0];
      const width=lerp(a.state.view.w,b.state.view.w);
      const height=lerp(a.state.view.h,b.state.view.h);
      if(width>0 && height>0 &&
         (Math.abs(camera_get_view_width(cam)-width)>=1 ||
          Math.abs(camera_get_view_height(cam)-height)>=1))
        camera_set_view_size(cam,width,height);
      const x=lerp(a.state.view.x,b.state.view.x),
        y=lerp(a.state.view.y,b.state.view.y);
      if(Math.abs(camera_get_view_x(cam)-x)>.1 ||
         Math.abs(camera_get_view_y(cam)-y)>.1)
        camera_set_view_pos(cam,x,y);
    }catch(_){}
    const localPlayers=players();
    ensureGuestVisualBindings(b.state,localPlayers);
    const origins=framePlayersById(a.state);
    const targets=framePlayersById(b.state);
    for(const p of localPlayers){
      const id=guestVisualBindings.get(p.id);
      const from=origins.get(id),to=targets.get(id);
      const cached=guestVisualLast.get(id);
      // Keep the previous actual host frame through brief knockdown gaps.
      // A new play invalidates this cache, so old teams cannot linger.
      const fallback=cached && newest.time-cached.time<=220?cached.sample:null;
      const data=from||to||fallback;
      const target=to||data;
      if(!data){p.visible=false;continue;}
      if((from||to) && (!cached || cached.sample!==target || cached.time!==newest.time))
      guestVisualLast.set(id,{sample:target,time:newest.time});
      p.visible=true;
      const discrete=t===1?target:data;
      p.x=lerp(data[2],target[2]);p.y=lerp(data[3],target[3]);
      p.gmlz=lerp(data[6],target[6]);p.gmlanim=discrete[7];
      // The runner integrates velocity and advances images outside Step events.
      // A replay must disable both, then apply the actual host sprite/frame.
      p.hspeed=0;p.vspeed=0;p.gravity=0;p.friction=0;p.image_speed=0;
      // Animation switches may briefly expose sprite_index=-1. Reuse the
      // previous native sprite until the next valid sprite arrives.
      if(Number.isInteger(discrete[10]) && discrete[10]>=0)
        p.sprite_index=YYASSET_REF(0x01000000|discrete[10]);
      p.image_index=discrete[8];
      if(data[10]===target[10] && data[7]===target[7]){
        const frames=Math.max(1,data[12]);
        const delta=(target[8]-data[8]+frames)%frames;
        p.image_index=(data[8]+delta*t)%frames;
      }
      p.image_xscale=discrete[9];p.image_yscale=discrete[11];p.gmlfacing=discrete[13];
      // Same Y layering and player tiebreaker as the offline game.
      p.depth=lerp(data[15]??-data[3]*10,target[15]??-target[3]*10);
      p.gmlrandyards=finite(discrete[16],0);
      p.gmlbody_type=finite(discrete[17],0);
      p.gmlposition=finite(discrete[18],0);
      p.gmloffense=Number(discrete[0])===1;
      p.gmlinum=Number(discrete[1]);
      p.image_blend=finite(discrete[19],16777215);
      p.image_alpha=finite(discrete[20],1);
      p.image_angle=finite(discrete[21],0);
      p.visible=discrete[22]!==false;
    }
    const liveBall=ball();
    if(liveBall)liveBall.visible=!!state.ball;
    if (liveBall && state.ball){
      const from=a.state.ball||state.ball,to=b.state.ball||from;
      [liveBall.x,liveBall.y,liveBall.gmlheight,liveBall.gmlstate,
        liveBall.gmlvelocity,liveBall.gmldirec,liveBall.gmlrotation]=state.ball.slice(0,7);
      liveBall.x=lerp(from[0],to[0]);liveBall.y=lerp(from[1],to[1]);
      liveBall.gmlheight=lerp(from[2],to[2]);
      liveBall.hspeed=0;liveBall.vspeed=0;liveBall.gravity=0;liveBall.image_speed=0;
      liveBall.gmlhidden=state.ball[9];
      liveBall.sprite_index=YYASSET_REF(0x01000000|state.ball[10]);
      liveBall.image_index=state.ball[11];
      liveBall.depth=finite(state.ball[12],-liveBall.y*10);
      liveBall.image_xscale=finite(state.ball[13],1);
      liveBall.image_yscale=finite(state.ball[14],1);
      liveBall.image_angle=finite(state.ball[15],0);
      const holder=localPlayers.find(p=>Number(p.gmlinum)===state.ball[8] &&
        (p.gmloffense?1:0)===state.ball[7]);
      liveBall.gmlholder=holder?.id || -4;
      // Native FG/PAT arrow and power artwork reads these ball variables.
      // Interpolate the host's actual samples during the guest's camera pass
      // instead of drawing the frozen values from the local visual template.
      if([1,2].includes(Number(state.kicking))){
        const fromKick=a.state.kick||state.kick;
        const toKick=b.state.kick||fromKick;
        if(fromKick && toKick){
          liveBall.gmlkickpow=lerp(fromKick.power,toKick.power);
          liveBall.gmlkickx=lerp(fromKick.x,toKick.x);
          liveBall.gmlkicky=lerp(fromKick.y,toKick.y);
          liveBall.gmlkickflip=finite(state.kick?.flip,0);
          liveBall.gmldirec=lerp(fromKick.direction,toKick.direction);
          liveBall.gmlstate=finite(state.kick?.state,liveBall.gmlstate);
        }
      }
    }
    perfFrames++;
    perfRenderMs+=performance.now()-drawStarted;
    if(newest.time-replayTime<.001)perfStalls++;
    sampleGuestPerf(performance.now());
  }
  function newPhase(c,b) {
    if (!canDefend(c) || !b || Number(b.gmlstate)>2) return;
    const key=snapKey(c,b);
    if(key===playId && phase)return;
    playId=key;
    phase={since:performance.now(),waiting:true,selected:null};
    remotePointer={x:1300,y:300,normX:.5,normY:.5,down:false,press:0,release:0};
    receivedPointerSeq=-1;
    remoteDefense=null;localSelection=null;localPreviewSlot=null;padSelectLatched=false;
    localDefenseInput=null;
    swipeStart=null;defenderSwipe={dx:0,dy:0,held:false,release:false};
    receivedDefenderSeq=-1;
    if(window.RBDefense){window.RBDefense.moveUntil=0;window.RBDefense.rushCarrier=false;}
    message(localDefense()?"CHOOSE A DEFENDER":"WAITING ON DEFENSE",PRESNAP_MS/1000);
    sendState(true);
  }
  function enableSimulatedKickoffs(m){
    if(!m || m.gmlmap_options==null ||
       typeof ds_map_find_value!=="function" || typeof ds_map_set!=="function")
      throw new Error("Native exhibition kickoff options unavailable");
    const key="exh_op_kickoffs",map=m.gmlmap_options;
    priorExhibitionKickoffs={
      map,key,value:ds_map_find_value(map,key),
      exists:typeof ds_map_exists!=="function" || !!ds_map_exists(map,key)
    };
    ds_map_set(map,key,false);
    console.info("[H2H] Native simulated kickoffs enabled");
  }
  function restoreSimulatedKickoffs(){
    const previous=priorExhibitionKickoffs;
    priorExhibitionKickoffs=null;
    if(!previous)return;
    try{
      if(previous.exists)ds_map_set(previous.map,previous.key,previous.value);
      else if(typeof ds_map_delete==="function")
        ds_map_delete(previous.map,previous.key);
    }catch(error){console.warn("[H2H] Restore kickoff setting:",error);}
  }
  // The stock GameMaker controller already tosses for the opening kicker
  // (irandom(1)) and s_kick_off includes its OWN simulated-kickoff branch.
  // Use the engine instead of fabricating gmlstate=2 or calling s_set_up_play
  // before its commentary initialization has finished. The latter caused the
  // repeated "initialization failed" and empty native formations.
  function suppressNativeKickoffControls(c){
    if(!game || !c || Number(c.gmlstate)!==1 || choiceMenu)return;
    const stage=Number(c.gmlcomm_stage);
    // Native commentary state 1 needs a local mouse/keyboard acknowledgement.
    // That is impossible when the other peer owns offense, because only the
    // host advances GameMaker. Advance the engine's own non-choice stages on
    // EVERY drive, not only while the opening kickoff is being simulated.
    // The offline option bridge cannot redirect an online human possession
    // into Quick Sim. Let the host engine advance its own commentary into
    // the next native formation without starting any competing gameplay.
    if([0,1,2,3,12,13].includes(stage))
      c.gmlcomm_proceed=true;
  }
  function hostTick(c,other,original) {
    if (!ready()) return original(c,other);
    // The host is the real GameMaker player. Keep its native gamepad,
    // mouse and touch handling; only the remote offense needs input relay.
    // RBC27 already has deterministic opposing-team/quarter direction.
    // Enable that native rule for H/H exhibition instead of applying
    // conflicting possession-by-possession flips.
    if(pauseStarted){
      c.gmlstate=10;
      syncPauseOverlay();
      sendState();
      return;
    }
    syncPauseOverlay();
    suppressNativeKickoffControls(c);
    ensureOnlineField();
    ensureOnlineScorebug();
    loadingProgress();
    // Do not wait on formation objects. Once both peers enter rm_match,
    // let the original controller run its normal kickoff/commentary sequence.
    if(!released){
      tryRelease();
      if(!released){paceHolding=true;sendState();return;}
    }
    // Native match state 2 means commentary has reached real on-field
    // gameplay. Keep advancing the short simulated-kickoff commentary until
    // then; stage 2 alone is only a possession announcement, not kickoff end.
    if(Number(c.gmlstate)===2 && Number(c.gmldown)!==99)
      openingKickoffDone=true;
    // The human offense alternates with possession. Host resolves both teams,
    // including all tackling/contact outcomes; a guest never simulates physics.
    c.gmlhuman_team=Number(c.gmlpossession);
    const m=master();
    if(m){
      // This MUST be the native human-v-human exhibition branch. Switching
      // playerteamindex to the offense on every Step silently invokes the
      // regular one-human-versus-CPU commentary simulation.
      m.gmlplayerteamindex=-1;
      m.gmlsim_action=false;
    }
    if(c.rbLivePunt && ball()){
      const puntPlay="punt:"+ball().id;
      if(playId!==puntPlay){
        playId=puntPlay;phase=null;clearMessage();
        remoteDefense=null;localSelection=null;localPreviewSlot=null;padSelectLatched=false;
    localDefenseInput=null;pointerVector={x:0,y:0};
        swipeStart=null;defenderSwipe={dx:0,dy:0,held:false,release:false};
        receivedDefenderSeq=-1;
      }
    }
    // The original kickoff, commentary, and play setup decide ALL next
    // possessions; multiplayer only relays input and renders host snapshots.
    if(choiceMenu){sendState();return;}
    // A kick must never inherit the preceding scrimmage selection lock.
    if([1,2].includes(Number(c.gmlkicking)) && ball()){
      const key="kick:"+String(ball().id);
      if(playId!==key){
        playId=key;phase=null;clearMessage();
        remotePointer={x:1300,y:300,normX:.5,normY:.5,down:false,press:0,release:0};
        receivedPointerSeq=-1;
        localDefenseInput=null;remoteDefense=null;localSelection=null;
        sendState(true,true);
      }
    }
    if (canDefend(c)) newPhase(c,ball());
    reconcilePresnapDefense(c,ball());
    if(waiting(c)){
      const elapsed=performance.now()-phase.since;
      if(elapsed<PRESNAP_MS){
        message(localDefense()?"CHOOSE A DEFENDER":"WAITING ON DEFENSE",(PRESNAP_MS-elapsed)/1000);
        sendState();return;
      }
      if(phase.selected===null) phase.selected=Number(selectable()[0]?.gmlinum ?? -1);
      phase.waiting=false;clearMessage();
      sendState(true);
    }
    // Bounded high-ping compensation slows simulation equally for both
    // clients, never the visual render loop.
    const ratio=networkRttMs<=240?1:Math.max(.8,1-(networkRttMs-240)/1800);
    paceCredit+=ratio;
    if(paceCredit<1){paceHolding=true;sendState();return;}
    paceCredit-=1;paceHolding=false;
    // Native engine still owns snap, pass, handoff and kick physics.
    if(offenseRole(c)==="guest")
      withGuestNativeMouseInput(c,other,original);
    else original(c,other);
    sendState();
  }
  function moveSelected(p,other){
    if(!isHost())return;
    const punt=ctl()?.rbLivePunt,d=offenseRole(ctl())==="guest"?localDefenseInput:remoteDefense;
    if(!punt || punt.phase!=="return" ||
       p!==(punt.ballCarrier||punt.returner) || !d)return;
    // The receiving HUMAN controls the actual caught returner (who may
    // differ from the original deep returner). Offline punt AI already
    // runs on every other player; no online-specific movement physics.
    const x=clamp(d.x,-1,1),y=clamp(d.y,-1,1),mag=Math.hypot(x,y);
    // -4 is GameMaker's "no tackling target" sentinel, not an engagement.
    const engaged=p.gmltackling!=null && p.gmltackling!==-4 &&
      p.gmltackling!==0;
    if(mag>.15 && !engaged){
      p.gmljdir=point_direction(0,0,x,y);p.gmljforce=Math.min(1,mag);
    }
    if(d.dive){gml_Script_s_set_anim(p,other,5);d.dive=false;}
    if(d.jump){gml_Script_s_set_anim(p,other,10);d.jump=false;}
  }
  function nativeDefenderStep(p,other,original,event){
    const c=ctl(),b=ball(),defense=window.RBDefense;
    // The original GameMaker player step and RBC27 defense-rework code must
    // run unchanged for all defenders; only provide the offline context
    // while processing a defensive player. Never run the CPU offense branch
    // or simulate an extra player step.
    if(!isHost() || p.gmloffense || p.gmldead || !canDefend(c) || !!c.rbLivePunt)
      return original(p,other);
    // Lock BOTH native defender Step stages before the real snap, even
    // if the selection phase is missing or already confirmed.
    if(ballBeforeSnap(b?.gmlstate) || phase?.waiting)return;
    if(!defense || !phase)return original(p,other);
    const ballLive=!!b && !ballBeforeSnap(b.gmlstate) && !b.gmlis_dead;
    const selected=ballLive ? currentSelected() : null;
    const controlled=selected===p;
    const d=controlled?(offenseRole(c)==="guest"?localDefenseInput:remoteDefense):null;
    const saved={selected:defense.selected,controller:defense.controller,
      players:defense.players,liveSnap:defense.liveSnap,
      waitingForSelection:defense.waitingForSelection,
      playing:defense.playing,keys:defense.keys,gamepad:defense.gamepad,
      padStick:defense.padStick};
    const priorRemoteDefender=activeRemoteDefenderKeys;
    const priorLocalDefender=localDefenderNativeStep;
    try{
      // Offline AI uses RBDefense.playing(cont) to distinguish defender logic
      // from the human offensive branch. This scope applies ONLY to this
      // defender's native step, never the match controller, ball or offense.
      defense.playing=cont=>cont===c;
      defense.controller=c;defense.players=selectable();
      defense.waitingForSelection=false;defense.liveSnap=ballLive;
      defense.selected=selected;
      if(controlled){
        localDefenderNativeStep=offenseRole(c)==="guest";
        // A second local H2H tab must not consume the offensive player's
        // pad as defender movement. Native RBDefense also polls a gamepad
        // directly, so keep it behind the same active-tab guard.
        if(localDefenderNativeStep &&
           typeof document.hasFocus==="function" && !document.hasFocus()){
          defense.gamepad=()=>null;
          defense.padStick=()=>({x:0,y:0,mag:0});
        }
        const kx=clamp(d?.keyboardX,-1,1),ky=clamp(d?.keyboardY,-1,1);
        defense.keys={KeyD:kx>0,KeyA:kx<0,KeyS:ky>0,KeyW:ky<0};
        // Guest controller input is already relayed: the host's own
        // gamepad must not move a remotely controlled defender.
        if(offenseRole(c)==="host"){
          // Remote guest keyboard and stick use the existing offline
          // RBDefense steering functions; never sample the host's pad.
          activeRemoteDefenderKeys=d||{keyboardX:0,keyboardY:0};
          const px=clamp(d?.padX,-1,1),py=clamp(d?.padY,-1,1);
          const analog=Math.hypot(px,py);
          defense.gamepad=()=>analog>.20?{gmlslot:-1,gmlaxisl_h:px,
            gmlaxisl_v:py,gmlaxisl_force:analog}:null;
          if(typeof defense.padStick==="function")
            defense.padStick=()=>({x:px,y:py,mag:analog});
        }
        const now=g_pBuiltIn.get_current_time();
        // Process a swipe once during Step 0. Keep the selected defender
        // context active through native Step 2 as well: offline velocity caps,
        // pursuit and collision code all run in that second stage.
        if(event==="StepNormalEvent"){
          if(d && (d.swipeHeld||d.swipeRelease) &&
             Math.hypot(d.swipeDx,d.swipeDy)>=finite(defense.swipeMinPixels,6))
            defense.applySwipe(d.swipeDx,d.swipeDy,now,!d.swipeRelease);
          if(d?.swipeRelease){d.swipeRelease=false;d.swipeHeld=false;}
          if(d?.dive){gml_Script_s_set_anim(p,other,5);d.dive=false;}
          if(d?.jump){gml_Script_s_set_anim(p,other,10);d.jump=false;}
        }
      }
      // The compiled obj_player Step 0 calls RBDefense.steer(p) in the
      // original order, after the genuine route/coverage AI and before
      // collision checks. It also keeps RBC27's pursuit/speed balancing.
      return original(p,other);
    }finally{
      defense.selected=saved.selected;defense.controller=saved.controller;
      defense.players=saved.players;defense.liveSnap=saved.liveSnap;
      defense.waitingForSelection=saved.waitingForSelection;
      defense.playing=saved.playing;defense.keys=saved.keys;
      defense.gamepad=saved.gamepad;defense.padStick=saved.padStick;
      activeRemoteDefenderKeys=priorRemoteDefender;
      localDefenderNativeStep=priorLocalDefender;
    }
  }
  function drawSelected(inst,other) {
    if(!game)return;
    if(livePunt(inst)){
      // Coverage selection is on the KICKING side; the host keeps the
      // offline module's exact rings, the remote kicker mirrors them.
      const ui=!isHost() && localPuntKicker() ? latest?.puntUi : null;
      if(ui && Array.isArray(ui.choices))
        for(const [x,y,selected,preview] of ui.choices){
          const picked=selected || (ui.phase==="select" && preview);
          draw_sprite_ext(inst,YYASSET_REF(0x01000050),0,x,y,
            picked?3.05:2.75,picked?3.05:2.75,0,
            picked?make_color_rgb(255,75,75):global.gmlc_routes_rb,
            ui.phase==="select"?1:picked?.78:.23);
        }
      return;
    }
    if(!canDefend(inst))return;
    const slot=isHost()?(phase?.selected??(selectingDefender()?localPreviewSlot:null)):
      Number.isInteger(localSelection)?localSelection:
      selectingDefender()?(localPreviewSlot??latest?.selected):latest?.selected;
    const choices=selectable();
    if(localDefense()){
      const presnap=isHost()?phase?.waiting:latest?.presnap;
      // Match offline colors, sizes and opacity; keep all five after the snap.
      for(const p of choices)if(instance_exists(p.id))
        draw_sprite_ext(inst,YYASSET_REF(0x01000050),0,p.x,p.y,
          Number(p.gmlinum)===slot?3.05:2.75,Number(p.gmlinum)===slot?3.05:2.75,
          0,Number(p.gmlinum)===slot?make_color_rgb(255,64,64):global.gmlc_routes_rb,
          presnap?1:Number(p.gmlinum)===slot?.6:.3);
    }else if(localOffense()){
      const selected=choices.find(p=>Number(p.gmlinum)===slot);
      if(selected && instance_exists(selected.id))
        draw_sprite_ext(inst,YYASSET_REF(0x01000050),0,selected.x,selected.y,
          3.05,3.05,0,make_color_rgb(255,64,64),.6);
    }
  }
  function browserPad(){
    // Two H2H tabs on the same computer can both see the same physical
    // gamepad. Only the focused browser tab may treat it as local input.
    if(typeof document.hasFocus==="function" && !document.hasFocus())
      return {connected:false,x:0,y:0,aimX:0,aimY:0,
        confirm:false,jump:false,dive:false};
    let pad=null;
    try{
      if(typeof navigator!=="undefined" && typeof navigator.getGamepads==="function")
        pad=Array.from(navigator.getGamepads()||[]).find(p=>p && p.connected!==false);
    }catch(_){}
    if(!pad)return {connected:false,x:0,y:0,aimX:0,aimY:0,
      confirm:false,jump:false,dive:false};
    const axis=i=>clamp(pad.axes?.[i]||0,-1,1);
    const down=i=>!!pad.buttons?.[i]?.pressed;
    let x=axis(0),y=axis(1);
    if(down(14))x=-1;else if(down(15))x=1;
    if(down(12))y=-1;else if(down(13))y=1;
    if(Math.abs(x)<.22)x=0;
    if(Math.abs(y)<.22)y=0;
    let aimX=axis(2),aimY=axis(3);
    if(Math.abs(aimX)<.22)aimX=0;
    if(Math.abs(aimY)<.22)aimY=0;
    // A / X / right-trigger are native snap/confirm alternatives on pads.
    return {connected:true,x,y,aimX,aimY,confirm:down(0)||down(2)||down(7),
      jump:down(0),dive:down(1),lob:down(3),bullet:down(1),scramble:down(5)};
  }
  function sendGuestKey(code,pressed,source="keyboard"){
    if(!game || isHost() || !localOffense() ||
       !Object.prototype.hasOwnProperty.call(nativeKeys,code))return;
    const own=guestKeySources[source],other=guestKeySources[
      source==="keyboard"?"gamepad":"keyboard"];
    if(!own)return;
    const was=own.has(code)||other.has(code);
    if(pressed)own.add(code);else own.delete(code);
    const is=own.has(code)||other.has(code);
    if(was!==is)
      broadcast({type:"offense-key",code,down:is,
        play:latest?.play,seq:++guestKeySequence},true);
  }
  function guestVirtualConfirm(pressed,source="keyboard",code="Space"){
    if(!game || isHost() || !localOffense())return;
    const set=guestConfirmSources[source];if(!set)return;
    if(pressed)set.add(code);else set.delete(code);
    const next=guestConfirmSources.keyboard.size>0 ||
      guestConfirmSources.gamepad.size>0;
    // Only latch a pointer press when native offense is actually accepting
    // it. Before this fix, pressing A during the defensive countdown latched
    // the button without sending any event, so offense stayed unresponsive.
    // Native punts consume Space as a key and do not use mouse confirmation.
    if(latest?.punt || latest?.presnap || ![0,1,2].includes(Number(latest?.kicking)) ||
       Number(latest?.state)!==2 || pointer.down){
      if(virtualConfirmHeld){
        virtualConfirmHeld=false;
        broadcast({type:"offense-pointer",down:false,press:0,release:1,
          padConfirm:false,play:latest?.play,seq:++pointerSeq},true);
      }
      return;
    }
    if(next===virtualConfirmHeld)return;
    virtualConfirmHeld=next;
    const view=latest?.view||camera(),width=Math.max(1,finite(view.w,853)),
      height=Math.max(1,finite(view.h,480));
    const withinX=pointer.x>=finite(view.x) &&
      pointer.x<=finite(view.x)+width;
    const withinY=pointer.y>=finite(view.y) &&
      pointer.y<=finite(view.y)+height;
    const padConfirm=source==="gamepad";
    const snapStage=[0,18].includes(Number(latest?.ball?.[3]));
    // Native GameMaker only begins a play when the held cursor is near
    // the actual football, NOT the middle of the camera. Anchor initial
    // controller press to the authoritative host ball position.
    if(padConfirm && next && snapStage && Array.isArray(latest?.ball)){
      controllerAim.normX=clamp((finite(latest.ball[0])-finite(view.x))/width,0,1);
      controllerAim.normY=clamp((finite(latest.ball[1])-finite(view.y))/height,0,1);
    }
    const normX=padConfirm?controllerAim.normX:
      withinX?clamp((pointer.x-finite(view.x))/width,0,1):.5;
    const normY=padConfirm && next && snapStage?
      Math.min(controllerAim.normY,.49):
      padConfirm?controllerAim.normY:
      withinY?clamp((pointer.y-finite(view.y))/height,0,1):.5;
    broadcast({type:"offense-pointer",
      x:finite(view.x)+normX*width,y:finite(view.y)+normY*height,
      normX,normY,down:next,press:next?1:0,release:next?0:1,
      padConfirm:padConfirm&&next,play:latest?.play,seq:++pointerSeq},true);
  }
  function pollGuestPad(){
    if(!game)return;
    const pad=browserPad(),lobPressed=!!pad.lob&&!guestLobHeld,
      bulletPressed=!!pad.bullet&&!guestBulletHeld,
      scramblePressed=!!pad.scramble&&!guestScrambleHeld;
    guestLobHeld=!!pad.lob;guestBulletHeld=!!pad.bullet;
    guestScrambleHeld=!!pad.scramble;
    if(!isHost() && lobPressed && localTimeoutAllowed()){
      requestNativeTimeout();return pad;
    }
    if(!isHost() && localOffense()){
      if(!latest?.presnap && !latest?.punt &&
         Number(latest?.kicking)===0 && Number(latest?.ball?.[3])===2){
        if(lobPressed)broadcast({type:"offense-pass-action",action:"lob",play:latest.play},true);
        if(bulletPressed)broadcast({type:"offense-pass-action",action:"bullet",play:latest.play},true);
         if(scramblePressed)broadcast({type:"offense-pass-action",action:"qb-scramble",play:latest.play},true);
      }
      // Scrimmage/FG/PAT uses the original mouse press/release path.
      // Sending Space as well could make GameMaker consume the same A press
      // in two unrelated input branches. Native punt is keyboard-only.
      sendGuestKey("Space",!!latest?.punt && pad.confirm,"gamepad");
      guestVirtualConfirm(pad.confirm,"gamepad","Space");
      // Do not feed offensive stick input into the defense/selection paths
      // before the real snap. Preserve directional keys after the snap.
      const live=!latest?.presnap && !ballBeforeSnap(latest?.ball?.[3]);
      const scrimmage=!latest?.presnap && !latest?.punt && !latest?.menu &&
        Number(latest?.state)===2 && Number(latest?.kicking)===0;
      const bs=Number(latest?.ball?.[3]);
      // B/Circle is the native handoff button before the snap (bullet
      // toggle only while aiming). Do not require the host to have a pad.
      if(scrimmage && bs===0 && bulletPressed)
        broadcast({type:"offense-pass-action",action:"handoff",play:latest.play},true);
      // Native runner uses directional flicks, including the right stick.
      // Relay these reliably and only while a runner actually holds the ball.
      if(scrimmage && bs===5){
        const x=pad.aimX||pad.x,y=pad.aimY||pad.y;
        const dir=Math.max(Math.abs(x),Math.abs(y))<.55?"":
          Math.abs(y)>=Math.abs(x)?(y<0?"up":"down"):(x<0?"left":"right");
        if(dir && dir!==guestRunPadDirection)
          broadcast({type:"offense-pass-action",action:"runner-flick",
            dx:dir==="left"?-1:dir==="right"?1:0,
            dy:dir==="up"?-1:dir==="down"?1:0,play:latest.play},true);
        guestRunPadDirection=dir;
      }else guestRunPadDirection="";
      // Keep keyboard-driven punt controls, but do not double a runner
      // flick by also sending synthetic directional key presses.
      sendGuestKey("ArrowLeft",live && !!latest?.punt && pad.x<-.25,"gamepad");
      sendGuestKey("ArrowRight",live && !!latest?.punt && pad.x>.25,"gamepad");
      sendGuestKey("ArrowUp",live && !!latest?.punt && pad.y<-.25,"gamepad");
      sendGuestKey("ArrowDown",live && !!latest?.punt && pad.y>.25,"gamepad");
      if(!latest?.punt && Number(latest?.kicking)===0 &&
         Number(latest?.state)===2 && [0,1,2,18].includes(bs) && (pad.aimX || pad.aimY)){
        // The guest's right stick drives the ORIGINAL native mouse aiming
        // pointer; GameMaker on the host remains in charge of throwing.
        controllerAim.normX=clamp(controllerAim.normX+pad.aimX*.055,0,1);
        controllerAim.normY=clamp(controllerAim.normY+pad.aimY*.055,0,1);
        const view=latest.view||camera();
        broadcast({type:"offense-pointer",
          x:finite(view.x)+controllerAim.normX*finite(view.w,853),
          y:finite(view.y)+controllerAim.normY*finite(view.h,480),
          normX:controllerAim.normX,normY:controllerAim.normY,
          down:virtualConfirmHeld||pointer.down,press:0,release:0,
          padConfirm:virtualConfirmHeld,play:latest.play,seq:++pointerSeq});
      }
    }
    return pad;
  }
  function defenderInput(reliable=false) {
    if (!game || !localDefense())return;
    const c=ctl();if(!canDefend(c) && !livePunt(c))return;
    const x=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0);
    const y=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0);
    const pad=browserPad(),moveX=clamp(x+pad.x,-1,1),
      moveY=clamp(y+pad.y,-1,1);
    const d={x:moveX||pointerVector.x,y:moveY||pointerVector.y,
      keyboardX:moveX,keyboardY:moveY,
      padX:pad.x,padY:pad.y,swipeDx:defenderSwipe.dx,
      swipeDy:defenderSwipe.dy,swipeHeld:defenderSwipe.held,
      swipeRelease:defenderSwipe.release,
      play:isHost()?playId:latest?.play};
    // Native player selection remains a pre-snap operation, now accessible
    // using the existing defender circles without a touch screen.
    if(selectingDefender()){
      const axis=Math.abs(pad.x)>Math.abs(pad.y)?pad.x:pad.y;
      if(Math.abs(axis)<.35)padSelectLatched=false;
      else if(!padSelectLatched){
        cycleDefenderPreview(axis<0?-1:1);
        padSelectLatched=true;
      }
      if(pad.confirm && !lastPadJump)confirmDefenderPreview();
      lastPadJump=pad.jump;lastPadDive=pad.dive;
      return;
    }
    padSelectLatched=false;
    if(defenderPreSnap()){
      // A selection may already be confirmed, but no keyboard, stick,
      // swipe, dive or jump can move the defense until the actual snap.
      // Drop stale swipe deltas so they cannot fire on the first live frame.
      pointerVector={x:0,y:0};
      defenderSwipe={dx:0,dy:0,held:false,release:false};
      lastPadJump=pad.jump;lastPadDive=pad.dive;
      if(isHost())localDefenseInput=null;
      return;
    }
    // Send one-shot buttons once, not a repeated action every 50 ms.
    if(pad.jump && !lastPadJump){
      if(isHost()){
        localDefenseInput=localDefenseInput||{x:0,y:0};
        localDefenseInput.jump=true;
      }else broadcast({type:"defender-action",action:"jump",play:d.play},true);
    }
    if(pad.dive && !lastPadDive){
      if(isHost()){
        localDefenseInput=localDefenseInput||{x:0,y:0};
        localDefenseInput.dive=true;
      }else broadcast({type:"defender-action",action:"dive",play:d.play},true);
    }
    lastPadJump=pad.jump;lastPadDive=pad.dive;
    if(isHost())localDefenseInput={...(localDefenseInput||{}),...d};
    else{
      // Persistent movement doesn't need twenty identical packets per second.
      // Releases are reliable and sequence-ordered to prevent a stuck defender.
      const signature=[d.x,d.y,d.keyboardX,d.keyboardY,d.swipeDx,
        d.swipeDy,d.swipeHeld,d.swipeRelease,d.play].join(":");
      const now=performance.now();
      if(reliable || signature!==lastDefenderSignature || now-lastDefenderSentAt>=180){
        lastDefenderSignature=signature;lastDefenderSentAt=now;
        broadcast({type:"defender-input",...d,seq:++defenderSeq},
          reliable || d.swipeRelease);
      }
    }
    if(defenderSwipe.release)
      defenderSwipe={dx:0,dy:0,held:false,release:false};
  }
  // The guest doesn't run native gameplay, so GameMaker's timeout-button
  // Step is not a reliable touch dispatcher. Hit-test the EXISTING sprite in
  // native GUI coordinates and send the same real native action directly.
  function hitTimeoutControl(ev){
    if(ev.type!=="pointerdown" || !localTimeoutAllowed())return false;
    const rect=document.getElementById("canvas")?.getBoundingClientRect();
    if(!rect?.width || !rect.height || typeof display_get_gui_width!=="function")
      return false;
    const x=(ev.clientX-rect.left)/rect.width*display_get_gui_width();
    const y=(ev.clientY-rect.top)/rect.height*display_get_gui_height();
    const sprite=YYASSET_REF(0x01000059);
    return timeoutButtons().some(btn=>{
      if(!btn || btn.gmldead || btn.visible===false)return false;
      const width=Math.max(96,finite(btn.sprite_width),
        typeof sprite_get_width==="function"?finite(sprite_get_width(sprite)):0);
      const height=Math.max(30,finite(btn.sprite_height),
        typeof sprite_get_height==="function"?finite(sprite_get_height(sprite)):0);
      // Include the existing STOP CLOCK text beside the sprite; GameMaker's
      // built-in button hitbox excludes part of its own visible label.
      return x>=finite(btn.x)-8 && y>=finite(btn.y)-12 &&
        x<=finite(btn.x)+width+12 && y<=finite(btn.y)+height+16;
    });
  }
  function requestNativeTimeout(){
    if(!localTimeoutAllowed())return false;
    if(!isHost()){
      if(!latest?.timeoutAction)return false;
      timeoutPendingAt=performance.now();timeoutPendingPlay=latest.play;
      for(const b of timeoutButtons())if(b)b.visible=false;
      broadcast({type:"native-timeout",action:latest.timeoutAction,
        play:latest.play,team:0},true);
      return true;
    }
    const action=timeoutCallbacks.has("gml_Script_s_do_timeout")?
      "gml_Script_s_do_timeout":timeoutCallbacks.keys().next().value;
    const callback=timeoutCallbacks.get(action);
    const c=ctl();
    if(!c || typeof callback!=="function")return false;
    withTimeoutTeam(c,1,()=>callback(c,c));
    syncGuestTimeoutButton();
    sendState(true,true);
    return !!c.gmltimeout_called;
  }
  function hitPauseControl(ev){
    if(!game || !ready() || !nativeMatchRoom() || ev.type!=="pointerdown")return false;
    const rect=document.getElementById("canvas")?.getBoundingClientRect();
    if(!rect?.width || !rect.height || typeof display_get_gui_width!=="function")return false;
    const gx=(ev.clientX-rect.left)/rect.width*display_get_gui_width();
    const gy=(ev.clientY-rect.top)/rect.height*display_get_gui_height();
    // Original s_pause_btn_init: x=GUI width/2+50, y=8.
    // Expand only the invisible hitbox; the original sprite remains unchanged.
    return Math.abs(gx-(display_get_gui_width()/2+50))<=36 && gy>=0 && gy<=52;
  }
  function captureTimeoutPointer(ev){
    if(hitTimeoutControl(ev) && requestNativeTimeout()){
      ev.rbH2HTimeoutHandled=true;
      if(ev.cancelable)ev.preventDefault();
      ev.stopImmediatePropagation?.();
    }
  }
  // Capture at the document level so the existing GameMaker canvas/HUD,
  // fullscreen wrappers, and overlays cannot swallow STOP CLOCK clicks.
  document.addEventListener?.("pointerdown",captureTimeoutPointer,true);
  function onPointer(ev) {
    if(!game || !ready() || ev.rbH2HTimeoutHandled)return;
    // Guest secondary touch changes the pass mode without releasing the main aim.
    if(!isHost() && localOffense() && ev.pointerType==="touch" && ev.isPrimary===false){
      if(ev.type==="pointerup" && pointer.down && !latest?.presnap &&
         Number(latest?.kicking)===0 && Number(latest?.ball?.[3])===2)
        broadcast({type:"offense-pass-action",action:window.rb_passing_style?.()==="new"?"touch-cycle":"bullet",play:latest.play},true);
      return;
    }
    if(hitTimeoutControl(ev) && requestNativeTimeout()){
      pointerOnUI=false;
      if(ev.cancelable)ev.preventDefault();
      ev.stopImmediatePropagation?.();
      return;
    }
    if(hitPauseControl(ev)){
      pointerOnUI=true;
      if(ev.cancelable)ev.preventDefault();
      ev.stopImmediatePropagation?.(); // No second native pause click.
      requestPauseToggle();
      return;
    }
    if(Number(ctl()?.gmlstate)===10)return;
    if(ev.type==="pointerdown")pointerOnUI=!!choiceMenu || hitNativeUI(ev);
    if(pointerOnUI){
      if(ev.type==="pointerup" || ev.type==="pointercancel")pointerOnUI=false;
      return;
    }
    const point=gamePoint(ev);
    if(localDefense()){
      if(ev.type==="pointerdown"){
        swipeStart=point;
        defenderSwipe={dx:0,dy:0,held:false,release:false};
        if(isHost()?phase?.waiting:latest?.presnap){
          const choices=selectable(),nearest=choices.map(p=>
            ({p,d:Math.hypot(p.x-point.x,p.y-point.y)})).sort((a,b)=>a.d-b.d)[0];
          if(nearest && nearest.d<46)choose(nearest.p.gmlinum);
        }
      }
      if(ev.type==="pointermove" && pointer.down && swipeStart){
        const dx=point.x-swipeStart.x,dy=point.y-swipeStart.y,mag=Math.hypot(dx,dy);
        if(mag>3){
          pointerVector={x:dx/mag,y:dy/mag};
          defenderSwipe={dx,dy,held:true,release:false};
          defenderInput();
        }
      }
      if(ev.type==="pointerup" || ev.type==="pointercancel"){
        if(swipeStart){
          const dx=point.x-swipeStart.x,dy=point.y-swipeStart.y;
          defenderSwipe={dx,dy,held:false,release:Math.hypot(dx,dy)>=6};
          defenderInput(true);
        }
        swipeStart=null;pointerVector={x:0,y:0};
        defenderSwipe={dx:0,dy:0,held:false,release:false};
      }
    } else if (!isHost()){
      if(ev.type==="pointerdown")try{ev.target?.setPointerCapture?.(ev.pointerId);}catch(_){}
      const prev=pointer.down,releasedPointer=ev.type==="pointerup" || ev.type==="pointercancel";
      pointer={x:point.x,y:point.y,
        down:ev.type==="pointerdown"?true:releasedPointer?false:prev,
        press:ev.type==="pointerdown"?1:0,release:releasedPointer?1:0};
      // Capture a complete runner swipe separately from the pass-aim
      // pointer stream: a quick press/release may occur within one host tick.
      const running=!latest?.presnap && !latest?.punt && !latest?.menu &&
        Number(latest?.state)===2 && Number(latest?.kicking)===0 &&
        Number(latest?.ball?.[3])===5;
      if(ev.type==="pointerdown"){
        guestRunPointerStart=running?{x:point.x,y:point.y,play:latest.play}:null;
        // Resolve the tap against the RB the guest actually sees, rather than
        // the host camera's slightly newer world coordinates.
        if(!latest?.presnap && !latest?.punt && !latest?.menu &&
           Number(latest?.state)===2 && Number(latest?.kicking)===0 &&
           Number(latest?.ball?.[3])===0){
          const rb=players().find(p=>p.gmloffense && !p.gmldead &&
            Number(p.gmlposition)===2 && Math.hypot(point.x-p.x,point.y-p.y)<20);
          if(rb)broadcast({type:"offense-pass-action",action:"handoff",play:latest.play},true);
        }
      }
      if(releasedPointer && guestRunPointerStart){
        const start=guestRunPointerStart;guestRunPointerStart=null;
        const dx=point.x-start.x,dy=point.y-start.y;
        if(ev.type==="pointerup" && running && start.play===latest.play && Math.hypot(dx,dy)>20)
          broadcast({type:"offense-pass-action",action:"runner-flick",dx,dy,play:latest.play},true);
      }
      // Transform screen coordinates against the host's authoritative camera.
      const rect=document.getElementById("canvas")?.getBoundingClientRect();
      const normX=rect?.width?clamp((ev.clientX-rect.left)/rect.width,0,1):.5;
      const normY=rect?.height?clamp((ev.clientY-rect.top)/rect.height,0,1):.5;
      const packet={type:"offense-pointer",...pointer,normX,normY,
        padConfirm:false,down:pointer.down||virtualConfirmHeld,
        press:ev.type==="pointerdown"&&!virtualConfirmHeld?1:0,
        release:releasedPointer&&!virtualConfirmHeld?1:0,
        play:latest?.play,seq:++pointerSeq};
      // Reliable down/up prevents dropped release from sticking the QB's aim.
      broadcast(packet,ev.type==="pointerdown" || releasedPointer);
    }
    if(ev.type==="pointerdown")pointer.down=true;
    if(ev.type==="pointerup" || ev.type==="pointercancel")pointer.down=false;
    pointer.x=point.x;pointer.y=point.y;
  }
  function onKey(ev,pressed) {
    if(!game || !ready())return;
    const key=ev.code||ev.key;
    if(pressed && key==="KeyP"){
      ev.preventDefault();ev.stopImmediatePropagation();
      requestPauseToggle();return;
    }
    if(Number(ctl()?.gmlstate)===10)return;
    if(selectingDefender()){
      if(pressed && !ev.repeat){
        if(/^(Arrow(Up|Left)|Key[WA])$/.test(key))
          cycleDefenderPreview(-1);
        else if(/^(Arrow(Down|Right)|Key[SD])$/.test(key))
          cycleDefenderPreview(1);
        else if(/^(Space|Enter|KeyX)$/.test(key))
          confirmDefenderPreview();
      }
      ev.preventDefault();ev.stopImmediatePropagation?.();
      return;
    }
    if(!isHost() && localOffense() && Object.prototype.hasOwnProperty.call(nativeKeys,key)){
      sendGuestKey(key,pressed,"keyboard");
      if(key==="Space" || key==="Enter")
        guestVirtualConfirm(pressed,"keyboard",key);
      ev.preventDefault();ev.stopImmediatePropagation?.();
      return;
    }
    if (!/^(Arrow(Up|Down|Left|Right)|Key[WASD])$/.test(key)) {
      if(localDefense() && defenderPreSnap() &&
         /^(Space|KeyJ|KeyX|KeyK)$/.test(key)){
        ev.preventDefault();ev.stopImmediatePropagation?.();
        return;
      }
      if (pressed && localDefense() && /^(Space|KeyJ)$/.test(key)) {
        if(isHost()){localDefenseInput=localDefenseInput||{x:0,y:0};localDefenseInput.jump=true;}
        else broadcast({type:"defender-action",action:"jump",play:latest?.play});
      }
      if (pressed && localDefense() && /^(KeyX|KeyK)$/.test(key)) {
        if(isHost()){localDefenseInput=localDefenseInput||{x:0,y:0};localDefenseInput.dive=true;}
        else broadcast({type:"defender-action",action:"dive",play:latest?.play});
      }
      return;
    }
    if(!localDefense())return;
    if(defenderPreSnap()){
      delete keys[key];
      ev.preventDefault();ev.stopImmediatePropagation?.();
      return;
    }
    if(pressed)keys[key]=true;else delete keys[key];
    ev.preventDefault();ev.stopImmediatePropagation();
    defenderInput(!pressed);
  }
  function receive(msg,channel) {
    if(!game || !msg || typeof msg.type!=="string")return;
    if(msg.type==="native-state" && !isHost() &&
      (channel==="controls" || channel==="events"))applyState(msg);
    if(msg.type==="native-guest-render-ready" && isHost() && channel==="events"){
      guestSceneReady=true;tryRelease();return;
    }
    if(msg.type==="native-release" && !isHost() && channel==="events"){
      released=true;showLoading(false);return;
    }
    if(msg.type==="native-client-ready" && isHost() && channel==="events"){
      // A reliable full snapshot catches the guest up after room transitions
      // even when the lossy movement channel dropped its first packets.
      sendState(true,true);
    }
    if(msg.type==="native-game-finished" && !isHost() && channel==="events"){
      finishNative(false,msg.results);
      return;
    }
    if(msg.type==="native-game-quit" && channel==="events"){
      quitNative(false);
      return;
    }
    if(msg.type==="native-pause-request" && isHost() && channel==="events"){
      requestPauseToggle();
      return;
    }
    if(!isHost())return;
    if(msg.type==="offense-decision" && channel==="events"){
      executeDecision(msg.action,msg.token,"guest");
      return;
    }
    if(msg.type==="offense-key" && channel==="events" &&
       offenseRole(ctl())==="guest" && (msg.play===playId || !msg.play)){
      const code=String(msg.code||"");
      if(!Object.prototype.hasOwnProperty.call(nativeKeys,code))return;
      if(!Number.isFinite(Number(msg.seq)) ||
         Number(msg.seq)<=receivedGuestKeySequence)return;
      receivedGuestKeySequence=Number(msg.seq);
      // No snap/confirm queued while the host is giving defense time.
      if(waiting(ctl())){remoteKeysHeld.delete(code);remoteKeysPressed.delete(code);return;}
      if(msg.down){
        if(!remoteKeysHeld.has(code))remoteKeysPressed.add(code);
        remoteKeysHeld.add(code);
      }else{
        // A short key tap must survive until the native carrier step.
        remoteKeysHeld.delete(code);
      }
      return;
    }
    if(msg.type==="native-timeout" && channel==="events"){
      remoteTimeout(msg.action,msg.play,msg.team);
      return;
    }
    if(msg.type==="defender-select" && msg.play===playId &&
      offenseRole(ctl())==="host")choose(msg.slot,true);
    if(msg.type==="defender-input" && msg.play===playId &&
      offenseRole(ctl())==="host" &&
      (!phase?.waiting || livePunt(ctl())) && !defenderPreSnap()){
      if(Number.isFinite(Number(msg.seq)) && Number(msg.seq)<=receivedDefenderSeq)return;
      if(Number.isFinite(Number(msg.seq)))receivedDefenderSeq=Number(msg.seq);
      remoteDefense={x:clamp(msg.x,-1,1),y:clamp(msg.y,-1,1),
        keyboardX:clamp(msg.keyboardX,-1,1),keyboardY:clamp(msg.keyboardY,-1,1),
        padX:clamp(msg.padX,-1,1),padY:clamp(msg.padY,-1,1),
        swipeDx:clamp(msg.swipeDx,-2000,2000),swipeDy:clamp(msg.swipeDy,-2000,2000),
        swipeHeld:!!msg.swipeHeld,swipeRelease:!!msg.swipeRelease,
        jump:!!remoteDefense?.jump,dive:!!remoteDefense?.dive};
    }
    if(msg.type==="defender-action" && msg.play===playId &&
      (msg.action==="jump" || msg.action==="dive") &&
      offenseRole(ctl())==="host" &&
      (!phase?.waiting || livePunt(ctl())) && !defenderPreSnap()) {
      if(!remoteDefense)remoteDefense={x:0,y:0,jump:false,dive:false};
      remoteDefense[msg.action]=true;
    }
    if(msg.type==="offense-pass-action" && channel==="events" &&
       offenseRole(ctl())==="guest" && msg.play===playId){
      const c=ctl(),b=ball(),bs=Number(b?.gmlstate);
      if(!waiting(c) && !pauseStarted && !choiceMenu && !livePunt(c) &&
         Number(c?.gmlstate)===2 && Number(c?.gmlkicking)===0){
        if(bs===2 && msg.action==="lob")remotePointer.lob=!remotePointer.lob;
        if(bs===2 && msg.action==="bullet")remotePointer.bullet=!remotePointer.bullet;
        if(bs===2 && msg.action==="touch-cycle")remotePointer.touchCycles=Math.min(12,(remotePointer.touchCycles||0)+1);
        if(bs===2 && msg.action==="qb-scramble")remotePointer.scramble=true;
        if(bs===0 && msg.action==="handoff")remotePointer.handoff=true;
        if(bs===5 && msg.action==="runner-flick"){
          const dx=clamp(msg.dx,-2000,2000),dy=clamp(msg.dy,-2000,2000),mag=Math.hypot(dx,dy);
          if(mag>0 && b.gmlholder)
            remotePointer.runnerFlick={x:2*dx/mag,y:2*dy/mag,holder:b.gmlholder};
        }
      }
      return;
    }
    if(msg.type==="offense-pointer" && offenseRole(ctl())==="guest" &&
      (channel==="controls" || channel==="events") &&
      (!msg.play || msg.play===playId)){
      // An early press while the defender is still choosing must not be
      // played back as a surprise snap when the countdown ends.
      if(waiting(ctl())){
        remotePointer.down=false;remotePointer.press=0;remotePointer.release=0;
        return;
      }
      if(Number.isFinite(Number(msg.seq)) && Number(msg.seq)<=receivedPointerSeq)return;
      if(Number.isFinite(Number(msg.seq)))receivedPointerSeq=Number(msg.seq);
      const view=camera();
      if(Number.isFinite(Number(msg.normX)))remotePointer.normX=clamp(msg.normX,0,1);
      if(Number.isFinite(Number(msg.normY)))remotePointer.normY=clamp(msg.normY,0,1);
      if(typeof msg.padConfirm==="boolean")remotePointer.padConfirm=msg.padConfirm;
      remotePointer.x=Number.isFinite(Number(msg.normX))?
        view.x+clamp(msg.normX,0,1)*view.w:clamp(msg.x,-10000,10000);
      remotePointer.y=Number.isFinite(Number(msg.normY))?
        view.y+clamp(msg.normY,0,1)*view.h:clamp(msg.y,-10000,10000);
      remotePointer.down=!!msg.down;
      // Preserve a short RB tap even if its release reaches us before the
      // next native Step. Validate the target against the host formation.
      if(msg.press && Number(ball()?.gmlstate)===0 && Number(ctl()?.gmlkicking)===0 &&
         !remotePointer.padConfirm && guestHandoffTarget(ball()))
        remotePointer.handoff=true;
      if(msg.press)remotePointer.press++;
      if(msg.release)remotePointer.release++;
    }
  }
  function patch(name,event,wrapper){
    const obj=byName(name);
    if(!obj||typeof obj[event]!=="function")throw Error("Missing native "+name+"."+event);
    const old=obj[event];
    obj[event]=function(inst,other){return wrapper.call(this,inst,other,old);};
  }
  // Keep the real native menus. Only their owning offense may execute actions;
  // the guest sends reliable, token-bound decisions instead of GUI coordinates.
  function wrapScript(name,wrapper){
    const original=window[name];
    if(typeof original!=="function")return null;
    const wrapped=function(){return wrapper.call(this,original,...arguments);};
    window[name]=wrapped;
    if(Array.isArray(JSON_game.Scripts))
      for(let i=0;i<JSON_game.Scripts.length;i++)
        if(JSON_game.Scripts[i]===original)JSON_game.Scripts[i]=wrapped;
    return original;
  }
  // Online is a native exhibition match. Its s_force_kick_direction already
  // owns the actual Q1/Q2/Q3/Q4 facing and yardage sign. Do NOT turn on the
  // separate dynasty-only RBDefense.bothDirection (its Q3/Q4 mapping differs).
  // Changing gmldrivedir after native formation construction reverses gains,
  // sacks, defensive alignment and even end-zone detection.
  // Leave the native engine's drive-direction code completely authoritative.
  function enableMatchDirection(m){
    if(!game || game.settings?.direction!=="both" || m?.gmlmap_options==null)return;
    const map=m.gmlmap_options,key="exh_op_drivedir";
    priorExhibitionDrive={map,key,
      exists:typeof ds_map_exists==="function" && ds_map_exists(map,key),
      value:ds_map_find_value(map,key)};
    ds_map_set(map,key,0);
  }
  function restoreMatchDirection(){
    const saved=priorExhibitionDrive;
    priorExhibitionDrive=null;
    if(!saved)return;
    try{
      if(saved.exists)ds_map_set(saved.map,saved.key,saved.value);
      else if(typeof ds_map_delete==="function")ds_map_delete(saved.map,saved.key);
    }catch(e){console.warn("[H2H] Restore native drive option:",e);}
  }
  const decisionScripts=new Map(), decisionCallbacks=new Map();
  const directKickActions=new Set(["btn_match_kick","btn_match_gofor1pt","btn_match_goforit"]);
  let decisionDepth=0;
  function directKickAllowed(c,b,action){
    if(!game || !released || matchFinished || pauseStarted || !c || choiceMenu ||
       Number(c.gmlstate)!==2 || !b || livePunt(c) ||
       finite(Number(c.gmlpossession)===1?c.gmltimeouts_p2:c.gmltimeouts)<=0)
      return false;
    if(action==="btn_match_goforit")
      return [1,2].includes(Number(c.gmlkicking)) && entities(0x0c).some(p=>p&&!p.gmldead);
    return Number(c.gmlkicking)===0 && Number(b.gmlstate)===0 &&
      (action==="btn_match_gofor1pt"?Number(c.gmldown)===6:Number(c.gmldown)===4);
  }
  // Native timeout callbacks vary by GameMaker build. Wrap only *actions*,
  // never the game's counter, drawing, or initialization functions.
  const timeoutCallbacks=new Map();
  // The compiled runner has exactly one native timeout action.
  for(const script of ["gml_Script_s_do_timeout"]){
    if(typeof window[script]!=="function")continue;
    const original=window[script];
    timeoutCallbacks.set(script,original);
    wrapScript(script,function(old,inst,other,...args){
      if(!game)return old.call(this,inst,other,...args);
      // The timeout button has already authorized this request BEFORE we
      // temporarily assign the defending team as native possession. Do not
      // reject the action just because that temporary switch flips the role.
      if(authorizedTimeoutDepth)return old.call(this,inst,other,...args);
      if(!localTimeoutAllowed())return;
      return requestNativeTimeout();
    });
  }
  // Explicitly route native count/update calls to the requesting team.
  // Outside a timeout action, native half-time resets and offline play are unchanged.
  wrapScript("gml_Script_s_count_timeouts",function(old,...args){
    if(game && timeoutTeamOverride!==null){
      const c=ctl();return finite(timeoutTeamOverride===0?c?.gmltimeouts:c?.gmltimeouts_p2);
    }
    return old.apply(this,args);
  });
  wrapScript("gml_Script_s_update_timeouts",function(old,inst,other,delta){
    if(game && timeoutTeamOverride!==null){
      const c=ctl();if(!c)return;
      const key=timeoutTeamOverride===0?"gmltimeouts":"gmltimeouts_p2";
      c[key]=Math.max(0,finite(c[key])+finite(delta));return;
    }
    return old.call(this,inst,other,delta);
  });
  function remoteTimeout(action,requestedPlay,team){
    if(!isHost() || !game || typeof timeoutCallbacks.get(action)!=="function" ||
       requestedPlay!==playId || Number(team)!==0)return false;
    const c=ctl();
    if(!timeoutWindow(c,ball(),0))return false;
    withTimeoutTeam(c,0,()=>timeoutCallbacks.get(action)(c,c));
    syncGuestTimeoutButton();
    sendState(true,true);
    return !!c.gmltimeout_called;
  }
  function registerDecision(name,original,index,globalName){
    if(typeof original!=="function" || decisionCallbacks.has(name))return;
    if(index>=0)decisionScripts.set(100000+index,name);
    decisionCallbacks.set(name,original);
    const wrapper=function(old,inst,other,...args){
      if(!game || (isHost() && decisionDepth))return old.call(this,inst,other,...args);
      if(!localOffense())return;
      const direct=name==="s_do_audible" || directKickActions.has(name);
      const token=direct?(isHost()?playId:latest?.play):choiceMenu?.id;
      if(isHost())return executeDecision(name,token,"host");
      if(name==="s_do_audible" && !localAudibleAllowed())return;
      broadcast({type:"offense-decision",action:name,token},true);
    };
    if(globalName && window[globalName]===original)wrapScript(globalName,wrapper);
    else if(index>=0)JSON_game.Scripts[index]=function(...args){return wrapper.call(this,original,...args);};
  }
  for(const name of ["btn_response_kick_no","btn_response_punt_yes","btn_response_fg_yes",
    "btn_response_1pt","btn_response_2pt","s_do_audible",...directKickActions]){
    const globalName="gml_Script_"+name,original=window[globalName];
    registerDecision(name,original,JSON_game.Scripts?.indexOf(original)??-1,globalName);
  }
  // Resolve the native onside popup callbacks by their actual script IDs.
  // Native builds can use different yes/no names, so do not hard-code them.
  function onsideChoice(args){
    if(args.slice(0,4).some(value=>typeof value==="string" && /on[\s-]*side/i.test(value)))return true;
    return args.slice(4,6).some(id=>/on[\s_-]*side/i.test(JSON_game.Scripts?.[Number(id)-100000]?.name||""));
  }
  function registerOnsideChoices(args){
    for(const id of args.slice(4,6)){
      const index=Number(id)-100000;
      if(!Number.isInteger(index) || index<0 || decisionScripts.has(Number(id)))continue;
      const original=JSON_game.Scripts?.[index];
      if(typeof original!=="function")continue;
      const globalName=original.name;
      registerDecision("onside-choice:"+id,original,index,globalName);
    }
  }
  function onsideOwner(c){
    // The kicking team is the team that just scored, even if native
    // commentary has already advanced possession to the receiving team.
    const score=c?.gmlteam_score,previous=game?.lastRecordedScore;
    const changed=Array.isArray(score) && Array.isArray(previous)?
      [0,1].filter(side=>Number(score[side])>Number(previous[side])):[];
    const team=changed.length===1?changed[0]:game?.lastScoringTeam;
    return team===0?"guest":team===1?"host":offenseRole(c);
  }
  function executeDecision(action,token,role){
    const c=ctl(),callback=decisionCallbacks.get(action);
    if(!isHost() || !c || !callback || Number(c.gmlstate)===10)return false;
    const owner=(action==="s_do_audible" || directKickActions.has(action))?
      offenseRole(c):(choiceMenu?.owner ?? offenseRole(c));
    if(owner!==role)return false;
    if(action==="s_do_audible"){
      if(token!==playId || !audibleOpportunity(c,ball()) || audibleCount(c)<=0)return false;
    }else if(directKickActions.has(action)){
      if(token!==playId || !directKickAllowed(c,ball(),action))return false;
    }else{
      if(!choiceMenu || token!==choiceMenu.id || !choiceMenu.actions.includes(action))return false;
      choiceMenu=null;nativeChoicePopupId=null;clearMessage(); // one authoritative choice
    }
    remotePointer={x:1300,y:300,normX:.5,normY:.5,down:false,press:0,release:0};
    receivedPointerSeq=-1;
    if(typeof mouse_clear==="function")mouse_clear(1);
    // Direct fourth-down buttons call the native FG/punt response without
    // a popup. Authorize the outer action once, including its nested callback.
    decisionDepth++;
    try{callback(c,c);}finally{decisionDepth--;}
    // Punt action replaces the ball before the next controller Step. Include
    // its new ID in the reliable decision packet to avoid double formation
    // construction when the guest receives the first live punt state.
    if(c.rbLivePunt && ball()){
      playId="punt:"+ball().id;phase=null;clearMessage();
      remoteDefense=null;localSelection=null;localPreviewSlot=null;padSelectLatched=false;
    localDefenseInput=null;pointerVector={x:0,y:0};
        swipeStart=null;defenderSwipe={dx:0,dy:0,held:false,release:false};
        receivedDefenderSeq=-1;
    }
    if(action==="s_do_audible" || action==="btn_match_goforit"){
      phase=null;playId="";
      newPhase(c,ball());
    }else if([1,2].includes(Number(c.gmlkicking))){
      phase=null;clearMessage();
      playId="kick:"+String(ball()?.id??"");
      localDefenseInput=null;remoteDefense=null;localSelection=null;
    }else if(phase?.waiting)phase.since=performance.now();
    syncAudibleButton();
    syncGuestTimeoutButton();
    sendState(true,true);
    return true;
  }
  function hideDefensiveChoice(){
    if(!game || !localDefense() || !choiceMenu || nativeChoicePopupId==null)return;
    let popup=entities(0x4f).find(p=>p.id===nativeChoicePopupId ||
      p===nativeChoicePopupId);
    if(!popup && typeof yyInst==="function"){
      try{popup=yyInst(ctl(),ctl(),nativeChoicePopupId);}catch(_){}
    }
    if(!popup)return;
    // The original menu is still owned by the host for decisions. Only
    // make the native visual objects invisible to the defending client.
    for(const entry of [popup,popup.gmlinst_bg,popup.gmlinst_title,
      popup.gmlinst_msg,popup.gmlinst_btn_1,popup.gmlinst_btn_2]){
      if(entry==null || entry===-4)continue;
      let inst=typeof entry==="object"?entry:null;
      if(!inst && typeof yyInst==="function"){
        try{inst=yyInst(ctl(),ctl(),entry);}catch(_){}
      }
      if(inst)inst.visible=false;
    }
  }
  const createNativeMessage=wrapScript("gml_Script_s_create_message",function(old,inst,other,...args){
    if(!game)return old.call(this,inst,other,...args);
    const onside=onsideChoice(args) || (guestReplicatingMenu && choiceMenu?.onside===true);
    if(onside)registerOnsideChoices(args);
    const actions=[decisionScripts.get(args[4]),decisionScripts.get(args[5])];
    const isChoice=actions.some(Boolean);
    if(!isChoice)return old.call(this,inst,other,...args);
    if(!isHost()){
      // Present the actual native button objects on the offensive guest.
      // They send tokenized choices to the authoritative host; no local
      // GameMaker scoring or possession transition is permitted.
      if(!guestReplicatingMenu || !localOffense())return -4;
      return old.call(this,inst,other,...args);
    }
    choiceMenu={id:++menuSerial,args:args.slice(0,8),actions,
      ...(onside?{onside:true,owner:onsideOwner(ctl()||inst)}:{})};
    clearMessage();
    const id=old.call(this,inst,other,...args);
    nativeChoicePopupId=id;
    if(localDefense()){
      hideDefensiveChoice();
      message("WAITING FOR DECISION");
    }
    return id;
  });
  const clearNativeMessage=wrapScript("gml_Script_s_msg_clear",function(old,inst,other,...args){
    if(game && isHost()){
      choiceMenu=null;nativeChoicePopupId=null;clearMessage();
    }
    return old.call(this,inst,other,...args);
  });
  function syncChoiceMenu(menu,c){
    choiceMenu=menu||null;
    const id=menu?.id??null;
    if(guestMenuId===id){
      if(menu && localDefense())hideDefensiveChoice();
      return;
    }
    clearNativeMessage?.(c,c);
    guestMenuId=id;
    // The offensive guest gets the genuine clickable GameMaker menu.
    // The defending guest gets no native menu at all.
    if(menu && localOffense()){
      guestReplicatingMenu=true;
      try{createNativeMessage?.(c,c,...menu.args);}
      finally{guestReplicatingMenu=false;}
    }else if(menu && localDefense())hideDefensiveChoice();
  }
  function hitNativeUI(ev){
    const rect=document.getElementById("canvas")?.getBoundingClientRect();
    if(!rect?.width || typeof display_get_gui_width!=="function")return false;
    const x=(ev.clientX-rect.left)/rect.width*display_get_gui_width();
    const y=(ev.clientY-rect.top)/rect.height*display_get_gui_height();
    for(let i=0;i<JSON_game.GMObjects.length;i++){
      if(!/^obj_(button|btn_)/.test(JSON_game.GMObjects[i].pName))continue;
      for(const button of entities(i)){
        if(!button.visible || button.gmlactive===false)continue;
        if(typeof rb_menu_button_hit==="function" && rb_menu_button_hit(button,x,y))return true;
        if(x>=button.x && y>=button.y && x<=button.x+button.sprite_width &&
          y<=button.y+button.sprite_height)return true;
      }
    }
    return false;
  }
  const offensiveChoiceButton=name=>
    ["obj_btn_fieldgoal","obj_btn_goforit","obj_btn_audible"].includes(name) ||
    /^obj_btn_(?:1pt|2pt|pat|conversion)/i.test(name);
  for(const obj of JSON_game.GMObjects){
    if(!/^obj_button/.test(obj.pName) && !offensiveChoiceButton(obj.pName))continue;
    // The native popup's specific button objects are hidden on defense.
    // Other shared HUD controls, including timeouts, remain interactive.
    for(const drawEvent of ["DrawEvent","DrawGUI","DrawEventEnd","DrawGUIEnd"]){
      if(typeof obj[drawEvent]!=="function")continue;
      patch(obj.pName,drawEvent,(inst,other,old)=>{
        if(game && obj.pName==="obj_btn_audible" &&
           (!localAudibleAllowed() || inst.visible===false))return;
        // Hide the defensive choice popup, not shared pause/timeout controls.
        if(game && localDefense() &&
           (offensiveChoiceButton(obj.pName) ||
            (/^obj_button/.test(obj.pName) && choiceMenu) ||
            (choiceMenu && inst.visible===false)))return;
        return old(inst,other);
      });
    }
    if(typeof obj.StepNormalEvent!=="function")continue;
    patch(obj.pName,"StepNormalEvent",(inst,other,old)=>{
      if(!game)return old(inst,other);
      const label=String(inst?.gmltext||inst?.gmltxt||obj.pName||"");
      const timeoutControl=/time[ _-]?out/i.test(label);
      const invalidGuestAudible=obj.pName==="obj_btn_audible" &&
        (!localAudibleAllowed() || inst.visible===false);
      if(Number(ctl()?.gmlstate)===10 || invalidGuestAudible ||
         (localDefense() &&
           (offensiveChoiceButton(obj.pName) ||
            inst.visible===false || !timeoutControl))){
        inst.gmlclicked=false;inst.gmlhover=false;return;
      }
      // Timeout controls stay available on defense, but offensive decision
      // and audible native buttons cannot run on the wrong player's device.
      nativeUiDepth++;
      try{return old(inst,other);}finally{nativeUiDepth--;}
    });
  }
  // Let the guest click the original GameMaker timeout sprite. Its callback
  // relays the native action to the host; no local timeout is consumed.
  if(typeof byName("obj_btn_timeout")?.StepNormalEvent==="function")
    patch("obj_btn_timeout","StepNormalEvent",(inst,other,old)=>{
      if(!game)return old(inst,other);
      if(!localTimeoutAllowed()){inst.visible=false;return;}
      const c=ctl(),side=localTimeoutTeam();
      inst.gmlnum_tos=finite(side===0?c.gmltimeouts:c.gmltimeouts_p2);
      nativeUiDepth++;
      // Do not spoof possession across the whole native Step: a callback
      // can send a snapshot from inside it. Only the actual timeout action
      // temporarily selects the calling team's counter.
      try{return old(inst,other);}
      finally{
        nativeUiDepth--;
        inst.gmlnum_tos=finite(side===0?c.gmltimeouts:c.gmltimeouts_p2);
      }
    });
  if(typeof byName("obj_btn_timeout")?.DrawGUI==="function")
    patch("obj_btn_timeout","DrawGUI",(inst,other,old)=>{
      if(game && (!localTimeoutAllowed() || inst.visible===false))return;
      return old(inst,other);
    });
  wrapScript("gml_Script_s_is_touch_allowed",function(old,...args){
    // Role-specific fourth-down and audible actions are individually guarded
    // by their native callbacks. Do not globally disable ordinary timeout
    // and pause button input merely because this player is defending.
    return game && nativeUiDepth?true:old.apply(this,args);
  });
  // Guest presentation updates once at camera End Step. Previously the
  // controller and both camera events each interpolated all 22+ sprites,
  // multiplying CPU cost without improving visual smoothness.
  const cameraOwnsGuestDraw=typeof byName("obj_camera")?.StepEndEvent==="function";
  patch("obj_controller","StepNormalEvent",(inst,other,old)=>{
    if(!game)return old(inst,other);
    if(!isHost()){
      // Read local gamepads at the native render cadence even though guest
      // GameMaker physics is disabled. The host still owns every action.
      pollGuestPad();
      if(!cameraOwnsGuestDraw)renderReplay();
      return;
    }
    return hostTick(inst,other,old);
  });
  for(const event of ["StepNormalEvent","StepEndEvent"]){
    if(typeof byName("obj_camera")?.[event]==="function")
      patch("obj_camera",event,(inst,other,old)=>{
        if(game && !isHost()){
          if(event==="StepEndEvent")renderReplay();
          return;
        }
        return old(inst,other);
      });
  }
  // Preserve the native controller Create event. The host performs the
  // one-time simulated kickoff in its first match-room Step instead of
  // partially rewriting the kickoff state during object construction.
  // Disallow head-to-head's local controller turn banner: the existing
  // commentary/message object is reserved for the online selection clock.
  if(typeof gml_Script_s_create_head2head_message==="function"){
    const original=gml_Script_s_create_head2head_message;
    gml_Script_s_create_head2head_message=function(inst,other){
      if(game)return;
      return original.apply(this,arguments);
    };
  }
  patch("obj_weather","CreateEvent",(inst,other,old)=>{
    const result=old(inst,other);
    if(game){
      inst.gmltype=0;inst.gmlwind=0;inst.gmlwind_force=0;
      inst.gmlrain_rate=0;
    }
    return result;
  });
  patch("obj_weather","StepNormalEvent",(inst,other,old)=>{
    if(game){inst.gmltype=0;inst.gmlwind=0;inst.gmlwind_force=0;return;}
    return old(inst,other);
  });
  patch("obj_controller","DrawEventBegin",(inst,other,old)=>{
    old(inst,other);
    if(game)drawSelected(inst,other);
    if(game && !isHost() && localOffense()){
      if(latest?.punt && latest.puntUi)
        window.RBC27PuntGuide?.(latest.puntUi);
      else if([1,2].includes(Number(latest?.kicking)))
        drawGuestFieldGoalDirection();
      else drawGuestAimGuide();
    }
  });
  if(typeof byName("obj_controller")?.DrawGUI==="function")
    patch("obj_controller","DrawGUI",(inst,other,old)=>{
      if(game && isHost() && localDefense())hideDefensiveChoice();
      old(inst,other);
      if(game && !isHost()){
        drawGuestKickMeter();
        drawGuestMatchMessage(inst);
      }
    });
  // Draw the original GameMaker kick meter from the synchronized host values.
  // Some guest rooms never dispatch obj_ball.DrawGUI because their local ball
  // remains a presentation-only sprite. The controller's existing DrawGUI is
  // the reliable native GUI pass, so draw the original script there.
  function drawGuestFieldGoalDirection(){
    if(!game || isHost() || !localOffense() || !latest?.kick ||
       ![1,2].includes(Number(latest.kicking)) ||
       Number(latest.state)!==2)return;
    // The guest visual-only engine does not update its own metaball plot.
    // Draw the ORIGINAL native plot from host samples whenever available.
    const guide=latest.kick.guide;
    if(guide?.points?.length && typeof nativeMetaDraw==="function"){
      const plot={gmldraw_arc:true,gmldraw_bounce:!!guide.bounce,
        gmlplot_len:guide.points.length,
        gmlplot_x:guide.points.map(p=>p[0]),
        gmlplot_y:guide.points.map(p=>p[1]),
        gmlplot_z:guide.points.map(p=>p[2]),
        gmlbounce_x:guide.bounce?.[0],gmlbounce_y:guide.bounce?.[1],
        gmlbounce_alf:guide.bounce?.[2],gmlb:0};
      try{
        nativeMetaDraw(plot,plot);
        if(typeof nativeMetaDrawEnd==="function")nativeMetaDrawEnd(plot,plot);
        return;
      }catch(e){
        if(!game.rbNativeKickArrowWarned){
          game.rbNativeKickArrowWarned=true;
          console.warn("[H2H] Native FG direction arrow:",e);
        }
      }
    }
    // Some kick formations draw no metaball plot on the host either. The
    // authoritative native kick direction is still sent every state frame:
    // paint a small white line/arrow in world coordinates using GameMaker's
    // existing draw primitives. No new artwork or independent kick physics.
    if(typeof draw_line!=="function")return;
    const snapshot=latest.ball||[];
    const x=finite(snapshot[0],ball()?.x),y=finite(snapshot[1],ball()?.y);
    const radians=finite(latest.kick.direction)*Math.PI/180;
    const dx=Math.cos(radians),dy=-Math.sin(radians);
    const reach=90,tipX=x+reach*dx,tipY=y+reach*dy;
    const col=typeof draw_get_color==="function"?draw_get_color():null;
    const alpha=typeof draw_get_alpha==="function"?draw_get_alpha():null;
    try{
      if(typeof draw_set_color==="function")draw_set_color(16777215);
      if(typeof draw_set_alpha==="function")draw_set_alpha(.96);
      draw_line(x,y,tipX,tipY);
      draw_line(tipX,tipY,tipX-16*dx+8*dy,tipY-16*dy-8*dx);
      draw_line(tipX,tipY,tipX-16*dx-8*dy,tipY-16*dy+8*dx);
    }finally{
      if(col!=null && typeof draw_set_color==="function")draw_set_color(col);
      if(alpha!=null && typeof draw_set_alpha==="function")draw_set_alpha(alpha);
    }
  }
  function drawGuestKickMeter(){
    if(!game || isHost() || !localOffense() || !latest)return;
    const punt=!!latest.punt,fieldGoal=[1,2].includes(Number(latest.kicking));
    if(!punt && !fieldGoal)return;
    if(punt && latest.puntUi?.phase!=="power")return;
    const b=ball();
    if(!b)return;
    if(punt)b.gmlkickpow=finite(latest.puntUi.power);
    if(fieldGoal){
      if(!latest.kick || ![0,1,2,18,19].includes(Number(latest.kick.state)))return;
      // Original obj_ball.DrawGUI owns the kick POWER meter only.
      // The native direction/accuracy arrow is drawn separately above.
      // Invoke the native meter in the controller GUI pass because a visual-only guest
      // ball may not receive its own DrawGUI event on every frame.
      if(typeof nativeBallGuiDraw==="function"){
        nativeBallGuiDraw(b,b);
        return;
      }
      // Older GameMaker builds expose only the native power drawing script.
      b.gmlkickpow=finite(latest.kick.power);
    }
    if(typeof gml_Script_s_draw_kicking_power==="function")
      gml_Script_s_draw_kicking_power(b,b);
  }
  if(typeof byName("obj_ball")?.DrawGUI==="function")
    patch("obj_ball","DrawGUI",(inst,other,old)=>{
      if(!game)return old(inst,other);
      if(isHost())return old(inst,other);
      // The guest's native ball is a visual proxy. Its normal GUI may show
      // the wrong team's meter. The owner sees synchronized native meter art.
      if(livePunt(ctl()))return;
      if([1,2].includes(Number(latest?.kicking))){
        // Drawn once in the reliable controller GUI pass above; otherwise
        // GameMaker can draw an extra, locally frozen accuracy arrow.
        return;
      }
      return old(inst,other);
    });
  // Online's host owns real receiver and defender objects. A late native
  // receiver/TE/RB spawn can occur AFTER the initial formation callback.
  // During the ten-second defensive selection only, repeat the SAME offline
  // alignment if the actual personnel or their positions change. Once the
  // ball is snapped, never move a defender back to a pre-snap assignment.
  function reconcilePresnapDefense(c,b){
    if(!isHost() || !canDefend(c) || !b || Number(b.gmlstate)!==0 ||
       c.rbLivePunt || !c.rbDefensePreset)return;
    const eligible=entities(0x6c).filter(p=>p && !p.gmldead && p.gmloffense &&
      [2,3,4].includes(Number(p.gmlposition)));
    const defenders=entities(0x6d).filter(p=>p && !p.gmldead && !p.gmloffense);
    // Wait for the full native eleven and all five pass-eligible players;
    // aligning against a partial roster is the source of intermittent
    // uncovered slots in late-generated formations.
    if(eligible.length<5 || defenders.length<11)return;
    const offense=window.RBOffenseRework,plan=c.rbOffensePlan;
    if(plan && typeof offense?.applyFormation==="function"){
      for(const p of eligible){
        const expected=plan.routes?.[Number(p.gmlinum)];
        if(expected && (p.gmlmy_route_name!==expected ||
           Number(p.rbOffenseFormationSerial)!==Number(plan.serial)))
          offense.applyFormation(p,c);
      }
    }
    const key=[playId,Number(c.rbDefensePlanSerial)||0,
      ...eligible.map(p=>[p.id,p.gmlinum,p.gmlposition,
        Math.round(finite(p.x)/8),Math.round(finite(p.y)/8)].join(":")).sort(),
      ...defenders.map(p=>p.id).sort()].join("|");
    if(key===lastPresnapAlignKey)return;
    const shared=window.RBDefenseRework;
    if(typeof shared?.alignDefender!=="function")return;
    lastPresnapAlignKey=key;
    c.rbDefenseAssignments=null;
    c.rbDefenseDeepLanes=null;
    for(const defender of defenders)shared.alignDefender(defender,c);
  }
  // Reconcile the offline 11-man formation after native H/H setup.
  // The formation chooser also generates the OFFENSIVE plan, so it must
  // execute before late-spawned receivers are placed or coverage is aligned.
  wrapScript("gml_Script_s_set_up_play",function(old,cont,other,...args){
    const before=finite(cont?.rbDefensePlanSerial,0);
    const result=old.call(this,cont,other,...args);
    if(game && isHost() && cont && !cont.rbLivePunt &&
       Number(cont.gmldown)>=1 && Number(cont.gmldown)<=4 &&
       Number(cont.gmlkicking)===0){
      lastPresnapAlignKey="";
      const defenseRework=window.RBDefenseRework;
      const offense=window.RBOffenseRework;
      // Native H/H occasionally skips the choice callback. Run the SAME
      // offline chooser once if it did, before applying ANY final positions.
      // Calling it after positioning changed the offense plan underneath an
      // already aligned defensive shell, causing uncovered WRs and stale routes.
      if(defenseRework?.alignDefender &&
         finite(cont.rbDefensePlanSerial,0)===before &&
         typeof gml_Script_s_choose_defensive_formation==="function")
        gml_Script_s_choose_defensive_formation(cont,other);
      if(offense?.makePlan && offense?.applyFormation){
        if(!cont.rbOffensePlan)offense.makePlan(cont);
        const serial=Number(cont.rbOffensePlan?.serial);
        if(Number.isFinite(serial))for(const player of entities(0x6c))
          if(player && player.gmloffense && !player.gmldead &&
             (Number(player.rbOffenseFormationSerial)!==serial ||
              ([3,4].includes(Number(player.gmlposition)) &&
               cont.rbOffensePlan?.routes?.[Number(player.gmlinum)] &&
               player.gmlmy_route_name!==cont.rbOffensePlan.routes[Number(player.gmlinum)])))
            offense.applyFormation(player,cont);
      }
      // Late receiver spawns invalidate the matchup cache. Rebuild it only
      // after every offensive position has settled, then align once using
      // the same offline plan shared by the native AI.
      if(defenseRework?.alignDefender && cont.rbDefensePreset){
        cont.rbDefenseAssignments=null;
        cont.rbDefenseDeepLanes=null;
        for(const defender of entities(0x6d))
          if(defender && !defender.gmldead && !defender.gmloffense)
            defenseRework.alignDefender(defender,cont);
      }
    }
    return result;
  });
  function withGuestNativeMouseInput(inst,other,original){
    // The remote human uses the SAME GameMaker mouse/touch passing mechanics
    // as offline. The authoritative host may physically be on a phone or
    // have a controller connected: neither device's hardware flags should
    // redirect the GUEST's throw into the host's gamepad/touch branch.
    // Scope it to this native step and restore settings immediately.
    const saved={gamepad:global.gmlgamepad,mobile:global.gmlmobile_device,
      console:global.gmlconsole_build};
    try{
      global.gmlgamepad=false;
      global.gmlmobile_device=false;
      global.gmlconsole_build=false;
      return original(inst,other);
    }finally{
      global.gmlgamepad=saved.gamepad;
      global.gmlmobile_device=saved.mobile;
      global.gmlconsole_build=saved.console;
    }
  }
  // During a guest run the explicit swipe packet owns the flick, not the
  // host's manual gesture tracker (which could miss or duplicate quick taps).
  wrapScript("gml_Script_s_update_manual_gestures",function(old,inst,other,...args){
    if(isHost() && offenseRole(ctl())==="guest" && !livePunt(ctl()) &&
       Number(ball()?.gmlstate)===5){
      inst.gmlmobbrow_start_time=0;
      global.gmlflickVelX=0;global.gmlflickVelY=0;
      return;
    }
    return old.call(this,inst,other,...args);
  });
  // Supply the native carrier control routine with a discrete, reliable
  // flick rather than trying to simulate the whole host gesture lifecycle.
  wrapScript("gml_Script_s_check_human_control",function(old,inst,other,...args){
    if(!isHost() || offenseRole(ctl())!=="guest" || livePunt(ctl()))
      return old.call(this,inst,other,...args);
    const b=ball(),flick=remotePointer.runnerFlick;
    if(Number(b?.gmlstate)===5 && inst?.id===b.gmlholder &&
       inst.gmloffense && flick?.holder===inst.id &&
        (typeof window.gml_Script_s_can_run!=="function" ||
          window.gml_Script_s_can_run(inst,other))){
      remotePointer.runnerFlick=null;
      global.gmlflickVelX=flick.x;global.gmlflickVelY=flick.y;
    }
    return old.call(this,inst,other,...args);
  });
  // Use the actual native handoff branch: a held cursor over the RB
  // while BALL_SET. Override only the input for that single native Step.
  function guestHandoffTarget(b){
    if(Number(b?.gmlstate)!==0 || Number(ctl()?.gmlkicking)!==0 || livePunt(ctl()))
      return null;
    const rb=entities(0x6c).find(p=>p.gmloffense && !p.gmldead && Number(p.gmlposition)===2);
    if(!rb)return null;
    if(remotePointer.handoff || (remotePointer.down &&
       Math.hypot(remotePointer.x-finite(rb.x),remotePointer.y-finite(rb.y))<20))
      return rb;
    return null;
  }
  for(const name of ["obj_player","obj_ball"]){
    for(const event of ["StepNormalEvent","StepEndEvent"]){
      patch(name,event,(inst,other,old)=>{
        if(!game)return old(inst,other);
        if(!isHost() || waiting(ctl()) || pauseStarted || choiceMenu || paceHolding)return;
        if(name==="obj_player" && !inst.gmloffense && !ctl()?.rbLivePunt)
          return nativeDefenderStep(inst,other,old,event);
        const guestHumanInput=offenseRole(ctl())==="guest" &&
          event==="StepNormalEvent" &&
          (name==="obj_ball" || (name==="obj_player" && inst.gmloffense));
        let result;
        if(guestHumanInput && name==="obj_ball"){
          const input=remotePointer;
          const lob=!!input.lob,bullet=!!input.bullet;
          const touchCycles=input.touchCycles||0;
          input.lob=false;input.bullet=false;input.touchCycles=0;
          // The mode buttons only change the aim. Always run the native
          // input step so X/A (or primary touch release) owns the launch.
          const ratings=window.RBGameplayRatings;
          if(lob)ratings?.togglePassMode?.(inst,"lob");
          if(bullet)ratings?.togglePassMode?.(inst,"bullet");
          for(let i=0;i<touchCycles;i++)ratings?.cycleTouchPassMode?.(inst);
          const previous=inst.rbVirtualPassInput;
          inst.rbVirtualPassInput=true;
          if(input.scramble){
            input.scramble=false;
            if(Number(inst.gmlstate)===2 && inst.gmlholder &&
               typeof window.gml_Script_s_qb_run==="function"){
              const qb=entities(0x6c).find(p=>p.id===inst.gmlholder &&
                p.gmloffense && Number(p.gmlposition)===1 && !p.gmldead);
              if(qb){
                if(typeof path_exists==="function" && path_exists(qb.gmlmy_route))
                  path_delete(qb.gmlmy_route);
                // Native QB run converts the QB into the actual carrier.
                withGuestNativeMouseInput(inst,other,(b,o)=>window.gml_Script_s_qb_run(b,o,true));
                input.down=false;input.press=0;input.release=0;
              }
            }
          }
          scopedGuestHandoff=guestHandoffTarget(inst);
          if(scopedGuestHandoff){
            remotePointer.handoff=false;
            // Native handoff also checks the GUI touch-start cutoff. A
            // legal RB tap must not be rejected simply because of camera
            // framing or a different host/guest aspect ratio.
            inst.gmltouch_starty=-1;
          }
          try{
            result=withGuestNativeMouseInput(inst,other,old);
          }finally{inst.rbVirtualPassInput=previous;scopedGuestHandoff=null;}
        }else result=guestHumanInput?
          withGuestNativeMouseInput(inst,other,old):old(inst,other);
        // The compiled GameMaker engine does not always visit its
        // get_destination/aim_AI callback on an online receiver's Step.
        // Apply the existing OFFLINE route steering after native movement
        // for every eligible pass receiver, on either player's possession.
        if(name==="obj_player" && inst.gmloffense && !inst.gmldead &&
           [3,4].includes(Number(inst.gmlposition)) && !ctl()?.rbLivePunt &&
           [2,3].includes(Number(ball()?.gmlstate)))
          window.RBOffenseRework?.receiverSteer?.(inst,ctl(),ball());
        if(name==="obj_player" && !!ctl()?.rbLivePunt)moveSelected(inst,other);
        if(name==="obj_ball" && event==="StepNormalEvent"){
          const eligible=timeoutOpportunity(ctl(),inst);
          if(game.lastTimeoutOpportunity!==eligible){
            syncGuestTimeoutButton();
            sendState(true,true);
          }
        }
        return result;
      });
    }
  }
  // Alarm and animation-end events also mutate native gameplay outside Step.
  for(const name of ["obj_controller","obj_player","obj_ball"]){
    const obj=byName(name);
    for(const event of Object.keys(obj||{})){
      if(!/^(ObjAlarm\d+|AnimationEndEvent)$/.test(event) || typeof obj[event]!=="function")continue;
      patch(name,event,(inst,other,old)=>{
        if(game && !isHost())return;
        if(game && (pauseStarted || waiting(ctl()) || choiceMenu || paceHolding)){
          // GameMaker consumes an alarm before invoking it. Defer it rather
          // than losing a pending transition during the defensive countdown.
          if(event.startsWith("ObjAlarm") && inst.alarm)
            inst.alarm[Number(event.slice(8))]=1;
          return;
        }
        return old(inst,other);
      });
    }
  }
  const guestPreSnap=()=>!isHost() && !!latest &&
    Number(latest.state)===2 && ballBeforeSnap(latest.ball?.[3]) &&
    !latest.punt && Number(latest.kicking)===0;
  patch("obj_player","DrawEventBegin",(inst,other,old)=>{
    if(game && localDefense())return;
    // The guest has no native snap updates; use the host's ball state to
    // hide route and receiver art as soon as the actual snap occurs.
    if(game && !isHost() && !guestPreSnap())return;
    return old(inst,other);
  });
  function drawGuestAimGuide(){
    const aim=latest?.aim;
    if(!game || isHost() || !localOffense() || !aim ||
       latest.presnap || latest.punt || Number(latest.state)!==2 ||
       Number(latest.kicking)!==0)return;
    // Call the EXISTING GameMaker metaball draw events with host-generated
    // plot arrays. They use the stock sprite 0x01000051 for dots and
    // 0x0100004e for the target marker, with the native trajectory geometry.
    const points=Array.isArray(aim.points)?aim.points.slice(0,50):[];
    const nativePlot={
      gmldraw_arc:points.length>0,gmldraw_bounce:Array.isArray(aim.bounce),
      gmlplot_len:points.length,
      gmlplot_x:points.map(p=>p[0]),gmlplot_y:points.map(p=>p[1]),
      gmlplot_z:points.map(p=>p[2]),
      gmlbounce_x:aim.bounce?.[0],gmlbounce_y:aim.bounce?.[1],
      gmlbounce_alf:aim.bounce?.[2],gmlb:0
    };
    try{
      if(typeof nativeMetaDraw==="function")nativeMetaDraw(nativePlot,nativePlot);
      if(typeof nativeMetaDrawEnd==="function")nativeMetaDrawEnd(nativePlot,nativePlot);
    }catch(e){
      // No substitute drawings: never present a misleading invented aim.
      if(!game.rbNativeAimWarned){
        game.rbNativeAimWarned=true;
        console.warn("[H2H] Native aim display:",e);
      }
    }
  }
  function drawGuestMatchMessage(c){
    const msg=latest?.matchMessage;
    if(!game || isHost() || !msg || typeof nativeMatchMessageDraw!=="function")return;
    const w=display_get_gui_width(),h=display_get_gui_height();
    const view={gmlw:w,gmlh:h,gmltx:w/2,
      gmlty:Math.max(0,Math.min(h,finite(msg.y,.5)*h)),
      gmltext:msg.text,gmlsub_text:msg.sub,gmlcol:msg.color,
      gmlflash:msg.flash,gmlbg_alpha:msg.bg};
    try{nativeMatchMessageDraw(view,c);}catch(e){
      if(!game.rbNativeMessageWarned){
        game.rbNativeMessageWarned=true;
        console.warn("[H2H] Native match announcement:",e);
      }
    }
  }
  for(const event of ["DrawEvent","DrawEventEnd"]){
    patch("obj_metaball",event,(inst,other,old)=>{
      if(game && localDefense())return;
      if(game && !isHost())
        return; // The guest's native aiming simulation is not running.
      return old(inst,other);
    });
  }
  // Native GameMaker keyboard functions also read from the guest's browser
  // when that participant owns offense/punt. On the selected remote
  // defender's native step, read guest movement (not host physical keys).
  // All other offline/host-control paths fall through unchanged.
  const keyboardDirection=(code,d)=>{
    const x=clamp(d?.keyboardX,-1,1),y=clamp(d?.keyboardY,-1,1);
    return (code===37||code===65)?x<-.20:
      (code===39||code===68)?x>.20:
      (code===38||code===87)?y<-.20:
      (code===40||code===83)?y>.20:null;
  };
  const guestKeyName=code=>Object.keys(nativeKeys).find(key=>
    nativeKeys[key]===Number(code));
  if(typeof keyboard_check==="function"){
    const original=keyboard_check;
    keyboard_check=function(code){
      if(activeRemoteDefenderKeys){
        const move=keyboardDirection(Number(code),activeRemoteDefenderKeys);
        if(move!==null)return move;
      }
      if(isHost() && !nativeUiDepth && !localDefenderNativeStep &&
         offenseRole(ctl())==="guest" && !activeRemoteDefenderKeys){
        const key=guestKeyName(code);
        if(key)return remoteKeysHeld.has(key);
      }
      return original.apply(this,arguments);
    };
  }
  if(typeof keyboard_check_pressed==="function"){
    const original=keyboard_check_pressed;
    keyboard_check_pressed=function(code){
      if(isHost() && !nativeUiDepth && !localDefenderNativeStep &&
         offenseRole(ctl())==="guest" && !activeRemoteDefenderKeys){
        const key=guestKeyName(code);
        if(key){
          const pressed=remoteKeysPressed.has(key);
          if(pressed)remoteKeysPressed.delete(key);
          return pressed;
        }
      }
      return original.apply(this,arguments);
    };
  }
  // Native GameMaker mouse API is the actual offensive input source.
  // Guest offense packets replace it on the host while the host defends.
  const guestAiming=()=>isHost() && !nativeUiDepth && offenseRole(ctl())==="guest";
  if(typeof mouse_check_button==="function"){
    const original=mouse_check_button;
    mouse_check_button=function(button){
      if(guestAiming() && button===1)return !!scopedGuestHandoff || remotePointer.down;
      return original.apply(this,arguments);
    };
  }
  if(typeof mouse_check_button_pressed==="function"){
    const original=mouse_check_button_pressed;
    mouse_check_button_pressed=function(button){
      if(guestAiming() && button===1){
        if(remotePointer.press>0){remotePointer.press--;return true;}
        return false;
      }
      return original.apply(this,arguments);
    };
  }
  if(typeof mouse_check_button_released==="function"){
    const original=mouse_check_button_released;
    mouse_check_button_released=function(button){
      if(guestAiming() && button===1){
        if(remotePointer.release>0){remotePointer.release--;return true;}
        return false;
      }
      return original.apply(this,arguments);
    };
  }
  let mouseCoordsHooked=false;
  function hookMouseCoordinates(){
    if(mouseCoordsHooked || !g_pBuiltIn?.get_mouse_x || !g_pBuiltIn?.get_mouse_y)return;
    mouseCoordsHooked=true;
    const originalX=g_pBuiltIn.get_mouse_x,originalY=g_pBuiltIn.get_mouse_y;
    g_pBuiltIn.get_mouse_x=function(){
      if(guestAiming()){
        if(scopedGuestHandoff)return finite(scopedGuestHandoff.x);
        if(remotePointer.down && remotePointer.padConfirm &&
           [0,18].includes(Number(ball()?.gmlstate)))return finite(ball()?.x);
        return remotePointer.x;
      }
      return originalX.apply(this,arguments);
    };
    g_pBuiltIn.get_mouse_y=function(){
      if(guestAiming()){
        if(scopedGuestHandoff)return finite(scopedGuestHandoff.y);
        if(remotePointer.down && remotePointer.padConfirm &&
           [0,18].includes(Number(ball()?.gmlstate)))return finite(ball()?.y);
        return remotePointer.y;
      }
      return originalY.apply(this,arguments);
    };
  }
  wrapScript("gml_Script_s_update_camera",function(old,...args){
    if(game && !isHost())return;
    return old.apply(this,args);
  });
  for(const axis of ["x","y"]){
    const name="device_mouse_"+axis+"_to_gui",old=window[name];
    if(typeof old!=="function")continue;
    window[name]=function(device){
      if(guestAiming() && Number(device)===0){
        let fraction=axis==="x"?remotePointer.normX:remotePointer.normY;
        if(scopedGuestHandoff){
          const view=camera();
          fraction=axis==="x"?(finite(scopedGuestHandoff.x)-view.x)/view.w:
            Math.min(.49,(finite(scopedGuestHandoff.y)-view.y)/view.h);
        }
        if(axis==="y" && remotePointer.down && remotePointer.padConfirm &&
           [0,18].includes(Number(ball()?.gmlstate)))
          fraction=Math.min(fraction,.49);
        const size=axis==="x"?display_get_gui_width():display_get_gui_height();
        const coordinate=clamp(fraction,0,1)*size;
        return axis==="y" && scopedGuestHandoff?Math.min(249,coordinate):coordinate;
      }
      return old.apply(this,arguments);
    };
  }
  // Match lobby's fixed direction overrides native exhibition auto-flipping.
  // "Both" deliberately preserves the stock per-quarter direction logic.
  if(typeof gml_Script_s_force_kick_direction==="function"){
    const original=gml_Script_s_force_kick_direction;
    gml_Script_s_force_kick_direction=function(inst,other){
      if(!game || game.settings?.direction==="both")return original.apply(this,arguments);
      const direction=game.settings?.direction==="left"?-1:1;
      for(const c of entities(0x69))c.gmldrivedir=direction;
    };
  }
  if(typeof gml_Script_s_simming_action==="function"){
    const original=gml_Script_s_simming_action;
    gml_Script_s_simming_action=function(inst,other){
      if(game)return false;
      return original.apply(this,arguments);
    };
  }
  // The online pause retains the native frozen state but no settings buttons.
  if(typeof gml_Script_s_pause_options_init==="function"){
    const original=gml_Script_s_pause_options_init;
    gml_Script_s_pause_options_init=function(inst,other){
      if(game)return;
      return original.apply(this,arguments);
    };
  }
  if(typeof gml_Script_s_pause_toggle==="function"){
    const original=gml_Script_s_pause_toggle;
    gml_Script_s_pause_toggle=function(inst,other){
      if(!game)return original.apply(this,arguments);
      requestPauseToggle();
      return;
    };
  }
  // Skip instant-replay cutscenes online, but run the stock end-replay path
  // that resolves the play and sets up the real next possession.
  wrapScript("gml_Script_s_start_replay",function(old,inst,other,result){
    if(!game)return old.call(this,inst,other,result);
    if(!isHost())return; // A visual-only peer must never enter native replay.
    // Preserve the native false-touchdown guard before skipping replay.
    const defense=window.RBDefense;
    if(Number(result)===1 && defense?.playing?.(inst) && defense.liveSnap &&
       !defense.realTouchdown?.(inst,defense.ball?.()))
      return old.call(this,inst,other,result);
    global.gmlreplay_end=result;
    inst.gmlstate=3;
    return gml_Script_s_end_replay(inst,other);
  });
  // The native result/spot/possession transitions are always authoritative.
  // Never carry a previous QB's press/release across a new possession.
  wrapScript("gml_Script_s_change_possession",function(old,inst,other,...args){
    if(!game || !isHost())return old.call(this,inst,other,...args);
    // The ball can transfer to the return side *during* a live punt while
    // the kicking team still owns the online offensive role. Clearing
    // remoteDefense and playId here stranded the caught returner.
    const keepPuntInput=!!inst?.rbLivePunt &&
      ["flight","return"].includes(inst.rbLivePunt.phase);
    const result=old.call(this,inst,other,...args);
    if(!keepPuntInput){
      remoteKeysHeld.clear();remoteKeysPressed.clear();
      remotePointer={x:1300,y:300,normX:.5,normY:.5,down:false,press:0,release:0};
      receivedPointerSeq=-1;phase=null;playId="";
      localDefenseInput=null;remoteDefense=null;
      if(typeof mouse_clear==="function")mouse_clear(1);
    }
    return result;
  });
  // Suppress the kickoff button, not the native kickoff logic.
  // s_kick_off consults exh_op_kickoffs and simulates the kick when false.
  wrapScript("gml_Script_s_set_up_button_kickoff",function(old,inst,other){
    if(!game)return old.call(this,inst,other);
    inst.gmlbtn_kickoff=-1;
    inst.gmlcomm_proceed=true;
  });
  const canvas=document.getElementById("canvas");
  if(canvas)for(const type of ["pointerdown","pointermove","pointerup","pointercancel"])
    canvas.addEventListener(type,onPointer,{passive:false,capture:true});
  window.addEventListener("keydown",e=>onKey(e,true),true);
  window.addEventListener("keyup",e=>onKey(e,false),true);
  function start(match,transport){
    if(game)return false;
    if(!match || !["host","guest"].includes(match.role) || !transport)return false;
    // A multiplayer match must use the same currently loaded native
    // offense, defense and throwing hooks as offline. Never silently
    // fall back to stale native H/H formations if one failed to load.
    const sharedHooks = [
      ["offense plan",window.RBOffenseRework?.makePlan],
      ["offense formation",window.RBOffenseRework?.applyFormation],
      ["receiver route AI",window.RBOffenseRework?.receiverSteer],
      ["defensive formation",window.RBDefenseRework?.alignDefender],
      ["throwing ratings",window.RBGameplayRatings?.maxPassPixels],
      ["gameplay balance",window.RBC27GameplayBalance?.mode]
    ];
    const missingHooks = sharedHooks.filter(([,hook])=>typeof hook!=="function")
      .map(([name])=>name);
    if(missingHooks.length){
      console.error("[H2H] Offline gameplay modules missing; refusing mismatched online match:",missingHooks);
      return false;
    }
    game={...match,transport,periodScores:[[0,0,0,0,0],[0,0,0,0,0]],
      lastRecordedScore:[0,0],lastQuarter:0,lastMinutes:0,lastSeconds:0};
    replayFrames=[];replayOffset=Infinity;replayTime=-Infinity;
    replayDelayMs=REPLAY_DELAY_MS;replayJitterMs=0;
    replayLastArrival=replayLastHostTime=-Infinity;
    replayPlayerMaps=new WeakMap();guestBindingRoster=[];
    perfSkippedSnapshots=0;
    perfSince=perfFrames=perfSnapshots=perfRenderMs=perfApplies=perfApplyMs=perfStalls=0;
    Object.assign(guestPerf,{fps:0,snapshotHz:0,renderMs:0,applyMs:0,stalledPercent:0});
    guestRoutesPlay="";guestRoutesFormation=null;
    guestVisualPlay="";guestVisualBindings.clear();guestVisualLast.clear();
    choiceMenu=null;nativeChoicePopupId=null;menuSerial=0;guestMenuId=null;pointerOnUI=false;guestFormation=null;
    latest=null;phase=null;playId="";receivedSequence=-1;sequence=0;
    // Native timeout visibility is restored per authoritative host state.
    guestFormationKey="";guestFormationAttempts=0;guestFormationAttemptAt=-Infinity;
    nextReplayAttempt=0;localSelection=null;localPreviewSlot=null;
    padSelectLatched=false;localDefenseInput=null;remoteDefense=null;
    lastNetwork="";cachedNetwork="";networkCheckedAt=0;
    guestReadyAt=0;matchFinished=false;pauseStarted=0;pauseReturnState=2;
    lastPauseRequest=-1000;
    guestSceneReady=false;released=false;guestReadySentAt=-Infinity;
    fieldAttemptAt=-Infinity;fieldInFlight=false;fieldLastError="";
    loadingStartedAt=performance.now();lastLoadingNoteAt=-Infinity;
    scorebugReadyKey="";scorebugPendingKey="";scorebugError="";
    scorebugAttemptAt=-Infinity;
    openingKickoffDone=false;priorExhibitionKickoffs=null;
    priorExhibitionDrive=null;
    lastExitAt=-Infinity;finalCandidateAt=0;finalRoomAt=0;
    lastPresnapAlignKey="";timeoutPendingAt=-Infinity;timeoutPendingPlay="";
    try{nativeReturnRoom=g_pBuiltIn?.get_current_room?.()||null;}
    catch(_){nativeReturnRoom=null;}
    networkRttMs=0;paceCredit=0;paceHolding=false;
    swipeStart=null;defenderSwipe={dx:0,dy:0,held:false,release:false};
    defenderSeq=0;receivedDefenderSeq=-1;lastDefenderSentAt=-Infinity;lastDefenderSignature="";
    lastRoutesPlay="";lastRoutesSentAt=-Infinity;
    guestKeySources.keyboard.clear();guestKeySources.gamepad.clear();
    guestConfirmSources.keyboard.clear();guestConfirmSources.gamepad.clear();
    virtualConfirmHeld=false;controllerAim={normX:.5,normY:.5};
    remoteKeysHeld.clear();remoteKeysPressed.clear();
    activeRemoteDefenderKeys=null;localDefenderNativeStep=false;
    guestKeySequence=0;receivedGuestKeySequence=-1;
    lastPadConfirm=lastPadJump=lastPadDive=false;
    pointerSeq=0;receivedPointerSeq=-1;
    showLoading(true);
    clearMessage();syncPauseOverlay();
    const m=master();
    if(!m || typeof rb_college_exh_begin!=="function"){stop();return false;}
    try {
      enforceOnlineMedium(m);
      hookMouseCoordinates();
      // The existing phase-toggle module handles online offense, defense and
      // special teams without modifying saved offline settings.
      rb_college_exh_begin(m,m);
      enforceOnlineMedium(m); // Exhibition startup may refresh saved options.
      // The engine's own s_kick_off uses exh_op_kickoffs=false to simulate
      // the kick and award possession. No synthetic formation initialization.
      enableSimulatedKickoffs(m);
      enableMatchDirection(m);
      // The real native Year-1 exhibition backend, not a painted mock field.
      // Let the uniform room initialize once, then open the actual match room.
      const launchStarted=performance.now();
      boot=setInterval(()=>{
        if(!game){clearInterval(boot);boot=0;return;}
        try {
          // Don't race the GameMaker room transition on slower phones.
          const uniformRoom=YYASSET_REF(0x0300002f);
          if(!yyfequal(g_pBuiltIn.get_current_room(),uniformRoom)){
            if(performance.now()-launchStarted<8000)return;
            throw Error("Timed out entering native college uniform room");
          }
          clearInterval(boot);boot=0;
          const mm=master();
          if(!mm || !global.gmlexh_fix)throw Error("Native fixture unavailable");
          ds_map_set(global.gmlexh_fix,"away_team",Number(match.guestTeam));
          ds_map_set(global.gmlexh_fix,"home_team",Number(match.hostTeam));
          // -1 is the existing engine's full H/H exhibition mode; neither
          // participant may be substituted with a simulated CPU possession.
          mm.gmlplayerteamindex=-1;
          mm.gmlsim_action=false;
          enforceOnlineMedium(mm);
          mm.gmlop_matchlength=clamp(match.settings.quarters,1,3)-2;
          mm.gmlstage=4;
          gml_Script_s_set_up_uniforms_exhibition(mm,mm);
          // Re-use the native uniform validation and palettes for both teams.
          const awayFile=gml_Script_get_ex_uniform_file(mm,mm,global.gmlexh_teamset_p0);
          const homeFile=gml_Script_get_ex_uniform_file(mm,mm,global.gmlexh_teamset_p1);
          rb_uni_prepare(mm,mm,mm.gmlteam[0],mm.gmlteam[1],awayFile,homeFile);
          mm.gmlforce_uniform_sel1=chosenKit(match.guestTeam,match.guestUniform,true,mm);
          mm.gmlforce_uniform_sel2=chosenKit(match.hostTeam,match.hostUniform,false,mm);
          // Exhibition uniform room uses 100786/100787, NOT prematch IDs.
          rb_uni_prematch_apply(mm,mm,mm.gmlteam[0],100786,100791,true,awayFile,true);
          rb_uni_prematch_apply(mm,mm,mm.gmlteam[1],100787,100792,false,homeFile,true);
          room_goto(YYASSET_REF(0x03000011));
        }catch(error){
          console.error("[H2H] Native match launch:",error);
          quitNative(true);
        }
      },50);
      ticker=setInterval(()=>{
        if(!game)return;
        syncPauseOverlay();
        syncGuestTimeoutButton();
        syncAudibleButton();
        ensureOnlineField();
        ensureOnlineScorebug();
        loadingProgress();
        if(isHost()){
          const m=master();
          if(m){m.gmlplayerteamindex=-1;m.gmlsim_action=false;m.gmlop_difficulty=2;}
          if(localDefense())defenderInput();
          sendState();
          checkNativeFinish();
        }else{
          const now=performance.now();
          if(ready() && receivedSequence<0 && now-guestReadyAt>=500){
            guestReadyAt=now;
            broadcast({type:"native-client-ready"},true);
          }
          // Apply the last arriving native packet after an asynchronous room
          // change instead of leaving the guest frozen at GET READY.
          if(latest && ready() && latest.seq>receivedSequence)applyState(latest);
          // GameMaker may skip the presentation-only guest controller Step
          // while it is waiting for host snapshots. Poll the browser pad
          // independently so offense remains playable in those frames.
          pollGuestPad();
          defenderInput();
          reportGuestScene();
        }
      },50);
      return true;
    }catch(error){
      console.error("[H2H] Native exhibition startup:",error);
      quitNative(true);return false;
    }
  }
  let originalNativeExit=null;
  function exitNativeRoom(){
    lastExitAt=performance.now();
    // Restore before the native exhibition exit can save options to disk.
    restoreOfflineDifficulty();
    const m=master();
    let exited=false;
    // Use the exhibition engine's own teardown while online state still
    // exists; it removes the active controller/room and restores menu flags.
    if(m && originalNativeExit){
      try{originalNativeExit(m,m);exited=true;}
      catch(e){console.warn("[H2H] Native exhibition cleanup:",e);}
    }
    if(!exited && nativeReturnRoom!=null && typeof room_goto==="function"){
      try{room_goto(nativeReturnRoom);}
      catch(e){console.warn("[H2H] Restoring original menu room:",e);}
    }
    // Crowd ambience is an audio-engine loop, not part of WebRTC state.
    // Ending the match must stop it even if the native room transition fails.
    try{if(typeof audio_stop_all==="function")audio_stop_all();}
    catch(e){console.warn("[H2H] Stopping match audio:",e);}
    try{window.restoreOriginalFieldAtlas?.();}
    catch(e){console.warn("[H2H] Restoring stadium atlas:",e);}
  }
  function finishNative(fromHost,remoteResult=null,alreadyExited=false){
    if(!game || matchFinished)return;
    // Capture the host's native final score BEFORE exhibition teardown clears
    // its controller. The guest renders this exact snapshot, not local totals.
    const result=remoteResult || finalResult();
    matchFinished=true;
    if(fromHost)broadcast({type:"native-game-finished",results:result},true);
    if(!alreadyExited)exitNativeRoom();
    else {
      lastExitAt=performance.now();
      try{if(typeof audio_stop_all==="function")audio_stop_all();}catch(_){}
      try{window.restoreOriginalFieldAtlas?.();}catch(_){}
    }
    stop();
    window.RBC27Online?.showFinal?.(result);
    // Keep the reliable WebRTC channel open briefly to deliver the final box
    // score before either peer retires its server-side match.
    setTimeout(()=>window.RBC27Online?.finished?.(result),fromHost?750:250);
  }
  function quitNative(notify=true){
    if(!game || matchFinished)return;
    matchFinished=true;
    // Capture the transport before stop() clears the native game.
    const sendQuit=game.transport.sendEvent;
    const submission=notify?window.RBC27Online?.recordForfeit?.():null;
    exitNativeRoom();
    stop();
    Promise.resolve(submission).catch(()=>{}).then(()=>{
      if(notify)try{sendQuit({type:"native-game-quit"});}catch(_){}
      setTimeout(()=>window.RBC27Online?.finished?.(),notify?250:50);
    });
  }
  if(typeof rb_college_exh_exit==="function"){
    const original=rb_college_exh_exit;
    originalNativeExit=original;
    rb_college_exh_exit=function(inst,other){
      const online=!!game,host=isHost();
      // Native's timer-expired exit can fire before the final pass or
      // tackle resolves. Do not teardown the live host play at 0:00.
      if(online && host && regulationLiveBall(ctl(),ball()))return;
      const score=online?finalResult():null;
      if(online)restoreOfflineDifficulty();
      const result=original.apply(this,arguments);
      if(online)finishNative(host,score,true);
      return result;
    };
  }
  function stop(){
    clearInterval(boot);clearInterval(ticker);
    restoreNativeMotion();
    restoreOfflineDifficulty();
    clearMessage();game=null;latest=null;phase=null;playId="";
    replayFrames=[];replayOffset=Infinity;replayTime=-Infinity;
    replayDelayMs=REPLAY_DELAY_MS;replayJitterMs=0;
    replayLastArrival=replayLastHostTime=-Infinity;
    replayPlayerMaps=new WeakMap();guestBindingRoster=[];
    perfSkippedSnapshots=0;
    perfSince=perfFrames=perfSnapshots=perfRenderMs=perfApplies=perfApplyMs=perfStalls=0;
    Object.assign(guestPerf,{fps:0,snapshotHz:0,renderMs:0,applyMs:0,stalledPercent:0});
    guestRoutesPlay="";guestRoutesFormation=null;
    guestVisualPlay="";guestVisualBindings.clear();guestVisualLast.clear();
    choiceMenu=null;nativeChoicePopupId=null;guestMenuId=null;pointerOnUI=false;guestFormation=null;
    guestFormationKey="";guestFormationAttempts=0;guestFormationAttemptAt=-Infinity;
    remoteDefense=null;localDefenseInput=null;keys=Object.create(null);remotePointer.down=false;
    guestKeySources.keyboard.clear();guestKeySources.gamepad.clear();
    guestConfirmSources.keyboard.clear();guestConfirmSources.gamepad.clear();
    virtualConfirmHeld=false;controllerAim={normX:.5,normY:.5};
    remoteKeysHeld.clear();remoteKeysPressed.clear();
    activeRemoteDefenderKeys=null;localDefenderNativeStep=false;
    lastPadConfirm=lastPadJump=lastPadDive=false;
    guestKeySequence=0;receivedGuestKeySequence=-1;
    pointerVector={x:0,y:0};localSelection=null;localPreviewSlot=null;
    padSelectLatched=false;swipeStart=null;
    defenderSwipe={dx:0,dy:0,held:false,release:false};
    defenderSeq=0;receivedDefenderSeq=-1;lastDefenderSentAt=-Infinity;lastDefenderSignature="";
    lastRoutesPlay="";lastRoutesSentAt=-Infinity;
    pauseStarted=0;pauseOverlay.style.display="none";clearMessage();
    showLoading(false);guestSceneReady=false;released=false;paceHolding=false;
    fieldInFlight=false;fieldLastError="";
    scorebugReadyKey="";scorebugPendingKey="";scorebugError="";
    paceCredit=0;networkRttMs=0;pointerSeq=0;receivedPointerSeq=-1;
    if(lastNetwork && window.RBCScorebug?.clearForce)
      window.RBCScorebug.clearForce();
    lastNetwork="";
    openingKickoffDone=false;
    restoreMatchDirection();
    restoreSimulatedKickoffs();
    nativeReturnRoom=null;finalCandidateAt=0;finalRoomAt=0;
    lastPresnapAlignKey="";timeoutPendingAt=-Infinity;timeoutPendingPlay="";
  }
  window.RBC27H2HGameplay={start,stop,receive,finish:finishNative,quit:quitNative,
    get requiresLocalInput(){
      if(!game || !ready() || !released || choiceMenu)return !!game && localOffense() && !!choiceMenu;
      const c=ctl();
      if(Number(c?.gmlstate)!==2)return false;
      // Spectating opponent offense, kick simulations and announcements
      // are not AFK. Count only when this peer is expected to take an action.
      if(localOffense())return ![1,2].includes(Number(c.gmlkicking));
      return isHost()?!!phase?.waiting:!!latest?.presnap;
    },
    setNetworkRtt(value){networkRttMs=clamp(value,0,2000);},
    get active(){return !!game;},get authority(){return game?.role==="host";},
    get evenTeams(){return game?.settings?.even===true;},
    // Native controller slot 0 is the visiting guest; slot 1 is the home host.
    get scorebugNames(){return game?[game.guestUsername||"",game.hostUsername||""]:null;},
    get scorebugRecords(){return game?[game.guestRecord||"",game.hostRecord||""]:null;},
    get hudDiagnostics(){return {
      timeoutActions:[...timeoutCallbacks.keys()],
      nativeAudibleButtons:entities(0x7a).length,
      timeoutAllowed:localTimeoutAllowed(),
      audibleAllowed:localAudibleAllowed(),
      ballState:isHost()?ball()?.gmlstate:latest?.ball?.[3],
      guestAudible:latest?.audibleHud||null,
      kick:latest?.kick||null,
      puntPhase:latest?.puntUi?.phase||null,
      defensivePreset:ctl()?.rbDefensePreset||null,
      hostDefensivePreset:latest?.defensePlan?.preset||null
    };},
    // Guest console diagnostic: RBC27H2HGameplay.performance
    get performance(){return {...guestPerf,jitterMs:Math.round(replayJitterMs),
      bufferDelayMs:Math.round(replayDelayMs),
      queuedSnapshots:replayFrames.length,
      skippedSnapshots:perfSkippedSnapshots,
      outgoingBufferedBytes:game?.transport?.bufferedStateBytes?.()||0};},
    get localPuntKicker(){return localPuntKicker();},
    get ready(){return released;},
    get suppressScorebug(){return !!game&&!released ||
      performance.now()-lastExitAt<1500;},
    get paceRatio(){return networkRttMs<=240?1:Math.max(.8,1-(networkRttMs-240)/1800);}};
})();
