import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** `throw fail(401, "sign in required")`: Hono answers with `{ error }` as JSON. */
export const fail = (status: ContentfulStatusCode, error: string, code?: string) =>
  new HTTPException(status, { message: error, res: Response.json({ error, ...(code ? { code } : {}) }, { status }) });
