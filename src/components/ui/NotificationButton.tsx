"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, CheckCircle2, Loader2, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { enablePushNotifications, disablePushNotifications, initializeForegroundNotifications } from "@/lib/notifications/client";
import { IconButton } from "./IconButton";
import type { IconButtonProps } from "./IconButton";
import { cn } from "@/lib/cn";

export interface NotificationButtonProps extends Omit<IconButtonProps, "icon" | "label" | "variant"> {
  hasUnread?: boolean;
  label?: string;
}

export function NotificationButton({ hasUnread = false, label = "Notifications", className, ...rest }: NotificationButtonProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    const registered = window.localStorage.getItem(`ww-push-enabled:${user.uid}`) === "true";
    const allowed = "Notification" in window && Notification.permission === "granted";
    setEnabled(registered && allowed);
    if (registered && allowed) void initializeForegroundNotifications().catch(() => undefined);
  }, [user]);

  const handleEnable = async () => {
    if (!user || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await enablePushNotifications(user);
      setEnabled(true);
      setMessage("Notifications are enabled on this device.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enable notifications.");
    } finally { setBusy(false); }
  };

  const handleDisable = async () => {
    if (!user || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await disablePushNotifications(user);
      setEnabled(false);
      setMessage("Push notifications were disabled on this device.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disable notifications.");
    } finally { setBusy(false); }
  };

  return (
    <span className="relative inline-flex shrink-0">
      <IconButton
        icon={Bell}
        variant="dark"
        label={label}
        className={cn(className)}
        onClick={() => { setOpen((value) => !value); setError(""); setMessage(""); }}
        aria-expanded={open}
        aria-haspopup="dialog"
        {...rest}
      />
      {hasUnread && <span aria-hidden="true" className="pointer-events-none absolute right-3 top-3 h-3 w-3 rounded-full border-2 border-surface bg-lime" />}
      {open && (
        <div role="dialog" aria-label="Push notification settings" className="absolute right-0 top-12 z-[70] w-[min(19rem,calc(100vw-2rem))] rounded-xl border border-glass-border/20 bg-surface p-4 text-on-dark shadow-glass">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Push notifications</p>
              <p className="mt-1 text-xs text-on-dark-muted">This device only</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close notification settings" className="rounded-full p-1 text-on-dark-muted hover:bg-surface-raised"><X size={16} /></button>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-surface-raised p-3">
            {enabled ? <CheckCircle2 className="text-lime" size={18} /> : <BellOff className="text-on-dark-muted" size={18} />}
            <span className="text-sm">{enabled ? "Notifications enabled" : "Notifications not enabled"}</span>
          </div>
          {message && <p role="status" className="mt-3 text-xs text-lime">{message}</p>}
          {error && <p role="alert" className="mt-3 text-xs text-danger">{error}</p>}
          {!enabled ? (
            <button type="button" onClick={() => void handleEnable()} disabled={busy || !user} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-lime px-4 py-3 text-sm font-semibold text-[#101113] transition-opacity disabled:opacity-60">
              {busy && <Loader2 size={16} className="animate-spin" />} Enable notifications
            </button>
          ) : (
            <button type="button" onClick={() => void handleDisable()} disabled={busy || !user} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg border border-glass-border/20 px-4 py-3 text-sm font-semibold text-on-dark transition-colors hover:bg-surface-raised disabled:opacity-60">
              {busy && <Loader2 size={16} className="animate-spin" />} Disable on this device
            </button>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-on-dark-muted">On iPhone, add Witch-Woofie to your Home Screen first, then enable notifications here.</p>
        </div>
      )}
    </span>
  );
}
