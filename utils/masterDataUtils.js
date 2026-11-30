import fs from "fs";
import path from "path";
import { MASTER_DATA_DIR } from "../config/config.js";

const MASTER_DATA_FILE = path.resolve(
  MASTER_DATA_DIR,
  "blocks_and_panchayats.json",
);

let cachedData = null;

const loadMasterData = () => {
  if (cachedData) {
    return cachedData;
  }
  const raw = fs.readFileSync(MASTER_DATA_FILE, "utf-8");
  cachedData = JSON.parse(raw);
  return cachedData;
};

export const getBlockPanchayatDetails = (blockIdentifier) => {
  if (!blockIdentifier || typeof blockIdentifier !== "string") {
    return null;
  }

  const normalizedQuery = blockIdentifier.trim().toLowerCase();
  const data = loadMasterData();

  if (!Array.isArray(data)) {
    return null;
  }

  return (
    data.find((item) => {
      const matchesCode =
        typeof item?.blockCode === "string" &&
        item.blockCode.trim().toLowerCase() === normalizedQuery;
      const matchesName =
        typeof item?.blockName === "string" &&
        item.blockName.trim().toLowerCase() === normalizedQuery;

      return matchesCode || matchesName;
    }) ?? null
  );
};
