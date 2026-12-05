# Deploying AI Home Services on Vercel

Deploy the backend and frontend as separate Vercel projects from the same Git repository.

## Backend project

1. Import the repository in Vercel and set **Root Directory** to `backend`.
2. Keep the detected Express framework and default build settings.
3. Add these Production environment variables:
   - `MONGODB_URI`: MongoDB Atlas connection URI for a replica set.
   - `JWT_SECRET`: a random secret at least 32 characters long.
   - `REDIS_URL`: a Redis connection URI. Realtime events use Redis to reach sockets connected to other function instances.
   - `CRON_SECRET`: a random secret used to authorize the scheduled rematching endpoint.
   - `CLIENT_URL`: the production frontend origin, such as `https://your-site.vercel.app`.
   - `CORS_ORIGIN`: the exact production frontend origin; add trusted preview origins if needed.
4. Add feature-specific values when those features are enabled, such as `GOOGLE_CLIENT_ID`, Safepay credentials, and SMTP settings.
5. Deploy. The backend status endpoint is `/`; the API is under `/api`.

The Vercel project must have `REDIS_URL` configured for authenticated realtime sockets and events. The frontend forces Socket.IO to use WebSockets, and Vercel Cron triggers pending-booking rematching once per day. Vercel Hobby supports daily schedules; more frequent schedules require Pro.

## Frontend project

1. Import the same repository as a second Vercel project and set **Root Directory** to `frontend`.
2. Use the Vite build command `npm run build` and output directory `dist`.
3. Add `VITE_API_URL` with the backend origin and `/api`, for example `https://your-backend.vercel.app/api`.
4. Add `VITE_GOOGLE_CLIENT_ID` if Google sign-in is enabled.
5. Deploy, then update the backend's `CLIENT_URL` and `CORS_ORIGIN` to the frontend's production domain and redeploy the backend.

The frontend's `vercel.json` sends client-side routes back to the Vite app, so direct links such as `/login` and `/payment/result` work.

## Notes

- Vercel provides `NODE_ENV=production`; the backend requires a valid `JWT_SECRET` in that environment.
- Do not use localhost database URLs or example credentials in Vercel settings.
- The database backup endpoints use `mongodump` and local files. Use MongoDB Atlas backups rather than relying on those endpoints in Vercel's ephemeral function filesystem.
- Check the backend project's Runtime Logs if a deployment returns HTTP 500.
