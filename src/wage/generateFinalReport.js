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

const SHEET_NAME = FINAL_REPORT_FILE_DETAILS.REQUIRED_SHEETS[0];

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
  fill: { fgColor: { rgb: "1E3A5F" } },
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
  border: thinBorder,
};

function normalizeFto(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();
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

function getGroupRowBorder(isFirstInGroup, isLastInGroup) {
  if (isFirstInGroup && isLastInGroup) {
    return {
      ...thinBorder,
      top: groupTopBorder.top,
      bottom: groupBottomBorder.bottom,
    };
  }
  if (isFirstInGroup) {
    return groupTopBorder;
  }
  if (isLastInGroup) {
    return groupBottomBorder;
  }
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

function buildFtoGroups(sourceSheet, startRow, endRow, ftoSourceColIndex) {
  const dataRowNumbers = [];
  for (let r = startRow; r <= endRow; r++) {
    if (r === 1 || shouldSkipRow(r)) continue;
    dataRowNumbers.push(r);
  }

  const groups = [];
  for (const rowNumber of dataRowNumbers) {
    const ftoCellRef = XLSX.utils.encode_cell({
      r: rowNumber - 1,
      c: ftoSourceColIndex - 1,
    });
    const { text: ftoNo } = extractCellTextAndUrl(sourceSheet[ftoCellRef]);
    const key = normalizeFto(ftoNo) || `__ROW_${rowNumber}`;

    const prevGroup = groups[groups.length - 1];
    if (prevGroup && prevGroup.key === key && normalizeFto(ftoNo)) {
      prevGroup.rowNumbers.push(rowNumber);
    } else {
      groups.push({ key, rowNumbers: [rowNumber] });
    }
  }

  return groups;
}

function buildSheetJsWorksheet(sourceSheet, lookup) {
  const range = XLSX.utils.decode_range(sourceSheet["!ref"] || "A1:A1");
  const startRow = range.s.r + 1; // 1-based row number
  const endRow = range.e.r + 1;
  const startCol = range.s.c + 1; // 1-based column number
  const endCol = range.e.c + 1;

  //------------------------------------------
  // Read Header Row (Row 1)
  //------------------------------------------
  const headerMap = [];
  for (let colNum = startCol; colNum <= endCol; colNum++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c: colNum - 1 });
    const { text } = extractCellTextAndUrl(sourceSheet[cellRef]);
    headerMap.push({
      name: text,
      index: colNum,
    });
  }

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

  const ws = {};
  const merges = [];
  const rowHeights = [{ hpt: 30 }];
  const sourceRowsMeta = sourceSheet["!rows"] || [];

  // Write Header Row (Row 1)
  if (startRow <= endRow) {
    const headerMeta = sourceRowsMeta[0];
    rowHeights[0] = headerMeta?.hpt
      ? { hpt: Math.max(headerMeta.hpt, 30) }
      : { hpt: 30 };

    outputColumns.forEach((column, cIdx) => {
      const targetCellRef = XLSX.utils.encode_cell({ r: 0, c: cIdx });
      ws[targetCellRef] = {
        v: column.name,
        t: "s",
        s: headerStyle,
      };
    });
  }

  //------------------------------------------
  // Populate Rows Grouped by FTO
  //------------------------------------------
  const groups = buildFtoGroups(
    sourceSheet,
    startRow,
    endRow,
    ftoSourceColIndex,
  );
  let targetRowNumber = 2;

  groups.forEach((group, groupIdx) => {
    const groupBgRgb = groupIdx % 2 === 0 ? "F8FAFC" : "EEF2F6";
    const groupStartRowIdx = targetRowNumber - 1;

    group.rowNumbers.forEach((sourceRowNumber, idxInGroup) => {
      const isFirstInGroup = idxInGroup === 0;
      const isLastInGroup = idxInGroup === group.rowNumbers.length - 1;
      const cellBorder = getGroupRowBorder(isFirstInGroup, isLastInGroup);

      const rIdx = targetRowNumber++ - 1;
      let targetColumnNumber = 1;

      const ftoSourceCellRef = XLSX.utils.encode_cell({
        r: sourceRowNumber - 1,
        c: ftoSourceColIndex - 1,
      });
      const ftoSourceCell = sourceSheet[ftoSourceCellRef];

      for (const column of outputColumns) {
        const cIdx = targetColumnNumber - 1;
        const targetCellRef = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });

        if (column.inserted) {
          targetColumnNumber++;

          const { text: ftoNo } = extractCellTextAndUrl(ftoSourceCell);
          const match = lookup.get(normalizeFto(ftoNo));
          const insertedVal =
            column.name === "Block Name"
              ? match?.blockName || ""
              : match?.panchayatName || "";

          ws[targetCellRef] = {
            v: isFirstInGroup ? insertedVal : "",
            t: "s",
            s: createDataCellStyle({
              bgRgb: groupBgRgb,
              border: cellBorder,
              align: column.name === "Panchayat Name" ? "left" : "center",
              wrapText: column.name === "Panchayat Name",
            }),
          };
          continue;
        }

        const sourceCellRef = XLSX.utils.encode_cell({
          r: sourceRowNumber - 1,
          c: column.index - 1,
        });
        const sourceCell = sourceSheet[sourceCellRef];
        targetColumnNumber++;

        const { text: rawText, url: rawUrl } =
          extractCellTextAndUrl(sourceCell);

        // Format Amount(In Rs.) & Total Processed Amount(In Rs.) as numbers with #,##0.00
        if (config.amountColumns.has(column.name)) {
          const numericVal = toNumberOrBlank(rawText, 2);
          const isNum = typeof numericVal === "number";
          ws[targetCellRef] = {
            v: numericVal,
            t: isNum ? "n" : "s",
            ...(isNum ? { z: "#,##0.00" } : {}),
            s: createDataCellStyle({
              bgRgb: groupBgRgb,
              border: cellBorder,
              align: "right",
              bold: true,
            }),
          };
          continue;
        }

        // Preserve hyperlink only on FTO No.
        if (column.name === "FTO No.") {
          const hasLink = Boolean(rawText && rawUrl);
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
          continue;
        }

        if (column.name === "SNo") {
          const numVal = toNumberOrBlank(rawText);
          const isNum = typeof numVal === "number";
          ws[targetCellRef] = {
            v: numVal,
            t: isNum ? "n" : "s",
            s: createDataCellStyle({
              bgRgb: groupBgRgb,
              border: cellBorder,
              align: "center",
              bold: true,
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
            }),
          };
        }
      }

      const srcRowMeta = sourceRowsMeta[sourceRowNumber - 1];
      rowHeights[rIdx] = srcRowMeta?.hpt
        ? { hpt: Math.max(srcRowMeta.hpt, 21) }
        : { hpt: 21 };
    });

    const groupEndRowIdx = targetRowNumber - 2;
    if (groupEndRowIdx > groupStartRowIdx) {
      outputColumns.forEach((col, cIdx) => {
        if (col.inserted) {
          merges.push({
            s: { r: groupStartRowIdx, c: cIdx },
            e: { r: groupEndRowIdx, c: cIdx },
          });
        }
      });
    }
  });

  //------------------------------------------
  // Column Widths
  //------------------------------------------
  const sourceColsMeta = sourceSheet["!cols"] || [];
  const cols = [];

  for (const column of outputColumns) {
    if (column.inserted) {
      cols.push({
        wch:
          column.name === "Block Name"
            ? config.blockColumnWidth
            : config.panchayatColumnWidth,
      });
      continue;
    }

    const srcCol = sourceColsMeta[column.index - 1];
    if (srcCol?.wch) {
      cols.push({ wch: Math.max(srcCol.wch, 14) });
    } else if (srcCol?.wpx) {
      cols.push({ wpx: srcCol.wpx });
    } else {
      cols.push({ wch: 16 });
    }
  }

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

  //------------------------------------------
  // Freeze Header Row
  //------------------------------------------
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

    const rawJson = await fs.promises.readFile(JSON_FILE, "utf8");
    const jsonData = JSON.parse(rawJson);
    const lookup = createLookup(jsonData);

    const sourceWorkbook = XLSX.readFile(EXCEL_FILE, {
      cellStyles: true,
      cellNF: true,
    });
    const sourceSheetName = sourceWorkbook.SheetNames[0];
    const sourceSheet = sourceWorkbook.Sheets[sourceSheetName];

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
