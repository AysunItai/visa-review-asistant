import { test, expect } from "@playwright/test";
import { loadSample, next, submit, openSubmitted, seedAdmin } from "./flow-helpers";
import { assessmentFixture, criterionFixture } from "../fixtures/assessment";
import { toAIRequest } from "../../src/lib/ai-contract";

test("optional insurance reaches criterion results, scope, copy and print but applicant sees only status", async ({ page, context }, testInfo) => {
  const insurance = "Sigorta kapsamını henüz belirlemedim; bu konuda bir belge sunmadım.";
  await page.route("**/api/analyze", async (route) => {
    const data = route.request().postDataJSON();
    expect(data.application.narratives.insurance).toBe(insurance);
    const result = assessmentFixture();
    result.criterionAssessments = criterionFixture(toAIRequest(data.application), result);
    await route.fulfill({ json: { status: "success", result } });
  });
  await page.goto("/"); await loadSample(page); await next(page); await next(page);
  const field = page.getByLabel("Seyahat sigortası açıklaması (isteğe bağlı)", { exact: true });
  await expect(field).not.toHaveAttribute("required", "");
  await field.fill(insurance); await next(page);
  await expect(page.locator(".application-summary")).toContainText(insurance);
  await submit(page); await openSubmitted(page);
  await expect(page.getByRole("heading", { name: "Önerilen kriterler ve kapsam" })).toBeVisible();
  await expect(page.locator("#criteria-scope")).toContainText("Bekâr −");
  await expect(page.locator("#criteria-scope")).toContainText("Çifte vatandaşlık +");
  await page.getByRole("button", { name: "AI değerlendirmesi oluştur", exact: true }).click();
  const table = page.getByRole("table", { name: "Kriter bazlı inceleme sonuçları" });
  await expect(table.locator("tbody tr")).toHaveCount(6);
  await expect(table.locator('[data-criterion-id="travel_insurance"]')).toContainText(insurance);
  await expect(table.locator('[data-criterion-id="travel_insurance"]')).toContainText("Genel kaygıyı artıran bir bulgu yok");
  await expect(page.locator(".concern-level")).toHaveText("Düşük");
  await expect(page.locator('[name="human-decision"]:checked')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Raporu kopyala", exact: true }).click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain("Kriter bazlı inceleme"); expect(text).toContain("ÖNERİLEN KRİTERLER VE KAPSAM"); expect(text).toContain(insurance);
  await page.emulateMedia({ media: "print" });
  await expect(table).toBeVisible(); await expect(page.locator("#criteria-scope")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await table.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("criteria-table.png") });
  await page.getByRole("button", { name: "Başvuru sahibine geç" }).click();
  await expect(page.locator("#criteria-scope, #criteria-results-title, #human-review")).toHaveCount(0);
});

test("missing insurance is visible without increasing concern and invalid criterion evidence offers retry", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/analyze", async (route) => {
    const result = assessmentFixture();
    if (++calls === 1) result.criterionAssessments[0].evidence = [{ fieldId: "profile.age", value: "32" }];
    await route.fulfill({ json: { status: "success", result } });
  });
  await seedAdmin(page); await page.getByRole("button", { name: "DEMO-2026-001 başvurusunu incele" }).click();
  await page.getByRole("button", { name: "AI değerlendirmesi oluştur", exact: true }).click();
  await expect(page.locator("#analysis-section").getByRole("alert")).toContainText("doğrulanamadı");
  await expect(page.getByRole("table", { name: "Kriter bazlı inceleme sonuçları" })).toHaveCount(0);
  await page.getByRole("button", { name: "AI değerlendirmesini yeniden dene" }).click();
  const insurance = page.locator('[data-criterion-id="travel_insurance"]');
  await expect(insurance).toContainText("Bilgi yetersiz");
  await expect(insurance).toContainText("Bu konuda bilgi verilmedi; varsayım yapılmadı.");
  await expect(page.locator(".concern-level")).toHaveText("Düşük");
  expect(calls).toBe(2);
});

test("correcting budget and accommodation changes the new assessment while preserving the original and human decisions", async ({ page }) => {
  await page.route("**/api/analyze", (route) => {
    const input = toAIRequest(route.request().postDataJSON().application);
    return route.fulfill({ json: { status: "success", result: assessmentFixture({}, input) } });
  });
  await page.goto("/"); await loadSample(page, "clarification");
  const returnDate = await page.getByLabel("Dönüş tarihi", { exact: true }).inputValue();
  await next(page); await next(page); await next(page); await submit(page); await openSubmitted(page, "ÖRNEK-001");
  await page.getByRole("button", { name: "AI değerlendirmesi oluştur", exact: true }).click();
  await expect(page.locator(".concern-level")).toHaveText("Orta");
  await expect(page.getByRole("list", { name: "Başlıca gerekçeler" })).toContainText("bütçe");
  await page.getByRole("button", { name: "Başvuru sahibine geç" }).click();
  await page.getByRole("button", { name: "Yeni kurgusal başvuru" }).click();
  await loadSample(page, "clarification");
  await page.getByLabel("Başvuru referansı", { exact: true }).fill("DÜZELTME-001");
  await next(page); await next(page);
  await page.getByLabel("Kullanılabilir seyahat bütçesi", { exact: true }).fill("2400");
  await page.getByLabel("Çıkış tarihi", { exact: true }).fill(returnDate);
  await next(page); await submit(page); await openSubmitted(page, "DÜZELTME-001");
  await page.getByRole("button", { name: "AI değerlendirmesi oluştur", exact: true }).click();
  await expect(page.locator(".concern-level")).toHaveText("Düşük");
  await expect(page.locator('[name="human-decision"]:checked')).toHaveCount(0);
  await page.getByRole("button", { name: "Başvurulara dön" }).click();
  await page.getByRole("button", { name: "ÖRNEK-001 başvurusunu incele" }).click();
  await expect(page.locator(".concern-level")).toHaveText("Orta");
  await expect(page.locator('[name="human-decision"]:checked')).toHaveCount(0);
});
