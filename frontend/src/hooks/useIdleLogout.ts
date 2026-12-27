import { useCallback, useEffect, useRef, useState } from "react";

const AUTH_CHANNEL = "sigapra_auth_channel";
const LOGOUT_KEY = "sigapra_force_logout";

interface Options {
  enabled: boolean;
  timeoutMs?: number;
  warningMs?: number;
  isBusy?: boolean;
  onLogout: (reason: string) => void;
}

export function useIdleLogout({
  enabled,
  timeoutMs = 30 * 60 * 1000,
  warningMs = 2 * 60 * 1000,
  isBusy = false,
  onLogout,
}: Options) {
  const [showWarning, setShowWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(warningMs / 1000));

  const warnTimer = useRef<number | null>(null);
  const logoutTimer = useRef<number | null>(null);
  const tickTimer = useRef<number | null>(null);
  const deadline = useRef<number>(0);

  const onLogoutRef = useRef(onLogout);
  const isBusyRef = useRef(isBusy);
  const showWarningRef = useRef(showWarning);

  useEffect(() => {
    onLogoutRef.current = onLogout;
  }, [onLogout]);

  useEffect(() => {
    isBusyRef.current = isBusy;
  }, [isBusy]);

  useEffect(() => {
    showWarningRef.current = showWarning;
  }, [showWarning]);

  const clearTimers = useCallback(() => {
    if (warnTimer.current) window.clearTimeout(warnTimer.current);
    if (logoutTimer.current) window.clearTimeout(logoutTimer.current);
    if (tickTimer.current) window.clearInterval(tickTimer.current);
    warnTimer.current = null;
    logoutTimer.current = null;
    tickTimer.current = null;
  }, []);

  const finishLogout = useCallback(
    (reason: string) => {
      clearTimers();
      setShowWarning(false);
      onLogoutRef.current(reason);
    },
    [clearTimers]
  );

  const resetTimers = useCallback(() => {
    clearTimers();
    setShowWarning(false);
    if (!enabled) return;

    const warnDelay = Math.max(timeoutMs - warningMs, 0);
    deadline.current = Date.now() + timeoutMs;

    warnTimer.current = window.setTimeout(() => {
      setShowWarning(true);
      setSecondsLeft(Math.max(1, Math.ceil((deadline.current - Date.now()) / 1000)));

      tickTimer.current = window.setInterval(() => {
        const sisa = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
        setSecondsLeft(sisa);
        if (sisa <= 0 && tickTimer.current) window.clearInterval(tickTimer.current);
      }, 1000);
    }, warnDelay);

    logoutTimer.current = window.setTimeout(() => {
      if (isBusyRef.current) {
        resetTimers();
        return;
      }
      finishLogout("Sesi berakhir karena tidak ada aktivitas.");
    }, timeoutMs);
  }, [clearTimers, enabled, finishLogout, timeoutMs, warningMs]);

  useEffect(() => {
    if (!enabled) {
      clearTimers();
      setShowWarning(false);
      return;
    }

    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    const onActivity = () => {
      if (!showWarningRef.current) resetTimers();
    };

    resetTimers();
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === LOGOUT_KEY && ev.newValue) {
        finishLogout("Sesi berakhir di tab lain.");
      }
    };
    window.addEventListener("storage", onStorage);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(AUTH_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev.data?.type === "FORCE_LOGOUT") {
          finishLogout(ev.data?.reason || "Sesi berakhir.");
        }
      };
    } catch {}

    return () => {
      clearTimers();
      events.forEach((e) => window.removeEventListener(e, onActivity));
      window.removeEventListener("storage", onStorage);
      if (bc) bc.close();
    };
  }, [clearTimers, enabled, finishLogout, resetTimers]);

  return {
    showWarning,
    secondsLeft,
    stayLoggedIn: resetTimers,
    logoutNow: () => finishLogout("Anda telah logout."),
  };
}
