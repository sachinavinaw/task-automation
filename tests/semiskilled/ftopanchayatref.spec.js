import { test } from "@playwright/test";
import fs from "fs";
import path from "path";
import { ACTIVE_FTO_REPORT } from "../../config/config.js";
import { getJSONDir, getMasterDataDir } from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;

test.only("[SEMISKILLED] Fetch FTO Transaction Details from FTO links", async ({
  page,
}) => {
  test.setTimeout(60 * 60 * 1000);

  const jsonDir = getJSONDir();

  fs.mkdirSync(jsonDir, { recursive: true });

  const jsonFile = path.join(jsonDir, "SemiSkilledList_FTO_Report.json");
  const workersDetailsFile = path.join(
    getMasterDataDir(),
    "workers",
    `${targetBlockName}_workers_details.json`,
  );
  const outputFile = path.join(
    jsonDir,
    "SemiSkilledList_FTO_Report_With_Details.json",
  );

  // Read workersDetailsFile to enrich FTO transactions with panchayatName and panchayatCode
  const workersDetails = JSON.parse(
    fs.readFileSync(workersDetailsFile, "utf8"),
  );
  const workerDetails = workersDetails.details;
  const records = JSON.parse(fs.readFileSync(jsonFile, "utf8"));

  const CHUNK_SIZE = 10;
  const results = [];

  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);

    logger.debug(`Processing records ${i + 1} to ${i + chunk.length}`);

    for (const record of chunk) {
      const urlMatch = String(record.hyperlink || "").match(
        /https:\/\/mnregaweb2\.dord\.gov\.in\/netnrega\/FTO\/[^"<>\s]+/,
      );
      const url = urlMatch?.[0];

      try {
        logger.debug(
          `Opening link for FTO No. [${record.ftoNo}]: ${url || record.hyperlink}`,
        );

        if (!url) {
          throw new Error(`Could not extract URL for ${record.ftoNo}`);
        }

        await page.goto(url, {
          waitUntil: "domcontentloaded",
          timeout: 120000,
        });

        await page.waitForLoadState("networkidle");

        const extracted = await page.evaluate((workers) => {
          const clean = (str) =>
            String(str ?? "")
              .replace(/\s+/g, " ")
              .trim();
          const tables = [...document.querySelectorAll("table")];

          const targetTable = tables.find((table) =>
            clean(table.innerText).includes("Wagelist No."),
          );

          if (!targetTable) {
            return {
              transactionDetails: [],
              error: "Target table not found",
            };
          }

          const rows = [...targetTable.querySelectorAll("tr")];
          let headerRowIdx = -1;
          let headers = [];

          for (let r = 0; r < rows.length; r++) {
            const cells = [...rows[r].querySelectorAll("th, td")].map((c) =>
              clean(c.innerText),
            );
            const hasSno = cells.some((t) => /^s\.?\s*no\.?$/i.test(t));
            const hasWagelist = cells.some((t) =>
              t.toLowerCase().includes("wagelist no."),
            );

            if (hasSno && hasWagelist) {
              headerRowIdx = r;
              headers = cells;
              break;
            }
          }

          if (headerRowIdx === -1) {
            return {
              transactionDetails: [],
              error: "Header row not found",
            };
          }

          const findCol = (matcher) =>
            headers.findIndex((h) => matcher(h.toLowerCase()));

          const colMap = {
            sno: findCol((h) => /^s\.?\s*no\.?$/.test(h)),
            blockName: findCol((h) => h.includes("block name")),
            jobCardNo: findCol((h) => h.includes("job card no.")),
            referenceNo: findCol((h) => h.includes("reference no.")),
            transactionDate: findCol((h) => h.includes("transaction date")),
            applicantName: findCol((h) => h.includes("applicant name")),
            wagelistNo: findCol((h) => h.includes("wagelist no.")),
            primaryAccountHolder: findCol((h) =>
              h.includes("name of primary account holder"),
            ),
            bankCode: findCol((h) => h.includes("bank code")),
            ifscCode: findCol((h) => h.includes("ifsc code")),
            amountToBeCredited: findCol((h) =>
              h.includes("amount to be credited"),
            ),
            creditAmount: findCol((h) => h.startsWith("credit amount")),
            status: findCol((h) => h === "status"),
            processedDate: findCol((h) => h === "processed date"),
            bankCooperativePostOfficeProcessedDate: findCol(
              (h) =>
                h.includes("processed date") && !h.startsWith("processed date"),
            ),
            utrNo: findCol((h) => h.includes("utr no.")),
            rejectionReason: findCol((h) => h.includes("rejection reason")),
            paidInAccountAbp: findCol((h) => h.includes("paid in account of")),
            paidInBankAbp: findCol((h) => h.includes("paid in bank")),
          };

          const getVal = (cells, idx) =>
            idx >= 0 ? clean(cells[idx]?.innerText) : "";

          const findWorker = (jobCardOrRegNo) => {
            const target = clean(jobCardOrRegNo).toLowerCase();
            if (!target || !Array.isArray(workers)) return null;
            return (
              workers.find(
                (w) =>
                  clean(w.registrationNo).toLowerCase() === target ||
                  clean(w.nregaJobcardNo).toLowerCase() === target,
              ) ?? null
            );
          };

          const transactionDetails = [];

          for (let r = headerRowIdx + 1; r < rows.length; r++) {
            const cells = [...rows[r].querySelectorAll("td")];
            if (cells.length === 0) continue;

            const hasSubTotalCell = cells.some((cell) => {
              const val = clean(cell.innerText)
                .toLowerCase()
                .replace(/\s+/g, "");
              return val === "subtotal";
            });

            if (hasSubTotalCell) {
              continue;
            }

            const snoVal = getVal(cells, colMap.sno);
            if (!/^\d+$/.test(snoVal)) continue;

            const jobCardVal = getVal(cells, colMap.jobCardNo);
            const matchedWorker = findWorker(jobCardVal);

            transactionDetails.push({
              sno: Number(snoVal),
              blockName: getVal(cells, colMap.blockName),
              panchayatName: clean(matchedWorker?.panchayatName),
              panchayatCode: clean(matchedWorker?.panchayatCode),
              jobCardNo: jobCardVal,
              referenceNo: getVal(cells, colMap.referenceNo),
              transactionDate: getVal(cells, colMap.transactionDate),
              applicantName: getVal(cells, colMap.applicantName),
              wagelistNo: getVal(cells, colMap.wagelistNo),
              primaryAccountHolder: getVal(cells, colMap.primaryAccountHolder),
              bankCode: getVal(cells, colMap.bankCode),
              ifscCode: getVal(cells, colMap.ifscCode),
              amountToBeCredited: getVal(cells, colMap.amountToBeCredited),
              creditAmount: getVal(cells, colMap.creditAmount),
              status: getVal(cells, colMap.status),
              processedDate: getVal(cells, colMap.processedDate),
              bankCooperativePostOfficeProcessedDate: getVal(
                cells,
                colMap.bankCooperativePostOfficeProcessedDate,
              ),
              utrNo: getVal(cells, colMap.utrNo),
              rejectionReason: getVal(cells, colMap.rejectionReason),
              paidInAccountAbp: getVal(cells, colMap.paidInAccountAbp),
              paidInBankAbp: getVal(cells, colMap.paidInBankAbp),
            });
          }

          return { transactionDetails, error: null };
        }, workerDetails);

        if (extracted.error) {
          logger.warn(`FTO No. [${record.ftoNo}] warning: ${extracted.error}`);
        }

        results.push({
          sno: record.sno,
          ftoNo: record.ftoNo,
          ftoLink: url || record.hyperlink,
          transactionDetails: extracted.transactionDetails,
          ...(extracted.error ? { error: extracted.error } : {}),
        });
      } catch (error) {
        logger.error(`Failed: ${record.ftoNo}`, error);
        results.push({
          sno: record.sno,
          ftoNo: record.ftoNo,
          ftoLink: url || record.hyperlink,
          transactionDetails: [],
          error: error.message,
        });
      }
    }

    fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), "utf8");
  }

  fs.writeFileSync(outputFile, JSON.stringify(results, null, 2), "utf8");
  logger.info(`Saved ${results.length} FTO records to ${outputFile}`);
});
