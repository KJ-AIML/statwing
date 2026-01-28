const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("path");
const { spawn } = require("child_process");
const readline = require("readline");

let mainWindow;
let aiProcess;
let cvProcess;
let aiReady = false;
let cvReady = false;
const aiQueue = [];
const cvQueue = [];

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    backgroundColor: "#0e141b",
    webPreferences: {
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else if (!app.isPackaged) {
    mainWindow.loadURL("http://localhost:5173");
  } else {
    mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  mainWindow.webContents.setZoomFactor(1);
  mainWindow.webContents.setVisualZoomLevelLimits(1, 1);
}

function startAiProcess() {
  const pythonCmd = process.env.PYTHON || "python";
  const scriptPath = path.join(__dirname, "../ai/agent.py");
  aiProcess = spawn(pythonCmd, [scriptPath], { stdio: ["pipe", "pipe", "pipe"] });

  aiProcess.on("error", () => {
    aiReady = false;
  });

  const rl = readline.createInterface({ input: aiProcess.stdout });
  rl.on("line", (line) => {
    try {
      const data = JSON.parse(line);
      const pending = aiQueue.shift();
      if (pending) pending.resolve(data);
    } catch {
      const pending = aiQueue.shift();
      if (pending) pending.resolve({ thrust: 0, pitch: 0, roll: 0, yaw: 0 });
    }
  });

  aiProcess.stderr.on("data", () => {
    aiReady = false;
  });

  aiProcess.on("spawn", () => {
    aiReady = true;
  });
}

function startCvProcess() {
  const pythonCmd = process.env.PYTHON || process.env.YOLO_PYTHON || "python";
  const scriptPath = path.join(__dirname, "../cv/yolo_detect.py");
  cvProcess = spawn(pythonCmd, [scriptPath], { stdio: ["pipe", "pipe", "pipe"] });

  cvProcess.on("error", () => {
    cvReady = false;
  });

  const rl = readline.createInterface({ input: cvProcess.stdout });
  rl.on("line", (line) => {
    try {
      const data = JSON.parse(line);
      const pending = cvQueue.shift();
      if (pending) pending.resolve(data);
    } catch {
      const pending = cvQueue.shift();
      if (pending) pending.resolve({ boxes: [] });
    }
  });

  cvProcess.stderr.on("data", () => {
    cvReady = false;
  });

  cvProcess.on("spawn", () => {
    cvReady = true;
  });
}

ipcMain.handle("ai:getAction", async (_event, observation) => {
  if (!aiProcess) startAiProcess();
  if (!aiProcess || !aiReady) {
    return { thrust: 0, pitch: 0, roll: 0, yaw: 0 };
  }

  return new Promise((resolve) => {
    aiQueue.push({ resolve });
    try {
      aiProcess.stdin.write(`${JSON.stringify(observation)}\n`);
    } catch {
      aiQueue.pop();
      resolve({ thrust: 0, pitch: 0, roll: 0, yaw: 0 });
    }
  });
});

ipcMain.handle("cv:detect", async (_event, imageData) => {
  if (!cvProcess) startCvProcess();
  if (!cvProcess || !cvReady) {
    return { ready: false, boxes: [], message: "CV STARTING" };
  }

  return new Promise((resolve) => {
    cvQueue.push({ resolve });
    try {
      cvProcess.stdin.write(`${JSON.stringify(imageData)}\n`);
    } catch {
      cvQueue.pop();
      resolve({ boxes: [] });
    }
  });
});

app.whenReady().then(() => {
  app.commandLine.appendSwitch("high-dpi-support", "1");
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

app.on("before-quit", () => {
  if (aiProcess) aiProcess.kill();
  if (cvProcess) cvProcess.kill();
});
