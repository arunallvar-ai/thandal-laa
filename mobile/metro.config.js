// Lets the app import the shared, framework-free helpers in ../src/lib (money, dates, Tamil/English text).
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, "..");
const config = getDefaultConfig(projectRoot);

config.watchFolders = [...(config.watchFolders ?? []), path.join(repoRoot, "src", "lib")];
config.resolver.nodeModulesPaths = [path.join(projectRoot, "node_modules")];

module.exports = config;
