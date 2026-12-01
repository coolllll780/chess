# Chess Arena

The Chess Arena frontend is hosted from this repository. The live multiplayer API is deployed at `https://chess-arena-api.joel-robinson.workers.dev` with Cloudflare Durable Objects and D1.

## Play
Open the GitHub Pages site for this repository. Create a room and share its six-character code with a friend, or join their room. Both players need the site open at the same time.

## Included
- Standard chess rules in the browser via chess.js: legal moves, castling, en passant, promotion, checkmate, stalemate and draw rules.
- Six-character private room codes.
- Real-time two-player WebSocket rooms and chat.
- Room state synchronisation and turn checks on the server.
- ELO rating updates (K=24), player statistics and global leaderboard stored in D1.
- Rotatable Three.js 3D chessboard.
- Responsive dark interface.

## Backend source
- `worker/src/index.js` — Cloudflare Worker and Durable Object room server.
- `worker/schema.sql` — D1 player ratings schema.
- `worker/wrangler.jsonc` — Wrangler deployment configuration.
