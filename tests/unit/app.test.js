import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";

const storageKey = "doce-em-dia.orders.v1";

test("abre a lista de atrasos e mostra o botão Avisar com link e mensagem corretos", async (t) => {
  const html = await readFile(new URL("../../public/index.html", import.meta.url), "utf8");
  const dom = new JSDOM(html, { url: "http://localhost" });
  t.after(() => {
    dom.window.close();
    delete globalThis.window;
    delete globalThis.document;
  });

  dom.window.localStorage.setItem(storageKey, JSON.stringify([
    {
      id: "overdue-with-phone",
      customerName: "Ana Souza",
      phone: "(11) 98765-4321",
      deliveryDate: "2000-01-01",
      deliveryTime: "12:30",
      status: "confirmado",
      items: [{ name: "Bolo de baunilha", quantity: 1 }],
      totalCents: 12000,
      payments: []
    },
    {
      id: "overdue-without-phone",
      customerName: "Bia Lima",
      deliveryDate: "2000-01-02",
      status: "pronto",
      items: [{ name: "Caixa de doces", quantity: 1 }],
      totalCents: 6000,
      payments: []
    }
  ]));

  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  await import(new URL("../../src/app.js?ui-whatsapp-test", import.meta.url).href);

  document.querySelector(".notification-button").click();

  const dialog = document.querySelector('[role="dialog"]');
  assert.ok(dialog, "o botão de notificações abre a lista de encomendas atrasadas");
  assert.match(dialog.querySelector("h2").textContent, /Encomendas atrasadas/);
  assert.equal(document.activeElement, dialog.querySelector(".modal-close"));

  const notifyLink = dialog.querySelector("a.overdue-whatsapp-button");
  assert.ok(notifyLink, "a encomenda com telefone tem o botão de aviso");
  assert.match(notifyLink.textContent, /Avisar/);
  assert.equal(notifyLink.target, "_blank");
  assert.equal(notifyLink.relList.contains("noopener"), true);
  assert.equal(notifyLink.relList.contains("noreferrer"), true);
  assert.match(notifyLink.getAttribute("aria-label"), /Ana Souza.*WhatsApp/);

  const whatsappURL = new URL(notifyLink.href);
  assert.equal(whatsappURL.hostname, "wa.me");
  assert.equal(whatsappURL.pathname, "/5511987654321");
  assert.equal(
    whatsappURL.searchParams.get("text"),
    "Oi, Ana Souza! Tudo bem? A entrega de Bolo de baunilha estava prevista para 01/01/2000 às 12:30. Podemos combinar uma nova data? Me avise por aqui, por favor."
  );

  const orderWithoutPhone = [...dialog.querySelectorAll(".overdue-notification")]
    .find((row) => row.textContent.includes("Bia Lima"));
  assert.ok(orderWithoutPhone?.querySelector(".overdue-whatsapp-disabled"));
  assert.equal(orderWithoutPhone.querySelector("a.overdue-whatsapp-button"), null);
});
