import fs from "fs";
import path from "path";

import { ACTIVE_FTO_REPORT, getJSONDir } from "../../config/config.js";
import { logger } from "../../utils/logger.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;
const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;
const targetDistrictName = ACTIVE_FTO_REPORT.DISTRICT_NAME;

const jsonDir = getJSONDir();

getJSONDir;

const ftoReportPath = path.join(
  jsonDir,
  "MaterialList_FTO_Report_With_Details.json",
);
const releaseDataPath = path.join(
  jsonDir,
  "MaterialList_financial_Release_Data.json",
);

function addUnique(list, value) {
  if (value !== undefined && value !== null) {
    const cleaned = String(value).trim();
    if (cleaned && !list.includes(cleaned)) {
      list.push(cleaned);
    }
  }
}

/**
 * Matches voucherNo across MaterialList_financial_Release_Data.json and
 * MaterialList_FTO_Report_With_Details.json, updates panchayatName in FTO
 * details, updates ftoNo and referenceNo in financial release expenditureDetails,
 * and logs any mismatches.
 */
function syncVoucherDetails() {
  const releaseData = JSON.parse(fs.readFileSync(releaseDataPath, "utf8"));
  const ftoReportData = JSON.parse(fs.readFileSync(ftoReportPath, "utf8"));

  // 1. Index FTO metadata by voucherNo
  const ftoByVoucher = new Map();

  for (const ftoItem of Array.isArray(ftoReportData) ? ftoReportData : []) {
    const ftoNo = ftoItem?.ftoNo ? String(ftoItem.ftoNo).trim() : "";
    const details = ftoItem?.materialListDetails?.details;

    if (Array.isArray(details)) {
      for (const detail of details) {
        if (!detail?.voucherNo) continue;

        const voucherNo = String(detail.voucherNo).trim();
        if (!voucherNo) continue;

        if (!ftoByVoucher.has(voucherNo)) {
          ftoByVoucher.set(voucherNo, {
            ftoNos: [],
            referenceNos: [],
            panchayatNames: [],
          });
        }

        const entry = ftoByVoucher.get(voucherNo);
        addUnique(entry.ftoNos, ftoNo);
        addUnique(entry.referenceNos, detail.referenceNo);
        addUnique(entry.panchayatNames, detail.panchayatName);
      }
    }
  }

  // 2. Map release voucherNo -> panchayatName and track release vouchers
  const releaseVoucherNos = [];
  const voucherToPanchayat = new Map();
  const releaseVoucherSet = new Set();
  const panchayatMismatches = [];

  for (const panchayat of Array.isArray(releaseData) ? releaseData : []) {
    const panchayatName = panchayat?.panchayatName
      ? String(panchayat.panchayatName).trim()
      : null;
    const expDetails = panchayat?.expenditures?.expenditureDetails;

    if (Array.isArray(expDetails)) {
      for (const exp of expDetails) {
        if (!exp?.voucherNo) continue;

        const voucherNo = String(exp.voucherNo).trim();
        if (!voucherNo) continue;

        releaseVoucherNos.push(voucherNo);
        releaseVoucherSet.add(voucherNo);

        if (panchayatName && !voucherToPanchayat.has(voucherNo)) {
          voucherToPanchayat.set(voucherNo, panchayatName);
        }

        const ftoEntry = ftoByVoucher.get(voucherNo);
        if (ftoEntry && panchayatName) {
          const conflictingNames = ftoEntry.panchayatNames.filter(
            (name) => name.toLowerCase() !== panchayatName.toLowerCase(),
          );
          if (conflictingNames.length > 0) {
            panchayatMismatches.push({
              voucherNo,
              releasePanchayatName: panchayatName,
              ftoPanchayatNames: conflictingNames,
            });
          }
        }
      }
    }
  }

  // 3. Identify voucher mismatches in both directions
  let matchedCount = 0;
  let mismatchedCount = 0;
  const misMatchedVoucherNo = [];

  for (const voucherNo of releaseVoucherNos) {
    if (ftoByVoucher.has(voucherNo)) {
      matchedCount++;
    } else {
      mismatchedCount++;
      misMatchedVoucherNo.push(voucherNo);
    }
  }

  const ftoOnlyVoucherNos = [];
  for (const voucherNo of ftoByVoucher.keys()) {
    if (!releaseVoucherSet.has(voucherNo)) {
      ftoOnlyVoucherNos.push(voucherNo);
    }
  }

  const uniqueMisMatchedVoucherNo = [...new Set(misMatchedVoucherNo)];

  // 4. Update ftoNo and referenceNo in MaterialList_financial_Release_Data.json
  let updatedReleaseExpCount = 0;

  for (const panchayat of Array.isArray(releaseData) ? releaseData : []) {
    const expDetails = panchayat?.expenditures?.expenditureDetails;
    if (Array.isArray(expDetails)) {
      for (const exp of expDetails) {
        if (!exp?.voucherNo) continue;

        const voucherNo = String(exp.voucherNo).trim();
        const ftoEntry = ftoByVoucher.get(voucherNo);

        if (ftoEntry) {
          exp.ftoNo = ftoEntry.ftoNos.join(", ");
          exp.referenceNo = ftoEntry.referenceNos.join(", ");
          updatedReleaseExpCount++;
        }
      }
    }
  }

  fs.writeFileSync(
    path.resolve(releaseDataPath),
    JSON.stringify(releaseData, null, 2) + "\n",
    "utf8",
  );

  // 5. Update panchayatName in MaterialList_FTO_Report_With_Details.json
  let updatedFtoDetailsCount = 0;

  for (const ftoItem of Array.isArray(ftoReportData) ? ftoReportData : []) {
    const details = ftoItem?.materialListDetails?.details;
    if (Array.isArray(details)) {
      for (const detail of details) {
        if (!detail?.voucherNo) continue;

        const voucherNo = String(detail.voucherNo).trim();
        if (voucherToPanchayat.has(voucherNo)) {
          detail.panchayatName = voucherToPanchayat.get(voucherNo);
          updatedFtoDetailsCount++;
        }
      }
    }
  }

  fs.writeFileSync(
    path.resolve(ftoReportPath),
    JSON.stringify(ftoReportData, null, 2) + "\n",
    "utf8",
  );

  // 6. Log summary and mismatches
  logger.info({
    totalReleaseVoucherCount: releaseVoucherNos.length,
    matchedCount,
    mismatchedReleaseVoucherCount: mismatchedCount,
    ftoOnlyVoucherCount: ftoOnlyVoucherNos.length,
    panchayatMismatchCount: panchayatMismatches.length,
    updatedReleaseExpCount,
    updatedFtoDetailsCount,
  });

  if (uniqueMisMatchedVoucherNo.length > 0) {
    logger.warn({
      message:
        "Vouchers in MaterialList_financial_Release_Data.json not found in FTO report",
      mismatchedAllOccurrences: misMatchedVoucherNo,
      mismatchedUnique: uniqueMisMatchedVoucherNo,
    });
  }

  if (ftoOnlyVoucherNos.length > 0) {
    logger.warn({
      message:
        "Vouchers in MaterialList_FTO_Report_With_Details.json not found in financial release data",
      ftoOnlyVoucherNos,
    });
  }

  if (panchayatMismatches.length > 0) {
    logger.warn({
      message: "Panchayat name mismatches found for matching voucherNo",
      panchayatMismatches,
    });
  }

  logger.info(
    `Updated ${updatedReleaseExpCount} expenditure items in ${releaseDataPath} with ftoNo and referenceNo, and ${updatedFtoDetailsCount} FTO details in ${ftoReportPath} with panchayatName.`,
  );
}

syncVoucherDetails();
