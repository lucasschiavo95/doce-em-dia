import { test, expect } from "@playwright/test";

test("inicia o app com arquivos organizados e não serve arquivos internos", async ({ page, request }) => {
  const indexResponse = await request.get("/");
  expect(indexResponse.status()).toBe(200);
  expect(indexResponse.headers()["content-type"]).toContain("text/html");
  const html = await indexResponse.text();
  expect(html).toContain('href="/styles.css"');
  expect(html).toContain('src="/src/app.js"');

  for (const assetPath of ["/styles.css", "/src/app.js", "/src/domain.js", "/src/storage.js"]) {
    const response = await request.get(assetPath);
    expect(response.status(), `${assetPath} should be served`).toBe(200);
  }

  for (const internalPath of ["/server.mjs", "/package.json", "/tests/e2e/server.spec.js", "/docs/MVP-confeitaria.md"]) {
    const response = await request.get(internalPath);
    expect(response.status(), `${internalPath} should stay private`).toBe(404);
  }

  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
