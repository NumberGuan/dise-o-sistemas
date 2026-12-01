import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const origin = "https://pastas.example.test";
const password = randomBytes(20).toString("hex");
const markers = {
  sales: "compras@distribuidoraelsol.com.ar",
  staff: "carlos.menem@example.com",
  production: "dejar reposar 20 minutos y laminar",
  maintenance: "PT-AM50-1001",
  purchases: "ventas@molinolaplata.com.ar",
};

test("La compilación de producción aplica los permisos a documentos y datos de navegación", async t => {
  const initialDirectory = process.cwd();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "pastas-seguridad-"));
  process.chdir(directory);
  process.env.NODE_ENV = "production";
  process.env.SESSION_SECRET = randomBytes(32).toString("hex");
  try {
    const { createRequestHandler } = await import("react-router");
    const db = await import("../app/utils/db.server.ts");
    const app = createRequestHandler(await import("../build/server/index.js"), "production");
    const request = (url, { cookie, form, requestOrigin = origin } = {}) => {
      const headers = new Headers();
      if (cookie) headers.set("Cookie", cookie);
      if (form) headers.set("Origin", requestOrigin);
      return app(new Request(new URL(url, origin), { headers, ...(form && { method: "POST", body: new URLSearchParams(form) }) }));
    };
    const login = (email, secret = password) => request("/login", { form: { email, password: secret } });
    const accounts = {
      admin: { role: "Administrador" },
      ventas: { role: "Ventas" },
      produccion: { role: "Producción" },
      compras: { role: "Compras" },
      mantenimiento: { role: "Mantenimiento" },
      cliente: { role: "Cliente" },
      titular: { role: "Cliente", customerOrders: [{
        id: "pedido-titular", number: "PEDIDO-PRIVADO-TITULAR", clientId: "customer-titular",
        kind: "Regular", status: "Pendiente", date: "2026-11-05", deliveryDate: "",
        items: [], subtotal: 0, discount: 0, total: 0, deliveryAddressType: "client", observations: "",
      }] },
    };
    assert.deepEqual(await db.getUsers(), []);
    const passwordHash = db.hashPassword(password);
    const cookies = {};
    for (const [id, account] of Object.entries(accounts)) {
      await db.saveUser({ id, name: id, email: id + "@example.test", passwordHash, ...account });
      const response = await login(id + "@example.test");
      assert.equal(response.status, 302, id);
      const cookie = response.headers.get("Set-Cookie");
      assert.match(cookie, /; Secure/i);
      assert.match(cookie, /; HttpOnly/i);
      cookies[id] = cookie.split(";")[0];
    }

    await t.test("Cada módulo admite solo sus roles y el catálogo permanece público", async () => {
      assert.equal((await request("/catalogo")).status, 200);
      const sections = [
        [["admin", "ventas"], "/ventas", "/ventas/clientes", "/ventas/pedidos", "/ventas/comprobantes", "/ventas/presupuestos", "/ventas/remitos", "/ventas/devoluciones", "/ventas/donacion", "/ventas/caja", "/ventas/recibos"],
        [["admin", "produccion"], "/produccion", "/produccion/productos", "/produccion/materias-primas", "/produccion/ordenes", "/produccion/recetas"],
        [["admin", "mantenimiento"], "/mantenimiento", "/mantenimiento/maquinas", "/mantenimiento/mantenimientos"],
        [["admin"], "/administracion", "/administracion/empleados", "/administracion/catalogos/cargos"],
        [["admin", "ventas", "produccion", "compras", "mantenimiento"], "/perfil"],
        [["admin", "compras"],
          "/compras/proveedores", "/compras/proveedores/nueva", "/compras/proveedores/1", "/compras/proveedores/1/modificar",
          "/compras/ordenes", "/compras/ordenes/nueva", "/compras/ordenes/1", "/compras/presupuesto-proveedor", "/compras/presupuesto-proveedor/1",
          "/compras/remito-proveedor", "/compras/remito-proveedor/1", "/compras/factura-proveedor", "/compras/factura-proveedor/1",
          "/compras/recibo-pago-proveedor", "/compras/recibo-pago-proveedor/1", "/compras/remitos"],
        [["cliente"], "/compras/catalogo", "/compras/carrito", "/compras/favoritos", "/compras/perfil", "/compras/pedidos"],
      ];
      for (const [allowed, ...urls] of sections) {
        for (const url of urls) {
          const anonymous = await request(url);
          assert.equal(anonymous.status, 302, url);
          assert.match(anonymous.headers.get("Location"), /^\/login\?/);
          for (const role of ["admin", "ventas", "produccion", "compras", "mantenimiento", "cliente"]) {
            const response = await request(url, { cookie: cookies[role] });
            assert.equal(response.status, allowed.includes(role) ? 200 : 403, role + " " + url);
            assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
            if (response.body) await response.body.cancel();
          }
        }
      }
      assert.equal((await request("/compras", { cookie: cookies.admin })).status, 200);
      assert.equal((await request("/compras", { cookie: cookies.compras })).status, 200);
      assert.equal((await request("/compras", { cookie: cookies.cliente })).headers.get("Location"), "/compras/catalogo");
      assert.equal((await request("/produccion/maquinas", { cookie: cookies.admin })).headers.get("Location"), "/mantenimiento/maquinas");
      assert.equal((await request("/produccion/maquinas", { cookie: cookies.produccion })).status, 403);
      assert.equal((await request("/produccion/maquinas", { cookie: cookies.cliente })).status, 403);
    });

    await t.test("Los datos y las acciones mantienen los permisos fuera de la interfaz", async () => {
      const paths = [
        ["/ventas/clientes.data", "produccion"],
        ["/compras/proveedores.data", "cliente"],
        ["/administracion/empleados.data", "ventas"],
        ["/compras/perfil.data", "admin"],
      ];
      for (const [url, role] of paths) {
        const response = await request(url, { cookie: cookies[role] });
        assert.equal(response.status, 403, url);
        assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
        const body = await response.text();
        for (const marker of [markers.staff, markers.purchases]) assert.ok(!body.includes(marker));
      }
      const own = await request("/compras/pedidos.data?pedido=pedido-titular", { cookie: cookies.titular });
      assert.equal(own.status, 200);
      assert.match(await own.text(), /PEDIDO-PRIVADO-TITULAR/);
      const other = await request("/compras/pedidos.data?pedido=pedido-titular", { cookie: cookies.cliente });
      assert.equal(other.status, 404);
      assert.doesNotMatch(await other.text(), /PEDIDO-PRIVADO-TITULAR/);
      const actions = [
        ["/ventas/clientes", "cliente"],
        ["/administracion/catalogos/cargos", "ventas"],
        ["/catalogos/unidades/crear", "cliente"],
        ["/compras/perfil", "admin"],
      ];
      for (const [url, role] of actions) {
        const response = await request(url, { cookie: cookies[role], form: { intent: "guardar" } });
        assert.equal(response.status, 403, url);
      }
      const crossOrigin = await request("/logout", {
        cookie: cookies.cliente, form: {}, requestOrigin: "https://other.example.test",
      });
      assert.equal(crossOrigin.status, 403);
      assert.equal((await request("/compras/perfil", { cookie: cookies.cliente })).status, 200);
    });

    await t.test("Las respuestas y los archivos públicos contienen únicamente datos pertinentes", async () => {
      const pages = [
        ["/catalogo", undefined, Object.values(markers)],
        ["/compras/perfil", cookies.cliente, [...Object.values(markers), "titular@example.test", passwordHash]],
        ["/ventas/clientes", cookies.ventas, [markers.staff, markers.production, markers.maintenance, markers.purchases, passwordHash]],
        ["/produccion/recetas", cookies.produccion, [markers.staff, markers.sales, markers.purchases, passwordHash]],
      ];
      for (const [url, cookie, hidden] of pages) {
        const response = await request(url, { cookie });
        assert.equal(response.status, 200);
        const body = await response.text();
        for (const marker of hidden) assert.ok(!body.includes(marker), url + " contiene información fuera de su ámbito");
      }
      const assets = new URL("../build/client/assets/", import.meta.url);
      for (const name of await fs.readdir(assets)) {
        if (!/\.(js|map|json)$/.test(name)) continue;
        const source = await fs.readFile(new URL(name, assets), "utf8");
        for (const marker of Object.values(markers)) assert.ok(!source.includes(marker), name + " contiene un registro interno");
      }
    });

    await t.test("Alta de empleados, perfil y cambios de permiso", async () => {
      const employeePath = "/administracion/empleados";
      const admin = cookies.admin;
      const newEmployee = await request(employeePath, { cookie: admin, form: {
        intent: "save-employee", name: "Empleado de prueba", email: "ficha@example.test", dni: "40111222",
        role: "Vendedor", hireDate: "2026-11-30", hoursWorked: "0", salary: "0", status: "Activo",
        province: "Buenos Aires", locality: "Trenque Lauquen", street: "Belgrano", streetNumber: "123", phone: "2392555000",
      } });
      assert.equal(newEmployee.status, 302);
      const detail = newEmployee.headers.get("Location");
      const employeeId = new URL(detail, origin).searchParams.get("empleado");
      const ficha = await (await request(detail, { cookie: admin })).text();
      assert.ok(ficha.indexOf("Volver al listado") < ficha.indexOf("Cuenta de acceso"));
      assert.ok(ficha.indexOf("Cuenta de acceso") < ficha.indexOf("Datos de contacto"));
      const email = "nuevo@example.test";
      const updatedEmail = "empleado@example.test";
      const initialPassword = "ventas7";
      const changedPassword = "d".repeat(129);
      const accountForm = { intent: "save-account", employeeId, email, password: initialPassword, role: "Ventas" };
      assert.equal((await request(detail, { cookie: cookies.ventas, form: accountForm })).status, 403);
      assert.equal((await request(detail, { cookie: admin, form: { ...accountForm, role: "Administrador" } })).status, 400);
      assert.equal((await request(detail, { cookie: admin, form: { ...accountForm, email: "cliente@example.test" } })).status, 400);
      assert.equal((await request(detail, { cookie: admin, form: { ...accountForm, password: "123456" } })).status, 400);
      assert.equal((await request(detail, { cookie: admin, form: accountForm })).status, 200);
      const linked = (await db.getUsers()).filter(user => user.employeeId === employeeId);
      assert.equal(linked.length, 1);
      assert.ok(db.verifyPassword(initialPassword, linked[0].passwordHash));
      const accountPage = await (await request(detail, { cookie: admin })).text();
      assert.ok(!accountPage.includes(initialPassword));
      assert.ok(!accountPage.includes(linked[0].passwordHash));
      assert.match(accountPage, /Nombre del empleado<\/dt><dd[^>]*>Empleado de prueba/);
      assert.match(accountPage, /Correo asociado<\/dt><dd[^>]*>nuevo@example.test/);
      assert.match(accountPage, /Tipo de perfil<\/dt><dd[^>]*>Ventas/);
      assert.match(accountPage, />Modificar<\/button>/);
      assert.match(accountPage, />Dar de baja<\/button>/);
      assert.doesNotMatch(accountPage, /<(?:input|select)\b[^>]*name="(?:email|role|password)"/);
      const cookieFrom = response => response.headers.get("Set-Cookie")?.split(";")[0];
      let worker = cookieFrom(await login(email, initialPassword));
      const profile = await request("/perfil", { cookie: worker });
      assert.equal(profile.status, 200);
      const profilePage = await profile.text();
      assert.match(profilePage, /Módulo asignado/);
      const profileLink = profilePage.indexOf('href="/perfil"');
      assert.ok(profileLink >= 0 && profileLink < profilePage.indexOf('action="/logout"'));
      assert.equal((await request("/produccion/ordenes", { cookie: worker })).status, 403);
      const update = await request("/perfil", { cookie: worker, form: {
        intent: "details", currentPassword: initialPassword, name: "Nombre actualizado", email: updatedEmail, role: "Administrador",
      } });
      assert.equal(update.status, 302);
      worker = cookieFrom(update);
      assert.equal((await db.getUserByEmail(updatedEmail)).role, "Ventas");
      const oldSession = cookieFrom(await login(updatedEmail, initialPassword));
      const changed = await request("/perfil", { cookie: worker, form: {
        intent: "password", currentPassword: initialPassword, password: changedPassword, confirmPassword: changedPassword,
      } });
      assert.equal(changed.status, 302);
      worker = cookieFrom(changed);
      assert.equal((await request("/perfil", { cookie: oldSession })).status, 302);
      assert.equal(cookieFrom(await login(updatedEmail, initialPassword)), undefined);
      assert.ok(worker);
      const reassignedEmail = "produccion-empleado@example.test";
      const reassigned = { ...accountForm, email: reassignedEmail, role: "Producción", password: "" };
      assert.equal((await request(detail, { cookie: admin, form: reassigned })).status, 200);
      assert.equal((await request("/perfil", { cookie: worker })).status, 302);
      assert.equal(cookieFrom(await login(updatedEmail, changedPassword)), undefined);
      worker = cookieFrom(await login(reassignedEmail, changedPassword));
      assert.equal((await request("/produccion/ordenes", { cookie: worker })).status, 200);
      assert.equal((await request("/ventas", { cookie: worker })).status, 403);
      await db.mutateUser(linked[0].id, user => { user.passwordReset = { tokenHash: "test", expiresAt: Date.now() + 100_000 }; });
      const deactivate = { intent: "disable-account", employeeId };
      const reactivate = { intent: "enable-account", employeeId };
      assert.equal((await request(detail, { cookie: worker, form: deactivate })).status, 403);
      assert.equal((await request(detail, { cookie: admin, form: deactivate })).status, 200);
      assert.equal((await request("/perfil", { cookie: worker })).status, 302);
      assert.equal(cookieFrom(await login(reassignedEmail, changedPassword)), undefined);
      assert.equal((await request("/recuperar-contrasena", { form: { email: reassignedEmail } })).status, 400);
      assert.equal((await db.getUserById(linked[0].id)).passwordReset, undefined);
      assert.equal(JSON.parse(await fs.readFile("data/employees.json", "utf8")).find(row => row.id === employeeId).status, "Activo");
      const deactivatedPage = await (await request(detail, { cookie: admin })).text();
      assert.match(deactivatedPage, /Dada de baja/);
      assert.match(deactivatedPage, />Reactivar cuenta<\/button>/);
      assert.match(deactivatedPage, /Correo asociado<\/dt><dd[^>]*>produccion-empleado@example.test/);
      assert.match(deactivatedPage, /Tipo de perfil<\/dt><dd[^>]*>Producción/);
      assert.equal((await request(detail, { cookie: admin, form: reactivate })).status, 200);
      assert.equal((await request("/perfil", { cookie: worker })).status, 302);
      worker = cookieFrom(await login(reassignedEmail, changedPassword));
      assert.ok(worker);
      const toggle = { intent: "set-status", employeeId, status: "Inactivo" };
      assert.equal((await request(detail, { cookie: admin, form: toggle })).status, 200);
      assert.equal((await request("/perfil", { cookie: worker })).status, 302);
      assert.equal(cookieFrom(await login(reassignedEmail, changedPassword)), undefined);
      assert.equal((await request(detail, { cookie: admin, form: { ...toggle, status: "Activo" } })).status, 200);
      assert.equal((await request("/perfil", { cookie: worker })).status, 302);
      const adminPassword = randomBytes(20).toString("hex");
      const resetByAdmin = { ...reassigned, password: adminPassword };
      assert.equal((await request(detail, { cookie: admin, form: resetByAdmin })).status, 200);
      assert.equal(cookieFrom(await login(reassignedEmail, changedPassword)), undefined);
      assert.ok(cookieFrom(await login(reassignedEmail, adminPassword)));
    });

    await t.test("El administrador abre su perfil y cambia su contraseña con la actual", async () => {
      const previousSession = cookies.admin;
      const page = await (await request("/perfil", { cookie: previousSession })).text();
      assert.ok(/<a\b(?=[^>]*href="\/perfil")(?=[^>]*title="Mi perfil")[^>]*>/.test(page));
      assert.match(page, /Cambiar contraseña/);
      const passwordChange = { intent: "password", currentPassword: password };
      assert.equal((await request("/perfil", { cookie: previousSession, form: {
        ...passwordChange, password: "123456", confirmPassword: "123456",
      } })).status, 400);
      const next = "gestion";
      assert.equal((await request("/perfil", { cookie: previousSession, form: {
        ...passwordChange, currentPassword: "incorrecta", password: next, confirmPassword: next,
      } })).status, 400);
      const updated = await request("/perfil", { cookie: previousSession, form: {
        ...passwordChange, password: next, confirmPassword: next,
      } });
      assert.equal(updated.status, 302);
      cookies.admin = updated.headers.get("Set-Cookie").split(";")[0];
      assert.equal((await request("/perfil", { cookie: previousSession })).status, 302);
      assert.equal((await request("/perfil", { cookie: cookies.admin })).status, 200);
      assert.equal((await login("admin@example.test", password)).headers.get("Set-Cookie"), null);
      assert.equal((await login("admin@example.test", next)).status, 302);
    });

    await t.test("El registro de clientes exige más de seis caracteres", async () => {
      const client = { name: "Cliente nuevo", email: "registro@example.test" };
      const short = await request("/register", { form: { ...client, password: "123456" } });
      assert.match(await short.text(), /La contraseña debe tener más de 6 caracteres/);
      assert.equal(await db.getUserByEmail(client.email), undefined);
      assert.equal((await request("/register", { form: { ...client, password: "abcdefg" } })).status, 302);
      assert.equal((await login(client.email, "abcdefg")).status, 302);
    });

    await t.test("La recuperación envía enlaces de un solo uso para cuentas registradas", async t => {
      const path = "/recuperar-contrasena";
      const sent = [];
      let rejectDelivery = false;
      process.env.APP_ORIGIN = origin;
      process.env.RESEND_API_KEY = "test-key";
      process.env.RECOVERY_EMAIL_FROM = "Pastas <cuentas@example.test>";
      t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "https://api.resend.com/emails");
        assert.equal(options.headers.Authorization, "Bearer test-key");
        sent.push(JSON.parse(options.body));
        return new Response(null, { status: rejectDelivery ? 500 : 200 });
      });
      assert.match(await (await request("/login?acceso=1")).text(), /¿Olvidaste tu contraseña\?/);
      const unknown = await request(path, { form: { email: "sin-cuenta@example.test" } });
      assert.equal(unknown.status, 400);
      assert.match(await unknown.text(), /Correo electrónico incorrecto/);
      assert.equal(sent.length, 0);

      rejectDelivery = true;
      assert.equal((await request(path, { form: { email: "ventas@example.test" } })).status, 503);
      assert.equal((await db.getUserById("ventas")).passwordReset, undefined);
      rejectDelivery = false;
      for (const [id, privatePage] of [["ventas", "/perfil"], ["cliente", "/compras/perfil"]]) {
        const email = `${id}@example.test`;
        const requested = await request(path, { form: { email: " " + email.toUpperCase() + " " } });
        assert.equal(requested.status, 200);
        assert.match(await requested.text(), /Te enviamos el enlace/);
        const message = sent.at(-1);
        assert.deepEqual(message.to, [email]);
        const link = new URL(message.text.match(/https:\/\/[^\s]+/)[0]);
        assert.equal(link.origin, origin);
        const token = link.searchParams.get("token");
        const resetPath = link.pathname + link.search;
        assert.notEqual((await db.getUserById(id)).passwordReset.tokenHash, token);
        const page = await request(resetPath);
        assert.equal(page.headers.get("Referrer-Policy"), "no-referrer");
        const html = await page.text();
        assert.match(html, /Restablecer contraseña/);
        assert.ok(html.includes(`action="${resetPath}"`));
        const short = await request(resetPath, { form: { password: "123456", confirmPassword: "123456" } });
        assert.equal(short.status, 400);
        const next = "abcdefg";
        const form = { password: next, confirmPassword: next };
        const outcomes = await Promise.all([request(resetPath, { form }), request(resetPath, { form })]);
        assert.deepEqual(outcomes.map(response => response.status).sort(), [302, 400]);
        assert.equal((await db.getUserById(id)).passwordReset, undefined);
        assert.equal((await request(privatePage, { cookie: cookies[id] })).status, 302);
        const relogin = await login(email, next);
        assert.equal(relogin.status, 302);
        cookies[id] = relogin.headers.get("Set-Cookie").split(";")[0];
      }

      await request(path, { form: { email: "ventas@example.test" } });
      const expired = new URL(sent.at(-1).text.match(/https:\/\/[^\s]+/)[0]);
      await db.mutateUser("ventas", user => { user.passwordReset.expiresAt = Date.now() - 1; });
      const expiredResponse = await request(expired.pathname + expired.search);
      assert.match(await expiredResponse.text(), /El enlace venció o ya se usó/);
      const next = randomBytes(20).toString("hex");
      assert.equal((await request(expired.pathname + expired.search, { form: { password: next, confirmPassword: next } })).status, 400);
    });

    await t.test("El cierre, la desactivación y el cambio de contraseña revocan sesiones", async () => {
      assert.equal((await request("/logout", { cookie: cookies.cliente, form: {} })).status, 302);
      assert.equal((await request("/compras/perfil", { cookie: cookies.cliente })).status, 302);
      await db.mutateUser("titular", user => { user.customerStatus = "Inactivo"; });
      assert.equal((await request("/compras/perfil", { cookie: cookies.titular })).status, 302);
      assert.equal((await login("titular@example.test")).headers.get("Set-Cookie"), null);
      await db.mutateUser("titular", user => { user.customerStatus = "Activo"; });
      assert.equal((await request("/compras/perfil", { cookie: cookies.titular })).status, 302);
      await assert.rejects(db.configureAdministrator("admin@example.test", "123456"), /más de 6 caracteres/);
      await db.configureAdministrator("admin@example.test", "taller7");
      assert.equal((await request("/administracion", { cookie: cookies.admin })).status, 302);
      assert.equal((await login("admin@example.test", "taller7")).status, 302);
      await db.saveUser({ id: "legacy", name: "Administrador anterior", email: "legacy@example.test", role: "Administrador", passwordHash: db.hashPassword("admin123") });
      assert.equal((await login("legacy@example.test", "admin123")).headers.get("Set-Cookie"), null);
    });
  } finally {
    process.chdir(initialDirectory);
    await fs.rm(directory, { recursive: true, force: true });
  }
});
