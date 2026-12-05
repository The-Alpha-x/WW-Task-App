interface Env {
  FIREBASE_PROJECT_ID: string;
  FIREBASE_SERVICE_ACCOUNT_JSON: string;
  APP_TIME_ZONE?: string;
  APP_BASE_URL: string;
  ALLOWED_ORIGIN?: string;
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  private_key_id?: string;
  token_uri?: string;
}

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

type FirestoreValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { nullValue: null }
  | { timestampValue: string }
  | { mapValue: { fields: Record<string, FirestoreValue> } }
  | { arrayValue: { values?: FirestoreValue[] } };

const cachedAccessTokens = new Map<string, { value: string; expiresAt: number }>();
let cachedServiceAccount: ServiceAccount | null = null;

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const FIRESTORE_SCOPE = "https://www.googleapis.com/auth/datastore";
const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";
const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let cachedFirebaseJwks: JsonWebKey[] = [];
let cachedFirebaseJwksAt = 0;

function json(data: unknown, status = 200, origin = "*"): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Origin",
    },
  });
}

function decodeValue(value: FirestoreValue): unknown {
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("nullValue" in value) return null;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(decodeValue);
  if ("mapValue" in value) return decodeFields(value.mapValue.fields);
  return null;
}

function decodeFields(fields: Record<string, FirestoreValue> = {}): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}

function encodeValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object") return { mapValue: { fields: encodeFields(value as Record<string, unknown>) } };
  return { stringValue: String(value) };
}

function encodeFields(fields: Record<string, unknown>): Record<string, FirestoreValue> {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encodeValue(value)]));
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlDecode(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function signServiceAccountJwt(account: ServiceAccount, scopes: string): Promise<string> {
  const tokenUri = account.token_uri || GOOGLE_TOKEN_URI;
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT", ...(account.private_key_id ? { kid: account.private_key_id } : {}) })));
  const claims = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email,
    sub: account.client_email,
    aud: tokenUri,
    scope: scopes,
    iat: now,
    exp: now + 3600,
  })));
  const unsigned = `${header}.${claims}`;
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(account.private_key.replace(/\\n/g, "\n")),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;
}

async function firebaseJwks(): Promise<JsonWebKey[]> {
  if (cachedFirebaseJwks.length && Date.now() - cachedFirebaseJwksAt < 60 * 60 * 1000) return cachedFirebaseJwks;
  const response = await fetch(FIREBASE_JWKS_URL);
  if (!response.ok) throw new Error("Could not load Firebase token verification keys.");
  const result = await response.json() as { keys?: JsonWebKey[] };
  cachedFirebaseJwks = result.keys ?? [];
  cachedFirebaseJwksAt = Date.now();
  return cachedFirebaseJwks;
}

function parseServiceAccount(env: Env): ServiceAccount {
  if (cachedServiceAccount) return cachedServiceAccount;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON secret is missing.");
  cachedServiceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON) as ServiceAccount;
  if (!cachedServiceAccount.client_email || !cachedServiceAccount.private_key) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.");
  }
  return cachedServiceAccount;
}

async function googleAccessToken(env: Env, scopes: string): Promise<string> {
  const cached = cachedAccessTokens.get(scopes);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.value;
  const account = parseServiceAccount(env);
  const assertion = await signServiceAccountJwt(account, scopes);
  const response = await fetch(account.token_uri || GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const result = await response.json() as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !result.access_token) throw new Error(result.error_description || "Could not obtain Google access token.");
  cachedAccessTokens.set(scopes, { value: result.access_token, expiresAt: Date.now() + (result.expires_in ?? 3600) * 1000 });
  return result.access_token;
}

async function firebaseIdToken(request: Request, env: Env): Promise<{ uid: string; email?: string }> {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1];
  if (!token) throw new HttpError(401, "Sign in is required.");
  try {
    const segments = token.split(".");
    if (segments.length !== 3) throw new Error("Malformed token.");
    const [encodedHeader, encodedPayload, encodedSignature] = segments;
    if (!encodedHeader || !encodedPayload || !encodedSignature) throw new Error("Malformed token.");
    const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(encodedHeader))) as { alg?: string; kid?: string };
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(encodedPayload))) as Record<string, unknown>;
    if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported token algorithm.");
    let keys = await firebaseJwks();
    let jwk = keys.find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid);
    if (!jwk) {
      cachedFirebaseJwksAt = 0;
      keys = await firebaseJwks();
      jwk = keys.find((key) => (key as JsonWebKey & { kid?: string }).kid === header.kid);
    }
    if (!jwk) throw new Error("Unknown token signing key.");
    const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      base64UrlDecode(encodedSignature),
      new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
    );
    const now = Math.floor(Date.now() / 1000);
    const audience = payload.aud;
    if (!valid || payload.iss !== `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}` ||
      !(audience === env.FIREBASE_PROJECT_ID || (Array.isArray(audience) && audience.includes(env.FIREBASE_PROJECT_ID))) ||
      typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128 ||
      typeof payload.exp !== "number" || payload.exp <= now ||
      typeof payload.iat !== "number" || payload.iat > now + 60) {
      throw new Error("Token claims are invalid.");
    }
    return { uid: payload.sub, email: typeof payload.email === "string" ? payload.email : undefined };
  } catch {
    throw new HttpError(401, "Your session is invalid or expired. Please sign in again.");
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function firestoreBase(env: Env): string {
  return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}

async function firestoreRequest<T>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  const token = await googleAccessToken(env, FIRESTORE_SCOPE);
  const response = await fetch(`${firestoreBase(env)}/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Firestore ${response.status}: ${message.slice(0, 500)}`);
  }
  if (response.status === 204) return {} as T;
  return await response.json() as T;
}

async function getDocument(env: Env, path: string): Promise<Record<string, unknown> | null> {
  const token = await googleAccessToken(env, FIRESTORE_SCOPE);
  const response = await fetch(`${firestoreBase(env)}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore read failed (${response.status}).`);
  const document = await response.json() as FirestoreDocument;
  return decodeFields(document.fields);
}

async function listDocuments(env: Env, path: string): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const results: Array<{ id: string; data: Record<string, unknown> }> = [];
  let pageToken = "";
  do {
    const query = new URLSearchParams({ pageSize: "1000" });
    if (pageToken) query.set("pageToken", pageToken);
    const result = await firestoreRequest<{ documents?: FirestoreDocument[]; nextPageToken?: string }>(env, `${path}?${query}`);
    for (const item of result.documents ?? []) {
      const id = item.name.split("/").pop() || "";
      results.push({ id, data: decodeFields(item.fields) });
    }
    pageToken = result.nextPageToken || "";
  } while (pageToken);
  return results;
}

async function queryDocuments(
  env: Env,
  parent: string,
  collectionId: string,
  where: Record<string, unknown>,
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const result = await firestoreRequest<Array<{ document?: FirestoreDocument }>>(env, `${parent}:runQuery`, {
    method: "POST",
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], where } }),
  });
  return result.flatMap((row) => {
    if (!row.document) return [];
    const id = row.document.name.split("/").pop() || "";
    return [{ id, data: decodeFields(row.document.fields) }];
  });
}

async function createOnce(env: Env, id: string, data: Record<string, unknown>): Promise<boolean> {
  const token = await googleAccessToken(env, FIRESTORE_SCOPE);
  const url = `${firestoreBase(env)}/_notificationLocks/${encodeURIComponent(id)}?currentDocument.exists=false`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fields: encodeFields(data) }),
  });
  if (response.status === 409 || response.status === 412) return false;
  if (!response.ok) throw new Error(`Could not create notification lock (${response.status}): ${(await response.text()).slice(0, 300)}`);
  return true;
}

async function sendToUser(env: Env, uid: string, title: string, body: string, url: string, notificationId: string): Promise<number> {
  const devices = await listDocuments(env, `users/${encodeURIComponent(uid)}/devices`);
  let sent = 0;
  for (const device of devices) {
    const token = device.data.token;
    if (device.data.enabled !== true || typeof token !== "string" || !token) continue;
    const accessToken = await googleAccessToken(env, FCM_SCOPE);
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          data: { url, notificationId },
          webpush: {
            notification: { title, body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: notificationId },
            fcmOptions: { link: new URL(url, env.APP_BASE_URL).href },
          },
        },
      }),
    });
    if (response.ok) sent += 1;
    else {
      const failure = await response.text();
      // Remove tokens which FCM has definitively invalidated.
      if (failure.includes("UNREGISTERED") || failure.includes("registration-token-not-registered")) {
        await firestoreRequest(env, `users/${encodeURIComponent(uid)}/devices/${encodeURIComponent(device.id)}?updateMask.fieldPaths=enabled&updateMask.fieldPaths=invalidatedAt`, { method: "PATCH", body: JSON.stringify({ fields: encodeFields({ enabled: false, invalidatedAt: new Date().toISOString() }) }) }).catch(() => undefined);
      }
    }
  }
  return sent;
}

async function saveInbox(env: Env, uid: string, id: string, title: string, body: string, type: string, url: string): Promise<void> {
  await firestoreRequest(env, `users/${encodeURIComponent(uid)}/notifications?documentId=${encodeURIComponent(id)}`, {
    method: "POST",
    body: JSON.stringify({ fields: encodeFields({ title, body, type, url, read: false, createdAt: new Date().toISOString() }) }),
  }).catch(() => undefined);
}

async function notifySharedEntity(env: Env, actorUid: string, entity: "task" | "event", entityId: string, action: "created" | "updated"): Promise<{ recipients: number; devices: number }> {
  const collection = entity === "task" ? "tasks" : "events";
  const source = await getDocument(env, `users/${encodeURIComponent(actorUid)}/${collection}/${encodeURIComponent(entityId)}`);
  if (!source || source.type !== "shared") throw new HttpError(404, "Shared item not found.");
  if (source.updatedBy !== actorUid || (action === "created" && source.createdBy !== actorUid)) {
    throw new HttpError(403, "You are not allowed to send this notification.");
  }

  const lockSource = String(source.updatedAt || source.createdAt || Date.now());
  const lockId = `${entity}_${action}_${actorUid}_${entityId}_${lockSource}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 240);
  if (!(await createOnce(env, lockId, { createdAt: new Date().toISOString(), actorUid, entity, entityId, action }))) {
    return { recipients: 0, devices: 0 };
  }

  const users = await listDocuments(env, "users");
  const title = entity === "task"
    ? action === "created" ? "New shared task" : "Shared task updated"
    : action === "created" ? "New shared event" : "Shared event updated";
  const itemTitle = typeof source.title === "string" ? source.title : "an item";
  const body = entity === "task"
    ? `${itemTitle} ${action === "created" ? "was added to your shared tasks." : "has been updated."}`
    : `${itemTitle} ${action === "created" ? "was added to your shared events." : "has been updated."}`;
  const url = entity === "task" ? `/tasks?task=${encodeURIComponent(entityId)}` : `/events?event=${encodeURIComponent(entityId)}`;
  let recipients = 0;
  let devices = 0;

  for (const user of users) {
    if (user.id === actorUid) continue;
    // Only notify users who actually have the mirrored shared document.
    const mirrored = await getDocument(env, `users/${encodeURIComponent(user.id)}/${collection}/${encodeURIComponent(entityId)}`);
    if (!mirrored || mirrored.type !== "shared") continue;
    const inboxId = `${entity}_${action}_${actorUid}_${entityId}_${lockSource}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 240);
    await saveInbox(env, user.id, inboxId, title, body, `${entity}_${action}`, url);
    const delivered = await sendToUser(env, user.id, title, body, url, inboxId);
    if (delivered > 0) { recipients += 1; devices += delivered; }
  }
  return { recipients, devices };
}

function localParts(date: Date, timeZone: string): { date: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { date: `${value.year}-${value.month}-${value.day}`, hour: Number(value.hour), minute: Number(value.minute) };
}

function localDateTimeToUtc(date: string, time: string, timeZone: string): Date {
  const dateParts = date.split("-").map(Number);
  const timeParts = time.split(":").map(Number);
  const year = dateParts[0] ?? 0;
  const month = dateParts[1] ?? 1;
  const day = dateParts[2] ?? 1;
  const hour = timeParts[0] ?? 0;
  const minute = timeParts[1] ?? 0;
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(guess);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const represented = Date.UTC(Number(value.year), Number(value.month) - 1, Number(value.day), Number(value.hour), Number(value.minute));
  return new Date(guess.getTime() - (represented - guess.getTime()));
}

async function processScheduledReminders(env: Env): Promise<void> {
  const timeZone = env.APP_TIME_ZONE || "Asia/Colombo";
  const now = new Date();
  const local = localParts(now, timeZone);
  const users = await listDocuments(env, "users");

  for (const user of users) {
    if (local.hour === 9 && local.minute < 5) {
      const tasks = await queryDocuments(env, `users/${encodeURIComponent(user.id)}`, "tasks", {
        fieldFilter: { field: { fieldPath: "date" }, op: "EQUAL", value: { stringValue: local.date } },
      });
      for (const task of tasks) {
        const data = task.data;
        if (data.completed === true) continue;
      const lockId = `task_due_${user.id}_${task.id}_${local.date}`;
      if (!(await createOnce(env, lockId, { createdAt: now.toISOString(), uid: user.id, taskId: task.id }))) continue;
      const title = "Task due today";
      const body = `${typeof data.title === "string" ? data.title : "A task"} is scheduled for today.`;
      const url = `/tasks?task=${encodeURIComponent(task.id)}`;
        await saveInbox(env, user.id, lockId, title, body, "task_reminder", url);
        await sendToUser(env, user.id, title, body, url, lockId);
      }
    }

    const tomorrow = new Date(`${local.date}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowDate = tomorrow.toISOString().slice(0, 10);
    const events = await queryDocuments(env, `users/${encodeURIComponent(user.id)}`, "events", {
      compositeFilter: {
        op: "AND",
        filters: [
          { fieldFilter: { field: { fieldPath: "date" }, op: "GREATER_THAN_OR_EQUAL", value: { stringValue: local.date } } },
          { fieldFilter: { field: { fieldPath: "date" }, op: "LESS_THAN_OR_EQUAL", value: { stringValue: tomorrowDate } } },
        ],
      },
    });
    for (const event of events) {
      const data = event.data;
      if (typeof data.date !== "string" || typeof data.time !== "string") continue;
      const startsAt = localDateTimeToUtc(data.date, data.time, timeZone);
      const minutesUntil = (startsAt.getTime() - now.getTime()) / 60_000;
      const reminder = minutesUntil > 0 && minutesUntil <= 5 ? null
        : minutesUntil > 23 * 60 + 55 && minutesUntil <= 24 * 60 ? "24h"
        : minutesUntil > 55 && minutesUntil <= 60 ? "1h" : null;
      if (!reminder) continue;
      const lockId = `event_${reminder}_${user.id}_${event.id}`;
      if (!(await createOnce(env, lockId, { createdAt: now.toISOString(), uid: user.id, eventId: event.id, reminder }))) continue;
      const title = reminder === "24h" ? "Event tomorrow" : "Event starting soon";
      const body = `${typeof data.title === "string" ? data.title : "Your event"} ${reminder === "24h" ? "is happening in 24 hours." : "starts in about one hour."}`;
      const url = `/events?event=${encodeURIComponent(event.id)}`;
      await saveInbox(env, user.id, lockId, title, body, `event_reminder_${reminder}`, url);
      await sendToUser(env, user.id, title, body, url, lockId);
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "*";
    const corsOrigin = allowed === "*" || origin === allowed ? (allowed === "*" ? "*" : origin) : "null";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Vary": "Origin",
    } });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true, service: "witch-woofie-notifications" }, 200, corsOrigin);
    if (request.method !== "POST" || url.pathname !== "/notify") return json({ error: "Not found." }, 404, corsOrigin);
    if (corsOrigin === "null") return json({ error: "Origin not allowed." }, 403, corsOrigin);

    try {
      const identity = await firebaseIdToken(request, env);
      const body = await request.json() as { entity?: string; entityId?: string; action?: string };
      if ((body.entity !== "task" && body.entity !== "event") || typeof body.entityId !== "string" || body.entityId.length > 180 || (body.action !== "created" && body.action !== "updated")) {
        throw new HttpError(400, "Invalid notification request.");
      }
      const result = await notifySharedEntity(env, identity.uid, body.entity, body.entityId, body.action);
      return json({ ok: true, ...result }, 200, corsOrigin);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status, corsOrigin);
      console.error("Notification Worker error:", error);
      return json({ error: "Notification service failed. Check Worker logs." }, 500, corsOrigin);
    }
  },

  async scheduled(_controller: { cron: string; scheduledTime: number }, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void> {
    ctx.waitUntil(processScheduledReminders(env).catch((error) => console.error("Scheduled reminder processing failed:", error)));
  },
};
