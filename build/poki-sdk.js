// poki-sdk.js — minimal shim for standalone local build
// Provides the Poki SDK surface the Retro Bowl College Poki extension needs.
// Real Poki SDK is not required to run the game locally.
(function(){
  window.PokiSDK_OK = true;
  window.PokiSDK_loadState = 0;

  var PokiSDK = {
    init: function(){ return Promise.resolve(); },
    initWithVideoHB: function(){ return Promise.resolve(); },
    commercialBreak: function(){ return Promise.resolve(); },
    rewardedBreak: function(){ return Promise.resolve(); },
    displayAd: function(){ /* no-op */ },
    gameplayStart: function(){ /* no-op */ },
    gameplayStop: function(){ /* no-op */ },
    happyTime: function(){ /* no-op */ },
    gameLoadingStart: function(){ /* no-op */ },
    gameLoadingProgress: function(){ /* no-op */ },
    gameLoadingFinished: function(){ /* no-op */ },
    getURLParam: function(){ return null; },
    setCustomIcon: function(){ /* no-op */ },
  };
  window.PokiSDK = PokiSDK;
})();