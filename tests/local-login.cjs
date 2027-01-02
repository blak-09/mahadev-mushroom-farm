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
    const alternate={...expense,id:randomUUID(),rate:"19.75",sourceRow:"Synthetic!8"};
    const saveExpenses=rows=>postFarm({action:"save",k:"expenses",rows});
    assert.equal((await saveExpenses([alternate])).status,200);
    assert.equal((await saveExpenses([{...expense,rate:alternate.rate},{...alternate,rate:expense.rate}])).status,200);
    assert.equal((await saveExpenses([expense])).status,400);
    const swapped=(await readState()).data.expenses;
    assert.equal(swapped.length,2);
    assert.equal(+swapped.find(r=>r.id===expense.id).amount,19.75);
    assert.equal((await saveExpenses([expense,alternate])).status,200);
    assert.equal((await postFarm({action:"delete",k:"expenses",id:alternate.id})).status,200);
    console.log("Two expense amounts exchanged together, duplicate rejected and original IDs verified.");
    assert.equal((await postFarm({action:"save",k:"suppliers",rows:[{id:randomUUID(),name:"Fixture vendor",supplierCategory:"Test category"}]})).status,200);
    if(process.env.FARM_GRID_TEST==="1")await require("./erp-browser.cjs")(origin,name,password);
    const date="2027-01-31",item="Fixture product",batch="Fixture batch",stage="First",party="Synthetic buyer";
    const saveRow=async(k,row,expected=200,decision)=>{
      const res=await postFarm({action:"save",k,rows:[row],decision});
      assert.equal(res.status,expected,k+" "+(decision||"save")+" expected "+expected+" got "+res.status);
    };
    await saveRow("customers",{id:randomUUID(),name:party,email:"test@example.invalid",customerType:"Retail"});assert.equal((await readState()).data.customers.find(r=>r.name===party).email,"test@example.invalid");
    await saveRow("batches",{id:randomUUID(),name:batch,room:"Synthetic Room",item,date,stage,status:"Ready for Harvest",bags:"20"});
    await saveRow("harvest",{id:randomUUID(),batch,item,date,stage,gross:"50",waste:"0",grade:"Fresh",quality:"A",unitCost:"4",expiry:"2027-02-03"});
    const sale={id:randomUUID(),batch,item,date,stage,party,qty:"50",rate:"160",discount:"100",status:"Partially Paid",initial:"5000",method:"Cash"};
    await saveRow("sales",sale);
    const ret={id:randomUUID(),date:"2027-02-01",returnOf:sale.id,qty:"10",notes:"Synthetic return"};
    await saveRow("sales",ret);
    const credits=(await readState()).data.sales;
    assert.equal(credits.find(x=>x.id===ret.id).amount,"-1580");
    assert.equal(credits.find(x=>x.id===sale.id).discount,"100");
    await saveRow("sales",{...sale,rate:"999"},400);
    await saveRow("sales",{...ret,id:randomUUID(),qty:"41"},400);
    const invoice=await postFarm({action:"pdf",k:"sales",invoice:sale.id});
    assert.equal(invoice.status,200);
    assert.equal(Buffer.from(await invoice.arrayBuffer()).subarray(0,4).toString(),"%PDF");
    assert.equal((await readState()).data.suppliers[0].supplierCategory,"Test category");
    const allocation={id:randomUUID(),date:ret.date,invoice:sale.id,method:"Cash",reference:"test-receipt",amount:"320"};
    await saveRow("payments",allocation);
    await saveRow("payments",{...allocation,id:randomUUID(),amount:"1001",reference:"test-over"},400);
    const aging=await postFarm({action:"excel",k:"receivables",filter:{from:ret.date,to:ret.date}});
    assert.equal(aging.status,200);
    const ledger=new (require("exceljs").Workbook)();
    await ledger.xlsx.load(await aging.arrayBuffer());
    assert.equal(Number(ledger.worksheets[0].getCell("H3").value),1000);
    console.log("Outstanding balance after partial receipt verified. Overpayment blocked.");
    const pending={...expense,id:randomUUID(),date,repeat:"Monthly",approval:"Pending"};
    await saveRow("expenses",pending);
    await saveRow("expenses",{...pending,rate:"999"},200,"Approved");
    const reviewed=(await readState()).data.expenses.find(r=>r.id===pending.id);
    assert.equal(reviewed.approval,"Approved");assert.equal(reviewed.rate,"12.35");
    await saveRow("expenses",{...pending,rate:"999"},400);
    await saveRow("expenses",{...pending,id:randomUUID(),repeatOf:pending.id,repeat:"",date:"2027-02-28"});
    console.log("PostgreSQL sales discount, linked stock return, credit protection, invoice PDF, approved expense and recurring draft passed.");
    const purchase={id:randomUUID(),date,description:"Material",vendor:"Fixture vendor",qty:"10",rate:"10",tax:"5",discount:"5",bill:"A1",unit:"bag"};
    const another={...purchase,id:randomUUID(),bill:"A2"};
    for(const entry of [purchase,another])assert.equal((await postFarm({action:"purchase",entry})).status,200,"purchase");
    assert.equal((await postFarm({action:"delete",k:"stock",id:purchase.id})).status,400);
    assert.equal((await postFarm({action:"purchase",entry:{...purchase,id:randomUUID()}})).status,400);
    const transfer={id:randomUUID(),side:"Out",date,method:"Cash",amount:"150",reference:"PV1",counterparty:purchase.vendor,account:"Till"};
    const allocations=[{invoice:purchase.id,amount:"50"},{invoice:another.id,amount:"50"}];
    assert.equal((await postFarm({action:"settle",entry:transfer,allocations:[...allocations,{invoice:randomUUID(),amount:"10"}]})).status,400);
    assert.equal((await postFarm({action:"settle",entry:transfer,allocations})).status,200,"split");
    assert.equal((await postFarm({action:"settle",entry:{advance:transfer.id,date},allocations:[allocations[0]]})).status,200,"advance");
    const credit={id:randomUUID(),returnOf:purchase.id,date:"2027-02-01",qty:"2",bill:"CR1",notes:"Return",method:"Cash",reference:"REF1"};
    assert.equal((await postFarm({action:"purchase",entry:credit})).status,200,"supplier credit");
    const state2=(await readState()).data;
    assert.equal(state2.expenses.find(r=>r.id===credit.id).initial,"-20");
    assert.equal(state2.stock.find(r=>r.id===credit.id).movement,"Used");
    assert.equal(state2.payments.filter(r=>r.settlementId===transfer.id).length,3);
    assert.equal(state2.accounts.find(r=>r.id===transfer.id).account,"Till");
    console.log("Purchase, stock lock, split payment, advance, return and linked refund verified.");
    const journals=async()=>{const res=await request("/api/farm?ledger&revision="+(await readState()).revision);assert.equal(res.status,200);return (await res.json()).journals};
    const loss={id:randomUUID(),date:"2027-02-02",item,batch,unit:"kg",movement:"Wastage",qty:"2",reason:"Spoilage",department:"Packing"};
    await saveRow("stock",loss);
    await saveRow("stock",{...loss,id:randomUUID(),qty:"9"},400);
    const counted={id:randomUUID(),date:loss.date,key:JSON.stringify([batch,item,"kg"]),counted:"7",notes:"Physical recount"};
    assert.equal((await postFarm({action:"countStock",entry:counted})).status,200);
    assert.equal((await postFarm({action:"countStock",entry:{...counted,id:randomUUID()}})).status,400);
    assert.equal((await postFarm({action:"delete",k:"stock",id:counted.id})).status,400);
    const savedOps=(await readState()).data;
    assert.equal(savedOps.stock.find(x=>x.id===counted.id).counted,"7");
    assert.equal(savedOps.stock.find(x=>x.id===loss.id).department,"Packing");
    assert.equal(savedOps.batches.find(x=>x.name===batch).bags,"20");
    assert.equal(savedOps.harvest.find(x=>x.batch===batch).quality,"A");
    const entries=await journals();
    for(const [key,amount] of [["sales:"+sale.id,"200.00"],["sales:"+ret.id,"40.00"],["stock:"+loss.id,"8.00"],["stock:"+counted.id,"4.00"]])assert.equal(entries.find(j=>j.source==="cost:"+key).lines[0].debit,amount);
    console.log("Batch and harvest details, original-cost return, loss, negative stock denial, physical count and cost journals verified.");
    for(const key of ["sales:"+sale.id,"sales:"+ret.id,"expenses:"+credit.id,"accounts:"+transfer.id])assert.equal(entries.filter(j=>j.source===key).length,1);
    for(const j of entries)assert.equal(j.lines.reduce((v,l)=>v+Math.round(+l.debit*100)-Math.round(+l.credit*100),0),0);
    const entry={reference:"TEST-JV",date,narration:"Opening",lines:[{code:"1000",debit:"1.01",credit:"0"},{code:"3000",credit:"1.01",debit:"0"}]};
    assert.equal((await postFarm({action:"journal",entry})).status,200);
    assert.equal((await postFarm({action:"journal",entry})).status,400);
    const number=(await journals()).at(-1).number;
    const reversal={action:"reverse",entry:{date,number,reason:"Test reversal"}};
    assert.equal((await postFarm(reversal)).status,200);
    assert.equal((await postFarm(reversal)).status,400);
    assert.equal((await journals()).at(-1).reverses,number);
    assert.equal((await postFarm({action:"reconcile",date,confirm:true})).status,200);
    assert.equal((await journals()).length,entries.length+2);
    console.log("Balanced PostgreSQL journals, duplicate denial, reversal and no-op reconciliation verified.");
    const closed="2001-03-31", protectedRow={...expense,id:randomUUID(),date:closed,bill:"EARLY"};
    await saveRow("expenses",protectedRow);
    const period=through=>postFarm({action:"period",entry:{month:1,through,reason:"Synthetic period test"}});
    assert.equal((await period(closed)).status,200);
    const frozen=await readState();
    assert.deepEqual(frozen.period,{month:1,through:closed});
    for(const body of [
      {action:"save",k:"expenses",rows:[{...protectedRow,date:"2001-04-01"}]},
      {action:"delete",k:"expenses",id:protectedRow.id},
      {action:"import",k:"expenses",rows:[{...protectedRow,id:randomUUID(),bill:"EARLY2",rate:"8"}]},
      {action:"journal",entry:{...entry,reference:"LOCKED",date:closed}}
    ]){
      const denied=await postFarm(body);
      assert.equal(denied.status,400);
      assert.match(await denied.text(),/Period locked/);
    }
    assert.equal((await readState()).revision,frozen.revision);
    assert.equal((await period("")).status,200);
    assert.equal((await postFarm({action:"delete",k:"expenses",id:protectedRow.id})).status,200);
    console.log("PostgreSQL period lock denied redating, deletion, import and manual posting. Reopening verified.");
    const roles=["Sales Staff","Production Manager","Owner"];
    for(const role of roles)
      assert.equal((await postFarm({action:"user",role,name:"Synthetic "+role,password})).status,200);
    const activity=await (await request("/api/farm?activity&search=user")).json();
    assert.ok(activity.rows.some(r=>r.target==="Synthetic Sales Staff"));
    assert.ok(!JSON.stringify(activity).includes(password));
    assert.equal((await request("/api/farm?activity&archives")).status,200);
    await auth("signout");
    assert.equal((await request("/api/farm?ledger&revision=0")).status,401);
    assert.equal((await records()).status, 401);
    assert.equal((await request("/api/farm", body)).status, 401);
    assert.ok((await home()).includes("Welcome back"));
    console.log(
      "Admin session 200, workspace rendered, room saved and read, signed-out GET and POST 401.",
    );
    for(const role of roles){
      await auth("callback/credentials",{name:"Synthetic "+role,password});
      const scoped=await readState();
      assert.equal(scoped.user.profile,role);
      if(role==="Owner")assert.ok(scoped.users.some(u=>u.role==="Production Manager"));
      else{
        if(process.env.FARM_GRID_TEST==="1")await require("./erp-browser.cjs")(origin,"Synthetic "+role,password,role);
        assert.ok(!scoped.data&&!scoped.entries.expenses&&!scoped.management&&!scoped.logs);
        for(const path of ["?activity","?backup","?page=history","?ledger","?audit&id=1"])
          assert.equal((await request("/api/farm"+path)).status,403);
        const k=role==="Sales Staff"?"customers":"rooms";
        const row={id:randomUUID(),name:"Synthetic "+role,...(k==="rooms"?{status:"Available"}:{})};
        assert.equal((await postFarm({action:"save",k,rows:[row]})).status,200);
        assert.equal((await postFarm({action:"save",k,rows:[row]})).status,403);
        assert.equal((await postFarm({action:"save",k:"expenses",rows:[row]})).status,403);
      }
      await auth("signout");
    }
    console.log("Scoped staff saves, restricted data denial, owner access and login audit verified.");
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
