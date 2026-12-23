import { test, expect, type Page } from "@playwright/test";
async function login(page: Page, name: string) {
  await page.goto("/login");
  await page.getByLabel("Логин").fill(name);
  await page.getByLabel("Пароль").fill("Demo-HR-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(new RegExp("/" + name + "$"));
}
test("Доска рекрутера", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page, "recruiter");
  await page
    .locator(".rail")
    .getByText("Доска откликов", { exact: true })
    .click();
  const name = "Тест " + Date.now();
  await page.getByText("＋ Вакансия, кандидат или отклик").click();
  await page.getByLabel("Имя").fill(name);
  await page.getByLabel("Почта").fill("user" + Date.now() + "@example.org");
  await page.getByText("Добавить кандидата").click();
  await page.getByLabel("Позиция").selectOption({ index: 1 });
  await page
    .getByLabel("Кандидат", { exact: true })
    .selectOption({ label: name });
  await page.getByText("Создать отклик").click();
  const card = page.locator(".board article").filter({ hasText: name });
  await card.getByText("Скрининг").click();
  await expect(card.getByRole("button", { name: "Интервью" })).toBeEnabled();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
});
test("Оценка", async ({ page }) => {
  await login(page, "interviewer");
  await page
    .locator(".rail")
    .getByText("Мои интервью", { exact: true })
    .click();
  await page.getByLabel("Оценка").first().fill("4");
  await page.getByLabel("Комментарий").first().fill("Задача решена");
  await page.getByText("Сохранить оценку").first().click();
  await expect(page.getByText("4/5 · Задача решена").first()).toBeVisible();
});
test("Запрет чужой роли", async ({ page }) => {
  await login(page, "lead");
  await page.goto("/admin");
  await expect(page.getByText(/Нет доступа/)).toBeVisible();
});

test("Аудит и автоматическое обновление JWT", async ({ page }) => {
  await login(page, "admin");
  await page
    .locator(".rail")
    .getByText("Журнал действий", { exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Журнал действий" }),
  ).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("access", "expired"));
  const refreshed = page.waitForResponse(
    (r) => r.url().endsWith("/api/token/refresh/") && r.status() === 200,
  );
  await page.reload();
  await refreshed;
  await expect(
    page.getByRole("heading", { name: "Журнал действий" }),
  ).toBeVisible();
  await page.getByLabel("Поиск").fill("interview");
  await expect(page).toHaveURL(/search=interview/);
});

test("Карточки одной строки выровнены по высоте и по истории", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1540, height: 940 });
  await login(page, "recruiter");
  await page
    .locator(".rail")
    .getByText("Доска откликов", { exact: true })
    .click();
  await page
    .locator(".filters select")
    .first()
    .selectOption({ label: "UX-дизайнер" });
  const cards = page.locator(".board section article:first-of-type");
  await expect(cards).toHaveCount(6);
  const dimensions = await cards.evaluateAll((items) =>
    items.map((item) => [
      item.clientHeight,
      item.querySelector("summary")?.getBoundingClientRect().top,
    ]),
  );
  for (const row of dimensions) expect(row).toEqual(dimensions[0]);
  await cards.first().locator("summary").click();
  await expect(cards.first().locator("details")).toHaveAttribute("open", "");
});

test("Ошибка входа, выход и смена роли", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Логин").fill("admin");
  await page.getByLabel("Пароль").fill("wrong");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByText("Неверный логин или пароль")).toBeVisible();
  await login(page, "admin");
  await page.getByText("Выйти").click();
  await expect(page.getByLabel("Логин")).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  await login(page, "lead");
  await expect(page.locator(".identity")).toContainText("Руководитель");
  await expect(page.getByText("Журнал действий")).toHaveCount(0);
});

test("Разделы рекрутера и просмотр PDF", async ({ page }) => {
  await login(page, "recruiter");
  await page.getByText("Кандидаты и резюме", { exact: true }).click();
  await page.getByLabel("Поиск кандидатов").fill("Анна Миронова");
  await page.getByText("Просмотреть резюме", { exact: true }).click();
  const modal = page.getByRole("dialog");
  await expect(modal).toContainText("Анна Миронова");
  await modal.locator("input[type=file]").setInputFiles({
    name: "cv.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF"),
  });
  await expect(modal.getByText("Скачать PDF")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByText("Календарь интервью", { exact: true }).click();
  await expect(page.getByText("Назначить интервью")).toBeVisible();
});

test("Обзор, календарь и фильтрация по этапу", async ({ page }) => {
  await login(page, "recruiter");
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await expect(page.locator(".week button")).toHaveCount(7);
  await page.getByLabel("Следующая неделя").click();
  await page.getByText("＋ Задача").click();
  await page.getByLabel("Название задачи").fill("Презентация вакансии");
  await page.getByText("Добавить задачу").click();
  await page.locator(".schedule").getByText("Презентация вакансии").click();
  await expect(page.locator(".schedule s")).toHaveText("Презентация вакансии");
  await page.locator(".bars").getByText("Скрининг").click();
  await expect(page).toHaveURL(/stage=screen/);
  await expect(page.locator(".board section")).toHaveCount(1);
});
