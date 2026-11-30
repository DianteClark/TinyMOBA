// Team colours shared by the world, HUD and effects. A colour-blind friendly
// option swaps red for orange (blue/orange is distinguishable for the common
// red-green deficiencies).
export const TEAM_C = { blue: '#4fc3ff', red: '#ff5a6e', neutral: '#d8d0ff', none: '#ffc83a' };
export function setTeamPalette(mode) {
  TEAM_C.blue = mode === 'cb' ? '#3aa0ff' : '#4fc3ff';
  TEAM_C.red = mode === 'cb' ? '#ffa020' : '#ff5a6e';
}
