# Showgraphy

Showgraphy is a TypeScript MERN app for keeping a personal record of the movies and shows you watch. It supports library statuses and episode progress, custom collections, share links, personal and community ratings, privacy-aware profiles, and viewing statistics.

The UI direction and screen references are maintained in the private Google Stitch project **Showgraphy Cinematic Dashboard** (`projects/4332847054380189031`). The local functional pages follow its Archival Journal design system.

## Local setup

Requirements: Node.js 20.19+ or 22.12+, npm, and a MongoDB database. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`. Put the MongoDB connection string in `MONGODB_URI`. Generate separate random values for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CSRF_SECRET` before running locally. `.env` files are ignored by Git.

Set `VITE_SITE_URL` in `client/.env` to the canonical deployed origin before a production build so share metadata points to the right site.

```powershell
npm install
npm run dev
```

The Vite app runs at `http://localhost:5173`; the API runs at `http://localhost:5000/api`. In development, Vite proxies HTTP `/api` requests to the API. Other LAN devices can use `http://<your-computer-LAN-IP>:5173`; for Global Chat, set `VITE_SOCKET_URL=http://<your-computer-LAN-IP>:5000` and allow inbound TCP port 5000 through the computer firewall as well. Leave `VITE_API_BASE_URL` blank for the proxied HTTP setup. Build with `npm run build`, typecheck with `npm run typecheck`, and run automated tests with `npm test`.

The public landing page runs without a database. The root dev command keeps Vite running even when the API stops for missing MongoDB or secrets; use `npm run dev:web` to run only the UI. Sign-in and account features require the API configuration above.

## Production deployment: Vercel and Himalayan Host

Vercel serves the React client at `https://www.showgraphy.com`. A managed Node.js app on Himalayan Host serves the HTTP API and Socket.IO at `https://api.showgraphy.com`. The Vercel `/api` rewrite sends browser API calls to that backend while keeping them same-origin for refresh-cookie handling. Chat and social sockets connect directly to the API domain.

### One-time Himalayan Host setup

1. Point `api.showgraphy.com` to the Himalayan Host account and enable HTTPS for it. In DirectAdmin, create a production Node.js application for that hostname. Use the Node version shown as recommended in the panel, set the application root to the backend directory, and use `passenger.cjs` as the startup file. The app listens on `process.env.PORT`.
2. Add the backend's production environment variables in the Node.js application settings, not in Git. At minimum, configure the MongoDB URI, separate JWT and CSRF secrets, the Google OAuth client, `FRONTEND_URL=https://www.showgraphy.com`, `CLIENT_URL=https://www.showgraphy.com`, and `CORS_ORIGINS=https://www.showgraphy.com,https://showgraphy.com`. Keep Google OAuth on the same browser hostname as sign-in: set `GOOGLE_CALLBACK_URL=https://www.showgraphy.com/api/auth/google/callback` and register that exact redirect URI in Google Cloud Console. Vercel proxies the callback to the Himalayan backend; this keeps the temporary OAuth state cookie on the same hostname. Set `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=lax`.
3. Create a sender mailbox such as `no-reply@showgraphy.com` in DirectAdmin's E-mail Accounts page. Use the server name, port, and encryption shown in its mail-client configuration. The expected domain mail host is `mail.showgraphy.com`; if the panel confirms port 587 with STARTTLS, set `SMTP_PORT=587` and `SMTP_SECURE=false`. Set `SMTP_USER` to the full mailbox address, `SMTP_PASS` to that mailbox's password, and `SMTP_FROM="Showgraphy <no-reply@showgraphy.com>"`. Set `EMAIL_PROVIDER=smtp`; this makes OTP, verification, and recovery mail use Himalayan SMTP even if old Resend keys are present.

### Automatic backend updates from GitHub

The `Deploy Himalayan backend` GitHub Actions workflow deploys the backend after a change is merged to `main`. It sends the tracked `server/` files over SSH, installs dependencies, builds TypeScript, and restarts Passenger. To enable it once, create the Node.js app above, then add these repository Actions variables and secrets in GitHub:

- Variables: `HIMALAYAN_SSH_HOST`, `HIMALAYAN_SSH_USER`, `HIMALAYAN_SSH_PORT` (usually `22`), `HIMALAYAN_APP_ROOT` (the absolute application-root path from DirectAdmin), and `HIMALAYAN_NODE_ACTIVATE` (the exact environment activation command shown by the Node.js panel).
- Secrets: `HIMALAYAN_SSH_KEY` (the private key whose public key is authorized for this hosting account) and `HIMALAYAN_SSH_KNOWN_HOSTS` (the verified SSH host key).

After that setup, backend changes merged to `main` deploy automatically; there is no recurring File Manager upload. Changes in a pull request do not replace production until that pull request is merged. If SSH is unavailable on the hosting plan, use DirectAdmin's Node.js app actions to install, build, and restart after uploading changes.

The host's documentation describes managed Node.js applications and Passenger restarts, but does not explicitly promise WebSocket upgrades for every shared plan. After the first deploy, confirm that the Socket.IO WebSocket handshake works on this account. HTTP `/health` alone does not verify chat. If the host blocks WebSockets, ask Himalayan Host whether the plan supports Socket.IO upgrades or use a plan that does.

The socket handshake sends the short-lived access JWT in Socket.IO's auth payload; it never exposes the refresh cookie to JavaScript. On token expiry, the client rotates the HttpOnly cookie through the same-origin `/api/auth/refresh` route, then reconnects. Presence and live broadcasts are in process memory, so keep one backend instance unless a shared Socket.IO adapter and presence storage are added. Each user can hold up to five chat tabs; sends are limited to five messages per 10 seconds and 20 per minute.

HTTP API: `GET /api/chat/messages?limit=50&before=<id>` returns recent or older history; `after=<id>` returns newer messages after reconnect. `POST /api/chat/messages/:id/report` files a report. Client socket events are `chat:send`, `chat:delete`, and `chat:typing`; server events are `chat:message`, `chat:presence`, `chat:typing`, and `chat:auth-expired`. Messages persist in MongoDB and use a unique author/client-message ID index for retry deduplication.

## Optional integrations

- **TMDB catalog and ratings:** set `TMDB_API_KEY` or `TMDB_READ_ACCESS_TOKEN` on the server. Search and detail metadata, community vote averages, and vote counts are fetched by the API. The browser never receives the key.
- **AniList:** configure `ANILIST_GRAPHQL_URL`. Anime metadata, average and mean scores, and AniList popularity are fetched through the public GraphQL API; AniList client credentials are not needed for public data.
- **Provider credits:** TMDB attribution is included in the app footer. TMDB requires its logo and the notice that the product is not endorsed or certified by TMDB.
- **Google sign-in:** set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL`. For LAN devices, Google requires a public HTTPS callback host, and its exact callback URI must be registered in the OAuth client. Add that host as `FRONTEND_URL` too. The app forwards the browser host through Vite and returns the OAuth result to the same host.
- **Email:** Himalayan-hosted SMTP is selected with `EMAIL_PROVIDER=smtp` and sends registration OTPs, email verification links, and password recovery codes. Keep mailbox credentials in the DirectAdmin app environment, never in Git. Resend remains an optional provider only when `EMAIL_PROVIDER=resend` is selected. Recovery requests do not reveal whether an account exists.

## Security and data

Passwords use Argon2id. Access JWTs stay in memory in the browser. A rotated refresh JWT is stored only as an HttpOnly cookie, with its hash and session family stored in MongoDB. Cookie writes use same-site controls, CORS allowlisting, and a double-submit CSRF token. Account-owned library entries, lists, ratings, privacy settings, and shares are scoped server-side. Share secrets are random and only their hashes are stored.

Use HTTPS, production secrets, a restricted MongoDB user, and a production origin allowlist before deployment. Set `COOKIE_SECURE=true` in production.

## Project map

`client/` contains the responsive React app. `server/` contains the Express API, Mongoose models, provider adapters, auth, and routes. `docs/architecture.md`, `docs/database-schema.md`, `docs/api-documentation.md`, `docs/security.md`, and `docs/design-system.md` cover implementation details.

## Current service boundaries

Core tracking and manual entries do not depend on a catalog provider. Missing TMDB credentials disable TMDB-backed catalog search. AniList public catalog lookup remains available through its GraphQL endpoint. MongoDB is required for API startup.
