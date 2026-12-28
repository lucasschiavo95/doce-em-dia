import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createDemoOrders } from "../../src/domain.js";

const storageKey = "doce-em-dia.orders.v1";
const themeStorageKey = "doce-em-dia.theme.v1";

async function openAppWithOrders(page, orders) {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(({ key, value }) => {
    if (window.localStorage.getItem(key) === null) {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  }, { key: storageKey, value: orders });
  await page.goto("/");
  return pageErrors;
}

async function openAppWithFailingWrites(page, orders) {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(({ key, value }) => {
    window.localStorage.setItem(key, JSON.stringify(value));
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (itemKey, itemValue) {
      if (itemKey === key) throw new DOMException("Quota exceeded", "QuotaExceededError");
      return originalSetItem.call(this, itemKey, itemValue);
    };
  }, { key: storageKey, value: orders });
  await page.goto("/");
  return pageErrors;
}

async function openFreshApp(page) {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");
  return pageErrors;
}

function overdueOrder(overrides = {}) {
  return {
    id: "overdue-order",
    customerName: "Ana Souza",
    phone: "(11) 98765-4321",
    deliveryDate: "2000-01-01",
    deliveryTime: "12:30",
    status: "confirmado",
    items: [{ name: "Bolo de baunilha", quantity: 1 }],
    totalCents: 12000,
    payments: [],
    ...overrides
  };
}

function backupFile(orders) {
  return JSON.stringify({
    format: "doce-em-dia-backup",
    version: 1,
    exportedAt: "2026-12-26T12:00:00.000Z",
    orders
  });
}

function backupOrder(overrides = {}) {
  return {
    id: "restored-order",
    customerName: "Bia Restaurada",
    phone: "11987654321",
    deliveryDate: "2027-01-10",
    deliveryTime: "10:30",
    items: [{ name: "Bolo de limão", quantity: 1, details: "" }],
    notes: "",
    totalCents: 12000,
    status: "confirmado",
    payments: [],
    createdAt: "2026-12-20T12:00:00.000Z",
    ...overrides
  };
}

function largeBackupOrders(count) {
  const notes = ("Conferir os detalhes da decoração e confirmar a embalagem. ").repeat(25);
  return Array.from({ length: count }, (_, index) => backupOrder({
    id: "large-order-" + index,
    customerName: "Cliente " + index,
    notes
  }));
}

function performanceOrders(count) {
  return Array.from({ length: count }, (_, index) => ({
    id: "performance-order-" + index,
    customerName: "Cliente " + index,
    phone: "11987654321",
    deliveryDate: "2030-01-10",
    deliveryTime: "12:00",
    items: [{ name: "Bolo de teste", quantity: 1, details: "" }],
    notes: "",
    totalCents: 12000,
    status: "confirmado",
    payments: [],
    createdAt: "2026-12-20T12:00:00.000Z"
  }));
}

function filterableLargeOrders(count) {
  return Array.from({ length: count }, (_, index) => {
    const category = index % 4;
    const payments = category === 0
      ? [{ id: "payment-" + index, amountCents: 12000, date: "2027-01-01", method: "Pix" }]
      : category === 2
        ? [{ id: "payment-" + index, amountCents: 3000, date: "2027-01-01", method: "Pix" }]
        : [];
    return {
      id: "filter-order-" + index,
      customerName: "Pedido grande " + index,
      phone: "11987654321",
      deliveryDate: "2027-01-0" + (category + 1),
      deliveryTime: "12:00",
      items: [{ name: "Bolo de teste", quantity: 1, details: "" }],
      notes: "",
      totalCents: 12000,
      status: index % 2 === 0 ? "confirmado" : "orcamento",
      payments,
      createdAt: "2026-12-20T12:00:00.000Z"
    };
  });
}

async function uploadBackupFile(page, contents) {
  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restaurar cópia" }).click();
  const fileChooser = await fileChooserPromise;
  await fileChooser.setFiles({
    name: "arquivo-invalido.json",
    mimeType: "application/json",
    buffer: Buffer.from(contents)
  });
}

async function startOrderRenderMeasurement(page, expectedRows) {
  await page.evaluate((rowCount) => {
    const content = document.getElementById("app-content");
    window.__orderRenderDuration = null;
    const startedAt = performance.now();
    const observer = new MutationObserver(() => {
      const tableBody = document.getElementById("orders-table-body");
      if (!tableBody || tableBody.querySelectorAll(".orders-table-row").length !== rowCount) return;
      window.__orderRenderDuration = performance.now() - startedAt;
      observer.disconnect();
    });
    observer.observe(content, { childList: true, subtree: true });
  }, expectedRows);
}

async function getOrderRenderDuration(page) {
  return page.evaluate(() => window.__orderRenderDuration);
}

async function deliveryDatesFromToday(page, count) {
  return page.evaluate((dateCount) => Array.from({ length: dateCount }, (_, offset) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }), count);
}

test("inicia no dashboard com pedidos de hoje e de todos os sete dias seguintes", async ({ page }) => {
  const dates = await deliveryDatesFromToday(page, 9);
  const orders = [
    overdueOrder({
      id: "startup-today-later",
      customerName: "Bia Tarde",
      deliveryDate: dates[0],
      deliveryTime: "16:00",
      items: [{ name: "Bolo da tarde", quantity: 1 }],
      totalCents: 12000,
      payments: []
    }),
    overdueOrder({
      id: "startup-today-earlier",
      customerName: "Ana Cedo",
      deliveryDate: dates[0],
      deliveryTime: "09:00",
      items: [{ name: "Bolo de manhã", quantity: 1 }],
      status: "confirmado",
      totalCents: 15000,
      payments: [{ id: "startup-today-payment", amountCents: 5000, method: "Pix", date: dates[0] }]
    }),
    overdueOrder({
      id: "startup-tomorrow",
      customerName: "Caio Amanhã",
      deliveryDate: dates[1],
      deliveryTime: "11:30",
      items: [{ name: "Torta de limão", quantity: 1 }],
      status: "em-producao",
      totalCents: 12000,
      payments: [{ id: "startup-tomorrow-payment", amountCents: 3000, method: "Pix", date: dates[0] }]
    }),
    overdueOrder({
      id: "startup-last-day",
      customerName: "Duda Último Dia",
      deliveryDate: dates[7],
      deliveryTime: "14:00",
      items: [{ name: "Caixa de doces", quantity: 2 }],
      status: "pronto"
    }),
    overdueOrder({
      id: "startup-outside-range",
      customerName: "Eva Fora do Período",
      deliveryDate: dates[8],
      deliveryTime: "10:00"
    })
  ];
  const pageErrors = await openAppWithOrders(page, orders);

  await expect(page.getByRole("heading", { name: "Seu ateliê, em ordem." })).toBeVisible();
  const todayPanel = page.locator(".dashboard-grid .panel").nth(0);
  const upcomingPanel = page.locator(".dashboard-grid .panel").nth(1);
  const todayCards = todayPanel.locator(".order-card");
  await expect(todayCards).toHaveCount(2);
  await expect(todayCards.nth(0).locator(".order-time")).toHaveText("09:00");
  await expect(todayCards.nth(0)).toContainText("Ana Cedo");
  await expect(todayCards.nth(0).locator(".order-summary")).toContainText("Bolo de manhã");
  await expect(todayCards.nth(0).locator(".status-pill")).toContainText("Confirmado");
  await expect(todayCards.nth(0).locator(".order-balance")).toContainText("100,00");
  await expect(todayCards.nth(1).locator(".order-time")).toHaveText("16:00");

  const upcomingCards = upcomingPanel.locator(".order-card");
  await expect(upcomingCards).toHaveCount(2);
  const tomorrowCard = upcomingCards.filter({ hasText: "Caio Amanhã" });
  await expect(tomorrowCard).toContainText("Torta de limão");
  await expect(tomorrowCard.locator(".order-time")).toHaveText("11:30");
  await expect(tomorrowCard.locator(".status-pill")).toContainText("Em produção");
  await expect(tomorrowCard.locator(".order-balance")).toContainText("90,00");
  await expect(upcomingPanel).toContainText("Duda Último Dia");
  await expect(upcomingPanel).not.toContainText("Eva Fora do Período");
  expect(pageErrors).toEqual([]);
});

test("inicia a agenda como lista semanal e calcula saldo por dia", async ({ page }) => {
  const dates = await deliveryDatesFromToday(page, 7);
  const orders = [
    overdueOrder({
      id: "schedule-day-one-early",
      customerName: "Ana Dia Dois Cedo",
      deliveryDate: dates[2],
      deliveryTime: "09:00",
      totalCents: 12000,
      payments: [{ id: "schedule-payment-one", amountCents: 2000, method: "Pix", date: dates[0] }]
    }),
    overdueOrder({
      id: "schedule-day-one-late",
      customerName: "Bia Dia Dois Tarde",
      deliveryDate: dates[2],
      deliveryTime: "15:30",
      totalCents: 6000,
      payments: []
    }),
    overdueOrder({
      id: "schedule-paid-order",
      customerName: "Caio Pago",
      deliveryDate: dates[6],
      totalCents: 8000,
      payments: [{ id: "schedule-payment-paid", amountCents: 8000, method: "Dinheiro", date: dates[0] }]
    })
  ];
  const pageErrors = await openAppWithOrders(page, orders);

  await page.locator('.nav-item[data-view="schedule"]').click();

  const days = page.locator(".schedule-day");
  await expect(page.getByRole("heading", { name: "Sua semana" })).toBeVisible();
  await expect(days).toHaveCount(7);
  await expect(days.nth(0).locator(".schedule-day-heading h3")).toContainText("Hoje");
  await expect(days.nth(1).locator(".schedule-order")).toHaveCount(0);
  await expect(days.nth(1).locator(".schedule-day-total strong")).toContainText("0,00");

  const dayWithOrders = days.filter({ hasText: "Ana Dia Dois Cedo" });
  await expect(dayWithOrders.locator(".schedule-day-heading span")).toHaveText("2 encomendas");
  await expect(dayWithOrders.locator(".schedule-day-total strong")).toContainText("160,00");
  await expect(dayWithOrders.locator(".schedule-order").nth(0).locator(".schedule-product strong")).toHaveText("Ana Dia Dois Cedo");
  await expect(dayWithOrders.locator(".schedule-order").nth(1).locator(".schedule-product strong")).toHaveText("Bia Dia Dois Tarde");

  const paidDay = days.filter({ hasText: "Caio Pago" });
  await expect(paidDay.locator(".schedule-day-total strong")).toContainText("0,00");
  expect(pageErrors).toEqual([]);
});

test("guia uma pessoa nova pelos exemplos e pela navegação móvel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors = await openFreshApp(page);

  await expect(page.getByRole("heading", { name: "Seu ateliê, em ordem." })).toBeVisible();
  await expect(page.locator(".mobile-nav")).toBeVisible();
  const initialOrders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(initialOrders).toHaveLength(5);

  const helpButton = page.getByRole("button", { name: "Ajuda" });
  await helpButton.click();
  const helpDialog = page.getByRole("dialog", { name: "Um jeito simples de se organizar" });
  await expect(helpDialog).toBeVisible();
  await expect(helpDialog.getByText(/pedidos de exemplo/i)).toBeVisible();
  await expect(helpDialog.getByText(/salvos neste navegador/i)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(helpDialog).toHaveCount(0);
  await expect(helpButton).toBeFocused();

  await page.getByRole("button", { name: "Pedidos" }).click();
  await expect(page.getByRole("heading", { name: "Encomendas" })).toBeVisible();
  await page.getByRole("button", { name: "Agenda" }).click();
  await expect(page.getByRole("heading", { name: "Sua semana" })).toBeVisible();

  await page.getByRole("button", { name: /Nova encomenda/ }).first().click();
  const newOrderDialog = page.getByRole("dialog", { name: "Nova encomenda" });
  await newOrderDialog.getByLabel("Nome do cliente").fill("Meu primeiro pedido");
  await newOrderDialog.getByLabel("WhatsApp").fill("(11) 91234-5678");
  await newOrderDialog.getByLabel("Item", { exact: true }).fill("Bolo de estreia");
  await newOrderDialog.getByLabel("Qtd.").fill("1");
  await newOrderDialog.getByLabel("Valor total (R$)").fill("160.00");
  const today = await page.evaluate(() => {
    const date = new Date();
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  });
  await newOrderDialog.getByLabel("Data de entrega").fill(today);
  await newOrderDialog.getByRole("button", { name: /Salvar encomenda/ }).click();

  await expect(newOrderDialog).toHaveCount(0);
  await expect(page.locator(".schedule-order").filter({ hasText: "Meu primeiro pedido" })).toBeVisible();
  const ordersAfterFirstUse = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(ordersAfterFirstUse).toHaveLength(6);
  expect(ordersAfterFirstUse.some((order) => order.customerName === "Meu primeiro pedido")).toBe(true);
  expect(pageErrors).toEqual([]);
});

test("mostra o aviso de exemplos na primeira visita e guarda quando a pessoa o dispensa", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const pageErrors = await openFreshApp(page);
  const notice = page.locator(".demo-notice");

  await expect(notice).toContainText("As encomendas iniciais são exemplos");
  await expect(notice).toContainText("Os dados ficam salvos neste navegador.");
  await expect(notice.getByRole("button", { name: "Entendi" })).toBeVisible();
  const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport);

  await notice.getByRole("button", { name: "Entendi" }).click();
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("doce-em-dia.demo-notice.v1"))).toBe("dismissed");

  await page.reload();
  await expect(page.locator(".demo-notice")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("mostra o aviso para pedidos de exemplo salvos antes do aviso existir", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, createDemoOrders());

  await expect(page.locator(".demo-notice")).toContainText("As encomendas iniciais são exemplos");
  expect(pageErrors).toEqual([]);
});

test("não mostra o aviso quando já existem encomendas próprias", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder()]);

  await expect(page.locator(".demo-notice")).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("alterna o modo escuro e mantém a preferência após recarregar", async ({ page }) => {
  const pageErrors = await openFreshApp(page);
  const root = page.locator("html");
  const darkToggle = page.getByRole("button", { name: "Ativar modo escuro" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(darkToggle).toHaveAttribute("aria-pressed", "false");

  await darkToggle.click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  const lightToggle = page.getByRole("button", { name: "Ativar modo claro" });
  await expect(lightToggle).toHaveAttribute("aria-pressed", "true");
  expect(await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor)).toBe("rgb(20, 24, 22)");
  expect(await page.locator(".welcome-row h2").evaluate((heading) => getComputedStyle(heading).color)).toBe("rgb(238, 234, 228)");
  expect(await page.evaluate((key) => localStorage.getItem(key), themeStorageKey)).toBe("dark");

  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Ativar modo claro" }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate((key) => localStorage.getItem(key), themeStorageKey)).toBe("light");
  expect(pageErrors).toEqual([]);
});

test("usa o modo escuro em celulares sem rolagem horizontal e mantém a preferência", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const pageErrors = await openFreshApp(page);
  const root = page.locator("html");
  const darkToggle = page.getByRole("button", { name: "Ativar modo escuro" });
  await expect(page.locator(".mobile-nav")).toBeVisible();
  await expect(darkToggle).toBeVisible();
  await darkToggle.click();
  await expect(root).toHaveAttribute("data-theme", "dark");

  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 780 });
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth
    }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
    await expect(page.getByRole("button", { name: "Ativar modo claro" })).toBeVisible();
  }

  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Ativar modo claro" }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate((key) => localStorage.getItem(key), themeStorageKey)).toBe("light");
  expect(pageErrors).toEqual([]);
});

test("restaura o modo escuro salvo ao iniciar novamente em um celular", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript((key) => localStorage.setItem(key, "dark"), themeStorageKey);
  await page.goto("/");

  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".mobile-nav")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ativar modo claro" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".welcome-row h2")).toBeVisible();
  expect(await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor)).toBe("rgb(20, 24, 22)");
  expect(await page.evaluate((key) => localStorage.getItem(key), themeStorageKey)).toBe("dark");

  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Ativar modo claro" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("baixa uma cópia JSON com as encomendas salvas", async ({ page }) => {
  const pageErrors = await openFreshApp(page);
  const ordersBefore = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  await page.locator(".help-button").click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar cópia" }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(/^doce-em-dia-copia-\d{4}-\d{2}-\d{2}\.json$/);
  const contents = await readFile(await download.path(), "utf8");
  const backup = JSON.parse(contents);
  expect(backup).toMatchObject({ format: "doce-em-dia-backup", version: 1 });
  expect(backup.orders).toEqual(ordersBefore);
  expect(pageErrors).toEqual([]);
});

test("exporta uma cópia vazia quando não há encomendas", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, []);
  await page.locator(".help-button").click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar cópia" }).click();
  const download = await downloadPromise;
  const backup = JSON.parse(await readFile(await download.path(), "utf8"));

  expect(backup).toMatchObject({ format: "doce-em-dia-backup", version: 1, orders: [] });
  expect(pageErrors).toEqual([]);
});

test("exporta encomendas com pagamentos parciais e preserva cada lançamento", async ({ page }) => {
  const orders = [
    backupOrder({
      id: "partial-export-order-one",
      customerName: "Ana Pagamento Parcial",
      totalCents: 18000,
      payments: [
        { id: "partial-export-pix", amountCents: 5000, date: "2026-12-20", method: "Pix" },
        { id: "partial-export-cash", amountCents: 2500, date: "2026-12-21", method: "Dinheiro" }
      ]
    }),
    backupOrder({
      id: "partial-export-order-two",
      customerName: "Bia Sinal Pago",
      totalCents: 25000,
      payments: [
        { id: "partial-export-card", amountCents: 10000, date: "2026-12-22", method: "Cartão" }
      ]
    })
  ];
  const pageErrors = await openAppWithOrders(page, orders);
  await page.locator(".help-button").click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar cópia" }).click();
  const download = await downloadPromise;
  const backup = JSON.parse(await readFile(await download.path(), "utf8"));

  expect(backup).toMatchObject({ format: "doce-em-dia-backup", version: 1 });
  expect(backup.orders).toEqual(orders);
  expect(backup.orders.map(({ totalCents, payments }) => ({
    totalCents,
    receivedCents: payments.reduce((sum, payment) => sum + payment.amountCents, 0),
    payments
  }))).toEqual([
    {
      totalCents: 18000,
      receivedCents: 7500,
      payments: [
        { id: "partial-export-pix", amountCents: 5000, date: "2026-12-20", method: "Pix" },
        { id: "partial-export-cash", amountCents: 2500, date: "2026-12-21", method: "Dinheiro" }
      ]
    },
    {
      totalCents: 25000,
      receivedCents: 10000,
      payments: [
        { id: "partial-export-card", amountCents: 10000, date: "2026-12-22", method: "Cartão" }
      ]
    }
  ]);
  const savedOrders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(savedOrders).toEqual(orders);
  expect(pageErrors).toEqual([]);
});

test("exporta encomendas canceladas mantendo etapa e pagamentos", async ({ page }) => {
  const orders = [
    backupOrder({
      id: "cancelled-export-partial-order",
      customerName: "Lia Cancelada com Sinal",
      status: "cancelado",
      totalCents: 12000,
      payments: [{ id: "cancelled-export-payment", amountCents: 4000, date: "2026-12-20", method: "Pix" }]
    }),
    backupOrder({
      id: "cancelled-export-unpaid-order",
      customerName: "Nina Cancelada sem Sinal",
      status: "cancelado",
      payments: []
    }),
    backupOrder({
      id: "active-export-order",
      customerName: "Bia Pedido Ativo"
    })
  ];
  const pageErrors = await openAppWithOrders(page, orders);
  await page.locator(".help-button").click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar cópia" }).click();
  const download = await downloadPromise;
  const backup = JSON.parse(await readFile(await download.path(), "utf8"));

  expect(backup).toMatchObject({ format: "doce-em-dia-backup", version: 1 });
  expect(backup.orders).toEqual(orders);
  expect(backup.orders.map(({ id, status }) => ({ id, status }))).toEqual([
    { id: "cancelled-export-partial-order", status: "cancelado" },
    { id: "cancelled-export-unpaid-order", status: "cancelado" },
    { id: "active-export-order", status: "confirmado" }
  ]);
  expect(backup.orders[0].payments).toEqual([
    { id: "cancelled-export-payment", amountCents: 4000, date: "2026-12-20", method: "Pix" }
  ]);
  const savedOrders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(savedOrders).toEqual(orders);
  expect(pageErrors).toEqual([]);
});

test("exporta todas as encomendas em uma cópia grande", async ({ page }) => {
  const orders = largeBackupOrders(1000);
  orders[500].payments = [{ id: "large-payment-500", amountCents: 4000, date: "2026-12-20", method: "Pix" }];
  const pageErrors = await openAppWithOrders(page, orders);
  await page.locator(".help-button").click();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar cópia" }).click();
  const download = await downloadPromise;
  const contents = await readFile(await download.path(), "utf8");
  const backup = JSON.parse(contents);

  expect(Buffer.byteLength(contents)).toBeGreaterThan(1_000_000);
  expect(backup).toMatchObject({ format: "doce-em-dia-backup", version: 1 });
  expect(backup.orders).toHaveLength(1000);
  expect(backup.orders[0]).toEqual(orders[0]);
  expect(backup.orders[500]).toEqual(orders[500]);
  expect(backup.orders[999]).toEqual(orders[999]);
  expect(pageErrors).toEqual([]);
});

test("restaura uma cópia confirmada e substitui as encomendas atuais", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder({ id: "before-restore" })]);
  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restaurar cópia" }).click();
  const fileChooser = await fileChooserPromise;
  page.once("dialog", (dialog) => dialog.accept());
  await fileChooser.setFiles({
    name: "doce-em-dia-copia.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupFile([backupOrder()]))
  });

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Cópia restaurada. 1 encomenda carregada.");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([backupOrder()]);
  expect(pageErrors).toEqual([]);
});

test("importa encomendas com pagamentos parciais e preserva valores e histórico", async ({ page }) => {
  const importedOrders = [
    backupOrder({
      id: "partial-import-order-one",
      customerName: "Ana Importada Parcial",
      totalCents: 18000,
      payments: [
        { id: "partial-import-pix", amountCents: 5000, date: "2026-12-20", method: "Pix" },
        { id: "partial-import-cash", amountCents: 2500, date: "2026-12-21", method: "Dinheiro" }
      ]
    }),
    backupOrder({
      id: "partial-import-order-two",
      customerName: "Bia Importada com Sinal",
      totalCents: 25000,
      payments: [
        { id: "partial-import-card", amountCents: 10000, date: "2026-12-22", method: "Cartão" }
      ]
    })
  ];
  const pageErrors = await openAppWithOrders(page, [overdueOrder({ id: "before-partial-import" })]);
  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restaurar cópia" }).click();
  const fileChooser = await fileChooserPromise;
  page.once("dialog", (dialog) => dialog.accept());
  await fileChooser.setFiles({
    name: "encomendas-com-pagamentos-parciais.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupFile(importedOrders))
  });

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Cópia restaurada. 2 encomendas carregadas.");
  const savedOrders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(savedOrders).toEqual(importedOrders);

  const details = await openOrderDetailsFromOrdersList(page, importedOrders[0].id);
  await expect(details.locator(".payment-summary")).toContainText("180,00");
  await expect(details.locator(".payment-summary")).toContainText("75,00");
  await expect(details.locator(".payment-summary")).toContainText("105,00");
  await expect(details.locator(".payment-history-row")).toHaveCount(2);
  await expect(details.locator(".payment-history-row").filter({ hasText: "Pix" })).toContainText("50,00");
  await expect(details.locator(".payment-history-row").filter({ hasText: "Dinheiro" })).toContainText("25,00");
  expect(pageErrors).toEqual([]);
});

test("restaura uma encomenda cancelada e a mantém fora dos pedidos ativos", async ({ page }) => {
  const cancelled = backupOrder({
    id: "cancelled-backup-order",
    customerName: "Ana Cancelada Restaurada",
    deliveryDate: "2000-01-01",
    status: "cancelado",
    payments: [{ id: "cancelled-backup-payment", amountCents: 4000, date: "2000-01-01", method: "Pix" }]
  });
  const pageErrors = await openAppWithOrders(page, [overdueOrder({ id: "replaced-by-cancelled-backup" })]);
  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Restaurar/ }).click();
  const fileChooser = await fileChooserPromise;
  page.once("dialog", (dialog) => dialog.accept());
  await fileChooser.setFiles({
    name: "encomendas-canceladas.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupFile([cancelled]))
  });

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#nav-order-count")).toHaveText("0");
  await expect(page.locator(".overdue-banner")).toHaveCount(0);
  const restored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(restored).toEqual([cancelled]);

  await page.locator('.nav-item[data-view="orders"]').click();
  await page.getByLabel("Filtrar por etapa").selectOption("cancelado");
  const rows = page.locator(".orders-table-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Ana Cancelada Restaurada");
  await expect(rows.first()).toContainText("Cancelado");
  await expect(rows.first().locator(".payment-pill")).toContainText("Parcial");
  expect(pageErrors).toEqual([]);
});

test("restaura encomendas canceladas junto com encomendas ativas sem misturar as etapas", async ({ page }) => {
  const cancelled = backupOrder({
    id: "mixed-cancelled-backup-order",
    customerName: "Bia Cancelada",
    deliveryDate: "2000-01-01",
    status: "cancelado",
    payments: [{ id: "mixed-cancelled-payment", amountCents: 2000, date: "2000-01-01", method: "Dinheiro" }]
  });
  const active = backupOrder({ id: "mixed-active-backup-order", customerName: "Caio Ativo" });
  const pageErrors = await openAppWithOrders(page, []);
  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /Restaurar/ }).click();
  const fileChooser = await fileChooserPromise;
  page.once("dialog", (dialog) => dialog.accept());
  await fileChooser.setFiles({
    name: "encomendas-mistas.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupFile([cancelled, active]))
  });

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#nav-order-count")).toHaveText("1");
  const restored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(restored).toEqual([cancelled, active]);

  await page.locator('.nav-item[data-view="orders"]').click();
  const statusFilter = page.getByLabel("Filtrar por etapa");
  const rows = page.locator(".orders-table-row");
  await statusFilter.selectOption("cancelado");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Bia Cancelada");
  await statusFilter.selectOption("confirmado");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Caio Ativo");
  expect(pageErrors).toEqual([]);
});

test("importa várias encomendas canceladas e mantém status e pagamentos após recarregar", async ({ page }) => {
  const cancelledOrders = [
    backupOrder({
      id: "import-cancelled-partial-order",
      customerName: "Lia Cancelada Parcial",
      status: "cancelado",
      totalCents: 12000,
      payments: [{ id: "import-cancelled-payment", amountCents: 4000, date: "2026-12-20", method: "Pix" }]
    }),
    backupOrder({
      id: "import-cancelled-unpaid-order",
      customerName: "Nina Cancelada sem Sinal",
      status: "cancelado",
      payments: []
    })
  ];
  const pageErrors = await openAppWithOrders(page, []);
  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restaurar cópia" }).click();
  const fileChooser = await fileChooserPromise;
  page.once("dialog", (dialog) => dialog.accept());
  await fileChooser.setFiles({
    name: "duas-encomendas-canceladas.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupFile(cancelledOrders))
  });

  await expect(page.locator(".toast")).toContainText("Cópia restaurada. 2 encomendas carregadas.");
  await expect(page.locator("#nav-order-count")).toHaveText("0");
  let savedOrders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(savedOrders).toEqual(cancelledOrders);

  await page.locator('.nav-item[data-view="orders"]').click();
  await page.getByLabel("Filtrar por etapa").selectOption("cancelado");
  const rows = page.locator(".orders-table-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Lia Cancelada Parcial");
  await expect(rows.nth(1)).toContainText("Nina Cancelada sem Sinal");

  const details = await openOrderDetailsFromOrdersList(page, cancelledOrders[0].id);
  await expect(details.locator("#detail-status")).toHaveValue("cancelado");
  await expect(details.locator(".payment-summary")).toContainText("120,00");
  await expect(details.locator(".payment-summary")).toContainText("40,00");
  await expect(details.locator(".payment-summary")).toContainText("80,00");
  await expect(details.locator(".payment-history-row")).toHaveCount(1);
  await expect(details.locator(".payment-history-row")).toContainText("Pix");
  await expect(details.locator(".payment-entry")).toHaveCount(0);

  await page.reload();
  await expect(page.locator("#nav-order-count")).toHaveText("0");
  savedOrders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(savedOrders).toEqual(cancelledOrders);
  await page.locator('.nav-item[data-view="orders"]').click();
  await page.getByLabel("Filtrar por etapa").selectOption("cancelado");
  await expect(page.locator(".orders-table-row")).toHaveCount(2);
  expect(pageErrors).toEqual([]);
});

test("restaura uma cópia grande sem perder encomendas", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder({ id: "before-large-restore" })]);
  const largeOrders = largeBackupOrders(1000);
  const contents = backupFile(largeOrders);
  expect(Buffer.byteLength(contents)).toBeGreaterThan(1_000_000);

  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restaurar cópia" }).click();
  const fileChooser = await fileChooserPromise;
  page.once("dialog", (dialog) => dialog.accept());
  await fileChooser.setFiles({
    name: "doce-em-dia-copia-grande.json",
    mimeType: "application/json",
    buffer: Buffer.from(contents)
  });

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".toast")).toContainText("Cópia restaurada. 1000 encomendas carregadas.");
  const restored = await page.evaluate((key) => {
    const orders = JSON.parse(localStorage.getItem(key));
    return {
      count: orders.length,
      firstId: orders[0].id,
      lastId: orders[orders.length - 1].id,
      notesLength: orders[0].notes.length
    };
  }, storageKey);
  expect(restored).toEqual({
    count: 1000,
    firstId: "large-order-0",
    lastId: "large-order-999",
    notesLength: largeOrders[0].notes.length
  });
  expect(pageErrors).toEqual([]);
});

test("recupera uma cópia exportada em um navegador com dados locais corrompidos", async ({ page, browser }) => {
  const sourceOrders = [
    backupOrder({
      id: "recovery-order-1",
      customerName: "Ana Recuperada",
      payments: [{ id: "recovery-payment", amountCents: 4000, date: "2026-12-20", method: "Pix" }]
    }),
    backupOrder({ id: "recovery-order-2", customerName: "Bia Recuperada" })
  ];
  const sourcePageErrors = await openAppWithOrders(page, sourceOrders);
  await page.locator(".help-button").click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar cópia" }).click();
  const download = await downloadPromise;
  const backupContents = await readFile(await download.path(), "utf8");

  const recoveryContext = await browser.newContext();
  try {
    const recoveryPage = await recoveryContext.newPage();
    const recoveryPageErrors = [];
    recoveryPage.on("pageerror", (error) => recoveryPageErrors.push(error.message));
    await recoveryPage.addInitScript((key) => {
      window.localStorage.setItem(key, "{ dados corrompidos");
    }, storageKey);
    await recoveryPage.goto("/");

    const fallbackOrders = await recoveryPage.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
    expect(fallbackOrders).toHaveLength(5);
    await recoveryPage.locator(".help-button").click();
    const fileChooserPromise = recoveryPage.waitForEvent("filechooser");
    await recoveryPage.getByRole("button", { name: "Restaurar cópia" }).click();
    const fileChooser = await fileChooserPromise;
    recoveryPage.once("dialog", (dialog) => dialog.accept());
    await fileChooser.setFiles({
      name: download.suggestedFilename(),
      mimeType: "application/json",
      buffer: Buffer.from(backupContents)
    });

    await expect(recoveryPage.getByRole("dialog")).toHaveCount(0);
    await expect(recoveryPage.locator(".toast")).toContainText("Cópia restaurada. 2 encomendas carregadas.");
    const restoredOrders = await recoveryPage.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
    expect(restoredOrders).toEqual(sourceOrders);
    expect(sourcePageErrors).toEqual([]);
    expect(recoveryPageErrors).toEqual([]);
  } finally {
    await recoveryContext.close();
  }
});

test("mantém as encomendas atuais quando a restauração é cancelada", async ({ page }) => {
  const existing = [overdueOrder({ id: "keep-on-cancel" })];
  const pageErrors = await openAppWithOrders(page, existing);
  await page.locator(".help-button").click();
  const fileChooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Restaurar cópia" }).click();
  const fileChooser = await fileChooserPromise;
  page.once("dialog", (dialog) => dialog.dismiss());
  await fileChooser.setFiles({
    name: "doce-em-dia-copia.json",
    mimeType: "application/json",
    buffer: Buffer.from(backupFile([backupOrder()]))
  });

  await expect(page.getByRole("dialog", { name: "Um jeito simples de se organizar" })).toBeVisible();
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual(existing);
  expect(pageErrors).toEqual([]);
});

const invalidBackupCases = [
  {
    description: "JSON malformado",
    contents: "{ invalido",
    message: "O arquivo não contém uma cópia válida."
  },
  {
    description: "formato desconhecido",
    contents: JSON.stringify({ ...JSON.parse(backupFile([backupOrder()])), format: "outro-app" }),
    message: "O arquivo não contém uma cópia válida do Doce em Dia."
  },
  {
    description: "versão incompatível",
    contents: JSON.stringify({ ...JSON.parse(backupFile([backupOrder()])), version: 2 }),
    message: "O arquivo não contém uma cópia válida do Doce em Dia."
  },
  {
    description: "encomenda inválida",
    contents: backupFile([backupOrder({ deliveryDate: "2027-02-30" })]),
    message: "O arquivo não contém uma cópia válida do Doce em Dia."
  },
  {
    description: "IDs repetidos",
    contents: backupFile([backupOrder(), backupOrder()]),
    message: "A cópia tem encomendas repetidas e não pode ser restaurada."
  }
];

for (const invalidBackup of invalidBackupCases) {
  test(`recusa cópia com ${invalidBackup.description} sem alterar as encomendas`, async ({ page }) => {
    const existing = [overdueOrder({ id: "keep-on-invalid" })];
    const pageErrors = await openAppWithOrders(page, existing);
    const confirmationDialogs = [];
    page.on("dialog", async (dialog) => {
      confirmationDialogs.push(dialog.type);
      await dialog.dismiss();
    });

    await uploadBackupFile(page, invalidBackup.contents);

    await expect(page.locator(".toast-error")).toContainText(invalidBackup.message);
    await expect(page.getByRole("dialog", { name: "Um jeito simples de se organizar" })).toBeVisible();
    const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
    expect(orders).toEqual(existing);
    expect(confirmationDialogs).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
}

async function openOrderDetails(page, customerName) {
  await page.locator(".overdue-row").filter({ hasText: customerName }).click();
  const dialog = page.getByRole("dialog", { name: "Detalhes da encomenda" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openOrderDetailsFromOrdersList(page, orderId) {
  await page.locator('.nav-item[data-view="orders"]').click();
  await page.locator('[data-action="open-order"][data-id="' + orderId + '"]').click();
  const dialog = page.getByRole("dialog", { name: "Detalhes da encomenda" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("cria uma encomenda e encontra o cliente pela busca de telefone", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, []);

  await page.getByRole("button", { name: /Nova encomenda/ }).first().click();
  await page.getByLabel("Nome do cliente").fill("Beatriz Teste");
  await page.getByLabel("WhatsApp").fill("(11) 91234-5678");
  await page.getByLabel("Item", { exact: true }).fill("Bolo de morango");
  await page.getByLabel("Qtd.").fill("1");
  await page.getByLabel("Valor total (R$)").fill("150.00");

  const today = await page.evaluate(() => {
    const date = new Date();
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  });
  await page.getByLabel("Data de entrega").fill(today);
  await page.getByRole("button", { name: /Salvar encomenda/ }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Buscar por cliente ou telefone" }).fill("11912345678");
  await expect(page.getByText("Beatriz Teste")).toBeVisible();
  await expect(page.getByText("Bolo de morango")).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("mantém o formulário aberto e informa quando o navegador não salva a encomenda", async ({ page }) => {
  const pageErrors = await openAppWithFailingWrites(page, []);

  await page.getByRole("button", { name: /Nova encomenda/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "Nova encomenda" });
  await dialog.getByLabel("Nome do cliente").fill("Beatriz Sem Espaço");
  await dialog.getByLabel("Item", { exact: true }).fill("Bolo de teste");
  await dialog.getByLabel("Qtd.").fill("1");
  await dialog.getByLabel("Valor total (R$)").fill("150.00");
  const today = await page.evaluate(() => {
    const date = new Date();
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  });
  await dialog.getByLabel("Data de entrega").fill(today);
  await dialog.getByRole("button", { name: /Salvar encomenda/ }).click();

  await expect(dialog).toBeVisible();
  await expect(page.locator(".toast-error")).toContainText("Não foi possível salvar neste navegador.");
  await expect(page.locator(".toast:not(.toast-error)")).toHaveCount(0);
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("edita uma encomenda existente pela tela de detalhes", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder({
    id: "edit-order",
    customerName: "Ana Original",
    items: [{ name: "Bolo de baunilha", quantity: 1 }],
    payments: [{ id: "payment-kept", amountCents: 4000, date: "2000-01-01", method: "Pix" }]
  })]);

  const details = await openOrderDetails(page, "Ana Original");
  await details.getByRole("button", { name: "Editar" }).click();
  const editDialog = page.getByRole("dialog", { name: "Editar encomenda" });
  await expect(editDialog).toBeVisible();
  await editDialog.getByLabel("Nome do cliente").fill("Ana Atualizada");
  await editDialog.getByLabel("Item", { exact: true }).fill("Bolo de limão");
  await editDialog.getByRole("button", { name: "Salvar alterações" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".overdue-row")).toContainText("Ana Atualizada");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toHaveLength(1);
  expect(orders[0]).toMatchObject({ id: "edit-order", customerName: "Ana Atualizada", phone: "(11) 98765-4321" });
  expect(orders[0].items[0].name).toBe("Bolo de limão");
  expect(orders[0].payments).toEqual([{ id: "payment-kept", amountCents: 4000, date: "2000-01-01", method: "Pix" }]);
  expect(pageErrors).toEqual([]);
});

test("edita o total de uma encomenda parcialmente paga e preserva pagamentos e saldo", async ({ page }) => {
  const payments = [
    { id: "partial-pix", amountCents: 3000, date: "2000-01-01", method: "Pix" },
    { id: "partial-cash", amountCents: 1500, date: "2000-01-01", method: "Dinheiro" }
  ];
  const pageErrors = await openAppWithOrders(page, [overdueOrder({
    id: "partial-edit-order",
    customerName: "Ana Parcial",
    payments
  })]);

  const details = await openOrderDetails(page, "Ana Parcial");
  await details.getByRole("button", { name: "Editar" }).click();
  const editDialog = page.getByRole("dialog", { name: "Editar encomenda" });
  await editDialog.getByLabel("Valor total (R$)").fill("150.00");
  await editDialog.getByRole("button", { name: "Salvar alterações" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toHaveLength(1);
  expect(orders[0].totalCents).toBe(15000);
  expect(orders[0].payments).toEqual(payments);

  const updatedDetails = await openOrderDetails(page, "Ana Parcial");
  await expect(updatedDetails.locator(".payment-summary")).toContainText("150,00");
  await expect(updatedDetails.locator(".payment-summary")).toContainText("45,00");
  await expect(updatedDetails.locator(".payment-summary")).toContainText("105,00");
  await expect(updatedDetails.locator(".payment-history-row")).toHaveCount(2);
  expect(pageErrors).toEqual([]);
});

test("impede editar o total abaixo do valor já recebido parcialmente", async ({ page }) => {
  const payments = [
    { id: "paid-pix", amountCents: 3000, date: "2000-01-01", method: "Pix" },
    { id: "paid-cash", amountCents: 3000, date: "2000-01-01", method: "Dinheiro" }
  ];
  const original = overdueOrder({ id: "partial-total-limit", payments });
  const pageErrors = await openAppWithOrders(page, [original]);

  const details = await openOrderDetails(page, "Ana Souza");
  await details.getByRole("button", { name: "Editar" }).click();
  const editDialog = page.getByRole("dialog", { name: "Editar encomenda" });
  await editDialog.getByLabel("Valor total (R$)").fill("50.00");
  await editDialog.getByRole("button", { name: "Salvar alterações" }).click();

  await expect(editDialog).toBeVisible();
  await expect(page.locator(".toast-error")).toContainText("O valor recebido não pode ser maior que o total.");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  expect(pageErrors).toEqual([]);
});

test("registra pagamentos parciais e quita o saldo mesmo depois de recarregar", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder({
    id: "payment-lifecycle-order",
    customerName: "Ana Pagamentos"
  })]);

  let details = await openOrderDetails(page, "Ana Pagamentos");
  await details.getByLabel("Registrar pagamento (R$)").fill("40.00");
  await details.getByLabel("Forma").selectOption("Pix");
  await details.getByRole("button", { name: "Registrar", exact: true }).click();

  details = page.getByRole("dialog", { name: "Detalhes da encomenda" });
  await expect(page.locator(".toast")).toContainText("Pagamento registrado.");
  await expect(details.locator(".payment-summary")).toContainText("120,00");
  await expect(details.locator(".payment-summary")).toContainText("40,00");
  await expect(details.locator(".payment-summary")).toContainText("80,00");
  await expect(details.locator(".payment-history-row")).toHaveCount(1);
  await expect(details.locator(".payment-history-row")).toContainText("Pix");
  let orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders[0].payments).toHaveLength(1);
  expect(orders[0].payments[0]).toMatchObject({ amountCents: 4000, method: "Pix" });
  expect(orders[0].payments[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await page.reload();
  details = await openOrderDetails(page, "Ana Pagamentos");
  await expect(details.locator(".payment-summary")).toContainText("40,00");
  await details.getByLabel("Registrar pagamento (R$)").fill("80.00");
  await details.getByLabel("Forma").selectOption("Dinheiro");
  await details.getByRole("button", { name: "Registrar", exact: true }).click();

  details = page.getByRole("dialog", { name: "Detalhes da encomenda" });
  await expect(page.locator(".toast")).toContainText("Pagamento registrado.");
  await expect(details.locator(".payment-summary")).toContainText("0,00");
  await expect(details.locator(".payment-history-row")).toHaveCount(2);
  await expect(details.locator(".payment-entry")).toHaveCount(0);
  orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders[0].payments.map(({ amountCents, method }) => ({ amountCents, method }))).toEqual([
    { amountCents: 4000, method: "Pix" },
    { amountCents: 8000, method: "Dinheiro" }
  ]);
  expect(orders[0].payments.reduce((sum, payment) => sum + payment.amountCents, 0)).toBe(orders[0].totalCents);
  expect(pageErrors).toEqual([]);
});

test("recusa pagamento acima do saldo mesmo quando a validação do navegador é contornada", async ({ page }) => {
  const original = overdueOrder({
    id: "payment-over-balance-order",
    customerName: "Ana Saldo",
    payments: [{ id: "payment-existing", amountCents: 4000, date: "2000-01-01", method: "Pix" }]
  });
  const pageErrors = await openAppWithOrders(page, [original]);

  const details = await openOrderDetails(page, "Ana Saldo");
  await details.locator("#payment-amount").evaluate((input) => input.removeAttribute("max"));
  await details.getByLabel("Registrar pagamento (R$)").fill("80.01");
  await details.getByRole("button", { name: "Registrar", exact: true }).click();

  await expect(details).toBeVisible();
  await expect(page.locator(".toast-error")).toContainText("ultrapassa o saldo pendente");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  await expect(details.locator(".payment-summary")).toContainText("80,00");
  expect(pageErrors).toEqual([]);
});

test("bloqueia valor de pagamento zero pela interface", async ({ page }) => {
  const original = overdueOrder({ id: "payment-zero-order", customerName: "Ana Zero" });
  const pageErrors = await openAppWithOrders(page, [original]);
  const details = await openOrderDetails(page, "Ana Zero");
  const amount = details.getByLabel("Registrar pagamento (R$)");

  await amount.fill("0");
  await details.getByRole("button", { name: "Registrar", exact: true }).click();

  await expect(details).toBeVisible();
  expect(await amount.evaluate((input) => input.validity.rangeUnderflow)).toBe(true);
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  expect(pageErrors).toEqual([]);
});

test("mantém os detalhes abertos e os pagamentos intactos quando o navegador não salva", async ({ page }) => {
  const original = overdueOrder({ id: "payment-save-failure-order", customerName: "Ana Sem Gravacao" });
  const pageErrors = await openAppWithFailingWrites(page, [original]);
  const details = await openOrderDetails(page, "Ana Sem Gravacao");

  await details.getByLabel("Registrar pagamento (R$)").fill("40.00");
  await details.getByRole("button", { name: "Registrar", exact: true }).click();

  await expect(details).toBeVisible();
  await expect(page.locator(".toast-error")).toContainText("Não foi possível salvar neste navegador.");
  await expect(details.locator(".payment-entry")).toHaveCount(1);
  await expect(details.locator(".payment-history-row")).toContainText("Nenhum pagamento registrado");
  await expect(details.locator(".payment-summary")).toContainText("120,00");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  expect(pageErrors).toEqual([]);
});

test("não permite registrar pagamento em encomenda cancelada", async ({ page }) => {
  const original = overdueOrder({
    id: "payment-cancelled-order",
    customerName: "Ana Cancelada",
    status: "cancelado",
    payments: [{ id: "payment-before-cancel", amountCents: 4000, date: "2000-01-01", method: "Pix" }]
  });
  const pageErrors = await openAppWithOrders(page, [original]);
  await page.locator('.nav-item[data-view="orders"]').click();
  await page.locator('[data-action="open-order"][data-id="payment-cancelled-order"]').click();
  const details = page.getByRole("dialog", { name: "Detalhes da encomenda" });
  await expect(details).toBeVisible();

  await expect(details.locator(".payment-entry")).toHaveCount(0);
  await expect(details.locator(".payment-history-row")).toHaveCount(1);
  await expect(details.locator(".payment-summary")).toContainText("80,00");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  expect(pageErrors).toEqual([]);
});

test("cancela uma encomenda parcialmente paga e preserva o histórico de pagamentos", async ({ page }) => {
  const payments = [{ id: "cancel-keeps-payment", amountCents: 4000, date: "2000-01-01", method: "Pix" }];
  const original = overdueOrder({
    id: "cancel-partial-order",
    customerName: "Ana Cancelamento",
    payments
  });
  const pageErrors = await openAppWithOrders(page, [original]);
  const details = await openOrderDetails(page, "Ana Cancelamento");

  await details.locator("#detail-status").selectOption("cancelado");

  await expect(details.locator("#detail-status")).toHaveValue("cancelado");
  await expect(page.locator(".toast")).toContainText("Etapa atualizada.");
  await expect(details.locator(".payment-entry")).toHaveCount(0);
  await expect(details.locator(".payment-history-row")).toHaveCount(1);
  await expect(details.locator(".payment-summary")).toContainText("80,00");
  await expect(page.locator("#nav-order-count")).toHaveText("0");
  await expect(page.locator(".overdue-banner")).toHaveCount(0);
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([{ ...original, status: "cancelado" }]);
  expect(pageErrors).toEqual([]);
});

test("reativa uma encomenda cancelada pela lista e volta a permitir receber o saldo", async ({ page }) => {
  const payments = [{ id: "reactivated-payment", amountCents: 4000, date: "2000-01-01", method: "Pix" }];
  const original = overdueOrder({
    id: "reactivated-order",
    customerName: "Ana Reativada",
    status: "cancelado",
    payments
  });
  const pageErrors = await openAppWithOrders(page, [original]);
  await page.locator('.nav-item[data-view="orders"]').click();
  await page.locator('[data-action="open-order"][data-id="reactivated-order"]').click();
  const details = page.getByRole("dialog", { name: "Detalhes da encomenda" });
  await expect(details).toBeVisible();
  await expect(details.locator(".payment-entry")).toHaveCount(0);

  await details.locator("#detail-status").selectOption("confirmado");

  await expect(details.locator("#detail-status")).toHaveValue("confirmado");
  await expect(details.locator(".payment-entry")).toBeVisible();
  await expect(details.getByLabel("Registrar pagamento (R$)")).toHaveAttribute("max", "80.00");
  await expect(page.locator("#nav-order-count")).toHaveText("1");
  let orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([{ ...original, status: "confirmado" }]);

  await details.locator(".modal-close").click();
  await page.locator('.nav-item[data-view="dashboard"]').click();
  await expect(page.locator(".overdue-row")).toContainText("Ana Reativada");
  const notificationButton = page.locator(".notification-button");
  await expect(notificationButton).toHaveAttribute("aria-label", "1 encomenda atrasada");
  orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders[0].payments).toEqual(payments);
  expect(pageErrors).toEqual([]);
});

test("mantém a encomenda ativa quando não consegue salvar o cancelamento", async ({ page }) => {
  const original = overdueOrder({ id: "cancel-save-failure", customerName: "Ana Sem Cancelar" });
  const pageErrors = await openAppWithFailingWrites(page, [original]);
  const details = await openOrderDetails(page, "Ana Sem Cancelar");

  await details.locator("#detail-status").selectOption("cancelado");

  await expect(details.locator("#detail-status")).toHaveValue("confirmado");
  await expect(page.locator(".toast-error")).toContainText("Não foi possível salvar neste navegador.");
  await expect(page.locator("#nav-order-count")).toHaveText("1");
  await expect(page.locator(".overdue-row")).toContainText("Ana Sem Cancelar");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  expect(pageErrors).toEqual([]);
});

for (const nextStatus of ["orcamento", "em-producao", "pronto", "entregue"]) {
  test("altera pela interface uma encomenda cancelada para " + nextStatus, async ({ page }) => {
    const payments = [{ id: "status-change-payment", amountCents: 3000, date: "2000-01-01", method: "Pix" }];
    const orderId = "cancelled-to-" + nextStatus;
    const original = overdueOrder({
      id: orderId,
      customerName: "Ana Etapa " + nextStatus,
      status: "cancelado",
      payments
    });
    const pageErrors = await openAppWithOrders(page, [original]);
    await page.locator('.nav-item[data-view="orders"]').click();
    await page.locator('[data-action="open-order"][data-id="' + orderId + '"]').click();
    const details = page.getByRole("dialog", { name: "Detalhes da encomenda" });
    await expect(details).toBeVisible();
    await expect(details.locator("#detail-status")).toHaveValue("cancelado");

    await details.locator("#detail-status").selectOption(nextStatus);

    await expect(details.locator("#detail-status")).toHaveValue(nextStatus);
    await expect(page.locator(".toast")).toContainText("Etapa atualizada.");
    await expect(details.locator(".payment-history-row")).toHaveCount(1);
    await expect(details.locator(".payment-summary")).toContainText("90,00");
    const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
    expect(orders).toEqual([{ ...original, status: nextStatus }]);
    expect(orders[0].payments).toEqual(payments);
    expect(pageErrors).toEqual([]);
  });
}

test("duplica uma encomenda pela tela de detalhes sem copiar os pagamentos", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder({
    id: "source-order",
    customerName: "Ana Souza",
    payments: [{ id: "source-payment", amountCents: 4000, date: "2000-01-01", method: "Pix" }]
  })]);

  const details = await openOrderDetails(page, "Ana Souza");
  await details.getByRole("button", { name: "Duplicar" }).click();
  const duplicateDialog = page.getByRole("dialog", { name: "Duplicar encomenda" });
  await expect(duplicateDialog).toBeVisible();
  await expect(duplicateDialog.getByLabel("Recebido agora (R$)")).toHaveValue("0");
  await expect(duplicateDialog.getByLabel("Etapa")).toHaveValue("orcamento");
  await duplicateDialog.getByRole("button", { name: "Criar cópia" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toHaveLength(2);
  const original = orders.find((order) => order.id === "source-order");
  const copy = orders.find((order) => order.id !== "source-order");
  expect(original.payments).toHaveLength(1);
  expect(copy).toMatchObject({
    customerName: "Ana Souza",
    phone: "(11) 98765-4321",
    status: "orcamento",
    totalCents: 12000,
    payments: []
  });
  expect(copy.items).toEqual(original.items.map((item) => ({ ...item, details: item.details || "" })));
  expect(copy.deliveryDate).not.toBe("2000-01-01");
  expect(pageErrors).toEqual([]);
});

test("mantém a encomenda quando a exclusão é cancelada", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder({ id: "kept-order", customerName: "Ana Mantida" })]);
  const details = await openOrderDetails(page, "Ana Mantida");
  page.once("dialog", (dialog) => dialog.dismiss());

  await details.getByRole("button", { name: "Excluir pedido" }).click();

  await expect(details).toBeVisible();
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toHaveLength(1);
  expect(orders[0].id).toBe("kept-order");
  expect(pageErrors).toEqual([]);
});

test("exclui a encomenda após confirmação", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder({ id: "deleted-order", customerName: "Ana Excluída" })]);
  const details = await openOrderDetails(page, "Ana Excluída");
  page.once("dialog", (dialog) => dialog.accept());

  await details.getByRole("button", { name: "Excluir pedido" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nenhuma encomenda atrasada" })).toBeVisible();
  await expect(page.getByText("Encomenda excluída.")).toBeVisible();
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("mantém uma encomenda cancelada quando a exclusão é cancelada", async ({ page }) => {
  const original = overdueOrder({
    id: "cancelled-delete-dismissed",
    customerName: "Ana Cancelada Mantida",
    status: "cancelado"
  });
  const pageErrors = await openAppWithOrders(page, [original]);
  const details = await openOrderDetailsFromOrdersList(page, original.id);
  page.once("dialog", (dialog) => dialog.dismiss());

  await details.getByRole("button", { name: "Excluir pedido" }).click();

  await expect(details).toBeVisible();
  await expect(details.locator("#detail-status")).toHaveValue("cancelado");
  await expect(page.locator(".orders-table-row")).toHaveCount(1);
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  expect(pageErrors).toEqual([]);
});

test("exclui uma encomenda cancelada após confirmação e mantém as outras", async ({ page }) => {
  const cancelled = overdueOrder({
    id: "cancelled-delete-confirmed",
    customerName: "Ana Cancelada Excluída",
    status: "cancelado"
  });
  const kept = overdueOrder({ id: "order-kept-after-cancelled-delete", customerName: "Ana Continua" });
  const pageErrors = await openAppWithOrders(page, [cancelled, kept]);
  const details = await openOrderDetailsFromOrdersList(page, cancelled.id);
  page.once("dialog", (dialog) => dialog.accept());

  await details.getByRole("button", { name: "Excluir pedido" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".orders-table-row")).toHaveCount(1);
  await expect(page.locator(".orders-table-row")).toContainText("Ana Continua");
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([kept]);
  expect(pageErrors).toEqual([]);
});

test("mantém a encomenda cancelada se não consegue salvar a exclusão", async ({ page }) => {
  const original = overdueOrder({
    id: "cancelled-delete-save-failure",
    customerName: "Ana Cancelada Sem Gravação",
    status: "cancelado"
  });
  const pageErrors = await openAppWithFailingWrites(page, [original]);
  const details = await openOrderDetailsFromOrdersList(page, original.id);
  page.once("dialog", (dialog) => dialog.accept());

  await details.getByRole("button", { name: "Excluir pedido" }).click();

  await expect(details).toBeVisible();
  await expect(page.locator(".toast-error")).toContainText("salvar neste navegador");
  await expect(page.locator(".orders-table-row")).toHaveCount(1);
  const orders = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
  expect(orders).toEqual([original]);
  expect(pageErrors).toEqual([]);
});

test("abre o aviso de atraso com atalho acessível para o WhatsApp", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder()]);

  await page.getByRole("button", { name: "1 encomenda atrasada" }).click();
  const dialog = page.getByRole("dialog", { name: "Encomendas atrasadas" });
  await expect(dialog).toBeVisible();
  const closeButton = dialog.getByRole("button", { name: "Fechar" }).first();
  await expect(closeButton).toBeFocused();
  const link = dialog.getByRole("link", { name: "Preparar mensagem de atraso para Ana Souza no WhatsApp" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("target", "_blank");

  const url = new URL(await link.getAttribute("href"));
  expect(url.hostname).toBe("wa.me");
  expect(url.pathname).toBe("/5511987654321");
  expect(url.searchParams.get("text")).toContain("Podemos combinar uma nova data?");

  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Fechar" }).last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(closeButton).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "1 encomenda atrasada" })).toBeFocused();
  expect(pageErrors).toEqual([]);
});

test("mantém navegação e conteúdo sem rolagem horizontal em celular, tablet e desktop", async ({ page }) => {
  const pageErrors = await openAppWithOrders(page, [overdueOrder()]);

  for (const width of [320, 360, 375, 390, 600, 768, 780, 781, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth
    }));

    expect(dimensions.document, `document overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport);
    expect(dimensions.body, `body overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport);
    if (width <= 780) {
      await expect(page.locator(".sidebar")).toBeHidden();
      await expect(page.locator(".mobile-nav")).toBeVisible();
    } else {
      await expect(page.locator(".sidebar")).toBeVisible();
      await expect(page.locator(".mobile-nav")).toBeHidden();
    }
  }

  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("button", { name: "1 encomenda atrasada" }).click();
  const dialog = page.getByRole("dialog", { name: "Encomendas atrasadas" });
  await expect(dialog).toBeVisible();
  const dialogBox = await dialog.boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(dialogBox.x).toBeGreaterThanOrEqual(0);
  expect(dialogBox.x + dialogBox.width).toBeLessThanOrEqual(320);

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Ajuda" }).click();
  const helpDialog = page.getByRole("dialog", { name: "Um jeito simples de se organizar" });
  await expect(helpDialog.getByRole("button", { name: "Baixar cópia" })).toBeVisible();
  await expect(helpDialog.getByRole("button", { name: "Restaurar cópia" })).toBeVisible();
  const helpDialogWidth = await helpDialog.evaluate((element) => ({ client: element.clientWidth, content: element.scrollWidth }));
  expect(helpDialogWidth.content).toBeLessThanOrEqual(helpDialogWidth.client);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /Nova encomenda/ }).first().click();
  const orderDialog = page.getByRole("dialog", { name: "Nova encomenda" });
  await expect(orderDialog).toBeVisible();
  await expect(orderDialog.getByLabel("Nome do cliente")).toBeVisible();
  await expect(orderDialog.getByRole("button", { name: /Salvar encomenda/ })).toBeVisible();
  const orderDialogBox = await orderDialog.boundingBox();
  expect(orderDialogBox).not.toBeNull();
  expect(orderDialogBox.x).toBeGreaterThanOrEqual(0);
  expect(orderDialogBox.x + orderDialogBox.width).toBeLessThanOrEqual(320);
  expect(pageErrors).toEqual([]);
});

test("botões principais respondem a toque e têm alvos adequados no celular", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: "http://127.0.0.1:4173",
    isMobile: true,
    hasTouch: true,
    viewport: { width: 280, height: 780 }
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  try {
    await page.goto("/");
    await expect(page.locator(".welcome-row")).toBeVisible();

    async function expectTouchTarget(locator) {
      const box = await locator.boundingBox();
      expect(box).not.toBeNull();
      expect(box.width, "touch target width").toBeGreaterThanOrEqual(44);
      expect(box.height, "touch target height").toBeGreaterThanOrEqual(44);
    }

    await expectTouchTarget(page.locator(".theme-toggle"));
    await expectTouchTarget(page.locator(".notification-button"));
    await expectTouchTarget(page.locator(".mobile-nav-item.mobile-add"));
    await expectTouchTarget(page.locator(".demo-notice-dismiss"));

    await page.locator('.mobile-nav-item[data-view="orders"]').tap();
    const rows = page.locator(".orders-table-row");
    const initialCount = await rows.count();
    await page.locator("#delivery-from").fill("2030-01-01");
    const clearDates = page.locator(".delivery-filter-clear");
    await expectTouchTarget(clearDates);
    await clearDates.tap();
    await expect(rows).toHaveCount(initialCount);

    await page.locator(".mobile-nav-item.mobile-add").tap();
    await expect(page.locator("#order-form")).toBeVisible();
    await expectTouchTarget(page.locator(".modal-close"));
    const addItem = page.locator("[data-action=add-item]");
    await expectTouchTarget(addItem);
    const itemRows = page.locator("[data-item-editor]");
    await expect(itemRows).toHaveCount(1);
    await expect(itemRows.first().locator("[data-action=remove-item]")).toBeDisabled();
    await addItem.tap();
    await expect(itemRows).toHaveCount(2);
    await expect(itemRows.locator("[data-action=remove-item]")).toHaveCount(2);
    await expect(itemRows.locator("[data-action=remove-item]").first()).toBeEnabled();
    const removeItem = itemRows.nth(1).locator("[data-action=remove-item]");
    await expectTouchTarget(removeItem);
    await removeItem.tap();
    await expect(itemRows).toHaveCount(1);
    await expect(itemRows.first().locator("[data-action=remove-item]")).toBeDisabled();
    await page.locator(".modal-close").tap();

    await page.locator('.mobile-nav-item[data-view="schedule"]').tap();
    const scheduleOrder = page.locator(".schedule-order").first();
    await expect(scheduleOrder).toBeVisible();
    const scheduleRow = await scheduleOrder.evaluate((element) => {
      const row = element.getBoundingClientRect();
      const container = element.parentElement.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { rowWidth: row.width, containerWidth: container.width, borderLeft: style.borderLeftWidth, borderRight: style.borderRightWidth };
    });
    expect(scheduleRow.rowWidth).toBeGreaterThanOrEqual(scheduleRow.containerWidth - 2);
    expect(scheduleRow.borderLeft).toBe("0px");
    expect(scheduleRow.borderRight).toBe("0px");
    await scheduleOrder.tap();
    await expect(page.getByRole("dialog", { name: "Detalhes da encomenda" })).toBeVisible();
    await page.locator(".modal-close").tap();

    await page.locator('.mobile-nav-item[data-action="show-help"]').tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.locator(".modal-close").tap();
    expect(pageErrors).toEqual([]);
    const dimensions = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
    expect(dimensions.viewport).toBe(280);
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
  } finally {
    await context.close();
  }
});

test("guia a primeira visita em celulares, tablets e computadores estreitos", async ({ page }) => {
  const pageErrors = await openFreshApp(page);
  const search = page.getByRole("searchbox", { name: "Buscar por cliente ou telefone" });

  for (const width of [280, 320, 360, 375, 390, 600, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".welcome-row")).toBeVisible();
    const header = await page.evaluate(() => {
      const brand = document.querySelector(".mobile-brand").getBoundingClientRect();
      const brandText = document.querySelector(".mobile-brand strong").getBoundingClientRect();
      const searchBox = document.querySelector(".quick-search").getBoundingClientRect();
      const statValues = [...document.querySelectorAll(".stat-card .stat-value")].map((element) => ({
        text: element.textContent.trim(),
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth
      }));
      const statValuesFit = statValues.every((value) => value.scrollWidth <= value.clientWidth + 1);
      return { brandHeight: brand.height, brandTextHeight: brandText.height, searchWidth: searchBox.width, statValuesFit, statValues };
    });
    const minimumSearchWidth = width <= 300 ? 110 : width <= 360 ? 150 : width <= 600 ? 100 : 180;
    expect(header.searchWidth, `search field at ${width}px`).toBeGreaterThanOrEqual(minimumSearchWidth);
    if (width <= 360) expect(header.brandHeight, `compact brand at ${width}px`).toBeLessThanOrEqual(30);
    if (width > 360 && width <= 600) expect(header.brandTextHeight, `single-line brand at ${width}px`).toBeLessThanOrEqual(16);
    expect(header.statValuesFit, `summary values fit at ${width}px: ${JSON.stringify(header.statValues)}`).toBe(true);

    await search.fill("Ana Souza");
    const rows = page.locator(".orders-table-row");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Ana Souza");
    await search.fill("");

    const scheduleNav = width <= 780
      ? page.locator('.mobile-nav-item[data-view="schedule"]')
      : page.locator('.nav-item[data-view="schedule"]');
    await scheduleNav.click();
    const scheduleOrder = page.locator(".schedule-order").first();
    await expect(scheduleOrder).toBeVisible();
    const scheduleRow = await scheduleOrder.evaluate((element) => {
      const row = element.getBoundingClientRect();
      const container = element.parentElement.getBoundingClientRect();
      const style = getComputedStyle(element);
      return { rowWidth: row.width, containerWidth: container.width, borderLeft: style.borderLeftWidth, borderRight: style.borderRightWidth };
    });
    expect(scheduleRow.rowWidth, `schedule row width at ${width}px`).toBeGreaterThanOrEqual(scheduleRow.containerWidth - 2);
    expect(scheduleRow.borderLeft).toBe("0px");
    expect(scheduleRow.borderRight).toBe("0px");

    const dimensions = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
    expect(dimensions.document, `document overflow at ${width}px`).toBeLessThanOrEqual(dimensions.viewport);
    const dashboardNav = width <= 780
      ? page.locator('.mobile-nav-item[data-view="dashboard"]')
      : page.locator('.nav-item[data-view="dashboard"]');
    await dashboardNav.click();
  }

  expect(pageErrors).toEqual([]);
});

test("mede a renderização e busca em uma lista de 3000 encomendas", async ({ page }) => {
  const orderCount = 3000;
  const pageErrors = await openAppWithOrders(page, performanceOrders(orderCount));

  await startOrderRenderMeasurement(page, orderCount);
  await page.locator('.nav-item[data-view="orders"]').click();
  const rows = page.locator(".orders-table-row");
  await expect(rows).toHaveCount(orderCount, { timeout: 15_000 });
  const renderDuration = await getOrderRenderDuration(page);
  expect(typeof renderDuration).toBe("number");
  expect(renderDuration, "rendering 3000 orders should take less than 5 seconds").toBeLessThan(5_000);

  await startOrderRenderMeasurement(page, 1);
  await page.getByRole("searchbox", { name: "Buscar por cliente ou telefone" }).fill("Cliente 2999");
  await expect(rows).toHaveCount(1, { timeout: 10_000 });
  await expect(rows.first()).toContainText("Cliente 2999");
  const filterDuration = await getOrderRenderDuration(page);
  expect(typeof filterDuration).toBe("number");
  expect(filterDuration, "filtering 3000 orders should take less than 5 seconds").toBeLessThan(5_000);
  expect(pageErrors).toEqual([]);
});

test("filtra 2000 encomendas por etapa, pagamento, data e busca pela interface", async ({ page }) => {
  test.setTimeout(60_000);
  const orderCount = 2000;
  const pageErrors = await openAppWithOrders(page, filterableLargeOrders(orderCount));
  await page.locator('.nav-item[data-view="orders"]').click();
  const rows = page.locator(".orders-table-row");
  await expect(rows).toHaveCount(orderCount);

  await page.getByLabel("Filtrar por etapa").selectOption("confirmado");
  await expect(rows).toHaveCount(1000);

  await page.getByLabel("Filtrar por status de pagamento").selectOption("parcial");
  await expect(rows).toHaveCount(500);

  await page.getByLabel("Data de entrega inicial").fill("2027-01-03");
  await page.getByLabel("Data de entrega final").fill("2027-01-03");
  await expect(rows).toHaveCount(500);

  await page.getByRole("searchbox", { name: "Buscar por cliente ou telefone" }).fill("Pedido grande 1998");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Pedido grande 1998");
  expect(pageErrors).toEqual([]);
});
