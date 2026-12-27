import { computeFinalStandings } from './showdownRules';
import { ShowdownPlayer, ShowdownRoom } from './showdownTypes';
import { BestStats, GameState } from './types';

export function getOutcomeMeta(state: GameState): {
  kicker: string;
  title: string;
  accent: string;
  emoji: string;
} {
  switch (state.outcome) {
    case 'victory':
      return {
        kicker: `${state.maxRounds ?? 7}-ROUND MATCH COMPLETE`,
        title: 'Match Victory',
        accent: '#E6B84C',
        emoji: '🏆',
      };
    case 'duel_win':
      return {
        kicker: 'SINGLE-DECK 2-PLAYER DUEL',
        title: `${state.players?.[0].name ?? 'Player 1'} Wins!`,
        accent: '#E6B84C',
        emoji: '👑',
      };
    case 'duel_loss':
      return {
        kicker: 'SINGLE-DECK 2-PLAYER DUEL',
        title: `${state.players?.[1].name ?? 'Opponent'} Wins`,
        accent: '#E07A6B',
        emoji: '⚔️',
      };
    case 'duel_draw':
      return {
        kicker: 'SINGLE-DECK 2-PLAYER DUEL',
        title: 'Duel Draw',
        accent: '#9FB0CB',
        emoji: '🤝',
      };
    default:
      return {
        kicker: `ROUND ${state.round}${state.maxRounds ? ` OF ${state.maxRounds}` : ''} TARGET MISSED`,
        title: 'Run Over',
        accent: '#E07A6B',
        emoji: '🃏',
      };
  }
}

export function formatMatchSummaryText(state: GameState): string {
  const meta = getOutcomeMeta(state);
  const modeBits = [
    state.config.sevenRoundMatch ? '7-Round Match' : 'Endless Run',
    state.config.singleDeckDuel ? '2P Single-Deck Duel' : 'Solo',
  ];
  const lines: string[] = [
    `${meta.emoji} SOLATRO — ${meta.title}`,
    `Mode: ${modeBits.join(' · ')} (${state.config.roomCode})`,
  ];

  if (state.players) {
    const [p1, p2] = state.players;
    lines.push(`Score: ${p1.name} ${p1.totalScore} vs ${p2.name} ${p2.totalScore}`);
    lines.push(`Sabotages: ${p1.sabotagesSent} sent · ${p1.sabotagesReceived} received`);
  } else {
    lines.push(
      `Round: ${state.round}${state.maxRounds ? `/${state.maxRounds}` : ''} · Total Score: ${state.totalScore}`
    );
  }

  if (state.bestHandPlayed) {
    lines.push(`Best Hand: ${state.bestHandPlayed.label} (+${state.bestHandPlayed.points})`);
  }

  if (state.roundHistory.length > 0) {
    const spark = state.roundHistory
      .map((r) => (r.cleared ? '🟨' : '🟥'))
      .join('');
    lines.push(`Rounds: ${spark}`);
  }

  return lines.join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  }
  ctx.closePath();
}

/**
 * Renders a crisp 1200x630 PNG match summary card via standard cross-browser 2D Canvas.
 */
export async function renderMatchSummaryPng(
  state: GameState,
  bestStats: BestStats
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const meta = getOutcomeMeta(state);

  // Navy baize gradient backdrop
  const bg = ctx.createRadialGradient(width / 2, height * 0.4, 80, width / 2, height / 2, 760);
  bg.addColorStop(0, '#16243E');
  bg.addColorStop(0.6, '#0E172A');
  bg.addColorStop(1, '#080E1B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle brass dot pattern
  ctx.fillStyle = 'rgba(230, 184, 76, 0.06)';
  for (let x = 20; x < width; x += 28) {
    for (let y = 20; y < height; y += 28) {
      ctx.beginPath();
      ctx.arc(x, y, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Outer card frame
  drawRoundedRect(ctx, 42, 42, width - 84, height - 84, 24);
  ctx.fillStyle = '#131E34';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(230, 184, 76, 0.5)';
  ctx.stroke();

  // Inner hairline border
  drawRoundedRect(ctx, 56, 56, width - 112, height - 112, 18);
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(159, 176, 203, 0.16)';
  ctx.stroke();

  // Top emblem & wordmark
  ctx.save();
  ctx.translate(106, 108);
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(14, 0);
  ctx.lineTo(0, 16);
  ctx.lineTo(-14, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(230, 184, 76, 0.22)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E6B84C';
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#F1EDE4';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('SOLATRO', 136, 116);

  // Room & mode pill on top right
  const badgeText = `${state.config.sevenRoundMatch ? '7-ROUND' : 'ENDLESS'} · ${
    state.config.singleDeckDuel ? '2P DUEL' : 'SOLO'
  } · ${state.config.roomCode}`;
  ctx.font = '600 16px ui-monospace, SFMono-Regular, monospace';
  const badgeW = ctx.measureText(badgeText).width + 34;
  drawRoundedRect(ctx, width - 92 - badgeW, 88, badgeW, 38, 10);
  ctx.fillStyle = '#0D1526';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(230, 184, 76, 0.4)';
  ctx.stroke();
  ctx.fillStyle = '#F2D27E';
  ctx.fillText(badgeText, width - 92 - badgeW + 17, 113);

  // Kicker & Main Outcome Title
  ctx.fillStyle = meta.accent;
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  ctx.fillText(meta.kicker, 92, 188);

  ctx.fillStyle = '#FBF8F1';
  ctx.font = '800 58px system-ui, -apple-system, sans-serif';
  ctx.fillText(meta.title, 92, 250);

  ctx.fillStyle = '#9FB0CB';
  ctx.font = '500 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(state.config.roomName || 'High-Stakes Table', 92, 286);

  // Stat cards area
  if (state.players) {
    const [p1, p2] = state.players;
    const boxes = [
      {
        label: p1.name.toUpperCase(),
        value: `${p1.totalScore}`,
        sub: `${p1.roundsCleared} cleared · ${p1.sabotagesSent} sab sent`,
        highlight: state.outcome === 'duel_win',
      },
      {
        label: p2.name.toUpperCase(),
        value: `${p2.totalScore}`,
        sub: `${p2.roundsCleared} cleared · ${p2.sabotagesSent} sab sent`,
        highlight: state.outcome === 'duel_loss',
      },
      {
        label: 'BEST HAND',
        value: state.bestHandPlayed ? `+${state.bestHandPlayed.points}` : '0',
        sub: state.bestHandPlayed ? state.bestHandPlayed.label : '—',
        highlight: false,
      },
    ];
    boxes.forEach((box, idx) => {
      const bx = 92 + idx * 348;
      const by = 326;
      const bw = 320;
      const bh = 132;
      drawRoundedRect(ctx, bx, by, bw, bh, 16);
      ctx.fillStyle = '#0D1526';
      ctx.fill();
      ctx.lineWidth = box.highlight ? 2 : 1;
      ctx.strokeStyle = box.highlight ? '#E6B84C' : '#263756';
      ctx.stroke();

      ctx.fillStyle = '#8FA2C1';
      ctx.font = '600 14px system-ui, -apple-system, sans-serif';
      ctx.fillText(box.label, bx + 24, by + 34);

      ctx.fillStyle = box.highlight ? '#E6B84C' : '#FBF8F1';
      ctx.font = '800 44px system-ui, -apple-system, sans-serif';
      ctx.fillText(box.value, bx + 24, by + 84);

      ctx.fillStyle = '#9FB0CB';
      ctx.font = '500 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(box.sub, bx + 24, by + 112);
    });
  } else {
    const boxes = [
      {
        label: 'ROUND REACHED',
        value: `${state.round}${state.maxRounds ? `/${state.maxRounds}` : ''}`,
        sub: `Best Round ${Math.max(bestStats.bestRound, state.round)}`,
        highlight: state.outcome === 'victory',
      },
      {
        label: 'TOTAL SCORE',
        value: `${state.totalScore}`,
        sub: `All-Time Best ${Math.max(bestStats.bestTotalScore, state.totalScore)}`,
        highlight: true,
      },
      {
        label: 'BEST HAND',
        value: state.bestHandPlayed ? `+${state.bestHandPlayed.points}` : '0',
        sub: state.bestHandPlayed ? state.bestHandPlayed.label : '—',
        highlight: false,
      },
    ];
    boxes.forEach((box, idx) => {
      const bx = 92 + idx * 348;
      const by = 326;
      const bw = 320;
      const bh = 132;
      drawRoundedRect(ctx, bx, by, bw, bh, 16);
      ctx.fillStyle = '#0D1526';
      ctx.fill();
      ctx.lineWidth = box.highlight ? 2 : 1;
      ctx.strokeStyle = box.highlight ? 'rgba(230, 184, 76, 0.7)' : '#263756';
      ctx.stroke();

      ctx.fillStyle = '#8FA2C1';
      ctx.font = '600 14px system-ui, -apple-system, sans-serif';
      ctx.fillText(box.label, bx + 24, by + 34);

      ctx.fillStyle = box.highlight ? '#E6B84C' : '#FBF8F1';
      ctx.font = '800 44px system-ui, -apple-system, sans-serif';
      ctx.fillText(box.value, bx + 24, by + 84);

      ctx.fillStyle = '#9FB0CB';
      ctx.font = '500 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(box.sub, bx + 24, by + 112);
    });
  }

  // Round-by-round footer bar chart
  if (state.roundHistory.length > 0) {
    const maxScore = Math.max(
      ...state.roundHistory.map((r) => Math.max(r.player1Score, r.player2Score ?? 0, r.target)),
      1
    );
    ctx.fillStyle = '#8FA2C1';
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('ROUND HISTORY', 92, 502);

    const slotW = Math.min(82, 720 / Math.max(1, state.roundHistory.length));
    state.roundHistory.slice(-8).forEach((r, idx) => {
      const x = 92 + idx * (slotW + 10);
      const barMaxH = 38;
      const h = Math.max(6, Math.round((r.player1Score / maxScore) * barMaxH));
      drawRoundedRect(ctx, x, 548 - h, Math.max(18, slotW - 14), h, 4);
      ctx.fillStyle = r.cleared ? '#E6B84C' : '#C85A53';
      ctx.fill();
      ctx.fillStyle = '#7D90B0';
      ctx.font = '600 12px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`R${r.round}`, x, 566);
    });
  }

  ctx.fillStyle = '#7D90B0';
  ctx.font = '500 16px system-ui, -apple-system, sans-serif';
  const footerText = `Hands: ${state.handsPlayedTotal}  ·  Jokers Banked: ${state.jokersBankedTotal}`;
  const fw = ctx.measureText(footerText).width;
  ctx.fillText(footerText, width - 92 - fw, 558);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function formatShowdownSummaryText(
  room: ShowdownRoom,
  players: ShowdownPlayer[]
): string {
  const standings = computeFinalStandings(players);
  const winner = standings[0];
  const format =
    typeof room.settings.maxRounds === 'number' && room.settings.maxRounds > 0
      ? `${room.settings.maxRounds}-Round Match`
      : 'Last Standing';

  const lines: string[] = [
    `🏆 SOLATRO SHOWDOWN — ${winner ? `${winner.displayName} Wins!` : 'Match Complete'}`,
    `Room: ${room.code} · ${format} · Round ${room.round}`,
  ];

  standings.forEach((p, idx) => {
    const medal = idx === 0 ? '1.' : idx === 1 ? '2.' : idx === 2 ? '3.' : `${idx + 1}.`;
    const best = p.bestHandLabel ? ` (Best: ${p.bestHandLabel} +${p.bestHandPoints})` : '';
    const status = p.status === 'active' ? 'Alive' : `Out R${p.eliminatedRound ?? room.round}`;
    lines.push(`${medal} ${p.displayName} — ${p.totalScore} pts · ${status}${best}`);
  });

  return lines.join('\n');
}

/**
 * Renders a crisp 1200x630 PNG Showdown podium summary card via 2D Canvas.
 */
export async function renderShowdownSummaryPng(
  room: ShowdownRoom,
  players: ShowdownPlayer[]
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const standings = computeFinalStandings(players);
  const winner = standings[0];
  const width = 1200;
  const height = 630;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Felt navy background gradient
  const bg = ctx.createRadialGradient(width / 2, height * 0.35, 60, width / 2, height / 2, width * 0.72);
  bg.addColorStop(0, '#162440');
  bg.addColorStop(0.6, '#0E1729');
  bg.addColorStop(1, '#080E1B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  drawRoundedRect(ctx, 44, 44, width - 88, height - 88, 24);
  ctx.fillStyle = 'rgba(21, 32, 54, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(230, 184, 76, 0.45)';
  ctx.stroke();

  // Header brand + room code
  ctx.fillStyle = '#E6B84C';
  ctx.font = '700 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('SOLATRO SHOWDOWN', 92, 112);

  ctx.fillStyle = '#9FB0CB';
  ctx.font = '600 18px ui-monospace, SFMono-Regular, monospace';
  const formatText =
    typeof room.settings.maxRounds === 'number' && room.settings.maxRounds > 0
      ? `${room.settings.maxRounds}-ROUND MATCH`
      : 'LAST STANDING';
  const badge = `ROOM ${room.code}  ·  ${formatText}`;
  const bw = ctx.measureText(badge).width;
  ctx.fillText(badge, width - 92 - bw, 112);

  // Winner Headline
  ctx.fillStyle = '#FBF8F1';
  ctx.font = '800 56px system-ui, -apple-system, sans-serif';
  ctx.fillText(winner ? `${winner.displayName} Wins!` : 'Match Complete', 92, 194);

  ctx.fillStyle = '#9FB0CB';
  ctx.font = '500 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Completed in Round ${room.round} · ${standings.length} Players`, 92, 232);

  // Standings rows
  standings.slice(0, 4).forEach((p, idx) => {
    const ry = 268 + idx * 72;
    drawRoundedRect(ctx, 92, ry, width - 184, 58, 12);
    ctx.fillStyle = idx === 0 ? 'rgba(230, 184, 76, 0.14)' : '#0D1526';
    ctx.fill();
    ctx.lineWidth = idx === 0 ? 2 : 1;
    ctx.strokeStyle = idx === 0 ? 'rgba(230, 184, 76, 0.72)' : '#263756';
    ctx.stroke();

    ctx.fillStyle = idx === 0 ? '#E6B84C' : '#9FB0CB';
    ctx.font = '800 22px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`#${idx + 1}`, 116, ry + 37);

    ctx.fillStyle = '#FBF8F1';
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(p.displayName, 174, ry + 37);

    ctx.fillStyle = '#8FA2C1';
    ctx.font = '500 16px system-ui, -apple-system, sans-serif';
    const meta =
      p.bestHandLabel
        ? `Best: ${p.bestHandLabel} (+${p.bestHandPoints})  ·  Sabotages: ${p.sabotagesSentTotal}/${p.sabotagesReceivedTotal}`
        : `Sabotages: ${p.sabotagesSentTotal}/${p.sabotagesReceivedTotal}`;
    ctx.fillText(meta, 430, ry + 36);

    ctx.fillStyle = idx === 0 ? '#E6B84C' : '#DCE4F0';
    ctx.font = '800 26px ui-monospace, SFMono-Regular, monospace';
    const scoreStr = `${p.totalScore}`;
    const sw = ctx.measureText(scoreStr).width;
    ctx.fillText(scoreStr, width - 116 - sw, ry + 38);
  });

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
