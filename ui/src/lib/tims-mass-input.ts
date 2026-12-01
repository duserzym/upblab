// Drafts keep the dot even with no decimal digits, so an inherited integer is
// never mistaken for a reading. Stored whole-only readings are left untouched.
export function massParts(value: string, defaultWhole = '0') {
  if (!value) return { whole: defaultWhole, decimal: '' };
  const dot = value.indexOf('.');
  return dot < 0 ? { whole: value, decimal: '' } : { whole: value.slice(0, dot), decimal: value.slice(dot + 1) };
}

export function massDraft(whole: string, decimal: string) {
  return `${whole}.${decimal}`;
}

export function inheritedMassDraft(reading: string) {
  return reading ? massDraft(massParts(reading).whole, '') : '';
}

// Only an explicit, complete decimal reading replaces both parts on paste.
// Everything else follows native text editing, including invalid text, which
// must remain invalid rather than being stripped down to apparently valid digits.
export function fullMassPaste(text: string) {
  return /^\d{1,8}\.\d{1,12}$/.test(text) ? text : null;
}
