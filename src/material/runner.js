import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { ACTIVE_DIR } from "../../config/config.js";
import { logger } from "../../utils/logger.js";
import { convertFTOExcelToJson } from "../../utils/excelUtils.js";
import { getEpasedTime } from "../../utils/timeUtils.js";

// Step-1: Create FTO_Report.xlsx by block name
function downloadFTOReportInExcel() {
  return new Promise((resolve, reject) => {});
}

// Step-2: Prepare FTO_Report.json from FTO_Report.xlsx
function convertFTOExcelToJsonFile() {
  const { excelPath, outputDir, outputFile } = buildReportPaths(
    "MaterialList_FTO_Report",
  );
  convertFTOExcelToJson(excelPath, outputDir, outputFile);
  logger.info("Step-2 completed: FTO report converted to JSON");
}

// Step-3: Fetch ML details from FTO Link and update MaterialList_FTO_Report.json
function downloadMaterialListDetails() {
  return new Promise((resolve, reject) => {});
}

// Step-4: Merge files and create MaterialList_FTO_Report_with_ML.xlsx
function downloadFinancialReleaseData() {
  return new Promise((resolve, reject) => {});
}
// Step-5: Match voucher numbers and update panchayat names in MaterialList_FTO_Report_With_Details.json
// mergeExcel();

async function main() {
  const startTime = performance.now();
  logger.info("Starting MATERIAL FTO Report Automation Script:");

  await downloadFTOReportInExcel();
  //   convertFTOExcelToJsonFile();
  downloadMaterialListDetails();
  downloadFinancialReleaseData();
  //   mergeExcel();
  try {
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
