import XLSX from "xlsx-js-style";
import fs from "fs";
import path from "path";

import { FINAL_REPORT_FILE_DETAILS } from "../../config/config.js";
import {
  getExcelDir,
  getJSONDir,
  getFinalReportFileDetails,
} from "../../utils/pathUtils.js";
import { logger } from "../../utils/logger.js";

const SHEET_NAME = FINAL_REPORT_FILE_DETAILS.REQUIRED_SHEETS[2];

/**
 * Extracts FTO-level rows (and the Total row) from SemiSkilledList_FTO_Report.xlsx
 * keyed by FTO No. so they can be merged with transaction details on a single sheet.
 */
const parseFtoReportLookup = (ftoReportFilePath) => {
  const wb = XLSX.readFile(ftoReportFilePath, {
    cellStyles: true,
    cellNF: true,
  });
  const sheetName = wb.SheetNames.includes("FTO Report")
    ? "FTO Report"
    : wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];

  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
  const byFtoNo = new Map();
  let totalRow = null;

  // Data rows start at index 2 (Row 1 = column names, Row 2 = column numbers 1..14)
  for (let r = 2; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell).trim() === "")) continue;

    if (
      String(row[1] || "")
        .trim()
        .toLowerCase() === "total"
    ) {
      totalRow = row;
      continue;
    }

    const ftoNo = String(row[3] || "").trim();
    const linkCellRef = XLSX.utils.encode_cell({ r, c: 3 });
    const ftoLink = ws[linkCellRef]?.l?.Target || "";

    if (ftoNo) {
      byFtoNo.set(ftoNo, {
        sno: row[0],
        districtCode: row[1],
        blockCode: row[2],
        ftoNo,
        ftoLink,
        financialInstitution: row[4],
        signatoryDate: row[5],
        noOfTransaction: row[6],
        amountInRs: row[7],
        noOfTxnProcessed: row[8],
        amountProcessedInRs: row[9],
        noOfTxnRejected: row[10],
        amountRejectedInRs: row[11],
        totalProcessedAmountInRs: row[12],
        noOfInvalidAccount: row[13],
      });
    }
  }

  return { byFtoNo, totalRow };
};

/**
 * Generates/updates the Excel report merging FTO Report summary columns
 * (with preserved FTO hyperlinks and vertical grouping) and clubbed FTO Transaction Details
 * into the configured sheet.
 */
export const mergeExcel = () => {
  const outputFile = getFinalReportFileDetails(SHEET_NAME);
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });

  const inputJsonPath = path.join(
    getJSONDir(),
    "SemiSkilledList_FTO_Report_With_Details.json",
  );
  const ftoReportFilePath = path.join(
    getExcelDir(),
    "SemiSkilledList_FTO_Report.xlsx",
  );

  const fileExists = fs.existsSync(outputFile);

  const { byFtoNo, totalRow } = parseFtoReportLookup(ftoReportFilePath);
  const ftoRecords = JSON.parse(fs.readFileSync(inputJsonPath, "utf-8"));

  // Combined Headers: FTO Report Columns (0..13) + Transaction Detail Columns (14..34)
  const headers = [
    // FTO Report Columns
    "FTO S.No.",
    "District Code",
    "Block Code",
    "FTO No. (Click to Open)",
    "Financial Institution",
    "Signatory Date",
    "No. of Transactions",
    "FTO Amount (₹)",
    "Txns Processed",
    "Amount Processed (₹)",
    "Txns Rejected",
    "Amount Rejected (₹)",
    "Total Processed Amount (₹)",
    "Invalid Accounts",
    // Transaction Details Columns
    "Txn S.No.",
    "Block Name",
    "Panchayat Name",
    "Panchayat Code",
    "Job Card No.",
    "Reference No.",
    "Transaction Date",
    "Applicant Name",
    "Wagelist No.",
    "Primary Account Holder",
    "Bank Code",
    "IFSC Code",
    "Amount To Be Credited (₹)",
    "Credit Amount (₹)",
    "Status",
    "Processed Date",
    "Bank/Co-op/PO Processed Date",
    "UTR No.",
    "Rejection Reason",
    "Paid In Account (ABP)",
    "Paid In Bank (ABP)",
  ];

  const FTO_COL_COUNT = 14; // Columns 0..13 are merged vertically per FTO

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

  // Distinct header colors to visually separate FTO Summary vs. Worker Transactions
  const ftoHeaderStyle = {
    font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "1E3A5F" } }, // Deep Navy
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: thinBorder,
  };

  const txnHeaderStyle = {
    font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "0F766E" } }, // Deep Teal
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: thinBorder,
  };

  const ws = {};
  const merges = [];
  const rowHeights = [{ hpt: 32 }];

  // Write Header Row
  headers.forEach((header, colIdx) => {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c: colIdx });
    ws[cellRef] = {
      v: header,
      t: "s",
      s: colIdx < FTO_COL_COUNT ? ftoHeaderStyle : txnHeaderStyle,
    };
  });

  const toNumOrEmpty = (val) =>
    val !== "" && val != null && !Number.isNaN(Number(val)) ? Number(val) : "";

  let currentRow = 1;

  ftoRecords.forEach((fto, ftoIdx) => {
    const ftoNo = String(fto.ftoNo || "").trim();
    const reportMeta = byFtoNo.get(ftoNo) || {};
    const resolvedLink = fto.ftoLink || reportMeta.ftoLink || "";

    const txns =
      Array.isArray(fto.transactionDetails) && fto.transactionDetails.length > 0
        ? fto.transactionDetails
        : [{}];

    const startRow = currentRow;
    const endRow = currentRow + txns.length - 1;

    // Alternating subtle background tint per FTO group
    const ftoGroupBgRgb = ftoIdx % 2 === 0 ? "F8FAFC" : "EEF2F6";
    const txnGroupBgRgb = ftoIdx % 2 === 0 ? "FFFFFF" : "F1F5F9";

    txns.forEach((txn, txnIdx) => {
      const isFirstInGroup = txnIdx === 0;
      const isLastInGroup = txnIdx === txns.length - 1;

      const cellBorder =
        isFirstInGroup && isLastInGroup
          ? {
              ...thinBorder,
              top: groupTopBorder.top,
              bottom: groupBottomBorder.bottom,
            }
          : isFirstInGroup
            ? groupTopBorder
            : isLastInGroup
              ? groupBottomBorder
              : thinBorder;

      const statusLower = String(txn.status || "").toLowerCase();
      let statusStyleOverride = {};
      if (statusLower === "rejected") {
        statusStyleOverride = {
          font: {
            name: "Calibri",
            sz: 10,
            bold: true,
            color: { rgb: "991B1B" },
          },
          fill: { fgColor: { rgb: "FEE2E2" } },
        };
      } else if (statusLower === "processed") {
        statusStyleOverride = {
          font: {
            name: "Calibri",
            sz: 10,
            bold: true,
            color: { rgb: "166534" },
          },
          fill: { fgColor: { rgb: "DCFCE7" } },
        };
      }

      // FTO-level cells (Cols 0..13)
      const ftoCells = [
        {
          v: isFirstInGroup ? (fto.sno ?? ftoIdx + 1) : "",
          t: isFirstInGroup ? "n" : "s",
          align: "center",
          bold: true,
        },
        {
          v: isFirstInGroup ? (reportMeta.districtCode ?? "") : "",
          t: "s",
          align: "center",
        },
        {
          v: isFirstInGroup ? (reportMeta.blockCode ?? "") : "",
          t: "s",
          align: "center",
        },
        {
          v: isFirstInGroup ? ftoNo : "",
          t: "s",
          align: "center",
          bold: true,
          wrap: true,
          link: isFirstInGroup ? resolvedLink : "",
        },
        {
          v: isFirstInGroup ? (reportMeta.financialInstitution ?? "") : "",
          t: "s",
          align: "center",
        },
        {
          v: isFirstInGroup ? (reportMeta.signatoryDate ?? "") : "",
          t: "s",
          align: "center",
        },
        {
          v: isFirstInGroup ? toNumOrEmpty(reportMeta.noOfTransaction) : "",
          t: isFirstInGroup && reportMeta.noOfTransaction !== "" ? "n" : "s",
          align: "center",
          numFmt: "#,##0",
        },
        {
          v: isFirstInGroup ? toNumOrEmpty(reportMeta.amountInRs) : "",
          t: isFirstInGroup && reportMeta.amountInRs !== "" ? "n" : "s",
          align: "right",
          bold: true,
          numFmt: "#,##0",
        },
        {
          v: isFirstInGroup ? toNumOrEmpty(reportMeta.noOfTxnProcessed) : "",
          t: isFirstInGroup && reportMeta.noOfTxnProcessed !== "" ? "n" : "s",
          align: "center",
          numFmt: "#,##0",
        },
        {
          v: isFirstInGroup ? toNumOrEmpty(reportMeta.amountProcessedInRs) : "",
          t:
            isFirstInGroup && reportMeta.amountProcessedInRs !== "" ? "n" : "s",
          align: "right",
          numFmt: "#,##0",
        },
        {
          v: isFirstInGroup ? toNumOrEmpty(reportMeta.noOfTxnRejected) : "",
          t: isFirstInGroup && reportMeta.noOfTxnRejected !== "" ? "n" : "s",
          align: "center",
          numFmt: "#,##0",
        },
        {
          v: isFirstInGroup ? toNumOrEmpty(reportMeta.amountRejectedInRs) : "",
          t: isFirstInGroup && reportMeta.amountRejectedInRs !== "" ? "n" : "s",
          align: "right",
          numFmt: "#,##0",
        },
        {
          v: isFirstInGroup
            ? toNumOrEmpty(reportMeta.totalProcessedAmountInRs)
            : "",
          t:
            isFirstInGroup && reportMeta.totalProcessedAmountInRs !== ""
              ? "n"
              : "s",
          align: "right",
          numFmt: "#,##0",
        },
        {
          v: isFirstInGroup ? toNumOrEmpty(reportMeta.noOfInvalidAccount) : "",
          t: isFirstInGroup && reportMeta.noOfInvalidAccount !== "" ? "n" : "s",
          align: "center",
          numFmt: "#,##0",
        },
      ];

      // Transaction-level cells (Cols 14..34)
      const txnCells = [
        {
          v: txn.sno ?? "",
          t: typeof txn.sno === "number" ? "n" : "s",
          align: "center",
        },
        { v: txn.blockName || "", t: "s", align: "left" },
        { v: txn.panchayatName || "", t: "s", align: "left" },
        { v: txn.panchayatCode || "", t: "s", align: "center" },
        { v: txn.jobCardNo || "", t: "s", align: "left" },
        { v: txn.referenceNo || "", t: "s", align: "left" },
        { v: txn.transactionDate || "", t: "s", align: "center" },
        { v: txn.applicantName || "", t: "s", align: "left" },
        { v: txn.wagelistNo || "", t: "s", align: "center" },
        { v: txn.primaryAccountHolder || "", t: "s", align: "left" },
        { v: txn.bankCode || "", t: "s", align: "center" },
        { v: txn.ifscCode || "", t: "s", align: "center" },
        {
          v: toNumOrEmpty(txn.amountToBeCredited),
          t:
            txn.amountToBeCredited !== "" && txn.amountToBeCredited != null
              ? "n"
              : "s",
          align: "right",
          numFmt: "#,##0",
        },
        {
          v: toNumOrEmpty(txn.creditAmount),
          t: txn.creditAmount !== "" && txn.creditAmount != null ? "n" : "s",
          align: "right",
          numFmt: "#,##0",
        },
        {
          v: txn.status || "",
          t: "s",
          align: "center",
          customStyle: statusStyleOverride,
        },
        { v: txn.processedDate || "", t: "s", align: "center" },
        {
          v: txn.bankCooperativePostOfficeProcessedDate || "",
          t: "s",
          align: "center",
        },
        { v: txn.utrNo || "", t: "s", align: "center" },
        { v: txn.rejectionReason || "", t: "s", align: "left", wrap: true },
        { v: txn.paidInAccountAbp || "", t: "s", align: "center" },
        { v: txn.paidInBankAbp || "", t: "s", align: "center" },
      ];

      // Write FTO cells
      ftoCells.forEach((cellDef, colIdx) => {
        const cellRef = XLSX.utils.encode_cell({ r: currentRow, c: colIdx });
        const hasLink = Boolean(cellDef.link);

        ws[cellRef] = {
          v: cellDef.v,
          t: cellDef.t,
          ...(cellDef.numFmt ? { z: cellDef.numFmt } : {}),
          ...(hasLink
            ? {
                l: {
                  Target: cellDef.link,
                  Tooltip: `Open FTO ${ftoNo} in MGNREGA portal`,
                },
              }
            : {}),
          s: {
            font: {
              name: "Calibri",
              sz: 10,
              bold: Boolean(cellDef.bold),
              underline: hasLink,
              color: { rgb: hasLink ? "0563C1" : "1E293B" },
            },
            fill: { fgColor: { rgb: ftoGroupBgRgb } },
            alignment: {
              horizontal: cellDef.align || "center",
              vertical: "center",
              wrapText: Boolean(cellDef.wrap),
            },
            border: cellBorder,
          },
        };
      });

      // Write Transaction cells
      txnCells.forEach((cellDef, idx) => {
        const colIdx = FTO_COL_COUNT + idx;
        const cellRef = XLSX.utils.encode_cell({ r: currentRow, c: colIdx });

        ws[cellRef] = {
          v: cellDef.v,
          t: cellDef.t,
          ...(cellDef.numFmt ? { z: cellDef.numFmt } : {}),
          s: {
            font: { name: "Calibri", sz: 10, color: { rgb: "0F172A" } },
            fill: { fgColor: { rgb: txnGroupBgRgb } },
            alignment: {
              horizontal: cellDef.align || "left",
              vertical: "center",
              wrapText: Boolean(cellDef.wrap),
            },
            border: cellBorder,
            ...(cellDef.customStyle || {}),
          },
        };
      });

      rowHeights.push({ hpt: txn.rejectionReason ? 26 : 21 });
      currentRow++;
    });

    // Vertically merge all 14 FTO Report columns across this FTO's transaction rows
    if (endRow > startRow) {
      for (let c = 0; c < FTO_COL_COUNT; c++) {
        merges.push({ s: { r: startRow, c }, e: { r: endRow, c } });
      }
    }
  });

  // Append "Total" summary row from SemiSkilledList_FTO_Report.xlsx if available
  if (totalRow) {
    const totalStyle = {
      font: { name: "Calibri", sz: 11, bold: true, color: { rgb: "0F172A" } },
      fill: { fgColor: { rgb: "E2E8F0" } },
      alignment: { horizontal: "right", vertical: "center" },
      border: {
        top: { style: "medium", color: { rgb: "334155" } },
        bottom: { style: "double", color: { rgb: "334155" } },
        left: thinBorder.left,
        right: thinBorder.right,
      },
    };

    for (let c = 0; c < headers.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r: currentRow, c });
      const rawVal = c < FTO_COL_COUNT ? totalRow[c] : "";
      const numVal = toNumOrEmpty(rawVal);

      ws[cellRef] = {
        v: numVal !== "" ? numVal : rawVal || "",
        t: numVal !== "" ? "n" : "s",
        ...(numVal !== "" ? { z: "#,##0" } : {}),
        s: {
          ...totalStyle,
          alignment: {
            horizontal: c === 1 ? "center" : numVal !== "" ? "right" : "center",
            vertical: "center",
          },
        },
      };
    }

    rowHeights.push({ hpt: 25 });
    currentRow++;
  }

  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(currentRow - 1, 0), c: headers.length - 1 },
  });
  ws["!merges"] = merges;
  ws["!rows"] = rowHeights;
  ws["!cols"] = [
    // FTO Report columns
    { wch: 10 }, // FTO S.No.
    { wch: 14 }, // District Code
    { wch: 14 }, // Block Code
    { wch: 30 }, // FTO No.
    { wch: 18 }, // Financial Institution
    { wch: 16 }, // Signatory Date
    { wch: 16 }, // No. of Transactions
    { wch: 18 }, // FTO Amount
    { wch: 15 }, // Txns Processed
    { wch: 20 }, // Amount Processed
    { wch: 15 }, // Txns Rejected
    { wch: 18 }, // Amount Rejected
    { wch: 22 }, // Total Processed Amount
    { wch: 16 }, // Invalid Accounts
    // Transaction Details columns
    { wch: 10 }, // Txn S.No.
    { wch: 15 }, // Block Name
    { wch: 22 }, // Panchayat Name
    { wch: 15 }, // Panchayat Code
    { wch: 30 }, // Job Card No.
    { wch: 30 }, // Reference No.
    { wch: 16 }, // Transaction Date
    { wch: 24 }, // Applicant Name
    { wch: 18 }, // Wagelist No.
    { wch: 24 }, // Primary Account Holder
    { wch: 12 }, // Bank Code
    { wch: 16 }, // IFSC Code
    { wch: 22 }, // Amount To Be Credited
    { wch: 18 }, // Credit Amount
    { wch: 14 }, // Status
    { wch: 16 }, // Processed Date
    { wch: 22 }, // Bank/Co-op/PO Processed Date
    { wch: 18 }, // UTR No.
    { wch: 45 }, // Rejection Reason
    { wch: 20 }, // Paid In Account (ABP)
    { wch: 20 }, // Paid In Bank (ABP)
  ];

  // Freeze header row and first 4 columns (up to FTO No.) so FTO No. stays visible while scrolling right
  ws["!views"] = [{ state: "frozen", xSplit: 4, ySplit: 1 }];

  const wb = fileExists
    ? XLSX.readFile(outputFile, { cellStyles: true, cellNF: true })
    : XLSX.utils.book_new();

  if (!wb.SheetNames.includes(SHEET_NAME)) {
    XLSX.utils.book_append_sheet(wb, ws, SHEET_NAME);
  } else {
    wb.Sheets[SHEET_NAME] = ws;
  }

  XLSX.writeFile(wb, outputFile);
  logger.info(
    `File ${fileExists ? "updated" : "created"}: [${outputFile}] (sheet: [${SHEET_NAME}])`,
  );

  return outputFile;
};
