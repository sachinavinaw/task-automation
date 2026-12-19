import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

import { ACTIVE_FTO_REPORT, WEBLINKS } from "../../config/config.js";
import { getJSONDir } from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;
const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;
const targetDistrictName = ACTIVE_FTO_REPORT.DISTRICT_NAME;

test("[MATERIAL] Download Financial Release Report for block", async ({
  page,
  context,
}) => {
  test.setTimeout(180000); // 3 minutes
  logger.info(
    `[Material] Executing test [Download Financial Release Report] for block: [${targetBlockName}] and financial year: [${targetFinancialYear}]`,
  );

  // Open Bihar state page
  await page.goto(WEBLINKS.OLD_MNREGA_DISTRICT_PAGE, {
    waitUntil: "domcontentloaded",
  });

  // Wait for home page
  await expect(
    page.locator("h3", { hasText: "State At a Glance" }),
  ).toBeVisible({
    timeout: 120000,
  });

  // Open district page
  await page
    .getByRole("link", {
      name: targetDistrictName,
    })
    .click();

  // Wait for district page
  await expect(
    page.locator("th").filter({
      hasText: "DPC :PASHCHIM CHAMPARAN",
    }),
  ).toBeVisible({
    timeout: 120000,
  });

  // Change financial year
  await page.locator("#fin_year").selectOption(targetFinancialYear);

  // Give ASP.NET postback time to start
  await page.waitForTimeout(5000);

  // Wait for district header to appear again after refresh
  await expect(
    page.locator("th").filter({
      hasText: "DPC :PASHCHIM CHAMPARAN",
    }),
  ).toBeVisible({
    timeout: 120000,
  });

  // Wait for any link containing blockName text
  const blockNameLink = page.locator("a").filter({
    hasText: targetBlockName,
  });

  await expect(blockNameLink.first()).toBeVisible({
    timeout: 120000,
  });

  // Click blockName
  await blockNameLink.first().click();

  // Wait for next page
  await page.waitForLoadState("domcontentloaded");

  // Check for Financial Statement link
  const financialStatementLink = page.getByRole("link", {
    name: "Financial Statement",
    exact: true,
  });

  await expect(financialStatementLink).toBeVisible({
    timeout: 120000,
  });
  await financialStatementLink.click();

  const escapeRegExp = (str) =>
    String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const fyHeadingRegex = new RegExp(
    `Financial Performance Under (?:M?GN?REGA|NREGA) during the Financial Year\\s+${escapeRegExp(targetFinancialYear)}`,
    "i",
  );

  // Wait for the next page to load with the dynamic financial year text
  await expect(page.getByText(fyHeadingRegex).first()).toBeVisible({
    timeout: 120000,
  });

  // Locate the table that contains "Cumulative Expenditure"
  const cumulativeTable = page
    .locator("table")
    .filter({
      hasText: "Cumulative Expenditure",
    })
    .last();

  await expect(cumulativeTable).toBeVisible({
    timeout: 120000,
  });

  const baseUrl = page.url();

  const mlDetails = await cumulativeTable.evaluate((table, currentUrl) => {
    const rows = Array.from(table.querySelectorAll("tr"));

    // Locate the column-number row to reliably find "On Material" and "Tax" column indices
    let onMaterialColIndex = -1;
    let taxColIndex = -1;
    let colNumberRowIndex = -1;

    rows.forEach((row, rowIdx) => {
      const cells = Array.from(row.querySelectorAll("th, td")).map((c) =>
        (c.textContent || "").replace(/\s+/g, " ").trim(),
      );
      const idx12 = cells.findIndex((t) => t === "12");
      const idx13 = cells.findIndex((t) => t === "13");
      if (idx12 !== -1 && idx13 !== -1) {
        onMaterialColIndex = idx12;
        taxColIndex = idx13;
        colNumberRowIndex = rowIdx;
      }
    });

    if (onMaterialColIndex === -1) onMaterialColIndex = 11;
    if (taxColIndex === -1) taxColIndex = 12;

    let startIndex =
      colNumberRowIndex !== -1
        ? colNumberRowIndex + 1
        : rows.findIndex((row) => {
            const cells = Array.from(row.querySelectorAll("th, td")).map((c) =>
              (c.textContent || "").trim(),
            );
            return cells[0] === "1" && cells[1] !== "2";
          });

    if (startIndex === -1) startIndex = 5;

    const results = [];

    for (const row of rows.slice(startIndex)) {
      const cells = Array.from(row.querySelectorAll("td"));
      if (cells.length <= Math.max(onMaterialColIndex, taxColIndex)) continue;

      const sNoText = (cells[0]?.textContent || "").trim();
      const panchayatName = (cells[1]?.textContent || "").trim();

      // Stop once we hit summary rows ("Total", "Block level Line Deptt.", "PO", "Grand Total")
      if (!/^\d+$/.test(sNoText) || !panchayatName) {
        break;
      }

      const onMaterialCell = cells[onMaterialColIndex];
      const taxCell = cells[taxColIndex];

      const anchor = onMaterialCell?.querySelector("a");
      const rawHref = anchor?.getAttribute("href")?.trim() || "";
      let link = "";
      if (rawHref) {
        try {
          link = new URL(rawHref, currentUrl).toString();
        } catch {
          link = rawHref;
        }
      }

      const onMaterial = (
        anchor?.textContent ||
        onMaterialCell?.textContent ||
        ""
      ).trim();

      const tax = (
        taxCell?.querySelector("a")?.textContent ||
        taxCell?.textContent ||
        ""
      ).trim();

      results.push({
        sNo: Number(sNoText),
        panchayatName,
        link,
        onMaterial,
        tax,
      });
    }

    return results;
  }, baseUrl);

  logger.debug(`Found ${mlDetails.length} Panchayat records`);

  const panchayatSummary = [];

  // Reuse a single tab for Panchayat pages instead of creating/destroying a new tab each time
  let panchayatPage = await context.newPage();

  try {
    for (const panchayat of mlDetails) {
      if (!panchayat.link) {
        logger.warn(
          `Skipping Panchayat [${panchayat.panchayatName}] as it has no link`,
        );
        continue;
      }

      if (panchayatPage.isClosed()) {
        panchayatPage = await context.newPage();
      }

      try {
        await panchayatPage.goto(panchayat.link, {
          waitUntil: "domcontentloaded",
          timeout: 60000,
        });

        const tableLocator = panchayatPage.locator("table").filter({
          hasText: "Gram Panchayat Level Works",
        });

        await expect(tableLocator).toBeVisible({
          timeout: 60000,
        });

        const currentPageUrl = panchayatPage.url();

        const tableData = await tableLocator.evaluate((table, pageUrl) => {
          const resolveUrl = (rawHref) => {
            const trimmed = (rawHref || "").trim();
            if (!trimmed) return null;
            try {
              return new URL(trimmed, pageUrl).toString();
            } catch {
              return trimmed;
            }
          };

          return Array.from(table.querySelectorAll("tr")).map((row) => {
            const cells = Array.from(row.querySelectorAll("th, td"));
            return cells.map((cell) => {
              const text = (cell.textContent || "").replace(/\s+/g, " ").trim();
              const anchors = Array.from(cell.querySelectorAll("a[href]"));
              const links = anchors
                .map((a) => resolveUrl(a.getAttribute("href")))
                .filter(Boolean);

              return {
                text,
                link: links[0] || null,
              };
            });
          });
        }, currentPageUrl);

        // Data rows start at index 3 and end before the last 2 summary rows (Total & Grand Total)
        const expenditureRows = tableData.slice(3, -2);

        const expenditureDetails = expenditureRows
          .filter((row) => Array.isArray(row) && row.length >= 5)
          .map((row) => {
            const [
              _descriptionCell,
              billNoCell,
              billDateCell,
              paymentDateCell,
              amountCell,
            ] = row;

            const resolvedAmountCell = row.length > 5 ? row.at(-1) : amountCell;

            return {
              billNo: billNoCell?.text || "",
              link: billNoCell?.link || null,
              workCode: "",
              voucherNo: "",
              billDate: billDateCell?.text || "",
              paymentDate: paymentDateCell?.text || "",
              amount: resolvedAmountCell?.text || "",
              taxes: "",
              totalCashPayment: "",
            };
          });

        const totalRow = tableData.at(-2) || [];
        const grandTotalRow = tableData.at(-1) || [];

        const total = totalRow.at(-1)?.text || "";
        const grandTotal = grandTotalRow.at(-1)?.text || "";

        panchayatSummary.push({
          ...panchayat,
          expenditures: {
            expenditureDetails,
            total,
            grandTotal,
          },
        });
      } catch (err) {
        logger.warn(
          `Failed to load Panchayat [${panchayat.panchayatName}] (${panchayat.link}): ${err.message}`,
        );
      }
    }
  } finally {
    await panchayatPage.close().catch(() => {});
  }

  const jsonDir = getJSONDir();
  fs.mkdirSync(jsonDir, {
    recursive: true,
  });

  const jsonFile = path.join(
    jsonDir,
    "MaterialList_financial_Release_Data.json",
  );
  const chunkSize = 10;

  const saveProgress = () => {
    fs.writeFileSync(jsonFile, JSON.stringify(panchayatSummary, null, 2));
  };

  // Reuse a single tab across bill links instead of calling context.newPage() every iteration
  let billPage = await context.newPage();

  const ensureBillPage = async () => {
    if (!billPage || billPage.isClosed()) {
      billPage = await context.newPage();
    }
    return billPage;
  };

  try {
    for (const summary of panchayatSummary) {
      const details = summary.expenditures?.expenditureDetails || [];

      for (let i = 0; i < details.length; i += chunkSize) {
        const chunk = details.slice(i, i + chunkSize);
        const chunkNumber = Math.floor(i / chunkSize) + 1;

        logger.debug(
          `Processing chunk ${chunkNumber} (${i + 1}-${Math.min(i + chunkSize, details.length)} of ${details.length}) for Panchayat [${summary.panchayatName}]`,
        );

        for (const item of chunk) {
          if (!item.link) {
            continue;
          }

          try {
            const activeBillPage = await ensureBillPage();

            await activeBillPage.goto(item.link, {
              waitUntil: "domcontentloaded",
              timeout: 45000,
            });

            const billMeta = await activeBillPage.evaluate(() => {
              const bodyText = (document.body?.innerText || "")
                .replace(/\u00a0/g, " ")
                .replace(/[ \t]+/g, " ");

              const workCodeMatch = bodyText.match(
                /Work\s*Code\s*:?\s*([A-Za-z0-9/_-]+)/i,
              );
              const voucherNoMatch = bodyText.match(
                /Material\s*List\s*No\.?\s*:?\s*([A-Za-z0-9/_-]+)/i,
              );

              return {
                workCode: workCodeMatch ? workCodeMatch[1].trim() : "",
                voucherNo: voucherNoMatch ? voucherNoMatch[1].trim() : "",
              };
            });

            // Target the innermost table (no nested child tables) containing "Total Cash payment (In Rupees)"
            const billTable = activeBillPage
              .locator("table:not(:has(table))")
              .filter({ hasText: "Total Cash payment (In Rupees)" })
              .last();

            await expect(billTable).toBeVisible({ timeout: 45000 });

            const { taxes, totalCashPayment } = await billTable.evaluate(
              (table) => {
                const nonEmptyRows = Array.from(table.querySelectorAll("tr"))
                  .map((tr) =>
                    Array.from(tr.querySelectorAll("th, td"))
                      .map((cell) =>
                        (cell.textContent || "").replace(/\s+/g, " ").trim(),
                      )
                      .filter(Boolean),
                  )
                  .filter((cells) => cells.length > 0);

                const totalCashIdx = nonEmptyRows.findIndex((cells) =>
                  cells.some((c) => /total cash payment/i.test(c)),
                );

                const totalCashRow =
                  (totalCashIdx !== -1 ? nonEmptyRows[totalCashIdx] : null) ||
                  nonEmptyRows.at(-1) ||
                  [];

                // Taxes "Total (In Rupees)" is the last occurrence before "Total Cash payment (In Rupees)"
                const searchRows =
                  totalCashIdx > 0
                    ? nonEmptyRows.slice(0, totalCashIdx)
                    : nonEmptyRows;

                const taxesRow =
                  [...searchRows]
                    .reverse()
                    .find((cells) =>
                      cells.some((c) => /^total\s*\(in rupees\)$/i.test(c)),
                    ) ||
                  (totalCashIdx > 0 ? nonEmptyRows[totalCashIdx - 1] : null) ||
                  [];

                return {
                  taxes: taxesRow.at(-1) || "",
                  totalCashPayment: totalCashRow.at(-1) || "",
                };
              },
            );

            item.workCode = billMeta.workCode;
            item.voucherNo = billMeta.voucherNo;
            item.taxes = taxes;
            item.totalCashPayment = totalCashPayment;
          } catch (err) {
            logger.warn(
              `Failed to load bill link for billNo [${item.billNo}] (${item.link}): ${err.message}`,
            );
            item.billPageError = err.message;

            // Reset tab if the page became unresponsive or closed
            await billPage?.close().catch(() => {});
            billPage = null;
          }
        }

        // Save progress to disk after each chunk of 10 records
        saveProgress();
      }
    }
  } finally {
    await billPage?.close().catch(() => {});
  }

  saveProgress();
  logger.info(`Saved financial release summary to [${jsonFile}]`);
});
