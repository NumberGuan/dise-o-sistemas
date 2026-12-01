import { data, useFetcher, useLocation } from "react-router";
import ModulePageHeader from "~/components/ModulePageHeader";
import { STAFF_ROLES, isStaffRole } from "~/data/staff-roles";
import { MIN_PASSWORD_LENGTH, PASSWORD_LENGTH_HINT, validNewPassword } from "~/data/password-policy";
import { canAccessAccount, hashPassword, mutateUser, verifyPassword } from "~/utils/db.server";
import { restrictTo } from "~/utils/access.server";
import { createUserSession, requireUserAndRole } from "~/utils/session.server";
import { AccountInputError, normalizeAccountEmail, validAccountEmail } from "~/utils/staff-accounts.server";
import type { Route } from "./+types/perfil";

const profileRoles = ["Administrador", ...STAFF_ROLES] as const;
export const middleware = [restrictTo(...profileRoles)];
export const meta: Route.MetaFunction = () => [{ title: "Perfil | Fábrica de Pastas" }];

export async function loader({ request }: Route.LoaderArgs) {
  const { name, email, role } = await requireUserAndRole(request, profileRoles);
  return { name, email, role, passwordChanged: new URL(request.url).searchParams.get("clave") === "actualizada" };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireUserAndRole(request, profileRoles);
  const form = await request.formData();
  const intent = form.get("intent");
  if (intent !== "password" && !(intent === "details" && isStaffRole(user.role))) {
    return data({ error: "La operación no es válida." }, { status: 400 });
  }
  const currentPassword = form.get("currentPassword");
  if (typeof currentPassword !== "string" || !verifyPassword(currentPassword, user.passwordHash)) {
    return data({ error: "La contraseña actual es incorrecta." }, { status: 400 });
  }

  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const email = normalizeAccountEmail(form.get("email"));
  const password = form.get("password");
  if (intent === "details" && (name.length < 2 || name.length > 100 || !validAccountEmail(email))) {
    return data({ error: "Revisá el nombre y el correo electrónico." }, { status: 400 });
  }
  if (intent === "password") {
    if (!validNewPassword(password)) return data({ error: PASSWORD_LENGTH_HINT }, { status: 400 });
    if (password !== form.get("confirmPassword")) return data({ error: "Las contraseñas no coinciden." }, { status: 400 });
  }

  try {
    const updated = await mutateUser(user.id, (current, users) => {
      if (!canAccessAccount(current) || current.passwordHash !== user.passwordHash || current.role !== user.role || current.email !== user.email) {
        throw new AccountInputError("Tu cuenta cambió. Volvé a cargar el perfil.");
      }
      if (intent === "details") {
        if (users.some(account => account.id !== current.id && account.email.toLowerCase() === email)) {
          throw new AccountInputError("El correo ya está en uso.");
        }
        current.name = name;
        current.email = email;
      }
      if (intent === "password" && typeof password === "string") current.passwordHash = hashPassword(password);
    });
    if (intent === "password" || updated.email !== user.email) {
      return await createUserSession(user.id, intent === "password" ? "/perfil?clave=actualizada" : "/perfil", request, updated);
    }
    return { message: "Tus datos se guardaron." };
  } catch (error) {
    if (error instanceof AccountInputError) return data({ error: error.message }, { status: 400 });
    return data({ error: "No pudimos actualizar la cuenta. Intentá nuevamente." }, { status: 500 });
  }
}

const inputClass = "mt-1 block h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm focus:border-amber-600 focus:outline-2 focus:outline-amber-600";
const panelClass = "space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6";
const buttonClass = "rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60";

function CurrentPassword() {
  return <label className="block text-sm font-medium">Contraseña actual
    <input name="currentPassword" type="password" required autoComplete="current-password" className={inputClass} />
  </label>;
}

function Feedback({ result }: { result: ReturnType<typeof useFetcher<typeof action>>["data"] }) {
  if (!result) return null;
  if ("error" in result) return <p role="alert" className="text-sm text-red-700">{result.error}</p>;
  if ("message" in result) return <p role="status" className="text-sm text-emerald-800">{result.message}</p>;
  return null;
}

export default function Perfil({ loaderData }: Route.ComponentProps) {
  const { name, email, role, passwordChanged } = loaderData;
  const details = useFetcher<typeof action>();
  const password = useFetcher<typeof action>();
  const location = useLocation();

  return <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 text-gray-900 sm:px-6 lg:px-8">
    <ModulePageHeader>
      <h1 className="text-2xl font-bold tracking-tight">Perfil</h1>
      <p className="mt-1 text-sm text-gray-600">{role === "Administrador" ? role : `Módulo asignado · ${role}`}</p>
    </ModulePageHeader>
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {role === "Administrador" ? <section className={panelClass} aria-labelledby="profile-details">
        <h2 id="profile-details" className="text-lg font-semibold">Datos de la cuenta</h2>
        <dl className="space-y-3 text-sm">
          <div><dt className="font-medium">Nombre completo</dt><dd className="mt-1">{name}</dd></div>
          <div><dt className="font-medium">Correo electrónico</dt><dd className="mt-1 break-all">{email}</dd></div>
        </dl>
      </section> : <details.Form key={`${name}:${email}`} method="post" action="/perfil" data-confirm-skip className={panelClass} aria-labelledby="profile-details">
        <h2 id="profile-details" className="text-lg font-semibold">Datos de la cuenta</h2>
        <input type="hidden" name="intent" value="details" />
        <label className="block text-sm font-medium">Nombre completo
          <input name="name" defaultValue={name} minLength={2} maxLength={100} autoComplete="name" required className={inputClass} />
        </label>
        <label className="block text-sm font-medium">Correo electrónico
          <input name="email" type="email" defaultValue={email} maxLength={254} autoComplete="email" required className={inputClass} />
        </label>
        <CurrentPassword />
        <Feedback result={details.data} />
        <button className={buttonClass} disabled={details.state !== "idle"}>Guardar datos</button>
      </details.Form>}
      <password.Form key={location.key} method="post" action="/perfil" data-confirm-skip className={panelClass} aria-labelledby="profile-password">
        <h2 id="profile-password" className="text-lg font-semibold">Cambiar contraseña</h2>
        <input type="hidden" name="intent" value="password" />
        <CurrentPassword />
        <label className="block text-sm font-medium">Nueva contraseña
          <input name="password" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={inputClass} />
          <span className="mt-1 block text-xs text-gray-500">{PASSWORD_LENGTH_HINT}</span>
        </label>
        <label className="block text-sm font-medium">Confirmar nueva contraseña
          <input name="confirmPassword" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={inputClass} />
        </label>
        <Feedback result={password.data} />
        {passwordChanged && <p role="status" className="text-sm text-emerald-800">Tu contraseña se actualizó.</p>}
        <button className={buttonClass} disabled={password.state !== "idle"}>Cambiar contraseña</button>
      </password.Form>
    </div>
  </div>;
}
