/**
 * Vercel Function entry point. vercel.json sends every /api/* and /media/* request here,
 * and the Express app in server/index.js handles it (connecting to Turso on first use).
 * Locally you don't need this file: "npm run dev" runs server/index.js directly.
 */
import app from '../server/index.js';

export default app;
