import { createDemoOrders } from "./domain.js";

export const STORAGE_KEY = "doce-em-dia.orders.v1";

export function loadOrders(storage, createDemo = createDemoOrders) {
  if (storage) {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw !== null) {
        const orders = JSON.parse(raw);
        return Array.isArray(orders) ? orders : [];
      }
    } catch {
      // Recreate demo data when the stored value cannot be read.
    }
  }

  const orders = createDemo();
  try {
    if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // The app remains usable for the current session when storage is unavailable.
  }
  return orders;
}

export function saveOrders(storage, orders) {
  if (!storage) throw new Error("O armazenamento local não está disponível.");
  storage.setItem(STORAGE_KEY, JSON.stringify(orders));
}
