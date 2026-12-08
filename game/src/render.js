// Drawing only: the match state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. Flat shapes and canvas text: a striped pitch with marked areas, numbered kits, a
// ball that lifts off its shadow when shot, a bouncing crowd and a scoreboard.

import { BALL, FIELD, FONT, GOAL, PALETTE, PITCH, PLAYER } from './config.js';
import { goalCentreY, goalMouthBottom, goalMouthTop } from './physics.js';
import { PHASE_GOAL } from './match.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, line: 34 };
const CONFETTI_COUNT = 130;

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  const trail = [];
  const confetti = [];
  let seenGoalCount = 0;
  let goalCount = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawStands(state, now) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 56, FIELD.width, 44);
    context.fillRect(0, 664, FIELD.width, 56);
    for (const fan of state.crowd) {
      const bounce = Math.abs(Math.sin(now * 5 + fan.phase)) * (2 + state.excitement * 11);
      context.fillStyle = fan.colour;
      context.beginPath();
      context.arc(fan.x, fan.y - bounce, fan.size, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    const stripes = 14;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes + 1, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    context.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, goalCentreY(), 82, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.x + PITCH.width / 2, goalCentreY(), 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, goal areas and spots, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(x0, goalCentreY() - 160, 150 * dir, 320);
      context.strokeRect(x0, goalCentreY() - 100, 62 * dir, 200);
      context.beginPath();
      context.arc(x0 + 112 * dir, goalCentreY(), 4, 0, Math.PI * 2);
      context.fill();
    }
    // Corner arcs.
    for (const [cx, cy, start] of [
      [PITCH.x, PITCH.y, 0],
      [PITCH.x + PITCH.width, PITCH.y, Math.PI / 2],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height, Math.PI],
      [PITCH.x, PITCH.y + PITCH.height, Math.PI * 1.5],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 22, start, start + Math.PI / 2);
      context.stroke();
    }
  }

  function drawGoals() {
    const top = goalMouthTop();
    const bottom = goalMouthBottom();
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
      context.fillStyle = 'rgba(255,255,255,0.16)';
      context.fillRect(x0, top, GOAL.depth, GOAL.mouth);
      context.strokeStyle = PALETTE.net;
      context.lineWidth = 2;
      context.strokeRect(x0, top, GOAL.depth, GOAL.mouth);
      context.beginPath();
      for (let x = x0 + 8; x < x0 + GOAL.depth; x += 8) {
        context.moveTo(x, top);
        context.lineTo(x, bottom);
      }
      for (let y = top + 12; y < bottom; y += 12) {
        context.moveTo(x0, y);
        context.lineTo(x0 + GOAL.depth, y);
      }
      context.stroke();
      // Posts.
      context.fillStyle = '#ffffff';
      for (const py of [top, bottom]) {
        context.beginPath();
        context.arc(side === 0 ? PITCH.x : PITCH.x + PITCH.width, py, 5, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function drawPlayers(state) {
    const now = performance.now() / 1000;
    for (const team of state.teams) {
      for (const player of team.players) {
        const bounce = player.celebrate > 0 ? Math.abs(Math.sin(now * 10 + player.number)) * 12 : 0;
        const x = player.x;
        const y = player.y - bounce;
        // Shadow.
        context.fillStyle = PALETTE.shadow;
        context.beginPath();
        context.ellipse(x, player.y + PLAYER.radius - 2, PLAYER.radius, 5, 0, 0, Math.PI * 2);
        context.fill();
        // Controlled player: a gold ring and a marker above.
        if (player === state.controlled) {
          context.strokeStyle = PALETTE.controlRing;
          context.lineWidth = 3;
          context.beginPath();
          context.arc(x, y, PLAYER.radius + 6, 0, Math.PI * 2);
          context.stroke();
          context.fillStyle = PALETTE.controlRing;
          context.beginPath();
          context.moveTo(x, y - PLAYER.radius - 16);
          context.lineTo(x - 7, y - PLAYER.radius - 6);
          context.lineTo(x + 7, y - PLAYER.radius - 6);
          context.closePath();
          context.fill();
        }
        // Kit: a circle with a dark rim and the shirt number.
        context.fillStyle = team.shirt;
        context.beginPath();
        context.arc(x, y, PLAYER.radius, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = team.trim;
        context.lineWidth = 2;
        context.stroke();
        text(String(player.number), x, y + 5, 14, '#ffffff', 'center', '700');
        // Stamina bar under the controlled player; a tired player's bar shows too.
        if (player === state.controlled || player.stamina < 35) {
          const w = 36;
          const ratio = player.stamina / 100;
          context.fillStyle = 'rgba(0,0,0,0.45)';
          context.fillRect(x - w / 2, y + PLAYER.radius + 5, w, 5);
          context.fillStyle = ratio < 0.3 ? PALETTE.staminaLow : PALETTE.stamina;
          context.fillRect(x - w / 2, y + PLAYER.radius + 5, w * ratio, 5);
        }
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (!ball.owner && speed > 240) {
      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 7) trail.shift();
    } else if (trail.length > 0) {
      trail.shift();
    }
    trail.forEach((point, index) => {
      context.fillStyle = `rgba(255,255,255,${0.05 + (index / trail.length) * 0.16})`;
      context.beginPath();
      context.arc(point.x, point.y, BALL.radius * (0.5 + (index / trail.length) * 0.5), 0, Math.PI * 2);
      context.fill();
    });
    const lift = ball.lift * BALL.liftHeight;
    // Shadow stays on the grass; the ball rises above it when shot.
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(ball.x, ball.y + BALL.radius - 1, BALL.radius, 4, 0, 0, Math.PI * 2);
    context.fill();
    const by = ball.y - lift;
    const scale = 1 + ball.lift * 0.25;
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius * scale, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#222222';
    context.lineWidth = 1.5;
    context.stroke();
    context.fillStyle = '#222222';
    context.beginPath();
    context.arc(ball.x, by, 3, 0, Math.PI * 2);
    context.fill();
    for (const [dx, dy] of [[-5, -4], [5, -4], [0, 6]]) {
      context.beginPath();
      context.arc(ball.x + dx * scale, by + dy * scale, 1.8, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawScoreboard(match) {
    const state = match.state;
    const w = 620;
    const h = 78;
    const x = (FIELD.width - w) / 2;
    const y = 6;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 12);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(x, y, w, h, 12);
    context.stroke();
    const home = state.teams[0];
    const away = state.teams[1];
    context.textBaseline = 'alphabetic';
    text(home.name, x + 24, y + 36, 22, home.shirt, 'left', '800');
    text(away.name, x + w - 24, y + 36, 22, away.shirt, 'right', '800');
    text(`${state.score.home} - ${state.score.away}`, FIELD.width / 2, y + 38, 34, PALETTE.text, 'center', '800');
    text(match.clockText(), FIELD.width / 2, y + 66, 18, PALETTE.muted, 'center', '600');
    // Team colour chips under each name.
    context.fillStyle = home.shirt;
    context.fillRect(x + 24, y + 46, 54, 6);
    context.fillStyle = away.shirt;
    context.fillRect(x + w - 78, y + 46, 54, 6);
  }

  function drawBanner(match) {
    const state = match.state;
    if (!state.banner) return;
    const big = state.phase === PHASE_GOAL;
    const size = big ? 92 : 64;
    const pop = state.phase === PHASE_GOAL ? 1 + Math.max(0, state.phaseTimer - 2.2) * 0.12 : 1;
    context.save();
    context.translate(FIELD.width / 2, 300);
    context.scale(pop, pop);
    context.textBaseline = 'middle';
    context.font = `800 ${size}px ${FONT}`;
    context.textAlign = 'center';
    context.lineWidth = 10;
    context.strokeStyle = 'rgba(0,0,0,0.65)';
    context.strokeText(state.banner, 0, 0);
    context.fillStyle = big ? PALETTE.gold : PALETTE.text;
    context.fillText(state.banner, 0, 0);
    context.restore();
    if (state.phase === PHASE_GOAL && state.lastGoal) {
      const team = state.teams.find((t) => t.id === state.lastGoal.team);
      const line = state.lastGoal.scorer ? `${team.name} — #${state.lastGoal.scorer} scores!` : `${team.name} scores!`;
      context.textBaseline = 'alphabetic';
      text(line, FIELD.width / 2, 352, 26, PALETTE.text, 'center', '700');
    }
  }

  function spawnConfetti(state) {
    const goalX = state.lastGoal.team === 'home' ? PITCH.x + PITCH.width : PITCH.x;
    for (let i = 0; i < CONFETTI_COUNT; i += 1) {
      confetti.push({
        x: goalX + (Math.random() - 0.5) * 120,
        y: goalCentreY() + (Math.random() - 0.5) * 140,
        vx: (Math.random() - 0.5) * 260,
        vy: -Math.random() * 320 - 60,
        colour: ['#e8c33a', '#e0393e', '#2f6fe0', '#f4f7f4', '#37d67a'][i % 5],
        size: 4 + Math.random() * 5,
        life: 1.6 + Math.random() * 0.8,
      });
    }
  }

  function drawConfetti(dt) {
    for (let i = confetti.length - 1; i >= 0; i -= 1) {
      const piece = confetti[i];
      piece.life -= dt;
      if (piece.life <= 0) {
        confetti.splice(i, 1);
        continue;
      }
      piece.vy += 420 * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      context.fillStyle = piece.colour;
      context.fillRect(piece.x, piece.y, piece.size, piece.size * 0.6);
    }
  }

  function drawHint() {
    text('WASD / Arrows — move     X — pass / tackle     SPACE — shoot     SHIFT — sprint     C — switch player     P — pause', FIELD.width / 2, FIELD.height - 12, 15, PALETTE.muted, 'center', '500');
  }

  function drawPanel(title, lines, prompt) {
    const height = 120 + lines.length * PANEL.line + 64;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, PANEL.width, height, 16);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    roundRect(x, y, PANEL.width, height, 16);
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 52, PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 122 + index * PANEL.line, 21, PALETTE.muted, 'center', '500');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 23, PALETTE.gold, 'center', '700');
  }

  /** Paint one frame: stands, pitch, players, ball, scoreboard, then the screen's overlay. */
  function draw(match, screen, lastResult) {
    const state = match.state;
    const now = performance.now() / 1000;
    goalCount = state.score.home + state.score.away;
    if (state.phase === PHASE_GOAL && goalCount > seenGoalCount) {
      seenGoalCount = goalCount;
      spawnConfetti(state);
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state, now);
    drawPitch();
    drawGoals();
    drawPlayers(state);
    drawBall(state);
    drawConfetti(1 / 60);
    drawScoreboard(match);
    drawBanner(match);
    if (screen === SCREEN_TITLE) {
      const lines = [
        '5-a-side street soccer — two real minutes, one 90-minute clock.',
        'Pass with X, shoot with SPACE, sprint with SHIFT — watch your stamina.',
        'Futsal walls keep the ball in play. First whistle to full time, most goals wins.',
      ];
      if (lastResult) lines.push(`Last match: ${lastResult}`);
      drawPanel('KAMPUNG KICKOFF', lines, 'Press SPACE or click to kick off');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['Take a breath — the crowd is waiting.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const stats = state.stats;
      const totalPossession = Math.max(1, stats.possessionTime.home + stats.possessionTime.away);
      const homePossession = Math.round((stats.possessionTime.home / totalPossession) * 100);
      const lines = [
        `${state.teams[0].name} ${state.score.home} — ${state.score.away} ${state.teams[1].name}`,
        match.resultText(),
        `Shots  ${stats.shots.home} — ${stats.shots.away}     Possession  ${homePossession}% — ${100 - homePossession}%`,
        `Saves  ${stats.saves.home} — ${stats.saves.away}`,
      ];
      drawPanel('FULL TIME', lines, 'Press SPACE or click to play again');
    } else {
      drawHint();
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
