import { test, expect } from "@playwright/test";

const storageKey = "doce-em-dia.orders.v1";

async function openAppWithOrders(page, orders) {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(({ key, value }) => {
    window.localStorage.setItem(key, JSON.stringify(value));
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
  expect(pageErrors).toEqual([]);
});

async function openOrderDetails(page, customerName) {
  await page.locator(".overdue-row").filter({ hasText: customerName }).click();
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
