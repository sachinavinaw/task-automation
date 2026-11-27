import fs from "fs";
import path from "path";
import ExcelJS from "exceljs";
import dayjs from "dayjs";

import {
  ACTIVE_FTO_REPORT,
  DATE_FORMAT,
  getJSONDir,
  getFinalReportDir,
} from "../../config/config.js";
import { logger } from "../../utils/logger.js";

const targetBlockName = ACTIVE_FTO_REPORT.BLOCK_NAME;
const targetFinancialYear = ACTIVE_FTO_REPORT.FINACIAL_YEAR;

const jsonDir = getJSONDir();
const finalReportDir = getFinalReportDir();

const ftoFilePath = path.join(
  jsonDir,
  "MaterialList_FTO_Report_With_Details.json",
);

const financialFilePath = path.join(
  jsonDir,
  "MaterialList_financial_Release_Data.json",
);

const finalReportFile = path.join(
  finalReportDir,
  `${dayjs().format(DATE_FORMAT)}-MaterialList_Panchayat_FTO_Financial_Report.xlsx`,
);

function toNumberOrBlank(val, maxDecimals = null) {
  if (val === null || val === undefined || val === "") {
    return "";
  }
  var num = Number(String(val).replace(/,/g, "").trim());
  if (!Number.isFinite(num)) {
    return val;
  }
  if (typeof maxDecimals === "number") {
    var factor = Math.pow(10, maxDecimals);
    return Math.round((num + Number.EPSILON) * factor) / factor;
  }
  return num;
}

function compareBillNoAsc(a, b) {
  var billA =
    a && a.billNo !== null && a.billNo !== undefined
      ? String(a.billNo).trim()
      : "";
  var billB =
    b && b.billNo !== null && b.billNo !== undefined
      ? String(b.billNo).trim()
      : "";
  return billA.localeCompare(billB, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function toHyperlinkOrText(textVal, urlVal) {
  var displayText =
    textVal !== null && textVal !== undefined ? String(textVal).trim() : "";
  var cleanUrl =
    urlVal !== null && urlVal !== undefined ? String(urlVal).trim() : "";

  if (!displayText || !/^https?:\/\//i.test(cleanUrl)) {
    return displayText;
  }

  try {
    var parsedUrl = new URL(cleanUrl);
    return {
      text: displayText,
      hyperlink: parsedUrl.toString(),
    };
  } catch {
    return displayText;
  }
}

function mergeAndExportWithExcelJS(financialData, ftoData, fileName, callback) {
  var outputFileName = fileName || "Merged_Material_Report.xlsx";
  var ftoByVoucher = {};

  var i, j, k;
  var ftoItem, detailsList, detail, voucherKey;
  var panchayat, expList, sortedExpList, uniqueExpList, exp;
  var matchedFto, ftoRowsToEmit, ftoEntry;
  var panchayatStartRow, panchayatEndRow, expStartRow, expEndRow, colIdx;
  var seenWorkCodes = {};
  var maxFtoNoLen = "FTO No".length;
  var maxFtoRefLen = "FTO Reference No".length;

  // Normalize arrays in case an object wrapper was passed
  if (financialData && !Array.isArray(financialData) && financialData.data) {
    financialData = financialData.data;
  }
  if (ftoData && !Array.isArray(ftoData) && ftoData.data) {
    ftoData = ftoData.data;
  }

  financialData = Array.isArray(financialData) ? financialData : [];
  ftoData = Array.isArray(ftoData) ? ftoData : [];

  // Step 1: Group FTO details by voucherNo
  for (i = 0; i < ftoData.length; i++) {
    ftoItem = ftoData[i] || {};
    detailsList =
      (ftoItem.materialListDetails && ftoItem.materialListDetails.details) ||
      ftoItem.details ||
      [];

    for (j = 0; j < detailsList.length; j++) {
      detail = detailsList[j] || {};
      if (!detail.voucherNo) {
        continue;
      }

      voucherKey = String(detail.voucherNo).trim().toLowerCase();
      if (!voucherKey) {
        continue;
      }

      if (!ftoByVoucher[voucherKey]) {
        ftoByVoucher[voucherKey] = [];
      }

      ftoByVoucher[voucherKey].push({
        ftoNo: ftoItem.ftoNo ? String(ftoItem.ftoNo).trim() : "",
        ftoLink: ftoItem.ftoLink ? String(ftoItem.ftoLink).trim() : "",
        referenceNo: detail.referenceNo
          ? String(detail.referenceNo).trim()
          : "",
        ftoAmount: detail.amount !== undefined ? detail.amount : "",
        ftoPanchayatName: detail.panchayatName
          ? String(detail.panchayatName).trim()
          : "",
      });
    }
  }

  // Step 2: Create Workbook and Worksheet
  var workbook = new ExcelJS.Workbook();
  var worksheet = workbook.addWorksheet("Merged Data");

  worksheet.columns = [
    { header: "S.No", key: "sNo", width: 8 },
    { header: "Panchayat Name", key: "panchayatName", width: 25 },
    { header: "On Material \n(in Lakhs)", key: "onMaterial", width: 15 },
    { header: "Tax (Panchayat)\n (in Lakhs)", key: "panchayatTax", width: 16 },
    { header: "FTO No", key: "ftoNo", width: 32 },
    { header: "FTO Reference No", key: "ftoRefNo", width: 22 },
    { header: "FTO Amount", key: "ftoAmount", width: 15 },
    { header: "Work Code", key: "workCode", width: 32 },
    { header: "Voucher No", key: "voucherNo", width: 17.3 },
    { header: "Bill No", key: "billNo", width: 18 },
    { header: "Bill Date", key: "billDate", width: 14 },
    { header: "Payment Date", key: "paymentDate", width: 14 },
    { header: "Bill Amount", key: "billAmount", width: 15 },
    { header: "Bill Taxes", key: "billTaxes", width: 14 },
    { header: "Total Cash Payment", key: "totalCashPayment", width: 18 },
  ];

  // Format Header Row matching sample workbook
  var headerRow = worksheet.getRow(1);
  headerRow.height = 30;
  headerRow.eachCell(function (cell, colNumber) {
    cell.font = {
      name: "Calibri",
      size: 11,
      bold: true,
      color: { argb: "FFFFFFFF" },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF2F5597" },
    };
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: colNumber === 3 || colNumber === 4,
    };
  });

  // Step 3: Merge financial release data with matching FTO records (unique Work Code, one row per FTO)
  for (i = 0; i < financialData.length; i++) {
    panchayat = financialData[i] || {};
    expList =
      (panchayat.expenditures && panchayat.expenditures.expenditureDetails) ||
      panchayat.expenditureDetails ||
      [];

    if (expList.length === 0) {
      continue;
    }

    // Sort billNo ascending, then retain only unique Work Code rows
    sortedExpList = expList.slice().sort(compareBillNoAsc);
    uniqueExpList = [];

    for (j = 0; j < sortedExpList.length; j++) {
      exp = sortedExpList[j] || {};
      var rawWorkCode = exp.workCode ? String(exp.workCode).trim() : "";
      var workCodeKey = rawWorkCode.toLowerCase();

      if (workCodeKey) {
        if (seenWorkCodes[workCodeKey]) {
          continue;
        }
        seenWorkCodes[workCodeKey] = true;
      }

      uniqueExpList.push(exp);
    }

    if (uniqueExpList.length === 0) {
      continue;
    }

    panchayatStartRow = worksheet.rowCount + 1;

    for (j = 0; j < uniqueExpList.length; j++) {
      exp = uniqueExpList[j] || {};
      voucherKey = exp.voucherNo
        ? String(exp.voucherNo).trim().toLowerCase()
        : "";
      matchedFto = voucherKey ? ftoByVoucher[voucherKey] || [] : [];

      ftoRowsToEmit = matchedFto.length > 0 ? matchedFto : [null];
      expStartRow = worksheet.rowCount + 1;

      for (k = 0; k < ftoRowsToEmit.length; k++) {
        ftoEntry = ftoRowsToEmit[k];
        var isFirstPanchayatRow = j === 0 && k === 0;
        var isFirstExpRow = k === 0;

        var ftoNoCellValue = ftoEntry
          ? toHyperlinkOrText(ftoEntry.ftoNo, ftoEntry.ftoLink)
          : "";
        var ftoRefCellValue = ftoEntry ? ftoEntry.referenceNo || "" : "";
        var ftoAmtCellValue =
          ftoEntry && ftoEntry.ftoAmount !== ""
            ? toNumberOrBlank(ftoEntry.ftoAmount, 2)
            : "";

        var ftoNoDisplayText =
          ftoNoCellValue && typeof ftoNoCellValue === "object"
            ? ftoNoCellValue.text || ""
            : String(ftoNoCellValue || "");
        var ftoRefDisplayText = String(ftoRefCellValue || "");

        if (ftoNoDisplayText.length > maxFtoNoLen) {
          maxFtoNoLen = ftoNoDisplayText.length;
        }
        if (ftoRefDisplayText.length > maxFtoRefLen) {
          maxFtoRefLen = ftoRefDisplayText.length;
        }

        var billNoCellValue = isFirstExpRow
          ? toHyperlinkOrText(exp.billNo, exp.link)
          : null;

        var addedRow = worksheet.addRow({
          sNo: isFirstPanchayatRow ? toNumberOrBlank(panchayat.sNo) : null,
          panchayatName: isFirstPanchayatRow
            ? panchayat.panchayatName || ""
            : null,
          onMaterial: isFirstPanchayatRow
            ? toNumberOrBlank(panchayat.onMaterial)
            : null,
          panchayatTax: isFirstPanchayatRow
            ? toNumberOrBlank(panchayat.tax)
            : null,
          ftoNo: ftoNoCellValue,
          ftoRefNo: ftoRefCellValue,
          ftoAmount: ftoAmtCellValue,
          workCode: isFirstExpRow ? exp.workCode || "" : null,
          voucherNo: isFirstExpRow ? exp.voucherNo || "" : null,
          billNo: billNoCellValue,
          billDate: isFirstExpRow ? exp.billDate || "" : null,
          paymentDate: isFirstExpRow ? exp.paymentDate || "" : null,
          billAmount: isFirstExpRow ? toNumberOrBlank(exp.amount, 2) : null,
          billTaxes: isFirstExpRow ? toNumberOrBlank(exp.taxes, 2) : null,
          totalCashPayment: isFirstExpRow
            ? toNumberOrBlank(exp.totalCashPayment, 2)
            : null,
        });

        // Keep all cell values vertically in the middle
        addedRow.eachCell(function (cell) {
          cell.alignment = {
            ...(cell.alignment || {}),
            vertical: "middle",
          };
        });

        ["billNo", "ftoNo"].forEach(function (linkKey) {
          var linkCell = addedRow.getCell(linkKey);
          if (
            linkCell.value &&
            typeof linkCell.value === "object" &&
            linkCell.value.hyperlink
          ) {
            linkCell.font = {
              name: "Calibri",
              size: 11,
              underline: true,
              color: { argb: "FF0563C1" },
            };
          }
        });

        ["billAmount", "billTaxes", "totalCashPayment", "ftoAmount"].forEach(
          function (key) {
            var cell = addedRow.getCell(key);
            if (typeof cell.value === "number") {
              cell.numFmt = "#,##0.00";
            }
          },
        );
      }

      expEndRow = worksheet.rowCount;

      // Vertically merge Expenditure/Bill columns (Cols 8-15) across multi-FTO rows
      if (expEndRow > expStartRow) {
        for (colIdx = 8; colIdx <= 15; colIdx++) {
          worksheet.mergeCells(expStartRow, colIdx, expEndRow, colIdx);
        }
      }
    }

    panchayatEndRow = worksheet.rowCount;

    // Vertically merge & center Panchayat columns (Cols 1-4: S.No, Panchayat Name, On Material, Tax)
    for (colIdx = 1; colIdx <= 4; colIdx++) {
      if (panchayatEndRow > panchayatStartRow) {
        worksheet.mergeCells(
          panchayatStartRow,
          colIdx,
          panchayatEndRow,
          colIdx,
        );
      }
      worksheet.getCell(panchayatStartRow, colIdx).alignment = {
        horizontal: "center",
        vertical: "middle",
      };
    }
  }

  // Adjust FTO No and FTO Reference No column widths based on content
  worksheet.getColumn("ftoNo").width = Math.min(
    Math.max(maxFtoNoLen + 4, 32),
    60,
  );
  worksheet.getColumn("ftoRefNo").width = Math.min(
    Math.max(maxFtoRefLen + 4, 22),
    50,
  );

  // Diagnostic check if no data rows were added
  if (worksheet.rowCount <= 1) {
    logger.warn("No data rows added. Inspect sample inputs below:");
    logger.log("financialData[0]:", financialData[0]);
    logger.log("ftoData[0]:", ftoData[0]);
  }

  // Step 4: Save / Download
  if (typeof window === "undefined") {
    var resolvedOutputPath = path.resolve(outputFileName);
    fs.mkdirSync(path.dirname(resolvedOutputPath), { recursive: true });
    workbook.xlsx
      .writeFile(resolvedOutputPath)
      .then(function () {
        if (callback) {
          callback(null, resolvedOutputPath);
        }
      })
      .catch(function (err) {
        if (callback) {
          callback(err);
        }
      });
  } else {
    workbook.xlsx
      .writeBuffer()
      .then(function (buffer) {
        var blob = new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        var url = window.URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = outputFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);

        if (callback) {
          callback(null, outputFileName);
        }
      })
      .catch(function (err) {
        if (callback) {
          callback(err);
        }
      });
  }
}

function runMergeFromFiles(outputFileName) {
  try {
    var financialRaw = fs.readFileSync(financialFilePath, "utf8");
    var ftoRaw = fs.readFileSync(ftoFilePath, "utf8");

    var financialJson = JSON.parse(financialRaw);
    var ftoJson = JSON.parse(ftoRaw);

    mergeAndExportWithExcelJS(
      financialJson,
      ftoJson,
      outputFileName,
      function (err, file) {
        if (err) {
          console.error("Export failed:", err);
        } else {
          console.log("Exported successfully:", file);
        }
      },
    );
  } catch (err) {
    logger.error("Failed to read or parse input JSON files:", err);
  }
}

runMergeFromFiles(finalReportFile);
