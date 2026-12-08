// The two teams: who they are, where they stand at kickoff, and the crowd around the pitch.
// A player is a plain object the match moves; a team is its kit, its attack direction and its
// five players. Nothing here draws or listens to input.

import { FORMATION, PITCH, TEAMS } from './config.js';

/** The pitch position of a formation spot for a team attacking in `direction` (+1 right, -1 left). */
export function formationSpot(team, spot) {
  const fx = team.attack === 1 ? spot.x : 1 - spot.x;
  return { x: PITCH.x + fx * PITCH.width, y: PITCH.y + spot.y * PITCH.height };
}

export function createTeam(def, random) {
  const players = FORMATION.map((spot, index) => {
    const at = formationSpot(def, spot);
    return {
      id: `${def.id}-${index}`,
      team: def.id,
      role: spot.role,
      number: spot.number,
      x: at.x,
      y: at.y,
      vx: 0,
      vy: 0,
      facing: { x: def.attack, y: 0 },
      stamina: 100,
      tackleTimer: 0,
      protectTimer: 0,
      decideTimer: random() * 0.2,
      celebrate: 0,
    };
  });
  return { ...def, players };
}

/** The crowd: fixed dots in the stands, each with a colour, a seat and a bounce phase. */
export function createCrowd(random) {
  const colours = ['#f2c94c', '#e0393e', '#2f6fe0', '#f4f7f4', '#ff8a3d', '#37d67a', '#c86dd7', '#4fc3f7'];
  const crowd = [];
  for (let row = 0; row < 2; row += 1) {
    for (let x = 60; x <= 1220; x += 14) {
      crowd.push({ x: x + random() * 8, y: 66 + row * 16 + random() * 6, colour: colours[Math.floor(random() * colours.length)], phase: random() * Math.PI * 2, size: 4 + random() * 3 });
      crowd.push({ x: x + random() * 8, y: 672 + row * 16 + random() * 6, colour: colours[Math.floor(random() * colours.length)], phase: random() * Math.PI * 2, size: 4 + random() * 3 });
    }
  }
  return crowd;
}

export function createTeams(random) {
  return TEAMS.map((def) => createTeam(def, random));
}
