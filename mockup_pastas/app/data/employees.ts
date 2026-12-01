import type { AddressFields } from "./domicilios";
﻿export type EmployeeRole = string;

export type EmployeeStatus = "Activo" | "Inactivo";

export type Employee = {
  id: string;
  code: string;
  /** Nombre completo provisto por la entidad Persona en el modelo de dominio. */
  name: string;
  email: string;
  phone?: string;
  additionalPhones?: string[];
  address?: AddressFields;
  dni: string;
  role: EmployeeRole;
  hireDate: string;
  hoursWorked: number;
  salary: number;
  status: EmployeeStatus;
};

export const EMPLOYEE_ROLES: EmployeeRole[] = ["Administrador", "Vendedor", "Repartidor"];
export const EMPLOYEE_STATUSES: EmployeeStatus[] = ["Activo", "Inactivo"];

export function isValidIsoDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const timestamp = Date.parse(date);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
}

export function nextEmployeeCode(employees: Employee[]) {
  const nextNumber = Math.max(0, ...employees.map(employee => Number(employee.code.match(/(\d+)$/)?.[1]) || 0)) + 1;
  return `EMP-${String(nextNumber).padStart(3, "0")}`;
}
