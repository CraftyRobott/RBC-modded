/*
 * RBC27 college overtime possession coordinator.
 * The GameMaker engine marks "had a possession" at the physical snap. 3OT+
 * starts directly at the 2-point conversion commentary stage, and simulated
 * attempts can finish without that snap, leaving the possession unrecorded.
 * The native overtime handler then gives the same side extra attempts.
 *
 * Install after RetroBowl.js and before GameMaker_Init. Preserve the native
 * scoring, alternating opening team, round advancement and win logic.
 */
(function () {
  'use strict';
  if (typeof gml_Script_s_college_overtime_handle_play_end !== 'function' ||
      typeof gml_Script_s_college_overtime_start !== 'function') {
    console.error('[RBC27 OT] GameMaker overtime functions unavailable');
    return;
  }

  var nativeStart = gml_Script_s_college_overtime_start;
  var nativeEnd = gml_Script_s_college_overtime_handle_play_end;

  // Prevent carryover from an earlier (or restored) game.
  gml_Script_s_college_overtime_start = function (inst, other) {
    inst.gmlhad_ot_possession = [0, 0];
    return nativeStart(inst, other);
  };

  gml_Script_s_college_overtime_handle_play_end = function (inst, other) {
    if (!inst || !inst.gmlcollege_overtime) {
      return nativeEnd(inst, other);
    }

    // Both physical and simulated endings count as exactly one OT attempt.
    // In particular, 3OT and beyond begins at down 6; no normal first-down
    // snap is guaranteed to set had_ot_possession before the play ends.
    var team = Number(inst.gmlcollege_overtime_possession);
    if (team !== 0 && team !== 1) team = Number(inst.gmlpossession);
    if (team === 0 || team === 1) {
      if (!Array.isArray(inst.gmlhad_ot_possession)) {
        inst.gmlhad_ot_possession = [0, 0];
      }
      inst.gmlhad_ot_possession[team] = 1;
    }

    // The native handler now sees the correct possession flags and will
    // switch to the other team, advance after both attempts, or end the game.
    return nativeEnd(inst, other);
  };

  console.info('[RBC27 OT] Simulated 2-point attempts count as possessions');
})();
