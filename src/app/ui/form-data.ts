/** Reads a text field from a form submission. Missing fields and file uploads become "". */
export function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}
