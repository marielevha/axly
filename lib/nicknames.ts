export function validNickname(value: unknown): value is string {
  return typeof value === 'string' && (value.trim().length === 0 || value.trim().length >= 2)
    && value.trim().length <= 40 && !/[\u0000-\u001f\u007f]/.test(value);
}
