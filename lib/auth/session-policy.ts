export function sessionPolicy() {
  const seconds = (name: string, fallback: number) => {
    const raw = process.env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 60 || value > 365 * 86400) throw new Error(`${name} must be an integer between 60 and 31536000 seconds.`);
    return value;
  };
  return {
    absolute: seconds('AUTH_SESSION_MAX_AGE_SECONDS', 7 * 86400),
    idle: seconds('AUTH_SESSION_IDLE_SECONDS', 2 * 3600),
    rememberedIdle: seconds('AUTH_SESSION_REMEMBER_IDLE_SECONDS', 86400),
  };
}
