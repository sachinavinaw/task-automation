import pino from "pino";
import fs from "fs";
import fsp from "fs/promises";
import { createReadStream, createWriteStream } from "fs";
import path from "path";
import { pipeline } from "stream/promises";
import { createGzip } from "zlib";
import dayjs from "dayjs";
import { LOG_OUTPUT_DIR, DATE_FORMAT } from "../config/config.js";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const ARCHIVE_DIR = path.join(LOG_OUTPUT_DIR, "archive");
const ARCHIVE_GUARD_SYMBOL = Symbol.for("app.logArchiverRan");

if (!fs.existsSync(LOG_OUTPUT_DIR)) {
  fs.mkdirSync(LOG_OUTPUT_DIR, { recursive: true });
}

const date = dayjs().format(DATE_FORMAT);

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",

  transport: {
    targets: [
      {
        target: "pino-pretty",
        level: "debug",
        options: {
          colorize: true,
          translateTime: "SYS:standard",
          ignore: "pid,hostname",
        },
      },
      {
        target: "pino/file",
        level: "debug",
        options: {
          destination: path.join(LOG_OUTPUT_DIR, `application-${date}.log`),
          mkdir: true,
        },
      },
    ],
  },
});

async function archiveOldLogs(maxAgeMs = SEVEN_DAYS_MS) {
  await fsp.mkdir(ARCHIVE_DIR, { recursive: true });

  const entries = await fsp.readdir(LOG_OUTPUT_DIR, { withFileTypes: true });
  const cutoffTime = Date.now() - maxAgeMs;

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".log")) continue;

    const fullPath = path.join(LOG_OUTPUT_DIR, entry.name);
    const stats = await fsp.stat(fullPath);

    if (stats.mtimeMs < cutoffTime) {
      const gzPath = path.join(ARCHIVE_DIR, `${entry.name}.gz`);
      await pipeline(
        createReadStream(fullPath),
        createGzip(),
        createWriteStream(gzPath),
      );
      await fsp.unlink(fullPath);
    }
  }
}

if (!globalThis[ARCHIVE_GUARD_SYMBOL]) {
  globalThis[ARCHIVE_GUARD_SYMBOL] = true;
  archiveOldLogs().catch((err) => {
    logger.error({ err }, "Failed to archive old logs");
  });
}
