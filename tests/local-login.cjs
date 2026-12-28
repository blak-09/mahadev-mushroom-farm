// Called only after the worker verifies the fresh loopback cluster and data directory.
const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const http = require("node:http");
const { adminTarget, applyAdmin } = require("../scripts/admin-policy.ts");

module.exports = async function checkLogin(db) {
  const target = adminTarget(process.env.DATABASE_URL);
  assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
  assert.equal(process.env.FARM_LOCAL, "1");
  assert.equal(await db.user.count(), 0);
  const origin = "http://127.0.0.1:3000";
  const limited = process.env.FARM_TEST_LIMITED === "1";
  const name = "synthetic-admin";
  const password = randomBytes(24).toString("hex");
  const staff = { name: "Synthetic Staff", pass: randomBytes(24).toString("hex"), role: "Accountant" };
  if (limited) {
    const url = new URL(process.env.DATABASE_URL);
    url.username = "farm_app";
    url.password = randomBytes(32).toString("hex");
    await db.$transaction(tx => require("../scripts/farm-provision.cjs").newFarm(
      tx, [{ name, pass: password, role: "Administrator" }, staff], url.password, "postgres",
    ));
    process.env.DATABASE_URL = url.href;
    console.log(
      "Temporary restricted role and audited admin created together.",
    );
  }
  Object.assign(process.env, {
    AUTH_URL: origin,
    AUTH_SECRET: randomBytes(32).toString("hex"),
    NEXT_TELEMETRY_DISABLED: "1",
    NODE_ENV: "production",
  });
  const app = require("next")({
    dev: false,
    hostname: "127.0.0.1",
    port: 3000,
  });
  const server = http.createServer(app.getRequestHandler());
  const cookies = new Map();
  async function request(path, body) {
    const response = await fetch(origin + path, {
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
      headers: {
        origin,
        cookie: [...cookies.values()].join("; "),
        ...(body instanceof URLSearchParams
          ? { "X-Auth-Return-Redirect": "1" }
          : body
            ? { "content-type": "application/json" }
            : {}),
      },
      method: body ? "POST" : "GET",
      body,
    });
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(";")[0];
      const key = pair.split("=")[0];
      if (pair === key + "=" || /max-age=0/i.test(line)) cookies.delete(key);
      else cookies.set(key, pair);
    }
    return response;
  }
  async function auth(action, values = {}) {
    const { csrfToken } = await (await request("/api/auth/csrf")).json();
    assert.ok(csrfToken);
    return request(
      "/api/auth/" + action,
      new URLSearchParams({
        csrfToken,
        callbackUrl: origin,
        ...values,
      }),
    );
  }
  try {
    await app.prepare();
    await new Promise((resolve, reject) =>
      server.once("error", reject).listen(3000, "127.0.0.1", resolve),
    );
    const home = async () => (await request("/")).text();
    const records = () => request("/api/farm");
    if (!limited)
      assert.ok((await home()).includes("Farm access is unavailable"));
    assert.equal((await records()).status, 401);
    const bootstrap = () =>
      db.$transaction((tx) =>
        applyAdmin(tx, "bootstrap", name, password, target, "local-test"),
      );
    if (!limited) await bootstrap();
    await assert.rejects(bootstrap);
    assert.equal(await db.user.count(), limited ? 2 : 1);
    assert.equal(await db.auditLog.count(), limited ? 2 : 1);
    assert.ok((await home()).includes("Welcome back"));
    await auth("callback/credentials", { name, password: password + "x" });
    assert.equal((await records()).status, 401);
    console.log(
      "First admin audited, duplicate blocked, sign-in form rendered, anonymous and wrong password denied.",
    );
    await auth("callback/credentials", { name: name.toUpperCase(), password });
    const r = await records();
    assert.equal(r.status, 200);
    const payload = await r.json();
    assert.equal(payload.user.role, "Administrator");
    assert.ok(!JSON.stringify(payload).includes('"hash":'));
    assert.ok((await home()).includes("Opening farm records"));
    const id = randomUUID();
    const body = JSON.stringify({
      action: "save",
      k: "rooms",
      revision: payload.revision,
      rows: [
        {
          id,
          name: "Synthetic Room",
          capacity: "10",
          status: "Available",
          notes: "",
        },
      ],
    });
    assert.equal((await request("/api/farm", body)).status, 200);
    assert.equal((await (await records()).json()).data.rooms[0].id, id);
    assert.equal(await db.room.count({ where: { id } }), 1);
    const readState=async()=> (await records()).json();
    const postFarm=async body=>request("/api/farm",JSON.stringify({...body,revision:(await readState()).revision}));
    const config={...payload.config,expenseType:"Synthetic type",payer:"Synthetic payer",category:"Synthetic category"};
    assert.equal((await postFarm({action:"settings",value:config})).status,200);
    const expense={id:randomUUID(),date:"2027-01-05",category:config.category,payer:config.payer,expenseType:config.expenseType,treatment:"Operating",qty:"1",rate:"12.35",sourceRow:"Synthetic!7"};
    assert.equal((await postFarm({action:"save",k:"expenses",rows:[expense]})).status,200);
    const saved=(await readState()).data.expenses.find(r=>r.id===expense.id);
    assert.equal(saved.payer,expense.payer);
    assert.equal(saved.expenseType,expense.expenseType);
    const exportFile=await postFarm({action:"excel",k:"expenses",expenseMonth:"2027-01",filter:{from:"2027-01-01",to:"2027-01-31"}});
    assert.equal(exportFile.status,200);
    const book=new (require("exceljs").Workbook)();
    await book.xlsx.load(await exportFile.arrayBuffer());
    assert.equal(book.worksheets[0].getCell("C509").result,12.35);
    assert.equal(book.worksheets[0].getCell("I7").text,expense.payer);
    const bad=[{...expense,id:randomUUID(),description:"Unique"},{...expense,id:randomUUID()}];
    assert.equal((await postFarm({action:"import",k:"expenses",rows:bad})).status,400);
    assert.equal((await readState()).data.expenses.length,1);
    console.log("Settings, expense metadata, monthly XLSX and duplicate batch rollback verified.");
    if(process.env.FARM_GRID_TEST==="1")await require("./erp-browser.cjs")(origin,name,password);
    await auth("signout");
    assert.equal((await records()).status, 401);
    assert.equal((await request("/api/farm", body)).status, 401);
    assert.ok((await home()).includes("Welcome back"));
    console.log(
      "Admin session 200, workspace rendered, room saved and read, signed-out GET and POST 401.",
    );
    if (limited) {
      await auth("callback/credentials", { name: staff.name.toUpperCase(), password: staff.pass });
      const state = await (await records()).json();
      assert.equal(state.user.role, "Accountant");
      assert.equal((await request("/api/farm", JSON.stringify({ action: "user", revision: state.revision }))).status, 403);
      const update = JSON.parse(body);
      update.revision = state.revision;
      update.rows[0].notes = "synthetic edit";
      assert.equal((await request("/api/farm", JSON.stringify(update))).status, 200);
      assert.equal((await (await records()).json()).data.rooms[0].notes, "synthetic edit");
      await auth("signout");
      assert.equal((await records()).status, 401);
      console.log("Staff login and edit OK, user management 403, logout 401.");
    }
  } finally {
    cookies.clear();
    server.closeAllConnections();
    server.close();
    await app.close();
  }
};
