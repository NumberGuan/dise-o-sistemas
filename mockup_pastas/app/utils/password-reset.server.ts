import { createHash, randomBytes } from "node:crypto";
import { withEmployees } from "~/data/employees.server";
import { canAccessAccount, getUserByEmail, getUsers, hashPassword, mutateUser, type User } from "./db.server";
import { clearLoginAttempts } from "./login-attempts.server";
import { hasActiveEmployeeAccount } from "./session.server";
import { PASSWORD_LENGTH_HINT, validNewPassword } from "~/data/password-policy";

const resetLifetime = 30 * 60 * 1000;
const resendDelay = 60 * 1000;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const invalidLink = "El enlace venció o ya se usó. Solicitá uno nuevo.";
const incorrectEmail = "Correo electrónico incorrecto.";

export class PasswordResetError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function withActiveAccount<T>(account: User, error: PasswordResetError, operation: () => Promise<T>) {
  if (!account.employeeId) return operation();
  return withEmployees(async employees => {
    if (!employees.some(employee => employee.id === account.employeeId && employee.status === "Activo")) throw error;
    return operation();
  });
}

export async function sendPasswordReset(email: string) {
  const account = await getUserByEmail(email);
  const unavailable = new PasswordResetError(incorrectEmail, 400);
  if (!account || !canAccessAccount(account) || !await hasActiveEmployeeAccount(account)) throw unavailable;

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RECOVERY_EMAIL_FROM?.trim();
  const origin = process.env.APP_ORIGIN?.trim();
  if (!apiKey || !from || !origin) throw new PasswordResetError("El envío de correos de recuperación no está disponible por el momento.", 503);
  const base = new URL(origin);
  if (base.protocol !== "https:" && (process.env.NODE_ENV === "production" || base.protocol !== "http:")) {
    throw new Error("Origen de recuperación inválido");
  }

  const token = randomBytes(32).toString("hex");
  const hash = tokenHash(token);
  const link = new URL("/recuperar-contrasena", base.origin);
  link.searchParams.set("token", token);

  let previous: User["passwordReset"];
  await withActiveAccount(account, unavailable, () => mutateUser(account.id, current => {
    if (current.email !== email || current.passwordHash !== account.passwordHash || current.role !== account.role || !canAccessAccount(current)) {
      throw unavailable;
    }
    const now = Date.now();
    previous = current.passwordReset;
    if (previous && previous.expiresAt > now + resetLifetime - resendDelay) {
      throw new PasswordResetError("Ya solicitaste un enlace. Esperá un minuto antes de volver a pedirlo.", 429);
    }
    current.passwordReset = { tokenHash: hash, expiresAt: now + resetLifetime };
  }));

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [email], subject: "Restablecé tu contraseña · Fábrica de Pastas",
        text: `Abrí este enlace para elegir una nueva contraseña: ${link.href}\n\nEl enlace vence en 30 minutos y se usa una sola vez. Si no pediste el cambio, podés ignorar este correo.`,
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error("El proveedor rechazó el correo");
  } catch {
    await mutateUser(account.id, current => {
      if (current.passwordReset?.tokenHash !== hash) return;
      if (previous && previous.expiresAt > Date.now()) current.passwordReset = previous;
      else delete current.passwordReset;
    });
    throw new PasswordResetError("No pudimos enviar el correo. Intentá nuevamente más tarde.", 503);
  }
}

function matchesToken(account: User, hash: string) {
  return account.passwordReset?.tokenHash === hash && account.passwordReset.expiresAt > Date.now() && canAccessAccount(account);
}

export async function getPasswordResetAccount(token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) return;
  const hash = tokenHash(token);
  const account = (await getUsers()).find(user => matchesToken(user, hash));
  if (account && await hasActiveEmployeeAccount(account)) return account;
}

export async function resetAccountPassword(token: string, password: FormDataEntryValue | null, confirmation: FormDataEntryValue | null) {
  const account = await getPasswordResetAccount(token);
  const invalid = new PasswordResetError(invalidLink, 400);
  if (!account) throw invalid;
  if (!validNewPassword(password)) throw new PasswordResetError(PASSWORD_LENGTH_HINT, 400);
  if (password !== confirmation) throw new PasswordResetError("Las contraseñas no coinciden.", 400);

  const hash = tokenHash(token);
  await withActiveAccount(account, invalid, () => mutateUser(account.id, current => {
    if (!matchesToken(current, hash)) throw invalid;
    current.passwordHash = hashPassword(password);
  }));
  clearLoginAttempts(account.email);
}
