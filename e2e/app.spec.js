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
