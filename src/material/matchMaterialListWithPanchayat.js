import fs from "fs";
import path from "path";

import { ACTIVE_FTO_REPORT, DATA_OUTPUT_DIR } from "../../config/config.js";
import { logger } from "../../utils/logger.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;
const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;

const jsonDir = `${DATA_OUTPUT_DIR}/${targetBlockName}/${targetFinancialYear}/json/`;

const ftoReportPath = `${jsonDir}/MaterialList_FTO_Report_With_Details.json`;
const releaseDataPath = `${jsonDir}/MaterialList_financial_Release_Data.json`;

/**
 * Checks each voucherNo in MaterialList_financial_Release_Data.json against
 * MaterialList_FTO_Report_With_Details.json, writes counts + mismatches to a log file,
 * and—when mismatchedCount === 0—adds panchayatName against each voucherNo in
 * MaterialList_FTO_Report_With_Details.json.
 */
function checkVoucherNumbers() {
  const releaseData = JSON.parse(fs.readFileSync(releaseDataPath, "utf8"));
  const ftoReportData = JSON.parse(fs.readFileSync(ftoReportPath, "utf8"));

  // Collect all voucherNo values present in MaterialList_FTO_Report_With_Details.json
  const ftoVoucherSet = new Set();
  for (const ftoItem of ftoReportData) {
    const details = ftoItem?.materialListDetails?.details;
    if (Array.isArray(details)) {
      for (const detail of details) {
        if (detail?.voucherNo) {
          ftoVoucherSet.add(String(detail.voucherNo).trim());
        }
      }
    }
  }

  // Extract all voucherNo entries and map voucherNo -> panchayatName
  const releaseVoucherNos = [];
  const voucherToPanchayat = new Map();

  for (const panchayat of releaseData) {
    const panchayatName = panchayat?.panchayatName ?? null;
    const expDetails = panchayat?.expenditures?.expenditureDetails;

    if (Array.isArray(expDetails)) {
      for (const exp of expDetails) {
        if (exp?.voucherNo) {
          const voucherNo = String(exp.voucherNo).trim();
          releaseVoucherNos.push(voucherNo);

          if (panchayatName && !voucherToPanchayat.has(voucherNo)) {
            voucherToPanchayat.set(voucherNo, panchayatName);
          }
        }
      }
    }
  }

  let matchedCount = 0;
  let mismatchedCount = 0;
  const misMatchedVoucherNo = [];

  for (const voucherNo of releaseVoucherNos) {
    if (ftoVoucherSet.has(voucherNo)) {
      matchedCount++;
    } else {
      mismatchedCount++;
      misMatchedVoucherNo.push(voucherNo);
    }
  }

  const totalCount = releaseVoucherNos.length;
  const uniqueMisMatchedVoucherNo = [...new Set(misMatchedVoucherNo)];

  let updatedFtoDetailsCount = 0;
  let ftoUpdated = false;

  if (mismatchedCount === 0) {
    for (const ftoItem of ftoReportData) {
      const details = ftoItem?.materialListDetails?.details;
      if (Array.isArray(details)) {
        for (const detail of details) {
          if (detail?.voucherNo) {
            const voucherNo = String(detail.voucherNo).trim();
            if (voucherToPanchayat.has(voucherNo)) {
              detail.panchayatName = voucherToPanchayat.get(voucherNo);
              updatedFtoDetailsCount++;
            }
          }
        }
      }
    }

    fs.writeFileSync(
      path.resolve(ftoReportPath),
      JSON.stringify(ftoReportData, null, 2) + "\n",
      "utf8",
    );
    ftoUpdated = true;
  }

  const logContent = {
    totalCount,
    matchedCount,
    mismatchedCount,
    "misMatchedVoucherNo (all occurrences)": JSON.stringify(
      misMatchedVoucherNo,
      null,
      2,
    ),
    "misMatchedVoucherNo (unique)": JSON.stringify(
      uniqueMisMatchedVoucherNo,
      null,
      2,
    ),
  };

  logger.info(logContent);
  logger.info(
    `Updated ${updatedFtoDetailsCount} entries in ${ftoReportPath} with panchayatName.`,
  );
}

checkVoucherNumbers();
