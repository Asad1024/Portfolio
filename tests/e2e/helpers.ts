import { expect, type Page } from "@playwright/test";

/* Skip the first-visit countdown: these tests are about the page under it. */
export async function open(page: Page, path = "/") {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem("booted", "1");
    } catch {}
  });
  await page.goto(path);
}

/** what a visitor gets when the site lays itself flat */
export async function expectStill(page: Page) {
  // the classic showcase stage instead of the flight
  await expect(page.locator(".sw-panel").first()).toBeVisible();
  await expect(page.locator("[data-pinned]")).toHaveCount(0);
  await expect(page.locator("#portrait-slot")).toHaveCount(0);
  await expect(page.locator(".hud")).toHaveCount(0);
  // the photo, not the point cloud
  await expect(page.getByRole("img", { name: "Asad Shah" }).first()).toBeAttached();
}
