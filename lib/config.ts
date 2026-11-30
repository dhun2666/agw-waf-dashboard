export interface DashboardConfig {
  title: string;
  timezone: string;
  npmplusLogDir: string;
  npmplusAccessLog: string;
  npmplusErrorLog: string;
  npmplusBlockFile: string;
  npmplusReloadCommand: string;
}

function value(name: string, fallback = ""): string {
  return (process.env[name] ?? fallback).trim();
}

export function getConfig(): DashboardConfig {
  const npmplusLogDir = value("NPMPLUS_LOG_DIR");
  const npmplusAccessLog = value("NPMPLUS_ACCESS_LOG") || (npmplusLogDir ? `${npmplusLogDir}/access.log` : "");
  const npmplusErrorLog = value("NPMPLUS_ERROR_LOG") || (npmplusLogDir ? `${npmplusLogDir}/error.log` : "");

  return {
    title: value("NPMPLUS_DASHBOARD_TITLE", "NPMplus Edge Lens"),
    timezone: value("NPMPLUS_DASHBOARD_TIMEZONE", "Asia/Seoul"),
    npmplusLogDir,
    npmplusAccessLog,
    npmplusErrorLog,
    npmplusBlockFile: value("NPMPLUS_BLOCK_FILE", "/data/custom_nginx/server_proxy.conf"),
    npmplusReloadCommand: value("NPMPLUS_RELOAD_COMMAND", ""),
  };
}
