import { data, redirect, useFetcher } from "react-router";
import EmployeeDocument, { ProductionSection as EmployeeSection } from "~/components/ProductionDocument";
import { SortableList } from "~/components/SortableRows";
import ModulePageHeader from "~/components/ModulePageHeader";
import FormalPageHeader from "~/components/FormalPageHeader";
import { CatalogField } from "~/components/InlineCatalog";
import PhoneFields, { PhoneDetails } from "~/components/PhoneFields";
import { validatePhones } from "~/data/phones";
import { catalogAddressData } from "~/data/catalogs";
import { CatalogOptions, useCatalogs } from "~/components/CatalogProvider";
import AddressFields from "~/components/AddressFields";
import { EMPTY_ADDRESS, validateTabulatedAddress } from "~/data/domicilios";
import { formatClientAddress } from "~/data/sales";
import RecordPage, { RecordNotFound } from "~/components/RecordPage";
import { useRecordScreen } from "~/utils/useRecordScreen";
import { useMemo, useState, type FormEvent, useEffect } from "react";
import { requireUserAndRole } from "~/utils/session.server";
import { getUsers, mutateUser } from "~/utils/db.server";
import { EmployeeInputError, employeeFromForm, getEmployees, withEmployees, writeEmployees } from "~/data/employees.server";
import { AccountInputError, saveEmployeeAccount, setEmployeeAccountEnabled } from "~/utils/staff-accounts.server";
import { STAFF_ROLES } from "~/data/staff-roles";
import { MIN_PASSWORD_LENGTH, PASSWORD_LENGTH_HINT } from "~/data/password-policy";
import type { Route } from "./+types/empleados";

import { EMPLOYEE_STATUSES, isValidIsoDate, nextEmployeeCode, type Employee, type EmployeeRole, type EmployeeStatus } from "~/data/employees";

const inputClassName =
  "mt-1 h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const labelClass = "block text-sm font-medium text-gray-700";
const submitClass = "rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60";
const accountButtonClass = "rounded-lg border px-4 py-2.5 text-sm font-semibold disabled:opacity-60";

export async function loader({ request }: Route.LoaderArgs) {
  await requireUserAndRole(request, ["Administrador"]);
  const employees = await getEmployees();
  const employeeId = new URL(request.url).searchParams.get("empleado");
  const account = employeeId && employees.some(employee => employee.id === employeeId)
    ? (await getUsers()).find(user => user.employeeId === employeeId)
    : undefined;
  return { employees, account: account ? { email: account.email, role: account.role, disabled: Boolean(account.employeeAccountDisabled) } : null };
}

export async function action({ request }: Route.ActionArgs) {
  await requireUserAndRole(request, ["Administrador"]);
  const form = await request.formData();
  const id = form.get("employeeId");
  const intent = form.get("intent");
  try {
    return await withEmployees(async employees => {
      const employee = employees.find(candidate => candidate.id === id);
      if (!employee && (id || intent !== "save-employee")) {
        return data({ error: "No encontramos al empleado." }, { status: 404 });
      }

      if (intent === "save-account" && employee) return { message: await saveEmployeeAccount(employee, form) };
      if ((intent === "disable-account" || intent === "enable-account") && employee) {
        return { message: await setEmployeeAccountEnabled(employee, intent === "enable-account") };
      }
      let updated: Employee;
      if (intent === "save-employee") {
        updated = await employeeFromForm(employees, employee, form);
      } else if (intent === "set-status" && employee) {
        const status = EMPLOYEE_STATUSES.find(candidate => candidate === form.get("status"));
        if (!status) throw new EmployeeInputError("Seleccioná un estado válido.");
        updated = { ...employee, status };
      } else {
        return data({ error: "La operación no es válida." }, { status: 400 });
      }

      if (employee?.status === "Activo" && updated.status === "Inactivo") {
        const account = (await getUsers()).find(user => user.employeeId === employee.id);
        if (account) await mutateUser(account.id, user => {
          delete user.sessions;
          delete user.passwordReset;
        });
      }
      await writeEmployees(employee ? employees.map(row => row.id === updated.id ? updated : row) : [updated, ...employees]);
      return intent === "save-employee"
        ? redirect(`/administracion/empleados?empleado=${encodeURIComponent(updated.id)}`)
        : { message: `${updated.name} ahora está ${updated.status.toLocaleLowerCase("es")}.` };
    });
  } catch (error) {
    if (error instanceof AccountInputError || error instanceof EmployeeInputError) return data({ error: error.message }, { status: 400 });
    return data({ error: "No pudimos guardar los cambios. Intentá nuevamente." }, { status: 500 });
  }
}

function employeeStatusClass(status: EmployeeStatus) {
  return status === "Activo"
    ? "bg-emerald-100 text-emerald-800"
    : "bg-gray-200 text-gray-700";
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
  }).format(amount);
}

type EmployeeFormProps = {
  employee: Employee | null;
  employees: Employee[];
  onCancel: () => void;
};

function EmployeeForm({ employee, employees, onCancel }: EmployeeFormProps) {
  const catalogs = useCatalogs();
  const fetcher = useFetcher<typeof action>();
  const isNew = employee === null;
  const [code] = useState(() => employee?.code ?? nextEmployeeCode(employees));
  const [name, setName] = useState(employee?.name ?? "");
  const [email, setEmail] = useState(employee?.email ?? "");
  const [phone, setPhone] = useState(employee?.phone ?? "");
  const [additionalPhones, setAdditionalPhones] = useState(employee?.additionalPhones ?? []);
  const [dni, setDni] = useState(employee?.dni ?? "");
  const [role, setRole] = useState<EmployeeRole | "">(employee?.role ?? "");
  const [hireDate, setHireDate] = useState(employee?.hireDate ?? new Date().toISOString().slice(0, 10));
  const [hoursWorked, setHoursWorked] = useState(employee ? String(employee.hoursWorked) : "0");
  const [salary, setSalary] = useState(employee ? String(employee.salary) : "0");
  const [status, setStatus] = useState<EmployeeStatus>(employee?.status ?? "Activo");
  const [address, setAddress] = useState(employee?.address ?? { ...EMPTY_ADDRESS });
  const [error, setError] = useState("");
  const feedback = error || (fetcher.data && "error" in fetcher.data ? fetcher.data.error : "");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const normalizedName = name.trim().replace(/\s+/g, " ");
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedDni = dni.replace(/\D/g, "");
    const parsedHours = Number(hoursWorked);
    const parsedSalary = Number(salary);

    if (!normalizedName) {
      setError("El nombre completo es obligatorio.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Ingresá un email válido.");
      return;
    }
    if (!/^\d{7,8}$/.test(normalizedDni)) {
      setError("El DNI debe contener 7 u 8 dígitos.");
      return;
    }
    if (employees.some((candidate) => candidate.dni === normalizedDni && candidate.id !== employee?.id)) {
      setError(`El DNI ${normalizedDni} ya pertenece a otro empleado.`);
      return;
    }
    if (!role) {
      setError("Seleccioná un cargo.");
      return;
    }
    if (!isValidIsoDate(hireDate)) {
      setError("Ingresá una fecha de ingreso válida.");
      return;
    }
    if (hoursWorked.trim() === "" || !Number.isFinite(parsedHours) || parsedHours < 0) {
      setError("Las horas trabajadas deben ser un número igual o mayor que cero.");
      return;
    }
    if (salary.trim() === "" || !Number.isFinite(parsedSalary) || parsedSalary < 0) {
      setError("El sueldo debe ser un número igual o mayor que cero.");
      return;
    }
    if (employees.some((candidate) => candidate.code.toLowerCase() === code.toLowerCase() && candidate.id !== employee?.id)) {
      setError(`El código ${code} ya pertenece a otro empleado.`);
      return;
    }

    try { validateTabulatedAddress(address, employee?.address, catalogAddressData(catalogs)); }
    catch (error) { setError((error as Error).message); return; }
    let phones;
    try { phones = validatePhones(phone, additionalPhones); }
    catch (error) { setError((error as Error).message); return; }

    const form = new FormData();
    for (const [key, value] of Object.entries({
      intent: "save-employee", employeeId: employee?.id ?? "", name: normalizedName,
      email: normalizedEmail, dni: normalizedDni, role, hireDate, hoursWorked, salary,
      status, phone: phones.phone, ...address,
    })) form.set(key, value);
    for (const number of phones.additionalPhones) form.append("additionalPhones", number);
    void fetcher.submit(form, { method: "post" });
  }

  return (
    <RecordPage onBack={onCancel} isNew={isNew}>
      <FormalPageHeader className="flex items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-amber-800">Administración</p>
          <h1 className="text-2xl font-bold text-gray-900">{isNew ? "Formulario Nuevo Empleado" : `Editar ${employee.name}`}</h1>
        </div>
      </FormalPageHeader>
      <form noValidate onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
        {feedback && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{feedback}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="employee-code" className={labelClass}>Código</label>
            <input id="employee-code" value={code} readOnly aria-readonly="true" className={`${inputClassName} cursor-not-allowed bg-gray-100 text-gray-600`} />
          </div>
          <div>
            <label htmlFor="employee-name" className={labelClass}>Nombre completo <span className="text-rose-600">*</span></label>
            <input required id="employee-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Nombre y apellido" className={inputClassName} />
          </div>
          <div>
            <label htmlFor="employee-email" className={labelClass}>Email <span className="text-rose-600">*</span></label>
            <input required id="employee-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="empleado@ejemplo.com" className={inputClassName} />
          </div>
          <div>
            <label htmlFor="employee-dni" className={labelClass}>DNI <span className="text-rose-600">*</span></label>
            <input required id="employee-dni" inputMode="numeric" value={dni} onChange={(event) => setDni(event.target.value)} autoComplete="off" placeholder="12345678" className={inputClassName} />
          </div>
          <div>
            <label htmlFor="employee-role" className={labelClass}>Cargo <span className="text-rose-600">*</span></label>
            <CatalogField catalog="cargos" onCreated={entry => setRole(entry.value)} ><select required id="employee-role" value={role} onChange={(event) => setRole(event.target.value as EmployeeRole | "")} className={inputClassName}>
              <option value="">Seleccionar cargo...</option>
              <CatalogOptions catalog="cargos" retained={employee?.role} />
            </select></CatalogField>
          </div>
          <div>
            <label htmlFor="employee-hire-date" className={labelClass}>Fecha de ingreso <span className="text-rose-600">*</span></label>
            <input required id="employee-hire-date" type="date" value={hireDate} onChange={(event) => setHireDate(event.target.value)} className={inputClassName} />
          </div>
          <div>
            <label htmlFor="employee-hours" className={labelClass}>Horas trabajadas <span className="text-rose-600">*</span></label>
            <input required id="employee-hours" type="number" min="0" step="0.5" value={hoursWorked} onChange={(event) => setHoursWorked(event.target.value)} className={inputClassName} />
          </div>
          <div>
            <label htmlFor="employee-salary" className={labelClass}>Sueldo <span className="text-rose-600">*</span></label>
            <input required id="employee-salary" type="number" min="0" step="0.01" value={salary} onChange={(event) => setSalary(event.target.value)} className={inputClassName} />
          </div>
          <div>
            <label htmlFor="employee-status" className={labelClass}>Estado <span className="text-rose-600">*</span></label>
            <select id="employee-status" value={status} onChange={(event) => setStatus(event.target.value as EmployeeStatus)} className={inputClassName}>
              {EMPLOYEE_STATUSES.map((employeeStatus) => <option key={employeeStatus} value={employeeStatus}>{employeeStatus}</option>)}
            </select>
          </div>
        </div>
        <PhoneFields primary={phone} additional={additionalPhones} onChange={(primary, additional) => { setPhone(primary); setAdditionalPhones(additional); }} />
        <section className="space-y-3"><h2 className="font-semibold text-gray-900">Domicilio</h2><AddressFields value={address} previous={employee?.address} onChange={setAddress} /></section>
        <div className="flex flex-col-reverse items-end gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={onCancel} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-amber-600">Cancelar</button>
          <button type="submit" disabled={fetcher.state !== "idle"} className={submitClass}>{isNew ? "Guardar empleado" : "Guardar cambios"}</button>
        </div>
      </form>
    </RecordPage>
  );
}

type EmployeeDetailProps = {
  employee: Employee;
  account: Awaited<ReturnType<typeof loader>>["account"];
  onBack: () => void;
  onEdit: () => void;
};

function EmployeeAccount({ employee, account }: Pick<EmployeeDetailProps, "employee" | "account">) {
  const fetcher = useFetcher<typeof action>();
  const feedback = fetcher.data;
  const busy = fetcher.state !== "idle";
  const [editing, setEditing] = useState(false);
  const employeeActive = employee.status === "Activo";
  const showForm = employeeActive && (!account || editing);
  useEffect(() => {
    if (!busy && feedback && "message" in feedback) setEditing(false);
  }, [busy, feedback]);

  function changeEditing(value: boolean) {
    fetcher.reset();
    setEditing(value);
  }

  return <section className="mb-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="employee-account-title">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="employee-account-title" className="text-lg font-semibold">Cuenta de acceso</h2>
      {account && <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${employeeStatusClass(account.disabled || !employeeActive ? "Inactivo" : "Activo")}`}>
        {account.disabled ? "Dada de baja" : employeeActive ? "Activa" : "Suspendida por empleado inactivo"}
      </span>}
    </div>
    {!account && <p className="mt-1 text-sm text-gray-600">
      {employeeActive ? "Elegí el módulo y las credenciales para habilitar la cuenta." : "Activá al empleado para habilitar su cuenta."}
    </p>}
    {account && !showForm && <>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className={labelClass}>Nombre del empleado</dt><dd className="mt-1 break-words">{employee.name}</dd></div>
        <div><dt className={labelClass}>Correo asociado</dt><dd className="mt-1 break-all">{account.email}</dd></div>
        <div><dt className={labelClass}>Tipo de perfil</dt><dd className="mt-1">{account.role}</dd></div>
      </dl>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {employeeActive && <button type="button" disabled={busy} onClick={() => changeEditing(true)}
          className={`${accountButtonClass} border-gray-300 text-gray-800 hover:bg-gray-50`}>Modificar</button>}
        {(!account.disabled || employeeActive) && <fetcher.Form method="post">
          <input type="hidden" name="intent" value={account.disabled ? "enable-account" : "disable-account"} />
          <input type="hidden" name="employeeId" value={employee.id} />
          <button type="submit" disabled={busy} className={`${accountButtonClass} ${account.disabled
            ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            : "border-red-200 bg-red-50 text-red-800 hover:bg-red-100"}`}>
            {account.disabled ? "Reactivar cuenta" : "Dar de baja"}
          </button>
        </fetcher.Form>}
      </div>
    </>}
    {showForm && <fetcher.Form method="post" className="mt-4 space-y-4" data-confirm-skip>
      <input type="hidden" name="intent" value="save-account" />
      <input type="hidden" name="employeeId" value={employee.id} />
      {account && <p className="text-sm text-gray-700">Nombre del empleado <span className="ml-1 font-semibold">{employee.name}</span></p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className={labelClass}>Tipo de perfil
          <select name="role" defaultValue={account?.role ?? ""} className={inputClassName} required>
            <option value="">Seleccionar módulo</option>
            {STAFF_ROLES.map(role => <option key={role}>{role}</option>)}
          </select>
        </label>
        <label className={labelClass}>Correo asociado
          <input name="email" type="email" autoComplete="off" maxLength={254} defaultValue={account?.email ?? employee.email} className={inputClassName} required />
        </label>
        <label className={labelClass}>{account ? "Nueva contraseña (opcional)" : "Contraseña inicial"}
          <input name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} className={inputClassName} required={!account} />
          <span className="mt-1 block text-xs text-gray-500">{PASSWORD_LENGTH_HINT}</span>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={submitClass}>{account ? "Guardar cambios de la cuenta" : "Dar de alta la cuenta"}</button>
        {account && <button type="button" disabled={busy} data-confirm-skip onClick={() => changeEditing(false)}
          className={`${accountButtonClass} border-gray-300 text-gray-800 hover:bg-gray-50`}>Cancelar</button>}
      </div>
    </fetcher.Form>}
    {feedback && "error" in feedback && <p role="alert" className="mt-3 text-sm text-red-700">{feedback.error}</p>}
    {feedback && "message" in feedback && <p role="status" className="mt-3 text-sm text-emerald-800">{feedback.message}</p>}
  </section>;
}

function EmployeeDetail({ employee, account, onBack, onEdit }: EmployeeDetailProps) {
  const status = useFetcher<typeof action>();
  return <EmployeeDocument moduleLabel="Administración" title="Ficha de empleado" name={employee.name} code={employee.code} status={employee.status} onClose={onBack}
    actions={<button type="button" onClick={onEdit} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-amber-600">Editar empleado</button>}
    beforeDocument={<EmployeeAccount employee={employee} account={account} />}
    metadata={[
      { label: "DNI", value: employee.dni },
      { label: "Cargo", value: employee.role },
      { label: "Fecha de ingreso", value: formatDate(employee.hireDate) },
    ]}
    controlsLabel="Gestión del empleado"
    controls={<status.Form method="post" data-confirm-skip>
      <input type="hidden" name="intent" value="set-status" />
      <input type="hidden" name="employeeId" value={employee.id} />
      <input type="hidden" name="status" value={employee.status === "Activo" ? "Inactivo" : "Activo"} />
      <button type="submit" disabled={status.state !== "idle"} className={`rounded-lg border px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 ${employee.status === "Activo" ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100 focus-visible:outline-red-600" : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 focus-visible:outline-emerald-600"}`}>
        {employee.status === "Activo" ? "Desactivar empleado" : "Activar empleado"}
      </button>
      {status.data && "error" in status.data && <p role="alert" className="mt-2 text-sm text-red-700">{status.data.error}</p>}
      {status.data && "message" in status.data && <p role="status" className="mt-2 text-sm text-emerald-800">{status.data.message}</p>}
    </status.Form>}>
    <EmployeeSection title="Datos de contacto">
      <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <div><dt>Correo electrónico</dt><dd>{employee.email || "Sin informar"}</dd></div>
        <PhoneDetails primary={employee.phone} additional={employee.additionalPhones} />
      </dl>
    </EmployeeSection>
    <EmployeeSection title="Domicilio registrado">
      <p>{employee.address ? formatClientAddress(employee.address) || "Sin domicilio cargado" : "Sin domicilio cargado"}</p>
    </EmployeeSection>
    <EmployeeSection title="Información laboral registrada">
      <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <div><dt>Horas trabajadas</dt><dd>{employee.hoursWorked.toLocaleString("es-AR")} h</dd></div>
        <div><dt>Sueldo base (ARS)</dt><dd>{formatCurrency(employee.salary)}</dd></div>
      </dl>
    </EmployeeSection>
  </EmployeeDocument>;
}

export default function Empleados({ loaderData: { employees, account } }: Route.ComponentProps) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<EmployeeRole | "Todos los cargos">("Todos los cargos");
  const [statusFilter, setStatusFilter] = useState<EmployeeStatus | "Todos los estados">("Todos los estados");
  const { editing: editingEmployee, setEditing: setEditingEmployee, selected: selectedEmployee, setSelected: setSelectedEmployee, closeScreen, missing, params } = useRecordScreen(employees, item => item.id, "empleado");

  useEffect(() => {
    if (editingEmployee === undefined && selectedEmployee === null) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") { closeScreen(); }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [editingEmployee, selectedEmployee, params]);

  const filteredEmployees = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("es");
    return employees.filter((employee) => {
      const matchesSearch = !query
        || employee.code.toLocaleLowerCase("es").includes(query)
        || employee.name.toLocaleLowerCase("es").includes(query);
      const matchesRole = roleFilter === "Todos los cargos" || employee.role === roleFilter;
      const matchesStatus = statusFilter === "Todos los estados" || employee.status === statusFilter;
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [employees, roleFilter, search, statusFilter]);

  if (missing) return <RecordNotFound onBack={closeScreen} />;
  if (editingEmployee !== undefined) return <EmployeeForm key={params.toString()} employee={editingEmployee} employees={employees} onCancel={() => setEditingEmployee(undefined)} />;
  if (selectedEmployee) return <EmployeeDetail key={selectedEmployee.id} employee={selectedEmployee} account={account} onBack={() => setSelectedEmployee(null)} onEdit={() => setEditingEmployee(selectedEmployee)} />;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <ModulePageHeader className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-amber-700">Administración</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-gray-900">Empleados</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">Alta, consulta y actualización del equipo de trabajo.</p>
        </div>
      </ModulePageHeader>
      <div className="mt-5 flex justify-end"><button type="button" onClick={() => setEditingEmployee(null)} className="rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700">＋ Nuevo Empleado</button></div>

      <section aria-labelledby="employee-list-title" className="mt-7 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-gray-200 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="employee-list-title" className="font-semibold text-gray-900">Listado de empleados</h2>
            <p aria-live="polite" className="mt-1 text-sm text-gray-500">{filteredEmployees.length} {filteredEmployees.length === 1 ? "resultado" : "resultados"}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:flex">
            <div>
              <label htmlFor="employee-search" className="sr-only">Buscar por código o nombre</label>
              <input id="employee-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por código o nombre..." className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-100 sm:w-64" />
            </div>
            <div>
              <label htmlFor="employee-role-filter" className="sr-only">Filtrar por cargo</label>
              <select id="employee-role-filter" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as EmployeeRole | "Todos los cargos")} className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100">
                <option>Todos los cargos</option>
                <CatalogOptions catalog="cargos" />
              </select>
            </div>
            <div>
              <label htmlFor="employee-status-filter" className="sr-only">Filtrar por estado</label>
              <select id="employee-status-filter" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as EmployeeStatus | "Todos los estados")} className="h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100">
                <option>Todos los estados</option>
                {EMPLOYEE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
            </div>
          </div>
        </div>

        {filteredEmployees.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <div aria-hidden="true" className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-xl text-gray-500">⌕</div>
            <h3 className="mt-4 font-semibold text-gray-900">No encontramos empleados</h3>
            <p className="mt-1 text-sm text-gray-500">Probá con otra búsqueda o limpiá los filtros.</p>
            <button type="button" onClick={() => { setSearch(""); setRoleFilter("Todos los cargos"); setStatusFilter("Todos los estados"); }} className="mt-4 text-sm font-semibold text-amber-700 hover:text-amber-800">Limpiar filtros</button>
          </div>
        ) : (
          <>
            <SortableList
              rows={filteredEmployees}
              headerClassName="flex flex-wrap lg:grid lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_auto] items-center gap-2 lg:gap-5 border-b border-gray-200 bg-gray-50 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500"
              actionClassName="hidden lg:block text-center"
              newest="Ingreso"
              tieBreaker={row => row.code}
              columns={[
                [["Código", row => row.code], "min-w-0 text-left", [["Nombre", row => row.name]]],
                [["Cargo", row => row.role], "min-w-0 text-left lg:text-center"],
                [["Ingreso", row => row.hireDate], "min-w-0 text-left lg:text-center"],
                [["Sueldo base", row => row.salary], "min-w-0 text-left lg:text-center"],
                [["Estado", row => row.status], "min-w-0 text-left lg:text-center"],
                ["Acciones"],
              ]}
            >
              {mapRows => <div className="divide-y divide-gray-100">
                {mapRows((employee) => (
                  <article key={employee.id} className="grid min-w-0 grid-cols-2 items-center gap-x-4 gap-y-3 p-4 transition hover:bg-amber-50/30 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_auto] lg:gap-5 lg:px-5">
                    <div className="col-span-2 min-w-0 lg:col-span-1 text-left">
                      <p className="mb-1 text-xs font-medium text-gray-500">{employee.code}</p>
                      <h3 className="break-words font-semibold leading-5 text-gray-900">{employee.name}</h3>
                    </div>
                    <div className="min-w-0 text-left lg:text-center">
                      <p className="text-xs font-medium text-gray-500 lg:hidden">Cargo</p>
                      <p className="mt-1 break-words text-sm text-gray-900 lg:mt-0">{employee.role}</p>
                    </div>
                    <div className="min-w-0 text-left lg:text-center">
                      <p className="text-xs font-medium text-gray-500 lg:hidden">Fecha de ingreso</p>
                      <p className="mt-1 break-words text-sm text-gray-900 lg:mt-0">{formatDate(employee.hireDate)}</p>
                    </div>
                    <div className="min-w-0 text-left lg:text-center">
                      <p className="text-xs font-medium text-gray-500 lg:hidden">Sueldo base</p>
                      <p className="mt-1 break-words text-sm text-gray-900 lg:mt-0">{formatCurrency(employee.salary)}</p>
                    </div>
                    <div className="flex flex-col items-start gap-1 lg:items-center">
                      <span className="text-xs font-medium text-gray-500 lg:hidden">Estado</span>
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${employeeStatusClass(employee.status)}`}>{employee.status}</span>
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-2 border-t border-gray-100 pt-2 lg:col-span-1 lg:border-0 lg:pt-0 lg:justify-center">
                      <button type="button" onClick={() => setSelectedEmployee(employee)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-amber-600">Consultar</button>
                      <button type="button" onClick={() => setEditingEmployee(employee)} className="rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-amber-600">Editar</button>
                    </div>
                  </article>
                ))}
              </div>}
            </SortableList>
          </>
        )}
      </section>
    </div>
  );
}
