export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

export function passwordMeetsStrengthRules(password: string): boolean {
  return (
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

export function validateLoginForm(email: string, password: string): string | null {
  if (!isValidEmail(email)) {
    return "Enter a valid email address.";
  }
  if (password.length === 0) {
    return "Enter your password.";
  }
  return null;
}

export function validateRegisterForm(email: string, password: string, name: string): string | null {
  if (!isValidEmail(email)) {
    return "Enter a valid email address.";
  }
  if (!passwordMeetsStrengthRules(password)) {
    return "Password must be at least 8 characters and contain an uppercase letter, a lowercase letter, a digit, and a symbol.";
  }
  if (name.trim().length < 1 || name.trim().length > 200) {
    return "Enter your name.";
  }
  return null;
}
