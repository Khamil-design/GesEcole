// Validation helpers synced verbatim with firebase-blueprint.json constraints

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const MONTH_REGEX = /^[0-9]{4}-[0-9]{2}$/;

export function makeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'doc';
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`.slice(0, 120);
}

export function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function cleanOptionalStr(val: string | undefined | null, maxLen: number): string | undefined {
  const s = (val ?? '').trim().slice(0, maxLen);
  return s.length > 0 ? s : undefined;
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length >= 3 && trimmed.length <= 180 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function sanitizeCardBrand(cardNumber: string): string {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.startsWith('4')) return 'Visa';
  if (/^5[1-5]/.test(digits) || /^2[2-7]/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Carte bancaire';
}

export function maskCardNumber(cardNumber: string): string {
  const digits = cardNumber.replace(/\D/g, '');
  const last4 = digits.slice(-4).padStart(4, '0');
  return `${sanitizeCardBrand(digits)} •••• ${last4}`;
}

export function maskPhoneNumber(phone: string): string {
  const clean = phone.trim().replace(/\s+/g, ' ');
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, Math.min(4, clean.length - 4))} •••• ${clean.slice(-4)}`;
}
