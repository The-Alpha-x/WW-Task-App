import { deleteToken, getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { firebaseApp, firestore } from "@/lib/firebase";
import type { User } from "firebase/auth";

const DEVICE_STORAGE_KEY = "ww-push-device-id";
const WORKER_URL = process.env.NEXT_PUBLIC_NOTIFICATION_WORKER_URL;
let foregroundListenerInitialized = false;

function requireMessagingConfig(): { senderId: string; vapidKey: string } {
  const senderId = process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID;
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (!firebaseApp || !firestore || !senderId || !vapidKey || !WORKER_URL) {
    throw new Error("Push notifications are not configured yet. Add the Firebase messaging sender ID, Web Push certificate key, and notification Worker URL.");
  }
  return { senderId, vapidKey };
}

function getDeviceId(): string {
  let id = window.localStorage.getItem(DEVICE_STORAGE_KEY);
  if (!id) {
    id = typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(DEVICE_STORAGE_KEY, id);
  }
  return id;
}

function isIosOrIpados(): boolean {
  // iPadOS can request desktop-class websites and report a Mac platform.
  return /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isInstalledHomeScreenApp(): boolean {
  const standaloneMode = window.matchMedia("(display-mode: standalone)").matches;
  // Safari exposes this non-standard property for installed Home Screen apps.
  const safariStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standaloneMode || safariStandalone;
}

export async function enablePushNotifications(user: User): Promise<void> {
  // iOS/iPadOS only grants Web Push to Home Screen web apps, not ordinary Safari tabs.
  if (isIosOrIpados() && !isInstalledHomeScreenApp()) {
    throw new Error("To enable iPhone notifications, open Witch-Woofie in Safari, tap Share → Add to Home Screen, then launch Witch-Woofie from its Home Screen icon. iOS 16.4 or later is required.");
  }

  if (!window.isSecureContext) {
    throw new Error("Web push notifications require a secure connection. Open Witch-Woofie over HTTPS and try again.");
  }
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !("PushManager" in window)) {
    throw new Error("This browser does not support web push notifications. Try a current browser that supports notifications and service workers.");
  }

  const { senderId, vapidKey } = requireMessagingConfig();

  // Request permission immediately from the user's tap (important for iOS PWA push).
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(permission === "denied"
      ? "Notifications are blocked. Enable them in your browser or device settings."
      : "Notification permission was not granted.");
  }
  if (!(await isSupported())) {
    throw new Error("Push notifications are not supported by this browser. On iPhone, install Witch-Woofie on your Home Screen and use a supported iOS version.");
  }

  const config = firebaseApp!.options;
  const workerUrl = new URL("/firebase-messaging-sw.js", window.location.origin);
  workerUrl.searchParams.set("apiKey", config.apiKey ?? "");
  workerUrl.searchParams.set("authDomain", config.authDomain ?? "");
  workerUrl.searchParams.set("projectId", config.projectId ?? "");
  workerUrl.searchParams.set("appId", config.appId ?? "");
  workerUrl.searchParams.set("messagingSenderId", senderId);

  const registration = await navigator.serviceWorker.register(workerUrl.toString(), { scope: "/" });
  await navigator.serviceWorker.ready;
  const messaging = getMessaging(firebaseApp!);
  const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error("Firebase did not return a device registration token. Please try again.");

  const deviceId = getDeviceId();
  await setDoc(doc(firestore!, "users", user.uid, "devices", deviceId), {
    token,
    enabled: true,
    platform: /iPhone|iPad|iPod/i.test(navigator.userAgent)
      ? "ios"
      : /Android/i.test(navigator.userAgent) ? "android" : "mobile-web",
    userAgent: navigator.userAgent.slice(0, 300),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  window.localStorage.setItem(`ww-push-enabled:${user.uid}`, "true");

  // Foreground messages are surfaced through the service worker too, so the
  // visual behavior is consistent with background delivery.
  await initializeForegroundNotifications();
}

export async function initializeForegroundNotifications(): Promise<void> {
  if (!firebaseApp || foregroundListenerInitialized || !(await isSupported())) return;
  const messaging = getMessaging(firebaseApp);
  foregroundListenerInitialized = true;
  onMessage(messaging, async (payload) => {
    const title = payload.notification?.title ?? "Witch-Woofie";
    const body = payload.notification?.body ?? "You have a new update.";
    const url = payload.data?.url ?? "/";
    const activeRegistration = await navigator.serviceWorker.ready;
    await activeRegistration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url },
      tag: payload.data?.notificationId ?? undefined,
    });
  });
}

export async function disablePushNotifications(user: User): Promise<void> {
  if (!firebaseApp || !firestore || !(await isSupported())) return;
  const messaging = getMessaging(firebaseApp);
  await deleteToken(messaging);
  const deviceId = window.localStorage.getItem(DEVICE_STORAGE_KEY);
  if (deviceId) {
    await deleteDoc(doc(firestore, "users", user.uid, "devices", deviceId)).catch(() => undefined);
  }
  window.localStorage.removeItem(`ww-push-enabled:${user.uid}`);
}

export async function requestServerNotification(
  user: User,
  entity: "task" | "event",
  entityId: string,
  action: "created" | "updated",
): Promise<void> {
  if (!WORKER_URL) return;
  try {
    const idToken = await user.getIdToken();
    const response = await fetch(`${WORKER_URL.replace(/\/$/, "")}/notify`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ entity, entityId, action }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      console.warn("Witch-Woofie notification was not sent:", result?.error ?? response.statusText);
    }
  } catch (error) {
    // Push delivery must never make a task/event save fail.
    console.warn("Witch-Woofie notification request failed:", error);
  }
}
