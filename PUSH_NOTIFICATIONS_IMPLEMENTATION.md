# Witch-Woofie push notification implementation

This update adds a Firebase Cloud Messaging web-push client and a separate Cloudflare Worker sender/scheduler. It is designed to run on Firebase Spark without Firebase Cloud Functions.

## What changed

- Added a mobile notification settings popover to the existing bell button.
- Added browser permission flow, Firebase Messaging token registration, foreground display, and background service worker handling.
- Stores each browser installation at `users/{uid}/devices/{deviceId}`.
- Saves notification inbox records at `users/{uid}/notifications/{notificationId}` (the inbox viewer is a follow-up UI task; the current bell opens push settings).
- Shared task create/update operations call the notification Worker after mirrored Firestore writes complete.
- Shared event create/update operations call the notification Worker after mirrored Firestore writes complete.
- Worker verifies Firebase ID tokens, reads the source shared record, finds other users with the mirrored record, and sends FCM HTTP v1 messages.
- Worker scheduled checks run every five minutes; task due reminders are checked at 09:00 Asia/Colombo, and events receive 24-hour and one-hour reminders.
- Scheduled queries are date-filtered rather than scanning every task/event document.
- Added deployment and Firebase setup instructions in `cloudflare/notifications/README.md` and `FIREBASE_SETUP.md`.

## Required configuration

Frontend build environment:

```env
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_VAPID_KEY=
NEXT_PUBLIC_NOTIFICATION_WORKER_URL=
```

Cloudflare Worker configuration and secrets are documented in `cloudflare/notifications/README.md`. Do not put the service-account JSON in the frontend or commit it.

## Not deployed yet

The source code is prepared, but it has not been deployed to your Firebase or Cloudflare accounts. You must configure the Firebase sender/VAPID values, add the Worker service-account secret, deploy the Worker, and rebuild/redeploy the static Next.js site.

## Validation performed

- Worker TypeScript strict check passed using the Web Worker type libraries available in the local TypeScript compiler.
- Changed frontend TypeScript/TSX files passed TypeScript syntax transpilation.
- `public/firebase-messaging-sw.js` passed `node --check`.
- Full Next.js typecheck/build could not be completed in this environment because `npm ci` timed out and the dependency installation did not complete. Run `npm ci`, `npm run typecheck`, and `npm run build` locally before deploying.

## iPhone and iPad support

The same Firebase Cloud Messaging Web SDK and Cloudflare Worker sender support iOS/iPadOS Web Push. No native iOS app or Apple Developer account is required for PWA web push.

Requirements:

- iOS/iPadOS 16.4 or later.
- Serve the app over HTTPS.
- Keep `manifest.webmanifest` configured with `display: "standalone"` (already configured).
- The user must add Witch-Woofie to the Home Screen and launch it from that icon. A normal Safari tab cannot receive iOS Home Screen web push.
- Request notification permission only from a direct user action, such as tapping **Enable notifications**.

User setup on iPhone:

1. Open the Witch-Woofie URL in Safari.
2. Tap Share → Add to Home Screen → Add.
3. Launch Witch-Woofie from the new Home Screen icon.
4. Sign in, open notification settings, and tap Enable notifications.
5. Accept the iOS notification permission prompt.
6. Send a test notification and verify it appears on the Lock Screen or in Notification Center.

The frontend now detects an iPhone/iPad browser tab and explains that installation is required before requesting permission. iPadOS desktop-class user agents are also detected.

Apple's documentation: https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers

