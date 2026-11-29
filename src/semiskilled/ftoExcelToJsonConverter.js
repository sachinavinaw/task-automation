import { readFtoExcel, saveJsonToFile } from "../../utils/excelUtils.js";
import fs from "fs";
import { ACTIVE_FTO_REPORT, DATA_OUTPUT_DIR } from "../../config/config.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;
const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;
const targetDistrictName = ACTIVE_FTO_REPORT.DISTRICT_NAME;

const records = readFtoExcel(
  `${DATA_OUTPUT_DIR}/${targetBlockName}/${targetFinancialYear}/excel/SemiSkilledList_FTO_Report.xlsx`,
);

const outputDir = `${DATA_OUTPUT_DIR}/${targetBlockName}/${targetFinancialYear}/json`;

fs.mkdirSync(outputDir, {
  recursive: true,
});

saveJsonToFile(records, `${outputDir}/SemiSkilledList_FTO_Report.json`);
