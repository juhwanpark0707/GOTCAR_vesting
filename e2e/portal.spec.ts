import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const fixture = JSON.parse(
  readFileSync(
    new URL("../artifacts/verification/bsc-read-fixture.json", import.meta.url),
    "utf8",
  ),
);
import { encodeAbiParameters, encodeFunctionData, parseAbi } from "viem";
const vestedSelector = encodeFunctionData({
  abi: parseAbi([
    "function vestedAmount(address,uint64) view returns(uint256)",
  ]),
  functionName: "vestedAmount",
  args: ["0x368f4FB7884Bd182E45970eE1b8Becb9E53fd975", 0n],
}).slice(0, 10);
test.beforeEach(async ({ page }) => {
  if (process.env.RUN_LIVE_UI === "1") return;
  await page.route("**/api/allocations?**", route=>route.fulfill({json:{allocations:[]}}));
  await page.route('**/api/sponsor', route => route.fulfill({ json: {
    enabled: true, sponsorAddress: '0x3D1380CC11D218a5e3916439b797b3C0D5B58ECe',
  } }));
  await page.route("https://bsc-dataseed.bnbchain.org/**", async (route) => {
    const body = route.request().postDataJSON();
    const respond = (req: { id: number; method: string; params: any[] }) => {
      let result: unknown;
      if (req.method === "eth_chainId") result = "0x38";
      else if (req.method === "eth_getBlockByNumber") result = fixture.block;
      else if (req.method === "eth_getCode")
        result = (fixture.code as Record<string, string>)[
          req.params[0].toLowerCase()
        ];
      else if (req.method === "eth_call") {
        const call = req.params[0];
        result =
          (fixture.calls as Record<string, string>)[
            call.to.toLowerCase() + ":" + call.data.toLowerCase()
          ] ||
          (call.data.startsWith(vestedSelector)
            ? encodeAbiParameters(
                [{ type: "uint256" }],
                [3000000n * 10n ** 18n],
              )
            : "0x");
      } else if (req.method === "eth_estimateGas") result = "0x186a0";
      else if (req.method === "eth_gasPrice") result = "0x5f5e100";
      else throw Error("Unexpected RPC " + req.method);
      return { jsonrpc: "2.0", id: req.id, result };
    };
    await route.fulfill({
      json: Array.isArray(body) ? body.map(respond) : respond(body),
    });
  });
});
async function injectWallet(
  page: import("@playwright/test").Page,
  account = "0xFFD3155A284e2AAd3A86D45E84A9d7e5d9e4fEC5",
  chain = "0x38",
) {
  await page.addInitScript(
    ({ account, chain }) => {
      if (!localStorage.getItem('gotcar-language-v2')) localStorage.setItem('gotcar-language-v2','ko');
      const events: Record<string, ((value: unknown) => void)[]> = {};
      let currentChain = chain;
      // A fresh wallet has not authorized this origin. Returning an account
      // before permission races wagmi's reconnect against the connect dialog.
      let authorized = localStorage.getItem('gotcar-test-wallet-authorized') === 'true';
      Object.defineProperty(window, "ethereum", {
        value: {
          isMetaMask: true,
          on: (event: string, cb: (value: unknown) => void) =>
            (events[event] ||= []).push(cb),
          removeListener: (event: string, cb: (value: unknown) => void) => {
            events[event] = (events[event] || []).filter((fn) => fn !== cb);
          },
          request: async ({ method }: { method: string }) => {
            if (method === "eth_requestAccounts") {
              authorized = true; localStorage.setItem('gotcar-test-wallet-authorized', 'true'); return [account];
            }
            if (method === "eth_accounts") return authorized ? [account] : [];
            if (method === "eth_chainId") return currentChain;
            if (method === "wallet_requestPermissions") {
              authorized = true; localStorage.setItem('gotcar-test-wallet-authorized', 'true'); return [{ parentCapability: "eth_accounts" }];
            }
            if (method === "wallet_switchEthereumChain") {
              currentChain = "0x38";
              events.chainChanged?.forEach((cb) => cb(currentChain));
              return null;
            }
            if (method === "eth_sendTransaction")
              throw new Error("UNEXPECTED TRANSACTION");
            return null;
          },
        },
      });
    },
    { account, chain },
  );
}
async function connectWallet(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "지갑 연결", exact: true }).click();
  await page.getByRole("button", { name: "MetaMask / Browser wallet" }).click();
}
test("English default, Korean preference persists, keyboard dialog", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole('heading', {name:'Claim your GOTCAR'})).toBeVisible();
  await expect(page.getByRole('img', {name:'GOTCAR logo'})).toBeVisible();
  await page.getByRole('combobox', {name:'Language / 언어'}).selectOption('ko');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang','ko');
  await page.getByRole('combobox', {name:'Language / 언어'}).selectOption('en');
  await expect(
    page.getByRole("heading", { name: "Claim your GOTCAR" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page
    .getByRole("button", { name: "Connect wallet", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(errors).toEqual([]);
});
test('focused claim panel precedes bilingual instructions on desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 1000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'How to claim GOTCAR', exact: true })).toBeVisible();
  await expect(page.locator('.guide-steps li')).toHaveCount(3);
  await expect(page.locator('.guide-warning')).toContainText('does not request token spending approvals (Approve/Permit)');
  await expect(page.locator('.guide-fee')).toContainText('No BNB needed');
  const portal = await page.locator('.portal').boundingBox();
  const guide = await page.locator('.claim-guide').boundingBox();
  expect(guide!.y).toBeGreaterThan(portal!.y + portal!.height);
  expect(Math.abs(guide!.x - portal!.x)).toBeLessThan(2);
  await expect(page.locator('body')).not.toContainText('A small BNB network gas fee is required');
  await page.getByRole('combobox', {name:'Language / 언어'}).selectOption('ko');
  await expect(page.getByRole('heading', { name: 'GOTCAR 수령 안내', exact: true })).toBeVisible();
  await expect(page.locator('.guide-warning')).toContainText('토큰 승인(Approve·Permit)은 요청하지 않습니다');
  await page.setViewportSize({ width: 390, height: 844 });
  const mobilePortal = await page.locator('.portal').boundingBox();
  const mobileGuide = await page.locator('.claim-guide').boundingBox();
  expect(mobileGuide!.y).toBeGreaterThan(mobilePortal!.y + mobilePortal!.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('all five languages translate claims and persist without changing Singapore time', async ({page}) => {
  await injectWallet(page);
  await page.goto('/');
  await connectWallet(page);
  for (const [lang, claim, schedule, warning] of [
    ['en','Claim GOTCAR','View claim schedule','MetaMask security notices'],
    ['zh-TW','領取 GOTCAR','查看領取時間','MetaMask 安全提示'],
    ['zh-CN','领取 GOTCAR','查看领取时间','MetaMask 安全提示'],
    ['ko','GOTCAR 수령하기','수령 일정 확인','메타마스크 보안 안내'],
    ['ja','GOTCARを受け取る','受取スケジュールを確認','MetaMaskのセキュリティ通知'],
  ]) {
    await page.getByRole('combobox', {name:'Language / 언어'}).selectOption(lang);
    await expect(page.locator('html')).toHaveAttribute('lang',lang);
    await expect(page.getByRole('button',{name:claim,exact:true})).toBeEnabled();
    await expect(page.locator('.schedule summary')).toHaveText(schedule);
    await expect(page.locator('.guide-warning h3')).toHaveText(warning);
    await expect(page.locator('#timezone')).toHaveValue('Asia/Singapore');
    await expect(page.locator('.dates')).toContainText(/GMT\+8/);
    await page.reload();
    await expect(page.getByRole('combobox',{name:'Language / 언어'})).toHaveValue(lang);
  }
});

test("registered wallet sees reviewed on-chain allocation and blocks unknown contracts", async ({
  page,
}) => {
  await injectWallet(page);
  await page.goto("/");
  await connectWallet(page);
  await expect(page.locator(".big-number")).toHaveText("3,000,000");
  await expect(
    page.getByText("락업 해제 (클리프 종료)", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "GOTCAR 수령하기" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "컨트랙트 직접 조회" }).click();
  await page
    .getByLabel("베스팅 컨트랙트 주소")
    .fill("0x1111111111111111111111111111111111111111");
  await page.getByRole("button", { name: "조회", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(
    "공식 등록 및 검증이 완료된 컨트랙트만 조회할 수 있습니다.",
  );
  await page.getByRole("button", { name: "연결 해제", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "지갑 연결", exact: true }),
  ).toBeVisible();
});
test("unregistered wallet sees a localized empty state", async ({ page }) => {
  await injectWallet(page, "0x1111111111111111111111111111111111111111");
  await page.goto("/");
  await connectWallet(page);
  await expect(
    page.getByText("등록된 베스팅이 없습니다.", { exact: true }),
  ).toBeVisible();
  await page.getByRole('combobox', {name:'Language / 언어'}).selectOption('en');
  await expect(
    page.getByText("No vesting allocation found.", { exact: true }),
  ).toBeVisible();
});
test("wrong network blocks claims and allows switching", async ({ page }) => {
  await injectWallet(page, undefined, "0x1");
  await page.goto("/");
  await connectWallet(page);
  await expect(page.getByText("BNB Smart Chain에 연결해주세요.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "GOTCAR 수령하기" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "BNB Smart Chain으로 전환" }).click();
  await expect(
    page.getByText("BNB Smart Chain에 연결해주세요."),
  ).not.toBeVisible();
});
test("mobile layout has no horizontal overflow, all five languages", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await injectWallet(page);
  await page.goto("/");
  await connectWallet(page);
  for (const lang of ["en", "zh-TW", "zh-CN", "ko", "ja"]) {
    await page.getByRole('combobox', {name:'Language / 언어'}).selectOption(lang);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  await page.screenshot({ path: "artifacts/mobile.png", fullPage: true });
});
test("desktop preview", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto("/");
  await page.screenshot({ path: "artifacts/desktop.png", fullPage: true });
});
test("time zone choice persists and future query displays contract-derived amount", async ({
  page,
}) => {
  await injectWallet(page);
  await page.goto("/");
  await connectWallet(page);
  await expect(page.getByLabel("표시 시간대", {exact:true})).toHaveValue("Asia/Singapore");
  await page
    .getByLabel("표시 시간대", { exact: true })
    .selectOption("America/New_York");
  await page.reload();
  await expect(page.getByLabel("표시 시간대", { exact: true })).toHaveValue(
    "America/New_York",
  );
  await page.getByText("수령 일정 확인", { exact: true }).click();
  await expect(
    page.getByLabel("조회할 날짜·시각 · America/New_York"),
  ).toBeEnabled();
  await page
    .getByLabel("조회할 날짜·시각 · America/New_York")
    .fill("2090-11-28T19:00");
  await expect(
    page.getByRole("button", { name: "해당 시각 수량 조회" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "해당 시각 수량 조회" }).click();
  await expect(page.getByRole("status")).toContainText("3000000 GOTCAR");
  await page.getByRole('combobox', {name:'Language / 언어'}).selectOption('en');
  await expect(page.getByLabel("Time zone", { exact: true })).toHaveValue(
    "America/New_York",
  );
});

test("claim prepares a free review without signing", async ({
  page,
}) => {
  await injectWallet(page);
  await page.goto("/");
  await connectWallet(page);
  await expect(
    page.getByRole("button", { name: "GOTCAR 수령하기" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "GOTCAR 수령하기" }).click();
  await expect(page.getByRole("dialog")).toContainText("수령 내용 확인");
  await expect(page.getByRole("dialog")).toContainText("3,000,000 GOTCAR");
  await expect(page.getByRole("dialog")).toContainText("GOTCAR 부담 · 별도 수수료 없음");
  await page.getByRole("button", { name: "취소", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
});
test("RPC failure clears current amounts and blocks claims", async ({
  page,
}) => {
  await page.route("https://bsc-dataseed.bnbchain.org/**", (route) =>
    route.abort(),
  );
  await injectWallet(page);
  await page.goto("/");
  await connectWallet(page);
  await expect(page.getByRole("alert")).toContainText(
    "네트워크 조회에 실패했습니다.",
  );
  await expect(page.locator(".big-number")).toHaveText("—");
  await expect(
    page.getByRole("button", { name: "GOTCAR 수령하기" }),
  ).toBeDisabled();
});

test("live dashboard read-only", async ({ page }) => {
  test.skip(process.env.RUN_LIVE_UI !== "1");
  await injectWallet(page);
  await page.goto("/");
  await connectWallet(page);
  await expect(page.locator(".big-number")).toHaveText("3,000,000", {
    timeout: 45000,
  });
  await expect(
    page.getByRole("button", { name: "GOTCAR 수령하기" }),
  ).toBeEnabled();
  await page.screenshot({
    path: "artifacts/live-connected.png",
    fullPage: true,
  });
});


test('administrator stays locked until an address is configured', async ({page})=>{
 await page.route('**/api/admin',route=>route.fulfill({json:{ready:false,authenticated:false}}));
 await page.goto('/admin');
 await expect(page.getByRole('heading',{name:'관리자 지갑 등록 대기'})).toBeVisible();
 await expect(page.getByRole('button',{name:'지급 일정 검토'})).toHaveCount(0);
 await page.evaluate(()=>localStorage.setItem('administrator','true'));
 await page.reload();
 await expect(page.getByRole('heading',{name:'관리자 지갑 등록 대기'})).toBeVisible();
});

test('authenticated administrator previews schedules without signing or moving tokens',async({page})=>{
 const {runtimeCode}=await import('../src/admin/contract');
 const administrator='0xFFD3155A284e2AAd3A86D45E84A9d7e5d9e4fEC5';
 const factory='0x1234567890123456789012345678901234567890';
 const token='0x368f4FB7884Bd182E45970eE1b8Becb9E53fd975';
 await injectWallet(page);
 await page.route('**/api/admin**',route=>{
  if(route.request().method()!=='GET')throw Error('NO ADMIN TRANSACTIONS IN UI TEST');
  return route.fulfill({json:{ready:true,authenticated:true,address:administrator,expires:Date.now()+1800000,factory:{address:factory,transaction:'0x'+'1'.repeat(64)}}});
 });
 await page.route('https://bsc-dataseed.bnbchain.org/**',async route=>{
  const request=route.request().postDataJSON();
  const respond=(r:any)=>{let result;
   if(r.method==='eth_chainId')result='0x38';
   else if(r.method==='eth_getBalance')result='0xde0b6b3a7640000';
   else if(r.method==='eth_getCode')result=r.params[0].toLowerCase()===factory?runtimeCode('factory',{admin:administrator,token}):fixture.code[token.toLowerCase()];
   else if(r.method==='eth_call')result=encodeAbiParameters([{type:'uint256'}],[1000000n*10n**18n]);
   else if(r.method==='eth_estimateGas')result='0x4c4b40';
   else if(r.method==='eth_gasPrice')result='0x5f5e100';
   else if(r.method==='eth_getBlockByNumber')result=fixture.block;
   else throw Error('Unexpected admin RPC '+r.method);
   return {jsonrpc:'2.0',id:r.id,result};
  };await route.fulfill({json:Array.isArray(request)?request.map(respond):respond(request)});
 });
 await page.goto('/admin');
 await page.getByRole('button',{name:'MetaMask / 브라우저 지갑',exact:true}).click();
 await expect(page.getByRole('heading',{name:'지급 대상과 일정'})).toBeVisible();
 await page.getByLabel('지급 방식',{exact:true}).selectOption('after-lock');
 await page.getByLabel('락업 해제',{exact:true}).fill('2090-01-01T09:00:00');
 await page.getByLabel('베스팅 종료',{exact:true}).fill('2091-01-01T09:00:00');
 await page.getByLabel('수령 지갑 주소',{exact:true}).fill('0x1111111111111111111111111111111111111111');
 await page.getByLabel('수량 (GOTCAR)',{exact:true}).fill('1000');
 await expect(page.getByText('1000000',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'지급 일정 검토',exact:true}).click();
 await expect(page.getByRole('heading',{name:'실행 전 최종 확인'})).toBeVisible();
 await expect(page.getByText('0 GOTCAR 해제',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'지갑에서 승인하고 지급 등록'})).toBeDisabled();
 await page.screenshot({path:'artifacts/admin-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'artifacts/admin-mobile.png',fullPage:true});
 await page.evaluate(({administrator})=>{
  const rows=[{recipient:'0x1111111111111111111111111111111111111111',amount:'1000',name:'',note:''}];
  const schedule={mode:'lock',zone:'Asia/Singapore',start:'2090-01-01T09:00:00',unlock:'2090-01-01T09:00:00',end:'2091-01-01T09:00:00'};
  const jobs=[{id:'0x'+'a'.repeat(64),state:'unknown',rows,entries:[{beneficiary:rows[0].recipient,amount:'1000000000000000000000',start:'3786944400',duration:'0',cliff:'0',mode:0}]}];
  localStorage.setItem('gotcar:admin:draft:v1:'+administrator.toLowerCase(),JSON.stringify({rows,schedule,jobs}));
 },{administrator});
 await page.reload();
 await expect(page.getByText(/전송 상태 미확인 · 거래 번호로 복구 필요/)).toBeVisible();
 await page.getByLabel('저장된 수령 주소·수량·일정과 지갑 거래 내역을 확인했습니다.',{exact:true}).check();
 await expect(page.getByRole('button',{name:'남은 처리 이어가기',exact:true})).toBeDisabled();

});
