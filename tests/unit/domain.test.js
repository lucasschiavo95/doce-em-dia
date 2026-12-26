import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  buildOverdueWhatsAppMessage,
  buildWhatsAppLink,
  duplicateOrder,
  filterOrders,
  getOverdueOrders,
  getBalanceCents,
  getPaidCents,
  isOrderOverdue,
  moneyInputToCents,
  normalizeWhatsAppPhone,
  paymentLabel,
  recordPayment,
  updateOrder,
  validateOrderDraft
} from "../../src/domain.js";

const validDraft = {
  customerName: "Ana Souza",
  deliveryDate: "2026-12-28",
  items: [{ name: "Bolo de chocolate", quantity: 1 }],
  totalCents: 25000,
  paidNowCents: 5000,
  status: "confirmado"
};

test("converte valores em reais para centavos", () => {
  assert.equal(moneyInputToCents("125,90"), 12590);
  assert.equal(moneyInputToCents("125.90"), 12590);
  assert.equal(moneyInputToCents(""), 0);
});

test("calcula saldo e situação do pagamento", () => {
  const order = {
    totalCents: 25000,
    payments: [{ amountCents: 5000 }, { amountCents: 7500 }]
  };
  assert.equal(getPaidCents(order), 12500);
  assert.equal(getBalanceCents(order), 12500);
  assert.equal(paymentLabel(order), "Parcial");
  assert.equal(paymentLabel({ totalCents: 100, payments: [{ amountCents: 100 }] }), "Pago");
  assert.equal(paymentLabel({ totalCents: 100, payments: [] }), "Pendente");
});

test("valida os campos necessários de uma encomenda", () => {
  assert.deepEqual(validateOrderDraft(validDraft, "2026-12-26"), { valid: true, errors: [] });

  const invalid = validateOrderDraft({
    ...validDraft,
    customerName: " ",
    deliveryDate: "2026-02-30",
    items: [],
    totalCents: 0,
    paidNowCents: 100
  }, "2026-12-26");
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 5);
});

test("recusa data passada e pagamento inicial acima do total", () => {
  const past = validateOrderDraft({ ...validDraft, deliveryDate: "2026-12-25" }, "2026-12-26");
  assert.match(past.errors[0], /passado/);

  const overpaid = validateOrderDraft({ ...validDraft, paidNowCents: 25001 }, "2026-12-26");
  assert.match(overpaid.errors[0], /maior que o total/);
});

test("registra pagamento sem mutar o pedido original", () => {
  const order = { id: "o1", totalCents: 25000, payments: [{ amountCents: 5000, method: "Pix" }] };
  const updated = recordPayment(order, { id: "p2", amountCents: 20000, date: "2026-12-26", method: "Dinheiro" });
  assert.equal(order.payments.length, 1);
  assert.equal(updated.payments.length, 2);
  assert.equal(getBalanceCents(updated), 0);
  assert.equal(paymentLabel(updated), "Pago");
});

test("recusa pagamento zerado ou maior que o saldo", () => {
  const order = { totalCents: 10000, payments: [{ amountCents: 3000 }] };
  assert.throws(() => recordPayment(order, { amountCents: 0 }), /maior que zero/);
  assert.throws(() => recordPayment(order, { amountCents: 7001 }), /ultrapassa o saldo/);
});

test("edita os dados da encomenda preservando pagamentos e criação", () => {
  const original = {
    id: "order-1",
    customerName: "Ana Souza",
    phone: "11987654321",
    deliveryDate: "2026-12-28",
    deliveryTime: "10:30",
    items: [{ name: "Bolo", quantity: 1, details: "chocolate" }],
    notes: "Topo rosa",
    totalCents: 25000,
    status: "confirmado",
    payments: [{ id: "payment-1", amountCents: 5000, date: "2026-12-26", method: "Pix" }],
    createdAt: "2026-12-20T10:00:00.000Z"
  };
  const originalSnapshot = structuredClone(original);
  const updated = updateOrder(original, {
    customerName: "Ana Lima",
    phone: "11999990000",
    deliveryDate: "2026-12-30",
    deliveryTime: "14:00",
    items: [{ name: "Bolo de baunilha", quantity: 2, details: "recheio de morango" }],
    notes: "Retirada no ateliê",
    totalCents: 32000,
    status: "em-producao"
  }, "2026-12-26");

  assert.equal(updated.id, "order-1");
  assert.equal(updated.customerName, "Ana Lima");
  assert.equal(updated.phone, "11999990000");
  assert.equal(updated.deliveryDate, "2026-12-30");
  assert.equal(updated.deliveryTime, "14:00");
  assert.deepEqual(updated.items, [{ name: "Bolo de baunilha", quantity: 2, details: "recheio de morango" }]);
  assert.equal(updated.notes, "Retirada no ateliê");
  assert.equal(updated.totalCents, 32000);
  assert.equal(updated.status, "em-producao");
  assert.deepEqual(updated.payments, original.payments);
  assert.equal(updated.createdAt, original.createdAt);
  assert.equal(getBalanceCents(updated), 27000);
  assert.deepEqual(original, originalSnapshot);
});

test("recusa edição que reduz o total abaixo dos pagamentos recebidos", () => {
  const order = {
    id: "order-2",
    customerName: "Ana Souza",
    deliveryDate: "2026-12-28",
    items: [{ name: "Bolo", quantity: 1 }],
    totalCents: 25000,
    status: "confirmado",
    payments: [{ amountCents: 12000 }]
  };
  assert.throws(() => updateOrder(order, {
    customerName: "Ana Souza",
    deliveryDate: "2026-12-29",
    deliveryTime: "",
    items: [{ name: "Bolo", quantity: 1 }],
    totalCents: 10000,
    status: "confirmado"
  }, "2026-12-26"), /maior que o total/);
});

test("permite corrigir uma encomenda antiga sem mover a entrega para o passado", () => {
  const order = {
    id: "order-3",
    customerName: "Beatriz",
    deliveryDate: "2026-12-20",
    items: [{ name: "Torta", quantity: 1 }],
    totalCents: 5000,
    status: "entregue",
    payments: []
  };
  const updated = updateOrder(order, {
    customerName: "Beatriz Lima",
    deliveryDate: "2026-12-20",
    deliveryTime: "12:00",
    items: [{ name: "Torta de limão", quantity: 1 }],
    totalCents: 6000,
    status: "entregue"
  }, "2026-12-26");
  assert.equal(updated.customerName, "Beatriz Lima");
  assert.equal(updated.deliveryDate, "2026-12-20");
});

test("duplica os dados da encomenda sem copiar pagamentos", () => {
  const original = {
    id: "order-original",
    customerName: "Camila Ribeiro",
    phone: "11991234567",
    deliveryDate: "2026-12-30",
    deliveryTime: "15:00",
    items: [{ name: "Kit festa", quantity: 1, details: "bolo e docinhos" }],
    notes: "Retirada no ateliê",
    totalCents: 36000,
    status: "entregue",
    payments: [{ id: "payment-1", amountCents: 36000, method: "Pix" }],
    createdAt: "2026-12-20T10:00:00.000Z"
  };
  const originalSnapshot = structuredClone(original);
  const copy = duplicateOrder(original, {
    today: "2026-12-26",
    idFactory: () => "order-copy",
    createdAt: "2026-12-26T12:00:00.000Z"
  });

  assert.equal(copy.id, "order-copy");
  assert.equal(copy.customerName, original.customerName);
  assert.equal(copy.phone, original.phone);
  assert.equal(copy.deliveryDate, original.deliveryDate);
  assert.equal(copy.deliveryTime, original.deliveryTime);
  assert.deepEqual(copy.items, original.items);
  assert.notStrictEqual(copy.items, original.items);
  assert.notStrictEqual(copy.items[0], original.items[0]);
  assert.equal(copy.notes, original.notes);
  assert.equal(copy.totalCents, original.totalCents);
  assert.equal(copy.status, "orcamento");
  assert.deepEqual(copy.payments, []);
  assert.equal(copy.createdAt, "2026-12-26T12:00:00.000Z");
  assert.deepEqual(original, originalSnapshot);
});

test("atualiza para hoje a data de uma encomenda duplicada que já passou", () => {
  const copy = duplicateOrder({
    id: "old-order",
    customerName: "Beatriz",
    deliveryDate: "2026-12-20",
    items: [{ name: "Torta", quantity: 1 }],
    totalCents: 5000,
    status: "entregue",
    payments: [{ amountCents: 5000 }]
  }, {
    today: "2026-12-26",
    idFactory: () => "new-order",
    createdAt: "2026-12-26T12:00:00.000Z"
  });

  assert.equal(copy.deliveryDate, "2026-12-26");
  assert.equal(copy.status, "orcamento");
  assert.deepEqual(copy.payments, []);
});

test("filtra encomendas por cliente e detalhes", () => {
  const orders = [
    { id: "1", customerName: "Ágata Lima", status: "confirmado", deliveryDate: "2026-12-29", items: [{ name: "Bolo de limão", details: "merengue" }] },
    { id: "2", customerName: "Bruna Reis", status: "pronto", deliveryDate: "2026-12-27", items: [{ name: "Torta", details: "morango" }] }
  ];
  assert.deepEqual(filterOrders(orders, { searchTerm: "ÁGATA" }).map((order) => order.id), ["1"]);
  assert.deepEqual(filterOrders(orders, { searchTerm: "merengue" }).map((order) => order.id), ["1"]);
});

test("filtra por todas as etapas e combina etapa com data e busca", () => {
  const orders = [
    { id: "quote", status: "orcamento", customerName: "Ana", deliveryDate: "2026-12-27", items: [{ name: "Bolo" }] },
    { id: "confirmed", status: "confirmado", customerName: "Ana", deliveryDate: "2026-12-28", items: [{ name: "Bolo" }] },
    { id: "production", status: "em-producao", customerName: "Ana", deliveryDate: "2026-12-29", items: [{ name: "Bolo" }] },
    { id: "ready", status: "pronto", customerName: "Ana", deliveryDate: "2026-12-30", items: [{ name: "Bolo" }] },
    { id: "delivered", status: "entregue", customerName: "Ana", deliveryDate: "2026-12-31", items: [{ name: "Bolo" }] },
    { id: "cancelled", status: "cancelado", customerName: "Ana", deliveryDate: "2027-01-01", items: [{ name: "Bolo" }] }
  ];

  const stages = [
    ["orcamento", "quote"],
    ["confirmado", "confirmed"],
    ["em-producao", "production"],
    ["pronto", "ready"],
    ["entregue", "delivered"],
    ["cancelado", "cancelled"]
  ];

  for (const [statusFilter, expectedId] of stages) {
    assert.deepEqual(filterOrders(orders, { statusFilter }).map((order) => order.id), [expectedId]);
  }
  assert.equal(filterOrders(orders).length, stages.length);
  assert.deepEqual(filterOrders(orders, {
    statusFilter: "pronto",
    deliveryFrom: "2026-12-29",
    deliveryTo: "2026-12-30",
    searchTerm: "ana"
  }).map((order) => order.id), ["ready"]);
});

test("busca telefone com ou sem formatação e aceita trechos do número", () => {
  const orders = [
    { id: "phone-1", customerName: "Marina Costa", phone: "(11) 99876-5432", deliveryDate: "2026-12-29", status: "confirmado", items: [] },
    { id: "phone-2", customerName: "Paula Souza", phone: "11995550000", deliveryDate: "2026-12-30", status: "pronto", items: [] }
  ];

  assert.deepEqual(filterOrders(orders, { searchTerm: "11998765432" }).map((order) => order.id), ["phone-1"]);
  assert.deepEqual(filterOrders(orders, { searchTerm: "9987654" }).map((order) => order.id), ["phone-1"]);
  assert.deepEqual(filterOrders(orders, { searchTerm: "(11) 99555-0000" }).map((order) => order.id), ["phone-2"]);
  assert.deepEqual(filterOrders(orders, { searchTerm: "777123" }), []);
});

test("filtra encomendas por intervalo de entrega inclusivo", () => {
  const orders = [
    { id: "before", deliveryDate: "2026-12-28", status: "confirmado", totalCents: 1000 },
    { id: "start", deliveryDate: "2026-12-29", status: "pronto", totalCents: 2000 },
    { id: "end", deliveryDate: "2026-12-30", status: "confirmado", totalCents: 3000 },
    { id: "after", deliveryDate: "2026-12-31", status: "entregue", totalCents: 4000 },
    { id: "without-date", status: "confirmado", totalCents: 5000 }
  ];

  assert.deepEqual(filterOrders(orders, { deliveryFrom: "2026-12-29", deliveryTo: "2026-12-30" }).map((order) => order.id), ["start", "end"]);
  assert.deepEqual(filterOrders(orders, { deliveryFrom: "2026-12-30" }).map((order) => order.id), ["end", "after"]);
  assert.deepEqual(filterOrders(orders, { deliveryTo: "2026-12-29" }).map((order) => order.id), ["before", "start"]);
  assert.deepEqual(filterOrders(orders, { statusFilter: "confirmado", deliveryFrom: "2026-12-29", deliveryTo: "2026-12-31" }).map((order) => order.id), ["end"]);
  assert.deepEqual(filterOrders(orders, { deliveryFrom: "2026-12-31", deliveryTo: "2026-12-28" }), []);
});

test("filtra por pagamento pendente, parcial ou pago", () => {
  const orders = [
    { id: "pending", customerName: "Ana", status: "confirmado", deliveryDate: "2026-12-28", totalCents: 10000, payments: [] },
    { id: "partial", customerName: "Ana", status: "pronto", deliveryDate: "2026-12-29", totalCents: 10000, payments: [{ amountCents: 3000 }] },
    { id: "paid", customerName: "Ana", status: "pronto", deliveryDate: "2026-12-30", totalCents: 10000, payments: [{ amountCents: 10000 }] }
  ];

  assert.equal(filterOrders(orders).length, 3);
  assert.deepEqual(filterOrders(orders, { paymentFilter: "pendente" }).map((order) => order.id), ["pending"]);
  assert.deepEqual(filterOrders(orders, { paymentFilter: "parcial" }).map((order) => order.id), ["partial"]);
  assert.deepEqual(filterOrders(orders, { paymentFilter: "pago" }).map((order) => order.id), ["paid"]);
  assert.deepEqual(filterOrders(orders, {
    paymentFilter: "parcial",
    statusFilter: "pronto",
    deliveryFrom: "2026-12-29",
    deliveryTo: "2026-12-30",
    searchTerm: "ana"
  }).map((order) => order.id), ["partial"]);
});

test("sinaliza encomendas abertas com data de entrega passada", () => {
  const orders = [
    { id: "confirmed", status: "confirmado", deliveryDate: "2026-12-25", deliveryTime: "12:00" },
    { id: "production", status: "em-producao", deliveryDate: "2026-12-20", deliveryTime: "10:00" },
    { id: "ready", status: "pronto", deliveryDate: "2026-12-24", deliveryTime: "14:00" },
    { id: "quote", status: "orcamento", deliveryDate: "2026-12-22" },
    { id: "delivered", status: "entregue", deliveryDate: "2026-12-18" },
    { id: "cancelled", status: "cancelado", deliveryDate: "2026-12-19" },
    { id: "today", status: "confirmado", deliveryDate: "2026-12-26" },
    { id: "future", status: "pronto", deliveryDate: "2026-12-27" },
    { id: "without-date", status: "confirmado" }
  ];

  assert.deepEqual(getOverdueOrders(orders, "2026-12-26").map((order) => order.id), ["production", "ready", "confirmed"]);
  assert.equal(isOrderOverdue(orders[0], "2026-12-26"), true);
  assert.equal(isOrderOverdue(orders[3], "2026-12-26"), false);
  assert.equal(isOrderOverdue(orders[6], "2026-12-26"), false);
  assert.equal(isOrderOverdue(orders[8], "2026-12-26"), false);
});

test("prepara mensagem de WhatsApp com cliente, itens e data da encomenda atrasada", () => {
  const message = buildOverdueWhatsAppMessage({
    customerName: "Ana Souza",
    deliveryDate: "2026-12-20",
    deliveryTime: "14:30",
    items: [{ name: "Bolo de chocolate", quantity: 2 }]
  });

  assert.equal(message, "Oi, Ana Souza! Tudo bem? A entrega de 2× Bolo de chocolate estava prevista para 20/12/2026 às 14:30. Podemos combinar uma nova data? Me avise por aqui, por favor.");
});

test("normaliza telefone brasileiro para WhatsApp e preserva número internacional com DDI", () => {
  assert.equal(normalizeWhatsAppPhone("(11) 98765-4321"), "5511987654321");
  assert.equal(normalizeWhatsAppPhone("+55 11 98765-4321"), "5511987654321");
  assert.equal(normalizeWhatsAppPhone(""), "");
  assert.equal(normalizeWhatsAppPhone("12345"), "");
});

test("monta link wa.me com mensagem codificada e não cria link sem telefone válido", () => {
  const message = "Oi, Ana! Podemos combinar uma nova data?";
  const link = buildWhatsAppLink("(11) 98765-4321", message);
  const url = new URL(link);

  assert.equal(url.hostname, "wa.me");
  assert.equal(url.pathname, "/5511987654321");
  assert.equal(url.searchParams.get("text"), message);
  assert.equal(buildWhatsAppLink("123", message), "");
});

test("ordena a lista por data, criação ou valor", () => {
  const orders = [
    { id: "a", deliveryDate: "2026-12-30", totalCents: 3000, createdAt: "2026-12-25T10:00:00Z" },
    { id: "b", deliveryDate: "2026-12-28", totalCents: 1000, createdAt: "2026-12-26T10:00:00Z" },
    { id: "c", deliveryDate: "2026-12-29", totalCents: 2000, createdAt: "2026-12-27T10:00:00Z" }
  ];
  assert.deepEqual(filterOrders(orders).map((order) => order.id), ["b", "c", "a"]);
  assert.deepEqual(filterOrders(orders, { sortMode: "newest" }).map((order) => order.id), ["c", "b", "a"]);
  assert.deepEqual(filterOrders(orders, { sortMode: "value" }).map((order) => order.id), ["a", "c", "b"]);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
