// Invoked only under the temporary cluster harness, with throwaway credentials.
const assert = require("node:assert/strict");
module.exports = async function testGrid(origin, name, password) {
  assert.equal(origin, "http://127.0.0.1:3000");
  assert.equal(process.env.FARM_LOCAL, "1");
  const browser = await require("playwright-core").chromium.launch({
    executablePath:
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
    args: [
      "--disable-background-networking",
      "--disable-sync",
      "--no-first-run",
    ],
  });
  let step = "login";
  try {
    const page = await browser.newPage({
      viewport: { width: 1480, height: 900 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(15000);
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin);
    const click = (label) =>
      page.getByRole("button", { name: label, exact: true }).first().click();
    await page.locator("input[name=name]").fill(name);
    await page.locator("input[name=password]").fill(password);
    await click("Sign in");
    await page.locator("nav").waitFor();
    step = "sales";
    await click("Daily Sales");
    await page.locator("table.sales").waitFor();
    assert.equal(
      await page
        .locator(
          "table.sales tbody tr:first-child td :is(input,select):visible",
        )
        .count(),
      11,
    );
    step = "expenses";
    await click("Daily Expenses");
    await page.locator("table.expenses").waitFor();
    assert.equal(
      await page
        .locator("table.expenses tbody tr:first-child td input:visible")
        .count(),
      9,
    );
    await page
      .getByLabel("Category 3", { exact: true })
      .fill("Synthetic category");
    await page.getByLabel("Purpose 3", { exact: true }).fill("Browser fixture");
    const amount = page.locator('[data-pos="0-6"]');
    await amount.pressSequentially("23.45");
    assert.equal(await amount.inputValue(), "23.45");
    await page.locator(".sheet .bar select").first().selectOption("Operating");
    step = "post";
    await click("Save");
    await page.getByText("Saved successfully", { exact: true }).waitFor();
    await page.reload();
    await click("Daily Expenses");
    await page.locator("table.expenses").waitFor();
    assert.equal(await amount.inputValue(), "23.45");
    step = "mobile";
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".gridbox").waitFor();
    assert(
      await page
        .locator(".gridbox")
        .evaluate((el) => el.scrollWidth > el.clientWidth),
    );
    console.log(
      "Synthetic browser login, 11/9 columns, decimal input, posted expense reload and mobile grid overflow passed.",
    );
  } catch {
    throw new Error("Browser check failed at " + step);
  } finally {
    await browser.close();
  }
};
