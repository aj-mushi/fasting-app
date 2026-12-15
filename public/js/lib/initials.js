// Two-letter initials for the profile picture placeholder: first letter of the first name and
// of the last name ("Alvin Mushi" -> "AM"). One name gives one letter; no name falls back to the
// first letter of the email.

export function initials(name = '', email = '') {
  const words = String(name).trim().split(/\s+/).filter(Boolean);
  const first = (w) => Array.from(w)[0] ?? '';
  if (words.length >= 2) return (first(words[0]) + first(words.at(-1))).toUpperCase();
  if (words.length === 1) return first(words[0]).toUpperCase();
  return first(String(email).trim()).toUpperCase();
}
