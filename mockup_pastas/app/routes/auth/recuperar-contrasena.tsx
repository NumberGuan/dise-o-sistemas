import { data, Form, Link, redirect, useNavigation, type MiddlewareFunction } from "react-router";
import { reserveLoginAttempt } from "~/utils/login-attempts.server";
import { PasswordResetError, getPasswordResetAccount, resetAccountPassword, sendPasswordReset } from "~/utils/password-reset.server";
import { normalizeAccountEmail, validAccountEmail } from "~/utils/staff-accounts.server";
import { MIN_PASSWORD_LENGTH, PASSWORD_LENGTH_HINT } from "~/data/password-policy";
import type { Route } from "./+types/recuperar-contrasena";

const protectResetLink: MiddlewareFunction<Response> = async (_context, next) => {
  const response = await next();
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
};

export const middleware = [protectResetLink];
export const meta: Route.MetaFunction = () => [{ title: "Recuperar contraseña | Fábrica de Pastas" }];

export async function loader({ request }: Route.LoaderArgs) {
  const token = new URL(request.url).searchParams.get("token");
  if (token === null) return { mode: "request" } as const;
  const account = await getPasswordResetAccount(token);
  return { mode: account ? "reset" : "invalid" } as const;
}

export async function action({ request }: Route.ActionArgs) {
  const token = new URL(request.url).searchParams.get("token");
  const form = await request.formData();
  try {
    if (token !== null) {
      await resetAccountPassword(token, form.get("password"), form.get("confirmPassword"));
      return redirect("/login?acceso=1&clave=restablecida");
    }
    const email = normalizeAccountEmail(form.get("email"));
    if (!validAccountEmail(email)) return data({ error: "Correo electrónico incorrecto." }, { status: 400 });
    const retryAfter = reserveLoginAttempt(`recovery:${email}`);
    if (retryAfter) {
      return data({ error: "Hubo demasiadas solicitudes. Volvé a intentar en unos minutos." }, {
        status: 429, headers: { "Retry-After": String(retryAfter) },
      });
    }
    await sendPasswordReset(email);
    return { message: "Te enviamos el enlace de recuperación. Revisá tu correo." };
  } catch (error) {
    if (error instanceof PasswordResetError) return data({ error: error.message }, { status: error.status });
    return data({ error: "No pudimos completar la solicitud. Intentá nuevamente más tarde." }, { status: 500 });
  }
}

const inputClass = "mt-1 block h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm focus:outline-2 focus:outline-amber-600";
const buttonClass = "w-full rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60";

export default function RecuperarContrasena({ loaderData, actionData }: Route.ComponentProps) {
  const navigation = useNavigation();
  const pending = navigation.state !== "idle";
  const error = actionData && "error" in actionData ? actionData.error : undefined;
  const message = actionData && "message" in actionData ? actionData.message : undefined;

  return <main className="min-h-dvh bg-amber-50 px-4 py-8 text-gray-900 sm:py-14">
    <section className="mx-auto max-w-md rounded-2xl border border-amber-100 bg-white p-6 shadow-sm sm:p-8">
      <Link to="/login?acceso=1" className="text-sm font-semibold text-amber-800 hover:underline">← Volver a iniciar sesión</Link>
      <h1 className="mt-4 text-2xl font-bold">{loaderData.mode === "reset" ? "Restablecer contraseña" : "Recuperar contraseña"}</h1>
      {loaderData.mode === "invalid" ? <>
        <p role="alert" className="mt-3 text-sm text-red-700">El enlace venció o ya se usó.</p>
        <Link to="/recuperar-contrasena" className="mt-4 inline-block text-sm font-semibold text-amber-800 hover:underline">Solicitar un enlace nuevo</Link>
      </> : <Form method="post" key={loaderData.mode} data-confirm-skip className="mt-5 space-y-4">
        {loaderData.mode === "request" ? <>
          <p className="text-sm text-gray-600">Ingresá el correo asociado a tu cuenta para recibir el enlace de recuperación.</p>
          <label className="block text-sm font-medium">Correo electrónico
            <input name="email" type="email" required maxLength={254} autoComplete="email" className={inputClass}
              aria-invalid={error === "Correo electrónico incorrecto." ? true : undefined} aria-describedby={error ? "recovery-error" : undefined} />
          </label>
        </> : <>
          <label className="block text-sm font-medium">Nueva contraseña
            <input name="password" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={inputClass} />
            <span className="mt-1 block text-xs text-gray-500">{PASSWORD_LENGTH_HINT}</span>
          </label>
          <label className="block text-sm font-medium">Confirmar nueva contraseña
            <input name="confirmPassword" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={inputClass} />
          </label>
        </>}
        {error && <p id="recovery-error" role="alert" className="text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}
        <button disabled={pending} className={buttonClass}>
          {loaderData.mode === "reset" ? "Restablecer contraseña" : pending ? "Enviando…" : "Enviar enlace"}
        </button>
      </Form>}
    </section>
  </main>;
}
