import fs from "fs";
import path from "path";
import { readFtoExcel, saveJsonToFile } from "../../utils/excelUtils.js";
import { getExcelDir, getJSONDir } from "../../utils/pathUtils.js";

export function convertFTOExcelToJson() {
  const excelPath = path.join(getExcelDir(), "WageList_FTO_Report.xlsx");
  const outputDir = getJSONDir();
  const outputFile = path.join(outputDir, "WageList_FTO_Report.json");

  const records = readFtoExcel(excelPath);

  fs.mkdirSync(outputDir, { recursive: true });

  saveJsonToFile(records, outputFile);
}
