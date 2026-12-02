// Starts the Firebase emulators (auth 9099, firestore 8085, UI 4000) and keeps their data
// in ./emulator-data between runs, so saved roles survive a restart.
// The data is exported when you stop the emulators with Ctrl+C.

// Starts the Firebase emulators (auth 9099, firestore 8085, UI 4000) and keeps their data
// in ./emulator-data between runs, so saved roles survive a restart.
// The data is exported when you stop the emulators with Ctrl+C.
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import net from "node:net";

const dir = "./emulator-data";
const FIRESTORE_PORT = 8085;

const args = ["emulators:start", "--only", "auth,firestore", `--export-on-exit=${dir}`];
if (existsSync(`${dir}/firebase-export-metadata.json`)) {
  args.push(`--import=${dir}`);
} else {
  console.log("No saved emulator data yet. Starting empty; data is saved to ./emulator-data when you press Ctrl+C.");
}

// 1. Start the Firebase emulators using the global 'firebase' command
const emulators = spawn(`firebase ${args.join(" ")}`, [], {
  stdio: "inherit",
  shell: true,
});

emulators.on("exit", (code) => process.exit(code ?? 0));

// 2. Wait for Firestore (port 8085) to be ready, then run 'npm run seed'
function waitForFirestoreAndSeed() {
  const socket = net.connect(FIRESTORE_PORT, "127.0.0.1");

  socket.on("connect", () => {
    socket.end();
    console.log("Firestore emulator is ready. Running seed script...");
    spawn("npm run seed", [], { stdio: "inherit", shell: true });
  });

  socket.on("error", () => {
    setTimeout(waitForFirestoreAndSeed, 1000);
  });
}

waitForFirestoreAndSeed();


// import { existsSync } from "node:fs";
// import { spawn } from "node:child_process";
// import net from "node:net";

// const dir = "./emulator-data";
// const firebaseCmd = process.platform === 'win32' ? 'firebase.cmd' : 'firebase';
// const args = ["firebase", "emulators:start", "--only", "auth,firestore", `--export-on-exit=${dir}`];
// if (existsSync(`${dir}/firebase-export-metadata.json`)) args.push(`--import=${dir}`);
// else console.log("No saved emulator data yet. Starting empty; data is saved to ./emulator-data when you press Ctrl+C.");

// const child = spawn("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
// child.on("exit", (code) => process.exit(code ?? 0));

// const emulators = spawn(
//     firebaseCmd,
//     ["emulators:start", "--only", "auth,firestore", `--export-on-exit=${dir}`],
//     {stdio: "inherit"}
// );

// const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
// spawn(npmCmd, ['run', 'seed'], { stdio: 'inherit' });