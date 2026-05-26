import { ipcMain } from "electron";
import { IPC } from "@pointer/shared";

export function registerIpcHandlers() {
  // App
  ipcMain.handle(IPC.INITIALIZE_APP, () => {
    return {
      version: "0.1.0",
      providers: [],
      defaultProvider: "",
      settings: {},
    };
  });

  ipcMain.handle(IPC.GET_HOME_DIR, () => {
    return require("os").homedir();
  });

  ipcMain.handle(IPC.GET_DIAGNOSTICS, () => {
    return { platform: process.platform, arch: process.arch };
  });
}
