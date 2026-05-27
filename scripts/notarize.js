const { notarize } = require("@electron/notarize");

exports.default = async function notarizing(context) {
  const { electronPlatformName, appOutDir } = context;
  if (electronPlatformName !== "darwin") return;

  const appName = context.packager.appInfo.productFilename;

  return await notarize({
    tool: "notarytool",
    appBundleId: "com.pointer.panel",
    appPath: `${appOutDir}/${appName}.app`,
    appleId: process.env.APPLE_ID,
    appleTeamId: process.env.APPLE_TEAM_ID,
    appleAppSpecificPassword: process.env.APPLE_APP_SPECIFIC_PASSWORD,
  });
};
