import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

import { ACTIVE_FTO_REPORT, WEBLINKS } from "../../config/config.js";
import { getExcelDir } from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";

const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;
const targetDistrictName = ACTIVE_FTO_REPORT.DISTRICT_NAME;
const targetStateName = ACTIVE_FTO_REPORT.STATE_NAME;

async function selectBlockSafely(page, blockNameSelect, blockOpt) {
  await blockNameSelect.scrollIntoViewIfNeeded().catch(() => {});
  await blockNameSelect.waitFor({ state: "visible", timeout: 15000 });

  try {
    await blockNameSelect.selectOption(
      { value: blockOpt.value },
      { timeout: 15000 },
    );
  } catch (err) {
    logger.warn(
      `selectOption timed out for block [${blockOpt.label}] (${blockOpt.value}), falling back to DOM change event: ${err.message}`,
    );

    await blockNameSelect.evaluate((select, val) => {
      select.value = val;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }, blockOpt.value);
  }
}

test("[SEMISKILLED] Prepare panchayats JSON across blocks", async ({
  page,
}) => {
  test.setTimeout(300000);
  logger.info(
    `Preparing panchayats for all blocks in district: [${targetDistrictName}], financial year: [${targetFinancialYear}]`,
  );

  await page.goto(WEBLINKS.OLD_MNREGA_MIS_PAGE, {
    waitUntil: "domcontentloaded",
  });

  const modalBody = page.locator(".modal-body").first();
  await modalBody.waitFor({ state: "visible", timeout: 30000 });

  const puzzleLabel = modalBody.locator('[id$="lblStopSpam"]').first();
  await puzzleLabel.waitFor({ state: "visible", timeout: 15000 });
  await expect(puzzleLabel).not.toHaveText(/^\s*$/, { timeout: 15000 });

  const puzzleText = (await puzzleLabel.innerText()).trim();
  logger.info(`Captcha puzzle text: [${puzzleText}]`);

  const answer = solveMathPuzzle(puzzleText);
  logger.info(`Computed captcha answer: [${answer}]`);

  const answerInput = modalBody
    .locator('input[id$="txtCaptcha"], input[name$="txtCaptcha"]')
    .first();
  await answerInput.fill(String(answer));

  const verifyButton = modalBody
    .getByRole("button", { name: /verify code/i })
    .or(modalBody.locator('input[type="submit"][value="Verify Code"]'))
    .first();
  await verifyButton.click();

  await modalBody.waitFor({ state: "hidden", timeout: 15000 });

  await expect(page.locator("span", { hasText: "Financial Year" })).toBeVisible(
    {
      timeout: 120000,
    },
  );

  // 1. Financial Year dropdown
  const finYearSelect = page.locator('select[id$="ddlfinyr"]').first();
  await finYearSelect.waitFor({ state: "visible", timeout: 30000 });
  await finYearSelect.selectOption({ label: targetFinancialYear });
  await page
    .waitForLoadState("networkidle", { timeout: 15000 })
    .catch(() => {});

  // 2. State Name dropdown
  const stateSelect = page.locator('select[id$="ddl_States"]').first();
  await stateSelect.waitFor({ state: "visible", timeout: 30000 });
  await expect(stateSelect.locator("option")).not.toHaveCount(1, {
    timeout: 30000,
  });

  await stateSelect.selectOption({ label: targetStateName });
  await page
    .waitForLoadState("networkidle", { timeout: 15000 })
    .catch(() => {});

  const dynamicReportLink = page.locator("a", {
    hasText: "Dynamic Report on Skilled/Semi Skilled Worker Account Detail",
  });
  await dynamicReportLink.click();

  await expect(
    page.locator("span").filter({
      hasText: "R1.2.5 Dynamic Report On Skilled/Semi Skilled Workers",
    }),
  ).toBeVisible({
    timeout: 120000,
  });

  // District dropdown
  const districtSelect = page.locator('select[id$="ddl_dist"]').first();
  await districtSelect.waitFor({ state: "visible", timeout: 30000 });
  await districtSelect.selectOption({ label: targetDistrictName });
  await page
    .waitForLoadState("networkidle", { timeout: 15000 })
    .catch(() => {});

  // Block dropdown
  const blockNameSelect = page.locator('select[id$="ddl_blk"]').first();
  await blockNameSelect.waitFor({ state: "visible", timeout: 30000 });
  await expect(blockNameSelect.locator("option")).not.toHaveCount(1, {
    timeout: 30000,
  });

  const blocksToProcess = await blockNameSelect
    .locator("option")
    .evaluateAll((opts) =>
      opts
        .map((opt) => ({
          value: (opt.value || "").trim(),
          label: (opt.textContent || "").replace(/\s+/g, " ").trim(),
        }))
        .filter(
          (item) =>
            item.value !== "" &&
            !/^-{2,}\s*select\s*-{2,}$/i.test(item.label) &&
            !/^all$/i.test(item.label),
        ),
    );

  if (blocksToProcess.length === 0) {
    throw new Error("No block options found in ddl_blk");
  }

  logger.info(
    `Found ${blocksToProcess.length} block options in [${targetDistrictName}]`,
  );

  const panchayatNameSelect = page.locator('select[id$="ddl_pan"]').first();
  const panchayatPacket = [];

  for (const blockOpt of blocksToProcess) {
    const previousPanchayatCount = await panchayatNameSelect
      .locator("option")
      .count();

    const previousFirstPanchayat =
      previousPanchayatCount > 1
        ? (
            (await panchayatNameSelect
              .locator("option")
              .nth(1)
              .textContent()) || ""
          ).trim()
        : "";

    logger.info(`Selecting block [${blockOpt.label}] (${blockOpt.value})...`);
    await selectBlockSafely(page, blockNameSelect, blockOpt);

    await page.waitForTimeout(800);
    await page
      .waitForLoadState("domcontentloaded", { timeout: 15000 })
      .catch(() => {});

    await panchayatNameSelect.waitFor({ state: "visible", timeout: 30000 });
    await expect(panchayatNameSelect.locator("option")).not.toHaveCount(1, {
      timeout: 30000,
    });

    if (previousFirstPanchayat) {
      await page
        .waitForFunction(
          ({ sel, prevText }) => {
            const ddl = document.querySelector(sel);
            if (!ddl || ddl.options.length <= 1) return false;
            const secondText = (ddl.options[1]?.textContent || "").trim();
            return secondText !== "" && secondText !== prevText;
          },
          { sel: 'select[id$="ddl_pan"]', prevText: previousFirstPanchayat },
          { timeout: 15000 },
        )
        .catch(() => {});
    }

    const panchayatOptions = await panchayatNameSelect
      .locator("option")
      .evaluateAll((opts) =>
        opts
          .map((opt) => ({
            value: (opt.value || "").trim(),
            label: (opt.textContent || "").replace(/\s+/g, " ").trim(),
          }))
          .filter(
            (item) =>
              item.value !== "" &&
              !/^-{2,}\s*select\s*-{2,}$/i.test(item.label) &&
              !/^all$/i.test(item.label),
          ),
      );

    const panchayatsList = panchayatOptions.map(({ value, label }) => ({
      panchayatCode: value,
      panchayatName: label,
    }));

    panchayatPacket.push({
      stateName: targetStateName,
      districtName: targetDistrictName,
      blockName: blockOpt.label,
      blockCode: blockOpt.value,
      panchayats: panchayatsList,
    });

    logger.info(
      `Prepared ${panchayatsList.length} panchayats for block [${blockOpt.label}] (${blockOpt.value})`,
    );
  }

  const safeDistrictName = (targetDistrictName || "all_blocks")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_");
  const jsonOutputDir = path.join(getExcelDir(), "panchayats");
  fs.mkdirSync(jsonOutputDir, { recursive: true });
  const panchayatJsonPath = path.join(
    jsonOutputDir,
    `${safeDistrictName}_panchayats.json`,
  );

  fs.writeFileSync(
    panchayatJsonPath,
    JSON.stringify(panchayatPacket, null, 2),
    "utf-8",
  );
  logger.info(
    `Exported panchayats for ${panchayatPacket.length} block(s) to: [${panchayatJsonPath}]`,
  );
});

function solveMathPuzzle(rawText) {
  const beforeEquals = rawText.split("=")[0];
  const normalized = beforeEquals
    .replace(/[×xX*]/g, "*")
    .replace(/[÷/]/g, "/")
    .replace(/[−–—]/g, "-");

  const match = normalized.match(
    /(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)/,
  );
  if (!match) {
    throw new Error(`Could not find math expression in: "${rawText}"`);
  }

  const left = Number(match[1]);
  const operator = match[2];
  const right = Number(match[3]);

  switch (operator) {
    case "+":
      return left + right;
    case "-":
      return left - right;
    case "*":
      return left * right;
    case "/":
      if (right === 0) {
        throw new Error(`Division by zero in puzzle: "${rawText}"`);
      }
      return Number.isInteger(left / right)
        ? left / right
        : Number((left / right).toFixed(2));
    default:
      throw new Error(`Unsupported operator "${operator}" in "${rawText}"`);
  }
}
