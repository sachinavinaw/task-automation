import ExcelJS from "exceljs";
import path from "path";
import fs from "fs";
import dayjs from "dayjs";

import {
  DATE_FORMAT,
  getJSONDir,
  getExcelDir,
  getFinalReportDir,
} from "../../config/config.js";
import { logger } from "../../utils/logger.js";

const EXCEL_FILE = path.join(getExcelDir(), "WageList_FTO_Report.xlsx");

const JSON_FILE = path.join(
  getJSONDir(),
  "WageList_FTO_Report_With_Panchayat.json",
);

const config = {
  // Row 1 = Header
  // Row 2 = 1,2,3,4...
  rowsToSkip: [2],

  columnsToSkip: [
    "Financial Institution",
    "No of Transaction",
    "No of Transaction Processed",
    "No of Transaction Rejected",
    "No of Invalid Account",
  ],

  amountColumns: new Set(["Amount(In Rs.)", "Total Processed Amount(In Rs.)"]),

  blockColumnWidth: 20,
  panchayatColumnWidth: 35,
};

function normalizeFto(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

function cloneStyle(style) {
  return JSON.parse(JSON.stringify(style || {}));
}

function toNumberOrBlank(val, maxDecimals = null) {
  if (val === null || val === undefined || val === "") {
    return "";
  }
  const num = Number(String(val).replace(/,/g, "").trim());
  if (!Number.isFinite(num)) {
    return val;
  }
  if (typeof maxDecimals === "number") {
    const factor = Math.pow(10, maxDecimals);
    return Math.round((num + Number.EPSILON) * factor) / factor;
  }
  return num;
}

function toHyperlinkOrText(textVal, urlVal) {
  const displayText =
    textVal !== null && textVal !== undefined ? String(textVal).trim() : "";
  const cleanUrl =
    urlVal !== null && urlVal !== undefined ? String(urlVal).trim() : "";

  if (!displayText || !/^https?:\/\//i.test(cleanUrl)) {
    return displayText;
  }

  try {
    const parsedUrl = new URL(cleanUrl);
    return {
      text: displayText,
      hyperlink: parsedUrl.toString(),
    };
  } catch {
    return displayText;
  }
}

function extractCellTextAndUrl(cellValue) {
  if (cellValue === null || cellValue === undefined) {
    return { text: "", url: "" };
  }

  if (typeof cellValue === "object") {
    if (Array.isArray(cellValue.richText)) {
      const text = cellValue.richText.map((part) => part.text || "").join("");
      return { text: text.trim(), url: cellValue.hyperlink || "" };
    }
    return {
      text: String(cellValue.text || "").trim(),
      url: String(cellValue.hyperlink || "").trim(),
    };
  }

  return { text: String(cellValue).trim(), url: "" };
}

function createLookup(jsonData) {
  const lookup = new Map();
  const list = Array.isArray(jsonData)
    ? jsonData
    : Array.isArray(jsonData?.data)
      ? jsonData.data
      : [];

  for (const item of list) {
    if (!item || !item.ftoNo) continue;
    lookup.set(normalizeFto(item.ftoNo), {
      blockName: item.blockName ? String(item.blockName).trim() : "",
      panchayatName: Array.isArray(item.allPanchayats)
        ? item.allPanchayats
            .map((p) => String(p).trim())
            .filter(Boolean)
            .join(", ")
        : item.panchayatName
          ? String(item.panchayatName).trim()
          : "",
    });
  }

  return lookup;
}

function shouldSkipRow(rowNumber) {
  if (rowNumber === 1) {
    return false;
  }
  return config.rowsToSkip.includes(rowNumber);
}

function applyPlainTextStyle(targetCell, referenceCell) {
  const baseStyle = cloneStyle(referenceCell?.style);
  delete baseStyle.numFmt;
  targetCell.style = baseStyle;

  targetCell.font = {
    ...(cloneStyle(referenceCell?.font) || {}),
    name: referenceCell?.font?.name || "Calibri",
    size: referenceCell?.font?.size || 11,
    bold: false,
    underline: false,
    color: { argb: "FF000000" },
  };

  targetCell.alignment = {
    ...(cloneStyle(referenceCell?.alignment) || {}),
    horizontal: "center",
    vertical: "middle",
  };
}

export async function mergeExcel() {
  try {
    const timestamp = dayjs().format(DATE_FORMAT);
    const outputDir = getFinalReportDir();

    await fs.promises.mkdir(outputDir, {
      recursive: true,
    });

    const outputFile = path.join(
      outputDir,
      `${timestamp}_WageList_FTO_Report_With_Panchayat.xlsx`,
    );

    const rawJson = await fs.promises.readFile(JSON_FILE, "utf8");
    const jsonData = JSON.parse(rawJson);
    const lookup = createLookup(jsonData);

    const sourceWorkbook = new ExcelJS.Workbook();
    await sourceWorkbook.xlsx.readFile(EXCEL_FILE);

    const sourceSheet = sourceWorkbook.worksheets[0];

    const targetWorkbook = new ExcelJS.Workbook();
    const targetSheet = targetWorkbook.addWorksheet(sourceSheet.name);

    //------------------------------------------
    // Read Header Row
    //------------------------------------------
    const headerRow = sourceSheet.getRow(1);
    const headerMap = [];

    headerRow.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      const { text } = extractCellTextAndUrl(cell.value);
      headerMap.push({
        name: text,
        index: columnNumber,
      });
    });

    //------------------------------------------
    // Build Output Structure
    //------------------------------------------
    const outputColumns = [];
    let ftoSourceColIndex = 4;

    for (const header of headerMap) {
      if (config.columnsToSkip.includes(header.name)) {
        continue;
      }

      outputColumns.push(header);

      if (header.name === "FTO No.") {
        ftoSourceColIndex = header.index;

        outputColumns.push({
          name: "Block Name",
          inserted: true,
        });

        outputColumns.push({
          name: "Panchayat Name",
          inserted: true,
        });
      }
    }

    //------------------------------------------
    // Copy All Rows
    //------------------------------------------
    let targetRowNumber = 1;

    sourceSheet.eachRow(
      { includeEmpty: true },
      (sourceRow, sourceRowNumber) => {
        if (shouldSkipRow(sourceRowNumber)) {
          return;
        }

        const targetRow = targetSheet.getRow(targetRowNumber++);
        let targetColumnNumber = 1;

        for (const column of outputColumns) {
          if (column.inserted) {
            const targetCell = targetRow.getCell(targetColumnNumber++);
            const styleRef = sourceRow.getCell(ftoSourceColIndex);

            if (sourceRowNumber === 1) {
              targetCell.value = column.name;
              targetCell.style = cloneStyle(styleRef.style);
              if (styleRef.font) targetCell.font = cloneStyle(styleRef.font);
              if (styleRef.fill) targetCell.fill = cloneStyle(styleRef.fill);
              if (styleRef.border)
                targetCell.border = cloneStyle(styleRef.border);
              if (styleRef.alignment) {
                targetCell.alignment = cloneStyle(styleRef.alignment);
              }
              continue;
            }

            const ftoCell = sourceRow.getCell(ftoSourceColIndex);
            const { text: ftoNo } = extractCellTextAndUrl(ftoCell.value);
            const match = lookup.get(normalizeFto(ftoNo));

            // Plain string only (no hyperlink) for Block Name and Panchayat Name
            targetCell.value =
              column.name === "Block Name"
                ? match?.blockName || ""
                : match?.panchayatName || "";

            applyPlainTextStyle(targetCell, sourceRow.getCell(1));
            continue;
          }

          const sourceCell = sourceRow.getCell(column.index);
          const targetCell = targetRow.getCell(targetColumnNumber++);

          targetCell.style = cloneStyle(sourceCell.style);
          if (sourceCell.font) targetCell.font = cloneStyle(sourceCell.font);
          if (sourceCell.fill) targetCell.fill = cloneStyle(sourceCell.fill);
          if (sourceCell.border)
            targetCell.border = cloneStyle(sourceCell.border);
          if (sourceCell.alignment) {
            targetCell.alignment = cloneStyle(sourceCell.alignment);
          }
          if (sourceCell.note) {
            targetCell.note = sourceCell.note;
          }

          // Header row
          if (sourceRowNumber === 1) {
            targetCell.value = column.name;
            continue;
          }

          const { text: rawText, url: rawUrl } = extractCellTextAndUrl(
            sourceCell.value,
          );

          // Format Amount(In Rs.) & Total Processed Amount(In Rs.) as numbers with #,##0.00
          if (config.amountColumns.has(column.name)) {
            const numericVal = toNumberOrBlank(rawText, 2);
            targetCell.value = numericVal;
            if (typeof numericVal === "number") {
              targetCell.numFmt = "#,##0.00";
            }
            continue;
          }

          // Preserve hyperlink only on FTO No.
          if (column.name === "FTO No.") {
            const linkOrText = toHyperlinkOrText(rawText, rawUrl);
            targetCell.value = linkOrText;
            if (
              linkOrText &&
              typeof linkOrText === "object" &&
              linkOrText.hyperlink
            ) {
              targetCell.font = {
                ...(cloneStyle(sourceCell.font) || {}),
                name: sourceCell.font?.name || "Calibri",
                size: sourceCell.font?.size || 11,
                underline: true,
                color: { argb: "FF0563C1" },
              };
            }
            continue;
          }

          // Keep remaining columns (SNo, District Code, Block Code, Signatory Date) clean
          if (column.name === "SNo") {
            targetCell.value = toNumberOrBlank(rawText);
          } else {
            targetCell.value = rawText;
          }
        }
      },
    );

    //------------------------------------------
    // Column Widths
    //------------------------------------------
    let targetColIndex = 1;

    for (const column of outputColumns) {
      if (column.inserted) {
        targetSheet.getColumn(targetColIndex).width =
          column.name === "Block Name"
            ? config.blockColumnWidth
            : config.panchayatColumnWidth;
        targetColIndex++;
        continue;
      }

      const width = sourceSheet.getColumn(column.index).width;
      targetSheet.getColumn(targetColIndex).width = width;
      targetColIndex++;
    }

    //------------------------------------------
    // Row Heights
    //------------------------------------------
    let targetHeightRow = 1;

    sourceSheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      if (shouldSkipRow(rowNumber)) {
        return;
      }

      if (row.height) {
        targetSheet.getRow(targetHeightRow).height = row.height;
      }

      targetHeightRow++;
    });

    //------------------------------------------
    // Freeze Header
    //------------------------------------------
    targetSheet.views = [
      {
        state: "frozen",
        ySplit: 1,
      },
    ];

    //------------------------------------------
    // Save
    //------------------------------------------
    await targetWorkbook.xlsx.writeFile(outputFile);
    logger.info(`File created: [${outputFile}]`);
    return outputFile;
  } catch (error) {
    logger.error(`Failed to merge Excel report: ${error.message}`);
    throw error;
  }
}
