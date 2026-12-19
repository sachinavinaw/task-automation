import XLSX from "xlsx-js-style";
import path from "path";
import fs from "fs";

import { FINAL_REPORT_FILE_DETAILS } from "../../config/config.js";
import {
  getExcelDir,
  getJSONDir,
  getFinalReportFileDetails,
} from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";

const SHEET_NAME = FINAL_REPORT_FILE_DETAILS.REQUIRED_SHEETS[1];

const EXCEL_FILE = path.join(getExcelDir(), "MaterialList_FTO_Report.xlsx");
const JSON_FILE = path.join(
  getJSONDir(),
  "MaterialList_FTO_Report_With_Details.json",
);

const config = {
  rowsToSkip: [2],
  columnsToSkip: [],
  columnWidths: {
    "Voucher No": 18,
    "Reference No": 34,
    Amount: 16,
  },
};

const thinBorder = {
  top: { style: "thin", color: { rgb: "D1D5DB" } },
  bottom: { style: "thin", color: { rgb: "D1D5DB" } },
  left: { style: "thin", color: { rgb: "D1D5DB" } },
  right: { style: "thin", color: { rgb: "D1D5DB" } },
};

const groupTopBorder = {
  ...thinBorder,
  top: { style: "medium", color: { rgb: "475569" } },
};

const groupBottomBorder = {
  ...thinBorder,
  bottom: { style: "medium", color: { rgb: "475569" } },
};

const headerStyle = {
  font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
  fill: { fgColor: { rgb: "1E3A5F" } }, // Deep Navy
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: thinBorder,
};

function normalizeFto(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
}

function toCleanUrl(urlVal) {
  const cleanUrl =
    urlVal !== null && urlVal !== undefined ? String(urlVal).trim() : "";
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return "";
  }
  try {
    return new URL(cleanUrl).toString();
  } catch {
    return "";
  }
}

function extractCellTextAndUrl(cellObj) {
  const linkUrl = toCleanUrl(cellObj?.l?.Target);

  if (!cellObj || cellObj.v === null || cellObj.v === undefined) {
    return { text: "", url: linkUrl };
  }

  if (Array.isArray(cellObj.r)) {
    const text = cellObj.r.map((part) => part.t || "").join("");
    return { text: text.trim(), url: linkUrl };
  }

  return {
    text: String(cellObj.w ?? cellObj.v ?? "").trim(),
    url: linkUrl,
  };
}

function createLookup(jsonData) {
  const lookup = new Map();
  if (!Array.isArray(jsonData)) return lookup;

  for (const item of jsonData) {
    if (!item || !item.ftoNo) continue;

    const ml = item.materialListDetails || {};
    const details = Array.isArray(ml.details) ? ml.details : [];

    lookup.set(normalizeFto(item.ftoNo), {
      totalAmount: ml.totalAmount ?? "",
      details: details.map((d) => ({
        sNo: d.sNo ?? "",
        referenceNo: d.referenceNo ? String(d.referenceNo) : "",
        voucherNo: d.voucherNo ? String(d.voucherNo) : "",
        amount:
          d.amount !== undefined && d.amount !== null ? Number(d.amount) : "",
      })),
    });
  }

  return lookup;
}

function shouldSkipRow(rowNumber) {
  if (rowNumber === 1) return false;
  return config.rowsToSkip.includes(rowNumber);
}

function getGroupRowBorder(isFirstInGroup, isLastInGroup) {
  if (isFirstInGroup && isLastInGroup) {
    return {
      ...thinBorder,
      top: groupTopBorder.top,
      bottom: groupBottomBorder.bottom,
    };
  }
  if (isFirstInGroup) return groupTopBorder;
  if (isLastInGroup) return groupBottomBorder;
  return thinBorder;
}

function createDataCellStyle({
  bgRgb,
  border,
  align = "center",
  bold = false,
  underline = false,
  colorRgb = "0F172A",
  wrapText = false,
} = {}) {
  return {
    font: {
      name: "Calibri",
      sz: 10,
      bold,
      underline,
      color: { rgb: colorRgb },
    },
    fill: { fgColor: { rgb: bgRgb } },
    alignment: {
      horizontal: align,
      vertical: "center",
      wrapText,
    },
    border: border || thinBorder,
  };
}

function buildSheetJsWorksheet(sourceSheet, lookup) {
  const range = XLSX.utils.decode_range(sourceSheet["!ref"] || "A1:A1");
  const startRow = range.s.r + 1;
  const endRow = range.e.r + 1;
  const startCol = range.s.c + 1;
  const endCol = range.e.c + 1;

  // 1. Read Header Row & Locate FTO Column
  const headerMap = [];
  let ftoColIndex = 4;

  for (let colNum = startCol; colNum <= endCol; colNum++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c: colNum - 1 });
    const { text: colName } = extractCellTextAndUrl(sourceSheet[cellRef]);
    if (colName === "FTO No.") ftoColIndex = colNum;
    headerMap.push({ name: colName, index: colNum });
  }

  // 2. Build Output Column Structure
  const outputColumns = [];
  for (const header of headerMap) {
    if (!config.columnsToSkip.includes(header.name)) {
      outputColumns.push(header);
    }
  }
  outputColumns.push(
    { name: "Voucher No", inserted: true },
    { name: "Reference No", inserted: true },
    { name: "Amount", inserted: true },
  );

  const ws = {};
  const merges = [];
  const rowHeights = [{ hpt: 30 }];
  const sourceRowsMeta = sourceSheet["!rows"] || [];

  // 3. Populate Rows Grouped by FTO
  let targetRowNumber = 1;
  let groupIdx = 0;

  for (
    let sourceRowNumber = startRow;
    sourceRowNumber <= endRow;
    sourceRowNumber++
  ) {
    if (shouldSkipRow(sourceRowNumber)) continue;

    const srcRowMeta = sourceRowsMeta[sourceRowNumber - 1];

    // Header Row (Row 1)
    if (sourceRowNumber === 1) {
      targetRowNumber++;
      rowHeights[0] = srcRowMeta?.hpt
        ? { hpt: Math.max(srcRowMeta.hpt, 30) }
        : { hpt: 30 };

      outputColumns.forEach((col, cIdx) => {
        const targetCellRef = XLSX.utils.encode_cell({ r: 0, c: cIdx });
        ws[targetCellRef] = {
          v: col.name,
          t: "s",
          s: headerStyle,
        };
      });
      continue;
    }

    const ftoCell =
      sourceSheet[
        XLSX.utils.encode_cell({
          r: sourceRowNumber - 1,
          c: ftoColIndex - 1,
        })
      ];
    const { text: ftoNo } = extractCellTextAndUrl(ftoCell);
    const match = lookup.get(normalizeFto(ftoNo));
    const details = match?.details?.length ? match.details : [null];

    const groupStartRowIdx = targetRowNumber - 1;
    const groupBgRgb = groupIdx % 2 === 0 ? "F8FAFC" : "EEF2F6";
    groupIdx++;

    details.forEach((detailItem, detailIndex) => {
      const isFirstInGroup = detailIndex === 0;
      const isLastInGroup = detailIndex === details.length - 1;
      const cellBorder = getGroupRowBorder(isFirstInGroup, isLastInGroup);

      const rIdx = targetRowNumber++ - 1;
      rowHeights[rIdx] =
        isFirstInGroup && srcRowMeta?.hpt
          ? { hpt: Math.max(srcRowMeta.hpt, 21) }
          : { hpt: 21 };

      outputColumns.forEach((col, cIdx) => {
        const targetCellRef = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });

        if (col.inserted) {
          if (col.name === "Voucher No") {
            const val = detailItem ? String(detailItem.voucherNo) : "";
            ws[targetCellRef] = {
              v: val,
              t: "s",
              s: createDataCellStyle({
                bgRgb: groupBgRgb,
                border: cellBorder,
                align: "center",
              }),
            };
          } else if (col.name === "Reference No") {
            const val = detailItem ? String(detailItem.referenceNo) : "";
            ws[targetCellRef] = {
              v: val,
              t: "s",
              s: createDataCellStyle({
                bgRgb: groupBgRgb,
                border: cellBorder,
                align: "left",
                wrapText: Boolean(val),
              }),
            };
          } else if (col.name === "Amount") {
            const rawAmount =
              detailItem && detailItem.amount !== ""
                ? Number(detailItem.amount)
                : "";
            const isNum =
              typeof rawAmount === "number" && Number.isFinite(rawAmount);
            ws[targetCellRef] = {
              v: isNum ? rawAmount : "",
              t: isNum ? "n" : "s",
              ...(isNum ? { z: "#,##0.00" } : {}),
              s: createDataCellStyle({
                bgRgb: groupBgRgb,
                border: cellBorder,
                align: "right",
                bold: isNum,
              }),
            };
          }
          return;
        }

        const srcCell =
          sourceSheet[
            XLSX.utils.encode_cell({
              r: sourceRowNumber - 1,
              c: col.index - 1,
            })
          ];

        if (!isFirstInGroup) {
          ws[targetCellRef] = {
            v: "",
            t: "s",
            s: createDataCellStyle({
              bgRgb: groupBgRgb,
              border: cellBorder,
              align: "center",
            }),
          };
          return;
        }

        const { text: rawText, url: rawUrl } = extractCellTextAndUrl(srcCell);
        const hasLink = Boolean(rawText && rawUrl);
        const cleanedNumStr = String(rawText).replace(/,/g, "").trim();
        const isAmountCol = /amount/i.test(col.name);
        const numericVal =
          rawText !== "" && !Number.isNaN(Number(cleanedNumStr))
            ? Number(cleanedNumStr)
            : null;

        if (col.name === "FTO No.") {
          ws[targetCellRef] = {
            v: rawText,
            t: "s",
            ...(hasLink
              ? {
                  l: {
                    Target: rawUrl,
                    Tooltip: `Open FTO ${rawText} in MGNREGA portal`,
                  },
                }
              : {}),
            s: createDataCellStyle({
              bgRgb: groupBgRgb,
              border: cellBorder,
              align: "center",
              bold: true,
              underline: hasLink,
              colorRgb: hasLink ? "0563C1" : "1E293B",
            }),
          };
        } else if (
          !hasLink &&
          numericVal !== null &&
          Number.isFinite(numericVal)
        ) {
          ws[targetCellRef] = {
            v: numericVal,
            t: "n",
            ...(isAmountCol ? { z: "#,##0.00" } : {}),
            s: createDataCellStyle({
              bgRgb: groupBgRgb,
              border: cellBorder,
              align: isAmountCol ? "right" : "center",
              bold: isAmountCol || col.name === "SNo",
            }),
          };
        } else {
          ws[targetCellRef] = {
            v: rawText,
            t: "s",
            s: createDataCellStyle({
              bgRgb: groupBgRgb,
              border: cellBorder,
              align: "center",
              bold: col.name === "SNo",
            }),
          };
        }
      });
    });

    const groupEndRowIdx = targetRowNumber - 2;
    if (groupEndRowIdx > groupStartRowIdx) {
      outputColumns.forEach((col, cIdx) => {
        if (!col.inserted) {
          merges.push({
            s: { r: groupStartRowIdx, c: cIdx },
            e: { r: groupEndRowIdx, c: cIdx },
          });
        }
      });
    }
  }

  // 4. Set Column Widths
  const sourceColsMeta = sourceSheet["!cols"] || [];
  const cols = outputColumns.map((col) => {
    if (col.inserted) {
      return { wch: config.columnWidths[col.name] || 20 };
    }
    const srcCol = sourceColsMeta[col.index - 1];
    if (srcCol?.wch) return { wch: Math.max(srcCol.wch, 14) };
    if (srcCol?.wpx) return { wpx: srcCol.wpx };
    return { wch: 18 };
  });

  const lastRowIdx = Math.max(targetRowNumber - 2, 0);
  const lastColIdx = Math.max(outputColumns.length - 1, 0);

  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: lastRowIdx, c: lastColIdx },
  });

  if (merges.length > 0) {
    ws["!merges"] = merges;
  }

  if (cols.length > 0) {
    ws["!cols"] = cols;
  }

  if (rowHeights.length > 0) {
    ws["!rows"] = rowHeights;
  }

  // 5. Freeze Header Row
  ws["!views"] = [
    {
      state: "frozen",
      xSplit: 0,
      ySplit: 1,
      topLeftCell: "A2",
      activePane: "bottomLeft",
    },
  ];

  return ws;
}

export async function mergeExcel() {
  try {
    const outputFile = getFinalReportFileDetails(SHEET_NAME);
    fs.mkdirSync(path.dirname(outputFile), { recursive: true });

    const jsonData = JSON.parse(fs.readFileSync(JSON_FILE, "utf8"));
    const lookup = createLookup(jsonData);

    const sourceWorkbook = XLSX.readFile(EXCEL_FILE, {
      cellStyles: true,
      cellNF: true,
    });
    const sourceSheet = sourceWorkbook.Sheets[sourceWorkbook.SheetNames[0]];

    const ws = buildSheetJsWorksheet(sourceSheet, lookup);

    const fileExists = fs.existsSync(outputFile);
    const wb = fileExists
      ? XLSX.readFile(outputFile, {
          cellStyles: true,
          cellNF: true,
        })
      : XLSX.utils.book_new();

    if (wb.SheetNames.includes(SHEET_NAME)) {
      wb.Sheets[SHEET_NAME] = ws;
    } else {
      XLSX.utils.book_append_sheet(wb, ws, SHEET_NAME);
    }

    XLSX.writeFile(wb, outputFile);
    logger.info(
      `File ${fileExists ? "updated" : "created"}: [${outputFile}] (sheet: [${SHEET_NAME}])`,
    );
    return outputFile;
  } catch (error) {
    logger.error(`Failed to merge Excel report: ${error.message}`);
    throw error;
  }
}

mergeExcel().catch((err) => {
  logger.error(err);
  process.exitCode = 1;
});
