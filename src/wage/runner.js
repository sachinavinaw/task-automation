import path from "path";
import { buildReportPaths } from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";
import { runPlaywrightTest } from "../../utils/testUtils.js";
import { convertFTOExcelToJson } from "../../utils/excelUtils.js";
import { mergeExcel } from "./generateFinalReport.js";
import { getEpasedTime } from "../../utils/timeUtils.js";

// Step-1: Create FTO_Report.xlsx by block name
function downloadFTOReportInExcel() {
  return runPlaywrightTest({
    specFile: "tests/wage/blockdata.spec.js",
    grepPattern: "\\[WAGE\\].*Download FTO Report for block",
    startMessage:
      "Step-1 started: Downloading FTO report Excel by block name (blockdata.spec.js)",
    completeMessage: "Step-1 completed: FTO report Excel downloaded",
  });
}

// Step-2: Prepare FTO_Report.json from FTO_Report.xlsx
function convertFTOExcelToJsonFile() {
  const { excelPath, outputDir, outputFile } = buildReportPaths(
    "WageList_FTO_Report",
  );
  convertFTOExcelToJson(excelPath, outputDir, outputFile);
  logger.info("Step-2 completed: FTO report converted to JSON");
}

// Step-3: Get Panchayat Name details and create FTO_Report_With_Panchayat.json
function getPanchayatNameDetails() {
  return runPlaywrightTest({
    specFile: "tests/wage/panchayat.spec.js",
    grepPattern: "Fetch Panchayat Name from FTO links",
    startMessage:
      "Step-3 started: Fetching Panchayat Name details (panchayat.spec.js)",
    completeMessage: "Step-3 completed: Panchayat Name details fetched",
  });
}

async function main() {
  const startTime = performance.now();
  logger.info("Starting WAGE FTO Report Automation Script:");

  try {
    // Call Step-1
    await downloadFTOReportInExcel();

    // Call Step-2
    convertFTOExcelToJsonFile();

    // Call Step-3
    await getPanchayatNameDetails();

    // Call Step-4
    await mergeExcel();
  } catch (error) {
    logger.error(`Automation failed: ${error.message}`);
    process.exit(1);
  } finally {
    logger.info(
      `WAGE FTO Report Automation Script finished in ${getEpasedTime(startTime)}`,
    );
  }
}

main();
