import test from "node:test";
import assert from "node:assert/strict";
import { loadOrders, saveOrders, STORAGE_KEY } from "../storage.js";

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
