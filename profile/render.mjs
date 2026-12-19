import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const cardsDir = path.join(__dirname, 'cards');
await fs.mkdir(cardsDir, { recursive: true });

const config = JSON.parse(await fs.readFile(path.join(__dirname, 'config.json'), 'utf8'));

let ghData;
try {
  ghData = JSON.parse(await fs.readFile(path.join(__dirname, 'data', 'github.json'), 'utf8'));
} catch {
  ghData = buildSampleData();
}

function buildSampleData() {
  const weeks = [];
  let seed = 42;
  const rand = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let w = 0; w < 52; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const r = rand();
      const count = r < 0.35 ? 0 : r < 0.65 ? 2 : r < 0.85 ? 5 : r < 0.95 ? 9 : 14;
      contributionDays.push({
        date: `2026-W${String(w + 1).padStart(2, '0')}-${d + 1}`,
        contributionCount: count
      });
    }
    weeks.push({ contributionDays });
  }
  return {
    isSample: true,
    stats: { commits: 340, prs: 28, issues: 14, stars: 19, repos: 16, followers: 24 },
    languages: [
      { name: 'Python', color: '#3572A5', size: 46000 },
      { name: 'JavaScript', color: '#f1e05a', size: 22000 },
      { name: 'C#', color: '#178600', size: 16000 },
      { name: 'CSS', color: '#563d7c', size: 9000 },
      { name: 'HTML', color: '#e34c26', size: 7000 }
    ],
    streak: {
      total: 412,
      current: 6,
      currentRange: '2026-12-14 → 2026-12-19',
      longest: 21,
      longestRange: '2026-08-03 → 2026-08-23',
      weeks
    }
  };
}

const FONT_5X7 = {
  S: ['01111','10000','10000','01110','00001','00001','11110'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
  P: ['11110','10001','10001','11110','10000','10000','10000'],
  I: ['11111','00100','00100','00100','00100','00100','11111'],
  D: ['11110','10001','10001','10001','10001','10001','11110'],
  H: ['10001','10001','10001','11111','10001','10001','10001'],
  A: ['01110','10001','10001','11111','10001','10001','10001'],
  N: ['10001','11001','10101','10011','10001','10001','10001'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000']
};

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function getIconPath(slug) {
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1).toLowerCase();
  const icon = simpleIcons[key];
  if (icon && icon.path) return icon.path;
  return 'M4 4h16v16H4V4zm3 4v8h2v-3h2v3h2V8h-2v3H9V8H7zm8 0v8h2V8h-2z';
}

async function computeAvatarGrid() {
  const avatarPath = path.join(__dirname, 'avatar.png');
  try {
    await fs.access(avatarPath);
  } catch {
    const grid = Array.from({ length: 40 }, (_, r) =>
      Array.from({ length: 40 }, (_, c) => {
        const dx = (c - 20) / 11;
        const dy = (r - 19) / 14;
        const dist = dx * dx + dy * dy;
        if (dist > 1) return 0;
        return Math.min(6, Math.max(1, Math.round((1 - dist) * 6)));
      })
    );
    return grid;
  }

  const img = sharp(avatarPath);
  const meta = await img.metadata();
  const size = Math.min(meta.width, meta.height);
  const cropSize = Math.round(size * 0.72);
  const left = Math.max(0, Math.round((meta.width - cropSize) / 2));
  const top = Math.max(0, Math.round((meta.height - cropSize) * 0.25));

  const { data } = await img
    .extract({ left, top, width: cropSize, height: cropSize })
    .resize(40, 40, { fit: 'cover' })
    .grayscale()
    .normalize()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const grid = [];
  for (let r = 0; r < 40; r++) {
    const row = [];
    for (let c = 0; c < 40; c++) {
      const val = data[r * 40 + c];
      const dx = (c - 20) / 16;
      const dy = (r - 20) / 18;
      if (dx * dx + dy * dy > 1.18 && val < 85) {
        row.push(0);
      } else {
        const lifted = Math.pow(val / 255, 0.72);
        const shade = Math.min(6, Math.max(1, Math.round(lifted * 6)));
        row.push(shade);
      }
    }
    grid.push(row);
  }
  return grid;
}

const avatarGrid = await computeAvatarGrid();

function svgShell({ width, height, mode, title, body, extraCss = '', sample = false }) {
  const t = config.theme[mode];
  const sampleBadge = sample
    ? `<g transform="translate(${width - 118}, 14)">
         <rect width="102" height="22" rx="4" fill="${t.squares[1]}" stroke="${t.border}"/>
         <text x="51" y="15" text-anchor="middle" font-size="11" fill="${t.subtext}">Sample data</text>
       </g>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">
  <style>
    text { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    @keyframes sqPop {
      0% { opacity: 0.12; transform: scale(0.6); }
      10% { opacity: 1; transform: scale(1); }
      86% { opacity: 1; transform: scale(1); }
      94% { opacity: 0.12; transform: scale(0.6); }
      100% { opacity: 0.12; transform: scale(0.6); }
    }
    @keyframes fadePop {
      0% { opacity: 0; }
      10% { opacity: 1; }
      86% { opacity: 1; }
      94% { opacity: 0; }
      100% { opacity: 0; }
    }
    .sq { transform-box: fill-box; transform-origin: center; animation: sqPop 12s infinite ease-in-out; }
    .tile { animation: fadePop 12s infinite ease-in-out; }
    @media (prefers-reduced-motion: reduce) {
      .sq, .tile, .anim { animation: none !important; opacity: 1 !important; transform: none !important; stroke-dashoffset: 0 !important; }
    }
    ${extraCss}
  </style>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="14" fill="${t.bg}" stroke="${t.border}" stroke-width="2"/>
  ${sampleBadge}
  ${body}
</svg>`;
}

function renderHeader(mode) {
  const t = config.theme[mode];
  const shades = t.avatarShades;
  let rects = '';
  const startX = 44, startY = 30, cell = 9, gap = 7.4;
  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const idx = avatarGrid[r][c];
      const fill = shades[idx];
      const delay = ((r + c) * 0.018).toFixed(2);
      rects += `<rect class="sq" style="animation-delay:${delay}s" x="${(startX + c * cell).toFixed(1)}" y="${(startY + r * cell).toFixed(1)}" width="${gap}" height="${gap}" rx="1.8" fill="${fill}"/>`;
    }
  }

  const letters = config.name.toUpperCase().slice(0, 8).split('');
  const cols = Math.max(46, letters.length * 6 + 2);
  const rows = 11;
  const gX = 445, gY = 75, gStep = 17, gSize = 14;

  const activeSet = new Set();
  letters.forEach((ch, li) => {
    const glyph = FONT_5X7[ch] || FONT_5X7[' '];
    const colOffset = 2 + li * 6;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === '1') {
          activeSet.add(`${r + 2},${colOffset + c}`);
        }
      }
    }
  });

  let nameGrid = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isLetter = activeSet.has(`${r},${c}`);
      const randShade = t.squares[(r * 7 + c * 3) % 2];
      const fill = isLetter ? t.squares[4] : randShade;
      const delay = (c * 0.028 + r * 0.01).toFixed(2);
      nameGrid += `<rect class="sq" style="animation-delay:${delay}s" x="${gX + c * gStep}" y="${gY + r * gStep}" width="${gSize}" height="${gSize}" rx="3" fill="${fill}"/>`;
    }
  }

  const body = `
    ${rects}
    ${nameGrid}
    <text x="445" y="305" font-size="22" font-weight="700" fill="${t.text}">${esc(config.role)}</text>
    <text x="445" y="340" font-size="16" fill="${t.subtext}">📍 ${esc(config.location)}  ·  @${esc(config.username)}</text>
  `;
  return svgShell({ width: 1280, height: 420, mode, title: `${config.name} Header`, body });
}

function renderAbout(mode) {
  const t = config.theme[mode];
  let items = '';
  config.about.forEach((item, idx) => {
    const y = 92 + idx * 54;
    const hash = crypto.createHash('sha1').update(item.message).digest('hex').slice(0, 7);
    const delay = (idx * 0.35).toFixed(2);
    const headBadge = idx === 0
      ? `<text x="205" y="${y}" font-size="14" font-weight="700" fill="${t.squares[3]}">(HEAD -&gt; main)</text>`
      : '';
    const msgX = idx === 0 ? 345 : 205;
    items += `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="52" y="${y - 13}" width="16" height="16" rx="4" fill="${idx === 0 ? t.squares[4] : t.squares[3]}"/>
        <text x="86" y="${y}" font-size="14" font-weight="700" fill="${t.squares[3]}">* ${hash}</text>
        ${headBadge}
        <text x="${msgX}" y="${y}" font-size="15" fill="${t.text}">${esc(item.message)}</text>
        <text x="1235" y="${y}" text-anchor="end" font-size="13" fill="${t.subtext}">${esc(item.date)}</text>
      </g>`;
  });

  const body = `
    <text x="44" y="46" font-size="16" font-weight="700" fill="${t.subtext}">$ git log --graph --oneline</text>
    <line x1="60" y1="88" x2="60" y2="255" stroke="${t.squares[2]}" stroke-width="3" stroke-dasharray="180" class="anim" style="animation: drawLine 12s infinite ease-in-out"/>
    ${items}
  `;
  const extraCss = `
    @keyframes drawLine {
      0% { stroke-dashoffset: 180; }
      18% { stroke-dashoffset: 0; }
      88% { stroke-dashoffset: 0; }
      96% { stroke-dashoffset: 180; }
      100% { stroke-dashoffset: 180; }
    }`;
  return svgShell({ width: 1280, height: 300, mode, title: 'About git log', body, extraCss });
}

function renderStack(mode) {
  const t = config.theme[mode];
  let tiles = '';
  config.stack.slice(0, 16).forEach((tool, idx) => {
    const col = idx % 8;
    const row = Math.floor(idx / 8);
    const x = 44 + col * 150;
    const y = 72 + row * 124;
    const delay = (idx * 0.08).toFixed(2);
    const d = getIconPath(tool.slug);
    tiles += `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="${x}" y="${y}" width="136" height="108" rx="10" fill="${t.squares[0]}" stroke="${t.border}"/>
        <svg x="${x + 52}" y="${y + 20}" width="32" height="32" viewBox="0 0 24 24">
          <path d="${d}" fill="${t.squares[4]}"/>
        </svg>
        <text x="${x + 68}" y="${y + 86}" text-anchor="middle" font-size="13" font-weight="600" fill="${t.text}">${esc(tool.name)}</text>
      </g>`;
  });
  const body = `
    <text x="44" y="46" font-size="16" font-weight="700" fill="${t.subtext}">TECH STACK // 16 BLOCKS</text>
    ${tiles}
  `;
  return svgShell({ width: 1280, height: 330, mode, title: 'Tech Stack', body });
}

function renderStats(mode) {
  const t = config.theme[mode];
  const s = ghData.stats;
  const metrics = [
    { label: 'Commits', val: s.commits },
    { label: 'PRs', val: s.prs },
    { label: 'Issues', val: s.issues },
    { label: 'Stars', val: s.stars },
    { label: 'Repos', val: s.repos }
  ];
  const maxBlocks = 10;
  let colsSvg = '';
  metrics.forEach((m, idx) => {
    const cx = 85 + idx * 112;
    const blocks = Math.max(1, Math.min(maxBlocks, Math.round(Math.log10(m.val + 1) * 3.6)));
    for (let b = 0; b < blocks; b++) {
      const by = 248 - b * 18;
      const shade = t.squares[Math.min(4, 1 + Math.floor((b / maxBlocks) * 4))];
      const delay = (idx * 0.14 + b * 0.06).toFixed(2);
      colsSvg += `<rect class="sq" style="animation-delay:${delay}s" x="${cx - 24}" y="${by}" width="48" height="14" rx="3" fill="${shade}"/>`;
    }
    const topY = 248 - blocks * 18 - 8;
    colsSvg += `
      <text x="${cx}" y="${topY}" text-anchor="middle" font-size="15" font-weight="700" fill="${t.text}">${m.val}</text>
      <text x="${cx}" y="284" text-anchor="middle" font-size="13" fill="${t.subtext}">${m.label}</text>
    `;
  });
  const body = `
    <text x="32" y="42" font-size="16" font-weight="700" fill="${t.subtext}">GITHUB STATS (LOG SCALE)</text>
    ${colsSvg}
  `;
  return svgShell({ width: 630, height: 310, mode, title: 'GitHub Stats', body, sample: ghData.isSample });
}

function renderLanguages(mode) {
  const t = config.theme[mode];
  const totalSize = ghData.languages.reduce((a, b) => a + b.size, 0) || 1;
  const topLangs = ghData.languages.slice(0, 5);
  const palette = [t.squares[4], t.squares[3], t.squares[2], '#0EA5E9', '#6366F1'];

  let allocated = 0;
  const items = topLangs.map((l, i) => {
    const pct = i === topLangs.length - 1
      ? Math.max(1, 100 - allocated)
      : Math.max(1, Math.round((l.size / totalSize) * 100));
    allocated += pct;
    return { name: l.name, pct, color: palette[i % palette.length] };
  });

  const cells = [];
  items.forEach(item => {
    for (let k = 0; k < item.pct && cells.length < 100; k++) cells.push(item.color);
  });
  while (cells.length < 100) cells.push(t.squares[0]);

  let grid = '';
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const delay = (i * 0.015).toFixed(2);
    grid += `<rect class="sq" style="animation-delay:${delay}s" x="${36 + c * 21}" y="${68 + r * 21}" width="17" height="17" rx="3" fill="${cells[i]}"/>`;
  }

  let legend = '';
  items.forEach((it, i) => {
    const ly = 86 + i * 38;
    legend += `
      <rect x="275" y="${ly - 12}" width="14" height="14" rx="3" fill="${it.color}"/>
      <text x="298" y="${ly}" font-size="14" font-weight="600" fill="${t.text}">${esc(it.name)}</text>
      <text x="590" y="${ly}" text-anchor="end" font-size="14" fill="${t.subtext}">${it.pct}%</text>
    `;
  });

  const body = `
    <text x="32" y="42" font-size="16" font-weight="700" fill="${t.subtext}">LANGUAGES // 100 SQUARES = 100%</text>
    ${grid}
    ${legend}
  `;
  return svgShell({ width: 630, height: 310, mode, title: 'Languages Breakdown', body, sample: ghData.isSample });
}

function renderStreak(mode) {
  const t = config.theme[mode];
  const st = ghData.streak;
  const weeks = st.weeks.slice(-52);
  let cells = '';
  weeks.forEach((w, wi) => {
    w.contributionDays.forEach((d, di) => {
      const c = d.contributionCount;
      const lvl = c === 0 ? 0 : c <= 2 ? 1 : c <= 5 ? 2 : c <= 9 ? 3 : 4;
      const delay = (wi * 0.025 + di * 0.01).toFixed(2);
      cells += `<rect class="sq" style="animation-delay:${delay}s" x="${42 + wi * 16.5}" y="${74 + di * 18}" width="13.5" height="13.5" rx="2.5" fill="${t.squares[lvl]}"/>`;
    });
  });

  const body = `
    <text x="42" y="44" font-size="16" font-weight="700" fill="${t.subtext}">CONTRIBUTION GRAPH &amp; STREAK</text>
    ${cells}
    <line x1="925" y1="64" x2="925" y2="205" stroke="${t.border}" stroke-width="2"/>
    <text x="955" y="88" font-size="13" fill="${t.subtext}">TOTAL CONTRIBUTIONS</text>
    <text x="955" y="114" font-size="24" font-weight="700" fill="${t.squares[4]}">${st.total}</text>
    <text x="955" y="148" font-size="13" fill="${t.subtext}">LONGEST STREAK (${esc(st.longestRange)})</text>
    <text x="955" y="174" font-size="22" font-weight="700" fill="${t.text}">${st.longest} days</text>
    <text x="955" y="204" font-size="13" fill="${t.subtext}">Current streak: ${st.current} days</text>
  `;
  return svgShell({ width: 1280, height: 235, mode, title: 'Contribution Streak', body, sample: ghData.isSample });
}

function renderProjectsHeading(mode) {
  const t = config.theme[mode];
  const body = `
    <rect x="32" y="22" width="16" height="16" rx="3" fill="${t.squares[4]}"/>
    <text x="60" y="36" font-size="17" font-weight="700" fill="${t.text}">FEATURED PROJECTS // PINNED REPOSITORIES</text>
  `;
  return svgShell({ width: 1280, height: 60, mode, title: 'Featured Projects Heading', body });
}

function renderProjectCard(mode, proj, idx) {
  const t = config.theme[mode];
  let tagsSvg = '';
  let tx = 32;
  proj.tags.forEach((tag, ti) => {
    const w = tag.length * 8.5 + 20;
    const delay = (idx * 0.15 + ti * 0.1).toFixed(2);
    tagsSvg += `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="${tx}" y="138" width="${w}" height="24" rx="5" fill="${t.squares[1]}"/>
        <text x="${tx + w / 2}" y="154" text-anchor="middle" font-size="12" font-weight="600" fill="${t.text}">${esc(tag)}</text>
      </g>`;
    tx += w + 10;
  });

  const body = `
    <rect x="32" y="28" width="14" height="14" rx="3" fill="${t.squares[3]}"/>
    <text x="56" y="41" font-size="18" font-weight="700" fill="${t.squares[4]}">${esc(proj.name)}</text>
    <text x="32" y="78" font-size="14" fill="${t.text}">${esc(proj.description.slice(0, 68))}</text>
    <text x="32" y="100" font-size="14" fill="${t.text}">${esc(proj.description.slice(68))}</text>
    <circle cx="545" cy="36" r="6" fill="${proj.languageColor}"/>
    <text x="558" y="41" font-size="13" fill="${t.subtext}">${esc(proj.language)}</text>
    ${tagsSvg}
  `;
  return svgShell({ width: 630, height: 185, mode, title: proj.name, body });
}

function renderLinkCard(mode, link, idx) {
  const t = config.theme[mode];
  const d = getIconPath(link.slug);
  const delay = (idx * 0.12).toFixed(2);
  const body = `
    <svg class="tile" style="animation-delay:${delay}s" x="36" y="22" width="24" height="24" viewBox="0 0 24 24">
      <path d="${d}" fill="${t.squares[4]}"/>
    </svg>
    <text x="82" y="41" font-size="17" font-weight="700" fill="${t.text}">${esc(link.label)}</text>
  `;
  return svgShell({ width: 295, height: 68, mode, title: link.label, body });
}

function renderFooter(mode) {
  const t = config.theme[mode];
  let bar = '';
  for (let i = 0; i < 36; i++) {
    const delay = (i * 0.045).toFixed(2);
    const shade = t.squares[Math.min(4, 1 + Math.floor(i / 9))];
    bar += `<rect class="sq" style="animation-delay:${delay}s" x="${310 + i * 16}" y="30" width="12" height="18" rx="3" fill="${shade}"/>`;
  }
  const body = `
    <text x="42" y="44" font-size="15" font-weight="700" fill="${t.text}">$ git push origin main</text>
    ${bar}
    <text x="1238" y="44" text-anchor="end" font-size="15" font-weight="700" fill="${t.squares[4]}">Everything up-to-date · ${esc(config.footerNote)}</text>
  `;
  return svgShell({ width: 1280, height: 78, mode, title: 'Footer git push', body });
}

for (const mode of ['light', 'dark']) {
  await fs.writeFile(path.join(cardsDir, `header-${mode}.svg`), renderHeader(mode));
  await fs.writeFile(path.join(cardsDir, `about-${mode}.svg`), renderAbout(mode));
  await fs.writeFile(path.join(cardsDir, `stack-${mode}.svg`), renderStack(mode));
  await fs.writeFile(path.join(cardsDir, `stats-${mode}.svg`), renderStats(mode));
  await fs.writeFile(path.join(cardsDir, `languages-${mode}.svg`), renderLanguages(mode));
  await fs.writeFile(path.join(cardsDir, `streak-${mode}.svg`), renderStreak(mode));
  await fs.writeFile(path.join(cardsDir, `projects-heading-${mode}.svg`), renderProjectsHeading(mode));
  for (let i = 0; i < 4; i++) {
    await fs.writeFile(path.join(cardsDir, `project-${i + 1}-${mode}.svg`), renderProjectCard(mode, config.projects[i], i));
  }
  for (let i = 0; i < 4; i++) {
    await fs.writeFile(path.join(cardsDir, `link-${i + 1}-${mode}.svg`), renderLinkCard(mode, config.links[i], i));
  }
  await fs.writeFile(path.join(cardsDir, `footer-${mode}.svg`), renderFooter(mode));
}

const pic = (name, alt, width = '100%') => `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg">
  <img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${width}">
</picture>`;

const readme = `<div align="center">

${pic('header', `${config.name} - ${config.role}`)}

<br/>

${pic('about', 'Git log timeline')}

<br/>

${pic('stack', 'Tech Stack')}

<br/>

${pic('stats', 'GitHub Stats', '49%')}
${pic('languages', 'Languages Breakdown', '49%')}

<br/>

${pic('streak', 'Contribution Streak')}

<br/>

${pic('projects-heading', 'Featured Projects')}

<a href="${config.projects[0].url}">${pic('project-1', config.projects[0].name, '49%')}</a>
<a href="${config.projects[1].url}">${pic('project-2', config.projects[1].name, '49%')}</a>

<a href="${config.projects[2].url}">${pic('project-3', config.projects[2].name, '49%')}</a>
<a href="${config.projects[3].url}">${pic('project-4', config.projects[3].name, '49%')}</a>

<br/>

<a href="${config.links[0].url}">${pic('link-1', config.links[0].label, '23%')}</a>
<a href="${config.links[1].url}">${pic('link-2', config.links[1].label, '23%')}</a>
<a href="${config.links[2].url}">${pic('link-3', config.links[2].label, '23%')}</a>
<a href="${config.links[3].url}">${pic('link-4', config.links[3].label, '23%')}</a>

<br/>

${pic('footer', 'Everything up-to-date')}

</div>
`;

await fs.writeFile(path.join(rootDir, 'README.md'), readme);
console.log('Rendered all light/dark SVGs into profile/cards/ and updated README.md');

if (process.argv.includes('--preview')) {
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>GitHub README Preview</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #1e293b; color: #f8fafc; }
  .wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  .col { padding: 20px; border-radius: 12px; }
  .light { background: #ffffff; color: #0f172a; }
  .dark { background: #0d1117; color: #e6edf3; }
  .readme { max-width: 896px; margin: 0 auto; text-align: center; }
  img { margin-bottom: 8px; }
</style></head><body>
<div class="wrap">
  <div class="col light"><h2>Light Mode</h2><div class="readme">
    <img src="/profile/cards/header-light.svg" width="100%">
    <img src="/profile/cards/about-light.svg" width="100%">
    <img src="/profile/cards/stack-light.svg" width="100%">
    <img src="/profile/cards/stats-light.svg" width="49%">
    <img src="/profile/cards/languages-light.svg" width="49%">
    <img src="/profile/cards/streak-light.svg" width="100%">
    <img src="/profile/cards/projects-heading-light.svg" width="100%">
    <img src="/profile/cards/project-1-light.svg" width="49%">
    <img src="/profile/cards/project-2-light.svg" width="49%">
    <img src="/profile/cards/project-3-light.svg" width="49%">
    <img src="/profile/cards/project-4-light.svg" width="49%">
    <img src="/profile/cards/link-1-light.svg" width="23%">
    <img src="/profile/cards/link-2-light.svg" width="23%">
    <img src="/profile/cards/link-3-light.svg" width="23%">
    <img src="/profile/cards/link-4-light.svg" width="23%">
    <img src="/profile/cards/footer-light.svg" width="100%">
  </div></div>
  <div class="col dark"><h2>Dark Mode</h2><div class="readme">
    <img src="/profile/cards/header-dark.svg" width="100%">
    <img src="/profile/cards/about-dark.svg" width="100%">
    <img src="/profile/cards/stack-dark.svg" width="100%">
    <img src="/profile/cards/stats-dark.svg" width="49%">
    <img src="/profile/cards/languages-dark.svg" width="49%">
    <img src="/profile/cards/streak-dark.svg" width="100%">
    <img src="/profile/cards/projects-heading-dark.svg" width="100%">
    <img src="/profile/cards/project-1-dark.svg" width="49%">
    <img src="/profile/cards/project-2-dark.svg" width="49%">
    <img src="/profile/cards/project-3-dark.svg" width="49%">
    <img src="/profile/cards/project-4-dark.svg" width="49%">
    <img src="/profile/cards/link-1-dark.svg" width="23%">
    <img src="/profile/cards/link-2-dark.svg" width="23%">
    <img src="/profile/cards/link-3-dark.svg" width="23%">
    <img src="/profile/cards/link-4-dark.svg" width="23%">
    <img src="/profile/cards/footer-dark.svg" width="100%">
  </div></div>
</div></body></html>`;

  const server = http.createServer(async (req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    const filePath = path.join(rootDir, req.url);
    try {
      const data = await fs.readFile(filePath);
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  server.listen(4173, () => console.log('Preview ready at http://localhost:4173'));
}