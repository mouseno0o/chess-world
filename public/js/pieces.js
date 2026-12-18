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

  /*
   * Skins. light/dark: [gradTop, gradBottom, outline, detail]
   * unlock: peak rating needed (0 = free). glow: optional drop-shadow colour per side.
   */
  const SKINS = [
    { id: 'classic', name: 'Classic', unlock: 0, light: ['#ffffff', '#dcdcdc', '#262626', '#262626'], dark: ['#555555', '#141414', '#000000', '#e6e6e6'], desc: 'Timeless tournament pieces.' },
    { id: 'parchment', name: 'Parchment', unlock: 0, light: ['#fbf3e0', '#eadbb5', '#4a3b22', '#4a3b22'], dark: ['#3d3a36', '#24221f', '#0d0c0b', '#d8ccb0'], flat: true, desc: 'Soft, flat and easy on the eyes.' },
    { id: 'bubblegum', name: 'Bubblegum', unlock: 200, light: ['#fff5fb', '#ffc6e4', '#b0336f', '#b0336f'], dark: ['#2ec4b6', '#0b5f58', '#04302c', '#d6fff9'], flat: true, desc: 'Sweet pastel pop.' },
    { id: 'forest', name: 'Forest', unlock: 300, light: ['#f1f7df', '#b9d38a', '#3d5a1e', '#4e7027'], dark: ['#4f7a35', '#1d3312', '#0a1606', '#d3eab3'], grain: true, desc: 'Moss and old oak.' },
    { id: 'sunset', name: 'Sunset', unlock: 400, light: ['#fff3d6', '#ffb36b', '#9c3d12', '#9c3d12'], dark: ['#7b3fa0', '#2a0f3d', '#12051c', '#ffc78f'], desc: 'Warm skies over a violet sea.' },
    { id: 'cobalt', name: 'Cobalt', unlock: 500, light: ['#eef3ff', '#b5c7f5', '#1f3c99', '#1f3c99'], dark: ['#2346b5', '#0a1640', '#030a22', '#c7d6ff'], shine: true, desc: 'Glazed like fine porcelain.' },
    { id: 'copper', name: 'Copper', unlock: 600, light: ['#fff1e3', '#e3a873', '#7a3a10', '#7a3a10'], dark: ['#a55a2a', '#3b1606', '#1a0902', '#ffd2a8'], shine: true, desc: 'Hammered and polished metal.' },
    { id: 'sakura', name: 'Sakura', unlock: 700, light: ['#ffffff', '#ffd9e6', '#b8577a', '#b8577a'], dark: ['#5b3a4a', '#25131c', '#0f070b', '#ffc2d6'], glow: ['#ffd1e1', '#ff8fb5'], desc: 'Cherry blossoms in spring.' },
    { id: 'toxic', name: 'Toxic', unlock: 800, light: ['#f4ffe0', '#b8ff3c', '#3c6b00', '#3c6b00'], dark: ['#3a1d5c', '#12051f', '#9dff1f', '#9dff1f'], glow: ['#c6ff5a', '#9dff1f'], desc: 'Radioactive and proud of it.' },
    { id: 'walnut', name: 'Walnut', unlock: 900, light: ['#f6deac', '#cf9e5e', '#5b3816', '#7a4d22'], dark: ['#8a5530', '#3a1f0d', '#1d0f05', '#e9c08e'], grain: true, desc: 'Hand-carved maple and walnut.' },
    { id: 'ocean', name: 'Ocean', unlock: 1000, light: ['#f0fbff', '#9fd7f2', '#0b4f6c', '#0b4f6c'], dark: ['#2f86c4', '#0b2d52', '#04162a', '#bfe7ff'], desc: 'Deep blue tides.' },
    { id: 'marble', name: 'Marble', unlock: 1100, light: ['#ffffff', '#cfd5dc', '#4d535b', '#8a929c'], dark: ['#6a6f78', '#1b1d22', '#050607', '#c8ced6'], veins: true, desc: 'Polished stone with fine veins.' },
    { id: 'emerald', name: 'Emerald', unlock: 1200, light: ['#f0fff6', '#a8e6c1', '#11573a', '#11573a'], dark: ['#27a067', '#083a23', '#021a0e', '#b8f5d3'], desc: 'Cut from precious green gems.' },
    { id: 'candy', name: 'Candy Cane', unlock: 1300, light: ['#ffffff', '#ffe3e3', '#b3122e', '#b3122e'], dark: ['#c8102e', '#5c0614', '#2a0209', '#ffd6dc'], stripes: true, desc: 'Peppermint swirls.' },
    { id: 'neon', name: 'Neon', unlock: 1400, light: ['#10232c', '#0a141a', '#3ef7ff', '#3ef7ff'], dark: ['#2a0b26', '#14040f', '#ff4fd8', '#ff4fd8'], glow: ['#3ef7ff', '#ff4fd8'], width: 3.4, desc: 'Glowing synthwave lights.' },
    { id: 'midnight', name: 'Midnight', unlock: 1500, light: ['#e9eeff', '#8193d6', '#0b1440', '#1c2a5c'], dark: ['#1a2350', '#050817', '#8fa6ff', '#c9d4ff'], stars: true, shine: true, width: 3, desc: 'A starry night sky.' },
    { id: 'royal', name: 'Royal', unlock: 1600, light: ['#fffdf5', '#ece0c2', '#a67c1a', '#a67c1a'], dark: ['#6b35a0', '#25093f', '#e0b84a', '#e0b84a'], desc: 'Ivory and amethyst trimmed in gold.' },
    { id: 'lava', name: 'Lava', unlock: 1700, light: ['#fff0c9', '#ffb04a', '#8a2300', '#8a2300'], dark: ['#2b0d05', '#0d0302', '#ff5a1f', '#ff8a3d'], glow: ['#ffb04a', '#ff3d00'], veins: true, desc: 'Molten rock with glowing cracks.' },
    { id: 'gold', name: 'Gold & Onyx', unlock: 1800, light: ['#fff6c2', '#d4a017', '#6b4e00', '#7c5a00'], dark: ['#3b3b3b', '#050505', '#d4af37', '#d4af37'], shine: true, desc: 'For true champions.' },
    { id: 'jade', name: 'Jade', unlock: 1900, light: ['#f2fff8', '#7cc9a3', '#0b4a30', '#1f6b4a'], dark: ['#1f7a52', '#06281a', '#c6f0d9', '#c6f0d9'], veins: true, shine: true, width: 3, desc: 'Carved from imperial jade.' },
    { id: 'ice', name: 'Glacier', unlock: 2000, light: ['#ffffff', '#c4ecff', '#5aa9d6', '#5aa9d6'], dark: ['#4a77a8', '#122640', '#a9dcff', '#d7f0ff'], glow: ['#bfe9ff', '#6fb7e0'], shine: true, desc: 'Frozen crystal from the far north.' },
    { id: 'aurora', name: 'Aurora', unlock: 2100, light: ['#f0fffb', '#7fe0c8', '#0b4f4a', '#5a2fd6'], dark: ['#123a4a', '#040f17', '#7dffcf', '#c39bff'], glow: ['#2f8f86', '#7dffcf'], dots: true, width: 3, desc: 'Northern lights over a frozen sea.' },
    { id: 'galaxy', name: 'Galaxy', unlock: 2200, light: ['#f4ecff', '#a68bff', '#3b1f8c', '#3b1f8c'], dark: ['#3b1a78', '#070114', '#c9b6ff', '#c9b6ff'], stars: true, glow: ['#b9a3ff', '#7b55ff'], desc: 'Forged among the stars.' },
    { id: 'inferno', name: 'Inferno', unlock: 2400, light: ['#fff6cf', '#ff9f30', '#a63100', '#a63100'], dark: ['#a10f00', '#1f0000', '#ff7a1a', '#ffb066'], glow: ['#ffb347', '#ff4d00'], desc: 'Burning with fighting spirit.' },
    { id: 'prism', name: 'Prism', unlock: 2600, light: ['#ffffff', '#e8e8ff', '#6a5acd', '#ff5fa2'], dark: ['#2d2d6e', '#0b0b24', '#7df9ff', '#ffe066'], rainbow: true, shine: true, glow: ['#ffffff', '#7df9ff'], desc: 'The legendary skin of grandmasters.' },
    { id: 'void', name: 'Void', unlock: 2800, light: ['#ffffff', '#b9b0ff', '#000000', '#5a3cff'], dark: ['#000000', '#000000', '#a48bff', '#a48bff'], glow: ['#ffffff', '#7a5cff'], stars: true, width: 3, desc: 'Beyond grandmaster. Pure darkness and light.' },
    // Achievement skins: unlock by pulling off something special in a game (see CW.achievements in core.js).
    { id: 'lonekings', name: 'Lone Kings', unlock: 0, achievement: 'lonekings', light: ['#fffbe8', '#f1e3b0', '#e8c25a', '#fff2c2'], dark: ['#1b1f2a', '#0b0d12', '#9fb4ff', '#d9e2ff'], glow: ['#ffd76a', '#8fa6ff'], width: 3.2, flat: true, desc: 'Only the two kings were left standing.' },
    { id: 'statue', name: 'Statue', unlock: 0, achievement: 'stalemate', light: ['#e9e6df', '#b9b4aa', '#4a463f', '#6e695f'], dark: ['#77736b', '#3a3833', '#141310', '#c9c4b8'], veins: true, desc: 'Frozen in place: a game ended in stalemate.' },
    { id: 'phantom', name: 'Phantom', unlock: 0, achievement: 'passant', light: ['#ffffff', '#d7f3ff', '#7cc8e8', '#7cc8e8'], dark: ['#6a5c9c', '#221b3d', '#b7a6ff', '#e3dbff'], glow: ['#cfefff', '#a58cff'], shine: true, desc: 'Now you see it: you captured en passant.' },
    { id: 'trickster', name: 'Trickster', unlock: 0, achievement: 'underpromo', light: ['#fff36b', '#ffc21f', '#2a1600', '#7a1fd6'], dark: ['#7a1fd6', '#3c0a73', '#0d0019', '#ffe14a'], stripes: true, desc: 'You promoted a pawn to something other than a queen.' },
    { id: 'cavalry', name: 'Cavalry', unlock: 0, achievement: 'knightmate', light: ['#f4e7c9', '#c9a46b', '#3b2408', '#8a1c1c'], dark: ['#8a1c1c', '#3d0707', '#0e0202', '#f0c36a'], grain: true, desc: 'You gave checkmate with a knight.' },
    { id: 'uprising', name: 'Uprising', unlock: 0, achievement: 'pawnmate', light: ['#d7ff9e', '#7fd650', '#1c4a0a', '#ff5a3c'], dark: ['#ff5a3c', '#8a1b0a', '#2a0600', '#d7ff9e'], dots: true, desc: 'A humble pawn of yours gave checkmate.' },
    { id: 'lightning', name: 'Lightning', unlock: 0, achievement: 'quickmate', light: ['#fffde0', '#fff36b', '#ffe600', '#ffffff'], dark: ['#0b1440', '#050817', '#4fc3ff', '#e0f6ff'], glow: ['#fff36b', '#4fc3ff'], width: 3.4, desc: 'You gave checkmate within your first 12 moves.' },
    { id: 'endurance', name: 'Endurance', unlock: 0, achievement: 'marathon', light: ['#ffe7c4', '#c98a3e', '#5a3510', '#5a3510'], dark: ['#7a5230', '#2a170a', '#e3b07a', '#e3b07a'], shine: true, grain: true, desc: 'You played a game of 80 moves or more.' },
    { id: 'slayer', name: 'Giant Slayer', unlock: 0, achievement: 'giantslayer', light: ['#f4f7fa', '#9aa7b5', '#1f2833', '#c8102e'], dark: ['#c8102e', '#4a0410', '#14030a', '#f4f7fa'], shine: true, desc: 'You beat an opponent rated 300+ points above you.' },
    { id: 'undaunted', name: 'Undaunted', unlock: 0, achievement: 'lostqueen', light: ['#fff4f4', '#f0c4c4', '#3a0d12', '#9c1c2a'], dark: ['#2a0a10', '#0b0205', '#ff6b7a', '#ff6b7a'], stripes: true, desc: 'You won a game after losing your queen.' },
    { id: 'coronation', name: 'Coronation', unlock: 0, achievement: 'twoqueens', light: ['#fffdf2', '#f2d27a', '#7a5600', '#b8860b'], dark: ['#4b1d6e', '#1a0729', '#f2d27a', '#f2d27a'], stars: true, shine: true, desc: 'You had two queens on the board at once.' },
    // Universe skins (premium, animated): `anim` lists effects: hue (colours cycle through `cycle`), pulse (breathing glow),
    // twinkle (stars blink), shimmer (a light sweep), scan (hologram scanlines)
    { id: 'nebula', name: 'Nebula', unlock: 0, universe: true, anim: ['hue', 'twinkle'], light: ['#ffe6fb', '#c9a8ff', '#6a3cbf', '#ff7ad9'], dark: ['#3a1f7a', '#0d0626', '#c59bff', '#7df0ff'], cycle: [['#ffe6fb', '#d8f3ff', '#e9dcff'], ['#3a1f7a', '#0f3d6e', '#5a1f5e']], stars: true, glow: ['#e0b3ff', '#8f6bff'], desc: 'Colours drift like gas clouds between the stars.' },
    { id: 'plasma', name: 'Plasma', unlock: 0, universe: true, anim: ['pulse', 'hue'], light: ['#eaffff', '#7af7ff', '#00a3c4', '#00e1ff'], dark: ['#06213a', '#01060f', '#3dff9e', '#3dff9e'], cycle: [['#eaffff', '#c9fff0', '#d9ecff'], ['#06213a', '#062a1c', '#140a3a']], glow: ['#45f3ff', '#3dff9e'], width: 3, desc: 'Charged pieces that hum with energy.' },
    { id: 'molten', name: 'Molten', unlock: 0, universe: true, anim: ['hue', 'pulse'], light: ['#fff4c4', '#ffb23d', '#9a2d00', '#d93a00'], dark: ['#5a0c00', '#120200', '#ff8a1f', '#ffd36b'], cycle: [['#fff4c4', '#ffd27a', '#ffe9a6'], ['#5a0c00', '#7a1e00', '#3a0500']], glow: ['#ffb347', '#ff4d00'], desc: 'Flowing lava, still glowing hot.' },
    { id: 'hologram', name: 'Hologram', unlock: 0, universe: true, anim: ['scan', 'pulse'], light: ['#e6fcff', '#9eeaff', '#29b6d9', '#29b6d9'], dark: ['#0b2a3a', '#03111a', '#55e0ff', '#55e0ff'], glow: ['#7fe8ff', '#2fc8ff'], flat: true, desc: 'Projected from a chess computer of the future.' },
    { id: 'diamond', name: 'Diamond', unlock: 0, universe: true, anim: ['shimmer', 'twinkle'], light: ['#ffffff', '#e3f4ff', '#7a9cc0', '#9fc6ff'], dark: ['#2a3550', '#0b1020', '#cfe6ff', '#ffffff'], stars: true, shine: true, glow: ['#ffffff', '#b9dcff'], desc: 'Cut stones that catch the light.' },
    { id: 'spectrum', name: 'Spectrum', unlock: 0, universe: true, anim: ['hue', 'shimmer'], light: ['#ffd1e8', '#ffb3b3', '#7a2b5a', '#ffffff'], dark: ['#4a1a6e', '#14062a', '#ffe680', '#ffe680'], cycle: [['#ffd1e8', '#ffe9b3', '#c9ffd9', '#c9e7ff', '#e6d1ff'], ['#4a1a6e', '#1a3a6e', '#1a6e4a', '#6e4a1a', '#6e1a3a']], width: 3, desc: 'Every colour of the rainbow, one after another.' },
    { id: 'borealis', name: 'Borealis', unlock: 0, universe: true, anim: ['hue', 'shimmer'], light: ['#eafff6', '#9ff5d2', '#1d7a6a', '#6fffc8'], dark: ['#10284a', '#040a1a', '#6fffc8', '#b48cff'], cycle: [['#eafff6', '#d6f0ff', '#e8ddff'], ['#0f3a3a', '#10284a', '#2a1550']], glow: ['#8affd4', '#8a6bff'], desc: 'Northern lights ripple across every piece.' },
    { id: 'glacier', name: 'Glacier', unlock: 0, universe: true, anim: ['shimmer', 'pulse'], light: ['#ffffff', '#cdeeff', '#4a8ab8', '#8fd3ff'], dark: ['#1b4a6e', '#081a2a', '#a6e4ff', '#e6f7ff'], shine: true, glow: ['#c9f0ff', '#6fc8ff'], desc: 'Carved from ice that never melts.' },
    { id: 'reactor', name: 'Reactor', unlock: 0, universe: true, anim: ['pulse', 'scan'], light: ['#f4ffe0', '#c6ff6b', '#4c7a00', '#9dff00'], dark: ['#1a2a05', '#060a01', '#b6ff3d', '#b6ff3d'], glow: ['#c6ff6b', '#7dff2e'], flat: true, width: 3, desc: 'Glowing green and humming. Handle with care.' },
    { id: 'eclipse', name: 'Eclipse', unlock: 0, universe: true, anim: ['pulse', 'hue'], light: ['#fff8e0', '#ffd36b', '#7a4a00', '#ff9d00'], dark: ['#0a0a0a', '#000000', '#ffb84d', '#ffdf8a'], cycle: [['#fff8e0', '#ffe3a6', '#fff0c9'], ['#1a1205', '#0a0a0a', '#2a1a00']], glow: ['#ffcf66', '#ff9d00'], desc: 'A blazing corona around a black sun.' },
    { id: 'starlight', name: 'Starlight', unlock: 0, universe: true, anim: ['twinkle', 'shimmer'], light: ['#fdfbff', '#e5dcff', '#5a4a9a', '#ffe680'], dark: ['#151040', '#05031a', '#ffe680', '#ffffff'], stars: true, glow: ['#fff3b0', '#9d8cff'], desc: 'A night sky full of blinking stars.' },
    { id: 'synthwave', name: 'Synthwave', unlock: 0, universe: true, anim: ['hue', 'scan'], light: ['#ffe6fa', '#ff8ad8', '#8a1a7a', '#00f0ff'], dark: ['#2a0a4a', '#0a0218', '#ff4fd8', '#00f0ff'], cycle: [['#ffe6fa', '#d9f9ff', '#fff0d9'], ['#2a0a4a', '#0a1a4a', '#4a0a3a']], glow: ['#ff6fe0', '#00e5ff'], width: 3, desc: 'Retro neon straight out of the eighties.' },
    // Puzzle skins: unlock by total puzzles solved (`puzzles`) instead of rating.
    { id: 'scholar', name: 'Scholar', unlock: 0, puzzles: 5, light: ['#fffdf6', '#efe2c4', '#5a4426', '#5a4426'], dark: ['#7a2e2e', '#2e0d0d', '#f2d9a8', '#f2d9a8'], flat: true, dots: true, desc: 'Ink, parchment and a red leather cover.' },
    { id: 'jigsaw', name: 'Jigsaw', unlock: 0, puzzles: 10, light: ['#fffbe6', '#ffd95a', '#8a6100', '#8a6100'], dark: ['#3f7fd8', '#123a75', '#06193a', '#ffe48a'], flat: true, desc: 'Every piece fits.' },
    { id: 'tactician', name: 'Tactician', unlock: 0, puzzles: 25, light: ['#f7f9fb', '#b9c3cf', '#2f3b49', '#2f3b49'], dark: ['#5a6878', '#1a222c', '#06090d', '#dce5ef'], shine: true, desc: 'Steel nerves, sharp eyes.' },
    { id: 'riddle', name: 'Riddler', unlock: 0, puzzles: 50, light: ['#f6f0ff', '#c8b0f5', '#4b2a8c', '#4b2a8c'], dark: ['#3a1f6e', '#0f0624', '#c4f57a', '#c4f57a'], stars: true, desc: 'Answers hidden in the stars.' },
    { id: 'detective', name: 'Detective', unlock: 0, puzzles: 75, light: ['#f4efe6', '#b8a37e', '#1f170e', '#3b2f22'], dark: ['#4a3b2a', '#16100a', '#d9c39a', '#d9c39a'], stripes: true, width: 3, desc: 'Tweed coat, magnifying glass, one more clue.' },
    { id: 'enigma', name: 'Enigma', unlock: 0, puzzles: 100, light: ['#0e1a14', '#06100b', '#39ff88', '#39ff88'], dark: ['#1b0f22', '#08040c', '#ff3df2', '#ff3df2'], glow: ['#39ff88', '#ff3df2'], width: 3.2, desc: 'Code-breaker green and cipher pink.' },
    { id: 'sphinx', name: 'Sphinx', unlock: 0, puzzles: 250, light: ['#fff8e6', '#e8c98a', '#7a5a1c', '#2c8a8a'], dark: ['#2c6e6e', '#0d2a2a', '#e8c98a', '#e8c98a'], shine: true, veins: true, desc: 'Sandstone and lapis from an ancient riddle.' },
    { id: 'oracle', name: 'Oracle', unlock: 0, puzzles: 500, light: ['#ffffff', '#fff1c4', '#c28b00', '#ff6fb1'], dark: ['#1d1450', '#05021a', '#ffd76a', '#9ff4ff'], rainbow: true, stars: true, glow: ['#fff3b0', '#ffd76a'], desc: 'Sees every combination. 500 puzzles solved.' },
    { id: 'mastermind', name: 'Mastermind', unlock: 0, puzzles: 1000, light: ['#ffffff', '#ffd86b', '#6b4b00', '#008a7e'], dark: ['#0b1f2e', '#000000', '#ffd24a', '#00e5d4'], glow: ['#ffe9a8', '#00e5d4'], shine: true, stars: true, width: 3, desc: 'A thousand puzzles. Nothing surprises you now.' },
  ];

  function svgFor(skin, color, type) {
    const s = color === 'w' ? skin.light : skin.dark;
    const id = skin.id + color + type;
    const w = skin.width || 2.6;
    let defs = '';
    let fill;
    const A = skin.anim || [];
    const cyc = skin.cycle && skin.cycle[color === 'w' ? 0 : 1];
    if (cyc && A.includes('hue')) {
      const vals = k => cyc.slice(k).concat(cyc.slice(0, k), [cyc[k]]).join(';');
      defs += `<linearGradient id="g${id}" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${cyc[0]}"><animate attributeName="stop-color" values="${vals(0)}" dur="${cyc.length * 2.2}s" repeatCount="indefinite"/></stop>` +
        `<stop offset="1" stop-color="${s[1]}"><animate attributeName="stop-color" values="${vals(1 % cyc.length)}" dur="${cyc.length * 2.2}s" repeatCount="indefinite"/></stop></linearGradient>`;
    } else if (skin.rainbow && color === 'w') {
      defs += `<linearGradient id="g${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#ffe3f1"/><stop offset=".6" stop-color="#e0f4ff"/><stop offset="1" stop-color="#d9d2ff"/></linearGradient>`;
    } else if (skin.flat) {
      defs += `<linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient>`;
    } else {
      defs += `<linearGradient id="g${id}" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient>`;
    }
    fill = `url(#g${id})`;
    let overlay = '';
    const clip = `<clipPath id="c${id}">${SHAPES[type]}</clipPath>`;
    if (skin.grain) {
      overlay += `<g clip-path="url(#c${id})" stroke="${color === 'w' ? '#b07a3e' : '#24120a'}" stroke-width="1" fill="none" opacity=".35">` +
        [14, 24, 34, 44, 54, 64, 74, 84].map((y, i) => `<path d="M0 ${y} C30 ${y - 4 + (i % 3) * 3} 60 ${y + 5} 100 ${y - 2}"/>`).join('') + '</g>';
    }
    if (skin.veins) {
      overlay += `<g clip-path="url(#c${id})" stroke="${color === 'w' ? '#9aa3ad' : '#8a919b'}" stroke-width=".9" fill="none" opacity=".55">` +
        '<path d="M10 30 C30 40 40 25 55 45 S80 60 95 50"/><path d="M5 65 C25 55 45 75 60 62 S85 80 98 70"/><path d="M40 5 C45 20 35 30 48 40"/></g>';
    }
    if (skin.stars) {
      let dots = '';
      const pts = [[30, 60], [58, 30], [44, 70], [66, 55], [40, 40], [52, 84], [62, 72], [36, 22], [50, 52], [70, 80], [28, 82], [56, 14]];
      const tw = A.includes('twinkle');
      pts.forEach(([x, y], i) => { dots += `<circle cx="${x}" cy="${y}" r="${(x * y) % 3 === 0 ? 1.3 : 0.8}">${tw ? `<animate attributeName="opacity" values="1;.1;1" dur="${1.6 + (i % 4) * 0.5}s" begin="${(i * 0.37) % 2}s" repeatCount="indefinite"/>` : ''}</circle>`; });
      overlay += `<g clip-path="url(#c${id})" fill="#fff" opacity="${color === 'w' ? 0.75 : 0.9}">${dots}</g>`;
    }
    if (skin.stripes) {
      overlay += `<g clip-path="url(#c${id})" stroke="${s[3]}" stroke-width="5" opacity=".38">` +
        [-60, -40, -20, 0, 20, 40, 60, 80, 100].map(x => `<path d="M${x} 100 L${x + 100} 0"/>`).join('') + '</g>';
    }
    if (skin.dots) {
      let dots = '';
      for (let y = 10; y < 100; y += 12) for (let x = 8 + (y % 24 ? 6 : 0); x < 100; x += 12) dots += `<circle cx="${x}" cy="${y}" r="2.1"/>`;
      overlay += `<g clip-path="url(#c${id})" fill="${s[3]}" opacity=".35">${dots}</g>`;
    }
    if (skin.shine) {
      overlay += `<g clip-path="url(#c${id})"><path d="M0 0 H38 L18 100 H0 Z" fill="#fff" opacity=".22"/></g>`;
    }
    if (A.includes('shimmer')) {
      overlay += `<g clip-path="url(#c${id})"><path d="M-30 0 H-12 L-32 100 H-50 Z" fill="#fff" opacity=".55"><animateTransform attributeName="transform" type="translate" values="0 0;150 0;150 0" keyTimes="0;.45;1" dur="2.8s" repeatCount="indefinite"/></path></g>`;
    }
    if (A.includes('scan')) {
      let lines = '';
      for (let y = 0; y < 100; y += 5) lines += `<rect x="0" y="${y}" width="100" height="1.6"/>`;
      overlay += `<g clip-path="url(#c${id})" fill="${s[2]}" opacity=".28"><g>${lines}<animateTransform attributeName="transform" type="translate" values="0 -5;0 0" dur=".9s" repeatCount="indefinite"/></g></g>` +
        `<g clip-path="url(#c${id})"><rect x="0" y="-12" width="100" height="10" fill="#fff" opacity=".35"><animateTransform attributeName="transform" type="translate" values="0 0;0 124" dur="2.4s" repeatCount="indefinite"/></rect></g>`;
    }
    let filter = '';
    let filterAttr = '';
    const holo = A.includes('scan') ? ` opacity=".82"` : '';
    if (skin.glow) {
      const gc = skin.glow[color === 'w' ? 0 : 1];
      const pulse = A.includes('pulse') ? `<animate attributeName="stdDeviation" values="1.2;4;1.2" dur="2s" repeatCount="indefinite"/>` : '';
      defs += `<filter id="f${id}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="2.4" flood-color="${gc}" flood-opacity=".95">${pulse}</feDropShadow></filter>`;
      filterAttr = ` filter="url(#f${id})"`;
    } else {
      defs += `<filter id="f${id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.3" flood-color="#000" flood-opacity=".35"/></filter>`;
      filterAttr = ` filter="url(#f${id})"`;
    }
    const detail = DETAILS[type] ? `<g fill="none" stroke="${s[3]}" stroke-width="${w * 0.9}" stroke-linecap="round">${DETAILS[type].replace('class="eye"', `fill="${s[3]}" stroke="none"`)}</g>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}${clip}</defs>` +
      `<g${filterAttr}${holo}><g fill="${fill}" stroke="${s[2]}" stroke-width="${w}" stroke-linejoin="round">${SHAPES[type]}</g></g>` +
      overlay + detail + filter + '</svg>';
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
    // Universe boards
    { id: 'cosmos', name: 'Cosmos', universe: true, light: '#b9b3e8', dark: '#4a3f8f' },
    { id: 'neongrid', name: 'Neon Grid', universe: true, light: '#5a64a8', dark: '#262b4f' },
    { id: 'rosegold', name: 'Rose Gold', universe: true, light: '#f6e1d8', dark: '#c98f7e' },
    { id: 'obsidian', name: 'Obsidian & Gold', universe: true, light: '#d8b45a', dark: '#24211c' },
  ];

  root.Pieces = { SKINS, BOARDS, pieceUrl, svgFor };
})(typeof self !== 'undefined' ? self : this);
