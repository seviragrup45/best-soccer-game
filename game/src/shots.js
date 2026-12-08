// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real rules
// forward from a fresh match for a fixed stretch, steered by the AI autopilot on both sides,
// so the frame is what a real match looks like and the same seed always gives the same frame.
// - start: the title panel over a fresh kickoff formation, ball at the centre spot,
//   score 0-0 — the match has not started yet.
// - play: forty seconds in, mid-match, ball in play.
// - goal: played until a goal is scored, frozen mid-celebration with the banner and confetti.
// - end: a whole match played out, frozen on the full-time panel.

import { STEP } from './config.js';
import { EVENT_FULLTIME, EVENT_GOAL } from './match.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const IDLE_INPUT = { steer: { x: 0, y: 0 }, sprint: false, pass: false, shoot: false, switch: false };
const START_SECONDS = 0;
const PLAY_SECONDS = 40;
const GOAL_LIMIT_SECONDS = 150;
const END_LIMIT_SECONDS = 200;
const GOAL_ATTEMPTS = 3;

/** Play the match forward with the autopilot for up to `seconds`, stopping early on `stopEvent`. */
function playForward(match, seconds, stopEvent) {
  for (let index = 0; index < seconds / STEP; index += 1) {
    const events = match.step(STEP, IDLE_INPUT, true);
    if (stopEvent !== 0 && events & stopEvent) return true;
  }
  return false;
}

/**
 * Set `match` to the named scene (start, play, goal or end; any other name is start) and
 * return the screen to draw over it.
 */
export function stageShot(name, match) {
  if (name === 'play') {
    match.reset();
    playForward(match, PLAY_SECONDS, 0);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'goal') {
    for (let attempt = 0; attempt < GOAL_ATTEMPTS; attempt += 1) {
      match.reset();
      if (playForward(match, GOAL_LIMIT_SECONDS, EVENT_GOAL)) return { screen: SCREEN_PLAY };
    }
    // No goal came in three whole matches: show mid-match play rather than an empty frame.
    match.reset();
    playForward(match, PLAY_SECONDS, 0);
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    match.reset();
    playForward(match, END_LIMIT_SECONDS, EVENT_FULLTIME);
    return { screen: SCREEN_OVER };
  }
  match.reset();
  playForward(match, START_SECONDS, 0);
  return { screen: SCREEN_TITLE };
}
