import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

import { ACTIVE_FTO_REPORT, WEBLINKS } from "../../config/config.js";
import { getJSONDir, getMasterDataDir } from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;
const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;
const targetDistrictName = ACTIVE_FTO_REPORT.DISTRICT_NAME;
const targetStateName = ACTIVE_FTO_REPORT.STATE_NAME;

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

test("[SEMISKILLED] Download workers details", async ({ page }) => {
  test.setTimeout(180000);
  logger.info(
    `[SEMISKILLED] Executing test [Download Workers Details] for block: [${targetBlockName}] and financial year: [${targetFinancialYear}]`,
  );

  await page.goto(WEBLINKS.OLD_MNREGA_MIS_PAGE, {
    waitUntil: "domcontentloaded",
  });

  const modalBody = page.locator(".modal-body").first();
  await modalBody.waitFor({ state: "visible", timeout: 30000 });

  const puzzleLabel = modalBody.locator('[id$="lblStopSpam"]').first();
  await puzzleLabel.waitFor({ state: "visible", timeout: 15000 });

  // Wait until the label has non-empty text (helps if ASP.NET populates/refreshes it)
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

  // Select by visible label (e.g. "2026-2027") if value differs from text
  await finYearSelect.selectOption({ label: targetFinancialYear });

  // Wait briefly if changing Financial Year triggers a postback/reload of State Name
  await page
    .waitForLoadState("networkidle", { timeout: 15000 })
    .catch(() => {});

  // 2. State Name dropdown
  const stateSelect = page.locator('select[id$="ddl_States"]').first();
  await stateSelect.waitFor({ state: "visible", timeout: 30000 });

  // Wait until state options are populated beyond "--Select--"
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

  // District dropdown
  const districtSelect = page.locator('select[id$="ddl_dist"]').first();
  await districtSelect.waitFor({ state: "visible", timeout: 30000 });

  // Select by visible label (e.g. "WEST CHAMPARAN") if value differs from text
  await districtSelect.selectOption({ label: targetDistrictName });

  // Wait briefly if changing District triggers a postback/reload
  await page
    .waitForLoadState("networkidle", { timeout: 15000 })
    .catch(() => {});

  // Block dropdown
  const blockNameSelect = page.locator('select[id$="ddl_blk"]').first();
  await blockNameSelect.waitFor({ state: "visible", timeout: 30000 });

  // Select by visible label (e.g. "CHANPATIA") if value differs from text
  await blockNameSelect.selectOption({ label: targetBlockName });

  // Read the selected option's value as blockCode
  const blockCode = await blockNameSelect.evaluate((select) => {
    const selectedOption = select.selectedOptions?.[0];
    return (selectedOption?.value || select.value || "").trim();
  });

  // Wait briefly if changing Block triggers a postback/reload
  await page
    .waitForLoadState("networkidle", { timeout: 15000 })
    .catch(() => {});

  // Panchayat dropdown
  const panchayatNameSelect = page.locator('select[id$="ddl_pan"]').first();
  await panchayatNameSelect.waitFor({ state: "visible", timeout: 30000 });
  await expect(panchayatNameSelect.locator("option")).not.toHaveCount(1, {
    timeout: 30000,
  });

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

  // Map { [value]: label } for enrichment
  const panchayatMap = Object.fromEntries(
    panchayatOptions.map(({ value, label }) => [value, label]),
  );

  // Array of { panchayatCode, panchayatName } objects for JSON export
  const panchayatsList = panchayatOptions.map(({ value, label }) => ({
    panchayatCode: value,
    panchayatName: label,
  }));

  const panchayatPacket = [
    {
      blockName: targetBlockName,
      blockCode,
      panchayats: panchayatsList,
    },
  ];

  const safeBlockName = targetBlockName.trim().replace(/[\\/:*?"<>|]/g, "_");
  const jsonOutputDir = path.join(getJSONDir(), "panchayats");
  fs.mkdirSync(jsonOutputDir, { recursive: true });
  const panchayatJsonPath = path.join(
    jsonOutputDir,
    `${safeBlockName}_panchayats.json`,
  );

  fs.writeFileSync(
    panchayatJsonPath,
    JSON.stringify(panchayatPacket, null, 2),
    "utf-8",
  );
  logger.info(
    `Exported ${panchayatOptions.length} panchayat options for block [${targetBlockName}] (${blockCode}) to: [${panchayatJsonPath}]`,
  );

  const submitButton = page
    .getByRole("button", { name: /submit/i })
    .or(page.locator('input[type="submit"][value="submit"]'))
    .first();

  await submitButton.click();

  // Wait for dynamic report page
  await expect(
    page.locator("span").filter({
      hasText: "MGNREGA Worker Details",
    }),
  ).toBeVisible({
    timeout: 120000,
  });

  await expect(
    page.locator("a").filter({
      hasText: "Download In Excel",
    }),
  ).toBeVisible({
    timeout: 120000,
  });

  // Locate the worker details table by matching header columns ("Registration No." and "Worker Name")
  const reportTable = page
    .locator("table")
    .filter({
      has: page.locator("td, th", { hasText: /Registration\s*No\./i }),
    })
    .filter({ has: page.locator("td, th", { hasText: /Worker\s*Name/i }) })
    .last();

  await reportTable.waitFor({ state: "visible", timeout: 60000 });

  // Extract all rows and cells inside tbody in one browser pass (fast for large blocks)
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
    `Extracted ${tableRows.length} rows from MGNREGA Worker Details table.`,
  );

  // Locate the "Panchayat Code" column index from the header row
  const headerRow = tableRows[0] || [];
  const panchayatCodeColIndex = headerRow.findIndex((cell) =>
    /Panchayat\s*Code/i.test(cell),
  );

  // Check if row 1 is a column-number index row (e.g., ["1", "2", "3", ...])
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

    // Insert "Panchayat Name" immediately after "Panchayat Code"
    updatedRow.splice(panchayatCodeColIndex + 1, 0, insertedValue);

    // Re-sequence the column numbers in row 1 if an index row exists
    if (rowIndex === 1 && hasIndexRow) {
      return updatedRow.map((_, idx) => String(idx + 1));
    }

    return updatedRow;
  });

  // Convert enriched rows into camelCase JSON objects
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

  const firstRow = workersData[0] || {};
  const details = workersData.map(
    ({
      stateCode: _removedStateCode,
      districtCode: _removedDistrictCode,
      blockCode: _removedBlockCode,
      ...rest
    }) => rest,
  );

  const workersPayload = {
    stateCode: firstRow.stateCode || "",
    districtCode: firstRow.districtCode || "",
    blockCode: firstRow.blockCode || blockCode || "",
    blockName: targetBlockName,
    details,
  };

  // Save to <targetBlockName>_workers_details.json
  const outputDir = path.join(getMasterDataDir(), "workers");
  fs.mkdirSync(outputDir, { recursive: true });

  const outputFilePath = path.join(
    outputDir,
    `${safeBlockName}_workers_details.json`,
  );

  fs.writeFileSync(
    outputFilePath,
    JSON.stringify(workersPayload, null, 2),
    "utf-8",
  );
  logger.info(
    `Saved ${details.length} worker records to JSON file: [${outputFilePath}]`,
  );

  await page.pause();
});
