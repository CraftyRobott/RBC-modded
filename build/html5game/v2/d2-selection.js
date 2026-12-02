/* Native third college tab (D2) in career, Exhibition, team browsing and
 * League screens. Reuses GameMaker button assets and click callbacks. */
(function(root){
"use strict";
if(!root||root.__rbc27D2Selectors)return;
root.__rbc27D2Selectors=true;
function register(name,handler){
  var original=root[name];
  root[name]=handler;
  var g=root.JSON_game;
  if(!g||!Array.isArray(g.Scripts))return;
  var ids={
    gml_Script_s_btn_minor:2393,
    gml_Script_s_rm_choose_team_co_init:2392,
    gml_Script_s_refresh_main_sections_buttons:2414,
    gml_Script_s_choose_team_conference_mode:2412,
    gml_Script_s_choose_team_subdivision_mode:2413,
    gml_Script_s_calc_grid_coords:2550,
    gml_Script_s_rm_league_co_init:49,
    gml_Script_s_league_refresh_subdivision:65
  };
  var idx=Array.isArray(g.ScriptNames)?g.ScriptNames.indexOf(name):-1;
  // ScriptNames can be absent in packaged GameMaker releases. Find the
  // original function in the live script table before using static indices.
  if(idx<0 && typeof original==="function")
    idx=g.Scripts.indexOf(original);
  if(idx<0)idx=ids[name];
  if(Number.isInteger(idx))g.Scripts[idx]=handler;
}
function instance(inst,other,handle){
  try{return handle&&root.yyInst(inst,other,handle);}catch(e){return null;}
}
function create(inst,other,x,ctor,text,action){
  if(typeof root.gml_Script_s_create_button!=="function"||
     typeof root.__yy_gml_object_create!=="function"||
     typeof root.__yy_method!=="function"||
     typeof root[ctor]!=="function")return null;
  var data=root.__yy_gml_object_create(inst,root.__yy_method(inst,root[ctor]),text,action,3.125);
  return root.gml_Script_s_create_button(inst,other,x,32,data);
}
function color(d2,tier){
  if(d2&&root.global){
    d2.gmlcolour=Number(tier)===3?root.global.gmlc_primary:root.global.gmlc_background;
  }
}
function show(inst,other,visible){
  // Native callbacks run on the button instance, not necessarily the room.
  var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
  var b=instance(inst,other,room&&room.gmlbtn_d2);
  if(b)b.visible=!!visible;
}
function chooseInit(inst,other){
  var major=instance(inst,other,inst.gmlbtn_major);
  var minor=instance(inst,other,inst.gmlbtn_minor);
  if(!major||!minor||inst.gmlbtn_d2)return;
  // Three 100px native buttons fit in the 480px GameMaker UI.
  major.x=80;minor.x=190;
  var b=create(inst,other,300,
    "gml_Script____struct___183_s_rm_choose_team_co_init_gml_GlobalScript_s_college_choose_team",
    "D2",102393);
  var d2=instance(inst,other,b);
  if(!d2){console.warn("[RBC27 D2] Could not create team-select D2 tab");return;}
  d2.gmlrbcD2=true;d2.visible=true;
  inst.gmlbtn_d2=b;color(d2,inst.gmltier);
}
if(typeof root.gml_Script_s_btn_minor==="function"){
  var originalMinor=root.gml_Script_s_btn_minor;
  register("gml_Script_s_btn_minor",function(inst,other){
    if(inst&&inst.gmlrbcD2){
      var room=instance(inst,other,root.global&&root.global.gmlrm);
      if(room){room.gmltier=3;
        return root.gml_Script_s_choose_team_refresh_subdivision(inst,other);}
    }
    return originalMinor.apply(this,arguments);
  });
}
if(typeof root.gml_Script_s_rm_choose_team_co_init==="function"){
  var originalChoose=root.gml_Script_s_rm_choose_team_co_init;
  register("gml_Script_s_rm_choose_team_co_init",function(inst,other){
    var result=originalChoose.apply(this,arguments);
    chooseInit(inst,other);
    return result;
  });
}
if(typeof root.gml_Script_s_refresh_main_sections_buttons==="function"){
  var originalButtons=root.gml_Script_s_refresh_main_sections_buttons;
  register("gml_Script_s_refresh_main_sections_buttons",function(inst,other){
    var result=originalButtons.apply(this,arguments);
    var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
    color(instance(inst,other,room&&room.gmlbtn_d2),room&&room.gmltier);
    return result;
  });
}
if(typeof root.gml_Script_s_choose_team_conference_mode==="function"){
  var originalConference=root.gml_Script_s_choose_team_conference_mode;
  register("gml_Script_s_choose_team_conference_mode",function(inst,other){
    var result=originalConference.apply(this,arguments);
    show(inst,other,false);
    return result;
  });
}
if(typeof root.gml_Script_s_choose_team_subdivision_mode==="function"){
  var originalSubdivision=root.gml_Script_s_choose_team_subdivision_mode;
  register("gml_Script_s_choose_team_subdivision_mode",function(inst,other){
    var result=originalSubdivision.apply(this,arguments);
    show(inst,other,true);
    var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
    color(instance(inst,other,room&&room.gmlbtn_d2),room&&room.gmltier);
    return result;
  });
}
// D2 has 17 active conference buttons. Four 100px columns need five
// rows and overlap both the navigation tabs and footer in the 480x240 UI.
// Use five 88px native buttons in four rows, without touching the grid
// used for individual teams or other subdivisions.
function layoutD2Conferences(inst,other,buttons,tier){
  var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
  if(!room||Number(tier)!==3||!Array.isArray(buttons))return buttons;
  var perRow=5,width=88,startX=8,gapX=95,startY=69,gapY=34;
  for(var i=0;i<buttons.length;i++){
    var btn=instance(inst,other,buttons[i]);
    if(!btn)continue;
    var col=i%perRow,row=Math.floor(i/perRow);
    btn.x=startX+col*gapX;
    btn.y=startY+row*gapY;
    btn.image_xscale=width/32;
    // Keep labels, outlines and click bounds inside the native button.
    if(typeof btn.image_yscale==="number")btn.image_yscale=1;
  }
  return buttons;
}
function hookConferenceGrid(name){
  if(typeof root[name]!=="function")return;
  var old=root[name];
  // Register using the original script-table reference before replacement.
  var game=root.JSON_game,idx=game&&Array.isArray(game.Scripts)?
    game.Scripts.indexOf(old):-1;
  var handler=function(inst,other,tier){
    var buttons=old.apply(this,arguments);
    return layoutD2Conferences(inst,other,buttons,tier);
  };
  root[name]=handler;
  if(idx>=0)game.Scripts[idx]=handler;
}
hookConferenceGrid("gml_Script_s_choose_team_create_conference_buttons");
hookConferenceGrid("gml_Script_s_league_create_conference_buttons");
// League browser: four tabs (My Conference, FBS, FCS, D2).
if(typeof root.gml_Script_s_rm_league_co_init==="function"){
  var originalLeague=root.gml_Script_s_rm_league_co_init;
  register("gml_Script_s_rm_league_co_init",function(inst,other){
    var result=originalLeague.apply(this,arguments);
    var ours=instance(inst,other,inst&&inst.gmlb_ours),
      major=instance(inst,other,inst&&inst.gmlb_major),
      minor=instance(inst,other,inst&&inst.gmlb_minor);
    if(!major||!minor||inst.gmlb_d2)return result;
    var mode=Number(inst.gmlmode),x=300,ctor=
      "gml_Script____struct___13_s_rm_league_co_init_gml_GlobalScript_s_college_league";
    if(mode===0){
      if(!ours)return result;
      ours.x=30;major.x=135;minor.x=240;x=345;
      ctor="gml_Script____struct___9_s_rm_league_co_init_gml_GlobalScript_s_college_league";
    }else if(mode===1){
      major.x=80;minor.x=190;
    }else return result;
    var b=create(inst,other,x,ctor,"D2",100054);
    var d2=instance(inst,other,b);
    if(d2){d2.gmltier=3;inst.gmlb_d2=b;color(d2,inst.gmltier);}
    // GameMaker's conference-view initializer switches on only tiers 0,1,2;
    // opening D2 would otherwise leave the center of the league screen blank.
    if(mode===0&&Number(inst.gmltier)===3){
      if(inst.gmlconf_chosen==null)inst.gmlconf_chosen=false;
      root.gml_Script_s_league_refresh_subdivision(inst,other);
    }
    return result;
  });
}
if(typeof root.gml_Script_s_league_refresh_subdivision==="function"){
  var originalLeagueRefresh=root.gml_Script_s_league_refresh_subdivision;
  register("gml_Script_s_league_refresh_subdivision",function(inst,other){
    var result=originalLeagueRefresh.apply(this,arguments);
    var room=instance(inst,other,root.global&&root.global.gmlrm)||inst;
    var d2=instance(inst,other,room&&room.gmlb_d2);
    if(d2){color(d2,room.gmltier);d2.visible=!room.gmlconf_chosen;}
    return result;
  });
}
})(typeof window!=="undefined"?window:null);
