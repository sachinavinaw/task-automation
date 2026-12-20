import fs from "fs";
import path from "path";
import { logger } from "../../utils/logger.js";
import { ACTIVE_FTO_REPORT } from "../../config/config.js";
import { buildReportPaths, getMasterDataDir } from "../../utils/pathUtils.js";
import { runPlaywrightTest } from "../../utils/testUtils.js";
import { getEpasedTime } from "../../utils/timeUtils.js";
import { convertFTOExcelToJson } from "../../utils/excelUtils.js";
import { mergeExcel } from "./generateFinalReport.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;

// Step-1: Create FTO_Report.xlsx by block name
function downloadFTOReportInExcel() {
  return runPlaywrightTest({
    specFile: "tests/semiskilled/blockdata.spec.js",
    grepPattern: "\\[SEMISKILLED\\].*Download FTO Report for block",
    startMessage:
      "Step-1 started: Downloading FTO report Excel by block name (blockdata.spec.js)",
    completeMessage: "Step-1 completed: FTO report Excel downloaded",
  });
}

// Step-2: Prepare FTO_Report.json from FTO_Report.xlsx
function convertFTOExcelToJsonFile() {
  const { excelPath, outputDir, outputFile } = buildReportPaths(
    "SemiSkilledList_FTO_Report",
  );
  convertFTOExcelToJson(excelPath, outputDir, outputFile);
  logger.info("Step-2 completed: FTO report converted to JSON");
}

// Step-3: Download workers list for block
function downloadWorkersDetails() {
  const safeBlockName = String(targetBlockName || "")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_");
  const masterDataFilePath = path.join(
    getMasterDataDir(),
    "workers",
    `${safeBlockName}_workers_details.json`,
  );

  if (fs.existsSync(masterDataFilePath)) {
    logger.info(
      `Step-3 skipped: Master data file already exists at [${masterDataFilePath}]`,
    );
    return true;
  }

  logger.info(
    `Master data file not found at [${masterDataFilePath}]. Running workers details test...`,
  );

  return runPlaywrightTest({
    specFile: "tests/semiskilled/panchayats.spec.js",
    grepPattern: "\\[SEMISKILLED\\].*Download workers details",
    startMessage:
      "Step-3 started: Downloading workers list by block name (panchayats.spec.js)",
    completeMessage: "Step-3 completed: FTO report Excel downloaded",
  });
}

// Step-4: Fetch FTO Transaction Details from FTO links
function downloadFtoTransactionDetails() {
  return runPlaywrightTest({
    specFile: "tests/semiskilled/ftopanchayatref.spec.js",
    grepPattern:
      "\\[SEMISKILLED\\].*Fetch FTO Transaction Details from FTO links",
    startMessage:
      "Step-4 started: Downloading workers list by block name (ftopanchayatref.spec.js)",
    completeMessage: "Step-4 completed: FTO report Excel downloaded",
  });
}

async function main() {
  const startTime = performance.now();
  logger.info("Starting SEMISKILLED FTO Report Automation Script:");

  try {
    // Call Step-1
    await downloadFTOReportInExcel();

    // Call Step-2:
    convertFTOExcelToJsonFile();

    // Call Step-3
    await downloadWorkersDetails();

    // Call Step-4
    await downloadFtoTransactionDetails();

    // Call Step-5
    mergeExcel();
  } catch (error) {
    logger.error(`Automation failed: ${error.message}`);
    process.exit(1);
  } finally {
    logger.info(
      `SEMISKILLED FTO Report Automation Script finished in ${getEpasedTime(startTime)}`,
    );
  }
}

main();
