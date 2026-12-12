import { spawn } from "child_process";
import { ACTIVE_DIR } from "../config/config.js";
import { logger } from "./logger.js";

export function runPlaywrightTest({
  specFile,
  grepPattern,
  startMessage,
  completeMessage,
}) {
  return new Promise((resolve, reject) => {
    logger.info(startMessage);

    const child = spawn(
      "npx",
      [
        "playwright",
        "test",
        specFile,
        "--grep",
        grepPattern,
        "--reporter=line",
      ],
      {
        cwd: ACTIVE_DIR,
        shell: false,
        stdio: "inherit",
      },
    );

    child.on("close", (code) => {
      if (code === 0) {
        logger.info(completeMessage);
        resolve();
      } else {
        reject(new Error(`Playwright process exited with code ${code}`));
      }
    });

    child.on("error", reject);
  });
}
