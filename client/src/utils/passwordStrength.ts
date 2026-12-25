export function getPasswordStrengthLabel(password: string): {
  label: string;
  colorClass: string;
} {
  if (password.length === 0) return { label: '', colorClass: '' };
  if (password.length < 8) {
    return { label: 'Too short (min 8 characters)', colorClass: 'text-red-500' };
  }
  if (password.length < 12) {
    return { label: 'Fair (12+ characters recommended)', colorClass: 'text-amber-500' };
  }
  return { label: 'Strong', colorClass: 'text-emerald-500' };
}
