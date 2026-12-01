export const MIN_PASSWORD_LENGTH = 7;
export const PASSWORD_LENGTH_HINT = "La contraseña debe tener más de 6 caracteres.";

export function validNewPassword(password: unknown): password is string {
  return typeof password === "string" && password.length >= MIN_PASSWORD_LENGTH;
}
