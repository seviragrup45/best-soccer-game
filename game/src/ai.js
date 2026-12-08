// The brains of every player the human is not steering: where to stand, when to press, when
// to pass or shoot, and how the goalkeeper guards the line. The same decisions drive the
// screenshot autopilot, so a staged scene plays by the real rules.

import { AI, BALL, FORMATION, GOAL, PITCH, PLAYER } from './config.js';
import { formationSpot } from './teams.js';
import { goalCentreY, goalMouthBottom, goalMouthTop } from './physics.js';

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function otherTeam(state, teamId) {
  return state.teams.find((team) => team.id !== teamId);
}

function allPlayers(state) {
  return [...state.teams[0].players, ...state.teams[1].players];
}

/** The outfield player of `team` nearest the ball (goalkeepers never chase it). */
export function nearestOutfield(team, ball) {
  let best = null;
  let bestDistance = Infinity;
  for (const player of team.players) {
    if (player.role === 'GK') continue;
    const d = distance(player, ball);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return best;
}

/** The nearest opponent to `player`, and how far away they are. */
export function nearestOpponent(state, player) {
  const foes = otherTeam(state, player.team).players;
  let best = null;
  let bestDistance = Infinity;
  for (const foe of foes) {
    const d = distance(player, foe);
    if (d < bestDistance) {
      bestDistance = d;
      best = foe;
    }
  }
  return { player: best, distance: bestDistance };
}

/** Where a player without the ball should stand: their formation spot, pulled toward the ball. */
export function supportSpot(state, player) {
  const team = state.teams.find((t) => t.id === player.team);
  const index = team.players.indexOf(player);
  const spot = formationSpot(team, FORMATION[index]);
  const ball = state.ball;
  const pull = player.team === state.possession ? 0.22 : AI.shiftTowardBall;
  const forward = team.attack * 60 * (player.team === state.possession ? 1 : 0.4);
  return {
    x: spot.x + (ball.x - spot.x) * pull + forward,
    y: spot.y + (ball.y - spot.y) * pull,
  };
}

/** The teammate most open for a pass: far from opponents, and ahead of the carrier. */
export function bestPassTarget(state, carrier) {
  const team = state.teams.find((t) => t.id === carrier.team);
  const foes = otherTeam(state, carrier.team).players;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of team.players) {
    if (mate === carrier || mate.role === 'GK') continue;
    let nearestFoe = Infinity;
    for (const foe of foes) nearestFoe = Math.min(nearestFoe, distance(mate, foe));
    const forward = (mate.x - carrier.x) * team.attack;
    const score = nearestFoe + forward * 1.4 - distance(carrier, mate) * 0.6;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Aim at the goal: the far post from where the carrier stands, with a little wobble. */
export function shootTarget(state, carrier, random) {
  const goalX = otherTeam(state, carrier.team).goalX;
  const top = goalMouthTop();
  const bottom = goalMouthBottom();
  const aimY = carrier.y < goalCentreY() ? bottom - 26 : top + 26;
  return { x: goalX, y: aimY + (random() - 0.5) * 16 };
}

/**
 * What the ball carrier does this decision tick: shoot when close, pass when pressed, else
 * dribble at the goal while steering around the nearest opponent. Returns
 * { move, pass, shoot } for the match to carry out.
 */
export function carrierDecision(state, carrier, random) {
  const goalX = otherTeam(state, carrier.team).goalX;
  const goal = { x: goalX, y: goalCentreY() };
  const goalDistance = distance(carrier, goal);
  const press = nearestOpponent(state, carrier);
  if (goalDistance < AI.shootRange && random() < 0.8) {
    return { move: { x: 0, y: 0 }, pass: null, shoot: true };
  }
  // Pressed: usually lay it off to the open teammate, but often take the defender on.
  if (press.distance < AI.pressRange && random() < 0.35) {
    const target = bestPassTarget(state, carrier);
    if (target) return { move: { x: 0, y: 0 }, pass: target, shoot: false };
  }
  let mx = goal.x - carrier.x;
  let my = goal.y - carrier.y;
  const length = Math.hypot(mx, my) || 1;
  mx /= length;
  my /= length;
  // Steer around the pressing opponent instead of running straight into them.
  if (press.distance < 90) {
    const awayX = carrier.x - press.player.x;
    const awayY = carrier.y - press.player.y;
    const awayLength = Math.hypot(awayX, awayY) || 1;
    mx += (awayX / awayLength) * 0.9;
    my += (awayY / awayLength) * 0.9;
    const total = Math.hypot(mx, my) || 1;
    mx /= total;
    my /= total;
  }
  return { move: { x: mx, y: my }, pass: null, shoot: false };
}

/** Where the goalkeeper stands: on the line, tracking the ball, diving at a close shot. */
export function goalkeeperTarget(state, keeper) {
  const ball = state.ball;
  const team = state.teams.find((t) => t.id === keeper.team);
  const lineX = team.goalX + (team.attack === 1 ? 22 : -22);
  const top = goalMouthTop() + 12;
  const bottom = goalMouthBottom() - 12;
  const ballComing = ball.vx * team.attack < -160 && Math.abs(ball.x - team.goalX) < AI.diveRange;
  // The keeper tracks the ball but never perfectly: they sit a quarter of the way back
  // toward the centre, so a well-placed shot to the far post beats them.
  const trackedY = goalCentreY() + (ball.y - goalCentreY()) * 0.75;
  const targetY = ballComing
    ? Math.max(top, Math.min(bottom, ball.y + ball.vy * 0.12))
    : Math.max(top, Math.min(bottom, trackedY));
  return { x: lineX, y: targetY, dive: ballComing };
}

/**
 * The autopilot that steers the human team's controlled player in the screenshot scenes (and
 * can steer any carrier): chase the ball when defending, decide like a carrier with it.
 */
export function autopilotControl(state, player, random) {
  const ball = state.ball;
  if (ball.owner === player) return carrierDecision(state, player, random);
  if (ball.owner && ball.owner.team === player.team) {
    const spot = supportSpot(state, player);
    const dx = spot.x - player.x;
    const dy = spot.y - player.y;
    const length = Math.hypot(dx, dy) || 1;
    return { move: length < 8 ? { x: 0, y: 0 } : { x: dx / length, y: dy / length }, pass: null, shoot: false, sprint: false };
  }
  // Defending (or a loose ball): run at the ball, cutting in front of its path. Sprint to
  // close the gap, then ease off once close, or the chase leaves nothing for the dribble.
  const ahead = { x: ball.x + ball.vx * 0.25, y: ball.y + ball.vy * 0.25 };
  const dx = ahead.x - player.x;
  const dy = ahead.y - player.y;
  const length = Math.hypot(dx, dy) || 1;
  return { move: length < 6 ? { x: 0, y: 0 } : { x: dx / length, y: dy / length }, pass: null, shoot: false, sprint: length > 100 };
}

export { allPlayers, distance };
