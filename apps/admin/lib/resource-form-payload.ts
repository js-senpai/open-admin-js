type Field = { type: string; create?: boolean; edit?: boolean; required?: boolean; sensitive?: boolean; options?: readonly string[] };
type Fields = Record<string, Field>;
type Mode = "create" | "edit";
export function editableFields<T extends Field>(fields: Record<string, T>, mode: Mode): [string, T][] {
  return Object.entries(fields).filter(([, field]) => field[mode] !== false && !["id", "hidden", "computed"].includes(field.type) && (!field.sensitive || field.type === "password"));
}
export function normalizeValue(value: unknown, type: string): string {
  if (value == null) return "";
  if (type === "json") return JSON.stringify(value, null, 2);
  if (type === "password") return "";
  return String(value);
}
export function buildFormPayload(fields: Fields, mode: Mode, values: Record<string, string>, initialData?: Record<string, unknown> | null): { payload: Record<string, unknown>; errors: Record<string, string[]> } {
  const entries: [string, unknown][] = [];
  const errors: Record<string, string[]> = Object.create(null);
  if (mode === "edit" && !initialData) return { payload: {}, errors: { _form: ["Record is not loaded."] } };
  for (const [name, field] of editableFields(fields, mode)) {
    const raw = values[name] ?? "";
    if (mode === "edit" && raw === normalizeValue(initialData?.[name], field.type)) continue;
    const fail = (message: string) => { errors[name] = [message]; };
    if (!raw.trim()) {
      if (field.required) { fail("Required"); continue; }
      if (mode === "create") continue;
      if (["text", "textarea", "richtext", "markdown", "code"].includes(field.type)) entries.push([name, raw]);
      else fail("Clearing this field is not supported. Enter a value.");
      continue;
    }
    let value: unknown = raw;
    if (field.type === "number" || field.type === "money") {
      const number = Number(raw);
      if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(number)) { fail("Enter a finite number."); continue; }
      value = number;
    } else if (field.type === "decimal" && !/^-?\d+(?:\.\d+)?$/.test(raw)) {
      fail("Enter a decimal value."); continue;
    } else if (field.type === "boolean") {
      if (raw !== "true" && raw !== "false") { fail("Select true or false."); continue; }
      value = raw === "true";
    } else if ((field.type === "select" || field.type === "badge") && field.options?.length && !field.options.includes(raw)) {
      fail("Select an available option."); continue;
    } else if (field.type === "json") {
      try { value = JSON.parse(raw); } catch { fail("Enter valid JSON."); continue; }
    }
    entries.push([name, value]);
  }
  return { payload: Object.fromEntries(entries), errors: { ...errors } };
}
