/* Netlify Function: serves every /api/* request for Chess World. Data lives in Netlify Blobs. */
import { getStore } from '@netlify/blobs';
import { createApi, blobsAdapter } from '../lib/api.mjs';

export default async (req, context) => {
  const store = blobsAdapter(getStore({ name: 'chess-world', consistency: 'strong' }));
  const handle = createApi(store, { corsOrigin: process.env.CORS_ORIGIN || '', feedbackUrl: process.env.FEEDBACK_WEBHOOK_URL || '' });
  return handle(req, { ip: context && context.ip });
};

export const config = { path: '/api/*' };
