import { createDemoOrders, STATUS_ORDER } from "./domain.js";

export const STORAGE_KEY = "doce-em-dia.orders.v1";
const BACKUP_FORMAT = "doce-em-dia-backup";
const BACKUP_VERSION = 1;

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

export function createOrdersBackup(orders, exportedAt = new Date().toISOString()) {
  if (!Array.isArray(orders) || !orders.every(isValidOrder)) {
    throw new Error("A lista de encomendas não pode ser exportada.");
  }
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    orders
  }, null, 2);
}

export function readOrdersBackup(contents) {
  let backup;
  try {
    backup = JSON.parse(String(contents));
  } catch {
    throw new Error("O arquivo não contém uma cópia válida.");
  }

  if (!backup || backup.format !== BACKUP_FORMAT || backup.version !== BACKUP_VERSION
    || !Array.isArray(backup.orders) || !backup.orders.every(isValidOrder)) {
    throw new Error("O arquivo não contém uma cópia válida do Doce em Dia.");
  }

  const ids = backup.orders.map((order) => order.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("A cópia tem encomendas repetidas e não pode ser restaurada.");
  }
  return backup.orders;
}

function isValidOrder(order) {
  return Boolean(order && typeof order === "object" && !Array.isArray(order)
    && typeof order.id === "string" && order.id.trim()
    && typeof order.customerName === "string" && order.customerName.trim()
    && typeof order.phone === "string"
    && isISODate(order.deliveryDate)
    && typeof order.deliveryTime === "string"
    && Array.isArray(order.items) && order.items.length > 0
    && order.items.every((item) => item && typeof item.name === "string" && item.name.trim()
      && Number.isSafeInteger(item.quantity) && item.quantity > 0
      && (item.details === undefined || typeof item.details === "string"))
    && typeof order.notes === "string"
    && Number.isSafeInteger(order.totalCents) && order.totalCents > 0
    && STATUS_ORDER.includes(order.status)
    && Array.isArray(order.payments)
    && order.payments.every((payment) => payment && typeof payment.id === "string"
      && Number.isSafeInteger(payment.amountCents) && payment.amountCents > 0
      && isISODate(payment.date) && typeof payment.method === "string")
    && typeof order.createdAt === "string");
}

function isISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
