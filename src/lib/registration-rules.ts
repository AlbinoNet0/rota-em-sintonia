export const normalizePlate = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
export function formatPlate(value: string): string {
  const plate = normalizePlate(value).slice(0, 7);
  return plate.length > 3 ? `${plate.slice(0, 3)}-${plate.slice(3)}` : plate;
}
export const isValidPlate = (value: string) =>
  /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normalizePlate(value));
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  const local = digits.slice(2);
  const split = digits.length > 10 ? 5 : 4;
  return `(${digits.slice(0, 2)}) ${local.slice(0, split)}${local.length > split ? `-${local.slice(split)}` : ""}`;
}
export const isValidPhone = (value: string) =>
  !value.trim() || /^\d{10,11}$/.test(value.replace(/\D/g, ""));
export function formatRegistration(value: string): string {
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const prefix = clean.slice(0, 2).replace(/[^A-Z]/g, "");
  const number = clean.slice(2).replace(/\D/g, "").slice(0, 5);
  return prefix + (number ? `-${number}` : "");
}
