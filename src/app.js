import {
  STATUS_LABELS,
  STATUS_ORDER,
  activeOrders as getActiveOrders,
  addDays as addCalendarDays,
  buildOverdueWhatsAppMessage,
  buildWhatsAppLink as createWhatsAppLink,
  duplicateOrder,
  filterOrders,
  fromISO as parseISODate,
  getOverdueOrders,
  getBalanceCents as calculateBalanceCents,
  getPaidCents as calculatePaidCents,
  makeId as createId,
  moneyInputToCents as parseMoneyInput,
  orderDescription as describeOrder,
  paymentLabel as getPaymentLabel,
  recordPayment,
  sortOrders as sortByDelivery,
  todayISO as getTodayISO,
  updateOrder,
  validateOrderDraft
} from "./domain.js";
import {
  createOrdersBackup,
  loadOrders as loadStoredOrders,
  readOrdersBackup,
  saveOrders as persistOrders,
  STORAGE_KEY
} from "./storage.js";
const ICONS = {
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2v-9Z"/><path d="m3 10 9-7 9 7"/>',
  receipt: '<path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3Z"/><path d="M8 8h8M8 12h8M8 16h4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9a2.5 2.5 0 1 1 4.5 1.5c-1.2 1-2.1 1.3-2.1 3M12 17.5h.01"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4"/>',
  sparkle: '<path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  money: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M8 14h3"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  message: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/>',
  edit: '<path d="m15 5 4 4M4 20l4-.8L19 8a2.8 2.8 0 0 0-4-4L4 15l-.8 5Z"/><path d="M13 6 18 11"/>',
  moon: '<path d="M20.5 14.2A8.1 8.1 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>'
};

const THEME_STORAGE_KEY = "doce-em-dia.theme.v1";
const DEMO_NOTICE_STORAGE_KEY = "doce-em-dia.demo-notice.v1";
const DEMO_ORDER_SIGNATURES = [
  ["Ana Souza", "Bolo de chocolate", "11987654321"],
  ["Camila Ribeiro", "Kit festa tropical", "11991234567"],
  ["Beatriz Lima", "Bolo red velvet", "11993456789"],
  ["Juliana Martins", "Bolo de aniversário", "11994567890"],
  ["Marina Costa", "Caixa de doces finos", "11995678901"]
];

function icon(name, className) {
  const extra = className ? ' class="' + className + '"' : "";
  return '<svg' + extra + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || "") + "</svg>";
}

function getBrowserStorage() {
  try { return window.localStorage; }
  catch { return null; }
}

function loadTheme(storage) {
  try { return storage && storage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light"; }
  catch { return "light"; }
}

function matchesDemoOrder(order, signature) {
  if (!order) return false;
  const [customerName, itemName, phone] = signature;
  return order.customerName === customerName && order.phone === phone
    && Array.isArray(order.items) && order.items.some(function (item) { return item.name === itemName; });
}
function getDemoOrders(orders) {
  return orders.filter(function (order) {
    return DEMO_ORDER_SIGNATURES.some(function (signature) { return matchesDemoOrder(order, signature); });
  });
}

const browserStorage = getBrowserStorage();
function readStoredOrderSummary(storage) {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    if (raw === null || raw === undefined) return { hasSavedValue: false, hasDemoOrders: false };
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return { hasSavedValue: true, hasDemoOrders: false };
    const matchingExamples = DEMO_ORDER_SIGNATURES.filter(function (signature) {
      return value.some(function (order) { return matchesDemoOrder(order, signature); });
    }).length;
    return { hasSavedValue: true, hasDemoOrders: matchingExamples >= 3 };
  } catch {
    return { hasSavedValue: false, hasDemoOrders: false };
  }
}
function shouldShowDemoNotice(storage, storedOrders) {
  try {
    const noticeStatus = storage && storage.getItem(DEMO_NOTICE_STORAGE_KEY);
    if (noticeStatus === "dismissed") return false;
    if (noticeStatus === "pending") return true;
    if (!storedOrders.hasSavedValue || storedOrders.hasDemoOrders) {
      if (storage) storage.setItem(DEMO_NOTICE_STORAGE_KEY, "pending");
      return true;
    }
  } catch {
    return !storedOrders.hasSavedValue || storedOrders.hasDemoOrders;
  }
  return false;
}
const showDemoNotice = shouldShowDemoNotice(browserStorage, readStoredOrderSummary(browserStorage));
const state = {
  view: "dashboard",
  orders: loadStoredOrders(browserStorage),
  theme: loadTheme(browserStorage),
  showDemoNotice,
  searchTerm: "",
  statusFilter: "todos",
  paymentFilter: "todos",
  sortMode: "date",
  deliveryFrom: "",
  deliveryTo: "",
  openOrderId: null,
  modalReturnFocus: null
};
let nextItemEditorIndex = 1;

const content = document.getElementById("app-content");
const modalRoot = document.getElementById("modal-root");
const quickSearch = document.getElementById("quick-search");
const themeToggle = document.getElementById("theme-toggle");

document.querySelectorAll("[data-icon]").forEach(function (element) {
  element.innerHTML = icon(element.dataset.icon);
});

function applyTheme(theme, persist) {
  state.theme = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = state.theme;
  const isDark = state.theme === "dark";
  themeToggle.innerHTML = icon(isDark ? "sun" : "moon");
  themeToggle.setAttribute("aria-label", isDark ? "Ativar modo claro" : "Ativar modo escuro");
  themeToggle.setAttribute("title", isDark ? "Ativar modo claro" : "Ativar modo escuro");
  themeToggle.setAttribute("aria-pressed", String(isDark));
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = isDark ? "#141715" : "#f7f6f2";
  if (persist && browserStorage) {
    try { browserStorage.setItem(THEME_STORAGE_KEY, state.theme); }
    catch { /* Theme still applies for this session if browser storage is unavailable. */ }
  }
}

applyTheme(state.theme, false);

function todayISO() {
  return getTodayISO();
}
function addDays(isoDate, amount) {
  return addCalendarDays(isoDate, amount);
}
function fromISO(isoDate) {
  return parseISODate(isoDate);
}
function formatMoney(cents) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((Number(cents) || 0) / 100);
}
function moneyInputToCents(value) {
  return parseMoneyInput(value);
}
function formatDate(isoDate, options) {
  if (!isoDate) return "Data a combinar";
  return new Intl.DateTimeFormat("pt-BR", options || { day: "2-digit", month: "short" }).format(fromISO(isoDate)).replace(".", "");
}
function formatFullDate(isoDate) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(fromISO(isoDate));
}
function formatShortWeekday(isoDate) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "short" }).format(fromISO(isoDate)).replace(".", "");
}
function getPaidCents(order) {
  return calculatePaidCents(order);
}
function getBalanceCents(order) {
  return calculateBalanceCents(order);
}
function paymentLabel(order) {
  return getPaymentLabel(order);
}
function statusClass(status) { return "status-" + status; }
function paymentClass(label) { return "payment-" + label.toLowerCase(); }
function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
  });
}
function initials(name) {
  const words = String(name || "Cliente").trim().split(/\s+/).filter(Boolean);
  return ((words[0] || "C")[0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}
function orderDescription(order) {
  return describeOrder(order);
}
function makeId() {
  return createId();
}
function saveOrders(orders = state.orders) {
  try {
    persistOrders(browserStorage, orders);
    return true;
  } catch {
    showToast("Não foi possível salvar neste navegador.", "error");
    return false;
  }
}
function activeOrders() {
  return getActiveOrders(state.orders);
}
function sortedOrders(orders) {
  return sortByDelivery(orders);
}
function getFilteredOrders() {
  return filterOrders(state.orders, state);
}
function setView(view) {
  state.view = view;
  if (view !== "orders") {
    state.searchTerm = "";
    quickSearch.value = "";
  }
  render();
}
function updateHeader() {
  const titles = {
    dashboard: ["PAINEL DA CONFEITARIA", "Visão geral"],
    orders: ["SEUS PEDIDOS EM UM SÓ LUGAR", "Encomendas"],
    schedule: ["PLANEJE A SUA SEMANA", "Agenda"]
  };
  const current = titles[state.view] || titles.dashboard;
  document.getElementById("topbar-kicker").textContent = current[0];
  document.getElementById("topbar-title").textContent = current[1];
  document.getElementById("nav-order-count").textContent = String(activeOrders().length);
  const overdueCount = getOverdueOrders(state.orders).length;
  const overdueBadge = document.getElementById("overdue-badge");
  const overdueButton = document.querySelector(".notification-button");
  overdueBadge.textContent = String(overdueCount);
  overdueBadge.hidden = overdueCount === 0;
  overdueButton.setAttribute("aria-label", overdueCount
    ? overdueCount + (overdueCount === 1 ? " encomenda atrasada" : " encomendas atrasadas")
    : "Nenhuma encomenda atrasada");
  overdueButton.title = overdueCount ? "Ver encomendas atrasadas" : "Nenhuma encomenda atrasada";
  document.querySelectorAll(".nav-item[data-view], .mobile-nav-item[data-view]").forEach(function (button) {
    button.classList.toggle("is-active", button.dataset.view === state.view);
  });
}
function render() {
  updateHeader();
  if (state.view === "orders") content.innerHTML = renderOrders();
  else if (state.view === "schedule") content.innerHTML = renderSchedule();
  else content.innerHTML = renderDashboard();
}
function renderDashboard() {
  const today = todayISO();
  const todayOrders = sortedOrders(activeOrders().filter(function (order) { return order.deliveryDate === today; }));
  const nextOrders = sortedOrders(activeOrders().filter(function (order) {
    return order.deliveryDate > today && order.deliveryDate <= addDays(today, 7);
  }));
  const pendingTotal = activeOrders().reduce(function (sum, order) { return sum + getBalanceCents(order); }, 0);
  const productionCount = activeOrders().filter(function (order) { return order.status === "em-producao"; }).length;
  const upcomingDays = [];
  for (let offset = 1; offset <= 7; offset += 1) {
    const day = addDays(today, offset);
    const list = nextOrders.filter(function (order) { return order.deliveryDate === day; });
    if (list.length) upcomingDays.push({ date: day, orders: list });
  }
  const todayList = todayOrders.length
    ? todayOrders.map(renderDashboardOrder).join("")
    : renderEmptyState("Hoje está tranquilo", "Nenhuma encomenda prevista para hoje. Aproveite para adiantar a produção da semana.", "calendar");
  const upcomingList = upcomingDays.length
    ? upcomingDays.map(function (group) {
        const dayBalance = group.orders.reduce(function (sum, order) { return sum + getBalanceCents(order); }, 0);
        return '<section class="upcoming-day"><div class="upcoming-day-header"><strong>' + escapeHtml(formatDate(group.date, { weekday: "long", day: "numeric", month: "long" })) + '</strong><span>' + group.orders.length + (group.orders.length === 1 ? " encomenda" : " encomendas") + ' · ' + formatMoney(dayBalance) + ' a receber</span></div><div class="order-list">' + group.orders.map(renderDashboardOrder).join("") + '</div></section>';
      }).join("")
    : '<div class="schedule-empty">Suas próximas entregas aparecem aqui.</div>';
  return '<section class="welcome-row"><div><p class="eyebrow">' + escapeHtml(formatFullDate(today)) + '</p><h2>Seu ateliê, em ordem.</h2><p class="welcome-copy">Acompanhe as entregas, organize a produção e veja os pagamentos que ainda faltam.</p></div><button class="primary-button" type="button" data-action="new-order">' + icon("plus") + ' Nova encomenda</button></section>' +
    renderDemoNotice() + renderOverdueBanner() +
    '<section class="stats-grid" aria-label="Resumo das encomendas">' +
      statCard("Entregas de hoje", String(todayOrders.length), todayOrders.length === 1 ? "encomenda no calendário" : "encomendas no calendário", "calendar") +
      statCard("A receber", formatMoney(pendingTotal), "saldo das encomendas ativas", "money") +
      statCard("Em produção", String(productionCount), productionCount === 1 ? "pedido na cozinha" : "pedidos na cozinha", "layers") +
    '</section><section class="dashboard-grid">' +
      '<div class="panel"><div class="panel-heading"><div><h3>Entregas de hoje</h3><small>' + escapeHtml(formatDate(today, { day: "numeric", month: "long" })) + '</small></div><button class="text-button" type="button" data-view="schedule">Ver agenda ' + icon("arrow") + '</button></div><div class="panel-body"><div class="order-list">' + todayList + '</div></div></div>' +
      '<div class="panel"><div class="panel-heading"><div><h3>Próximas entregas</h3><small>Nos próximos dias</small></div><button class="text-button" type="button" data-view="schedule" aria-label="Abrir agenda">' + icon("chevron") + '</button></div><div class="panel-body">' + upcomingList +
        '<div class="receivable-card"><div class="receivable-top"><span>Saldo a receber</span><span class="receivable-icon">' + icon("money") + '</span></div><div class="receivable-value">' + formatMoney(pendingTotal) + '</div><div class="receivable-note">Somando todas as encomendas ativas</div></div></div></div></section>';
}
function renderDemoNotice() {
  if (!state.showDemoNotice) return "";
  const removeExamplesButton = getDemoOrders(state.orders).length
    ? '<button class="secondary-button demo-notice-remove" type="button" data-action="remove-demo-orders">Remover exemplos</button>'
    : "";
  return '<aside class="demo-notice" role="note" aria-labelledby="demo-notice-title"><span class="demo-notice-icon">' + icon("sparkle") + '</span><div class="demo-notice-copy"><strong id="demo-notice-title">As encomendas iniciais são exemplos</strong><p>Os pedidos que vieram com o app demonstram como ele funciona. Você pode excluí-los pelos detalhes e cadastrar os seus. Os dados ficam salvos neste navegador.</p></div><div class="demo-notice-actions">' + removeExamplesButton + '<button class="secondary-button demo-notice-dismiss" type="button" data-action="dismiss-demo-notice">Entendi</button></div></aside>';
}
function renderOverdueBanner() {
  const overdue = getOverdueOrders(state.orders);
  if (!overdue.length) return "";
  const visible = overdue.slice(0, 3).map(function (order) {
    return '<button class="overdue-row" type="button" data-action="open-order" data-id="' + escapeHtml(order.id) + '"><span class="overdue-mark">' + icon("clock") + '</span><span class="overdue-copy"><strong>' + escapeHtml(order.customerName) + '</strong><small>' + escapeHtml(orderDescription(order)) + '</small></span><span class="overdue-date">' + escapeHtml(formatDate(order.deliveryDate, { day: "2-digit", month: "short" })) + '</span>' + icon("chevron", "overdue-chevron") + '</button>';
  }).join("");
  return '<section class="overdue-banner"><div class="overdue-heading"><span class="overdue-alert-icon">' + icon("bell") + '</span><div><strong>' + overdue.length + (overdue.length === 1 ? " encomenda atrasada" : " encomendas atrasadas") + '</strong><p>Veja os pedidos com entrega prevista antes de hoje.</p></div><button class="text-button" type="button" data-action="show-overdue">Ver todas ' + icon("arrow") + '</button></div><div class="overdue-list">' + visible + (overdue.length > visible.length ? '<button class="overdue-more" type="button" data-action="show-overdue">+' + (overdue.length - visible.length) + ' outras</button>' : "") + '</div></section>';
}
function statCard(label, value, foot, iconName) {
  return '<article class="stat-card"><div><span class="stat-label">' + escapeHtml(label) + '</span><div class="stat-value">' + escapeHtml(value) + '</div><div class="stat-foot">' + escapeHtml(foot) + '</div></div><span class="stat-icon">' + icon(iconName) + '</span></article>';
}
function renderDashboardOrder(order) {
  const balance = getBalanceCents(order);
  const time = order.deliveryTime ? escapeHtml(order.deliveryTime) : "—";
  const desc = orderDescription(order) || "Itens da encomenda";
  return '<button class="order-card" type="button" data-action="open-order" data-id="' + escapeHtml(order.id) + '"><span class="order-time">' + time + '</span><span class="order-main"><strong class="order-name">' + escapeHtml(order.customerName) + '</strong><span class="order-summary">' + escapeHtml(desc) + '</span><span class="order-status"><span class="status-pill ' + statusClass(order.status) + '">' + escapeHtml(STATUS_LABELS[order.status] || order.status) + '</span></span></span><span class="order-right"><span class="order-amount">' + formatMoney(order.totalCents) + '</span>' + (balance > 0 ? '<span class="order-balance">Falta ' + formatMoney(balance) + '</span>' : '<span class="payment-pill payment-pago">Pago</span>') + '</span></button>';
}
function renderEmptyState(title, description, iconName) {
  return '<div class="empty-state"><span class="empty-illustration">' + icon(iconName) + '</span><strong>' + escapeHtml(title) + '</strong><p>' + escapeHtml(description) + '</p><button class="text-button" type="button" data-action="new-order">' + icon("plus") + ' Criar encomenda</button></div>';
}
function renderOrders() {
  const orders = getFilteredOrders();
  const hasFilters = state.searchTerm || state.statusFilter !== "todos" || state.paymentFilter !== "todos" || state.deliveryFrom || state.deliveryTo;
  const rows = orders.length ? orders.map(renderOrderTableRow).join("") : '<div class="no-results">' + (hasFilters ? "Nenhuma encomenda corresponde aos filtros." : "Nenhuma encomenda cadastrada.") + '</div>';
  const clearDateButton = state.deliveryFrom || state.deliveryTo
    ? '<button class="delivery-filter-clear" type="button" data-action="clear-delivery-dates">Limpar</button>'
    : "";
  return '<section class="page-heading"><div><p class="eyebrow">Tudo combinado, tudo registrado</p><h2>Encomendas</h2><p>Pedidos, detalhes e pagamentos da sua confeitaria.</p></div><button class="primary-button" type="button" data-action="new-order">' + icon("plus") + ' Nova encomenda</button></section>' +
    '<section class="panel"><div class="orders-toolbar"><div class="orders-toolbar-main">' +
    '<label class="toolbar-select"><span>Etapa</span><select class="sort-select" id="status-filter" aria-label="Filtrar por etapa">' +
    '<option value="todos"' + (state.statusFilter === "todos" ? " selected" : "") + '>Todas as etapas</option>' +
    STATUS_ORDER.map(function (status) { return '<option value="' + status + '"' + (state.statusFilter === status ? " selected" : "") + '>' + STATUS_LABELS[status] + '</option>'; }).join("") +
    '</select></label>' +
    '<label class="toolbar-select"><span>Pagamento</span><select class="sort-select" id="payment-filter" aria-label="Filtrar por status de pagamento">' +
    '<option value="todos"' + (state.paymentFilter === "todos" ? " selected" : "") + '>Todos</option>' +
    '<option value="pendente"' + (state.paymentFilter === "pendente" ? " selected" : "") + '>Pendente</option>' +
    '<option value="parcial"' + (state.paymentFilter === "parcial" ? " selected" : "") + '>Parcial</option>' +
    '<option value="pago"' + (state.paymentFilter === "pago" ? " selected" : "") + '>Pago</option>' +
    '</select></label>' +
    '<label class="toolbar-select"><span>Ordenar</span><select class="sort-select" id="sort-order" aria-label="Ordenar encomendas"><option value="date"' + (state.sortMode === "date" ? " selected" : "") + '>Entrega mais próxima</option><option value="newest"' + (state.sortMode === "newest" ? " selected" : "") + '>Mais recentes</option><option value="value"' + (state.sortMode === "value" ? " selected" : "") + '>Maior valor</option></select></label></div>' +
    '<div class="delivery-date-filter"><span class="delivery-filter-label">Data de entrega</span><label class="delivery-date-field"><span>De</span><input id="delivery-from" type="date" value="' + escapeHtml(state.deliveryFrom) + '" aria-label="Data de entrega inicial"></label><label class="delivery-date-field"><span>Até</span><input id="delivery-to" type="date" value="' + escapeHtml(state.deliveryTo) + '" aria-label="Data de entrega final"></label>' + clearDateButton + '</div></div>' +
    '<div class="orders-table-head"><span>Cliente / encomenda</span><span>Data de entrega</span><span>Valor</span><span>Pagamento</span><span>Etapa</span><span></span></div><div id="orders-table-body">' + rows + '</div></section>';
}
function renderOrderTableRow(order) {
  const payLabel = paymentLabel(order);
  const balance = getBalanceCents(order);
  const date = formatDate(order.deliveryDate, { day: "2-digit", month: "short" });
  return '<button class="orders-table-row" type="button" data-action="open-order" data-id="' + escapeHtml(order.id) + '">' +
    '<span class="table-customer"><span class="customer-initials">' + escapeHtml(initials(order.customerName)) + '</span><span class="table-customer-copy"><strong>' + escapeHtml(order.customerName) + '</strong><small>' + escapeHtml(orderDescription(order) || "Sem itens") + '</small></span></span>' +
    '<span class="table-cell"><strong>' + escapeHtml(date) + '</strong><small>' + escapeHtml(order.deliveryTime || "Horário a combinar") + '</small></span>' +
    '<span class="table-cell"><strong>' + formatMoney(order.totalCents) + '</strong><small>' + (balance > 0 ? "Saldo " + formatMoney(balance) : "Sem saldo") + '</small></span>' +
    '<span><span class="payment-pill ' + paymentClass(payLabel) + '">' + payLabel + '</span></span><span><span class="status-pill ' + statusClass(order.status) + '">' + escapeHtml(STATUS_LABELS[order.status] || order.status) + '</span></span><span class="table-chevron">' + icon("chevron") + '</span></button>';
}
function renderSchedule() {
  const today = todayISO();
  const days = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(today, offset);
    days.push({ date: date, orders: sortedOrders(activeOrders().filter(function (order) { return order.deliveryDate === date; })) });
  }
  const daySections = days.map(function (day, index) {
    const dayBalance = day.orders.reduce(function (sum, order) { return sum + getBalanceCents(order); }, 0);
    const title = (index === 0 ? "Hoje · " : "") + formatDate(day.date, { weekday: "long", day: "numeric", month: "long" });
    const count = day.orders.length + (day.orders.length === 1 ? " encomenda" : " encomendas");
    const orders = day.orders.length
      ? day.orders.map(renderScheduleOrder).join("")
      : '<div class="schedule-empty">Nenhuma encomenda para esta data.</div>';
    return '<section class="panel schedule-day"><div class="schedule-group-title"><div class="schedule-day-heading"><h3>' + escapeHtml(title) + '</h3><span>' + count + '</span></div><div class="schedule-day-total"><span>Saldo a receber</span><strong>' + formatMoney(dayBalance) + '</strong></div></div><div class="schedule-day-orders">' + orders + '</div></section>';
  }).join("");
  return '<section class="schedule-header"><div class="schedule-title"><p class="eyebrow">Agenda de entregas</p><h2>Sua semana</h2><p>Veja o que sai do ateliê nos próximos sete dias.</p></div><button class="primary-button" type="button" data-action="new-order">' + icon("plus") + ' Nova encomenda</button></section>' +
    '<section class="schedule-week-list" aria-label="Encomendas nos próximos sete dias">' + daySections + '</section>';
}
function renderScheduleOrder(order) {
  const balance = getBalanceCents(order);
  return '<button class="schedule-order" type="button" data-action="open-order" data-id="' + escapeHtml(order.id) + '">' +
    '<span class="schedule-order-time">' + escapeHtml(order.deliveryTime || "—") + '</span><span class="schedule-product"><strong>' + escapeHtml(order.customerName) + '</strong><small>' + escapeHtml(orderDescription(order)) + '</small></span>' +
    '<span class="schedule-money">' + formatMoney(order.totalCents) + '<small>' + (balance > 0 ? "Falta " + formatMoney(balance) : "Pago") + '</small></span><span class="status-pill ' + statusClass(order.status) + '">' + escapeHtml(STATUS_LABELS[order.status] || order.status) + '</span></button>';
}
function openNewOrder(order, mode) {
  state.openOrderId = null;
  const editing = mode === "edit";
  const duplicating = mode === "duplicate";
  const prefilled = Boolean(order);
  const today = todayISO();
  const date = prefilled ? order.deliveryDate : today;
  const minDate = prefilled && order.deliveryDate < today ? order.deliveryDate : today;
  const title = editing ? "Editar encomenda" : duplicating ? "Duplicar encomenda" : "Nova encomenda";
  const intro = editing
    ? "Atualize os detalhes mantendo o histórico de pagamentos."
    : duplicating
      ? "Revise os detalhes e a data antes de criar a nova encomenda."
      : "Registre os detalhes para acompanhar a entrega e o pagamento.";
  const orderItems = prefilled ? (order.items || []) : [];
  const itemRows = prefilled && orderItems.length
    ? orderItems.map(function (item, index) { return itemEditorRow(index, item); }).join("")
    : itemEditorRow(0);
  const receivedField = editing
    ? '<div class="form-field"><label for="order-paid">Recebido até agora</label><input id="order-paid" class="readonly-field" type="text" value="' + formatMoney(getPaidCents(order)) + '" readonly></div>'
    : '<div class="form-field"><label for="order-paid">Recebido agora (R$)</label><input id="order-paid" name="paidNow" type="number" min="0" step="0.01" inputmode="decimal" value="0" placeholder="0,00"></div>';
  const paymentMethodField = editing ? "" :
    '<div class="form-field"><label for="payment-method">Forma do pagamento inicial</label><select id="payment-method" name="paymentMethod" class="field-select"><option value="Pix">Pix</option><option value="Dinheiro">Dinheiro</option><option value="Cartão">Cartão</option><option value="Transferência">Transferência</option></select></div>';
  const editAttribute = editing ? ' data-edit-id="' + escapeHtml(order.id) + '"' : "";
  const totalValue = prefilled ? (Number(order.totalCents) / 100).toFixed(2) : "";
  const noteValue = prefilled ? escapeHtml(order.notes || "") : "";
  nextItemEditorIndex = prefilled && orderItems.length ? orderItems.length : 1;
  modalRoot.innerHTML = '<div class="modal-backdrop" id="modal-backdrop"><section class="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><h2 id="modal-title">' + title + '</h2><p>' + intro + '</p></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Fechar">' + icon("close") + '</button></div>' +
    '<form class="order-form" id="order-form"' + editAttribute + '><div class="form-section"><div class="form-section-title">Cliente e entrega</div><div class="form-grid">' +
    '<div class="form-field"><label for="customer-name">Nome do cliente</label><input id="customer-name" name="customerName" required maxlength="80" placeholder="Ex.: Ana Souza" value="' + (prefilled ? escapeHtml(order.customerName) : "") + '"></div>' +
    '<div class="form-field"><label for="customer-phone">WhatsApp</label><input id="customer-phone" name="phone" type="tel" maxlength="25" placeholder="(11) 99999-9999" value="' + (prefilled ? escapeHtml(order.phone || "") : "") + '"></div>' +
    '<div class="form-field"><label for="delivery-date">Data de entrega</label><input id="delivery-date" name="deliveryDate" type="date" min="' + minDate + '" value="' + date + '" required></div>' +
    '<div class="form-field"><label for="delivery-time">Horário <span class="field-hint">(opcional)</span></label><input id="delivery-time" name="deliveryTime" type="time" value="' + (prefilled ? escapeHtml(order.deliveryTime || "") : "") + '"></div></div></div>' +
    '<div class="form-section"><div class="form-section-title"><span>O que foi pedido</span><span class="field-hint">Adicione um ou mais itens</span></div><div id="item-editor-list">' + itemRows + '</div><button class="add-item-button" type="button" data-action="add-item">' + icon("plus") + ' Adicionar item</button></div>' +
    '<div class="form-section"><div class="form-section-title">Valor e andamento</div><div class="form-grid">' +
    '<div class="form-field"><label for="order-total">Valor total (R$)</label><input id="order-total" name="total" type="number" min="0.01" step="0.01" inputmode="decimal" required placeholder="0,00" value="' + totalValue + '"></div>' +
    receivedField +
    '<div class="form-field"><label for="order-status">Etapa</label><select id="order-status" name="status" class="field-select">' + statusOptions(editing ? order.status : duplicating ? "orcamento" : "confirmado") + '</select></div>' +
    paymentMethodField +
    '<div class="form-field full"><label for="order-notes">Observações <span class="field-hint">(opcional)</span></label><textarea id="order-notes" name="notes" maxlength="500" placeholder="Detalhes de decoração, retirada ou recado no bolo...">' + noteValue + '</textarea></div></div></div>' +
    '<div class="modal-actions"><button class="secondary-button" type="button" data-action="close-modal">Cancelar</button><button class="primary-button" type="submit">' + icon("check") + (editing ? " Salvar alterações" : duplicating ? " Criar cópia" : " Salvar encomenda") + '</button></div></form></section></div>';
  updateItemRemoveButtons();
  const firstInput = document.getElementById("customer-name");
  if (firstInput) firstInput.focus();
}
function itemEditorRow(index, item) {
  const label = index === 0 ? "Item" : "Outro item";
  const name = item ? escapeHtml(item.name || "") : "";
  const quantity = item ? Math.max(1, Number(item.quantity) || 1) : 1;
  const details = item ? escapeHtml(item.details || "") : "";
  return '<div class="item-editor" data-item-editor><div class="form-field"><label for="item-name-' + index + '">' + label + '</label><input id="item-name-' + index + '" name="itemName" maxlength="100" required placeholder="Ex.: Bolo de chocolate" value="' + name + '"></div>' +
    '<div class="form-field"><label for="item-qty-' + index + '">Qtd.</label><input id="item-qty-' + index + '" name="itemQuantity" type="number" min="1" step="1" value="' + quantity + '" required></div>' +
    '<button class="remove-item" type="button" data-action="remove-item" aria-label="Remover item">' + icon("trash") + '</button><div class="form-field full"><label class="sr-only" for="item-details-' + index + '">Detalhes do item</label><input id="item-details-' + index + '" name="itemDetails" maxlength="180" placeholder="Sabor, tamanho ou decoração (opcional)" value="' + details + '"></div></div>';
}
function updateItemRemoveButtons() {
  const rows = document.querySelectorAll("#item-editor-list [data-item-editor]");
  const cannotRemove = rows.length <= 1;
  rows.forEach(function (row) {
    const button = row.querySelector('[data-action="remove-item"]');
    if (!button) return;
    button.disabled = cannotRemove;
    button.setAttribute("aria-label", cannotRemove ? "Mantenha pelo menos um item" : "Remover item");
    button.title = cannotRemove ? "A encomenda precisa ter pelo menos um item." : "Remover item";
  });
}
function statusOptions(selected) {
  return STATUS_ORDER.map(function (status) { return '<option value="' + status + '"' + (selected === status ? " selected" : "") + '>' + STATUS_LABELS[status] + '</option>'; }).join("");
}
function openOrder(orderId) {
  const order = state.orders.find(function (item) { return item.id === orderId; });
  if (!order) return;
  rememberModalReturnFocus();
  state.openOrderId = orderId;
  modalRoot.innerHTML = renderOrderModal(order);
  focusModalCloseButton();
}
function renderOrderModal(order) {
  const balance = getBalanceCents(order);
  const paid = getPaidCents(order);
  const items = (order.items || []).map(function (item) {
    return '<div class="detail-line"><span><strong>' + escapeHtml(item.name) + (item.quantity > 1 ? " × " + item.quantity : "") + '</strong>' + (item.details ? '<small>' + escapeHtml(item.details) + '</small>' : "") + '</span></div>';
  }).join("");
  const paymentHistory = (order.payments || []).slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).map(function (payment) {
    return '<div class="payment-history-row"><span>' + escapeHtml(formatDate(payment.date, { day: "2-digit", month: "short", year: "numeric" })) + ' · ' + escapeHtml(payment.method || "Pagamento") + '</span><strong>' + formatMoney(payment.amountCents) + '</strong></div>';
  }).join("");
  const whatsAppLink = buildOrderSummaryWhatsAppLink(order);
  const whatsApp = whatsAppLink ? '<a class="secondary-button" href="' + whatsAppLink + '" target="_blank" rel="noopener noreferrer">' + icon("message") + ' Resumo no WhatsApp</a>' : "";
  return '<div class="modal-backdrop" id="modal-backdrop"><section class="modal-card modal-detail" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><h2 id="modal-title">Detalhes da encomenda</h2><p>Confira o combinado e atualize o andamento.</p></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Fechar">' + icon("close") + '</button></div>' +
    '<div class="detail-body"><div class="detail-topline"><div class="detail-customer"><span class="customer-initials">' + escapeHtml(initials(order.customerName)) + '</span><span><h3>' + escapeHtml(order.customerName) + '</h3><p>' + (order.phone ? escapeHtml(order.phone) : "Telefone não informado") + '</p></span></div><div class="detail-status"><label class="sr-only" for="detail-status">Etapa da encomenda</label><select id="detail-status" class="field-select" data-id="' + escapeHtml(order.id) + '">' + statusOptions(order.status) + '</select></div></div>' +
    '<div class="detail-date-card"><span class="date-tile"><small>' + escapeHtml(formatShortWeekday(order.deliveryDate)) + '</small><strong>' + fromISO(order.deliveryDate).getDate() + '</strong></span><span class="detail-date-copy"><strong>' + escapeHtml(formatFullDate(order.deliveryDate)) + '</strong><span>' + escapeHtml(order.deliveryTime || "Horário a combinar") + '</span></span></div>' +
    '<div class="detail-section-label">Itens da encomenda</div>' + (items || '<div class="detail-line"><span><strong>Itens não informados</strong></span></div>') +
    (order.notes ? '<div class="detail-section-label">Observações</div><div class="detail-notes">' + escapeHtml(order.notes) + '</div>' : "") +
    '<div class="detail-section-label">Resumo do pagamento</div><div class="payment-summary"><div><small>Total</small><strong>' + formatMoney(order.totalCents) + '</strong></div><div><small>Recebido</small><strong>' + formatMoney(paid) + '</strong></div><div><small>Saldo</small><strong class="balance-strong">' + formatMoney(balance) + '</strong></div></div>' +
    '<div class="payment-history">' + (paymentHistory || '<div class="payment-history-row"><span>Nenhum pagamento registrado</span><strong>—</strong></div>') + '</div>' +
    (balance > 0 && order.status !== "cancelado" ? '<form class="payment-entry" id="payment-form" data-id="' + escapeHtml(order.id) + '"><div class="form-field"><label for="payment-amount">Registrar pagamento (R$)</label><input id="payment-amount" name="amount" type="number" min="0.01" max="' + (balance / 100).toFixed(2) + '" step="0.01" inputmode="decimal" placeholder="0,00" required></div><div class="form-field"><label for="payment-method-detail">Forma</label><select id="payment-method-detail" name="method"><option>Pix</option><option>Dinheiro</option><option>Cartão</option><option>Transferência</option></select></div><button class="primary-button" type="submit">Registrar</button></form>' : "") +
    '<div class="detail-footer"><button class="delete-button" type="button" data-action="delete-order" data-id="' + escapeHtml(order.id) + '">' + icon("trash") + ' Excluir pedido</button><div class="detail-footer-right"><button class="secondary-button" type="button" data-action="duplicate-order" data-id="' + escapeHtml(order.id) + '">' + icon("copy") + ' Duplicar</button><button class="secondary-button" type="button" data-action="edit-order" data-id="' + escapeHtml(order.id) + '">' + icon("edit") + ' Editar</button>' + whatsApp + '<button class="secondary-button" type="button" data-action="close-modal">Fechar</button></div></div></div></section></div>';
}
function buildOrderSummaryWhatsAppLink(order) {
  const lines = ["Oi, " + order.customerName + "! Segue o resumo da sua encomenda:", orderDescription(order),
    "Entrega: " + formatFullDate(order.deliveryDate) + (order.deliveryTime ? " às " + order.deliveryTime : ""),
    "Total: " + formatMoney(order.totalCents), "Pago: " + formatMoney(getPaidCents(order)), "Saldo: " + formatMoney(getBalanceCents(order))];
  return createWhatsAppLink(order.phone, lines.join("\n"));
}
function closeModal() {
  const returnFocus = state.modalReturnFocus;
  modalRoot.innerHTML = "";
  state.openOrderId = null;
  state.modalReturnFocus = null;
  if (returnFocus && returnFocus.isConnected) returnFocus.focus();
}
function rememberModalReturnFocus() {
  if (!modalRoot.innerHTML && document.activeElement && document.activeElement.nodeType === 1) {
    state.modalReturnFocus = document.activeElement;
  }
}
function focusModalCloseButton() {
  const closeButton = modalRoot.querySelector(".modal-close");
  if (closeButton) closeButton.focus();
}
function showToast(message, type) {
  const region = document.getElementById("toast-region");
  const toast = document.createElement("div");
  const isError = type === "error";
  toast.className = "toast" + (isError ? " toast-error" : "");
  toast.innerHTML = '<span class="toast-mark">' + icon(isError ? "close" : "check") + '</span><span>' + escapeHtml(message) + '</span>';
  region.appendChild(toast);
  window.setTimeout(function () { toast.remove(); }, 3200);
}
function downloadOrdersBackup() {
  try {
    const file = new Blob([createOrdersBackup(state.orders)], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "doce-em-dia-copia-" + todayISO() + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast("Cópia baixada.");
  } catch {
    showToast("Não foi possível preparar a cópia.", "error");
  }
}
async function restoreOrdersBackup(input) {
  const file = input.files && input.files[0];
  input.value = "";
  if (!file) return;

  let orders;
  try {
    orders = readOrdersBackup(await file.text());
  } catch (error) {
    showToast(error.message, "error");
    return;
  }
  if (!window.confirm("Restaurar esta cópia e substituir as " + state.orders.length + " encomendas atuais?")) return;
  if (!saveOrders(orders)) return;
  state.orders = orders;
  closeModal();
  render();
  showToast("Cópia restaurada. " + orders.length + (orders.length === 1 ? " encomenda carregada." : " encomendas carregadas."));
}
function handleOrderSubmit(form) {
  const data = new FormData(form);
  const totalCents = moneyInputToCents(data.get("total"));
  const itemRows = Array.from(form.querySelectorAll("[data-item-editor]"));
  const items = itemRows.map(function (row) {
    return { name: row.querySelector('[name="itemName"]').value.trim(), quantity: Math.max(1, Number(row.querySelector('[name="itemQuantity"]').value) || 1), details: row.querySelector('[name="itemDetails"]').value.trim() };
  }).filter(function (item) { return item.name; });
  const draft = {
    customerName: data.get("customerName"),
    phone: data.get("phone"),
    deliveryDate: data.get("deliveryDate"),
    deliveryTime: data.get("deliveryTime"),
    items: items,
    notes: data.get("notes"),
    totalCents: totalCents,
    status: data.get("status")
  };

  if (form.dataset.editId) {
    const currentOrder = state.orders.find(function (item) { return item.id === form.dataset.editId; });
    if (!currentOrder) {
      showToast("Esta encomenda não está mais disponível.", "error");
      return;
    }
    let updatedOrder;
    try {
      updatedOrder = updateOrder(currentOrder, draft);
    } catch (error) {
      showToast(error.message, "error");
      return;
    }
    const nextOrders = state.orders.map(function (item) {
      return item.id === updatedOrder.id ? updatedOrder : item;
    });
    if (!saveOrders(nextOrders)) return;
    state.orders = nextOrders;
    closeModal();
    render();
    showToast("Alterações salvas.");
    return;
  }

  const paidNowCents = moneyInputToCents(data.get("paidNow"));
  const validation = validateOrderDraft({ ...draft, paidNowCents: paidNowCents });
  if (!validation.valid) { showToast(validation.errors[0], "error"); return; }
  const order = {
    id: makeId(), customerName: draft.customerName.trim(), phone: String(draft.phone || "").trim(),
    deliveryDate: draft.deliveryDate, deliveryTime: draft.deliveryTime, items: items, notes: String(draft.notes || "").trim(),
    totalCents: totalCents, status: draft.status,
    payments: paidNowCents > 0 ? [{ id: makeId(), amountCents: paidNowCents, date: todayISO(), method: data.get("paymentMethod") }] : [],
    createdAt: new Date().toISOString()
  };
  const nextOrders = state.orders.concat(order);
  if (!saveOrders(nextOrders)) return;
  state.orders = nextOrders;
  closeModal();
  render();
  showToast("Encomenda salva. Está na sua agenda.");
}
function handlePaymentSubmit(form) {
  const order = state.orders.find(function (item) { return item.id === form.dataset.id; });
  if (!order) return;
  const data = new FormData(form);
  const amountCents = moneyInputToCents(data.get("amount"));
  let updatedOrder;
  try {
    updatedOrder = recordPayment(order, { id: makeId(), amountCents: amountCents, date: todayISO(), method: data.get("method") });
  } catch (error) {
    showToast(error.message, "error");
    return;
  }
  const nextOrders = state.orders.map(function (item) {
    return item.id === updatedOrder.id ? updatedOrder : item;
  });
  if (!saveOrders(nextOrders)) return;
  state.orders = nextOrders;
  openOrder(order.id);
  render();
  showToast("Pagamento registrado.");
}
function handleAction(actionElement) {
  rememberModalReturnFocus();
  const action = actionElement.dataset.action;
  if (action === "new-order") openNewOrder();
  else if (action === "dismiss-demo-notice") dismissDemoNotice();
  else if (action === "remove-demo-orders") removeDemoOrders();
  else if (action === "close-modal") closeModal();
  else if (action === "open-order") openOrder(actionElement.dataset.id);
  else if (action === "edit-order") {
    const order = state.orders.find(function (item) { return item.id === actionElement.dataset.id; });
    if (order) openNewOrder(order, "edit");
  } else if (action === "duplicate-order") {
    const order = state.orders.find(function (item) { return item.id === actionElement.dataset.id; });
    if (order) openNewOrder(duplicateOrder(order), "duplicate");
  }
  else if (action === "add-item") {
    const list = document.getElementById("item-editor-list");
    if (!list) return;
    const nextIndex = nextItemEditorIndex;
    nextItemEditorIndex += 1;
    list.insertAdjacentHTML("beforeend", itemEditorRow(nextIndex));
    updateItemRemoveButtons();
    list.querySelector("#item-name-" + nextIndex).focus();
  } else if (action === "remove-item") {
    const list = document.getElementById("item-editor-list");
    const row = actionElement.closest("[data-item-editor]");
    if (list && row && list.querySelectorAll("[data-item-editor]").length > 1) {
      row.remove();
      updateItemRemoveButtons();
    }
    else if (row) showToast("A encomenda precisa ter pelo menos um item.", "error");
  } else if (action === "clear-delivery-dates") {
    state.deliveryFrom = "";
    state.deliveryTo = "";
    content.innerHTML = renderOrders();
  } else if (action === "delete-order") {
    const order = state.orders.find(function (item) { return item.id === actionElement.dataset.id; });
    if (order && window.confirm("Excluir a encomenda de " + order.customerName + "? Essa ação não pode ser desfeita.")) {
      const nextOrders = state.orders.filter(function (item) { return item.id !== order.id; });
      if (!saveOrders(nextOrders)) return;
      state.orders = nextOrders;
      closeModal();
      render();
      showToast("Encomenda excluída.");
    }
  } else if (action === "show-help") showHelp();
  else if (action === "export-backup") downloadOrdersBackup();
  else if (action === "import-backup") document.getElementById("backup-file").click();
  else if (action === "show-overdue") showOverdueNotifications();
}
function dismissDemoNotice() {
  state.showDemoNotice = false;
  try { if (browserStorage) browserStorage.setItem(DEMO_NOTICE_STORAGE_KEY, "dismissed"); }
  catch { /* The notice stays dismissed for this session if storage is unavailable. */ }
  render();
  content.focus();
}
function removeDemoOrders() {
  const demoOrders = getDemoOrders(state.orders);
  if (!demoOrders.length) {
    dismissDemoNotice();
    return;
  }
  const confirmation = "Remover " + demoOrders.length
    + (demoOrders.length === 1 ? " pedido de exemplo" : " pedidos de exemplo")
    + "? As outras encomendas serão mantidas.";
  if (!window.confirm(confirmation)) return;
  const demoIds = new Set(demoOrders.map(function (order) { return order.id; }));
  const nextOrders = state.orders.filter(function (order) { return !demoIds.has(order.id); });
  if (!saveOrders(nextOrders)) return;
  state.orders = nextOrders;
  dismissDemoNotice();
  showToast("Exemplos removidos. Suas encomendas foram mantidas.");
}
function showOverdueNotifications() {
  const overdue = getOverdueOrders(state.orders);
  const notificationRows = overdue.length
    ? overdue.map(function (order) {
        const whatsAppLink = createWhatsAppLink(order.phone, buildOverdueWhatsAppMessage(order));
        const whatsAppAction = whatsAppLink
          ? '<a class="secondary-button overdue-whatsapp-button" href="' + whatsAppLink + '" target="_blank" rel="noopener noreferrer" aria-label="Preparar mensagem de atraso para ' + escapeHtml(order.customerName) + ' no WhatsApp">' + icon("message") + ' Avisar</a>'
          : '<span class="overdue-whatsapp-disabled" title="Cadastre um telefone para preparar a mensagem">Sem telefone</span>';
        return '<div class="overdue-notification"><button class="overdue-notification-open" type="button" data-action="open-order" data-id="' + escapeHtml(order.id) + '"><span class="overdue-mark">' + icon("clock") + '</span><span class="overdue-copy"><strong>' + escapeHtml(order.customerName) + '</strong><small>' + escapeHtml(orderDescription(order)) + '</small></span><span class="overdue-notification-date"><strong>' + escapeHtml(formatDate(order.deliveryDate, { day: "2-digit", month: "short" })) + '</strong><small>' + escapeHtml(STATUS_LABELS[order.status]) + '</small></span>' + icon("chevron", "overdue-chevron") + '</button>' + whatsAppAction + '</div>';
      }).join("")
    : '<div class="overdue-empty"><span class="empty-illustration">' + icon("check") + '</span><strong>Tudo em dia</strong><p>Você não tem encomendas atrasadas.</p></div>';
  modalRoot.innerHTML = '<div class="modal-backdrop" id="modal-backdrop"><section class="modal-card modal-detail" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><h2 id="modal-title">Encomendas atrasadas</h2><p>Pedidos em andamento cuja data de entrega já passou.</p></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Fechar">' + icon("close") + '</button></div><div class="detail-body"><div class="overdue-notification-list">' + notificationRows + '</div><div class="modal-actions"><button class="secondary-button" type="button" data-action="close-modal">Fechar</button></div></div></section></div>';
  focusModalCloseButton();
}
function showHelp() {
  modalRoot.innerHTML = '<div class="modal-backdrop" id="modal-backdrop"><section class="modal-card modal-detail" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-head"><div><h2 id="modal-title">Um jeito simples de se organizar</h2><p>Comece pela encomenda que chegou hoje.</p></div><button class="modal-close" type="button" data-action="close-modal" aria-label="Fechar">' + icon("close") + '</button></div><div class="detail-body"><div class="detail-line"><span><strong>1. Registre o combinado</strong><small>Cliente, itens, data de entrega e valor.</small></span></div><div class="detail-line"><span><strong>2. Acompanhe a produção</strong><small>Atualize a etapa conforme o pedido avança.</small></span></div><div class="detail-line"><span><strong>3. Registre cada pagamento</strong><small>O saldo se atualiza e fica visível no pedido.</small></span></div><div class="form-divider"></div><div class="detail-notes">Na primeira abertura, o app inclui pedidos de exemplo. Você pode excluí-los e cadastrar os seus. Os dados ficam salvos neste navegador.</div><div class="backup-panel"><div><strong>Leve suas encomendas com você</strong><small>Baixe uma cópia para guardar ou restaurar seus dados em outro navegador.</small></div><div class="backup-actions"><button class="secondary-button" type="button" data-action="export-backup">Baixar cópia</button><button class="secondary-button" type="button" data-action="import-backup">Restaurar cópia</button><input id="backup-file" type="file" accept="application/json,.json" hidden></div></div><div class="modal-actions"><button class="primary-button" type="button" data-action="close-modal">Entendi</button></div></div></section></div>';
  focusModalCloseButton();
}

document.addEventListener("click", function (event) {
  const navButton = event.target.closest("[data-view]");
  if (navButton) { setView(navButton.dataset.view); return; }
  const actionElement = event.target.closest("[data-action]");
  if (actionElement) { handleAction(actionElement); return; }
  if (event.target.id === "modal-backdrop") closeModal();
});
document.addEventListener("submit", function (event) {
  if (event.target.id === "order-form") { event.preventDefault(); handleOrderSubmit(event.target); }
  else if (event.target.id === "payment-form") { event.preventDefault(); handlePaymentSubmit(event.target); }
});
document.addEventListener("change", function (event) {
  if (event.target.id === "backup-file") {
    void restoreOrdersBackup(event.target);
    return;
  }
  if (event.target.id === "status-filter") {
    state.statusFilter = event.target.value;
    content.innerHTML = renderOrders();
  }
  if (event.target.id === "payment-filter") {
    state.paymentFilter = event.target.value;
    content.innerHTML = renderOrders();
  }
  if (event.target.id === "delivery-from" || event.target.id === "delivery-to") {
    state.deliveryFrom = document.getElementById("delivery-from").value;
    state.deliveryTo = document.getElementById("delivery-to").value;
    content.innerHTML = renderOrders();
  }
  if (event.target.id === "detail-status") {
    const order = state.orders.find(function (item) { return item.id === event.target.dataset.id; });
    if (!order) return;
    const nextOrders = state.orders.map(function (item) {
      return item.id === order.id ? { ...item, status: event.target.value } : item;
    });
    if (!saveOrders(nextOrders)) {
      openOrder(order.id);
      return;
    }
    state.orders = nextOrders;
    openOrder(order.id);
    render();
    showToast("Etapa atualizada.");
  }
  if (event.target.id === "sort-order") {
    state.sortMode = event.target.value;
    const body = document.getElementById("orders-table-body");
    if (body) {
      const filtered = getFilteredOrders();
      body.innerHTML = filtered.length ? filtered.map(renderOrderTableRow).join("") : '<div class="no-results">Nenhuma encomenda encontrada.</div>';
    }
  }
});
document.addEventListener("input", function (event) {
  if (event.target.id === "quick-search") {
    state.searchTerm = event.target.value.trim();
    if (state.searchTerm && state.view !== "orders") {
      state.view = "orders";
      state.statusFilter = "todos";
      updateHeader();
      content.innerHTML = renderOrders();
      return;
    }
    if (state.view === "orders") content.innerHTML = renderOrders();
  }
});
document.addEventListener("keydown", function (event) {
  if (modalRoot.innerHTML) {
    if (event.key === "Escape") {
      closeModal();
      return;
    }
    if (event.key === "Tab") {
      const dialog = modalRoot.querySelector('[role="dialog"]');
      const focusable = dialog && Array.from(dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'));
      if (focusable && focusable.length) {
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
    }
  }
  if (!modalRoot.innerHTML && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    quickSearch.focus();
  }
});
document.querySelector(".help-button").addEventListener("click", function (event) {
  rememberModalReturnFocus();
  showHelp();
});
themeToggle.addEventListener("click", function () {
  applyTheme(state.theme === "dark" ? "light" : "dark", true);
});
render();
