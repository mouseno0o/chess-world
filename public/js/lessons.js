/*
 * Chess World — Classes. Courses are made of lessons; lessons are steps.
 * Step: { text, fen?, arrows?, marks?, task? }
 * Task types:
 *   moves  — play the listed moves (alternatives separated by |). Opponent replies are auto-played.
 *   mate   — play any move that gives checkmate.
 *   any    — make any legal move.
 *   stars  — move the single piece to collect every star (opponent doesn't move).
 *   click  — tap the named square.
 */
(function (root) {
  'use strict';
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const COURSES = [
    {
      id: 'basics', title: 'Chess Basics', level: 'Beginner', icon: '♙', color: '#5fae8b',
      desc: 'The board, and how every piece moves and captures.',
      lessons: [
        {
          id: 'board', title: 'The Chessboard', steps: [
            { text: 'Chess is played on a board of <b>64 squares</b>. Set it up so each player has a <b>light square in the bottom-right corner</b>.', fen: '8/8/8/8/8/8/8/8 w - - 0 1', marks: { h1: 'target' } },
            { text: 'Columns are called <b>files</b> (a–h) and rows are called <b>ranks</b> (1–8). Every square has a name: file first, then rank — like <b>e4</b>.', fen: '8/8/8/8/8/8/8/8 w - - 0 1', marks: { e4: 'target' } },
            { text: 'Your turn: tap the square <b>d5</b>.', fen: '8/8/8/8/8/8/8/8 w - - 0 1', task: { type: 'click', square: 'd5' } },
            { text: 'Now tap <b>g2</b>.', fen: '8/8/8/8/8/8/8/8 w - - 0 1', task: { type: 'click', square: 'g2' } },
            { text: 'This is the starting position. Each side has 8 pawns, 2 rooks, 2 knights, 2 bishops, a queen and a king. <b>White always moves first.</b> The queen starts on her own colour: white queen on a light square, black queen on a dark one.', fen: START },
          ],
        },
        {
          id: 'rook', title: 'The Rook', steps: [
            { text: 'The <b>rook</b> moves any number of squares in a straight line: up, down, left or right. It cannot jump over other pieces.', fen: '8/8/8/8/3R4/8/8/8 w - - 0 1', arrows: [['d4', 'd8'], ['d4', 'h4'], ['d4', 'd1'], ['d4', 'a4']] },
            { text: 'Collect all the ⭐ stars with your rook.', task: { type: 'stars', piece: 'wr', from: 'a1', stars: ['a6', 'f6', 'f2'] } },
            { text: 'Great! One more: collect the stars in as few moves as you can.', task: { type: 'stars', piece: 'wr', from: 'h8', stars: ['c8', 'c3', 'g3', 'g1'] } },
          ],
        },
        {
          id: 'bishop', title: 'The Bishop', steps: [
            { text: 'The <b>bishop</b> moves any number of squares diagonally. A bishop always stays on squares of the same colour.', fen: '8/8/8/8/3B4/8/8/8 w - - 0 1', arrows: [['d4', 'h8'], ['d4', 'a7'], ['d4', 'a1'], ['d4', 'g1']] },
            { text: 'Collect the stars with your bishop.', task: { type: 'stars', piece: 'wb', from: 'c1', stars: ['e3', 'g5', 'd8'] } },
            { text: 'Another set — plan your route!', task: { type: 'stars', piece: 'wb', from: 'f1', stars: ['b5', 'e8', 'h5', 'f3'] } },
          ],
        },
        {
          id: 'queen', title: 'The Queen', steps: [
            { text: 'The <b>queen</b> is the most powerful piece. She moves like a rook <i>and</i> a bishop: any distance in a straight line or diagonally.', fen: '8/8/8/8/3Q4/8/8/8 w - - 0 1', arrows: [['d4', 'd8'], ['d4', 'h8'], ['d4', 'h4'], ['d4', 'g1'], ['d4', 'd1'], ['d4', 'a1'], ['d4', 'a4'], ['d4', 'a7']] },
            { text: 'Collect the stars with your queen.', task: { type: 'stars', piece: 'wq', from: 'd1', stars: ['d6', 'g3', 'b3', 'b8'] } },
          ],
        },
        {
          id: 'king', title: 'The King', steps: [
            { text: 'The <b>king</b> moves one square in any direction. It is the most important piece: if your king is trapped (checkmated), you lose!', fen: '8/8/8/8/3K4/8/8/8 w - - 0 1', arrows: [['d4', 'd5'], ['d4', 'e5'], ['d4', 'e4'], ['d4', 'e3'], ['d4', 'd3'], ['d4', 'c3'], ['d4', 'c4'], ['d4', 'c5']] },
            { text: 'Walk your king to collect the stars.', task: { type: 'stars', piece: 'wk', from: 'e1', stars: ['e2', 'f3', 'f4', 'e5'] } },
          ],
        },
        {
          id: 'knight', title: 'The Knight', steps: [
            { text: 'The <b>knight</b> moves in an "L": two squares in one direction and one square to the side. It is the only piece that can <b>jump over</b> other pieces.', fen: '8/8/8/8/3N4/8/8/8 w - - 0 1', arrows: [['d4', 'e6'], ['d4', 'f5'], ['d4', 'f3'], ['d4', 'e2'], ['d4', 'c2'], ['d4', 'b3'], ['d4', 'b5'], ['d4', 'c6']] },
            { text: 'Hop around and collect the stars.', task: { type: 'stars', piece: 'wn', from: 'b1', stars: ['c3', 'e4', 'g5', 'f7'] } },
            { text: 'Trickier — the knight needs a few hops to reach each star.', task: { type: 'stars', piece: 'wn', from: 'a1', stars: ['b3', 'd4', 'd5', 'h8'] } },
          ],
        },
        {
          id: 'pawn', title: 'The Pawn', steps: [
            { text: 'The <b>pawn</b> moves straight forward one square. On its very first move it may move <b>two squares</b>. Pawns never move backwards.', fen: '8/8/8/8/8/8/4P3/8 w - - 0 1', arrows: [['e2', 'e4']] },
            { text: 'Push the pawn to collect the stars.', task: { type: 'stars', piece: 'wp', from: 'e2', stars: ['e4', 'e5', 'e7'] } },
            { text: 'Pawns <b>capture diagonally</b>, one square forward. Capture the black pawn!', fen: 'k7/8/8/3p4/4P3/8/8/7K w - - 0 1', task: { type: 'moves', moves: ['e4d5'] } },
            { text: 'When a pawn reaches the last rank it <b>promotes</b> — usually to a queen. You will learn more about this in <i>Special Moves</i>.', fen: 'k7/4P3/8/8/8/8/8/7K w - - 0 1', arrows: [['e7', 'e8']] },
          ],
        },
      ],
    },
    {
      id: 'special', title: 'Special Moves', level: 'Beginner', icon: '♔', color: '#5b8bd6',
      desc: 'Castling, en passant, promotion, check, checkmate and stalemate.',
      lessons: [
        {
          id: 'castling', title: 'Castling', steps: [
            { text: '<b>Castling</b> moves your king two squares toward a rook, and the rook jumps to the other side of the king. It keeps your king safe and brings the rook into play.', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', arrows: [['e1', 'g1'], ['h1', 'f1']] },
            { text: 'You may castle only if the king and that rook have not moved, the squares between them are empty, and the king is not in check and does not pass through an attacked square.' },
            { text: 'Castle <b>kingside</b>: move your king two squares to the right.', fen: 'rnbqk2r/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', task: { type: 'moves', moves: ['e1g1'], hint: 'Drag the king from e1 to g1.' } },
            { text: 'Now castle <b>queenside</b>: the king moves two squares to the left.', fen: 'r3kbnr/ppp1pppp/2nq4/3p1b2/3P1B2/2NQ4/PPP1PPPP/R3KBNR w KQkq - 6 5', task: { type: 'moves', moves: ['e1c1'], hint: 'Drag the king from e1 to c1.' } },
          ],
        },
        {
          id: 'enpassant', title: 'En Passant', steps: [
            { text: 'Black just moved a pawn two squares, landing right beside your pawn. For one move only, you may capture it <b>as if it had moved one square</b>. This is called <b>en passant</b>.', fen: 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3', arrows: [['e5', 'd6', 'blue']] },
            { text: 'Capture en passant!', fen: 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3', task: { type: 'moves', moves: ['e5d6'], hint: 'Move your e5 pawn diagonally to d6.' } },
          ],
        },
        {
          id: 'promotion', title: 'Promotion', steps: [
            { text: 'A pawn that reaches the far side of the board <b>promotes</b> into a queen, rook, bishop or knight. Almost always, choose the queen!', fen: 'k7/4P3/8/8/8/8/8/7K w - - 0 1' },
            { text: 'Promote your pawn to a queen.', fen: 'k7/4P3/8/8/8/8/8/7K w - - 0 1', task: { type: 'moves', moves: ['e7e8q'], hint: 'Push the pawn to e8 and pick the queen.' } },
          ],
        },
        {
          id: 'check', title: 'Check', steps: [
            { text: 'When a king is attacked, it is in <b>check</b>. You must get out of check immediately by moving the king, blocking the attack, or capturing the attacker.', fen: 'k3r3/8/8/8/8/8/3P1P2/4K3 w - - 0 1', arrows: [['e8', 'e1', 'red']] },
            { text: 'Your king is in check! Make a move that gets out of check.', fen: 'k3r3/8/8/8/8/8/3P1P2/4K3 w - - 0 1', task: { type: 'any' } },
            { text: 'Here your king has nowhere to go. <b>Block</b> the check by putting a piece between the rook and your king.', fen: 'k3r3/8/8/8/8/8/3P1P2/3QKB2 w - - 0 1', task: { type: 'moves', moves: ['f1e2|d1e2'], hint: 'Move your bishop or queen to e2.' } },
          ],
        },
        {
          id: 'checkmate', title: 'Checkmate & Stalemate', steps: [
            { text: '<b>Checkmate</b> means the king is in check and there is no way out. Checkmate wins the game!', fen: '3R2k1/5ppp/8/8/8/8/8/6K1 b - - 0 1', arrows: [['d8', 'g8', 'red']] },
            { text: 'Deliver checkmate in one move.', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', task: { type: 'mate', hint: 'The black king is trapped behind its own pawns. Attack the back rank!' } },
            { text: '<b>Stalemate</b> is when the player to move is <i>not</i> in check but has no legal moves. The game is a <b>draw</b>! Here Black has no moves.', fen: 'k7/2Q5/1K6/8/8/8/8/8 b - - 0 1' },
            { text: 'Be careful not to stalemate! Find the checkmate instead.', fen: 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', task: { type: 'mate', hint: 'Check the king along the back rank.' } },
          ],
        },
      ],
    },
    {
      id: 'mates', title: 'Checkmate Patterns', level: 'Intermediate', icon: '♛', color: '#c9a227',
      desc: 'Back-rank mate, the ladder, smothered mate and more.',
      lessons: [
        {
          id: 'backrank', title: 'Back-Rank Mate', steps: [
            { text: 'A king hiding behind its own pawns can be trapped on the <b>back rank</b>. A single rook or queen on that rank is checkmate!', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1' },
            { text: 'Deliver the back-rank mate.', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', task: { type: 'mate' } },
            { text: 'Again — this time with your queen.', fen: '1r4k1/5ppp/8/8/8/8/5PPP/1Q4K1 w - - 0 1', task: { type: 'mate', hint: 'Capture the rook with check!' } },
          ],
        },
        {
          id: 'ladder', title: 'The Ladder Mate', steps: [
            { text: 'Two rooks can push a king to the edge like climbing a <b>ladder</b>: one rook guards a rank while the other gives check on the next one.', fen: '8/8/8/6k1/1R6/8/R7/6K1 w - - 0 1' },
            { text: 'Climb the ladder: check on the 5th rank, then the 6th, 7th and 8th.', fen: '8/8/8/6k1/1R6/8/R7/6K1 w - - 0 1', task: { type: 'moves', moves: ['a2a5', 'g5g6', 'b4b6', 'g6g7', 'a5a7', 'g7g8', 'b6b8'], hint: 'Alternate rooks — each check one rank higher.' } },
          ],
        },
        {
          id: 'scholar', title: "Scholar's Mate", steps: [
            { text: "<b>Scholar's Mate</b> attacks the weak f7 pawn — it is defended only by the king. Play it out as White.", fen: START, task: { type: 'moves', moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'], hint: 'e4, Bc4, Qh5, then Qxf7#.' } },
            { text: 'To <b>defend</b>, Black should guard f7 and block the queen. Here 3...g6 stops the attack. Play the defensive move as Black!', fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', task: { type: 'moves', moves: ['g7g6|d8e7|d8f6'], hint: 'Block the queen with a pawn, or defend f7 with your queen.' } },
          ],
        },
        {
          id: 'smothered', title: 'Smothered Mate', steps: [
            { text: "In a <b>smothered mate</b>, the king is surrounded by its own pieces and a knight delivers checkmate — nothing can block a knight's check!", fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1' },
            { text: 'Smother the king!', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', task: { type: 'mate' } },
          ],
        },
        {
          id: 'kqmate', title: 'Queen & King Mates', steps: [
            { text: 'With help from your king, the queen can checkmate on the edge of the board. Find the mate!', fen: 'k7/8/1K6/8/8/8/8/7Q w - - 0 1', task: { type: 'mate' } },
            { text: 'Another one.', fen: '6k1/8/6K1/8/8/8/8/Q7 w - - 0 1', task: { type: 'mate' } },
            { text: 'And a rook mate with the king\'s help.', fen: '7k/8/6K1/8/8/8/8/R7 w - - 0 1', task: { type: 'mate' } },
          ],
        },
      ],
    },
    {
      id: 'tactics', title: 'Tactics', level: 'Intermediate', icon: '♞', color: '#d0655a',
      desc: 'Forks, pins, skewers and discovered attacks.',
      lessons: [
        {
          id: 'fork', title: 'The Fork', steps: [
            { text: 'A <b>fork</b> attacks two pieces at once. Knights are fantastic forkers!', fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1' },
            { text: 'Fork the king and rook, then win the rook.', fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', task: { type: 'moves', moves: ['d5c7', 'e8d7', 'c7a8'], hint: 'Which square does a knight attack both e8 and a8 from?' } },
          ],
        },
        {
          id: 'pin', title: 'The Pin', steps: [
            { text: 'A <b>pin</b> attacks a piece that cannot move without exposing a more valuable piece behind it. When the piece behind is the king, the pinned piece cannot legally move off the line at all!', fen: '8/7k/8/8/4q3/8/2P5/5BK1 w - - 0 1' },
            { text: 'Pin the black queen to its king. Your bishop is protected by a pawn.', fen: '8/7k/8/8/4q3/8/2P5/5BK1 w - - 0 1', task: { type: 'moves', moves: ['f1d3', 'e4d3', 'c2d3'], hint: 'Put your bishop on the same diagonal as the queen and king.' } },
          ],
        },
        {
          id: 'skewer', title: 'The Skewer', steps: [
            { text: 'A <b>skewer</b> is a reverse pin: you attack a valuable piece, and when it moves away, you capture the piece behind it.', fen: '8/8/8/8/2k4q/8/8/R5K1 w - - 0 1' },
            { text: 'Skewer the king and win the queen.', fen: '8/8/8/8/2k4q/8/8/R5K1 w - - 0 1', task: { type: 'moves', moves: ['a1a4', 'c4d5', 'a4h4'], hint: 'Check the king along the 4th rank.' } },
          ],
        },
        {
          id: 'discovered', title: 'Discovered Attack', steps: [
            { text: 'A <b>discovered attack</b> happens when one piece moves out of the way and reveals an attack by another piece. If the moving piece gives check, it is a deadly <b>discovered attack with check</b>.', fen: '4q1k1/6pp/8/8/4B3/8/8/4R1K1 w - - 0 1', arrows: [['e1', 'e8', 'blue']] },
            { text: 'Move the bishop with check to uncover your rook\'s attack on the queen — then finish the job.', fen: '4q1k1/6pp/8/8/4B3/8/8/4R1K1 w - - 0 1', task: { type: 'moves', moves: ['e4d5', 'g8h8', 'e1e8'], hint: 'Bd5+ attacks the king on g8.' } },
          ],
        },
      ],
    },
    {
      id: 'openings', title: 'Opening Principles', level: 'Intermediate', icon: '♝', color: '#8f6fc7',
      desc: 'Control the center, develop pieces, castle — and three classic openings.',
      lessons: [
        {
          id: 'principles', title: 'The Three Golden Rules', steps: [
            { text: '1. <b>Control the center</b> with pawns (e4, d4).<br>2. <b>Develop</b> knights and bishops toward the center.<br>3. <b>Castle</b> early to keep your king safe.', fen: START, marks: { d4: 'target', e4: 'target', d5: 'target', e5: 'target' } },
            { text: 'Start by grabbing the center with a pawn.', fen: START, task: { type: 'moves', moves: ['e2e4|d2d4'], hint: 'Push the e-pawn or d-pawn two squares.' } },
            { text: 'Develop your kingside knight, then your bishop.', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', task: { type: 'moves', moves: ['g1f3', 'b8c6', 'f1c4|f1b5'], hint: 'Knight to f3, then the bishop to c4 or b5.' } },
            { text: 'Now castle to safety!', fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', task: { type: 'moves', moves: ['e1g1'] } },
          ],
        },
        {
          id: 'italian', title: 'The Italian Game', steps: [
            { text: 'The <b>Italian Game</b> develops quickly and aims the bishop at f7. Play: 1.e4 e5 2.Nf3 Nc6 3.Bc4.', fen: START, task: { type: 'moves', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'] } },
          ],
        },
        {
          id: 'qgambit', title: "The Queen's Gambit", steps: [
            { text: "In the <b>Queen's Gambit</b>, White offers a pawn to win control of the center. Play: 1.d4 d5 2.c4.", fen: START, task: { type: 'moves', moves: ['d2d4', 'd7d5', 'c2c4'] } },
          ],
        },
        {
          id: 'sicilian', title: 'The Sicilian Defense', steps: [
            { text: 'Playing Black against 1.e4? The <b>Sicilian Defense</b> fights for d4 from the side. White opens 1.e4 — answer with 1...c5, then meet 2.Nf3 with 2...d6.', fen: START, orientation: 'b', task: { type: 'moves', color: 'b', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6'] } },
          ],
        },
      ],
    },
    {
      id: 'endgames', title: 'Endgame Essentials', level: 'Advanced', icon: '♚', color: '#4aa3a2',
      desc: 'Opposition, the rule of the square and basic mates.',
      lessons: [
        {
          id: 'opposition', title: 'The Opposition', steps: [
            { text: 'Kings can never stand next to each other. When kings face each other with one square between them, the player who does <b>not</b> have to move has <b>the opposition</b> — the other king must give way.', fen: '8/8/4k3/8/4K3/4P3/8/8 b - - 0 1', marks: { e5: 'bad' } },
            { text: 'With the opposition, your king can escort a pawn to promotion. A king in front of its pawn on the 6th rank wins whoever moves!', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1' },
          ],
        },
        {
          id: 'square', title: 'The Rule of the Square', steps: [
            { text: 'Can the king catch a runaway pawn? Draw a square from the pawn to its promotion rank. If the king can step <b>inside the square</b>, it catches the pawn.', fen: '8/8/8/5k2/P7/8/8/K7 b - - 0 1', marks: { a4: 'target', a8: 'target', e8: 'target', e4: 'target' } },
            { text: 'Black to move: step into the square and the pawn can be caught!', fen: '8/8/8/5k2/P7/8/8/K7 b - - 0 1', orientation: 'w', task: { type: 'moves', color: 'b', moves: ['f5e5', 'a4a5', 'e5d6', 'a5a6', 'd6c7', 'a6a7', 'c7b7', 'a7a8q', 'b7a8'], hint: 'Walk diagonally toward a8: e5, d6, c7, b7 — then capture the new queen.' } },
          ],
        },
        {
          id: 'basicmates', title: 'Mating with Queen or Rook', steps: [
            { text: 'With a queen or rook (plus your king), you can always force checkmate against a lone king: push it to the edge, bring your king close, then deliver mate. Practice it against the bot in <b>Training → Endgame Drills</b>!', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1' },
            { text: 'Finish it off: mate in one.', fen: '1k6/8/1K6/8/8/8/8/3R4 w - - 0 1', task: { type: 'mate' } },
          ],
        },
      ],
    },
  ];
  const ALL = [];
  for (const c of COURSES) for (const l of c.lessons) { l.course = c.id; ALL.push(l); }
  root.Lessons = { COURSES, ALL };
  if (typeof module === 'object' && module.exports) module.exports = root.Lessons;
})(typeof self !== 'undefined' ? self : this);
