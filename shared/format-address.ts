type AddressFields = {
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
};

export function formatAddress(record: AddressFields): string {
  const street = record.address?.trim();
  const city = record.city?.trim();
  const zip = record.zip?.trim();
  if (!street && !city && !zip) return "";
  const region = [record.state?.trim(), zip].filter(Boolean).join(" ");
  return [street, city, region].filter(Boolean).join(", ");
}

export function matchesAddress(record: AddressFields, query: string): boolean {
  const normalize = (value: string) => value.replace(/[,\s]+/g, " ").trim().toLowerCase();
  return normalize(formatAddress(record)).includes(normalize(query));
}
