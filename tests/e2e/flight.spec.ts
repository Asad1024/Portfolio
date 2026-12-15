import { test, expect } from "@playwright/test";
import { expectStill, open } from "./helpers";

test.describe("by default", () => {
  test("the home page flies", async ({ page }) => {
    await open(page);
    const work = page.locator("#work");
    await expect(work).toHaveAttribute("aria-label", "Selected work");
    const height = await work.evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeGreaterThan(5 * 900);
    // the landing target exists once a planet is in view
    await page.evaluate(() => {
      const top = document.getElementById("work")!.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top + window.innerHeight, behavior: "instant" });
    });
    // generous: headless Chrome draws WebGL in software, where compiling the
    // scene's shaders alone takes seconds (milliseconds on a real GPU), and
    // the card only appears once the camera has arrived at its planet
    await expect(page.locator("[data-dive]").first()).toBeAttached({ timeout: 30_000 });
    await expect(page.locator("#portrait-slot")).toBeAttached();
    await expect(page.locator("#universe-root canvas")).toBeAttached();
  });

  test("the planet screens load through the image optimizer", async ({ page }) => {
    const screens: number[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/_next/image?url=%2F_next%2Fstatic%2Fmedia")) screens.push(r.status());
    });
    await open(page);
    await page.locator("#work").scrollIntoViewIfNeeded();
    await expect.poll(() => screens.length, { timeout: 20_000 }).toBeGreaterThan(0);
    expect(screens.every((s) => s === 200), `statuses: ${screens.join(", ")}`).toBe(true);
  });

  test("the hero's name reads as words, not as its animation", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      /Asad Shah, full-stack developer shipping AI products end to end/,
    );
  });

  test("Mission Control holds focus while open and gives it back", async ({ page }) => {
    await open(page);
    const opener = page.getByRole("link", { name: "View selected work" });
    await opener.focus();
    const dialog = page.getByRole("dialog", { name: "Mission Control" });
    // ask until the page has hydrated and is listening
    await expect
      .poll(async () => {
        await page.evaluate(() => window.dispatchEvent(new CustomEvent("open-mission")));
        return dialog.count();
      })
      .toBe(1);
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("button", { name: "Close Mission Control" })).toBeFocused();
    for (let i = 0; i < 40; i++) await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("the site lays itself flat", async ({ page }) => {
    await open(page);
    await expectStill(page);
  });
});
