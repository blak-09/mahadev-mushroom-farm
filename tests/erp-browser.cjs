// Invoked only under the temporary cluster harness, with throwaway credentials.
const assert = require("node:assert/strict");
module.exports = async function testGrid(origin, name, password, profile) {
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
    const context = await browser.newContext({
      viewport: { width: 1480, height: 900 },
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => console.log("Browser error", step, e.name));
    page.on("response", (r) => {
      if (r.status() >= 400) console.log("Browser status", step, r.status());
      if (r.url().includes("?ledger"))
        console.log("Book response", step, r.status());
    });
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin, { waitUntil: "networkidle" });
    step = "credentials";
    const click = (label) =>
      page.getByRole("button", { name: label, exact: true }).first().click();
    await page.locator("input[name=name]").fill(name);
    await page.locator("input[name=password]").fill(password);
    await click("Sign in");
    if (profile) {
      step = profile + " restricted desk";
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByText(/New entries only/).waitFor({ timeout: 10000 });
      assert.equal(await page.locator("nav").count(), 0);
      page.on("dialog", (dialog) => dialog.accept());
      await click(profile === "Sales Staff" ? "Customers" : "Room Management");
      const label = "Mobile " + profile;
      await page.locator('form input[name="name"]').fill(label);
      if (profile === "Production Manager")
        await page.locator("select[name=status]").selectOption("Available");
      await click("Save entry");
      await page
        .locator("tbody")
        .getByText(label, { exact: true })
        .first()
        .waitFor({ timeout: 10000 });
      console.log(profile + " mobile form verified.");
      return;
    }
    step = "workspace";
    await page.locator("nav").waitFor();
    step = "employee";
    await click("Human Resources");
    await click("Employees");
    await click("Add employee");
    for (const [label, value] of [
      ["Employee ID", "HR-01"],
      ["Employee name", "Synthetic worker"],
      ["Department", "Packing"],
      ["Designation", "Assistant"],
      ["Joining date", "2020-01-01"],
      ["Salary or rate (INR)", "500.25"],
    ]) {
      await page.getByLabel(label, { exact: true }).fill(value);
    }
    await page.getByLabel("Employment type").selectOption("Daily wage");
    await page.getByLabel("Salary type").selectOption("Daily");
    await click("Save employee");
    await page
      .getByText("Synthetic worker", { exact: true })
      .waitFor({ timeout: 10000 });
    step = "attendance";
    await click("Attendance");
    await click("Mark attendance");
    await page.getByLabel("Working hours", { exact: true }).fill("7.5");
    await page.getByLabel("Overtime hours", { exact: true }).fill("1.25");
    await click("Save attendance");
    const monthly = page.getByRole("table", { name: "Monthly attendance" });
    await monthly
      .getByText("7.50", { exact: true })
      .waitFor({ timeout: 10000 });
    await click("Edit");
    await page.getByLabel("Attendance status").selectOption("Half Day");
    await page.getByLabel("Working hours", { exact: true }).fill("3.75");
    await click("Save attendance");
    await monthly
      .getByText("3.75", { exact: true })
      .waitFor({ timeout: 10000 });
    await page.reload();
    await click("Human Resources");
    await click("Attendance");
    await monthly
      .getByText("3.75", { exact: true })
      .waitFor({ timeout: 10000 });
    assert.deepEqual(await monthly.locator("tbody td").allTextContents(), [
      "HR-01",
      "Synthetic worker",
      "0",
      "0",
      "1",
      "0",
      "3.75",
      "1.25",
    ]);
    console.log(
      "Employee creation, attendance correction, monthly totals and reload verified.",
    );
    step = "payroll worksheet";
    await click("Payroll");
    await click("Calculate pay");
    await page.getByLabel("Overtime rate per hour").fill("100");
    await page.getByLabel("Advance recovered").fill("10");
    await page.getByLabel("Amount paid").fill("100");
    await page
      .getByText(/Net pay ₹365.13 · Pending ₹265.13/)
      .waitFor({ timeout: 10000 });
    await click("Save payroll draft");
    await page
      .getByText("Review draft", { exact: true })
      .waitFor({ timeout: 10000 });
    await page.reload();
    await click("Human Resources");
    await click("Payroll");
    await click("Review draft");
    await page
      .getByText(/Last saved net ₹365.13 · Last saved pending ₹265.13/)
      .waitFor({ timeout: 10000 });
    step = "approve payroll";
    const confirmAction = async (label) => {
      page.once("dialog", (d) => d.accept());
      await click(label);
    };
    const field = (label, value) =>
      page.getByLabel(label, { exact: true }).fill(value);
    await page
      .getByRole("combobox", { name: "Payment account", exact: true })
      .selectOption("1000", { timeout: 10000 });
    await confirmAction("Approve payroll");
    await click("View approved pay");
    step = "settle payroll";
    await field("Payment amount", "265.13");
    await page
      .getByRole("combobox", { name: "Payment account", exact: true })
      .selectOption("1000", { timeout: 10000 });
    await confirmAction("Record payroll payment");
    await page
      .getByRole("cell", { name: "₹0", exact: true })
      .waitFor({ timeout: 15000 });
    await click("View approved pay");
    await page
      .getByText(/Paid ₹365.13 · Pending ₹0/)
      .waitFor({ timeout: 10000 });
    await click("Close worksheet");
    step = "approved monthly payroll downloads";
    for (const label of ["Payroll Excel", "Payroll CSV", "Payroll PDF"]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 15000 }),
        click(label),
      ]);
      const chunks = [];
      for await (const chunk of await file.createReadStream())
        chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      if (label === "Payroll Excel") {
        const workbook = new (require("exceljs").Workbook)();
        await workbook.xlsx.load(bytes);
        const sheet = workbook.worksheets[0];
        assert.equal(sheet.getCell("K3").value, 365.13);
        assert.equal(sheet.getCell("L3").value, 0);
      } else if (label === "Payroll CSV")
        assert.match(bytes.toString(), /365\.13/);
      else assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    }
    console.log("Approved payroll totals, PDF, Excel and CSV verified.");
    await click("Attendance");
    await page
      .getByRole("cell", { name: "Payroll approved" })
      .waitFor({ timeout: 18000 });
    step = "department budget";
    await click("Management");
    await click("Budgets");
    await field("Department", "Packing");
    await field("Planned amount", "100");
    await confirmAction("Approve budget");
    await page
      .getByText("Over budget", { exact: true })
      .first()
      .waitFor({ timeout: 12000 });
    step = "asset";
    await click("Asset Management");
    await click("Register asset");
    for (const [label, v] of [
      ["Asset ID", "EQ-01"],
      ["Asset name", "Synthetic unit"],
      ["Supplier", "Fixture vendor"],
      ["Purchase date", "2021-01-01"],
      ["Purchase cost", "1200"],
      ["Useful life in years", "1"],
    ])
      await field(label, v);
    await click("Save asset");
    await click("View asset");
    await page.getByLabel("Event type").selectOption("Depreciation");
    await field("Reason or reference", "First month");
    await confirmAction("Record depreciation");
    await page
      .getByRole("cell", { name: "₹1,100", exact: true })
      .waitFor({ timeout: 12000 });
    console.log(
      "Payroll approval, full settlement, budget warning and asset depreciation verified.",
    );
    console.log(
      "Payroll draft computation, persistence and reopening verified.",
    );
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
    await click("Show details");
    await page
      .getByLabel("Classification 3", { exact: true })
      .selectOption("Operating");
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
    await click("Show details");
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
    step = "tax settings";
    if (
      !(await page
        .getByRole("button", { name: "Tax Management", exact: true })
        .isVisible())
    )
      await click("Management");
    await click("Tax Management");
    await field("Reviewed GST rates (%) separated by commas", "5,12");
    await field("Reviewed by", "Synthetic reviewer");
    await confirmAction("Save reviewed tax settings");
    await page
      .getByRole("combobox", { name: "Register", exact: true })
      .selectOption("Purchases");
    await page.getByLabel("Invoice line").waitFor({ timeout: 18000 });
    const opt = await page
      .getByLabel("Invoice line")
      .locator("option")
      .filter({ hasText: "Browser material" })
      .first()
      .getAttribute("value");
    await page.getByLabel("Invoice line").selectOption(opt);
    await page.getByLabel("Tax treatment").selectOption("Exempt");
    await confirmAction("Save tax record");
    await page
      .getByRole("cell", { name: "Exempt", exact: true })
      .waitFor({ timeout: 18000 });
    console.log(
      "Reviewed tax settings and exempt purchase classification verified.",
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
    await click("Dashboard");
    step = "finance dashboard posted amounts";
    const profitCheck = page.waitForResponse(
      (r) => r.url().includes("profitSummary="),
      { timeout: 18000 },
    );
    await page
      .locator(".tabs")
      .getByRole("button", { name: "Finance", exact: true })
      .click();
    const response = await profitCheck;
    assert.equal(response.status(), 200);
    const profit = await response.json();
    assert.match(profit.net, /^-?\d+\.\d{2}$/);
    await page
      .locator(".kpi")
      .filter({ hasText: "Net Profit · Posted" })
      .filter({ hasText: "₹" })
      .waitFor();
    console.log("Posted finance dashboard by selected month verified.");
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
    await page.locator("form select[required]").first().selectOption("1010");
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
    for (const title of ["Profit & Loss", "Balance Sheet", "Cash Flow"]) {
      step = title;
      await click(title);
      await page
        .getByText("Amount (INR)", { exact: true })
        .waitFor({ timeout: 12000 });
      for (const type of ["PDF", "Excel"]) {
        step = title + " " + type;
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: 18000 }),
          click("Download " + type),
        ]);
        const chunks = [];
        for await (const c of await file.createReadStream()) chunks.push(c);
        const bytes = Buffer.concat(chunks);
        if (type === "PDF")
          assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
        else {
          const book = new (require("exceljs").Workbook)();
          await book.xlsx.load(bytes);
          const sheet = book.worksheets[0];
          assert.equal(sheet.name, title);
          assert.equal(typeof sheet.getCell("B3").value, "number");
          if (title !== "Profit & Loss") {
            const diff = sheet
              .getRows(3, sheet.rowCount - 2)
              .find((row) => /difference/i.test(row.getCell(1).text));
            assert.equal(diff.getCell(2).value, 0);
          }
        }
      }
    }
    step = "bank match";
    await click("Bank Reconciliation");
    await page
      .getByRole("row")
      .filter({ hasText: "BROWSER-JV" })
      .getByRole("checkbox")
      .check();
    const expected = (
      await page.getByText(/Book closing .*Expected statement/).innerText()
    )
      .split("Expected statement")
      .pop()
      .replace(/[^0-9.-]/g, "");
    await input("Statement closing balance (INR)", expected);
    await click("Save reconciliation");
    await page
      .locator("summary")
      .filter({ hasText: "Matched" })
      .waitFor({ timeout: 12000 });
    step = "period settings";
    await click("Financial Periods");
    await page.getByLabel("First month").selectOption("1");
    await input("Lock through (clear to reopen)", "2000-01-31");
    await input("Reason for change", "Synthetic period close");
    page.once("dialog", (d) => d.accept());
    await click("Save financial period");
    await page
      .getByText("Locked through 31-01-2000", { exact: true })
      .waitFor({ timeout: 12000 });
    await click("Bank Reconciliation");
    await page
      .locator("summary")
      .filter({ hasText: "Matched" })
      .waitFor({ timeout: 12000 });
    assert(
      await page
        .getByRole("row")
        .filter({ hasText: "BROWSER-JV" })
        .getByRole("checkbox")
        .isChecked(),
    );
    await click("Financial Periods");
    await page.getByLabel("First month").selectOption("4");
    await input("Lock through (clear to reopen)", "");
    await input("Reason for change", "Synthetic period reopen");
    page.once("dialog", (d) => d.accept());
    await click("Save financial period");
    await page
      .getByText("All periods are open", { exact: true })
      .waitFor({ timeout: 12000 });
    console.log(
      "Three statement PDFs and spreadsheets, saved bank reconciliation, period lock and reopening verified.",
    );
    step = "Reports Center";
    await click("Reports");
    await click("Reports Center");
    await page.getByLabel("Report group").selectOption("Spending");
    await page.getByLabel("Search reports").fill("purchase");
    await page
      .getByLabel("Payment status", { exact: true })
      .selectOption({ index: 1 });
    await click("Clear transaction filters");
    await page
      .locator("table.official.purchases")
      .getByText("BROWSER-1", { exact: true })
      .first()
      .waitFor({ timeout: 12000 });
    for (const label of ["Excel", "Download PDF", "CSV"]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 15000 }),
        click(label),
      ]);
      const chunks = [];
      for await (const c of await file.createReadStream()) chunks.push(c);
      const bytes = Buffer.concat(chunks);
      if (label === "Excel") {
        const wb = new (require("exceljs").Workbook)();
        await wb.xlsx.load(bytes);
        assert.equal(wb.worksheets[0].name, "Purchases");
        assert(
          wb.worksheets[0]
            .getSheetValues()
            .some((row) => row?.includes("BROWSER-1")),
        );
      } else if (label === "CSV") {
        assert(bytes.toString().includes("BROWSER-1"));
      } else assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
    }
    await page.getByLabel("Search reports").fill("unmatched-query");
    await page.getByText(/No reports match/).waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "Download PDF", exact: true })
        .count(),
      0,
    );
    await click("Clear search");
    await page.getByLabel("Search reports").fill("monthly sales");
    await page.locator("table.official.monthly").waitFor();
    console.log(
      "Reports Center search, grouping, empty selection and purchase PDF, CSV and Excel verified.",
    );
    step = "Notifications and history";
    await page.locator("button.bell").click();
    await click("Mark shown as read");
    await page
      .getByText("0 unread", { exact: true })
      .waitFor({ timeout: 5000 });
    await page.getByLabel("Notification status").selectOption("History");
    await page.reload();
    await page.locator("button.bell").click();
    await page
      .getByText("0 unread", { exact: true })
      .waitFor({ timeout: 8000 });
    await click("Administration");
    await click("Activity Logs");
    await page.getByLabel("Search activity").fill("login");
    await page
      .locator("summary")
      .filter({ hasText: "Farm workspace" })
      .first()
      .waitFor({ timeout: 6000 });
    console.log("Notification status and audit search verified.");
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
    assert.equal(
      await page.getByLabel("Classification 3", { exact: true }).count(),
      0,
    );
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

    step = "cross-tab delete and draft protection";
    const other = await page.context().newPage();
    await other.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await other.goto(origin, { waitUntil: "networkidle" });
    await other
      .getByRole("button", { name: "Daily Expenses", exact: true })
      .click();
    await other.getByLabel("Saved dates").selectOption("2025-03-07");
    await other.getByText(/1 posted ·/).waitFor({ timeout: 10000 });
    step = "cancel delete";
    const remove = page.getByRole("button", {
      name: "Delete selected row",
      exact: true,
    });
    page.once("dialog", (d) => d.dismiss());
    await remove.click();
    assert.equal(await amount.inputValue(), "18.75");
    step = "draft refresh protection";
    await amount.fill("19.75");
    await page
      .getByText("Draft only · Press Save to post", { exact: true })
      .waitFor({ timeout: 8000 });
    await page.getByTitle("Refresh", { exact: true }).click();
    assert.equal(await amount.inputValue(), "19.75");
    page.once("dialog", (d) => d.accept());
    step = "discard edits";
    await click("Discard edits");
    await page.waitForFunction(
      () => document.querySelector('[data-pos="0-6"]')?.value === "18.75",
    );
    step = "safe save after unrelated update";
    await amount.fill("20.75");
    await page.evaluate(async () => {
      const { revision } = await (await fetch("/api/farm")).json();
      const r = await fetch("/api/farm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          k: "rooms",
          revision,
          rows: [
            {
              id: crypto.randomUUID(),
              name: "Concurrent room",
              status: "Available",
            },
          ],
        }),
      });
      if (!r.ok) throw Error("fixture");
    });
    await click("Save");
    await page
      .getByText("Saved successfully", { exact: true })
      .waitFor({ timeout: 10000 });
    await other.bringToFront();
    await other.waitForFunction(
      () => document.querySelector('[data-pos="0-6"]')?.value === "20.75",
      null,
      { timeout: 10000 },
    );
    step = "same-row conflict preserves both versions";
    await page.bringToFront();
    await amount.fill("21.75");
    const peerAmount = other.locator('[data-pos="0-6"]');
    await peerAmount.fill("22.75");
    await other.getByRole("button", { name: "Save", exact: true }).click();
    await other
      .getByText("Saved successfully", { exact: true })
      .waitFor({ timeout: 10000 });
    await click("Save");
    await page
      .getByRole("alert")
      .filter({ hasText: /Another session changed this row/ })
      .waitFor({ timeout: 10000 });
    assert.equal(await amount.inputValue(), "21.75");
    assert.equal(await peerAmount.inputValue(), "22.75");
    page.once("dialog", (d) => d.accept());
    await click("Discard edits");
    await page.waitForFunction(
      () => document.querySelector('[data-pos="0-6"]')?.value === "22.75",
      null,
      { timeout: 10000 },
    );
    console.log(
      "Concurrent same-row update rejected and unsaved input retained until explicit discard.",
    );
    await other.bringToFront();
    step = "confirmed delete synchronizes other tab";
    page.once("dialog", (d) => d.accept());
    await remove.click();
    await page.getByText(/0 posted ·/).waitFor({ timeout: 10000 });
    await other.getByText(/0 posted ·/).waitFor({ timeout: 10000 });
    await other.close();
    await page.bringToFront();
    console.log(
      "Cancelled deletion, draft protection, discard, stale revision retry and synced deletion passed.",
    );
    step = "November sales stock setup";
    await page.evaluate(async () => {
      const date = "2026-11-10",
        batch = "TestNov",
        item = "Synthetic produce",
        stage = "First";
      for (const [k, row] of [
        [
          "batches",
          {
            name: batch,
            item,
            room: "Synthetic Room",
            stage,
            date,
            status: "Ready for Harvest",
          },
        ],
        ["harvest", { batch, item, stage, date, gross: "10", waste: "0" }],
      ]) {
        const { revision } = await (await fetch("/api/farm")).json();
        const res = await fetch("/api/farm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            revision,
            action: "save",
            k,
            rows: [{ id: crypto.randomUUID(), ...row }],
          }),
        });
        if (!res.ok) throw Error(k);
      }
    });
    await page.reload();
    await click("Daily Sales");
    await input("Report date", "2026-11-10");
    const cell = (i, j) => page.locator('[data-pos="' + i + "-" + j + '"]');
    const sale = async (i, qty) => {
      await cell(i, 0).fill("TestNov");
      await cell(i, 3).fill("Test buyer");
      await cell(i, 7).fill(qty);
      await cell(i, 8).fill("100");
    };
    step = "stock rejection before first sale";
    await sale(0, "11");
    await cell(0, 0).fill("Unlisted batch");
    await click("Save");
    await page.getByText(/Batch not found for/).waitFor({ timeout: 10000 });
    const draftBook = new (require("exceljs").Workbook)();
    await draftBook.xlsx.load(await take("Draft Excel"));
    assert.match(
      draftBook.worksheets[0].getCell("A1").text,
      /DRAFT - NOT POSTED/,
    );
    assert.equal(
      draftBook.worksheets[0].getCell("A3").text.trim(),
      "Unlisted batch",
    );
    assert.equal((await take("Draft PDF")).subarray(0, 5).toString(), "%PDF-");
    await page.reload();
    await click("Daily Sales");
    await page.getByLabel("Saved dates").selectOption("2026-11-10");
    await page
      .getByText(/Draft resumed. Press Save to check/)
      .waitFor({ timeout: 10000 });
    assert.equal(await cell(0, 0).inputValue(), "Unlisted batch");
    await page.getByText(/0 posted ·/).waitFor();
    await cell(0, 0).fill("testnov   synthetic room");
    console.log(
      "Missing batch saved privately, draft PDF and Excel, reload and zero posted sales verified.",
    );
    await click("Save");
    await page
      .locator('.sheet [role="status"]')
      .filter({ hasText: "registered customer" })
      .waitFor({ timeout: 6000 });
    step = "register buyer and preserve edits";
    await click("Register buyer");
    await page
      .getByRole("button", { name: "Register buyer", exact: true })
      .waitFor({ state: "hidden", timeout: 8000 });
    assert.equal(await cell(0, 7).inputValue(), "11");
    step = "stock rejection";
    await click("Save");
    await page
      .locator('.sheet [role="status"]')
      .first()
      .filter({ hasText: "Insufficient verified stock" })
      .waitFor({ timeout: 10000 });
    await page.getByText(/0 posted ·/).waitFor();
    step = "first sale";
    await sale(0, "2");
    await click("Save");
    await page
      .locator(".sheet")
      .getByText(/1 posted ·/)
      .waitFor({ timeout: 8000 });
    step = "second sale";
    await sale(1, "3");
    await click("Save");
    await page.getByText(/2 posted ·/).waitFor({ timeout: 8000 });
    console.log("Two successive November sales posted.");
    const book = new (require("exceljs").Workbook)();
    await book.xlsx.load(await take("Excel"));
    assert.deepEqual(
      [3, 4]
        .map((i) => book.worksheets[0].getRow(i).getCell(10).value)
        .map((v) => v?.result ?? v)
        .sort(),
      [200, 300],
    );
    assert.equal(
      (await take("Download PDF")).subarray(0, 4).toString(),
      "%PDF",
    );
    step = "November monthly sales";
    await click("Monthly Sales");
    await page
      .locator("table.monthly tr")
      .filter({ hasText: "10-11-2026" })
      .filter({ hasText: "500" })
      .waitFor({ timeout: 8000 });
    step = "November reports";
    await click("Daily Sales");
    await click("Reports");
    await click("Monthly Reports");
    await page
      .locator("table.monthly tr")
      .filter({ hasText: "10-11-2026" })
      .filter({ hasText: "500" })
      .waitFor({ timeout: 8000 });
    await click("Daily Sales");
    await click("View sales analytics");
    step = "November sales analytics";
    await page.getByText(/2 posted sales entries/).waitFor({ timeout: 8000 });
    await page
      .locator(".insight-cards")
      .filter({ hasText: "500" })
      .waitFor({ timeout: 8000 });
    assert.equal((await take("Sales PDF")).subarray(0, 4).toString(), "%PDF");
    const monthBook = new (require("exceljs").Workbook)();
    await monthBook.xlsx.load(await take("Sales Excel"));
    assert(monthBook.worksheets[0].getRow(3).values.includes(500));
    step = "sales history after reload";
    await page.reload();
    await page.getByLabel("Months with entries").selectOption("2026-11");
    await page
      .locator(".kpi")
      .filter({ hasText: "Total Sales" })
      .filter({ hasText: "500" })
      .waitFor({ timeout: 8000 });
    await click("Administration");
    await click("System Monitoring");
    await page
      .getByText(/2 posted entries · Latest sale date 10-11-2026/)
      .waitFor({ timeout: 8000 });
    console.log(
      "November sales exports, dashboard, monitoring, analytics and monthly rollup verified.",
    );
    await click("Daily Sales");
    const postedCount = async (n) =>
      page
        .locator(".sheet")
        .getByText(new RegExp("^" + n + " posted ·"))
        .waitFor({ timeout: 9000 });
    const monthlyCheck = async (key, total, days, download = false) => {
      step = key + " rollup " + total;
      const table = page.locator("table." + key);
      await table.locator("tfoot td").nth(2).waitFor({ timeout: 9000 });
      assert.equal(
        Number(await table.locator("tfoot td").nth(2).innerText()),
        total,
      );
      assert.equal(await table.locator("tbody tr").count(), days);
      if (download) {
        const file = new (require("exceljs").Workbook)();
        await file.xlsx.load(await take("Excel"));
        assert.equal(file.worksheets[0].getCell("C" + (days + 3)).value, total);
        assert.equal(
          (await take("Download PDF")).subarray(0, 4).toString(),
          "%PDF",
        );
      }
    };
    const removeFirst = async () => {
      page.once("dialog", (d) => d.accept());
      await page.locator('button[title="Delete row"]').first().click();
      await postedCount(0);
    };
    const verifyDailyFiles = async (register, date, expected) => {
      step = register + " separate download after Save";
      const excel = await take("Excel");
      const workbook = new (require("exceljs").Workbook)();
      await workbook.xlsx.load(excel);
      const sheet = workbook.worksheets[0];
      assert.equal(workbook.worksheets.length, 1);
      assert.equal(sheet.getImages().length, 1);
      assert.equal(sheet.columnCount, register === "Expenses" ? 9 : 11);
      assert.ok(
        sheet.getCell("A1").text.includes(date.split("-").reverse().join("-")),
      );
      const column = sheet
        .getRow(2)
        .values.indexOf(register === "Expenses" ? "Amount (₹)" : "Amount (Rs)");
      assert.ok(column > 0);
      assert.equal(sheet.rowCount, 6);
      assert.equal(sheet.getCell("A6").text, "Prepared by");
      assert.equal(
        sheet.getRow(6).getCell(sheet.columnCount).text,
        "Owner’s signature",
      );
      if (register === "Expenses" && date === "2026-11-12")
        assert.ok(sheet.getRow(3).values.includes("One-off test firm"));
      for (const row of [3, 4]) {
        const value = sheet.getRow(row).getCell(column).value;
        assert.equal(value?.result ?? value, expected);
      }
      const pdf = await take("Download PDF");
      assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
      assert.ok(pdf.subarray(-32).toString().includes("%%EOF"));
      assert.equal(await page.getByLabel("Report date").inputValue(), date);
      console.log(
        register,
        date,
        "Save then daily XLSX and PDF verified",
        expected,
        excel.length,
        pdf.length,
      );
    };
    step = "new November sales day";
    await input("Report date", "2026-11-11");
    await postedCount(0);
    await sale(0, "1");
    await click("Save");
    await postedCount(1);
    await verifyDailyFiles("Sales", "2026-11-11", 100);
    await click("View monthly sales");
    await monthlyCheck("monthly", 600, 2, true);
    step = "edit saved sale by date";
    await click("11-11-2026");
    await postedCount(1);
    assert.equal(await cell(0, 7).inputValue(), "1");
    await cell(0, 8).fill("125");
    await click("Save");
    await click("View monthly sales");
    await monthlyCheck("monthly", 625, 2);
    for (const [date, value] of [
      ["2026-11-12", "15.25"],
      ["2026-11-13", "20.5"],
    ]) {
      step = "historical expense " + date;
      await click("Daily Expenses");
      await input("Report date", date);
      await postedCount(0);
      await input("Category 3", "Synthetic category");
      if (date === "2026-11-13") {
        const material = page.getByLabel("Subcategory 3", { exact: true });
        assert.equal(await material.count(), 0);
        await input("Category 3", "Raw Material");
        assert.equal(await material.locator("option").count(), 26);
        await material.selectOption("Urea");
        await input("Category 3", "Packaging");
        assert.equal(await material.count(), 0);
        await input("Category 3", "Raw Materials");
        assert.equal(await material.inputValue(), "");
        await material.selectOption("Wheat Straw (Bhusha)");
      }
      await input("Purpose 3", "November entry");
      if (date === "2026-11-12")
        await input("Name / Firm Name 3", "One-off test firm");
      await amount.fill(value);
      assert.equal(await page.getByLabel("Request approval").count(), 0);
      if (date === "2026-11-12") {
        await click("Show details");
        await page
          .getByLabel("Classification 3", { exact: true })
          .selectOption("Other Expense");
        await click("Template");
      }
      await click("Save");
      await postedCount(1);
      await verifyDailyFiles("Expenses", date, Number(value));
      await click("Show details");
      if (date === "2026-11-13")
        assert.equal(
          await page.getByLabel("Subcategory 3", { exact: true }).inputValue(),
          "Wheat Straw (Bhusha)",
        );
      assert.equal(
        await page.getByLabel("Classification 3", { exact: true }).inputValue(),
        date === "2026-11-12" ? "Other Expense" : "Operating",
      );
      await click("Template");
      await click("View monthly expenses");
    }
    await monthlyCheck("monthlyExpenses", 35.75, 2, true);
    step = "edit saved expense by date";
    await click("12-11-2026");
    await postedCount(1);
    assert.equal(
      await page.getByLabel("Name / Firm Name 3", { exact: true }).inputValue(),
      "One-off test firm",
    );
    await input("Category 3", "");
    await click("Save");
    assert.equal((await take("Saved PDF")).subarray(0, 4).toString(), "%PDF");
    assert.equal((await take("Saved Excel")).subarray(0, 2).toString(), "PK");
    await input("Category 3", "Synthetic category");
    await amount.fill("19.25");
    await click("Save");
    await click("View monthly expenses");
    await monthlyCheck("monthlyExpenses", 39.75, 2);
    await click("12-11-2026");
    await click("Show details");
    assert.equal(
      await page.getByLabel("Classification 3", { exact: true }).inputValue(),
      "Other Expense",
    );
    console.log(
      "Simple expense save, default treatment and retained override verified.",
    );
    await click("Template");
    await click("Dashboard");
    const kpi = async (title, value) =>
      page
        .locator(".kpi")
        .filter({ hasText: title })
        .filter({ hasText: value })
        .first()
        .waitFor({ timeout: 8000 });
    await kpi("Total Sales", "625");
    await kpi("Total Expenses", "39.75");
    step = "register-specific historical dates";
    await page.reload();
    await page.getByLabel("Months with entries").selectOption("2026-11");
    await click("Monthly Sales");
    await page.getByLabel("Months with entries").selectOption("2026-11");
    await click("Daily Sales");
    await postedCount(1);
    assert.equal(
      await page.getByLabel("Report date").inputValue(),
      "2026-11-11",
    );
    await removeFirst();
    await click("View monthly sales");
    await monthlyCheck("monthly", 500, 1);
    await click("Monthly Expenses");
    await click("13-11-2026");
    await page
      .getByLabel("Subcategory 3", { exact: true })
      .waitFor({ timeout: 10000 });
    assert.equal(
      await page.getByLabel("Subcategory 3", { exact: true }).inputValue(),
      "Wheat Straw (Bhusha)",
    );
    console.log(
      "Raw material dropdown, category change, saved details and reload verified.",
    );
    await removeFirst();
    await click("View monthly expenses");
    await monthlyCheck("monthlyExpenses", 19.25, 1);
    await click("Dashboard");
    await kpi("Total Sales", "500");
    await kpi("Total Expenses", "19.25");
    await click("Monthly Expenses");
    await click("12-11-2026");
    await removeFirst();
    console.log(
      "Backdated multi-day sales and expenses, classification, monthly PDF and XLSX, edits, deletion and dashboard synchronization verified.",
    );
    await click("Daily Sales");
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
  } catch (e) {
    throw new Error(
      "Browser check failed at " +
        step +
        " " +
        e.name +
        " " +
        (e.stack.match(/erp-browser[.]cjs:\d+/)?.[0] || ""),
    );
  } finally {
    await browser.close();
  }
};
