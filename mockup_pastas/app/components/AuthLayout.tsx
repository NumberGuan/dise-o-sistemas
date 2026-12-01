import { useRef } from "react";
import { Link, useSearchParams } from "react-router";
import AuthDialog, { type AuthMode } from "~/components/AuthDialog";

export default function AuthLayout({ mode }: { mode: AuthMode }) {
  const termsDialog = useRef<HTMLDialogElement>(null);
  const [params] = useSearchParams();
  const isOpen = mode === "register" || params.get("acceso") === "1";
  const redirectTo = params.get("redirectTo");
  const authParams = new URLSearchParams();
  if (redirectTo) authParams.set("redirectTo", redirectTo);
  const closeUrl = `/login${authParams.size ? `?${authParams}` : ""}`;
  authParams.set("acceso", "1");
  const loginUrl = `/login?${authParams}`;
  const registerUrl = `/register?${authParams}`;

  return <main className="auth-page">
    <img className="landing-background" src="/hero-pastas.jpg" alt="" fetchPriority="high" />
    <div className="landing-shade" aria-hidden="true" />
    <div className="landing-shell">
      <header className="landing-header">
        <Link to={closeUrl} className="landing-brand" aria-label="Pasta · Inicio">
          <img src="/logo-pasta.png" alt="Logo de Pasta" />
          <span>Fábrica de pastas<span>El sabor de compartir</span></span>
        </Link>
        <nav aria-label="Navegación principal" className="landing-nav">
          <Link to="/catalogo" className="landing-nav-catalog">Nuestro catálogo</Link>
          <Link to={loginUrl} className="landing-login">Iniciar sesión <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12" /></svg></Link>
        </nav>
      </header>
      <section className="landing-content" aria-labelledby="landing-title">
        <p className="landing-eyebrow"><span aria-hidden="true" /> De nuestra cocina a tu mesa</p>
        <h1 id="landing-title">La buena pasta.<br />Los buenos<br /><em>momentos.</em></h1>
        <p className="landing-description">Hay sabores que nos reúnen. Encontrá tus pastas favoritas y llevá a tu mesa ese sabor que siempre invita a compartir.</p>
        <div className="landing-actions">
          <Link to="/catalogo" className="landing-primary">Explorar catálogo <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6" /></svg></Link>
          <Link to={loginUrl} className="landing-secondary">Iniciar sesión</Link>
        </div>
        <p className="landing-invitation">Elegí lo que te gusta. Nosotros ponemos el sabor.</p>
      </section>
      <footer className="landing-footer">
        <div className="landing-footer-copy">
          <p>Una mesa, muchas historias.</p>
          <span>Pastas · Salsas · Momentos compartidos</span>
        </div>
        <div className="landing-help">
          <button type="button" className="landing-secondary" aria-haspopup="dialog" onClick={() => termsDialog.current?.showModal()}>Términos y Condiciones</button>
          <a href="/manual-de-usuario.pdf" download="Manual de usuario - Fabrica de Pastas.pdf" className="landing-secondary">Manual de Usuario</a>
        </div>
      </footer>
    </div>
    <div className="landing-stamp" aria-hidden="true"><span>El sabor de</span><strong>estar<br />juntos.</strong><span>Fábrica de pastas</span></div>
    <dialog ref={termsDialog} className="auth-dialog landing-terms-dialog" aria-labelledby="landing-terms-title">
      <div className="auth-card">
        <header className="auth-card-title landing-terms-heading">
          <h2 id="landing-terms-title">Términos y Condiciones</h2>
          <button type="button" className="auth-close" aria-label="Cerrar términos y condiciones" onClick={() => termsDialog.current?.close()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>
        <div className="landing-terms-copy">
          <section>
            <h3>Cuenta y acceso</h3>
            <p>Podés explorar el catálogo sin una cuenta. Para confirmar pedidos, guardar favoritos y consultar tus pedidos, ingresá con tu cuenta de cliente. Mantené tus datos de contacto actualizados y tu contraseña en privado.</p>
          </section>
          <section>
            <h3>Catálogo y pedidos</h3>
            <p>Los precios y la disponibilidad que ves corresponden al catálogo de muestra. Antes de confirmar, revisá los productos y las cantidades. El pedido queda registrado como pendiente para que el equipo de Ventas lo gestione.</p>
          </section>
          <section>
            <h3>Entrega y seguimiento</h3>
            <p>Al hacer un pedido, elegí el retiro en local o el envío. Si elegís envío, seleccioná la dirección donde querés recibirlo. Podés consultar el estado en Mis pedidos y editarlo mientras figure como pendiente.</p>
          </section>
          <section>
            <h3>Datos de la cuenta</h3>
            <p>La aplicación usa tus datos de contacto y domicilio para identificar tu cuenta y gestionar pedidos, entregas y facturación. Podés actualizar tus datos desde Mi perfil.</p>
          </section>
        </div>
      </div>
    </dialog>
    <AuthDialog mode={isOpen ? mode : null} loginUrl={loginUrl} registerUrl={registerUrl} closeUrl={closeUrl} redirectTo={redirectTo ?? undefined} />
  </main>;
}
