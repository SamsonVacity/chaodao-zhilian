/**
 * 密码强度校验器
 * 规则：≥8位，含大写+小写+数字
 */
export interface PasswordValidation {
  valid: boolean;
  errors: string[];
}

export function validatePassword(password: string): PasswordValidation {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push('密码至少 8 位');
  }
  if (password.length > 128) {
    errors.push('密码不能超过 128 位');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('密码需包含至少一个大写字母');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('密码需包含至少一个小写字母');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('密码需包含至少一个数字');
  }
  if (/\s/.test(password)) {
    errors.push('密码不能包含空格');
  }

  return { valid: errors.length === 0, errors };
}
