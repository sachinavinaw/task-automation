import { app, BrowserWindow, ipcMain, Menu, dialog } from "electron";
import path from "path";
import { promises as fs } from "fs";
import { spawn } from "child_process";
import dotenv from "dotenv";
import { logger } from "../utils/logger.js";

const APPPATH = app.getAppPath();
const APPBASEPATH = path.resolve(APPPATH, "..");
const envPath = path.resolve(APPPATH, "..", ".env.dev");
const runnerBasePath = path.resolve(APPPATH, "..", "src");

logger.info("Application started");

const PATHS = {
  PRELOAD: path.join(APPPATH, "preload.js"),
  UICONFIG: path.join(APPPATH, "config", "ui-data.json"),
  WAGERUNNER: path.resolve(runnerBasePath, "wage"),
  MATERIALRUNNER: path.resolve(runnerBasePath, "material"),
  SEMISKILLEDRUNNER: path.resolve(runnerBasePath, "semiskilled"),
};

async function readEnv() {
  try {
    const content = await fs.readFile(envPath, "utf8");
    return dotenv.parse(content);
  } catch (error) {
    logger.error("Failed to read .env.dev:", error);
    return {};
  }
}

async function writeEnv(envData) {
  const lines = Object.entries(envData)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${value}`);
  await fs.writeFile(envPath, `${lines.join("\n")}\n`, "utf8");
}

let mainWindow = null;
let activeChildProcess = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 600,
    show: false,
    webPreferences: {
      preload: PATHS.PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile("index.html");

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    logger.info("Launching window");
  });

  mainWindow.on("close", async (e) => {
    if (activeChildProcess) {
      e.preventDefault();

      const { response } = await dialog.showMessageBox(mainWindow, {
        type: "warning",
        buttons: ["Cancel", "Stop & Close"],
        defaultIndex: 0,
        title: "Automation Running",
        message: "An automation task is currently running.",
        detail:
          "Closing the application will terminate the ongoing process. Are you sure you want to stop and exit?",
      });

      if (response === 1) {
        try {
          activeChildProcess.kill();
        } catch (err) {
          logger.error(err, "Failed to kill active process");
        }
        activeChildProcess = null;
        app.quit();
      }
    }
  });

  return mainWindow;
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// Load UI configuration
ipcMain.handle("get-ui-config", async () => {
  try {
    const content = await fs.readFile(PATHS.UICONFIG, "utf8");
    return JSON.parse(content);
  } catch (error) {
    logger.error(error, "Failed to load UI config");
    throw new Error("Unable to load UI configuration.");
  }
});

// Update .env.dev with fresh selection values
ipcMain.handle("save-selection-config", async (_event, data) => {
  try {
    const currentEnv = await readEnv();
    const nextEnv = {
      ...currentEnv,
      BLOCK_NAME: data.blockName,
      FINANCIAL_YEAR: data.financialYear,
      TASK_TYPES: Array.isArray(data.taskTypes) ? data.taskTypes.join(",") : "",
    };

    await writeEnv(nextEnv);
    logger.info(
      `Updated .env.dev -> BLOCK_NAME=${nextEnv.BLOCK_NAME}, FINANCIAL_YEAR=${nextEnv.FINANCIAL_YEAR}, TASK_TYPES=${nextEnv.TASK_TYPES}`,
    );

    return { success: true };
  } catch (error) {
    logger.error(error, "Failed to save UI selection");
    throw new Error("Unable to save selection.");
  }
});

// Execute runner.js files strictly in sequence: WAGE -> MATERIAL -> SEMISKILLED
ipcMain.handle("run-process", async (_event, payload) => {
  const env = await readEnv();

  const blockName = payload?.blockName || env.BLOCK_NAME || "";
  const financialYear = payload?.financialYear || env.FINANCIAL_YEAR || "";
  const taskTypesRaw = Array.isArray(payload?.taskTypes)
    ? payload.taskTypes.join(",")
    : env.TASK_TYPES || "";

  const selectedTasks = taskTypesRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  if (selectedTasks.length === 0) {
    return {
      success: false,
      message: "No task types selected to run.",
    };
  }

  const fixedOrderTasks = [
    {
      key: "WAGE_LIST",
      name: "Wage",
      path: path.join(PATHS.WAGERUNNER, "runner.js"),
      cwd: PATHS.WAGERUNNER,
    },
    {
      key: "MATERIAL_LIST",
      name: "Material",
      path: path.join(PATHS.MATERIALRUNNER, "runner.js"),
      cwd: PATHS.MATERIALRUNNER,
    },
    {
      key: "SEMI_SKILLED_LIST",
      name: "Semi-Skilled",
      path: path.join(PATHS.SEMISKILLEDRUNNER, "runner.js"),
      cwd: PATHS.SEMISKILLEDRUNNER,
    },
  ];

  const tasksToRun = fixedOrderTasks.filter((task) =>
    selectedTasks.includes(task.key),
  );

  let combinedStdout = "";
  let combinedStderr = "";

  const batchEnv = {
    BLOCK_NAME: blockName,
    FINANCIAL_YEAR: financialYear,
    TASK_TYPES: selectedTasks.join(","),
  };

  for (const task of tasksToRun) {
    logger.info(
      `Starting task runner: ${task.name} (${task.path}) with BLOCK_NAME=${blockName}, FINANCIAL_YEAR=${financialYear}`,
    );

    const result = await runSingleBatch(task.path, batchEnv, task.cwd);
    combinedStdout += `\n--- [${task.name} Start] ---\n` + result.stdout;
    combinedStderr += `\n--- [${task.name} Error] ---\n` + result.stderr;

    if (!result.success) {
      logger.error(
        `Task failed: ${task.name} with exit code ${result.exitCode}. Stopping execution sequence.`,
      );
      return {
        success: false,
        exitCode: result.exitCode,
        message: `Task '${task.name}' failed with exit code ${result.exitCode}. Execution stopped.`,
        stdout: combinedStdout,
        stderr: combinedStderr,
      };
    }
  }

  return {
    success: true,
    exitCode: 0,
    message:
      "All selected automation tasks completed successfully in sequence.",
    stdout: combinedStdout,
    stderr: combinedStderr,
  };
});

/**
 * Helper function to execute a single runner.js file via child_process.spawn
 */
function runSingleBatch(scriptPath, batchEnv = {}, cwd = APPBASEPATH) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;

    const childProcess = spawn(process.execPath, [scriptPath], {
      cwd,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        ...batchEnv,
        npm_config_loglevel: "warn",
        npm_config_fund: "false",
      },
    });
    activeChildProcess = childProcess;

    const settle = (result) => {
      if (settled) return;
      settled = true;
      if (activeChildProcess === childProcess) {
        activeChildProcess = null;
      }
      resolve(result);
    };

    childProcess.stdout.on("data", (data) => {
      const text = data.toString();
      stdout += text;
      logger.debug(text.trim());
    });

    childProcess.stderr.on("data", (data) => {
      const text = data.toString();
      stderr += text;

      if (text.includes("npm notice")) {
        logger.debug(text.trim());
      } else {
        logger.error(text.trim());
      }
    });

    childProcess.on("error", (error) => {
      logger.error(error, `Process start failed for ${scriptPath}`);
      settle({
        success: false,
        exitCode: -1,
        stdout,
        stderr: stderr + "\n" + error.message,
      });
    });

    childProcess.on("exit", (code) => {
      settle({
        success: code === 0,
        exitCode: code,
        stdout,
        stderr,
      });
    });
  });
}
