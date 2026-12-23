/** Mirrors the Supabase Auth policy: 10+ characters with upper, lower, digit and symbol. */
export const PASSWORD_RULES = "At least 10 characters, with an uppercase letter, a lowercase letter, a digit and a symbol.";

export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return "Use at least 10 characters.";
  if (pw.length > 72) return "Use at most 72 characters.";
  if (!/[a-z]/.test(pw)) return "Add a lowercase letter.";
  if (!/[A-Z]/.test(pw)) return "Add an uppercase letter.";
  if (!/[0-9]/.test(pw)) return "Add a digit.";
  if (!/[^A-Za-z0-9]/.test(pw)) return "Add a symbol.";
  return null;
}
