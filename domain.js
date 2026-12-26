export const STATUS_LABELS = Object.freeze({
  orcamento: "Orçamento",
  confirmado: "Confirmado",
  "em-producao": "Em produção",
  pronto: "Pronto",
  entregue: "Entregue",
  cancelado: "Cancelado"
});

export const STATUS_ORDER = Object.freeze([
  "orcamento",
  "confirmado",
  "em-producao",
  "pronto",
  "entregue",
  "cancelado"
]);

export function todayISO(date = new Date()) {
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
}

function pad(value) {
  return String(value).padStart(2, "0");
}

export function addDays(isoDate, amount) {
  const date = fromISO(isoDate);
  date.setDate(date.getDate() + amount);
  return todayISO(date);
}

export function fromISO(isoDate) {
  const parts = String(isoDate).split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

export function moneyInputToCents(value) {
  const parsed = Number(String(value || "").replace(",", "."));
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
}

export function getPaidCents(order) {
  return (order.payments || []).reduce(function (sum, payment) {
    return sum + Number(payment.amountCents || 0);
  }, 0);
}

export function getBalanceCents(order) {
  return Math.max(0, Number(order.totalCents || 0) - getPaidCents(order));
}

export function paymentLabel(order) {
  const balance = getBalanceCents(order);
  if (balance === 0) return "Pago";
  if (getPaidCents(order) > 0) return "Parcial";
  return "Pendente";
}

export function orderDescription(order) {
  return (order.items || []).map(function (item) {
    return (item.quantity > 1 ? item.quantity + "× " : "") + item.name;
  }).join(", ");
}

export function normalizeWhatsAppPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return "55" + digits;
  return digits.length >= 12 && digits.length <= 15 ? digits : "";
}

export function buildWhatsAppLink(phone, message) {
  const normalizedPhone = normalizeWhatsAppPhone(phone);
  return normalizedPhone
    ? "https://wa.me/" + normalizedPhone + "?text=" + encodeURIComponent(String(message || ""))
    : "";
}

export function buildOverdueWhatsAppMessage(order) {
  const customerName = String(order.customerName || "").trim();
  const items = orderDescription(order) || "sua encomenda";
  const deliveryDate = order.deliveryDate
    ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(fromISO(order.deliveryDate))
    : "a data combinada";
  const deliveryTime = order.deliveryTime ? " às " + order.deliveryTime : "";
  return "Oi" + (customerName ? ", " + customerName : "") + "! Tudo bem? A entrega de " + items + " estava prevista para " + deliveryDate + deliveryTime + ". Podemos combinar uma nova data? Me avise por aqui, por favor.";
}

export function makeId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "ord-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
}

export function activeOrders(orders) {
  return orders.filter(function (order) {
    return order.status !== "cancelado";
  });
}

export function isOrderOverdue(order, today = todayISO()) {
  return ["confirmado", "em-producao", "pronto"].includes(order.status)
    && Boolean(order.deliveryDate)
    && order.deliveryDate < today;
}

export function getOverdueOrders(orders, today = todayISO()) {
  return sortOrders(orders.filter(function (order) {
    return isOrderOverdue(order, today);
  }));
}

export function sortOrders(orders) {
  return orders.slice().sort(function (a, b) {
    const dateCompare = String(a.deliveryDate || "").localeCompare(String(b.deliveryDate || ""));
    if (dateCompare !== 0) return dateCompare;
    return String(a.deliveryTime || "99:99").localeCompare(String(b.deliveryTime || "99:99"));
  });
}

function sortForTable(orders, mode) {
  const result = orders.slice();
  if (mode === "newest") {
    return result.sort(function (a, b) {
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }
  if (mode === "value") {
    return result.sort(function (a, b) {
      return Number(b.totalCents || 0) - Number(a.totalCents || 0);
    });
  }
  return sortOrders(result);
}

function matchesSearch(order, term) {
  if (!term) return true;
  const details = (order.items || []).map(function (item) {
    return item.details || "";
  }).join(" ");
  const searchText = [order.customerName, order.phone, orderDescription(order), details, order.notes]
    .join(" ").toLocaleLowerCase("pt-BR");
  const normalizedTerm = term.replace(/\D/g, "");
  const normalizedPhone = String(order.phone || "").replace(/\D/g, "");
  return searchText.includes(term.toLocaleLowerCase("pt-BR"))
    || (normalizedTerm.length >= 3 && normalizedPhone.includes(normalizedTerm));
}

export function filterOrders(orders, options = {}) {
  const statusFilter = options.statusFilter || "todos";
  const paymentFilter = options.paymentFilter || "todos";
  const searchTerm = String(options.searchTerm || "").trim();
  const sortMode = options.sortMode || "date";
  const deliveryFrom = String(options.deliveryFrom || "");
  const deliveryTo = String(options.deliveryTo || "");
  const filtered = orders.filter(function (order) {
    const statusMatches = statusFilter === "todos" || order.status === statusFilter;
    const paymentMatches = paymentFilter === "todos" || paymentLabel(order).toLowerCase() === paymentFilter;
    const deliveryDate = String(order.deliveryDate || "");
    const hasDateFilter = Boolean(deliveryFrom || deliveryTo);
    const dateMatches = !hasDateFilter || (Boolean(deliveryDate)
      && (!deliveryFrom || deliveryDate >= deliveryFrom)
      && (!deliveryTo || deliveryDate <= deliveryTo));
    return statusMatches && paymentMatches && dateMatches && matchesSearch(order, searchTerm);
  });
  return sortForTable(filtered, sortMode);
}

export function validateOrderDraft(draft, today = todayISO()) {
  const errors = [];
  if (!String(draft.customerName || "").trim()) errors.push("Informe o nome do cliente.");

  const deliveryDate = String(draft.deliveryDate || "");
  const dateParts = deliveryDate.split("-").map(Number);
  const dateIsValid = /^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)
    && dateParts.length === 3
    && fromISO(deliveryDate).getFullYear() === dateParts[0]
    && fromISO(deliveryDate).getMonth() === dateParts[1] - 1
    && fromISO(deliveryDate).getDate() === dateParts[2];
  if (!dateIsValid) errors.push("Informe uma data de entrega válida.");
  else if (deliveryDate < today) errors.push("A data de entrega não pode estar no passado.");

  const items = Array.isArray(draft.items) ? draft.items : [];
  const hasValidItem = items.some(function (item) {
    return String(item.name || "").trim() && Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0;
  });
  if (!hasValidItem) errors.push("Adicione pelo menos um item à encomenda.");

  const totalCents = Number(draft.totalCents);
  const paidNowCents = Number(draft.paidNowCents || 0);
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) errors.push("Informe um valor total maior que zero.");
  if (!Number.isSafeInteger(paidNowCents) || paidNowCents < 0) errors.push("O pagamento inicial precisa ser zero ou maior.");
  else if (Number.isSafeInteger(totalCents) && paidNowCents > totalCents) errors.push("O valor recebido não pode ser maior que o total.");
  if (!STATUS_ORDER.includes(draft.status)) errors.push("Selecione uma etapa válida.");

  return { valid: errors.length === 0, errors: errors };
}

export function updateOrder(order, draft, today = todayISO()) {
  const earliestDate = order.deliveryDate < today ? order.deliveryDate : today;
  const validation = validateOrderDraft({
    ...draft,
    paidNowCents: getPaidCents(order)
  }, earliestDate);
  if (!validation.valid) throw new Error(validation.errors[0]);

  return {
    ...order,
    customerName: String(draft.customerName).trim(),
    phone: String(draft.phone || "").trim(),
    deliveryDate: draft.deliveryDate,
    deliveryTime: String(draft.deliveryTime || ""),
    items: draft.items.map(function (item) {
      return {
        name: String(item.name).trim(),
        quantity: Number(item.quantity),
        details: String(item.details || "").trim()
      };
    }).filter(function (item) { return item.name; }),
    notes: String(draft.notes || "").trim(),
    totalCents: Number(draft.totalCents),
    status: draft.status
  };
}

export function duplicateOrder(order, options = {}) {
  const today = options.today || todayISO();
  const idFactory = options.idFactory || makeId;
  return {
    ...order,
    id: idFactory(),
    deliveryDate: order.deliveryDate < today ? today : order.deliveryDate,
    items: (order.items || []).map(function (item) { return { ...item }; }),
    payments: [],
    status: "orcamento",
    createdAt: options.createdAt || new Date().toISOString()
  };
}

export function recordPayment(order, payment) {
  const amountCents = Number(payment.amountCents);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new Error("Informe um valor maior que zero.");
  }
  if (amountCents > getBalanceCents(order)) {
    throw new Error("O valor ultrapassa o saldo pendente.");
  }
  return {
    ...order,
    payments: (order.payments || []).concat({
      id: payment.id || makeId(),
      amountCents: amountCents,
      date: payment.date || todayISO(),
      method: payment.method || "Pagamento"
    })
  };
}

export function createDemoOrders(today = todayISO(), now = new Date().toISOString()) {
  return [
    {
      id: makeId(), customerName: "Ana Souza", phone: "11987654321", deliveryDate: today, deliveryTime: "10:30",
      items: [{ name: "Bolo de chocolate", quantity: 1, details: "2 kg · brigadeiro belga" }, { name: "Brigadeiros", quantity: 30, details: "granulado ao leite" }],
      notes: "Escrever “Parabéns, Clara!” no topo.", totalCents: 28500, status: "em-producao",
      payments: [{ id: makeId(), amountCents: 10000, date: today, method: "Pix" }], createdAt: now
    },
    {
      id: makeId(), customerName: "Camila Ribeiro", phone: "11991234567", deliveryDate: today, deliveryTime: "15:00",
      items: [{ name: "Kit festa tropical", quantity: 1, details: "bolo 1,5 kg + 50 docinhos" }],
      notes: "Retirada no ateliê.", totalCents: 36000, status: "confirmado",
      payments: [{ id: makeId(), amountCents: 18000, date: today, method: "Pix" }], createdAt: now
    },
    {
      id: makeId(), customerName: "Beatriz Lima", phone: "11993456789", deliveryDate: addDays(today, 1), deliveryTime: "11:30",
      items: [{ name: "Bolo red velvet", quantity: 1, details: "1,5 kg · recheio de cream cheese" }],
      notes: "", totalCents: 19500, status: "pronto",
      payments: [{ id: makeId(), amountCents: 19500, date: today, method: "Cartão" }], createdAt: now
    },
    {
      id: makeId(), customerName: "Juliana Martins", phone: "11994567890", deliveryDate: addDays(today, 3), deliveryTime: "16:00",
      items: [{ name: "Bolo de aniversário", quantity: 1, details: "2 kg · decoração floral" }],
      notes: "Paleta em tons de rosa e creme.", totalCents: 32000, status: "orcamento", payments: [], createdAt: now
    },
    {
      id: makeId(), customerName: "Marina Costa", phone: "11995678901", deliveryDate: addDays(today, 5), deliveryTime: "13:00",
      items: [{ name: "Caixa de doces finos", quantity: 2, details: "25 unidades cada" }],
      notes: "", totalCents: 22000, status: "confirmado",
      payments: [{ id: makeId(), amountCents: 8000, date: today, method: "Dinheiro" }], createdAt: now
    }
  ];
}
