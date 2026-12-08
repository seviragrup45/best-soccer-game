// The ball on its own: rolling with friction, kicks, the futsal walls, the goal posts, and
// what counts as a goal. No players, no clock, no drawing — just a ball and the pitch.

import { BALL, GOAL, PITCH } from './config.js';

export const GOAL_NONE = 0;
export const GOAL_HOME = 1;
export const GOAL_AWAY = 2;

export function goalMouthTop() {
  return PITCH.y + PITCH.height / 2 - GOAL.mouth / 2;
}

export function goalMouthBottom() {
  return PITCH.y + PITCH.height / 2 + GOAL.mouth / 2;
}

export function goalCentreY() {
  return PITCH.y + PITCH.height / 2;
}

export function createBall() {
  return { x: PITCH.x + PITCH.width / 2, y: goalCentreY(), vx: 0, vy: 0, lift: 0, owner: null, lastTouch: null, shotId: 0, saveChecked: -1, kickKind: null };
}

/** Point the ball at `target` with `speed`, and lift it a little (a shot lifts it most). */
export function kickBall(ball, target, speed, lift) {
  const dx = target.x - ball.x;
  const dy = target.y - ball.y;
  const length = Math.hypot(dx, dy) || 1;
  ball.vx = (dx / length) * speed;
  ball.vy = (dy / length) * speed;
  ball.lift = lift;
  ball.owner = null;
  ball.shotId += 1;
}

/** A ball rolling free loses speed to friction; a lifted ball comes back down. */
export function rollBall(ball, dt) {
  const decay = Math.exp(-BALL.friction * dt);
  ball.vx *= decay;
  ball.vy *= decay;
  if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
    ball.vx = 0;
    ball.vy = 0;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.lift > 0) ball.lift = Math.max(0, ball.lift - dt / 0.7);
}

function bouncePost(ball, px, py) {
  const dx = ball.x - px;
  const dy = ball.y - py;
  const dist = Math.hypot(dx, dy);
  const hit = BALL.radius + GOAL.postRadius;
  if (dist === 0 || dist >= hit) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const into = ball.vx * nx + ball.vy * ny;
  if (into < 0) {
    ball.vx -= 2 * into * nx;
    ball.vy -= 2 * into * ny;
  }
  ball.x = px + nx * hit;
  ball.y = py + ny * hit;
}

/**
 * Keep the ball inside the pitch. The top and bottom walls and the goal-line walls bounce it
 * back — futsal rules, so play never stops for a throw-in — except inside a goal mouth, where
 * the ball crosses the line and scores. Returns GOAL_HOME, GOAL_AWAY or GOAL_NONE.
 */
export function bounceOffWalls(ball) {
  const top = goalMouthTop();
  const bottom = goalMouthBottom();
  const centreY = goalCentreY();
  const inMouth = ball.y > top && ball.y < bottom;

  if (ball.y < PITCH.y + BALL.radius) {
    ball.y = PITCH.y + BALL.radius;
    ball.vy = Math.abs(ball.vy) * BALL.wallBounce;
  } else if (ball.y > PITCH.y + PITCH.height - BALL.radius) {
    ball.y = PITCH.y + PITCH.height - BALL.radius;
    ball.vy = -Math.abs(ball.vy) * BALL.wallBounce;
  }

  if (ball.x < PITCH.x + BALL.radius) {
    if (inMouth) return GOAL_AWAY;
    ball.x = PITCH.x + BALL.radius;
    ball.vx = Math.abs(ball.vx) * BALL.wallBounce;
  } else if (ball.x > PITCH.x + PITCH.width - BALL.radius) {
    if (inMouth) return GOAL_HOME;
    ball.x = PITCH.x + PITCH.width - BALL.radius;
    ball.vx = -Math.abs(ball.vx) * BALL.wallBounce;
  }

  // The posts are solid: a ball clipping one bounces off instead of scoring off the frame.
  bouncePost(ball, PITCH.x, top);
  bouncePost(ball, PITCH.x, bottom);
  bouncePost(ball, PITCH.x + PITCH.width, top);
  bouncePost(ball, PITCH.x + PITCH.width, bottom);
  // Keep the ball out of the net's side walls once it is behind the line.
  if (ball.x < PITCH.x - GOAL.depth) ball.x = PITCH.x - GOAL.depth;
  if (ball.x > PITCH.x + PITCH.width + GOAL.depth) ball.x = PITCH.x + PITCH.width + GOAL.depth;
  if (ball.y < centreY - GOAL.mouth / 2 - 4 && ball.x < PITCH.x) ball.y = centreY - GOAL.mouth / 2 - 4;
  if (ball.y > centreY + GOAL.mouth / 2 + 4 && ball.x < PITCH.x) ball.y = centreY + GOAL.mouth / 2 + 4;
  if (ball.y < centreY - GOAL.mouth / 2 - 4 && ball.x > PITCH.x + PITCH.width) ball.y = centreY - GOAL.mouth / 2 - 4;
  if (ball.y > centreY + GOAL.mouth / 2 + 4 && ball.x > PITCH.x + PITCH.width) ball.y = centreY + GOAL.mouth / 2 + 4;
  return GOAL_NONE;
}
