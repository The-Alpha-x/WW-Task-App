# Firebase setup

1. Create a Firebase project and register a web app.
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create user accounts from the Firebase console. This app intentionally has
   no sign-up flow.
4. Copy `.env.example` to `.env.local`, fill in the web app configuration, and
   restart the Next.js server.
5. Create a Cloud Firestore database and publish `firestore.rules`.

The app stores records in Cloud Firestore:

- `users/{uid}` — user profile metadata synced on sign-in (readable by signed-in users for shared-task discovery)
- `users/{uid}/tasks/{taskId}` — tasks (owner-only for individual tasks; mirrored across users for `shared` tasks)
- `users/{uid}/events/{eventId}` — events (owner-only)
- `memories/{memoryId}` — memories (visible to both)
- `budgets/{userId}_{month}` — monthly budget documents containing an `expenses` array (owner-only via `userId`)

Firebase Authentication manages its own session persistence; application task, event, memory, and budget data is stored in Firestore.


## Push notifications (Firebase Spark + Cloudflare Workers)

Push delivery uses Firebase Cloud Messaging (FCM), while a Cloudflare Worker sends messages and runs scheduled reminder checks. Firebase Cloud Functions are not used.

1. In Firebase Project Settings, copy the **Cloud Messaging sender ID** and create/copy the **Web Push certificate key pair** (VAPID public key).
2. Add `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` and `NEXT_PUBLIC_FIREBASE_VAPID_KEY` to the frontend environment.
3. Deploy `cloudflare/notifications` as a Cloudflare Worker using its `wrangler.toml`. Set `FIREBASE_SERVICE_ACCOUNT_JSON` as an encrypted Worker secret; set `FIREBASE_PROJECT_ID` and `APP_TIME_ZONE` as Worker variables. The service account needs permission to read/write Firestore and send FCM messages (Firebase Admin and Cloud Messaging API permissions).
4. Set `NEXT_PUBLIC_NOTIFICATION_WORKER_URL` to the deployed Worker URL and redeploy the static Next.js site.
5. Publish the updated `firestore.rules`. Device tokens and notification inbox documents are owner-only under `users/{uid}`.
6. Open Witch-Woofie on the mobile browser, sign in, tap the bell, and enable notifications. For iPhone, install the PWA on the Home Screen first.

The Worker checks scheduled reminders every five minutes. Task reminders are sent on the task's due date; event reminders are sent 24 hours and one hour before the event (Asia/Colombo by default). Reminder delivery is best-effort and can be delayed by the cron interval. Keep usage within Cloudflare and Firebase free quotas.

## iPhone / iPad PWA push

For iOS/iPadOS 16.4+, users must add Witch-Woofie to the Home Screen from Safari and launch the installed web app before enabling push notifications. Push permission is requested only after the user taps the Enable notifications button. Ordinary Safari tabs do not receive iOS web push.
