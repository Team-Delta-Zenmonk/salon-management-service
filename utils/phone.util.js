const { parsePhoneNumberFromString } = require("libphonenumber-js");

/**
 * Validates an international phone number (E.164 "+..." via libphonenumber-js).
 */
function isValidInternationalPhone(value) {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || !trimmed.startsWith("+")) return false;

  const parsed = parsePhoneNumberFromString(trimmed);
  return Boolean(parsed && parsed.isValid());
}

/**
 * Normalizes a valid E.164 phone string, or returns the trimmed value.
 */
function normalizePhoneNumber(value) {
  if (!value || typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed) return trimmed;

  if (trimmed.startsWith("+")) {
    const parsed = parsePhoneNumberFromString(trimmed);
    if (parsed && parsed.isValid()) {
      return parsed.number;
    }
  }
  return trimmed;
}

module.exports = {
  isValidInternationalPhone,
  normalizePhoneNumber,
};

