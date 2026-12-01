import { setApiCorsHeaders } from "./_supabase.js";
import { handlePortalAction } from "./_portalHandlers.js";

// Vercel Serverless Function handler for /api/portal-action
export default async function handler(req: any, res: any) {
  setApiCorsHeaders(res, "POST,OPTIONS", req);
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0"
  );

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  return await handlePortalAction(req, res);
}
