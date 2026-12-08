// The match itself: the world state and its rules, with no drawing and no browser in it.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react without the world knowing about screens. A match is 5-a-side, futsal walls keep the
// ball in play, and the clock runs a full 90 minutes in two real minutes.

import { AI, BALL, CLOCK_MINUTES, FORMATION, MATCH_SECONDS, PITCH, PLAYER } from './config.js';
import { createBall, bounceOffWalls, GOAL_AWAY, GOAL_HOME, GOAL_NONE, goalCentreY, goalMouthBottom, goalMouthTop, kickBall, rollBall } from './physics.js';
import { createCrowd, createTeams, formationSpot } from './teams.js';
import {
  allPlayers,
  autopilotControl,
  carrierDecision,
  distance,
  goalkeeperTarget,
  nearestOpponent,
  nearestOutfield,
  shootTarget,
  supportSpot,
} from './ai.js';

export const EVENT_GOAL = 1;
export const EVENT_FULLTIME = 2;
export const EVENT_SAVE = 4;
export const EVENT_TACKLE = 8;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_FULLTIME = 'fulltime';

const KICKOFF_PAUSE = 0.9;
const GOAL_PAUSE = 2.6;

function clampToPitch(player) {
  const r = PLAYER.radius;
  player.x = Math.max(PITCH.x + r, Math.min(PITCH.x + PITCH.width - r, player.x));
  player.y = Math.max(PITCH.y + r, Math.min(PITCH.y + PITCH.height - r, player.y));
}

/** Push overlapping players apart so a crowd never stacks on one spot. */
function separatePlayers(players) {
  for (let i = 0; i < players.length; i += 1) {
    for (let j = i + 1; j < players.length; j += 1) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = PLAYER.radius * 2 - 2;
      if (dist === 0 || dist >= min) continue;
      const push = (min - dist) / 2;
      const nx = dx / dist;
      const ny = dy / dist;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }
}

export function createMatch(random) {
  const teams = createTeams(random);
  const ball = createBall();
  const crowd = createCrowd(random);
  const state = {
    teams,
    ball,
    crowd,
    random,
    elapsed: 0,
    score: { home: 0, away: 0 },
    possession: null,
    phase: PHASE_KICKOFF,
    phaseTimer: KICKOFF_PAUSE,
    kickoffTeam: 'home',
    controlled: null,
    lastGoal: null,
    excitement: 0,
    stats: { shots: { home: 0, away: 0 }, saves: { home: 0, away: 0 }, tackles: { home: 0, away: 0 }, blocked: 0, wide: 0, possessionTime: { home: 0, away: 0 } },
    ballFreeTimer: 0,
    noTrap: null,
    /** Seconds until the last kicker may take the ball again, even if nobody else has. */
    noTrapTimer: 0,
    /** The teammate a pass is travelling to: they run to meet it. */
    passTarget: null,
    banner: 'KICK OFF',
  };

  function homeTeam() {
    return teamOf('home');
  }

  function teamOf(id) {
    return id === 'home' ? teams[0] : teams[1];
  }

  function resetPositions(kickoffTeamId) {
    for (const team of teams) {
      team.players.forEach((player, index) => {
        const at = formationSpot(team, FORMATION[index]);
        player.x = at.x;
        player.y = at.y;
        player.vx = 0;
        player.vy = 0;
        player.stamina = 100;
        player.tackleTimer = 0;
        player.protectTimer = 0;
        player.decideTimer = random() * 0.2;
        player.celebrate = 0;
        player.stumble = 0;
        player.blockTimer = 0;
      });
    }
    ball.x = PITCH.x + PITCH.width / 2;
    ball.y = goalCentreY();
    ball.vx = 0;
    ball.vy = 0;
    ball.lift = 0;
    ball.owner = teamOf(kickoffTeamId).players[3];
    ball.owner.protectTimer = PLAYER.protectTime;
    ball.lastTouch = ball.owner;
    state.possession = kickoffTeamId;
    state.controlled = nearestOutfield(homeTeam(), ball);
    state.ballFreeTimer = 0;
    state.noTrap = null;
    state.noTrapTimer = 0;
    state.passTarget = null;
  }

  function reset() {
    state.elapsed = 0;
    state.score = { home: 0, away: 0 };
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = KICKOFF_PAUSE;
    state.kickoffTeam = 'home';
    state.lastGoal = null;
    state.excitement = 0;
    state.banner = 'KICK OFF';
    state.stats = { shots: { home: 0, away: 0 }, saves: { home: 0, away: 0 }, tackles: { home: 0, away: 0 }, blocked: 0, wide: 0, possessionTime: { home: 0, away: 0 } };
    resetPositions('home');
  }

  /** Move one player in `dir` (unit vector), sprinting if asked and stamina allows. */
  function movePlayer(player, dir, sprinting, dt) {
    if (player.stumble > 0) player.stumble = Math.max(0, player.stumble - dt);
    const wantSprint = sprinting && player.stamina > PLAYER.staminaFloor && player.stumble === 0;
    if (wantSprint) player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
    else player.stamina = Math.min(100, player.stamina + PLAYER.staminaRegen * dt);
    const tired = PLAYER.tiredFactor + (1 - PLAYER.tiredFactor) * (player.stamina / 100);
    let speed = PLAYER.walkSpeed * tired;
    if (wantSprint) speed = PLAYER.sprintSpeed * tired;
    if (player.stumble > 0) speed *= 0.45;
    player.vx = dir.x * speed;
    player.vy = dir.y * speed;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    if (dir.x !== 0 || dir.y !== 0) player.facing = { x: dir.x, y: dir.y };
    clampToPitch(player);
  }

  function steerToward(player, target, sprinting, dt) {
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const length = Math.hypot(dx, dy);
    if (length < 6) {
      movePlayer(player, { x: 0, y: 0 }, false, dt);
      return;
    }
    movePlayer(player, { x: dx / length, y: dy / length }, sprinting, dt);
  }

  /** The teammate a pass should go to: the open one, biased toward where the passer aims. */
  function choosePassTarget(carrier, aim) {
    const team = teamOf(carrier.team);
    let best = null;
    let bestScore = -Infinity;
    for (const mate of team.players) {
      if (mate === carrier || mate.role === 'GK') continue;
      const dx = mate.x - carrier.x;
      const dy = mate.y - carrier.y;
      const dist = Math.hypot(dx, dy) || 1;
      const alignment = aim ? (dx / dist) * aim.x + (dy / dist) * aim.y : 0;
      const foe = nearestOpponent(state, mate);
      const score = foe.distance + alignment * 260 - dist * 0.6;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  function doPass(carrier, aim) {
    const target = choosePassTarget(carrier, aim);
    if (!target) return false;
    const lead = { x: target.x + target.vx * 0.25, y: target.y + target.vy * 0.25 };
    kickBall(ball, lead, BALL.passSpeed, 0.2);
    ball.lastTouch = carrier;
    ball.kickKind = 'pass';
    state.noTrap = carrier;
    state.noTrapTimer = 1.5;
    state.ballFreeTimer = 0.18;
    state.passTarget = target;
    state.controlled = target.team === 'home' ? target : nearestOutfield(homeTeam(), ball);
    return true;
  }

  function doShoot(carrier, aimY) {
    const target = shootTarget(state, carrier, random);
    if (aimY !== undefined) target.y = Math.max(goalCentreY() - 62, Math.min(goalCentreY() + 62, target.y + aimY));
    kickBall(ball, target, BALL.shootSpeed, 1);
    ball.lastTouch = carrier;
    ball.kickKind = 'shoot';
    state.stats.shots[carrier.team] += 1;
    state.noTrap = carrier;
    state.noTrapTimer = 1.5;
    state.ballFreeTimer = 0.25;
  }

  function doTackle(tackler) {
    const carrier = ball.owner;
    if (!carrier || carrier.team === tackler.team) return false;
    if (carrier.protectTimer > 0) return false;
    if (distance(tackler, carrier) > PLAYER.tackleRadius) return false;
    if (tackler.tackleTimer > 0) return false;
    tackler.tackleTimer = PLAYER.tackleCooldown;
    carrier.stumble = 0.4;
    state.stats.tackles[tackler.team] += 1;
    const dx = tackler.x - carrier.x;
    const dy = tackler.y - carrier.y;
    const length = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / length) * 300 + tackler.facing.x * 140;
    ball.vy = (dy / length) * 300 + tackler.facing.y * 140;
    ball.lift = 0.3;
    ball.owner = null;
    state.noTrap = carrier;
    state.noTrapTimer = 1.5;
    state.ballFreeTimer = 0.35;
    state.possession = null;
    return true;
  }

  function switchControl() {
    const mates = homeTeam().players.filter((p) => p.role !== 'GK');
    mates.sort((a, b) => distance(a, ball) - distance(b, ball));
    const current = mates.indexOf(state.controlled);
    state.controlled = mates[(current + 1) % mates.length];
  }

  function onGoal(scoringTeamId) {
    state.score[scoringTeamId] += 1;
    const scorer = ball.lastTouch;
    state.lastGoal = { team: scoringTeamId, scorer: scorer ? scorer.number : null };
    state.phase = PHASE_GOAL;
    state.phaseTimer = GOAL_PAUSE;
    state.banner = 'GOOOL!';
    state.excitement = 1;
    for (const player of teamOf(scoringTeamId).players) player.celebrate = GOAL_PAUSE;
    state.kickoffTeam = scoringTeamId === 'home' ? 'away' : 'home';
  }

  /**
   * One fixed step. `human` is { steer, sprint, pass, shoot, switch } for the controlled
   * player (pass/shoot/switch are edge flags, true for this step only). With `autopilot` the
   * controlled player is steered by the same AI as everyone else. Returns EVENT_* flags.
   */
  function step(dt, human, autopilot) {
    let events = 0;
    if (state.phase === PHASE_FULLTIME) return events;

    if (state.phase === PHASE_KICKOFF) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = PHASE_PLAY;
        state.banner = '';
      }
      return events;
    }

    if (state.phase === PHASE_GOAL) {
      state.phaseTimer -= dt;
      state.excitement = Math.max(0.35, state.excitement - dt * 0.25);
      if (state.phaseTimer <= 0) {
        resetPositions(state.kickoffTeam);
        state.phase = PHASE_KICKOFF;
        state.phaseTimer = KICKOFF_PAUSE;
        state.banner = 'KICK OFF';
        state.excitement = 0.2;
      }
      return events;
    }

    state.elapsed += dt;
    if (state.elapsed >= MATCH_SECONDS) {
      state.elapsed = MATCH_SECONDS;
      state.phase = PHASE_FULLTIME;
      state.banner = '';
      return events | EVENT_FULLTIME;
    }
    if (state.excitement > 0) state.excitement = Math.max(0, state.excitement - dt * 0.12);
    if (state.ballFreeTimer > 0) state.ballFreeTimer -= dt;
    if (state.noTrapTimer > 0) {
      state.noTrapTimer -= dt;
      if (state.noTrapTimer <= 0) state.noTrap = null;
    }
    if (state.possession) state.stats.possessionTime[state.possession] += dt;

    const players = allPlayers(state);
    for (const player of players) {
      if (player.tackleTimer > 0) player.tackleTimer -= dt;
      if (player.protectTimer > 0) player.protectTimer -= dt;
      if (player.decideTimer > 0) player.decideTimer -= dt;
      if (player.blockTimer > 0) player.blockTimer -= dt;
      if (player.celebrate > 0) player.celebrate -= dt;
    }

    // --- the controlled player: human input, or the autopilot in staged scenes ---
    // Whoever on the home team holds the ball is controlled; otherwise the home outfielder
    // nearest the ball is (a goalkeeper never takes control).
    if (ball.owner && ball.owner.team === 'home' && ball.owner.role !== 'GK') {
      state.controlled = ball.owner;
    } else {
      const nearest = nearestOutfield(homeTeam(), ball);
      if (nearest && nearest !== state.controlled) state.controlled = nearest;
    }
    const active = state.controlled;
    if (active) {
      if (human.switch) switchControl();
      if (ball.owner === active) {
        if (human.pass) doPass(active, human.steer);
        else if (human.shoot) doShoot(active, human.steer.y * 55);
      } else if (human.pass) {
        if (doTackle(active)) events |= EVENT_TACKLE;
      }
      if (autopilot) {
        // The autopilot decides like every other carrier: once a tick, then it keeps
        // dribbling in that direction until the next tick, so it can take a defender on.
        if (ball.owner === active) {
          if (active.decideTimer <= 0) {
            active.decideTimer = PLAYER.decideCooldown;
            const decision = carrierDecision(state, active, random);
            if (decision.pass) doPass(active, null);
            else if (decision.shoot) doShoot(active, 0);
            else movePlayer(active, decision.move, false, dt);
          } else {
            movePlayer(active, active.facing, false, dt);
          }
        } else {
          const decision = autopilotControl(state, active, random);
          movePlayer(active, decision.move, decision.sprint === true, dt);
          // The autopilot tackles like any defender when it gets close to the carrier.
          if (ball.owner && ball.owner.team !== active.team && doTackle(active)) events |= EVENT_TACKLE;
        }
      } else {
        movePlayer(active, human.steer, human.sprint, dt);
      }
    }

    // --- everyone else: the AI ---
    for (const player of players) {
      if (player === active) continue;
      if (player.role === 'GK') {
        const target = goalkeeperTarget(state, player);
        steerToward(player, target, target.dive, dt);
        continue;
      }
      if (ball.owner === player) {
        // A goalkeeper who caught the ball clears it upfield at once.
        if (player.decideTimer <= 0) {
          player.decideTimer = PLAYER.decideCooldown;
          const decision = carrierDecision(state, player, random);
          if (decision.pass) doPass(player, null);
          else if (decision.shoot) doShoot(player, 0);
          else movePlayer(player, decision.move, false, dt);
        } else {
          movePlayer(player, player.facing, false, dt);
        }
        continue;
      }
      if (ball.owner && ball.owner.team === player.team) {
        steerToward(player, supportSpot(state, player), false, dt);
        continue;
      }
      if (!ball.owner) {
        // A loose ball is a race: each team's nearest outfielder runs to intercept it,
        // cutting in front of where it is rolling; the rest hold their shape. The player
        // a pass was meant for runs to meet it even when they are not the nearest.
        const chaser = nearestOutfield(teamOf(player.team), ball);
        const intended = state.passTarget === player;
        if (player === chaser || intended) {
          const intercept = { x: ball.x + ball.vx * 0.3, y: ball.y + ball.vy * 0.3 };
          steerToward(player, intercept, true, dt);
        } else {
          steerToward(player, supportSpot(state, player), false, dt);
        }
        continue;
      }
      // Defending: the nearest outfield player presses the carrier, the rest hold shape.
      const presser = nearestOutfield(teamOf(player.team), ball);
      if (player === presser) {
        // Close in on the carrier themselves once near; cut in front of the ball from afar.
        const close = ball.owner && distance(player, ball.owner) < 90;
        const target = close ? ball.owner : { x: ball.x + ball.vx * 0.22, y: ball.y + ball.vy * 0.22 };
        steerToward(player, target, true, dt);
        if (ball.owner && doTackle(player)) events |= EVENT_TACKLE;
      } else {
        steerToward(player, supportSpot(state, player), false, dt);
      }
    }

    separatePlayers(players);

    // --- the ball ---
    if (ball.owner) {
      const owner = ball.owner;
      ball.x = owner.x + owner.facing.x * (PLAYER.radius + BALL.radius + 2);
      ball.y = owner.y + owner.facing.y * (PLAYER.radius + BALL.radius + 2);
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      if (ball.lift > 0) ball.lift = Math.max(0, ball.lift - dt / 0.7);
      // A goalkeeper never dribbles: clear it upfield at once.
      if (owner.role === 'GK') doPass(owner, null);
    } else {
      rollBall(ball, dt);
      const vxBefore = ball.vx;
      const goal = bounceOffWalls(ball);
      if (goal !== GOAL_NONE) {
        onGoal(goal === GOAL_HOME ? 'home' : 'away');
        return events | EVENT_GOAL;
      }
      // A shot that reaches the goal line outside the mouth went wide: its sideways
      // speed flips when it bounces off the wall, which is how the miss is spotted.
      if (ball.kickKind === 'shoot' && vxBefore !== 0 && Math.sign(ball.vx) !== Math.sign(vxBefore)) {
        const atLine = ball.x <= PITCH.x + BALL.radius + 1 || ball.x >= PITCH.x + PITCH.width - BALL.radius - 1;
        const outsideMouth = ball.y < goalMouthTop() || ball.y > goalMouthBottom();
        if (atLine && outsideMouth) {
          state.stats.wide += 1;
          ball.kickKind = null;
        }
      }
      // A goalkeeper's save: a fast shot at the keeper is parried away from goal — unless
      // the keeper is beaten, and then the shot flies on. Each shot is judged once, when it
      // first reaches the keeper, so a save chance is not re-rolled every frame. Only shots
      // are saved: a hard pass near the keeper is collected, not parried.
      let saved = false;
      for (const team of teams) {
        const keeper = team.players[0];
        const towardGoal = ball.kickKind === 'shoot' && ball.vx * team.attack < -300;
        if (towardGoal && distance(keeper, ball) < 34 && ball.saveChecked !== ball.shotId) {
          ball.saveChecked = ball.shotId;
          if (random() >= AI.saveChance) continue;
          ball.vx = -ball.vx * 0.55;
          ball.vy += (random() - 0.5) * 420;
          ball.lift = 0.5;
          ball.lastTouch = keeper;
          state.stats.saves[team.id] += 1;
          state.excitement = Math.max(state.excitement, 0.7);
          events |= EVENT_SAVE;
          saved = true;
          break;
        }
      }
      // A defender in the ball's path can block a hard shot — but not every time, and only
      // when they are actually in front of the ball, not trailing behind the shooter.
      if (!saved && Math.hypot(ball.vx, ball.vy) > 350) {
        for (const player of players) {
          if (player.role === 'GK' || player.blockTimer > 0) continue;
          if (ball.lastTouch && player.team === ball.lastTouch.team) continue;
          const ahead = (player.x - ball.x) * ball.vx + (player.y - ball.y) * ball.vy > 0;
          if (ahead && distance(player, ball) < 15 && random() < 0.25) {
            player.blockTimer = 0.5;
            state.stats.blocked += 1;
            ball.vx *= 0.3;
            ball.vy = ball.vy * 0.3 + (random() - 0.5) * 320;
            ball.lift = 0.4;
            break;
          }
        }
      }
      // Trapping a loose ball: the nearest player close enough takes it. The player a
      // pass was meant for reaches a little further: a first touch forgives a near miss.
      // A goalkeeper never catches a hard shot: a shot is saved by the save roll above,
      // or it goes in — it is never simply caught.
      if (state.ballFreeTimer <= 0) {
        let best = null;
        let bestReach = Infinity;
        const ballSpeed = Math.hypot(ball.vx, ball.vy);
        for (const player of players) {
          if (player === state.noTrap) continue;
          if (player.role === 'GK' && ball.kickKind === 'shoot' && ballSpeed > 300) continue;
          const reach = distance(player, ball) - (player === state.passTarget ? 16 : 0);
          if (reach < bestReach) {
            bestReach = reach;
            best = player;
          }
        }
        if (best && bestReach < PLAYER.trapRadius + BALL.radius) {
          ball.owner = best;
          ball.lastTouch = best;
          ball.vx = 0;
          ball.vy = 0;
          state.passTarget = null;
          // A first touch buys a moment: nobody can tackle the new carrier at once.
          best.protectTimer = PLAYER.protectTime;
          state.noTrap = null;
          state.noTrapTimer = 0;
          state.possession = best.team;
          if (best.team === 'home') state.controlled = best.role === 'GK' ? nearestOutfield(homeTeam(), ball) : best;
          else state.controlled = nearestOutfield(homeTeam(), ball);
        }
      }
    }

    return events;
  }

  /** The game clock as it shows on the scoreboard, e.g. "67:23". */
  function clockText() {
    const minutes = (state.elapsed / MATCH_SECONDS) * CLOCK_MINUTES;
    const whole = Math.floor(minutes);
    const seconds = Math.floor((minutes - whole) * 60);
    return `${String(whole).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function resultText() {
    if (state.score.home > state.score.away) return 'KAMPUNG FC WIN!';
    if (state.score.away > state.score.home) return 'SAWAH UTD WIN!';
    return 'DRAW — SHARE THE POINTS';
  }

  reset();
  return { state, reset, step, clockText, resultText };
}
