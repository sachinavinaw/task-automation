import dayjs from "dayjs";
import fs from "fs";
import path from "path";

import {
  ACTIVE_DIR,
  ACTIVE_DATA_DIR,
  ACTIVE_FTO_REPORT,
  DATE_FORMAT,
  FINAL_REPORT_FILE_DETAILS,
} from "../config/config.js";

export const getJSONDir = () => {
  return path.join(ACTIVE_DATA_DIR, "json");
};

export const getExcelDir = () => {
  return path.join(ACTIVE_DATA_DIR, "excel");
};

export const getFinalReportDir = () => {
  const finalReportDir = path.join(ACTIVE_DATA_DIR, "finalReport");
  fs.mkdirSync(finalReportDir, { recursive: true });

  return finalReportDir;
};

export const buildReportPaths = (baseName) => {
  const jsonDir = getJSONDir();
  return {
    excelPath: path.join(getExcelDir(), `${baseName}.xlsx`),
    outputDir: jsonDir,
    outputFile: path.join(jsonDir, `${baseName}.json`),
  };
};

export const getFinalReportFileDetails = (sheetName) => {
  const timestamp = dayjs().format(DATE_FORMAT);
  const finalReportDir = getFinalReportDir();

  const outputFile = path.join(
    finalReportDir,
    `${timestamp}-${ACTIVE_FTO_REPORT.BLOCK_NAME}-${ACTIVE_FTO_REPORT.FINACIAL_YEAR}-${sheetName}-${FINAL_REPORT_FILE_DETAILS.FILE_NAME}`,
  );

  return outputFile;
};

export const getMasterDataDir = () => {
  const masterDataDir = path.join(ACTIVE_DIR, "data", "master");
  fs.mkdirSync(masterDataDir, { recursive: true });

  return masterDataDir;
};
