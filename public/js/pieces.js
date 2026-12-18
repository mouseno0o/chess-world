/*
 * Chess World — original SVG piece artwork and unlockable skins.
 * Each skin restyles the same silhouettes with its own gradients, outlines
 * and effects. Skins unlock at peak-rating milestones (see `unlock`).
 */
(function (root) {
  'use strict';

  // Silhouettes in a 100x100 box. Each layer: [tag, attrs, role]
  // role: 'body' (filled with gradient) or 'detail' (accent strokes)
  const BASE_S = '<path d="M24 89 Q24 77 35 76 H65 Q76 77 76 89 Z"/>';
  const BASE_L = '<path d="M20 89 Q20 76 32 75 H68 Q80 76 80 89 Z"/>';
  const SHAPES = {
    p: '<path d="M36 78 C37 67 41 60 44 54 H56 C59 60 63 67 64 78 Z"/>' + BASE_S +
      '<ellipse cx="50" cy="54" rx="12.5" ry="4.2"/><circle cx="50" cy="38.5" r="12.5"/>',
    r: '<path d="M33 77 L35.5 41 H64.5 L67 77 Z"/>' +
      '<path d="M28 41 V21 H37 V28 H45.5 V21 H54.5 V28 H63 V21 H72 V41 Z"/>' +
      '<rect x="30" y="39" width="40" height="7" rx="2"/>' +
      '<rect x="28" y="70" width="44" height="7" rx="2"/>' + BASE_L,
    n: '<path d="M68 77 C70 62 72 46 66 33 C61 22 52 16 43 16.5 L39 8 L34.5 18.5 C27 23 21 33 16.5 44 C14.5 49 17 53.5 22 54 C28 54.5 31.5 50.5 36.5 50 C40.5 49.5 43.5 47 46 44 C44.5 55 37 64 34 77 Z"/>' + BASE_L,
    b: '<path d="M36 77 C30 66 33 55 40 47 H60 C67 55 70 66 64 77 Z"/>' +
      '<path d="M50 15.5 C40 23 33.5 33 37.5 42.5 C40 48.5 60 48.5 62.5 42.5 C66.5 33 60 23 50 15.5 Z"/>' +
      '<ellipse cx="50" cy="47.5" rx="13.5" ry="4.2"/><circle cx="50" cy="12.5" r="4.6"/>' + BASE_S,
    q: '<path d="M34 77 C36 65 39.5 56 40 48 H60 C60.5 56 64 65 66 77 Z"/>' +
      '<path d="M34 49 L25 24 L34 37 L37.5 17.5 L44 34 L50 13.5 L56 34 L62.5 17.5 L66 37 L75 24 L66 49 Z"/>' +
      '<ellipse cx="50" cy="49" rx="17" ry="4.6"/>' +
      '<circle cx="25" cy="23" r="4"/><circle cx="37.5" cy="16.5" r="4"/><circle cx="50" cy="12.5" r="4"/><circle cx="62.5" cy="16.5" r="4"/><circle cx="75" cy="23" r="4"/>' + BASE_L,
    k: '<path d="M34 77 C36 65 39.5 56 40 48 H60 C60.5 56 64 65 66 77 Z"/>' +
      '<path d="M46.5 5 H53.5 V11 H59.5 V18 H53.5 V27 H46.5 V18 H40.5 V11 H46.5 Z"/>' +
      '<path d="M29 32 C28 22.5 39 20.5 44 27 L50 34.5 L56 27 C61 20.5 72 22.5 71 32 C70.5 40 65 44 64 49 H36 C35 44 29.5 40 29 32 Z"/>' +
      '<ellipse cx="50" cy="49" rx="17" ry="4.6"/>' + BASE_L,
  };
  // Accent lines drawn on top (in the skin's detail colour).
  const DETAILS = {
    p: '',
    r: '<path d="M38 55 H62" />',
    n: '<circle cx="35" cy="29" r="2.8" class="eye"/><path d="M58 24 C65 33 66 50 63 64" /><path d="M21.5 47.5 L25 46.5" />',
    b: '<path d="M54.5 25 L45.5 35.5" /><path d="M43 63 H57" />',
    q: '<path d="M42 63 H58" />',
    k: '<path d="M50 34.5 V45" /><path d="M42 63 H58" />',
  };

  // Geometric, faceted family (art-deco / low-poly).
  const GEO_BASE = '<path d="M21 90 L25 79 H75 L79 90 Z"/>';
  const GEO = {
    p: '<path d="M37 79 L43 55 H57 L63 79 Z"/><path d="M50 24 L62 31 V45 L50 52 L38 45 V31 Z"/>' + GEO_BASE,
    r: '<path d="M31 79 L34 44 H66 L69 79 Z"/><path d="M27 45 V20 H37 V29 H45 V20 H55 V29 H63 V20 H73 V45 Z"/>' + GEO_BASE,
    n: '<path d="M33 79 L39 58 L27 54 L20 44 L33 26 L38 10 L46 19 L61 23 L72 38 L71 79 Z"/>' + GEO_BASE,
    b: '<path d="M37 79 L42 55 H58 L63 79 Z"/><path d="M50 12 L66 38 L58 56 H42 L34 38 Z"/><path d="M50 3 L55 10 L50 15 L45 10 Z"/>' + GEO_BASE,
    q: '<path d="M36 79 L40 52 H60 L64 79 Z"/><path d="M29 53 L22 18 L37 34 L50 9 L63 34 L78 18 L71 53 Z"/>' + GEO_BASE,
    k: '<path d="M36 79 L40 52 H60 L64 79 Z"/><path d="M31 53 L26 30 H74 L69 53 Z"/><path d="M46 4 H54 V12 H62 V20 H54 V29 H46 V20 H38 V12 H46 Z"/>' + GEO_BASE,
  };
  const GEO_DETAILS = {
    p: '<path d="M50 24 V52 M38 31 L62 45" />',
    r: '<path d="M34 56 H66" /><path d="M50 45 V79" />',
    n: '<circle cx="38" cy="30" r="2.6" class="eye"/><path d="M38 10 L46 40 L71 50" />',
    b: '<path d="M54 26 L44 40" /><path d="M50 12 V56" />',
    q: '<path d="M50 9 L50 53 M37 34 L44 53 M63 34 L56 53" />',
    k: '<path d="M31 41 H69" /><path d="M50 30 V53" />',
  };
  // Rounded, chunky "toy" family.
  const ROUND_BASE = '<rect x="21" y="78" width="58" height="13" rx="6.5"/>';
  const ROUND = {
    p: '<path d="M33 80 C33 63 40 55 50 55 C60 55 67 63 67 80 Z"/><circle cx="50" cy="39" r="15.5"/>' + ROUND_BASE,
    r: '<rect x="31" y="36" width="38" height="45" rx="9"/><rect x="26" y="19" width="48" height="22" rx="7"/>' + ROUND_BASE,
    n: '<path d="M30 80 C29 63 34 54 41 47 C31 48 21 44 22 35 C23 24 35 15 50 15 C66 15 74 29 74 45 C74 59 69 69 71 80 Z"/><circle cx="57" cy="13" r="6.5"/>' + ROUND_BASE,
    b: '<path d="M35 80 C35 63 41 56 50 56 C59 56 65 63 65 80 Z"/><ellipse cx="50" cy="38" rx="15.5" ry="19.5"/><circle cx="50" cy="13" r="6"/>' + ROUND_BASE,
    q: '<path d="M33 80 C33 63 40 55 50 55 C60 55 67 63 67 80 Z"/><circle cx="50" cy="40" r="17"/><circle cx="33" cy="22" r="6.5"/><circle cx="50" cy="15" r="7"/><circle cx="67" cy="22" r="6.5"/>' + ROUND_BASE,
    k: '<path d="M33 80 C33 63 40 55 50 55 C60 55 67 63 67 80 Z"/><rect x="31" y="26" width="38" height="32" rx="12"/><rect x="45.5" y="4" width="9" height="24" rx="3.5"/><rect x="39" y="10" width="22" height="9" rx="3.5"/>' + ROUND_BASE,
  };
  const ROUND_DETAILS = {
    p: '', r: '<path d="M38 52 H62" />', b: '<path d="M55 30 L46 40" />', q: '<path d="M42 66 H58" />', k: '<path d="M42 66 H58" />',
    n: '<circle cx="38" cy="30" r="3.4" class="eye"/><path d="M28 39 Q31 41 33 39" />',
  };
  // 8-bit pixel family: 12 x 12 grids ('#' body, 'o' detail colour).
  const PIX = {
    p: ['............', '............', '.....##.....', '....####....', '....####....', '.....##.....', '....####....', '.....##.....', '.....##.....', '....####....', '...######...', '..########..'],
    r: ['............', '..##.##.##..', '..########..', '...######...', '....####....', '....#o##....', '....####....', '....####....', '....####....', '...######...', '..########..', '..########..'],
    n: ['............', '....##......', '...#####....', '..#######...', '.###o####...', '.#########..', '..##..####..', '......####..', '.....#####..', '....######..', '...#######..', '..########..'],
    b: ['.....##.....', '....####....', '...###o##...', '...##o###...', '...######...', '....####....', '.....##.....', '....####....', '.....##.....', '....####....', '...######...', '..########..'],
    q: ['.#...##...#.', '.##.####.##.', '.##########.', '..########..', '...######...', '....####....', '.....##.....', '....####....', '.....##.....', '....####....', '...######...', '..########..'],
    k: ['.....##.....', '....####....', '.....##.....', '..########..', '.####o#####.', '.##########.', '..########..', '...######...', '....####....', '....####....', '...######...', '..########..'],
  };
  function pixPath(rows, ch) {
    let d = '';
    rows.forEach((row, y) => {
      for (let x = 0; x < 12;) {
        if (ch.includes(row[x])) { let e = x; while (e < 12 && ch.includes(row[e])) e++; d += `M${11 + x * 6.5} ${12 + y * 6.5}h${(e - x) * 6.5}v6.5h-${(e - x) * 6.5}z`; x = e; } else x++;
      }
    });
    return d;
  }
  const PIXEL = {}, PIXEL_DETAILS = {};
  for (const t in PIX) { PIXEL[t] = `<path d="${pixPath(PIX[t], '#o')}"/>`; PIXEL_DETAILS[t] = `<path d="${pixPath(PIX[t], 'o')}" class="px"/>`; }
  const FAMILIES = {
    classic: { shapes: SHAPES, details: DETAILS },
    geo: { shapes: GEO, details: GEO_DETAILS },
    round: { shapes: ROUND, details: ROUND_DETAILS },
    pixel: { shapes: PIXEL, details: PIXEL_DETAILS },
  };

  /*
   * Skins. light/dark: [gradTop, gradBottom, outline, detail]
   * shape: 'classic' | 'geo' | 'round' | 'pixel' (the silhouette family)
   * style: 'outline' (hollow line art) | 'glass' | 'metal' | 'cartoon' | 'sketch' | 'stone' (how it is painted)
   * achievement: unlocked by an achievement (see ACHIEVEMENTS) instead of rating or puzzles.
   * unlock: peak rating needed (0 = free). glow: optional drop-shadow colour per side.
   */
  const SKINS = [
    { id: 'classic', name: 'Classic', unlock: 0, light: ['#ffffff', '#dcdcdc', '#262626', '#262626'], dark: ['#555555', '#141414', '#000000', '#e6e6e6'], desc: 'Timeless tournament pieces.' },
    { id: 'parchment', shape: 'classic', style: 'sketch', name: 'Parchment', unlock: 0, light: ['#fbf3e0', '#eadbb5', '#4a3b22', '#4a3b22'], dark: ['#3d3a36', '#24221f', '#0d0c0b', '#d8ccb0'], flat: true, desc: 'Soft, flat and easy on the eyes.' },
    { id: 'bubblegum', shape: 'round', style: 'cartoon', name: 'Bubblegum', unlock: 200, light: ['#fff5fb', '#ffc6e4', '#b0336f', '#b0336f'], dark: ['#2ec4b6', '#0b5f58', '#04302c', '#d6fff9'], flat: true, desc: 'Sweet pastel pop.' },
    { id: 'forest', name: 'Forest', unlock: 300, light: ['#f1f7df', '#b9d38a', '#3d5a1e', '#4e7027'], dark: ['#4f7a35', '#1d3312', '#0a1606', '#d3eab3'], grain: true, desc: 'Moss and old oak.' },
    { id: 'sunset', shape: 'geo', name: 'Sunset', unlock: 400, light: ['#fff3d6', '#ffb36b', '#9c3d12', '#9c3d12'], dark: ['#7b3fa0', '#2a0f3d', '#12051c', '#ffc78f'], desc: 'Warm skies over a violet sea.' },
    { id: 'cobalt', name: 'Cobalt', unlock: 500, light: ['#eef3ff', '#b5c7f5', '#1f3c99', '#1f3c99'], dark: ['#2346b5', '#0a1640', '#030a22', '#c7d6ff'], shine: true, desc: 'Glazed like fine porcelain.' },
    { id: 'copper', shape: 'geo', style: 'metal', name: 'Copper', unlock: 600, light: ['#fff1e3', '#e3a873', '#7a3a10', '#7a3a10'], dark: ['#a55a2a', '#3b1606', '#1a0902', '#ffd2a8'], shine: true, desc: 'Hammered and polished metal.' },
    { id: 'sakura', shape: 'round', name: 'Sakura', unlock: 700, light: ['#ffffff', '#ffd9e6', '#b8577a', '#b8577a'], dark: ['#5b3a4a', '#25131c', '#0f070b', '#ffc2d6'], glow: ['#ffd1e1', '#ff8fb5'], desc: 'Cherry blossoms in spring.' },
    { id: 'toxic', shape: 'round', style: 'outline', name: 'Toxic', unlock: 800, light: ['#f4ffe0', '#b8ff3c', '#3c6b00', '#3c6b00'], dark: ['#3a1d5c', '#12051f', '#9dff1f', '#9dff1f'], glow: ['#c6ff5a', '#9dff1f'], desc: 'Radioactive and proud of it.' },
    { id: 'walnut', name: 'Walnut', unlock: 900, light: ['#f6deac', '#cf9e5e', '#5b3816', '#7a4d22'], dark: ['#8a5530', '#3a1f0d', '#1d0f05', '#e9c08e'], grain: true, desc: 'Hand-carved maple and walnut.' },
    { id: 'ocean', shape: 'round', style: 'glass', name: 'Ocean', unlock: 1000, light: ['#f0fbff', '#9fd7f2', '#0b4f6c', '#0b4f6c'], dark: ['#2f86c4', '#0b2d52', '#04162a', '#bfe7ff'], desc: 'Deep blue tides.' },
    { id: 'marble', name: 'Marble', unlock: 1100, light: ['#ffffff', '#cfd5dc', '#4d535b', '#8a929c'], dark: ['#6a6f78', '#1b1d22', '#050607', '#c8ced6'], veins: true, desc: 'Polished stone with fine veins.' },
    { id: 'emerald', shape: 'geo', style: 'glass', name: 'Emerald', unlock: 1200, light: ['#f0fff6', '#a8e6c1', '#11573a', '#11573a'], dark: ['#27a067', '#083a23', '#021a0e', '#b8f5d3'], desc: 'Cut from precious green gems.' },
    { id: 'candy', shape: 'round', name: 'Candy Cane', unlock: 1300, light: ['#ffffff', '#ffe3e3', '#b3122e', '#b3122e'], dark: ['#c8102e', '#5c0614', '#2a0209', '#ffd6dc'], stripes: true, desc: 'Peppermint swirls.' },
    { id: 'neon', shape: 'geo', style: 'outline', name: 'Neon', unlock: 1400, light: ['#10232c', '#0a141a', '#3ef7ff', '#3ef7ff'], dark: ['#2a0b26', '#14040f', '#ff4fd8', '#ff4fd8'], glow: ['#3ef7ff', '#ff4fd8'], width: 3.4, desc: 'Glowing synthwave lights.' },
    { id: 'midnight', shape: 'geo', name: 'Midnight', unlock: 1500, light: ['#e9eeff', '#8193d6', '#0b1440', '#1c2a5c'], dark: ['#1a2350', '#050817', '#8fa6ff', '#c9d4ff'], stars: true, shine: true, width: 3, desc: 'A starry night sky.' },
    { id: 'royal', name: 'Royal', unlock: 1600, light: ['#fffdf5', '#ece0c2', '#a67c1a', '#a67c1a'], dark: ['#6b35a0', '#25093f', '#e0b84a', '#e0b84a'], desc: 'Ivory and amethyst trimmed in gold.' },
    { id: 'lava', shape: 'geo', name: 'Lava', unlock: 1700, light: ['#fff0c9', '#ffb04a', '#8a2300', '#8a2300'], dark: ['#2b0d05', '#0d0302', '#ff5a1f', '#ff8a3d'], glow: ['#ffb04a', '#ff3d00'], veins: true, desc: 'Molten rock with glowing cracks.' },
    { id: 'gold', style: 'metal', name: 'Gold & Onyx', unlock: 1800, light: ['#fff6c2', '#d4a017', '#6b4e00', '#7c5a00'], dark: ['#3b3b3b', '#050505', '#d4af37', '#d4af37'], shine: true, desc: 'For true champions.' },
    { id: 'jade', shape: 'round', name: 'Jade', unlock: 1900, light: ['#f2fff8', '#7cc9a3', '#0b4a30', '#1f6b4a'], dark: ['#1f7a52', '#06281a', '#c6f0d9', '#c6f0d9'], veins: true, shine: true, width: 3, desc: 'Carved from imperial jade.' },
    { id: 'ice', shape: 'geo', style: 'glass', name: 'Glacier', unlock: 2000, light: ['#ffffff', '#c4ecff', '#5aa9d6', '#5aa9d6'], dark: ['#4a77a8', '#122640', '#a9dcff', '#d7f0ff'], glow: ['#bfe9ff', '#6fb7e0'], shine: true, desc: 'Frozen crystal from the far north.' },
    { id: 'aurora', style: 'glass', name: 'Aurora', unlock: 2100, light: ['#f0fffb', '#7fe0c8', '#0b4f4a', '#5a2fd6'], dark: ['#123a4a', '#040f17', '#7dffcf', '#c39bff'], glow: ['#2f8f86', '#7dffcf'], dots: true, width: 3, desc: 'Northern lights over a frozen sea.' },
    { id: 'galaxy', shape: 'round', name: 'Galaxy', unlock: 2200, light: ['#f4ecff', '#a68bff', '#3b1f8c', '#3b1f8c'], dark: ['#3b1a78', '#070114', '#c9b6ff', '#c9b6ff'], stars: true, glow: ['#b9a3ff', '#7b55ff'], desc: 'Forged among the stars.' },
    { id: 'inferno', shape: 'geo', name: 'Inferno', unlock: 2400, light: ['#fff6cf', '#ff9f30', '#a63100', '#a63100'], dark: ['#a10f00', '#1f0000', '#ff7a1a', '#ffb066'], glow: ['#ffb347', '#ff4d00'], desc: 'Burning with fighting spirit.' },
    { id: 'prism', shape: 'geo', style: 'glass', name: 'Prism', unlock: 2600, light: ['#ffffff', '#e8e8ff', '#6a5acd', '#ff5fa2'], dark: ['#2d2d6e', '#0b0b24', '#7df9ff', '#ffe066'], rainbow: true, shine: true, glow: ['#ffffff', '#7df9ff'], desc: 'The legendary skin of grandmasters.' },
    { id: 'void', shape: 'geo', style: 'outline', name: 'Void', unlock: 2800, light: ['#ffffff', '#b9b0ff', '#000000', '#5a3cff'], dark: ['#000000', '#000000', '#a48bff', '#a48bff'], glow: ['#ffffff', '#7a5cff'], stars: true, width: 3, desc: 'Beyond grandmaster. Pure darkness and light.' },
    // Achievement skins: unlocked by something that happened in one of your games (see CW.achievements in core.js).
    { id: 'lonekings', name: 'Lone Kings', unlock: 0, achievement: 'lonekings', shape: 'geo', style: 'outline', light: ['#fffbe8', '#f1e3b0', '#e8c25a', '#fff2c2'], dark: ['#1b1f2a', '#0b0d12', '#9fb4ff', '#d9e2ff'], glow: ['#ffd76a', '#8fa6ff'], width: 3.2, desc: 'Only the two kings were left standing.' },
    { id: 'statue', name: 'Statue', unlock: 0, achievement: 'stalemate', shape: 'round', style: 'stone', light: ['#e9e6df', '#b9b4aa', '#4a463f', '#6e695f'], dark: ['#77736b', '#3a3833', '#141310', '#c9c4b8'], desc: 'Frozen in place: a game ended in stalemate.' },
    { id: 'phantom', name: 'Phantom', unlock: 0, achievement: 'passant', style: 'glass', light: ['#ffffff', '#d7f3ff', '#7cc8e8', '#7cc8e8'], dark: ['#6a5c9c', '#221b3d', '#b7a6ff', '#e3dbff'], glow: ['#cfefff', '#a58cff'], desc: 'Now you see it: you captured en passant.' },
    { id: 'trickster', name: 'Trickster', unlock: 0, achievement: 'underpromo', shape: 'geo', style: 'cartoon', light: ['#fff36b', '#ffc21f', '#2a1600', '#7a1fd6'], dark: ['#7a1fd6', '#3c0a73', '#0d0019', '#ffe14a'], stripes: true, desc: 'You promoted a pawn to something other than a queen.' },
    { id: 'cavalry', name: 'Cavalry', unlock: 0, achievement: 'knightmate', shape: 'pixel', light: ['#f4e7c9', '#c9a46b', '#3b2408', '#8a1c1c'], dark: ['#8a1c1c', '#3d0707', '#0e0202', '#f0c36a'], desc: 'You gave checkmate with a knight.' },
    { id: 'uprising', name: 'Uprising', unlock: 0, achievement: 'pawnmate', shape: 'pixel', light: ['#d7ff9e', '#7fd650', '#1c4a0a', '#ff5a3c'], dark: ['#ff5a3c', '#8a1b0a', '#2a0600', '#d7ff9e'], desc: 'A humble pawn of yours gave checkmate.' },
    { id: 'lightning', name: 'Lightning', unlock: 0, achievement: 'quickmate', shape: 'geo', style: 'outline', light: ['#fffde0', '#fff36b', '#ffe600', '#ffffff'], dark: ['#0b1440', '#050817', '#4fc3ff', '#e0f6ff'], glow: ['#fff36b', '#4fc3ff'], width: 3.4, desc: 'You gave checkmate within your first 12 moves.' },
    { id: 'endurance', name: 'Endurance', unlock: 0, achievement: 'marathon', style: 'metal', light: ['#ffe7c4', '#c98a3e', '#5a3510', '#5a3510'], dark: ['#7a5230', '#2a170a', '#e3b07a', '#e3b07a'], desc: 'You played a game of 80 moves or more.' },
    { id: 'slayer', name: 'Giant Slayer', unlock: 0, achievement: 'giantslayer', shape: 'geo', style: 'metal', light: ['#f4f7fa', '#9aa7b5', '#1f2833', '#c8102e'], dark: ['#c8102e', '#4a0410', '#14030a', '#f4f7fa'], desc: 'You beat an opponent rated 300+ points above you.' },
    { id: 'undaunted', name: 'Undaunted', unlock: 0, achievement: 'lostqueen', shape: 'round', style: 'sketch', light: ['#fff4f4', '#f0c4c4', '#3a0d12', '#9c1c2a'], dark: ['#2a0a10', '#0b0205', '#ff6b7a', '#ff6b7a'], desc: 'You won a game after losing your queen.' },
    { id: 'coronation', name: 'Coronation', unlock: 0, achievement: 'twoqueens', shape: 'round', style: 'metal', light: ['#fffdf2', '#f2d27a', '#7a5600', '#b8860b'], dark: ['#4b1d6e', '#1a0729', '#f2d27a', '#f2d27a'], stars: true, desc: 'You had two queens on the board at once.' },
    // Puzzle skins: unlock by total puzzles solved (`puzzles`) instead of rating.
    { id: 'scholar', name: 'Scholar', unlock: 0, puzzles: 5, light: ['#fffdf6', '#efe2c4', '#5a4426', '#5a4426'], dark: ['#7a2e2e', '#2e0d0d', '#f2d9a8', '#f2d9a8'], flat: true, dots: true, desc: 'Ink, parchment and a red leather cover.' },
    { id: 'jigsaw', shape: 'round', style: 'cartoon', name: 'Jigsaw', unlock: 0, puzzles: 10, light: ['#fffbe6', '#ffd95a', '#8a6100', '#8a6100'], dark: ['#3f7fd8', '#123a75', '#06193a', '#ffe48a'], flat: true, desc: 'Every piece fits.' },
    { id: 'tactician', shape: 'geo', style: 'metal', name: 'Tactician', unlock: 0, puzzles: 25, light: ['#f7f9fb', '#b9c3cf', '#2f3b49', '#2f3b49'], dark: ['#5a6878', '#1a222c', '#06090d', '#dce5ef'], shine: true, desc: 'Steel nerves, sharp eyes.' },
    { id: 'riddle', name: 'Riddler', unlock: 0, puzzles: 50, light: ['#f6f0ff', '#c8b0f5', '#4b2a8c', '#4b2a8c'], dark: ['#3a1f6e', '#0f0624', '#c4f57a', '#c4f57a'], stars: true, desc: 'Answers hidden in the stars.' },
    { id: 'detective', style: 'sketch', name: 'Detective', unlock: 0, puzzles: 75, light: ['#f4efe6', '#b8a37e', '#1f170e', '#3b2f22'], dark: ['#4a3b2a', '#16100a', '#d9c39a', '#d9c39a'], stripes: true, width: 3, desc: 'Tweed coat, magnifying glass, one more clue.' },
    { id: 'enigma', shape: 'pixel', name: 'Enigma', unlock: 0, puzzles: 100, light: ['#0e1a14', '#06100b', '#39ff88', '#39ff88'], dark: ['#1b0f22', '#08040c', '#ff3df2', '#ff3df2'], glow: ['#39ff88', '#ff3df2'], width: 3.2, desc: 'Code-breaker green and cipher pink.' },
    { id: 'sphinx', shape: 'geo', name: 'Sphinx', unlock: 0, puzzles: 250, light: ['#fff8e6', '#e8c98a', '#7a5a1c', '#2c8a8a'], dark: ['#2c6e6e', '#0d2a2a', '#e8c98a', '#e8c98a'], shine: true, veins: true, desc: 'Sandstone and lapis from an ancient riddle.' },
    { id: 'oracle', shape: 'round', style: 'glass', name: 'Oracle', unlock: 0, puzzles: 500, light: ['#ffffff', '#fff1c4', '#c28b00', '#ff6fb1'], dark: ['#1d1450', '#05021a', '#ffd76a', '#9ff4ff'], rainbow: true, stars: true, glow: ['#fff3b0', '#ffd76a'], desc: 'Sees every combination. 500 puzzles solved.' },
    { id: 'mastermind', shape: 'geo', style: 'metal', name: 'Mastermind', unlock: 0, puzzles: 1000, light: ['#ffffff', '#ffd86b', '#6b4b00', '#008a7e'], dark: ['#0b1f2e', '#000000', '#ffd24a', '#00e5d4'], glow: ['#ffe9a8', '#00e5d4'], shine: true, stars: true, width: 3, desc: 'A thousand puzzles. Nothing surprises you now.' },
  ];

  function svgFor(skin, color, type) {
    const s = color === 'w' ? skin.light : skin.dark;
    const id = skin.id + color + type;
    const fam = FAMILIES[skin.shape] || FAMILIES.classic, SH = fam.shapes[type], style = skin.style || '';
    const pixel = skin.shape === 'pixel';
    const w = skin.width || (style === 'cartoon' ? 4.4 : pixel ? 5 : 2.6);
    let defs = '';
    // body fill
    if (skin.rainbow && color === 'w') {
      defs += `<linearGradient id="g${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#ffe3f1"/><stop offset=".6" stop-color="#e0f4ff"/><stop offset="1" stop-color="#d9d2ff"/></linearGradient>`;
    } else if (style === 'metal') {
      // banded, like polished metal catching the light
      defs += `<linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset=".3" stop-color="${s[1]}"/><stop offset=".46" stop-color="${s[0]}"/><stop offset=".62" stop-color="${s[1]}"/><stop offset=".8" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient>`;
    } else if (style === 'glass') {
      defs += `<linearGradient id="g${id}" x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stop-color="${s[0]}" stop-opacity=".92"/><stop offset=".55" stop-color="${s[1]}" stop-opacity=".55"/><stop offset="1" stop-color="${s[1]}" stop-opacity=".85"/></linearGradient>`;
    } else if (skin.flat || style === 'cartoon' || style === 'sketch' || pixel) {
      defs += `<linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient>`;
    } else if (style === 'stone') {
      defs += `<radialGradient id="g${id}" cx=".35" cy=".25" r=".9"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></radialGradient>`;
    } else {
      defs += `<linearGradient id="g${id}" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient>`;
    }
    const fill = `url(#g${id})`;
    let overlay = '';
    const clip = `<clipPath id="c${id}">${SH}</clipPath>`;
    const inClip = (inner, attrs) => `<g clip-path="url(#c${id})" ${attrs || ''}>${inner}</g>`;
    if (skin.grain) overlay += inClip([14, 24, 34, 44, 54, 64, 74, 84].map((y, i) => `<path d="M0 ${y} C30 ${y - 4 + (i % 3) * 3} 60 ${y + 5} 100 ${y - 2}"/>`).join(''), `stroke="${color === 'w' ? '#b07a3e' : '#24120a'}" stroke-width="1" fill="none" opacity=".35"`);
    if (skin.veins) overlay += inClip('<path d="M10 30 C30 40 40 25 55 45 S80 60 95 50"/><path d="M5 65 C25 55 45 75 60 62 S85 80 98 70"/><path d="M40 5 C45 20 35 30 48 40"/>', `stroke="${color === 'w' ? '#9aa3ad' : '#8a919b'}" stroke-width=".9" fill="none" opacity=".55"`);
    if (skin.stars) {
      let dots = '';
      for (const [x, y] of [[30, 60], [58, 30], [44, 70], [66, 55], [40, 40], [52, 84], [62, 72], [36, 22], [50, 52], [70, 80], [28, 82], [56, 14]]) dots += `<circle cx="${x}" cy="${y}" r="${(x * y) % 3 === 0 ? 1.3 : 0.8}"/>`;
      overlay += inClip(dots, `fill="#fff" opacity="${color === 'w' ? 0.75 : 0.9}"`);
    }
    if (skin.stripes) overlay += inClip([-60, -40, -20, 0, 20, 40, 60, 80, 100].map(x => `<path d="M${x} 100 L${x + 100} 0"/>`).join(''), `stroke="${s[3]}" stroke-width="5" opacity=".38"`);
    if (skin.dots) {
      let dots = '';
      for (let y = 10; y < 100; y += 12) for (let x = 8 + (y % 24 ? 6 : 0); x < 100; x += 12) dots += `<circle cx="${x}" cy="${y}" r="2.1"/>`;
      overlay += inClip(dots, `fill="${s[3]}" opacity=".35"`);
    }
    if (style === 'stone') {
      // speckled granite
      let sp = '';
      for (let i = 0; i < 70; i++) { const x = (i * 37) % 97 + 1.5, y = (i * 53) % 95 + 3, r = (i % 4 === 0 ? 1.3 : 0.7); sp += `<circle cx="${x}" cy="${y}" r="${r}"/>`; }
      overlay += inClip(sp, `fill="${color === 'w' ? '#6e695f' : '#d6d1c6'}" opacity=".4"`);
      overlay += inClip('<path d="M20 60 L35 52 L42 58 M58 30 L66 38 L62 46"/>', `stroke="${s[2]}" stroke-width=".9" fill="none" opacity=".45"`);
    }
    if (style === 'sketch') {
      // pen hatching and a second, slightly offset pencil line
      overlay += inClip([-80, -68, -56, -44, -32, -20, -8, 4, 16, 28, 40, 52, 64, 76, 88].map(x => `<path d="M${x} 100 L${x + 100} 0"/>`).join(''), `stroke="${s[2]}" stroke-width=".7" opacity=".28"`);
      overlay += `<g transform="translate(1.2 -.8)" fill="none" stroke="${s[2]}" stroke-width=".8" opacity=".45" stroke-dasharray="11 3 5 2">${SH}</g>`;
    }
    if (style === 'glass') {
      overlay += inClip('<path d="M18 0 H40 L22 100 H8 Z" fill="#fff" opacity=".35"/><ellipse cx="38" cy="30" rx="4" ry="7" fill="#fff" opacity=".7"/>');
    }
    if (skin.shine || style === 'metal') overlay += inClip(`<path d="M0 0 H38 L18 100 H0 Z" fill="#fff" opacity="${style === 'metal' ? 0.28 : 0.22}"/>`);
    if (style === 'outline') overlay += inClip(`<path d="M0 0 H100 V18 H0 Z" fill="${s[2]}" opacity=".12"/>`);
    // shadow / glow
    let filterAttr;
    if (skin.glow) {
      const gc = skin.glow[color === 'w' ? 0 : 1];
      defs += `<filter id="f${id}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="${style === 'outline' ? 2 : 2.4}" flood-color="${gc}" flood-opacity=".95"/></filter>`;
    } else if (style === 'cartoon' || pixel) {
      defs += `<filter id="f${id}" x="-20%" y="-20%" width="150%" height="150%"><feDropShadow dx="2.2" dy="2.6" stdDeviation="0" flood-color="#000" flood-opacity=".45"/></filter>`;
    } else {
      defs += `<filter id="f${id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.3" flood-color="#000" flood-opacity=".35"/></filter>`;
    }
    filterAttr = ` filter="url(#f${id})"`;
    // body: outline pieces are hollow line art; pixel pieces get a crisp outer outline only
    let body;
    if (style === 'outline') body = `<g fill="${s[0]}" fill-opacity=".16" stroke="${s[2]}" stroke-width="${w}" stroke-linejoin="round">${SH}</g>`;
    else if (pixel) body = `<g fill="${fill}" stroke="${s[2]}" stroke-width="${w}" stroke-linejoin="miter" paint-order="stroke" shape-rendering="crispEdges">${SH}</g>`;
    else body = `<g fill="${fill}" stroke="${s[2]}" stroke-width="${w}" stroke-linejoin="round">${SH}</g>`;
    let detail = '';
    const D = fam.details[type];
    if (D) {
      if (pixel) detail = D.replace('class="px"', `fill="${s[3]}" shape-rendering="crispEdges"`);
      else detail = `<g fill="none" stroke="${s[3]}" stroke-width="${(style === 'outline' ? w * 0.7 : w * 0.9).toFixed(2)}" stroke-linecap="round"${style === 'geo' ? ' opacity=".7"' : ''}>${D.replace('class="eye"', `fill="${s[3]}" stroke="none"`)}</g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}${clip}</defs>` +
      `<g${filterAttr}>${body}</g>` + overlay + detail + '</svg>';
  }

  const cache = {};
  function pieceUrl(skinId, color, type) {
    const key = skinId + color + type;
    if (!cache[key]) {
      const skin = SKINS.find(s => s.id === skinId) || SKINS[0];
      cache[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgFor(skin, color, type));
    }
    return cache[key];
  }

  const BOARDS = [
    { id: 'meadow', name: 'Meadow', light: '#e9edcc', dark: '#779954' },
    { id: 'walnut', name: 'Walnut', light: '#f0d9b5', dark: '#b58863' },
    { id: 'harbor', name: 'Harbor', light: '#dee3e6', dark: '#8ca2ad' },
    { id: 'lavender', name: 'Lavender', light: '#ece6f6', dark: '#9479bf' },
    { id: 'slate', name: 'Slate', light: '#c9d2dc', dark: '#5f7189' },
    { id: 'coral', name: 'Coral', light: '#f8e6d6', dark: '#d58d6b' },
    { id: 'midnight', name: 'Midnight', light: '#8e9bb0', dark: '#3b4659' },
    { id: 'mint', name: 'Mint', light: '#eaf6ef', dark: '#5fae8b' },
  ];

  root.Pieces = { SKINS, BOARDS, FAMILIES, pieceUrl, svgFor };
})(typeof self !== 'undefined' ? self : this);
