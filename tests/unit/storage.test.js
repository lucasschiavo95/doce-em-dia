import test from "node:test";
import assert from "node:assert/strict";
import {
  createOrdersBackup,
  loadOrders,
  readOrdersBackup,
  saveOrders,
  STORAGE_KEY
} from "../../src/storage.js";

function createMemoryStorage(initial = new Map()) {
  const values = new Map(initial);
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    values
  };
}

test("cria dados de demonstração quando ainda não há pedidos", () => {
  const storage = createMemoryStorage();
  const orders = loadOrders(storage, () => [{ id: "demo-1" }]);
  assert.deepEqual(orders, [{ id: "demo-1" }]);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), orders);
});

test("carrega os pedidos existentes sem sobrescrevê-los", () => {
  const existing = [{ id: "saved-1" }];
  const storage = createMemoryStorage(new Map([[STORAGE_KEY, JSON.stringify(existing)]]));
  const orders = loadOrders(storage, () => {
    throw new Error("Não deve gerar dados de demonstração.");
  });
  assert.deepEqual(orders, existing);
});

test("recupera um armazenamento com JSON inválido usando dados de demonstração", () => {
  const storage = createMemoryStorage(new Map([[STORAGE_KEY, "{ inválido"]]));
  const orders = loadOrders(storage, () => [{ id: "recovered" }]);
  assert.deepEqual(orders, [{ id: "recovered" }]);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), orders);
});

test("salva a lista atual de encomendas", () => {
  const storage = createMemoryStorage();
  const orders = [{ id: "order-1" }, { id: "order-2" }];
  saveOrders(storage, orders);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), orders);
});

test("informa quando não há armazenamento disponível para salvar", () => {
  assert.throws(() => saveOrders(null, []), /armazenamento local/);
});

test("exporta e restaura uma cópia versionada sem alterar as encomendas", () => {
  const orders = [{
    id: "order-1",
    customerName: "Ana Souza",
    phone: "11987654321",
    deliveryDate: "2027-03-10",
    deliveryTime: "10:30",
    items: [{ name: "Bolo", quantity: 1, details: "Chocolate" }],
    notes: "Sem amendoim",
    totalCents: 12000,
    status: "confirmado",
    payments: [{ id: "payment-1", amountCents: 3000, date: "2027-03-01", method: "Pix" }],
    createdAt: "2027-02-01T12:00:00.000Z"
  }];
  const backup = JSON.parse(createOrdersBackup(orders, "2027-03-01T12:00:00.000Z"));

  assert.equal(backup.format, "doce-em-dia-backup");
  assert.equal(backup.version, 1);
  assert.equal(backup.exportedAt, "2027-03-01T12:00:00.000Z");
  assert.deepEqual(readOrdersBackup(JSON.stringify(backup)), orders);
});

test("recusa cópias inválidas, incompatíveis ou com encomendas repetidas", () => {
  const order = {
    id: "order-1",
    customerName: "Ana Souza",
    phone: "",
    deliveryDate: "2027-03-10",
    deliveryTime: "",
    items: [{ name: "Bolo", quantity: 1 }],
    notes: "",
    totalCents: 12000,
    status: "orcamento",
    payments: [],
    createdAt: "2027-02-01T12:00:00.000Z"
  };
  const encode = (value) => JSON.stringify({ format: "doce-em-dia-backup", version: 1, orders: [order], ...value });

  assert.throws(() => readOrdersBackup("{bad json"), /cópia válida/);
  assert.throws(() => readOrdersBackup(encode({ version: 2 })), /cópia válida/);
  assert.throws(() => readOrdersBackup(encode({ orders: [{ ...order, deliveryDate: "2027-02-30" }] })), /cópia válida/);
  assert.throws(() => readOrdersBackup(encode({ orders: [order, order] })), /encomendas repetidas/);
});
