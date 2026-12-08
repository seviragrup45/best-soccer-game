// Boot and the one loop: input is read every frame, the match advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=start|play|goal|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
// Silent by design: no music, no sound effects, no network request.
import { LAST_KEY, STEP } from './config.js';
import { createSeededRandom } from './random.js';
import { createMatch, EVENT_FULLTIME, EVENT_GOAL, PHASE_FULLTIME } from './match.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, ACTION_SWITCH, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const match = createMatch(createSeededRandom(seed));
const renderer = createRenderer(canvas);

function readLast() {
  try {
    return window.localStorage.getItem(LAST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveLast(value) {
  try {
    window.localStorage.setItem(LAST_KEY, value);
  } catch {
    // Storage can be off (private windows): the last result then lasts this visit only.
  }
}

// A small read-only handle for play-testing: the screen, the score, the clock and the ball.
window.__gameState = function gameState() {
  const state = match.state;
  return {
    screen: state.phase === PHASE_FULLTIME ? 'over' : state.phase,
    home: state.score.home,
    away: state.score.away,
    clock: match.clockText(),
    elapsed: Math.round(state.elapsed * 100) / 100,
    ball: { x: Math.round(state.ball.x), y: Math.round(state.ball.y), owner: state.ball.owner ? state.ball.owner.id : null },
    controlled: state.controlled ? state.controlled.id : null,
  };
};

function runShot(name) {
  const scene = stageShot(name, match);
  let painted = 0;
  function paint() {
    renderer.draw(match, scene.screen, readLast());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    match.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Kampung FC versus Sawah Utd.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const result = `Kampung FC ${match.state.score.home} - ${match.state.score.away} Sawah Utd`;
    saveLast(result);
    announce(`Full time. ${result}. ${match.resultText()}`);
  }

  function stepGame() {
    if (screen === SCREEN_TITLE) return;
    const actions = input.takeActions();
    const human = {
      steer: input.steer(),
      sprint: input.sprinting(),
      pass: Boolean(actions & ACTION_PASS),
      shoot: Boolean(actions & ACTION_SHOOT),
      switch: Boolean(actions & ACTION_SWITCH),
    };
    const events = match.step(STEP, human, false);
    if (events & EVENT_GOAL) {
      const goal = match.state.lastGoal;
      const team = goal.team === 'home' ? 'Kampung FC' : 'Sawah Utd';
      announce(`Goal! ${team} score. ${match.state.score.home} - ${match.state.score.away}.`);
    }
    if (events & EVENT_FULLTIME) endGame();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        stepGame();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(match, screen, readLast());
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Kampung Kickoff. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
