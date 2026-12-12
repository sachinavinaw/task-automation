import path from "path";
import { ACTIVE_DATA_DIR } from "../config/config.js";
export const getJSONDir = () => {
  return path.join(ACTIVE_DATA_DIR, "json");
};

export const getExcelDir = () => {
  return path.join(ACTIVE_DATA_DIR, "excel");
};

export const getFinalReportDir = () => {
  return path.join(ACTIVE_DATA_DIR, "finalReport");
};

export const buildReportPaths = (baseName) => {
  const jsonDir = getJSONDir();
  return {
    excelPath: path.join(getExcelDir(), `${baseName}.xlsx`),
    outputDir: jsonDir,
    outputFile: path.join(jsonDir, `${baseName}.json`),
  };
};
