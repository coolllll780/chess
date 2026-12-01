# Chess Arena

A dark-themed multiplayer chess website with private room codes, a 2D/3D board, standard chess rules, and server-side ELO ratings.

## Deploy the complete website

The root `index.html` is the frontend. The `worker/` directory contains the Cloudflare Worker, Durable Object room server, and D1 schema. The Worker serves the root website files as static assets, so the site and multiplayer API share one origin.

1. Install Node.js, then open a terminal in `worker/`.
2. Run `npm install`.
3. Create a D1 database: `npx wrangler d1 create chess-arena`.
4. Copy the database ID from the command output into `worker/wrangler.jsonc`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
5. Initialise the remote database: `npx wrangler d1 execute chess-arena --remote --file=./schema.sql`.
6. Deploy from `worker/` with `npx wrangler deploy`.
7. Open the Worker URL printed by Wrangler.

## Included

- Full standard chess legality via chess.js: castling, en passant, promotion, checkmate, stalemate and draw rules.
- Six-character private room codes.
- Live two-player WebSocket rooms and room chat.
- Server-validated moves.
- ELO rating updates (K=24), player stats and a global D1 leaderboard.
- 2D board and rotatable 3D board powered by Three.js.
- Responsive dark UI.

## Planned next

Quick matchmaking, Chess960, bullet clocks, tournaments, friend lists, and additional chess variants are not enabled in this first build yet.
