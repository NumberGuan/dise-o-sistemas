import { randomUUID } from "node:crypto";
import { getUsers, hashPassword, mutateUser, saveUser } from "./db.server";
import { isStaffRole } from "~/data/staff-roles";
import type { Employee } from "~/data/employees";
import { PASSWORD_LENGTH_HINT, validNewPassword } from "~/data/password-policy";

export const normalizeAccountEmail = (value: FormDataEntryValue | null) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";
export const validAccountEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
export class AccountInputError extends Error {}

export async function setEmployeeAccountEnabled(employee: Employee, enabled: boolean) {
  const account = (await getUsers()).find(user => user.employeeId === employee.id);
  if (!account || !isStaffRole(account.role)) throw new AccountInputError("El empleado todavía no tiene una cuenta.");
  if (enabled && employee.status !== "Activo") throw new AccountInputError("Activá al empleado para reactivar su cuenta.");
  await mutateUser(account.id, user => {
    if (enabled) delete user.employeeAccountDisabled;
    else user.employeeAccountDisabled = true;
  });
  return enabled ? "La cuenta se reactivó." : "La cuenta se dio de baja.";
}

export async function saveEmployeeAccount(employee: Employee, form: FormData) {
  const email = normalizeAccountEmail(form.get("email"));
  const role = form.get("role");
  const submittedPassword = form.get("password") ?? "";
  const account = (await getUsers()).find(user => user.employeeId === employee.id);
  if (employee.status !== "Activo") throw new AccountInputError("Activá al empleado para gestionar su cuenta.");
  if (!isStaffRole(role)) throw new AccountInputError("Seleccioná un perfil válido.");
  if (!validAccountEmail(email)) throw new AccountInputError("Ingresá un correo electrónico válido.");
  const password = validNewPassword(submittedPassword) ? submittedPassword : null;
  if (password === null && !(account && submittedPassword === "")) {
    throw new AccountInputError(PASSWORD_LENGTH_HINT);
  }

  if (account) {
    await mutateUser(account.id, (current, users) => {
      if (users.some(user => user.id !== current.id && user.email.toLowerCase() === email)) {
        throw new AccountInputError("El correo ya está en uso.");
      }
      current.email = email;
      current.role = role;
      if (password) current.passwordHash = hashPassword(password);
    });
    return "Los cambios de la cuenta se guardaron.";
  }

  if (password === null) throw new AccountInputError(PASSWORD_LENGTH_HINT);
  try {
    await saveUser({ id: randomUUID(), employeeId: employee.id, name: employee.name, role, email, passwordHash: hashPassword(password) });
  } catch (error) {
    if (error instanceof Error && error.message === "User already exists") throw new AccountInputError("El correo ya está en uso.");
    throw error;
  }
  return "La cuenta está habilitada.";
}
