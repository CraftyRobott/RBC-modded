/* RBC27 online H2H beta: lobby + WebRTC transport for native authoritative gameplay.
 * The simulation and drawing hooks live in beta/head2head-gameplay.js.
 */
(() => {
  "use strict";
  if (location.pathname !== "/play" || window.RBC27Online) return;
  const $ = (id) => document.getElementById(id);
  const api = async (action, extra = {}, keepalive=false) => {
    const response = await fetch("/api/h2h", {
      method:"POST",credentials:"same-origin",cache:"no-store",keepalive,
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action,username,...extra})
    });
    const body = await response.json().catch(()=>({ok:false,error:"Matchmaking server did not respond"}));
    if (!response.ok || !body.ok) throw Error(body.error || "Online service unavailable");
    return body;
  };
  const CODE_RE = /^[0-9]{6}$/;
  const DEFAULT_TEAM = 114; // Air Force
  const USERNAME_KEY = "rbc27-h2h-username";
  const MAX_USERNAME = 16;
  // Only screen serious slurs/hateful references, not mild profanity.
  const blockedUsernames = new Set([
    "nigger","nigga","faggot","kike","chink","spic","tranny",
    "nazi","heilhitler","whitepower","killalljews"
  ]);
  const severeStrings = ["nigger","nigga","faggot","heilhitler","whitepower","killalljews"];
  const leetLetters = {"0":"o","1":"i","3":"e","4":"a","5":"s","7":"t","8":"b"};
  function validateUsername(raw){
    const value=String(raw??"").trim().replace(/\s+/g," ");
    if(!value)return {value:"",error:"ENTER A USERNAME FIRST"};
    if(value.length>MAX_USERNAME)return {value:"",error:"USERNAME: MAX 16 CHARACTERS"};
    if(!/^[A-Za-z0-9 _-]*$/.test(value))
      return {value:"",error:"USE LETTERS, NUMBERS, SPACES, - OR _"};
    const folded=value.toLowerCase().replace(/[0134578]/g,c=>leetLetters[c]);
    const words=folded.split(/[^a-z]+/).filter(Boolean);
    const compact=folded.replace(/[^a-z]/g,"");
    if(words.some(word=>blockedUsernames.has(word)) ||
       blockedUsernames.has(compact) || severeStrings.some(term=>compact.includes(term)))
      return {value:"",error:"THAT USERNAME IS NOT ALLOWED"};
    return {value,error:""};
  }
  const safeUsername=raw=>{
    const result=validateUsername(raw);
    return result.error?"":result.value;
  };
  let username="";
  try{username=safeUsername(localStorage.getItem(USERNAME_KEY));}catch(_){}
  let peerUsername="",peerProfileKnown=false;
  let matchRecords=null, recordPending=null, recordSave=null;
  const recordLabel=r=>r && Number.isInteger(r.wins) && Number.isInteger(r.losses)?`${r.wins}-${r.losses}`:"—";
  async function readRecords(code){if(resetPromise)await resetPromise;return api("records",code?{code}:{});}
  let profileTimer=null,profileQueue=Promise.resolve(),lastSyncedName="";
  function syncProfile(){
    clearTimeout(profileTimer);profileTimer=null;
    const name=safeUsername(username);
    if(!name)return Promise.resolve();
    const job=profileQueue.catch(()=>{}).then(async()=>{
      if(resetPromise)await resetPromise;
      if(name===lastSyncedName)return;
      await api("profile",{data:{username:name}});
      lastSyncedName=name;
    });
    profileQueue=job;
    return job;
  }
  function scheduleProfile(){clearTimeout(profileTimer);profileTimer=setTimeout(()=>syncProfile().catch(()=>{}),450);}
  function refreshMatchRecords(){
    if(!current||recordPending)return;
    const match=current;
    const pending=readRecords(match.code).then(r=>{
      if(current!==match)return;
      matchRecords=r;
      if(activeView==="lobby"&&lastState)syncLobby(lastState);
    }).catch(()=>{}).finally(()=>{if(recordPending===pending)recordPending=null;});
    recordPending=pending;
  }
  function refreshOwnRecord(){
    const el=$("h2h-own-record");if(!el)return;
    Promise.resolve(recordSave).catch(()=>{}).then(()=>readRecords()).then(r=>{
      if($("h2h-own-record")===el)el.textContent="ONLINE RECORD: "+recordLabel(r.record);
    }).catch(()=>{if($("h2h-own-record")===el)el.textContent="ONLINE RECORD UNAVAILABLE";});
  }
  function recordForfeit(){
    const match=current;
    if(!match||activeView!=="game"||match.recordSubmitted)return Promise.resolve();
    if(match.forfeitRequested)return match.forfeitRequested;
    const submit=()=>api("forfeit",{code:match.code,data:{matchId:match.recordMatchId||null}},true);
    const pending=submit().catch(()=>submit()).catch(e=>{console.warn("[H2H] Forfeit submission failed",e.message);});
    match.forfeitRequested=pending;
    recordSave=pending;
    return pending;
  }
  window.addEventListener("pagehide",()=>{if(activeView==="game")recordForfeit();});
  const FINAL_QUEUE_KEY="rbc27-h2h-pending-finals-v1";
  function pendingFinals(){try{return JSON.parse(localStorage.getItem(FINAL_QUEUE_KEY)||"[]").filter(x=>x&&x.matchId&&Array.isArray(x.scores));}catch(_){return [];}}
  function updateFinalQueue(entry,remove=false){
    try{
      const queue=pendingFinals().filter(x=>x.matchId!==entry.matchId);
      if(!remove)queue.push(entry);
      localStorage.setItem(FINAL_QUEUE_KEY,JSON.stringify(queue.slice(-50)));
    }catch(_){}
  }
  async function sendFinal(entry){
    try{
      await api("finish",{code:entry.code,data:{matchId:entry.matchId,scores:entry.scores}},true);
      updateFinalQueue(entry,true);
    }catch(e){
      if(/already recorded|only the match host/i.test(e.message))updateFinalQueue(entry,true);
      else throw e;
    }
  }
  async function retryFinals(){
    if(resetPromise)await resetPromise;
    for(const entry of pendingFinals())await sendFinal(entry).catch(()=>{});
  }
  function saveFinalRecord(result){
    if(!current||current.role!=="host"||current.recordSubmitted||current.forfeitRequested)return;
    const scores=result?.scores;
    if(!Array.isArray(scores)||scores.length!==2||!scores.every(n=>Number.isInteger(n)&&n>=0&&n<=999)||scores[0]===scores[1])return;
    const match=current;
    match.recordSubmitted=true;
    const submit=async()=>{
      if(!match.recordMatchId){
        const records=await readRecords(match.code);
        match.recordMatchId=records.matchId;
      }
      if(!match.recordMatchId)throw Error("Match record ID unavailable");
      const entry={code:match.code,matchId:match.recordMatchId,scores:scores.slice()};
      updateFinalQueue(entry);
      await sendFinal(entry);
    };
    recordSave=submit().catch(()=>submit()).catch(e=>{console.warn("[H2H] Record submission failed; queued when ID available",e.message);});
  }
  const lastPreview = {host:"",guest:""};
  const teams = new Map();
  const FBS_EXTRA = new Set([166,167,178,188,215,217,287]);
  // 2026 football affiliations. UIDs originally follow older conference blocks.
  const CONFERENCE_RANGES = [
    ["ACC",32,45],["American",46,56],["Big 12",57,66],["Big Ten",67,80],
    ["CUSA",81,94],["Independent",95,101],["MAC",102,113],
    ["Mountain West",114,125],["Pac-12",126,137],["SEC",138,151],
    ["Sun Belt",152,162],["UAC",163,168],["Big Sky",169,180],
    ["OVC",181,186],["CAA",187,198],["Ivy League",199,206],
    ["MEAC",207,212],["MVFC",213,223],["NEC",224,231],
    ["OVC",232,238],["Patriot League",239,245],["Pioneer",246,256],
    ["SoCon",257,265],["Southland",266,273],["SWAC",274,285],
    ["UAC",286,291],["CIAA",299,309],["MEC",310,318],["NE10",319,326],
    ["PSAC",327,341],["Conference Carolinas",342,348],["SAC",349,358],
    ["SIAC",359,371],["GSC",372,374],["GLIAC",375,382],
    ["GLVC",383,391],["GMAC",392,401],["NSIC",402,415],
    ["GAC",416,427],["LSC",428,437],["MIAA",438,447],["RMAC",448,457]
  ];
  const CONFERENCE_OVERRIDES = {
    46:"Big 12",48:"Big 12",51:"ACC",56:"Big 12",61:"SEC",64:"SEC",
    81:"American",83:"American",84:"Sun Belt",85:"Sun Belt",87:"American",
    88:"Sun Belt",89:"American",90:"Sun Belt",91:"American",
    92:"Mountain West",93:"American",95:"CUSA",96:"American",
    97:"Big 12",98:"CUSA",101:"MAC",110:"Mountain West",
    115:"Pac-12",116:"Pac-12",117:"Pac-12",121:"Pac-12",124:"Pac-12",
    126:"Big 12",127:"Big 12",128:"ACC",129:"Big 12",
    130:"Big Ten",131:"Pac-12",132:"ACC",133:"Big Ten",134:"Big Ten",
    135:"Big 12",136:"Big Ten",137:"Pac-12",160:"Pac-12",
    166:"CUSA",167:"CUSA",178:"MAC",188:"CUSA",215:"CUSA",
    217:"Mountain West",287:"CUSA",181:"CAA",182:"CAA",
    183:"OVC",184:"OVC",185:"CAA",186:"NEC",
    194:"Patriot League",197:"Patriot League",198:"Patriot League",
    222:"OVC",228:"CAA",229:"Independent",234:"MVFC",237:"SoCon",
    288:"Big Sky",289:"Southland",291:"Big Sky",292:"CAA",
    293:"NEC",294:"UAC",295:"NEC",296:"Southland",
    297:"Independent",298:"UAC",429:"GNAC",437:"GNAC",458:"GAC"
  };
  function affiliation(uid){
    const id=Number(uid);
    const division=id>=299?"D2":((id>=32&&id<=162)||FBS_EXTRA.has(id))?"FBS":"FCS";
    const range=CONFERENCE_RANGES.find(([,start,end])=>id>=start&&id<=end);
    return {division,conference:CONFERENCE_OVERRIDES[id]||(range&&range[0])||"Independent"};
  }

  let current = null, peer = null, inputs = null, events = null, remoteIce = [];
  let pollTimer = null, pingTimer = null, waitSince = 0, latestSignal = 0;
  let sendingPoll = false, lastState = null, lastPingAt = 0, latency = null;
  let lastStatePollAt = 0;
  let activeView = "", connectionStatus = "NOT CONNECTED", lastStatus = "";
  let launched=false, launching=false, idleTimer=null;
  let preloadPending=null, resetPromise=null, matchmakingEpoch=0;
  let lobbyRevision=0, pendingStateRefresh=false, lobbyReconnectTimer=null;
  let statsTimer=null, statsPending=null;
  function stopStats(){clearInterval(statsTimer);statsTimer=null;}
  function startStats(){
    stopStats();
    const online=$("h2h-online-count"), estimate=$("h2h-estimated-wait");
    const refresh=async()=>{
      if(root.style.display!=="block" || (online && $("h2h-online-count")!==online) || (estimate && $("h2h-estimated-wait")!==estimate))return;
      try{
        if(!statsPending){
          statsPending=(async()=>{if(resetPromise)await resetPromise;return api("stats");})().finally(()=>{statsPending=null;});
        }
        const stats=await statsPending;
        if(online && $("h2h-online-count")===online)online.textContent=Number.isInteger(stats.online)?stats.online+" PLAYER"+(stats.online===1?"":"S")+" ONLINE":"ONLINE COUNT UNAVAILABLE";
        if(estimate && $("h2h-estimated-wait")===estimate){
          let label="COLLECTING DATA";
          if(stats.available>0)label="MATCH AVAILABLE";
          else if(Number.isFinite(stats.typicalWaitSeconds)){
            const elapsed=activeView==="waiting"?Math.floor((Date.now()-waitSince)/1000):0;
            const remaining=stats.typicalWaitSeconds-elapsed;
            label=remaining<=0 && elapsed>0?"LONGER THAN USUAL":remaining<60?"UNDER 1 MIN":Math.ceil(remaining/60)+" MIN";
          }
          estimate.textContent="ESTIMATED WAIT: "+label;
        }
      }catch(_){
        if(online && $("h2h-online-count")===online)online.textContent="ONLINE COUNT UNAVAILABLE";
        if(estimate && $("h2h-estimated-wait")===estimate)estimate.textContent="ESTIMATED WAIT: SERVICE UNAVAILABLE";
      }
    };
    refresh();statsTimer=setInterval(refresh,12000);
  }
  function clearRemoteMatch(){
    if(!resetPromise)resetPromise=api("reset").finally(()=>{resetPromise=null;});
    return resetPromise;
  }
  const preloadKey=match=>JSON.stringify([match.hostTeam,match.guestTeam,match.hostUniform,
    match.guestUniform,match.settings?.direction,match.settings?.quarters]);
  async function preloadMatchField(match){
    const begun=performance.now();
    while(typeof window.RBC27PreloadMatchArt!=="function"){
      if(performance.now()-begun>12000)throw Error("Field switcher did not initialize");
      await new Promise(resolve=>setTimeout(resolve,80));
    }
    const result=await window.RBC27PreloadMatchArt(match.guestTeam,match.hostTeam,{});
    if(result.some(part=>part.status!=="fulfilled"))
      throw Error("Unable to preload the selected stadium");
  }
  function waitForGuestField(key){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{
        if(preloadPending?.key===key)preloadPending=null;
        reject(Error("Other player could not preload the field"));
      },25000);
      preloadPending={key,finish:(error)=>{
        clearTimeout(timer);preloadPending=null;
        error?reject(Error(error)):resolve();
      }};
    });
  }
  let lastLocalActivity=0, lastOpponentActivity=0;
  const AFK_LIMIT_MS=60000;
  function markActivity(event){
    if(activeView!=="game" || event?.isTrusted===false)return;
    lastLocalActivity=Date.now();
  }
  // Only actual local user activity counts, never network packets or animation.
  for(const name of ["pointerdown","pointermove","keydown","touchstart","wheel"])
    window.addEventListener(name,markActivity,{capture:true,passive:true});
  function watchActivity(){
    clearInterval(idleTimer);
    lastLocalActivity=Date.now();lastOpponentActivity=lastLocalActivity;
    idleTimer=setInterval(()=>{
      if(activeView!=="game" || !current)return;
      const now=Date.now();
      try{
        if(Array.from(navigator.getGamepads?.()||[]).some(p=>p &&
          (p.buttons.some(b=>b.pressed) || p.axes.some(a=>Math.abs(a)>.22))))
          lastLocalActivity=now;
      }catch(_){}
      // A participant watching the opposing offense or a kick is not AFK.
      // The match engine determines whether this peer actually owes input.
      if(window.RBC27H2HGameplay?.active &&
         !window.RBC27H2HGameplay.requiresLocalInput)lastLocalActivity=now;
      if(now-lastLocalActivity>=AFK_LIMIT_MS){quitGame();return;}
      if(now-lastOpponentActivity>=AFK_LIMIT_MS){remoteEnded();return;}
      sendEvent({type:"native-activity",idleFor:now-lastLocalActivity});
    },2000);
  }
  const styles = document.createElement("style");
  styles.textContent = [
    "@font-face{font-family:RBCByte;src:url('/html5game/ByteBounce.ttf') format('truetype');font-display:swap}",
    "@font-face{font-family:RBCPixel;src:url('/html5game/PixelPurl.ttf') format('truetype');font-display:swap}",
    "@font-face{font-family:RBCOperator8;src:url('/beta/PixelOperator8-Bold.woff2') format('woff2');font-display:swap}",
    "#rbc-h2h-root{position:fixed;z-index:100000;inset:0;overflow:auto;background:#0b3069;color:white;font-family:RBCOperator8,monospace;display:none;overscroll-behavior:contain}",
    "#rbc-h2h-root *{box-sizing:border-box}",
    "#rbc-h2h-root .panel{width:min(1100px,96vw);min-height:min(94dvh,570px);margin:3dvh auto;padding:clamp(12px,2.5vw,26px);text-align:center;display:flex;flex-direction:column;gap:14px}",
    "#rbc-h2h-root h1{font:clamp(26px,5vw,65px) RBCOperator8,monospace;line-height:1.02;margin:2px 0 10px;text-transform:uppercase}",
    "#rbc-h2h-root h2{font:clamp(22px,3vw,40px) RBCOperator8,monospace;margin:2px 0}",
    "#rbc-h2h-root p{font:clamp(14px,1.8vw,22px) RBCOperator8,monospace;margin:4px 0}",
    "#rbc-h2h-root .h2h-btn,#rbc-h2h-root select,#rbc-h2h-root input{font:clamp(16px,2vw,24px) RBCOperator8,monospace;border:4px solid white;color:#fff;background:#0b3069;box-shadow:5px 5px #202632;min-height:49px;padding:7px 15px;border-radius:0}",
    "#rbc-h2h-root .h2h-btn{cursor:pointer;text-align:center}",
    "#rbc-h2h-root .h2h-btn:active{transform:translate(3px,3px);box-shadow:2px 2px #202632}",
    "#rbc-h2h-root .h2h-btn:disabled{opacity:.5;cursor:default}",
    "#rbc-h2h-root input{letter-spacing:4px;text-align:center;width:min(230px,90%)}",
    "#rbc-h2h-root select{font-size:17px;max-width:100%;width:100%;background:#0c3772}",
    "#rbc-h2h-root .stack{display:flex;flex-direction:column;gap:15px;align-items:center;margin:auto;width:min(420px,100%)}",
    "#rbc-h2h-root .stack .h2h-btn{width:100%;font-size:clamp(19px,3vw,30px)}",
    "#rbc-h2h-root .h2h-menu-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,420px) minmax(0,1fr);gap:22px;align-items:center;width:100%;margin:auto 0}",
    "#rbc-h2h-root .h2h-menu-layout .stack{margin:0;width:100%}",
    "#rbc-h2h-root .h2h-identity{display:flex;flex-direction:column;gap:9px;min-width:0;width:min(260px,100%);text-align:left;justify-self:start}",
    "#rbc-h2h-root .h2h-identity label{font:clamp(16px,1.7vw,21px) RBCOperator8,monospace}",
    "#rbc-h2h-root .h2h-identity input{width:100%;font-size:clamp(15px,1.7vw,20px);letter-spacing:1px;text-align:left;min-width:0}",
    "#rbc-h2h-root .h2h-identity input[aria-invalid=true]{border-color:#ffb8b8}",
    "#rbc-h2h-root .h2h-identity p{font-size:12px;line-height:1.35;text-align:left}",
    "#rbc-h2h-root .h2h-muted{font-size:16px;opacity:.8}",
    "#rbc-h2h-root .h2h-leaderboard-header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px}",
    "#rbc-h2h-root .h2h-leaderboard-header .h2h-btn{justify-self:start;min-height:42px;padding:5px 9px;font-size:clamp(12px,1.8vw,20px)}",
    "#rbc-h2h-root .h2h-leaderboard-header h1{font-size:clamp(20px,4vw,46px);margin:0}",
    "#rbc-h2h-root .h2h-leaderboard{border-collapse:collapse;table-layout:fixed;width:min(850px,100%);margin:0 auto;font-size:clamp(12px,2vw,23px);font-variant-numeric:tabular-nums}",
    "#rbc-h2h-root .h2h-leaderboard th,#rbc-h2h-root .h2h-leaderboard td{border-bottom:2px solid #aac7ed;padding:10px 5px;overflow-wrap:anywhere;text-align:center}",
    "#rbc-h2h-root .h2h-leaderboard th:first-child,#rbc-h2h-root .h2h-leaderboard td:first-child{text-align:left;width:48%}",
    "#rbc-h2h-root .h2h-leaderboard th:nth-child(2){width:22%}",
    "#rbc-h2h-root .h2h-leaderboard th{background:#174783}",
    "#rbc-h2h-root .h2h-error{min-height:25px;color:#ffd2a7;font-size:18px}",
    "#rbc-h2h-root .h2h-row{display:flex;align-items:center;justify-content:center;gap:15px;flex-wrap:wrap}",
    "#rbc-h2h-root .h2h-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(235px,.8fr) minmax(0,1fr);gap:16px;align-items:start;flex:1}",
    "#rbc-h2h-root .h2h-team{display:flex;flex-direction:column;gap:10px;align-items:center;min-width:0}",
    "#rbc-h2h-root .h2h-team img{height:clamp(45px,7vw,80px);width:clamp(45px,7vw,80px);object-fit:contain;image-rendering:pixelated}",
    "#rbc-h2h-root .h2h-uniform-preview{width:105px;height:140px;image-rendering:pixelated;visibility:hidden;object-fit:contain}",
    "#rbc-h2h-root .h2h-preview-slot{height:140px;display:grid;place-items:center}",
    "#rbc-h2h-root .h2h-team strong{font-size:clamp(20px,3vw,34px);white-space:normal}",
    "#rbc-h2h-root .h2h-filter-row{width:100%;display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:8px}",
    "#rbc-h2h-root .h2h-filter-row label{min-width:0;display:flex;flex-direction:column;gap:4px;font:14px RBCOperator8,monospace}",
    "#rbc-h2h-root .h2h-filter-row select{font-size:clamp(12px,1.4vw,17px);padding:6px;min-height:43px;min-width:0}",
    "#rbc-h2h-root .h2h-match-code{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;font:clamp(16px,1.7vw,22px) RBCOperator8,monospace}",
    "#rbc-h2h-root .h2h-code-value{font:clamp(23px,2.7vw,35px) RBCOperator8,monospace;letter-spacing:2px;color:#fff;background:#174783;border:2px solid #fff;padding:8px 12px;user-select:all}",
    "#rbc-h2h-root .h2h-settings{border:3px solid white;padding:15px;display:flex;flex-direction:column;gap:12px}",
    "#rbc-h2h-root .h2h-settings label{font-size:18px}",
    "#rbc-h2h-root .h2h-settings select{width:100%}",
    "#rbc-h2h-root .h2h-final-teams{display:grid;grid-template-columns:1fr 1fr;gap:clamp(10px,3vw,36px);width:min(820px,100%);margin:15px auto}",
    "#rbc-h2h-root .h2h-final-team{border:3px solid white;padding:clamp(10px,2vw,22px);display:flex;align-items:center;flex-direction:column;gap:8px;min-width:0}",
    "#rbc-h2h-root .h2h-final-team img{height:clamp(58px,10vw,98px);width:clamp(58px,10vw,98px);object-fit:contain;image-rendering:pixelated}",
    "#rbc-h2h-root .h2h-final-team strong{font-size:clamp(14px,2.7vw,26px);overflow-wrap:anywhere}",
    "#rbc-h2h-root .h2h-final-score{font-size:clamp(52px,11vw,95px);line-height:1}",
    "#rbc-h2h-root .h2h-final-periods{border-collapse:collapse;margin:4px auto 18px;width:min(790px,100%);font-size:clamp(11px,1.8vw,18px)}",
    "#rbc-h2h-root .h2h-final-periods th,#rbc-h2h-root .h2h-final-periods td{padding:8px 5px;border-bottom:2px solid #aac7ed;text-align:center}",
    "#rbc-h2h-root .h2h-final-periods th:first-child,#rbc-h2h-root .h2h-final-periods td:first-child{text-align:left}",
    "#rbc-h2h-root .h2h-final-periods th:last-child,#rbc-h2h-root .h2h-final-periods td:last-child{font-weight:bold}",
    "@media(max-width:840px){#rbc-h2h-root .h2h-menu-layout{display:flex;flex-direction:column;gap:18px}#rbc-h2h-root .h2h-menu-layout>span{display:none}#rbc-h2h-root .h2h-menu-layout .stack{width:min(420px,100%)}#rbc-h2h-root .h2h-identity{width:min(420px,100%);align-self:center}}",
    "@media(max-width:640px){#rbc-h2h-root .h2h-columns{grid-template-columns:1fr 1fr}#rbc-h2h-root .h2h-settings{grid-column:1/3;grid-row:2}#rbc-h2h-root .panel{gap:9px}#rbc-h2h-root .h2h-team img{height:54px;width:54px}#rbc-h2h-root .h2h-uniform-preview{width:82px;height:110px}#rbc-h2h-root .h2h-preview-slot{height:110px}}"
  ].join("\n");
  document.head.appendChild(styles);
  const root = document.createElement("div");
  root.id = "rbc-h2h-root";
  root.setAttribute("role","dialog");
  root.setAttribute("aria-modal","true");
  root.setAttribute("aria-label","RBC27 online multiplayer");
  document.body.appendChild(root);
  // Prevent modal clicks from reaching the underlying GameMaker input loop.
  for(const type of ["pointerdown","pointerup","mousedown","mouseup","click","touchstart","touchend","wheel"])
    root.addEventListener(type,event=>event.stopPropagation());
  const esc = (value) => String(value||"").replace(/[&<>"']/g,s=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[s]));
  const makeButton = (label,id) => '<button type="button" class="h2h-btn" id="'+id+'">'+label+'</button>';
  const buttonClick = (id,fn) => { const b=$(id); if(b)b.addEventListener("click",fn); };
  const error = (message) => {const node=$("h2h-error");if(node)node.textContent=message||"";};
  const status = (message) => {if(message===lastStatus)return;lastStatus=message; const n=$("h2h-status");if(n)n.textContent=message;};
  const panel = (body) => {stopStats();root.innerHTML='<div class="panel">'+body+'<p id="h2h-error" class="h2h-error" role="alert"></p></div>';};
  const show = (v) => {if(!v)stopStats();root.style.display=v?"block":"none";};
  async function loadTeams() {
    if(teams.size)return;
    const sources=["/html5game/v2/lookup.csv","/html5game/v2/d2/lookup.csv"];
    for(const source of sources) {
      try {
        const result=await fetch(source,{credentials:"same-origin"});
        if(!result.ok)continue;
        const lines=(await result.text()).replace(/\r/g,"").split("\n");
        const header=lines.shift().split("\t").map(x=>x.toLowerCase());
        const uid=header.indexOf("uid"),name=header.indexOf("name"),logo=header.indexOf("logo"),color=header.indexOf("color");
        if(uid<0||name<0)continue;
        for(const line of lines) {
          const parts=line.split("\t");const id=Number(parts[uid]);
          if(!Number.isInteger(id)||!parts[name])continue;
          teams.set(id,{id,name:parts[name],logo:parts[logo]||"",color:parts[color]||"",...affiliation(id)});
        }
      }catch(e){console.warn("[H2H] Team list unavailable",e.message)}
    }
  }
  function team(id){return teams.get(Number(id))|| (Number(id)===DEFAULT_TEAM?{id:DEFAULT_TEAM,name:"Air Force",logo:"Air Force Logo.png",color:"0033A0",...affiliation(DEFAULT_TEAM)}:{id,name:"Choose Team",logo:"",color:"0b3069",...affiliation(id)});}
  function logo(id){
    const value=team(id).logo;
    return value?"/html5game/logos/"+value.split("/").map(encodeURIComponent).join("/"):"/icons/icon-192.png";
  }
  function readUsernameInput(){
    const field=$("h2h-username-input");
    if(!field)return true;
    const checked=validateUsername(field.value);
    if(checked.error){
      field.setAttribute("aria-invalid","true");
      error(checked.error);
      return false;
    }
    field.removeAttribute("aria-invalid");
    username=checked.value;
    error("");
    try{localStorage.setItem(USERNAME_KEY,username);}catch(_){}
    scheduleProfile();
    return true;
  }
  function menu(){
    activeView="menu";
    panel('<h1>HEAD TO HEAD</h1><p id="h2h-online-count" role="status" style="color:#b6ffc6">CHECKING ONLINE PLAYERS...</p><div class="h2h-menu-layout">'+
      '<span aria-hidden="true"></span><div class="stack">'+
      makeButton("JOIN RANDOM MATCH","h2h-random")+
      makeButton("HOST PRIVATE MATCH","h2h-host")+
      makeButton("JOIN WITH CODE","h2h-join-menu")+
      makeButton("LEADERBOARD","h2h-leaderboard-open")+
      makeButton("BACK","h2h-back")+
      '</div><div class="h2h-identity">'+
      '<label for="h2h-username-input">USERNAME</label>'+
      '<input id="h2h-username-input" type="text" maxlength="16" autocomplete="nickname" '+
      'spellcheck="false" autocapitalize="off" placeholder="REQUIRED" required aria-label="Online username" value="'+esc(username)+'">'+
      '<p class="h2h-muted">ENTER A USERNAME TO PLAY ONLINE</p><p id="h2h-own-record" class="h2h-muted">CHECKING ONLINE RECORD...</p></div></div>'+
      '<p class="h2h-muted">ONLINE MATCHMAKING BETA • LIVE FOOTBALL SYNC IN DEVELOPMENT</p>');
    $("h2h-username-input").addEventListener("input",readUsernameInput);
    buttonClick("h2h-back",()=>{syncProfile().catch(()=>{});close();});
    buttonClick("h2h-leaderboard-open",()=>{leaderboard();});
    buttonClick("h2h-random",()=>startMatch("random"));
    buttonClick("h2h-host",()=>startMatch("create"));
    buttonClick("h2h-join-menu",()=>{if(readUsernameInput())joinMenu();});
    startStats();retryFinals().then(refreshOwnRecord).catch(()=>refreshOwnRecord());syncProfile().catch(()=>{});
  }
  async function leaderboard(offset=0){
    activeView="leaderboard";
    panel('<div class="h2h-leaderboard-header">'+makeButton("BACK","h2h-back")+
      '<h1>LEADERBOARD</h1><span aria-hidden="true"></span></div>'+
      '<p class="h2h-muted">MINIMUM 3 COMPLETED GAMES</p>'+
      '<p id="h2h-board-status" role="status">LOADING LEADERBOARD...</p>'+
      '<table class="h2h-leaderboard"><thead><tr><th scope="col">USERNAME</th><th scope="col">RECORD</th><th scope="col">WIN %</th></tr></thead><tbody id="h2h-board-rows"></tbody></table>'+
      '<div class="h2h-row" id="h2h-board-nav"></div>');
    root.scrollTop=0;
    buttonClick("h2h-back",menu);
    const rows=$("h2h-board-rows"),notice=$("h2h-board-status"),nav=$("h2h-board-nav");
    try{
      if(resetPromise)await resetPromise;
      if(statsPending)await statsPending.catch(()=>{});
      await syncProfile().catch(()=>{});
      await Promise.resolve(recordSave).catch(()=>{});
      const result=await api("leaderboard",{data:{offset}});
      if(activeView!=="leaderboard"||$("h2h-board-rows")!==rows)return;
      const players=Array.isArray(result.players)?result.players:[];
      for(const player of players){
        if(!Number.isInteger(player.wins)||!Number.isInteger(player.losses)||!Number.isFinite(player.winPct))continue;
        const row=document.createElement("tr");
        for(const value of [safeUsername(player.username)||"PLAYER",recordLabel(player),player.winPct.toFixed(2)+"%"]){
          const cell=document.createElement("td");cell.textContent=value;row.appendChild(cell);
        }
        rows.appendChild(row);
      }
      notice.textContent=players.length?"" : "NO QUALIFYING PLAYERS YET";
      if(offset>0)nav.insertAdjacentHTML("beforeend",makeButton("PREVIOUS","h2h-board-prev"));
      if(offset+players.length<result.total&&players.length)nav.insertAdjacentHTML("beforeend",makeButton("NEXT","h2h-board-next"));
      buttonClick("h2h-board-prev",()=>leaderboard(Math.max(0,offset-100)));
      buttonClick("h2h-board-next",()=>leaderboard(offset+100));
    }catch(e){
      if(activeView!=="leaderboard"||$("h2h-board-rows")!==rows)return;
      notice.textContent="LEADERBOARD UNAVAILABLE";
      nav.innerHTML=makeButton("RETRY","h2h-board-retry");
      buttonClick("h2h-board-retry",()=>leaderboard(offset));
    }
  }
  function joinMenu(){
    activeView="join";
    panel('<h1>JOIN MATCH</h1><div class="stack">'+
      '<input id="h2h-code-input" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="000000" autocomplete="off" aria-label="Six digit match code">'+
      makeButton("JOIN","h2h-submit-code")+makeButton("BACK","h2h-back")+"</div>");
    buttonClick("h2h-back",menu);
    const doJoin=async()=>{const code=$("h2h-code-input").value.trim();if(!CODE_RE.test(code)){error("ENTER A SIX-DIGIT CODE");return;}await startMatch("join",code);};
    buttonClick("h2h-submit-code",doJoin);
    const codeField=$("h2h-code-input");
    codeField.addEventListener("input",()=>{
      const digits=codeField.value.replace(/\D/g,"").slice(0,6);
      if(codeField.value!==digits)codeField.value=digits;
    });
    codeField.addEventListener("keydown",e=>{
      e.stopPropagation();
      if(e.key==="Enter"){e.preventDefault();doJoin();}
    });
    codeField.focus({preventScroll:true});
  }
  async function startMatch(action,code){
    if(current || activeView==="connecting")return;
    if(activeView==="menu" && !readUsernameInput())return;
    if(!safeUsername(username)){menu();error("ENTER A USERNAME FIRST");return;}
    const attempt=++matchmakingEpoch;
    activeView="connecting";
    panel('<h1>ONLINE MATCH</h1><div class="stack"><h2 id="h2h-status">CONNECTING...</h2>'+
      '<p id="h2h-clock">WAIT TIME 00:00</p>'+makeButton("CANCEL","h2h-cancel")+"</div>");
    buttonClick("h2h-cancel",()=>leave());
    try {
      // The menu cannot own a live match. Retire stale server rows before
      // claiming a new lobby, including rows left by browser restarts.
      if(statsPending)await statsPending.catch(()=>{});
      await clearRemoteMatch();
      await syncProfile().catch(()=>{});
      if(attempt!==matchmakingEpoch || activeView!=="connecting")return;
      const data=await api(action,code?{code}:{});
      if(attempt!==matchmakingEpoch || activeView!=="connecting"){
        api("leave",{code:data.code}).catch(()=>{});
        return;
      }
      // Make both-direction play the real, shared server default for new lobbies.
      // Do not overwrite a pre-existing match when joining as its guest.
      if(data.role==="host"&&(action==="create"||action==="random")){
        try{
          await api("update",{code:data.code,data:{
            settings:{even:true,direction:"both",quarters:2}
          }});
        }catch(e){console.warn("[H2H] Could not initialize match defaults",e.message)}
      }
      if(attempt!==matchmakingEpoch || activeView!=="connecting"){
        api("leave",{code:data.code}).catch(()=>{});
        return;
      }
      current={code:data.code,role:data.role,public:action==="random"};
      launched=false;
      waitSince=Date.now(); latestSignal=0;lastState=null;
      waiting();
      await update();
      pollTimer=setInterval(update,1600);
    } catch(e) {
      if(attempt===matchmakingEpoch){current=null;status("UNAVAILABLE");error(e.message);}
    }
  }
  function waiting() {
    if(!current)return;
    activeView="waiting";
    const isHost=current.role==="host";
    panel('<h1>'+(current.public?"RANDOM MATCH":"PRIVATE MATCH")+'</h1>'+
      '<div class="stack"><h2 id="h2h-status">WAITING FOR PLAYER...</h2>'+
      '<p>'+(isHost?'MATCH CODE: <strong>'+esc(current.code)+'</strong>':"JOINING "+esc(current.code))+'</p>'+
      '<p id="h2h-clock">WAIT TIME 00:00</p>'+
      (current.public?'<p id="h2h-estimated-wait" class="h2h-muted" role="status">ESTIMATED WAIT: CHECKING...</p>':'<p class="h2h-muted">WAITING FOR INVITED PLAYER</p>')+
      (isHost&&!current.public?makeButton("COPY CODE","h2h-copy"):"")+
      makeButton("CANCEL","h2h-cancel")+'</div>');
    buttonClick("h2h-cancel",()=>leave());
    buttonClick("h2h-copy",()=>navigator.clipboard?.writeText(current.code).catch(()=>{}));
    if(current.public)startStats();
  }
  function displayTeam(which,owner){
    return '<div class="h2h-team"><p>'+owner+'</p><p id="h2h-'+which+'-username" class="h2h-muted"></p>'+
      '<div class="h2h-preview-slot"><canvas id="h2h-'+which+'-kit" class="h2h-uniform-preview" width="15" height="20" aria-label="Native uniform preview"></canvas></div>'+
      '<img id="h2h-'+which+'-logo" alt="Team logo">'+
      '<strong id="h2h-'+which+'-name">AIR FORCE</strong>'+
      '<div class="h2h-filter-row"><label>DIVISION<select id="h2h-'+which+'-division" aria-label="'+owner+' division"></select></label>'+
      '<label>CONFERENCE<select id="h2h-'+which+'-conference" aria-label="'+owner+' conference"></select></label></div>'+
      '<select id="h2h-'+which+'-team" aria-label="'+owner+' team"></select>'+
      '<select id="h2h-'+which+'-uniform" aria-label="'+owner+' uniform">'+
      ['HOME','AWAY'].map(v=>'<option value="'+v+'">'+v+'</option>').join("")+
      '</select><button type="button" class="h2h-btn" id="h2h-'+which+'-roster">ROSTER</button>'+
      '<p id="h2h-'+which+'-ready">NOT READY</p></div>';
  }

  // Preserve the canonical "ALT 4" form used by the Supabase RPC and native game.
  // Accept both ALT4 and ALT 4 when reading lobby state from older clients.
  const kitKey = name => {
    const compact=String(name||"HOME").toUpperCase().replace(/\s+/g,"");
    return /^ALT(?:10|[1-9])$/.test(compact)?"ALT "+compact.slice(3):compact;
  };
  const sortedTeams = list => [...list].sort((a,b)=>a.name.localeCompare(b.name));
  function setOptions(node,choices,selected){
    node.replaceChildren();
    for(const choice of choices){
      const option=document.createElement("option");
      option.value=String(choice.value);option.textContent=choice.label;
      node.appendChild(option);
    }
    if(selected!=null)node.value=String(selected);
  }
  function conferenceChoices(division){
    return [...new Set([...teams.values()].filter(t=>t.division===division).map(t=>t.conference))].sort();
  }
  function selectConferences(which,division,preferred){
    const select=$("h2h-"+which+"-conference");
    const choices=conferenceChoices(division);
    const chosen=choices.includes(preferred)?preferred:choices[0];
    setOptions(select,choices.map(name=>({value:name,label:name.toUpperCase()})),chosen);
    return chosen;
  }
  function selectTeams(which,division,conference,preferred){
    const select=$("h2h-"+which+"-team");
    const choices=sortedTeams([...teams.values()].filter(t=>t.division===division&&t.conference===conference));
    const chosen=choices.some(t=>t.id===Number(preferred))?Number(preferred):choices[0]?.id;
    setOptions(select,choices.map(t=>({value:t.id,label:t.name})),chosen);
    return chosen;
  }
  function syncTeamFilters(which,tid){
    const division=team(tid).division,conference=team(tid).conference;
    const div=$("h2h-"+which+"-division"),conf=$("h2h-"+which+"-conference");
    if(!div||!conf)return;
    const divisionChanged=div.value!==division;
    if(divisionChanged)div.value=division;
    if(divisionChanged||conf.value!==conference||!conf.options.length)
      selectConferences(which,division,conference);
    const selected=$("h2h-"+which+"-team");
    if(selected.value!==String(tid)||!selected.options.length||divisionChanged)
      selectTeams(which,division,conference,tid);
  }
  function changeTeam(which,uid){
    const tid=Number(uid);
    const chosen=$("h2h-"+which+"-uniform")?.value|| (which==="guest"?"AWAY":"HOME");
    const choices=window.RBC27H2HKit?.available(tid)||["HOME","AWAY"];
    // Team changes must not carry an unavailable previous team's alternate.
    const uniform=choices.some(name=>kitKey(name)===kitKey(chosen))
      ? kitKey(chosen):(which==="guest"?"AWAY":"HOME");
    change({team:tid,uniform});
  }
  function fillTeamSelect(which){
    const division=$("h2h-"+which+"-division");
    if(!division)return;
    const own=which===current.role;
    setOptions(division,["FBS","FCS","D2"].map(v=>({value:v,label:v})),"FBS");
    syncTeamFilters(which,Number(lastState?.[which+"Team"])||DEFAULT_TEAM);
    division.disabled=!own;
    $("h2h-"+which+"-conference").disabled=!own;
    $("h2h-"+which+"-team").disabled=!own;
    $("h2h-"+which+"-uniform").disabled=!own;
    division.onchange=()=>{
      const conference=selectConferences(which,division.value);
      const tid=selectTeams(which,division.value,conference);
      if(tid!=null)changeTeam(which,tid);
    };
    $("h2h-"+which+"-conference").onchange=()=>{
      const tid=selectTeams(which,division.value,$("h2h-"+which+"-conference").value);
      if(tid!=null)changeTeam(which,tid);
    };
    $("h2h-"+which+"-team").onchange=e=>changeTeam(which,Number(e.target.value));
    $("h2h-"+which+"-uniform").onchange=e=>change({uniform:kitKey(e.target.value)});
    buttonClick("h2h-"+which+"-roster",()=>error("THE NATIVE ROSTER VIEW IS NOT YET CONNECTED TO ONLINE LOBBIES"));
  }
  function lobby(){
    activeView="lobby";
    refreshMatchRecords();
    const isHost=current.role==="host";
    panel('<h1>ONLINE MATCH</h1><div class="h2h-columns">'+
      displayTeam("guest","AWAY PLAYER")+
      '<div class="h2h-settings"><h2>SETTINGS</h2>'+
      '<label>EVEN TEAMS<select id="h2h-even"><option value="true">ON</option><option value="false">OFF</option></select></label>'+
      '<label>DRIVE DIRECTION<select id="h2h-dir"><option value="both">BOTH</option><option value="right">RIGHT</option><option value="left">LEFT</option></select></label>'+
      '<label>QUARTERS<select id="h2h-quarters"><option value="1">1 MIN</option><option value="2">2 MINS</option><option value="3">3 MINS</option></select></label>'+
      '<p class="h2h-muted">HOST CONTROLS MATCH SETTINGS</p>'+
      '<div class="h2h-match-code"><span>MATCH CODE</span><strong class="h2h-code-value">'+esc(current.code)+'</strong></div>'+
      '<p id="h2h-network" class="h2h-muted">CONNECTING...</p>'+
      '</div>'+displayTeam("host","HOME / HOST")+
      '</div><div class="h2h-row">'+makeButton("QUIT MATCH","h2h-leave")+
      makeButton("READY?","h2h-ready")+
      '</div>'+
      '<p class="h2h-muted">BOTH PLAYERS READY = START NATIVE ONLINE GAME</p>');
    buttonClick("h2h-leave",()=>leave());
    buttonClick("h2h-ready",()=>change({ready:!((lastState||{})[current.role+"Ready"])}));
    fillTeamSelect("host");fillTeamSelect("guest");
    for(const id of ["h2h-even","h2h-dir","h2h-quarters"]){
      $(id).disabled=!isHost;
      $(id).onchange=()=>change({settings:{
        even:$("h2h-even").value==="true",direction:$("h2h-dir").value,
        quarters:Number($("h2h-quarters").value)}});
    }
    if(lastState)syncLobby(lastState);
  }
  async function change(data){
    if(!current || activeView!=="lobby")return;
    const match=current;
    // Any edit invalidates a pending BOTH-READY field preload. Never start
    // an old team/settings combination after either side changes a select.
    lobbyRevision++;
    try{
      await api("update",{code:match.code,data});
      if(current!==match || activeView!=="lobby")return;
      error("");
      sendEvent({type:"lobby-changed"});
      await update(true);
    }catch(e){if(current===match)error(e.message)}
  }
  function syncLobby(state) {
    if(activeView!=="lobby"||!current)return;
    for(const who of ["host","guest"]){
      $("h2h-"+who+"-username").textContent=(who===current.role?username:(peerUsername||"WAITING FOR USERNAME"))+(matchRecords?.[who+"Record"]?" ("+recordLabel(matchRecords[who+"Record"])+")":"");
      const tid=Number(state[who+"Team"])||DEFAULT_TEAM;
      syncTeamFilters(who,tid);
      const uniform=$("h2h-"+who+"-uniform");
      const kitName=kitKey(state[who+"Uniform"]||(who==="guest"?"AWAY":"HOME"));
      if(uniform&&document.activeElement!==uniform){
        const choices=window.RBC27H2HKit?.available(tid)||["HOME","AWAY"];
        if(Array.from(uniform.options).map(option=>option.value).join("|")!==choices.join("|")){
          uniform.replaceChildren();
          for(const name of choices){
            const option=document.createElement("option");
            option.value=name;option.textContent=name;
            uniform.appendChild(option);
          }
        }
        uniform.value=choices.find(name=>kitKey(name)===kitName)||choices[0];
      }
      $("h2h-"+who+"-name").textContent=team(tid).name.toUpperCase();
      const teamLogo=$("h2h-"+who+"-logo"),imageUrl=logo(tid);
      if(teamLogo.getAttribute("src")!==imageUrl)teamLogo.setAttribute("src",imageUrl);
      $("h2h-"+who+"-ready").textContent=state[who+"Ready"]?"READY":"NOT READY";
      const previewKey=tid+"|"+kitName;
      if(lastPreview[who]!==previewKey){
        lastPreview[who]=previewKey;
        const canvas=$("h2h-"+who+"-kit");
        if(canvas){
          canvas.style.visibility="hidden";
          Promise.resolve(window.RBC27H2HKit?.draw(canvas,tid,kitName))
            .then(ok=>{if(!ok&&lastPreview[who]===previewKey)lastPreview[who]="";})
            .catch(e=>{if(lastPreview[who]===previewKey)lastPreview[who]="";console.warn("[RBC27 H2H uniform preview]",e)});
        }
      }
    }
    $("h2h-even").value=String(!!state.settings.even);
    $("h2h-dir").value=state.settings.direction||"both";
    $("h2h-quarters").value=String([1,2,3].includes(Number(state.settings.quarters))?
      state.settings.quarters:3);
    $("h2h-ready").textContent=state[current.role+"Ready"]?"UNREADY":"READY?";
    $("h2h-network").textContent=connectionStatus;
    for(const id of ["h2h-even","h2h-dir","h2h-quarters"])$(id).disabled=current.role!=="host";
    maybeLaunch(state);
  }
  function startNativeGame(match){
    if(launched || !current || !window.RBC27H2HGameplay)return false;
    const started=window.RBC27H2HGameplay.start({
      ...match,hostUsername:safeUsername(match.hostUsername),
      guestUsername:safeUsername(match.guestUsername),
      role:current.role,code:current.code
    },{sendControl,sendEvent,
      // Unreliable visual snapshots should never queue behind seconds of
      // old animation data when a guest connection temporarily slows down.
      canSendState:()=>inputs?.readyState==="open" &&
        inputs.bufferedAmount<96*1024,
      bufferedStateBytes:()=>inputs?.bufferedAmount||0});
    if(!started)return false;
    launched=true;activeView="game";show(false);watchActivity();
    return true;
  }
  async function maybeLaunch(state){
    if(!current || current.role!=="host" || launched || launching ||
       !state?.hostReady || !state?.guestReady || state.status!=="lobby" ||
       events?.readyState!=="open" || inputs?.readyState!=="open" ||
        !peerProfileKnown)return;
    launching=true;
    const code=current.code,revision=lobbyRevision;
    const match={hostTeam:Number(state.hostTeam),guestTeam:Number(state.guestTeam),
      hostUniform:state.hostUniform,guestUniform:state.guestUniform,
      hostUsername:username,guestUsername:peerUsername,
      settings:{...state.settings}};
    try{
      const status=$("h2h-status");
      if(status)status.textContent="LOADING BOTH FIELDS...";
      const key=preloadKey(match);
      const guestReady=waitForGuestField(key);
      sendEvent({type:"native-preload-request",key,match});
      await Promise.all([preloadMatchField(match),guestReady]);
      if(!current || current.code!==code || activeView!=="lobby" ||
         revision!==lobbyRevision)return;
      // Settings updates atomically unready both players on the server.
      // Verify the latest state before START, not a stale local snapshot.
      const fresh=await api("state",{code});
      if(!current || current.code!==code || activeView!=="lobby" ||
         revision!==lobbyRevision)return;
      lastState=fresh;
      const freshMatch={hostTeam:Number(fresh.hostTeam),guestTeam:Number(fresh.guestTeam),
        hostUniform:fresh.hostUniform,guestUniform:fresh.guestUniform,
        settings:{...fresh.settings}};
      if(fresh.status!=="lobby" || !fresh.hostReady || !fresh.guestReady ||
         preloadKey(freshMatch)!==key){syncLobby(fresh);return;}
      if(!window.RBC27H2HGameplay){
        error("NATIVE GAME ENGINE NOT READY. STAYING IN LOBBY.");
        await api("update",{code,data:{ready:false}});
        sendEvent({type:"lobby-changed"});
        return;
      }
      const started=await api("start",{code});
      if(!current || current.code!==code)return;
      if(started.matchId){current.recordMatchId=started.matchId;match.recordMatchId=started.matchId;}
      // Records are optional during rollout; a stats outage must not block play.
      try{const records=await readRecords(code);match.hostRecord=recordLabel(records.hostRecord);match.guestRecord=recordLabel(records.guestRecord);current.recordMatchId=records.matchId;match.recordMatchId=records.matchId;}catch(_){}
      if(!current || current.code!==code)return;
      if(startNativeGame(match))sendEvent({type:"native-game-start",match});
      else error("NATIVE GAME FAILED TO START. USE QUIT MATCH TO REJOIN.");
    }catch(e){
      if(preloadPending)preloadPending.finish(e.message);
      if(current?.code===code && activeView==="lobby"){
        error(e.message);
        // Failed preload or settings races should not repeatedly trigger
        // another launch attempt, or delete both players' match.
        api("update",{code,data:{ready:false}}).then(()=>{
          sendEvent({type:"lobby-changed"});update(true);
        }).catch(console.warn);
      }
    }
    finally{launching=false;}
  }
  async function update(force=false){
    if(!current)return;
    // A menu-change packet received during an in-flight state request must
    // not be lost: refresh once more immediately after the older poll exits.
    if(sendingPoll){if(force)pendingStateRefresh=true;return;}
    if(!force&&peer?.connectionState==="connected"&&Date.now()-lastStatePollAt<12000)return;
    const match=current;
    sendingPoll=true;
    lastStatePollAt=Date.now();
    try{
      const state=await api("state",{code:match.code});
      if(current!==match || match.code!==state.code)return;
      const was=lastState?.guestName;lastState=state;
      const otherPresent=!!state.guestName;
      if(!otherPresent && activeView==="game"){remoteEnded();return;}
      if(!otherPresent && activeView==="lobby" && was){remoteEnded();return;}
      if(!otherPresent&&peer)closePeer();
      if(activeView==="waiting"&&otherPresent)lobby();
      if(activeView==="waiting"){
        status("WAITING FOR OPPONENT...");
        const s=Math.floor((Date.now()-waitSince)/1000);
        if($("h2h-clock"))$("h2h-clock").textContent="WAIT TIME "+String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
      }
      if(otherPresent&&!was&&activeView==="waiting")status("MATCH FOUND!");
      if(otherPresent&&!peer&&current.role==="host")await beginPeer(true);
      // Keep reading reliable signaling even when the OLD peer still claims
      // to be connected: a replacement host offer can arrive before ICE has
      // noticed that the previous connection is dead.
      if(otherPresent && (activeView==="lobby" || peer?.connectionState!=="connected")){
        const signalResponse=await api("poll",{code:current.code,since:latestSignal});
        for(const event of signalResponse.events||[]){
          latestSignal=Math.max(latestSignal,Number(event.id));
          await receiveSignal(event.data);
        }
      }
      if(activeView==="lobby")syncLobby(state);
    }catch(e){
      if(current!==match)return;
      error(e.message);
      // Only the server saying the match is gone, or an explicit peer QUIT,
      // can close a lobby. ICE disconnects aren't proof of abandonment.
      if(/expired|closed|participant/i.test(e.message))remoteEnded();
    }finally{
      sendingPoll=false;
      if(pendingStateRefresh && current && activeView==="lobby"){
        pendingStateRefresh=false;
        Promise.resolve().then(()=>update(true));
      }else pendingStateRefresh=false;
    }
  }
  async function signal(payload){
    if(current)await api("signal",{code:current.code,data:payload});
  }
  function closePeer(){
    clearInterval(pingTimer);pingTimer=null;
    const previous=peer;
    // Clear ownership BEFORE calling .close(): its delayed ICE/channel
    // callbacks must never close a replacement peer or retire the lobby.
    peer=null;inputs=null;events=null;remoteIce=[];
    try{previous?.close()}catch(_){}
    connectionStatus="DISCONNECTED";
  }
  function scheduleLobbyReconnect(){
    if(!current || activeView!=="lobby" || lobbyReconnectTimer)return;
    connectionStatus="RECONNECTING...";
    lobbyReconnectTimer=setTimeout(async()=>{
      lobbyReconnectTimer=null;
      if(!current || activeView!=="lobby")return;
      if(peer?.connectionState==="connected" &&
         events?.readyState==="open" && inputs?.readyState==="open")return;
      const code=current.code,role=current.role;
      closePeer();
      // The original host creates a fresh WebRTC offer. The guest waits for
      // it using the existing authenticated signaling RPC / match code.
      if(role==="host"){
        try{await beginPeer(true)}catch(e){console.warn("[H2H] Lobby reconnect:",e)}
      }
      if(current?.code===code && activeView==="lobby")update(true);
    },3000);
  }
  async function beginPeer(host){
    if(peer)return;
    if(!window.RTCPeerConnection){connectionStatus="WEBRTC UNSUPPORTED";return;}
    connectionStatus="CONNECTING PEERS...";
    const connection=new RTCPeerConnection({iceServers:[{urls:"stun:stun.cloudflare.com:3478"}]});
    peer=connection;
    const iceBeforeOffer=[];
    let offerSignaled=!host;
    connection.onicecandidate=e=>{
      if(peer!==connection || !e.candidate)return;
      const candidate={type:"candidate",candidate:e.candidate.toJSON()};
      // WebRTC sometimes discovers ICE before the Supabase offer request
      // completes. Always signal the offer first so a reconnecting guest can
      // attach these candidates to the correct new RTCPeerConnection.
      if(!offerSignaled)iceBeforeOffer.push(candidate);
      else signal(candidate).catch(console.warn);
    };
    connection.onconnectionstatechange=()=>{
      if(peer!==connection)return;
      connectionStatus=connection.connectionState.toUpperCase();
      if(connection.connectionState==="connected"){
        clearTimeout(lobbyReconnectTimer);lobbyReconnectTimer=null;
        startPings();
      }else if(["disconnected","failed","closed"].includes(connection.connectionState)){
        if(activeView==="lobby")scheduleLobbyReconnect();
        else if(activeView==="game" && ["failed","closed"].includes(connection.connectionState))
          remoteEnded();
      }
      if(activeView==="lobby"&&lastState)syncLobby(lastState);
    };
    connection.ondatachannel=e=>{if(peer===connection)setChannel(e.channel,connection)};
    if(host){
      setChannel(connection.createDataChannel("controls",{ordered:false,maxRetransmits:0}),connection);
      setChannel(connection.createDataChannel("events",{ordered:true}),connection);
      const offer=await connection.createOffer();
      if(peer!==connection)return;
      await connection.setLocalDescription(offer);
      if(peer===connection){
        await signal({type:"offer",sdp:connection.localDescription.sdp});
        offerSignaled=true;
        for(const candidate of iceBeforeOffer.splice(0))
          if(peer===connection)await signal(candidate);
      }
    }
  }
  function setChannel(channel,connection=peer){
    if(channel.label==="controls")inputs=channel;
    else if(channel.label==="events")events=channel;
    else {channel.close();return;}
    channel.onmessage=e=>{
      if(peer!==connection)return;
      try{onMessage(JSON.parse(e.data),channel)}
      catch(error){console.warn("[H2H] Peer packet error:",error);}
    };
    channel.onopen=()=>{
      if(peer!==connection)return;
      connectionStatus="CONNECTED";
      if(activeView==="lobby"&&lastState)syncLobby(lastState);
      if(channel===events){
        sendEvent({type:"player-profile",username});
        startPings();
      }
    };
    channel.onclose=()=>{
      if(peer!==connection)return; // stale channel from a replaced peer
      connectionStatus="CHANNEL CLOSED";
      if(activeView==="lobby")scheduleLobbyReconnect();
      else if(activeView==="game")remoteEnded();
    };
  }
  async function receiveSignal(message){
    if(!message||typeof message!=="object")return;
    if(message.type==="offer"){
      if(current?.role!=="guest" ||
         !["waiting","lobby"].includes(activeView))return;
      // A late reconnect offer must never tear down active gameplay.
      // Reconnection offers are for a NEW peer, not a failed old transport.
      if(peer)closePeer();
      clearTimeout(lobbyReconnectTimer);lobbyReconnectTimer=null;
      await beginPeer(false);
      await peer.setRemoteDescription({type:"offer",sdp:message.sdp});
      await flushIce();
      const answer=await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await signal({type:"answer",sdp:peer.localDescription.sdp});
    }else if(message.type==="answer"){
      if(current?.role!=="host"||!peer||peer.signalingState!=="have-local-offer")return;
      await peer.setRemoteDescription({type:"answer",sdp:message.sdp});
      await flushIce();
    }else if(message.type==="candidate"){
      if(!peer||!peer.remoteDescription){remoteIce.push(message.candidate);return;}
      try{await peer.addIceCandidate(message.candidate)}catch(e){console.warn("[H2H] ICE",e.message)}
    }else if(message.type==="bye"){
      closePeer();
      if(activeView==="lobby")scheduleLobbyReconnect();
    }
  }
  async function flushIce(){
    for(const candidate of remoteIce.splice(0)){
      try{await peer.addIceCandidate(candidate)}catch(e){console.warn("[H2H] ICE",e.message)}
    }
  }
  function sendControl(message) {
    if(inputs?.readyState==="open")inputs.send(JSON.stringify(message));
  }
  function sendEvent(message) {
    if(events?.readyState==="open")events.send(JSON.stringify(message));
  }
  function onMessage(message,channel){
    if(!message||typeof message.type!=="string")return;
    if(message.type==="player-profile" && channel?.label==="events" && current){
      peerUsername=safeUsername(message.username);
      peerProfileKnown=true; // Empty is a valid, intentionally unset username.
      if(activeView==="lobby" && lastState)syncLobby(lastState);
      return;
    }
    if(message.type==="native-preload-request" && current?.role==="guest" &&
       activeView==="lobby" && message.match && channel?.label==="events"){
      const key=preloadKey(message.match);
      if(key!==message.key)return;
      const status=$("h2h-status");
      if(status)status.textContent="LOADING FIELD...";
      preloadMatchField(message.match).then(()=>{
        if(current)sendEvent({type:"native-preload-complete",key,ok:true});
      }).catch(e=>{
        if(current)sendEvent({type:"native-preload-complete",key,ok:false,error:String(e.message||e)});
      });
      return;
    }
    if(message.type==="native-preload-complete" && current?.role==="host" &&
       channel?.label==="events" && preloadPending?.key===message.key){
      preloadPending.finish(message.ok?null:message.error||"Guest preload failed");
      return;
    }
    if(message.type==="native-game-start" && current?.role==="guest" &&
       !launched && message.match){
      const match=current;
      if(!startNativeGame(message.match))console.error("[H2H] Native game failed to launch");
      else {
        match.recordMatchId=message.match.recordMatchId||null;
        readRecords(match.code).then(r=>{if(current===match)match.recordMatchId=r.matchId;}).catch(()=>{});
      }
      return;
    }
    if(message.type==="match-ended"){
      remoteEnded();return;
    }
    if(message.type==="native-activity"){
      if(activeView==="game"){
        const age=Number(message.idleFor);
        if(Number.isFinite(age))
          lastOpponentActivity=Date.now()-Math.max(0,Math.min(AFK_LIMIT_MS,age));
      }
      return;
    }
    if(message.type==="native-state" || message.type==="defender-select" ||
       message.type==="defender-input" || message.type==="defender-action" ||
       message.type==="offense-pointer" || message.type==="offense-decision" ||
       message.type==="offense-key" || message.type==="offense-pass-action" ||
       message.type==="native-timeout" ||
        message.type==="native-client-ready" ||
       message.type==="native-guest-render-ready" || message.type==="native-release" ||
       message.type==="native-game-finished" ||
       message.type==="native-game-quit" || message.type==="native-pause-request"){
      window.RBC27H2HGameplay?.receive(message,channel?.label);
      return;
    }
    if(message.type==="ping")sendEvent({type:"pong",at:message.at});
    if(message.type==="lobby-changed"){
      lobbyRevision++;
      update(true);
    }
    if(message.type==="pong"&&message.at===lastPingAt){
      latency=performance.now()-lastPingAt;
      if(current?.role==="host")window.RBC27H2HGameplay?.setNetworkRtt?.(latency);
    }
  }
  function startPings(){
    if(pingTimer)return;
    pingTimer=setInterval(()=>{
      if(events?.readyState==="open"){
        lastPingAt=performance.now();
        sendEvent({type:"ping",at:lastPingAt});
      }
    },2500);
  }
  function cleanupLocal(){
    ++matchmakingEpoch;
    clearTimeout(lobbyReconnectTimer);lobbyReconnectTimer=null;
    lobbyRevision++;pendingStateRefresh=false;
    clearInterval(pollTimer);pollTimer=null;
    clearInterval(idleTimer);idleTimer=null;launching=false;
    if(preloadPending)preloadPending.finish("Match ended");
    window.RBC27H2HGameplay?.stop();
    launched=false;closePeer();current=null;lastState=null;latestSignal=0;
    sendingPoll=false;latency=null;lastStatePollAt=0;
    peerUsername="";peerProfileKnown=false;matchRecords=null;recordPending=null;
    lastPreview.host="";lastPreview.guest="";
  }
  function remoteEnded(){
    if(activeView==="game" && window.RBC27H2HGameplay?.active){
      window.RBC27H2HGameplay.quit(false);
      return;
    }
    const previous=current;
    cleanupLocal();show(true);menu();
    if(previous)api("leave",{code:previous.code}).catch(()=>{});
  }
  function leave(toMenu=true){
    if(activeView==="game"){quitGame();return;}
    if(activeView==="connecting" && !current){
      ++matchmakingEpoch;
      if(toMenu){show(true);menu();}else show(false);
      return;
    }
    const previous=current;
    if(!previous){
      cleanupLocal();
      if(toMenu){show(true);menu();}else show(false);
      return;
    }
    // Deliver one final reliable event before tearing down the peer, but
    // never re-open the menu after BACK has closed the overlay.
    sendEvent({type:"match-ended"});
    setTimeout(()=>{
      if(current===previous){
        cleanupLocal();
        if(toMenu){show(true);menu();}else show(false);
      }
    },160);
    api("leave",{code:previous.code}).catch(()=>{});
  }
  function quitGame(){
    if(!current)return;
    if(window.RBC27H2HGameplay?.active)window.RBC27H2HGameplay.quit(true);
    else leave();
  }
  function resultsScreen(result){
    activeView="results";
    const away=team(result.awayTeam),home=team(result.homeTeam);
    const values=Array.isArray(result.scores)?result.scores:[];
    const score=values.slice(0,2).map(n=>Math.max(0,Math.floor(Number(n)||0)));
    const valid=values.length===2 && values.every(n=>Number.isFinite(Number(n)));
    const winning=valid?(score[0]>score[1]?0:score[1]>score[0]?1:-1):-1;
    const periods=Array.isArray(result.periods)?result.periods:null;
    const displayPeriods=periods?.length===2 &&
      periods.every((row,i)=>Array.isArray(row) && row.length===5 &&
        row.every(n=>Number.isFinite(Number(n))) &&
        row.reduce((sum,n)=>sum+Number(n),0)===score[i]);
    const quarterCols=["1","2","3","4",...(result.overtime?["OT"]:[])];
    const periodTable=displayPeriods?
      '<table class="h2h-final-periods" aria-label="Scoring by quarter">'+
      '<thead><tr><th>TEAM</th>'+quarterCols.map(q=>'<th>'+q+'</th>').join("")+
      '<th>FINAL</th></tr></thead><tbody>'+
      [away,home].map((t,i)=>'<tr><td>'+esc(t.name)+'</td>'+
        quarterCols.map((_,j)=>'<td>'+Math.floor(Number(periods[i][j]))+'</td>').join("")+
        '<td>'+score[i]+'</td></tr>').join("")+'</tbody></table>':"";
    panel('<h1>FINAL SCORE</h1>'+
      '<p>'+(result.overtime?
        esc(result.otRound>1?result.otRound+"OT":"OVERTIME")+" • ":"")+
        'ONLINE HEAD TO HEAD</p>'+
      '<div class="h2h-final-teams">'+[away,home].map((t,i)=>
        '<div class="h2h-final-team">'+
        '<img src="'+esc(logo(t.id))+'" alt="'+esc(t.name)+' logo">'+
        '<strong>'+esc(t.name)+'</strong>'+
        '<p>'+esc((i===0?result.guestUsername:result.hostUsername)||t.name)+'</p>'+
        '<div class="h2h-final-score">'+(valid?score[i]:"—")+'</div>'+
        '<p>'+(winning===i?"WINNER":i===0?"AWAY":"HOME")+'</p></div>'
      ).join("")+'</div>'+periodTable+
      '<div class="stack">'+makeButton("EXIT TO ONLINE LOBBY","h2h-exit-results")+
      '</div>');
    buttonClick("h2h-exit-results",()=>menu());
  }
  function showFinal(result){
    if(!current || activeView==="results" || !Array.isArray(result?.scores))return;
    // Display immediately; a quick peer disconnect must not replace FINAL
    // with the main menu while the reliable result packet is draining.
    saveFinalRecord(result);
    show(true);resultsScreen(withResultNames(result));
  }
  function withResultNames(result){
    return {...result,hostUsername:current?.role==="host"?username:peerUsername,guestUsername:current?.role==="guest"?username:peerUsername};
  }
  function finished(result){
    // Both players keep the true final score visible until they choose EXIT.
    // Matchmaking can be retired now; result data no longer needs the peer.
    const previous=current;
    const completed=!!result && Array.isArray(result.scores) &&
      result.scores.length===2;
    if(completed)saveFinalRecord(result);
    const namedResult=completed?withResultNames(result):null;
    const retire=()=>{if(previous&&((completed&&previous.role==="host")||previous.forfeitRequested))Promise.resolve(recordSave).catch(()=>{}).then(()=>api("leave",{code:previous.code})).catch(()=>{});};
    if(completed && activeView==="results"){cleanupLocal();show(true);retire();return;}
    cleanupLocal();show(true);
    if(completed)resultsScreen(namedResult);
    else menu(); // Forfeits are recorded separately; no fabricated final score is shown.
    retire();
  }
  function open(){
    // Entering the UI is not resuming an old session. Clean local transport,
    // then retire all server rows owned by the logged-in tester. A new join
    // waits for this retirement before sending its create/random/join request.
    if(window.RBC27H2HGameplay?.active){
      window.RBC27H2HGameplay.quit(false);
      return;
    }
    cleanupLocal();
    show(true);
    clearRemoteMatch().catch(e=>console.warn("[H2H] Old match cleanup:",e));
    menu();
    Promise.allSettled([loadTeams(),window.RBC27H2HKit?.load?.()||Promise.resolve()]).then(()=>{
      if(activeView==="lobby"&&current){
        fillTeamSelect("host");fillTeamSelect("guest");
        if(lastState)syncLobby(lastState);
      }
    }).catch(console.warn);
  }
  function close(){
    if(current || activeView==="connecting")leave(false);
    show(false);
  }
  window.RBC27Online={open,close,finished,showFinal,quitGame,recordForfeit,get status(){return {
    code:current?.code||null,role:current?.role||null,connection:connectionStatus,
    peerState:peer?.connectionState||"closed",latencyMs:latency,stage:activeView,
    gameplay:!!window.RBC27H2HGameplay?.active
  }}};
  // GameMaker's keyboard hooks can steal keydown before the focused HTML
  // input receives it. Capture here (registered before GameMaker_Init), stop
  // propagation to the game, but DO NOT prevent default text entry.
  for(const eventName of ["keydown","keyup","keypress"]){
    window.addEventListener(eventName,e=>{
      // Never intercept gameplay keys after the overlay has been dismissed.
      if(root.style.display!=="block")return;
      const focused=document.activeElement?.id;
      if(!((activeView==="join"&&focused==="h2h-code-input") ||
           (activeView==="menu"&&focused==="h2h-username-input")))return;
      if(focused==="h2h-code-input"&&eventName==="keydown"&&e.key==="Enter"){
        e.preventDefault();
        $("h2h-submit-code")?.click();
      }
      e.stopImmediatePropagation();
    },true);
  }
  // RBC27 compiled GameMaker sets room-options instance 102983 to a
  // deliberately empty rb_options_placeholder. Connect THAT EXISTING
  // HEAD 2 HEAD button to this UI; never draw or position a second button.
  // CAREER is another placeholder and is intentionally left alone.
  const NATIVE_H2H_ID = 102983;
  const openFromNative = function () { open(); };
  const previousPlaceholder = window.rb_options_placeholder;
  if(typeof previousPlaceholder === "function" &&
      !previousPlaceholder.__rbcOnlineH2H){
    const onlinePlaceholder = function (inst, other) {
      const caption = String(inst?.gmltext || other?.gmltext || "")
        .replace(/[#\r\n]+/g," ").trim();
      if(caption === "HEAD 2 HEAD") return open();
      return previousPlaceholder.apply(this,arguments);
    };
    onlinePlaceholder.__rbcOnlineH2H = true;
    window.rb_options_placeholder = onlinePlaceholder;
  }
  // yyInst(null,null,102983) throws inside the GameMaker runner whenever
  // its options-menu instance has been destroyed. That was generating _Tp1
  // errors every 450 ms throughout online loading and gameplay. Enumerate
  // actual live native buttons instead; never look up a stale instance ID.
  function attachNativeButton(){
    if(activeView==="game" || root.style.display==="block")return false;
    const objects=typeof JSON_game!=="undefined" ? JSON_game?.GMObjects : null;
    if(!Array.isArray(objects) || typeof GetWithArray!=="function" ||
       typeof YYASSET_REF!=="function")return false;
    for(let i=0;i<objects.length;i++){
      if(!/^obj_(?:button|btn_)/.test(objects[i]?.pName||""))continue;
      let instances;
      try{instances=GetWithArray(YYASSET_REF(i))||[];}catch(_){continue;}
      for(const button of instances){
        if(Number(button?.id)!==NATIVE_H2H_ID || button.gmldead ||
           String(button.gmltext||"").trim()!=="HEAD 2 HEAD")continue;
        if(button.gmlonClickAction!==openFromNative)
          button.gmlonClickAction=openFromNative;
        return true;
      }
    }
    return false;
  }
  attachNativeButton();
  window.setInterval(attachNativeButton,450);
})();
