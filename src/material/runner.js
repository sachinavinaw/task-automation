import { logger } from "../../utils/logger.js";
import { runPlaywrightTest } from "../../utils/testUtils.js";
import { convertFTOExcelToJson } from "../../utils/excelUtils.js";
import { buildReportPaths } from "../../utils/pathUtils.js";
import { getEpasedTime } from "../../utils/timeUtils.js";
import { mergeExcel } from "./generateFinalReport.js";

// Step-1: Create FTO_Report.xlsx by block name
function downloadFTOReportInExcel() {
  return runPlaywrightTest({
    specFile: "tests/material/blockdata.spec.js",
    grepPattern: "\\[MATERIAL\\].*Download FTO Report for block",
    startMessage:
      "Step-1 started: Downloading FTO report Excel by block name (blockdata.spec.js)",
    completeMessage: "Step-1 completed: FTO report Excel downloaded",
  });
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
  return runPlaywrightTest({
    specFile: "tests/material/materialList.spec.js",
    grepPattern:
      "\\[MATERIAL\\].*Fetch Material List Details Name from FTO links",
    startMessage:
      "Step-3 started: Downloading material list details from FTO links (materialList.spec.js)",
    completeMessage:
      "Step-3 completed: Material list details report Excel downloaded",
  });
}

// Step-4: Download financial release details & create MaterialList_FTO_Report_with_ML.xlsx
function downloadFinancialReleaseData() {
  return runPlaywrightTest({
    specFile: "tests/material/financialRelease.spec.js",
    grepPattern: "\\[MATERIAL\\].*Download Financial Release Report for block",
    startMessage:
      "Step-4 started: Downloading material list details from FTO links (financialRelease.spec.js)",
    completeMessage:
      "Step-4 completed: Material list details with financial report Excel downloaded",
  });
}

async function main() {
  const startTime = performance.now();
  logger.info("Starting MATERIAL FTO Report Automation Script:");

  try {
    // Call Step-1
    await downloadFTOReportInExcel();

    // Call Step-2
    convertFTOExcelToJsonFile();

    // Call Step-3
    await downloadMaterialListDetails();

    // Call Step-4
    await downloadFinancialReleaseData();

    // Call Step-5
    mergeExcel();
  } catch (error) {
    logger.error(`Automation failed: ${error.message}`);
    process.exit(1);
  } finally {
    logger.info(
      `MATERIAL FTO Report Automation Script finished in ${getEpasedTime(startTime)}`,
    );
  }
}
main();
