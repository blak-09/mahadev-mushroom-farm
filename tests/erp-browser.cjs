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
      "--disable-gpu",
      "--renderer-process-limit=2",
      "--no-first-run",
    ],
  });
  let step = "login";
  try {
    const page = await browser.newPage({
      viewport: { width: 1480, height: 900 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => console.log("Browser error", step, e.name));
    page.on("response", (r) => {
      if (r.url().includes("?ledger"))
        console.log("Book response", step, r.status());
    });
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    step = "credentials";
    const click = (label) =>
      page.getByRole("button", { name: label, exact: true }).first().click();
    await page.locator("input[name=name]").fill(name);
    await page.locator("input[name=password]").fill(password);
    await click("Sign in");
    step = "workspace";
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
    await page.getByLabel("Request approval").check();
    await page.getByLabel("Repeat monthly").check();
    step = "post";
    await click("Save");
    await page.getByText("Saved successfully", { exact: true }).waitFor();
    await page.reload();
    await click("Daily Expenses");
    await page.locator("table.expenses").waitFor();
    assert.equal(await amount.inputValue(), "23.45");
    step = "review";
    page.once("dialog", (d) => d.accept());
    await click("Approve expense");
    await page.getByText("Saved successfully", { exact: true }).waitFor();
    await page.reload();
    await click("Daily Expenses");
    await page.locator("table.expenses").waitFor();
    assert(await amount.isDisabled());
    step = "filter and sort";
    await page.getByLabel("Find in sheet").fill("Browser fixture");
    await click("Filter");
    assert.equal(await page.locator("table.expenses tbody tr").count(), 1);
    await page.getByLabel("Sort column").selectOption("amount");
    await click("Sort ↓");
    await click("Clear view");
    step = "inline choices";
    await page.getByText("Manage choices", { exact: true }).click();
    await page.getByLabel("Master list").selectOption("category");
    await page.getByPlaceholder("Option name").fill("Synthetic inline choice");
    await click("Add");
    await click("Save choices");
    await page.getByText("Saved successfully", { exact: true }).waitFor();
    assert.equal(
      await page
        .locator('#optionscategory option[value="Synthetic inline choice"]')
        .count(),
      1,
    );
    step = "outstanding";
    await click("Finance");
    await click("Outstanding Payments");
    await click("Supplier payables");
    await page.locator("table.payables").waitFor();
    await click("Customer receivables");
    await page.locator("table.receivables").waitFor();
    step = "purchase";
    await click("Purchases");
    const input = (name, value) =>
      page.getByLabel(name, { exact: true }).fill(value);
    await input("Purchase number", "BROWSER-1");
    await input("Supplier", "Fixture vendor");
    await input("Material / product", "Browser material");
    await input("Unit", "kg");
    await input("Quantity", "2");
    await input("Rate (INR)", "15");
    await click("Add item");
    for (const [name, value] of [
      ["Material / product", "Second material"],
      ["Unit", "kg"],
      ["Quantity", "3"],
      ["Rate (INR)", "5"],
    ])
      await page.getByLabel(name, { exact: true }).last().fill(value);
    await click("Post purchase");
    await page
      .locator("table.purchases")
      .getByText("Second material", { exact: true })
      .waitFor();
    step = "supplier payment";
    await click("Payments");
    await input("Supplier", "Fixture vendor");
    await input("Amount (INR)", "10");
    await input("Payment mode", "Cash");
    await input("Reference number", "BROWSER-P");
    await input("Apply BROWSER-1 Browser material", "10");
    await click("Record payment");
    await page
      .locator("table.payouts")
      .getByText("BROWSER-P", { exact: true })
      .waitFor();
    await click("Suppliers");
    await page.getByText("Outstanding by age", { exact: true }).waitFor();
    await page
      .getByText("Invoice, return and payment history", { exact: true })
      .click();
    await page.locator("table.supplier").waitFor();
    await click("Receipts");
    await page.locator("table.receipts").waitFor();
    console.log(
      "Browser purchase, supplier payment and receipts screen verified.",
    );
    step = "business analytics";
    await click("Business Analytics");
    await click("Monthly");
    await page.getByLabel("Trend", { exact: true }).selectOption("flow");
    await page
      .locator(".rankings")
      .getByRole("button", { name: "Suppliers", exact: true })
      .click();
    await click("Fixture vendor");
    await page
      .locator(".rankings")
      .getByText("BROWSER-1", { exact: true })
      .first()
      .waitFor();
    await input("Period budget (INR)", "100");
    step = "monitoring";
    await click("Administration");
    await click("System Monitoring");
    await page
      .locator(".insight-cards")
      .getByText("Connected", { exact: true })
      .waitFor();
    await click("Check again");
    await page
      .locator(".insight-cards")
      .getByText("Connected", { exact: true })
      .waitFor();
    console.log(
      "Business analytics, supplier detail and administrator database check passed.",
    );
    step = "stock valuation";
    await click("Inventory Management");
    await page
      .locator("table.inventory")
      .getByText("Second material", { exact: true })
      .waitFor();
    await page
      .locator("table.inventory")
      .getByText("Browser material", { exact: true })
      .waitFor();
    await click("Stock Ledger");
    await page
      .locator("table.stockLedger")
      .getByText("BROWSER-1", { exact: true })
      .first()
      .waitFor();
    await click("Batch Costs & Yield");
    await page.locator("table.batchCosts").waitFor();
    await click("Monthly Wastage");
    await page.locator("table.wasteMonth").waitFor();
    console.log(
      "Browser inventory, stock ledger, batch costs and monthly wastage verified.",
    );
    step = "accounting";
    await click("Accounting");
    step = "chart";
    await click("Chart of Accounts");
    await page
      .getByRole("cell", { name: "1000 · Cash", exact: true })
      .first()
      .waitFor();
    step = "create account";
    await input("Account code", "1044");
    await input("Account name", "Test reserve");
    await click("Create account");
    await page
      .getByRole("cell", { name: "1044 · Test reserve", exact: true })
      .waitFor();
    step = "journals";
    await click("Journal Entries");
    await page.getByText("BROWSER-P", { exact: true }).first().waitFor();
    step = "post journal";
    await page.getByText("New journal", { exact: true }).click();
    await input("Reference", "BROWSER-JV");
    await input("Narration", "Test opening");
    await page.locator("form select[required]").first().selectOption("1044");
    await page.locator("form select[required]").last().selectOption("3000");
    await page.getByLabel("Debit", { exact: true }).first().fill("1.23");
    await page.getByLabel("Credit", { exact: true }).last().fill("1.23");
    await click("Post journal");
    await page
      .getByRole("cell", { name: "BROWSER-JV", exact: true })
      .first()
      .waitFor();
    step = "cash";
    await click("Cash Book · Posted");
    await page
      .getByRole("cell", { name: "BROWSER-P", exact: true })
      .first()
      .waitFor();
    await click("Bank Book · Posted");
    await page
      .getByRole("heading", { name: "1010 · Bank including UPI" })
      .waitFor();
    step = "ledger";
    await click("General Ledger");
    await page.getByLabel("Ledger account").selectOption("1200");
    await page.getByText("BROWSER-1", { exact: true }).first().waitFor();
    step = "trial";
    await click("Trial Balance");
    await page.getByText(/Closing debits/).waitFor();
    console.log(
      "Browser chart, linked journals, inventory ledger and trial balance verified.",
    );
    await click("Daily Expenses");
    await page.locator("table.expenses").waitFor();
    step = "historical expense draft";
    await input("Report date", "2025-03-07");
    await page.waitForFunction(
      () => document.querySelector('[data-pos="0-6"]')?.value === "",
    );
    await input("Category 3", "Synthetic category");
    await input("Purpose 3", "Earlier entry");
    await amount.pressSequentially("18.75");
    await page.locator(".sheet .bar select").first().selectOption("Operating");
    await page
      .getByText("Draft only · Press Save to post", { exact: true })
      .waitFor();
    step = "historical draft reload";
    await page.reload();
    await click("Daily Expenses");
    const revisit = async () => {
      await page.getByLabel("Saved dates").selectOption("2025-03-07");
      await page.waitForFunction(
        () => document.querySelector('[data-pos="0-6"]')?.value === "18.75",
      );
    };
    await revisit();
    const take = async (label) => {
      step = label;
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        click(label),
      ]);
      const chunks = [];
      for await (const chunk of await file.createReadStream())
        chunks.push(chunk);
      return Buffer.concat(chunks);
    };
    const wb = new (require("exceljs").Workbook)();
    await wb.xlsx.load(await take("Save & Excel"));
    assert(wb.worksheets[0].getRow(3).values.includes(18.75));
    assert.equal(
      (await take("Download PDF")).subarray(0, 4).toString(),
      "%PDF",
    );
    step = "monthly rollup";
    await click("Monthly Expenses");
    await page
      .locator("table.monthlyExpenses")
      .getByText(/18[.]75/)
      .first()
      .waitFor();
    step = "historical dashboard";
    await click("Dashboard");
    await page
      .locator(".kpi")
      .filter({ hasText: "Total Expenses" })
      .filter({ hasText: /18[.]75/ })
      .first()
      .waitFor();
    step = "posted history";
    await page.reload();
    await click("Daily Expenses");
    await revisit();
    await page
      .getByRole("button", { name: "Download PDF", exact: true })
      .waitFor();
    console.log(
      "Backdated draft, posted reload, Excel amount, PDF download, monthly and dashboard totals verified.",
    );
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
