# Witch-Woofie notification Worker (Firebase Spark compatible)

This Worker sends FCM HTTP v1 notifications and checks reminders on a five-minute Cron Trigger. It does not use Firebase Cloud Functions or require the Firebase Blaze plan. It uses Firebase Authentication ID tokens, Firestore REST, and the FCM HTTP v1 API.

## 1. Firebase setup

1. Keep the Firebase project on the Spark plan.
2. In Firebase Project Settings, copy the **Project ID**, **Web API Key**, **Cloud Messaging Sender ID**, and create/copy the **Web Push certificate key pair** (VAPID public key).
3. Ensure Cloud Messaging API is enabled for the project.
4. Create a service account in Google Cloud IAM for this Worker. Grant only the permissions it needs:
   - Firestore read/write access to the app's Firestore database (for example, `Cloud Datastore User`).
   - Permission to send FCM messages (for example, `Firebase Cloud Messaging API Admin`).
5. Generate a JSON key for that service account. Keep it private; never commit it or put it in the Next.js `NEXT_PUBLIC_*` environment.

## 2. Cloudflare setup

From this directory:

```bash
npm install
npx wrangler login
```

Edit `wrangler.toml`:

- `FIREBASE_PROJECT_ID`: your Firebase project ID.
- `APP_BASE_URL`: the deployed Witch-Woofie origin, e.g. `https://ww-task-app.pages.dev`.
- `ALLOWED_ORIGIN`: the same exact origin (no trailing slash).
- `APP_TIME_ZONE`: `Asia/Colombo` by default.

Add the private service-account JSON as an encrypted secret:

```bash
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
```

Paste the complete JSON file contents when prompted. Deploy:

```bash
npm run deploy
```

The Worker URL will look like `https://witch-woofie-notifications.<your-account>.workers.dev`.

## 3. Frontend environment

Set these values in the Next.js/Cloudflare Pages environment and rebuild the static site:

```env
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_VAPID_KEY=your_web_push_public_vapid_key
NEXT_PUBLIC_NOTIFICATION_WORKER_URL=https://witch-woofie-notifications.<your-account>.workers.dev
```

The existing Firebase API key, auth domain, project ID, and app ID remain unchanged. These are public Firebase web-app configuration values. The service-account key is not public.

## 4. Firestore rules

Publish the project's updated `firestore.rules`. Device registrations and notification inbox entries live below `users/{uid}` and are owner-only under the existing recursive owner rule. `_notificationLocks` is a top-level server-only collection and has no client rule, so browser clients cannot read or write it.

## 5. Current behavior

- A shared task created or edited by the app calls `POST /notify` after Firestore writes succeed.
- A shared event created or edited calls the same endpoint.
- The Worker validates the Firebase ID token against Google's Firebase Secure Token public keys and verifies the shared document's actor fields before sending.
- It sends only to other users that have the mirrored shared document and enabled device tokens.
- The Worker checks task due dates at 09:00 Asia/Colombo on the due date (tasks created after 09:00 will not receive that day's scheduled reminder).
- It checks events 24 hours and one hour before their local date/time.
- Cron runs every five minutes. Delivery is therefore approximate, not exact to the minute.
- Notification inbox records are saved to `users/{uid}/notifications`; the current bell UI is a push settings control, not yet an inbox viewer.

## 6. Mobile support and testing

1. Deploy the Worker and static frontend.
2. Open the deployed app over HTTPS on the mobile device and sign in.
3. Tap the bell and choose **Enable notifications**.
4. For iPhone/iPad, add the PWA to the Home Screen first, launch it from that icon, then enable notifications. iOS/iPadOS 16.4+ supports Web Push for Home Screen web apps.
5. Create a shared test task/event using the other account and confirm the receiving device gets a push.
6. Test scheduled reminders with a test event set about 60 minutes in the future. Remember Cron runs every five minutes.

## Free-tier caveats

FCM is a no-cost Firebase product. The Cloudflare Worker uses Free-plan limits, including the account's request, CPU, subrequest, and Cron limits. Firestore reads/writes still consume the Firebase Spark plan's free quota. This is designed for a small personal app, not unlimited scale. Monitor Firebase and Cloudflare usage; no provider can guarantee $0 if usage exceeds its free limits or if the account's plan terms change.
