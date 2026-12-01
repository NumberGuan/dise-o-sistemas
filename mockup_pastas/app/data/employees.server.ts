import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { SAMPLE_EMPLOYEES } from "./employees-fixtures.server";
import { EMPLOYEE_STATUSES, isValidIsoDate, nextEmployeeCode, type Employee } from "./employees";
import { catalogAddressData, validCatalogValue } from "./catalogs";
import { getCatalogs } from "./catalogs.server";
import { EMPTY_ADDRESS, validateTabulatedAddress } from "./domicilios";
import { validatePhones } from "./phones";

const file = path.join(process.cwd(), "data", "employees.json");
let pending: Promise<void> = Promise.resolve();

export class EmployeeInputError extends Error {}

export async function getEmployees(): Promise<Employee[]> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return structuredClone(SAMPLE_EMPLOYEES);
  }
}

export function withEmployees<T>(operation: (employees: Employee[]) => Promise<T>): Promise<T> {
  const result = pending.then(async () => operation(await getEmployees()));
  pending = result.then(() => undefined, () => undefined);
  return result;
}

export async function writeEmployees(employees: Employee[]) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify(employees, null, 2), { flag: "wx", mode: 0o600 });
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export async function employeeFromForm(employees: Employee[], previous: Employee | undefined, form: FormData): Promise<Employee> {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const name = field("name").replace(/\s+/g, " ");
  const email = field("email").toLowerCase();
  const dni = field("dni").replace(/\D/g, "");
  const role = field("role");
  const hireDate = field("hireDate");
  const hoursWorked = Number(field("hoursWorked"));
  const salary = Number(field("salary"));
  const status = EMPLOYEE_STATUSES.find(candidate => candidate === field("status"));
  if (!name || name.length > 100) throw new EmployeeInputError("Ingresá un nombre de hasta 100 caracteres.");
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new EmployeeInputError("Ingresá un correo electrónico válido.");
  if (!/^\d{7,8}$/.test(dni)) throw new EmployeeInputError("El DNI debe contener 7 u 8 dígitos.");
  if (employees.some(employee => employee.id !== previous?.id && employee.dni === dni)) throw new EmployeeInputError("El DNI ya pertenece a otro empleado.");
  if (!isValidIsoDate(hireDate)) throw new EmployeeInputError("Ingresá una fecha de ingreso válida.");
  if (!field("hoursWorked") || !field("salary") || !Number.isFinite(hoursWorked) || !Number.isFinite(salary) || hoursWorked < 0 || salary < 0) {
    throw new EmployeeInputError("Revisá las horas trabajadas y el sueldo.");
  }
  if (!status) throw new EmployeeInputError("Seleccioná un estado válido.");
  const catalogs = await getCatalogs();
  if (!validCatalogValue(catalogs, "cargos", role, previous?.role)) throw new EmployeeInputError("Seleccioná un cargo válido.");
  const address = { ...EMPTY_ADDRESS };
  for (const key of Object.keys(address) as (keyof typeof address)[]) address[key] = field(key);
  let phones;
  try {
    validateTabulatedAddress(address, previous?.address, catalogAddressData(catalogs));
    phones = validatePhones(field("phone"), form.getAll("additionalPhones"));
  } catch (error) {
    if (error instanceof Error) throw new EmployeeInputError(error.message);
    throw error;
  }
  return { id: previous?.id ?? randomUUID(), code: previous?.code ?? nextEmployeeCode(employees), name, email, dni, role, hireDate, hoursWorked, salary, status, address, ...phones };
}
