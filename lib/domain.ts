export const categories = [
  "Power tools",
  "Garden",
  "Kitchen",
  "Camping",
  "Other",
] as const;
export function isoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
export function validRange(start: string, end: string, today: string) {
  return isoDate(start) && isoDate(end) && start <= end && start >= today;
}
export function overlaps(a: string, b: string, c: string, d: string) {
  return a <= d && c <= b;
}
export function dateUtc() {
  return new Date().toISOString().slice(0, 10);
}
export function cleaned(s: string, min: number, max: number) {
  const x = s.trim();
  if (x.length < min || x.length > max) throw Error("Invalid field length");
  return x;
}
export function eventKey(loanId: string, version: number) {
  return "request:" + loanId + ":" + version;
}
export function reminderKey(loanId: string, day: string) {
  return "reminder:" + loanId + ":" + day;
}
export function canTransition(status: string, next: string) {
  return (
    (status === "requested" && (next === "approved" || next === "declined")) ||
    (status === "approved" && next === "returned")
  );
}
