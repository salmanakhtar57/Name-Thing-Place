import type { AnswerStatus, ScorecardSummary } from '../types/game';

function formatStatusLabel(status: AnswerStatus): string {
  if (status === 'unique') return 'Unique (+10)';
  if (status === 'shared') return 'Shared (+5)';
  return 'Invalid (0)';
}

export function buildTextSummary(
  roundLetter: string,
  playerNames: [string, string],
  summary: ScorecardSummary
): string {
  const [p1Name, p2Name] = playerNames;
  const header = `Name, Place, Animal, Thing & Tech — Letter ${roundLetter}`;
  const headline =
    summary.winner === 'tie'
      ? `Deadlocked: ${p1Name} (${summary.p1Title.title}) ${summary.p1Total} – ${summary.p2Total} ${p2Name} (${summary.p2Title.title})`
      : `Winner: ${playerNames[summary.winner]} (${summary.p1Total} – ${summary.p2Total}) · ${p1Name}: ${summary.p1Title.title} | ${p2Name}: ${summary.p2Title.title}`;

  const lines = summary.rows.map((row) => {
    const p1Word = row.p1.isBlank ? '—' : row.p1.raw;
    const p2Word = row.p2.isBlank ? '—' : row.p2.raw;
    const brainTag = row.isSameBrain ? ' [Same Brain]' : '';
    return `${row.category.title}${brainTag}: ${p1Name}: ${p1Word} (${formatStatusLabel(row.p1.effectiveStatus)}) | ${p2Name}: ${p2Word} (${formatStatusLabel(row.p2.effectiveStatus)})`;
  });

  if (summary.highlightNote) {
    return [header, headline, summary.highlightNote, '', ...lines].join('\n');
  }
  return [header, headline, '', ...lines].join('\n');
}

export function downloadScorecardPng(
  roundLetter: string,
  playerNames: [string, string],
  summary: ScorecardSummary,
  durationSec = 60,
  isDark = false
): void {
  const palette = isDark
    ? {
        canvas: '#121417',
        surface: '#191C20',
        border: '#292E36',
        divider: '#292E36',
        ink: '#F1F2F4',
        slateInk: '#B2B8C0',
        slateSoft: '#7F8791',
        tileFill: '#1B241F',
        tileBorder: '#2F4036',
        sageText: '#8EB49D',
        stoneText: '#CBB08A',
        stoneBg: '#231F19',
        stoneBorder: '#3D3428',
        clayText: '#D49494',
      }
    : {
        canvas: '#F8F7F4',
        surface: '#FFFFFF',
        border: '#DADCE0',
        divider: '#E6E8EB',
        ink: '#1C1E21',
        slateInk: '#5A626A',
        slateSoft: '#858D95',
        tileFill: '#EEF2EF',
        tileBorder: '#C5D3CA',
        sageText: '#4B6355',
        stoneText: '#8B7355',
        stoneBg: '#F6F3EE',
        stoneBorder: '#DDD3C5',
        clayText: '#8A5A5A',
      };

  const rowHeight = 90;
  const pad = 48;
  const hasHighlight = Boolean(summary.highlightNote);
  const headerHeight = hasHighlight ? 286 : 236;
  const footerHeight = 64;
  const width = 1120;
  const height =
    pad * 2 + headerHeight + summary.rows.length * rowHeight + footerHeight;
  const dpr = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(dpr, dpr);

  // Paper canvas
  ctx.fillStyle = palette.canvas;
  ctx.fillRect(0, 0, width, height);

  // Tight Poster Card Frame
  ctx.fillStyle = palette.surface;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(pad, pad, width - pad * 2, height - pad * 2, 16);
  ctx.fill();
  ctx.stroke();

  const innerLeft = pad + 44;
  const innerRight = width - pad - 44;

  // Top label
  ctx.fillStyle = palette.slateInk;
  ctx.font = '500 15px "DM Sans", system-ui, sans-serif';
  ctx.fillText('Name, Place, Animal, Thing & Tech', innerLeft, pad + 50);

  // Oversized letter stamp
  ctx.fillStyle = palette.tileFill;
  ctx.strokeStyle = palette.tileBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(innerRight - 82, pad + 32, 82, 82, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.ink;
  ctx.font = '800 44px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roundLetter, innerRight - 41, pad + 74);

  // Verdict Headline
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = palette.ink;
  ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
  const headline =
    summary.winner === 'tie'
      ? `Deadlocked at ${summary.p1Total} pts`
      : `${playerNames[summary.winner]} wins ${summary.p1Total}–${summary.p2Total}`;
  ctx.fillText(headline, innerLeft, pad + 96);

  // Duel Strip (Scores + Earned Duel Titles)
  const duelY = pad + 132;
  const colCatWidth = 190;
  const colPlayerWidth = (innerRight - innerLeft - colCatWidth) / 2;
  const p1X = innerLeft + colCatWidth;
  const p2X = p1X + colPlayerWidth;

  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerLeft, duelY);
  ctx.lineTo(innerRight, duelY);
  ctx.stroke();

  // P1 Summary
  ctx.fillStyle = palette.ink;
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${playerNames[0]} · ${summary.p1Total} pts`, p1X, duelY + 34);
  ctx.fillStyle = palette.sageText;
  ctx.font = '600 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `${summary.p1Title.title} — ${summary.p1Title.detail}`,
    p1X,
    duelY + 56,
    colPlayerWidth - 20
  );

  // P2 Summary
  ctx.fillStyle = palette.ink;
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`${playerNames[1]} · ${summary.p2Total} pts`, p2X, duelY + 34);
  ctx.fillStyle = palette.sageText;
  ctx.font = '600 14px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `${summary.p2Title.title} — ${summary.p2Title.detail}`,
    p2X,
    duelY + 56,
    colPlayerWidth - 20
  );

  // Same-Brain / Highlight Band
  let rowStartY = duelY + 86;
  if (summary.highlightNote) {
    const bandY = duelY + 76;
    ctx.fillStyle = palette.stoneBg;
    ctx.strokeStyle = palette.stoneBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(innerLeft, bandY, innerRight - innerLeft, 36, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.stoneText;
    ctx.font = '600 14px "DM Sans", system-ui, sans-serif';
    ctx.fillText(
      summary.highlightNote,
      innerLeft + 14,
      bandY + 23,
      innerRight - innerLeft - 28
    );
    rowStartY = bandY + 52;
  }

  const statusColor = (status: AnswerStatus): string => {
    if (status === 'unique') return palette.sageText;
    if (status === 'shared') return palette.stoneText;
    return palette.clayText;
  };

  summary.rows.forEach((row, idx) => {
    const y = rowStartY + idx * rowHeight;

    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(innerLeft, y);
    ctx.lineTo(innerRight, y);
    ctx.stroke();

    ctx.fillStyle = palette.slateSoft;
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillText(row.category.indexLabel, innerLeft, y + 31);

    ctx.fillStyle = palette.ink;
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(row.category.title, innerLeft, y + 55, colCatWidth - 18);

    if (row.isSameBrain) {
      ctx.fillStyle = palette.stoneText;
      ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
      ctx.fillText('Same Brain', innerLeft, y + 75);
    }

    // P1
    ctx.fillStyle = row.p1.isBlank ? palette.slateSoft : palette.ink;
    ctx.font = '500 19px "DM Sans", system-ui, sans-serif';
    ctx.fillText(
      row.p1.isBlank ? 'No answer' : row.p1.raw,
      p1X,
      y + 38,
      colPlayerWidth - 28
    );

    ctx.fillStyle = statusColor(row.p1.effectiveStatus);
    ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
    ctx.fillText(formatStatusLabel(row.p1.effectiveStatus), p1X, y + 63);

    // P2
    ctx.fillStyle = row.p2.isBlank ? palette.slateSoft : palette.ink;
    ctx.font = '500 19px "DM Sans", system-ui, sans-serif';
    ctx.fillText(
      row.p2.isBlank ? 'No answer' : row.p2.raw,
      p2X,
      y + 38,
      colPlayerWidth - 28
    );

    ctx.fillStyle = statusColor(row.p2.effectiveStatus);
    ctx.font = '500 13px "DM Sans", system-ui, sans-serif';
    ctx.fillText(formatStatusLabel(row.p2.effectiveStatus), p2X, y + 63);
  });

  // Poster Footer Stamp
  ctx.fillStyle = palette.slateSoft;
  ctx.font = '400 13px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `Letter ${roundLetter} · ${durationSec}s · Unique +10 · Shared +5 · Invalid 0`,
    innerLeft,
    height - pad - 24
  );

  const link = document.createElement('a');
  link.download = `npat-tech-letter-${roundLetter.toLowerCase()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
