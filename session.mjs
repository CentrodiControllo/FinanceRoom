export const IDLE_MS = 5 * 60 * 1000;
export const PIN_COOLDOWN_MS = 15 * 60 * 1000;

export function createSession(key, pin, now = Date.now) {
  let deadline = now() + IDLE_MS;
  let locked = false;
  let failures = 0;
  let blockedUntil = 0;
  let clock = now();
  function check() {
    const current = now();
    if (current < clock || current >= deadline) locked = true;
    clock = current;
    return locked;
  }
  return {
    check,
    touch() {
      if (!check()) deadline = now() + IDLE_MS;
    },
    lock() {
      locked = true;
    },
    unlock(candidate) {
      if (!key || !locked || this.remainingLockMs > 0) return false;
      if (candidate !== pin) {
        if (++failures >= 5) {
          blockedUntil = now() + PIN_COOLDOWN_MS;
          failures = 0;
        }
        return false;
      }
      failures = 0;
      locked = false;
      clock = now();
      deadline = clock + IDLE_MS;
      return true;
    },
    get remainingLockMs() { return Math.max(0, blockedUntil - now()); },
    get key() { return check() ? null : key; },
    clear() {
      key = null;
      pin = null;
      blockedUntil = 0;
      locked = true;
    }
  };
}
