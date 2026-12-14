/**
 * A US phone number in E.164 form, like +12125550123, or null when the text isn't one. Accepts the
 * usual ways people type one: (212) 555-0123, 212-555-0123, +1 212 555 0123.
 * @param {string} text
 */
export function normalizeUsPhoneNumber(text) {
  if (!/^[\d\s()+.-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  // A US area code and exchange never start with 0 or 1.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) return null;
  return `+1${national}`;
}
