import { expect, test } from "@playwright/test";

test("accepts another report while processing and tracks both results after navigation", async ({ page }) => {
  const uploads = [];
  await page.addInitScript(() => sessionStorage.setItem("analyticalrx_access_token", "report-browser-fixture"));
  await page.route("**/api/auth/session", (route) => route.fulfill({
    json: {
      user: {
        userId: "42",
        displayName: "Report tester",
        role: "store_manager",
        roles: ["store_manager"],
        tenantId: "1",
        expiresAt: Math.floor(Date.now() / 1000) + 1800,
      },
    },
  }));
  await page.route("**/api/pharmacies", (route) => route.fulfill({
    json: [{ pharmacyKey: "PHARM-001", displayName: "Central Pharmacy" }],
  }));
  await page.route("**/api/report-uploads/enabled-reports", (route) => route.fulfill({ json: ["REFILLS_DUE"] }));
  await page.route("**/api/report-uploads", (route) => {
    expect(route.request().headers().authorization).toBe("Bearer report-browser-fixture");
    if (route.request().method() === "GET") return route.fulfill({ json: [...uploads].reverse() });

    const uploadId = uploads.length + 101;
    uploads.push({
      uploadId: String(uploadId),
      reportType: "REFILLS_DUE",
      pharmacyKey: "PHARM-001",
      pharmacyName: "Central Pharmacy",
      submittedAt: "2026-12-08T07:00:00Z",
      status: "SAVED",
      committedRowCount: null,
      error: null,
    });
    return route.fulfill({ status: 202, json: { uploadId, status: "SAVED" } });
  });

  await page.goto("/store_manager");
  const menu = page.getByRole("button", { name: "Open navigation" });
  const openSection = async (name) => {
    await expect(page.locator(".role-dashboard h1")).toBeVisible();
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("button", { name, exact: true }).click();
  };

  await openSection("Report uploads");
  await page.getByLabel("Report type").selectOption("REFILLS_DUE");
  const file = page.getByLabel("Report file");
  const submit = page.getByRole("button", { name: "Upload report", exact: true });
  const report = { name: "synthetic.xls", mimeType: "application/vnd.ms-excel", buffer: Buffer.from("NDC\n00012345678\n") };
  await file.setInputFiles(report);
  await submit.click();
  const banner = page.locator(".report-upload-banner");
  await expect(banner.getByRole("status")).toContainText("Upload #101 received. Processing in the background.");
  await expect(banner.getByText("You can upload more reports while this one is being processed.", { exact: true })).toBeVisible();
  await expect(page.locator(".report-upload-banner + .report-upload-form")).toBeVisible();
  await expect(file).toHaveValue("");
  await expect(file).toBeEnabled();
  await expect(page.getByLabel("Pharmacy")).toBeEnabled();
  await file.setInputFiles(report);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(banner.getByRole("status")).toContainText("Upload #102 received. Processing in the background.");

  await page.getByRole("button", { name: "View report processing" }).click();
  const first = page.getByRole("row").filter({ hasText: "#101" });
  const second = page.getByRole("row").filter({ hasText: "#102" });
  await expect(first).toContainText("Queued");
  await expect(second).toContainText("Queued");
  Object.assign(uploads[0], { status: "PROCESSED", committedRowCount: 2 });
  Object.assign(uploads[1], { status: "FAILED", error: "INVALID_LAYOUT" });
  await expect(first).toContainText("Processed", { timeout: 12000 });
  await expect(page.getByRole("columnheader", { name: "Result" })).toHaveCount(0);
  await expect(first).not.toContainText("rows committed");
  await expect(second).toContainText("The file layout doesn’t match this report type.");

  await page.reload();
  await openSection("Report processing");
  await expect(first).toContainText("Processed");
  await expect(second).toContainText("Failed");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});
