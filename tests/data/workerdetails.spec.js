import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

import { ACTIVE_FTO_REPORT, WEBLINKS } from "../../config/config.js";
import { getMasterDataDir } from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";

const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;
const targetDistrictName = ACTIVE_FTO_REPORT.DISTRICT_NAME;
const targetStateName = ACTIVE_FTO_REPORT.STATE_NAME;

function sanitizeFileSegment(rawValue) {
  return String(rawValue || "")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_");
}

function toCamelCaseKey(rawHeader, fallbackIndex) {
  const cleaned = String(rawHeader || "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[:/\\-]+/g, " ")
    .replace(/[^a-zA-Z0-9\s]+/g, " ")
    .trim()
    .toLowerCase();

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return `column${fallbackIndex + 1}`;
  }

  return words
    .map((word, idx) =>
      idx === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join("");
}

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

async function getFilteredSelectOptions(selectLocator) {
  return selectLocator.locator("option").evaluateAll((opts) =>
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
}

function buildBlockPayload(
  blockLabel,
  fallbackBlockCode = "",
  workersData = [],
) {
  const firstRow = workersData[0] || {};
  const details = workersData.map(
    ({
      blockCode: _removedBlockCode,
      stateCode: _removedStateCode,
      districtCode: _removedDistrictCode,
      ...rest
    }) => rest,
  );

  return {
    stateCode: firstRow.stateCode || "",
    districtCode: firstRow.districtCode || "",
    blockCode: firstRow.blockCode || fallbackBlockCode || "",
    blockName: blockLabel,
    details,
  };
}

test("[SEMISKILLED] Download workers details", async ({ page }) => {
  test.setTimeout(600000);
  logger.info(
    `[SEMISKILLED] Executing test [Download Workers Details] across all blocks for district: [${targetDistrictName}] and financial year: [${targetFinancialYear}]`,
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

  // Wait for dynamic report page
  await expect(
    page.locator("span").filter({
      hasText: "R1.2.5 Dynamic Report On Skilled/Semi Skilled Workers",
    }),
  ).toBeVisible({
    timeout: 120000,
  });

  const filterPageUrl = page.url();

  // Initial District selection to read all available Block options
  const initialDistrictSelect = page.locator('select[id$="ddl_dist"]').first();
  await initialDistrictSelect.waitFor({ state: "visible", timeout: 30000 });
  await initialDistrictSelect.selectOption({ label: targetDistrictName });
  await page
    .waitForLoadState("networkidle", { timeout: 15000 })
    .catch(() => {});

  const initialBlockSelect = page.locator('select[id$="ddl_blk"]').first();
  await initialBlockSelect.waitFor({ state: "visible", timeout: 30000 });
  await expect(initialBlockSelect.locator("option")).not.toHaveCount(1, {
    timeout: 30000,
  });

  const blockOptions = await getFilteredSelectOptions(initialBlockSelect);
  logger.info(
    `Found ${blockOptions.length} blocks for district [${targetDistrictName}].`,
  );

  const safeDistrictName = sanitizeFileSegment(targetDistrictName);
  const outputDir = path.join(getMasterDataDir(), "workers");
  fs.mkdirSync(outputDir, { recursive: true });

  for (let i = 0; i < blockOptions.length; i++) {
    const block = blockOptions[i];
    const safeBlockName = sanitizeFileSegment(block.label);
    const outputFilePath = path.join(
      outputDir,
      `${safeBlockName}_workers_details.json`,
    );

    logger.info(
      `Processing block [${i + 1}/${blockOptions.length}]: [${block.label}] (${block.value})`,
    );

    let blockPayload;

    try {
      if (i > 0) {
        await page.goto(filterPageUrl, { waitUntil: "domcontentloaded" });
        await expect(
          page.locator("span").filter({
            hasText: "R1.2.5 Dynamic Report On Skilled/Semi Skilled Workers",
          }),
        ).toBeVisible({
          timeout: 120000,
        });
      }

      const districtSelect = page.locator('select[id$="ddl_dist"]').first();
      await districtSelect.waitFor({ state: "visible", timeout: 30000 });
      await districtSelect.selectOption({ label: targetDistrictName });
      await page
        .waitForLoadState("networkidle", { timeout: 15000 })
        .catch(() => {});

      const blockSelect = page.locator('select[id$="ddl_blk"]').first();
      await blockSelect.waitFor({ state: "visible", timeout: 30000 });
      await expect(blockSelect.locator("option")).not.toHaveCount(1, {
        timeout: 30000,
      });

      await blockSelect.selectOption({ value: block.value });
      await page
        .waitForLoadState("networkidle", { timeout: 15000 })
        .catch(() => {});

      const panchayatNameSelect = page.locator('select[id$="ddl_pan"]').first();
      await panchayatNameSelect.waitFor({ state: "visible", timeout: 30000 });
      await expect(panchayatNameSelect.locator("option")).not.toHaveCount(1, {
        timeout: 30000,
      });

      const panchayatOptions =
        await getFilteredSelectOptions(panchayatNameSelect);
      const panchayatMap = Object.fromEntries(
        panchayatOptions.map(({ value, label }) => [value, label]),
      );

      const submitButton = page
        .getByRole("button", { name: /submit/i })
        .or(page.locator('input[type="submit"][value="submit"]'))
        .first();
      await submitButton.click();

      await expect(
        page.locator("span").filter({ hasText: "MGNREGA Worker Details" }),
      ).toBeVisible({
        timeout: 120000,
      });

      await expect(
        page.locator("a").filter({ hasText: "Download In Excel" }),
      ).toBeVisible({
        timeout: 120000,
      });

      const reportTable = page
        .locator("table")
        .filter({
          has: page.locator("td, th", { hasText: /Registration\s*No\./i }),
        })
        .filter({ has: page.locator("td, th", { hasText: /Worker\s*Name/i }) })
        .last();

      await reportTable.waitFor({ state: "visible", timeout: 60000 });

      const tableRows = await reportTable
        .locator("tbody > tr")
        .evaluateAll((trs) =>
          trs
            .map((tr) =>
              Array.from(tr.querySelectorAll("th, td")).map((cell) =>
                cell.innerText.replace(/\s+/g, " ").trim(),
              ),
            )
            .filter((row) => row.some((cell) => cell !== "")),
        );

      logger.info(
        `Extracted ${tableRows.length} rows for block [${block.label}].`,
      );

      const headerRow = tableRows[0] || [];
      const panchayatCodeColIndex = headerRow.findIndex((cell) =>
        /Panchayat\s*Code/i.test(cell),
      );

      const hasIndexRow =
        tableRows.length > 1 &&
        tableRows[1].every((cell) => /^\d+$/.test(cell.trim()));

      const enrichedRows = tableRows.map((rowValues, rowIndex) => {
        if (panchayatCodeColIndex === -1) {
          return rowValues;
        }

        const updatedRow = [...rowValues];
        let insertedValue = "";

        if (rowIndex === 0) {
          insertedValue = "Panchayat Name";
        } else if (rowIndex === 1 && hasIndexRow) {
          insertedValue = "";
        } else {
          const panchayatCode = (rowValues[panchayatCodeColIndex] || "").trim();
          insertedValue = panchayatMap[panchayatCode] || "";
        }

        updatedRow.splice(panchayatCodeColIndex + 1, 0, insertedValue);

        if (rowIndex === 1 && hasIndexRow) {
          return updatedRow.map((_, idx) => String(idx + 1));
        }

        return updatedRow;
      });

      const headers = enrichedRows[0] || [];
      const camelCaseKeys = headers.map((header, idx) =>
        toCamelCaseKey(header, idx),
      );
      const dataStartIndex = hasIndexRow ? 2 : 1;

      const workersData = enrichedRows
        .slice(dataStartIndex)
        .map((rowValues) =>
          Object.fromEntries(
            camelCaseKeys.map((key, idx) => [key, rowValues[idx] ?? ""]),
          ),
        );

      blockPayload = buildBlockPayload(block.label, block.value, workersData);
    } catch (err) {
      logger.error(
        `Failed processing block [${block.label}] (${block.value}): ${err.message}`,
      );
      blockPayload = buildBlockPayload(block.label, block.value, []);
    }

    fs.writeFileSync(
      outputFilePath,
      JSON.stringify(blockPayload, null, 2),
      "utf-8",
    );
    logger.info(
      `Saved ${blockPayload.details.length} worker records for block [${block.label}] to: [${outputFilePath}]`,
    );
  }
});
