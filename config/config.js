import path from "path";
import dotenv from "dotenv";
import { fileURLToPath } from "url";

dotenv.config({
  path: path.resolve(process.cwd(), ".env.dev"),
});

export const FINACIAL_YEAR = {
  "2026_2027": "2026-2027",
  "2025_2026": "2025-2026",
  "2024_2025": "2024-2025",
  "2023_2024": "2023-2024",
  "2022_2023": "2022-2023",
};

export const BLOCK_NAME = {
  BAGAHA_I: "BAGAHA-I",
  BAGAHA_II: "BAGAHA-II",
  BAIRIA: "BAIRIA",
  BETTIAH: "BETTIAH",
  BHITAHA: "BHITAHA",
  CHANPATIA: "CHANPATIA",
  GAUNAHA: "GAUNAHA",
  JOGAPATTI: "JOGAPATTI",
  LAURIYA: "LAURIYA",
  MADHUBANI: "MADHUBANI",
  MAINATAND: "MAINATAND",
  MAJHAULIA: "MAJHAULIA",
  NARKATIAGANJ: "NARKATIAGANJ",
  NAUTAN: "NAUTAN",
  PIPRASI: "PIPRASI",
  RAMNAGAR: "RAMNAGAR",
  SIKTA: "SIKTA",
  THAKRAHAN: "THAKRAHAN",
};

const blockName = BLOCK_NAME[process.env.BLOCK_NAME] || BLOCK_NAME.CHANPATIA;

const financialYear =
  FINACIAL_YEAR[process.env.FINANCIAL_YEAR] || FINACIAL_YEAR["2026_2027"];

export const ACTIVE_FTO_REPORT = {
  BLOCK_NAME: blockName,
  FINACIAL_YEAR: financialYear,
  STATE_NAME: "BIHAR",
  DISTRICT_NAME: "PASHCHIM CHAMPARAN",
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ACTIVE_DIR = path.resolve(__dirname, "..");
export const TEST_DIR = path.resolve(__dirname, "../tests");
// This will reliably resolve to task-automation/data
export const DATA_OUTPUT_DIR = path.resolve(__dirname, "../data/block");
export const MASTER_DATA_DIR = path.resolve(__dirname, "../data/master");
export const LOG_OUTPUT_DIR = path.resolve(__dirname, "../logs");

export const DATE_FORMAT = "YYYYMMDD";

export const ACTIVE_DATA_DIR = path.join(
  DATA_OUTPUT_DIR,
  ACTIVE_FTO_REPORT.BLOCK_NAME,
  ACTIVE_FTO_REPORT.FINACIAL_YEAR,
);

export const getJSONDir = () => {
  return path.join(ACTIVE_DATA_DIR, "json");
};

export const getExcelDir = () => {
  return path.join(ACTIVE_DATA_DIR, "excel");
};

export const getFinalReportDir = () => {
  return path.join(ACTIVE_DATA_DIR, "finalReport");
};

export const WEBLINKS = {
  OLD_MNREGA_DISTRICT_PAGE:
    "https://mnregaweb2.dord.gov.in/netnrega/homestciti.aspx?state_code=05&state_name=BIHAR&lflag=eng&labels=labels",
  OLD_MNREGA_MIS_PAGE:
    "https://mnregaweb4.dord.gov.in/netnregarep/MISreport4.aspx",
};

export const FINAL_REPORT_FILE_DETAILS = {
  FILE_NAME: "FinalReport.xlsx",
  REQUIRED_SHEETS: ["WageList", "MaterialList", "SemiSkilledList"],
};
