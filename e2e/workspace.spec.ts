import { expect, test } from "@playwright/test";

test.describe("Request Inspector Workspace", () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the home page before each test
    await page.goto("/");
  });

  test("should load the workspace and render the main panels", async ({ page }) => {
    // 1. Verify the page has loaded by checking the title or a root element
    await expect(page).toHaveTitle(/Request Inspector/i);

    // 2. Verify that the Agent Workflow panel is visible
    // We can locate the URL input box or a placeholder in the Agent Workflow panel
    const urlInput = page.locator('input[placeholder="https://example.com"]');
    await expect(urlInput).toBeVisible();

    // 3. Verify that the Resource Explorer panel is visible on desktop viewports
    // When no resource is selected, it should show the placeholder text
    const noResourceText = page.locator("text=No resource selected");
    await expect(noResourceText).toBeVisible();
  });

  test("captures an approved public site", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "capture smoke only needs one browser");

    await page.getByPlaceholder("https://example.com").fill("https://example.com");
    await page.getByRole("button", { name: /start/i }).click();
    await page.getByRole("button", { name: "Approve & Start" }).click();

    await expect
      .poll(
        async () => {
          const bodyText = await page.locator("body").innerText();
          if (bodyText.includes("Capture Failed")) return bodyText;
          if (bodyText.includes("Ready")) return "ready";
          return bodyText;
        },
        { timeout: 90_000 },
      )
      .toBe("ready");

    await expect(page.getByText(/Site Overview:/)).toBeVisible();
  });

  test("keeps long request URLs inside the resource explorer", async ({ page }) => {
    const captureId = "capture-long-url";
    const longUrl = `https://www.google.com/xjs/_/js/k=xjs.hd.en.Pc1T3JaXVZ.0.2019.0/am=${"A".repeat(650)}/d=1/e=1/dg=4/rs=ACT90oGBDKvVkOC8j-HsutF9_UtF8h9wjQ/ee=ALeJi`;

    await page.route("**/api/resources/context?**", async (route) => {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          primary: {
            id: "4",
            method: "GET",
            url: longUrl,
            host: "www.google.com",
            path: "/xjs",
            status: 200,
            mimeType: "application/javascript",
            size: 125_000,
            timeMs: 42,
            requestHeaders: [],
            responseHeaders: [],
            requestCookies: [],
            responseCookies: [],
          },
          related: [],
          redactionStatus: "Sensitive headers, cookie values, query-string secrets, and raw bodies are redacted.",
        }),
      });
    });

    await page.evaluate(
      ({ captureId }) => {
        sessionStorage.setItem("activeCaptureId", captureId);
        sessionStorage.setItem(
          "selectedResource",
          JSON.stringify({ captureId, table: "requests", kind: "request", id: "4" }),
        );
      },
      { captureId },
    );
    await page.reload();

    const resourceExplorer = page.getByTestId("resource-explorer");
    await expect(resourceExplorer).toBeVisible();
    await expect(resourceExplorer.getByText("request", { exact: true })).toBeVisible();

    const urlValue = resourceExplorer.getByText(longUrl);
    await expect(urlValue).toBeVisible();

    const hasHorizontalOverflow = await urlValue.evaluate((element) => element.scrollWidth > element.clientWidth + 1);
    expect(hasHorizontalOverflow).toBe(false);

    const explorerBox = await resourceExplorer.boundingBox();
    const urlBox = await urlValue.boundingBox();
    expect(explorerBox).not.toBeNull();
    expect(urlBox).not.toBeNull();
    const explorerRight = (explorerBox?.x ?? 0) + (explorerBox?.width ?? 0);
    const urlRight = (urlBox?.x ?? 0) + (urlBox?.width ?? 0);
    expect(urlRight <= explorerRight + 1).toBe(true);
  });
});
