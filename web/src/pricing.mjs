export function discountCents(record, subtotalCents, today) {
  const status = String(record.status ?? "");
  if (status.toLowerCase() !== "active") {
    throw new Error("That code is not active");
  }
  if (record.expiration_date && String(record.expiration_date) < today) {
    throw new Error("That code has expired");
  }
  const value = Number(record.value);
  if (!Number.isFinite(value)) throw new Error("That code has no value");
  if (record.discount_type === "percentage") {
    return Math.min(subtotalCents, Math.round((subtotalCents * value) / 100));
  }
  if (record.discount_type === "fixed_amount") {
    return Math.min(subtotalCents, Math.round(value * 100));
  }
  throw new Error("Unknown discount type");
}

export function upgradesOf(record) {
  const groups = record.upgradeOptions ?? {};
  const list = [];
  for (const [group, items] of Object.entries(groups)) {
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      list.push({
        group,
        name: item.name,
        cents: Math.round(Number(item.additionalCost) * 100),
      });
    }
  }
  return list;
}
