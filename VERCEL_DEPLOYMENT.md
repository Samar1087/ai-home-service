# Deploying AI Home Services with Vercel Services

The root `vercel.json` defines two services in one Vercel project:

- `backend` serves `/api` requests.
- `frontend` serves all remaining public paths and handles React Router routes.

The browser calls the backend through the public same-origin `/api` route. No service binding is configured: the frontend is a static Vite build, so it cannot consume a runtime-only binding, and the backend does not make HTTP requests to the frontend. The backend's `CLIENT_URL` is used for user-facing email and payment links and must be set to the public deployment origin.

## Required environment variables

Configure these for the Vercel project:

- `MONGODB_URI`: MongoDB Atlas connection URI for a replica set.
- `JWT_SECRET`: a random secret at least 32 characters long.
- `REDIS_URL`: a Redis connection URI for cross-instance realtime events.
- `CRON_SECRET`: a random secret for the scheduled rematching endpoint.
- `CLIENT_URL`: the public frontend origin.
- `CORS_ORIGIN`: the exact frontend origin; add trusted preview origins if needed.

Add feature-specific values when those features are enabled, such as `GOOGLE_CLIENT_ID`, Safepay credentials, and SMTP settings. Do not use localhost URLs or example credentials in production.
For Safepay, set `SAFEPAY_RETURN_URL` to the public API callback URL ending in `/api/payments/safepay/callback`.

## Deploy and test

1. Import the repository once as a Vercel project with Services enabled. Keep the root directory at the repository root so Vercel reads `vercel.json`.
2. Push the changes and deploy. Vercel builds `backend` and `frontend` independently.
3. Add the environment variables above and redeploy after changing them.
4. Visit `/` for the frontend and `/api/health` for the backend health response.
5. Run `vercel dev --local` from the repository root to exercise the service routing locally. The backend requires a reachable MongoDB instance; Redis is optional for local Socket.IO.

Leave `VITE_API_URL` unset in the Vercel project so the frontend uses `/api` on the shared domain. An absolute URL would bypass the service rewrite.

The cron job rematches pending bookings once per day. Vercel Hobby supports daily schedules; more frequent schedules require Pro. MongoDB backup endpoints use `mongodump` and local files, so use MongoDB Atlas backups rather than relying on those endpoints in Vercel's ephemeral function filesystem.
