export interface DashboardConfig {
  demo: boolean;
  title: string;
  timezone: string;
  subscriptionId: string;
  resourceGroup: string;
  appGatewayName: string;
  wafPolicyName: string;
  wafPolicyResourceGroup: string;
  workspaceId: string;
  metricsEndpoint: string;
  metricsNamespace: string;
  logSchema: "resource" | "classic";
  accessLogTable: string;
  wafLogTable: string;
  npmplusLogDir: string;
  npmplusAccessLog: string;
  npmplusErrorLog: string;
  npmplusBlockFile: string;
  npmplusReloadCommand: string;
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

function value(name: string, fallback = ""): string {
  return (process.env[name] ?? fallback).trim();
}

export function getConfig(): DashboardConfig {
  const subscriptionId = value("AZURE_SUBSCRIPTION_ID");
  const resourceGroup = value("AZURE_RESOURCE_GROUP");
  const appGatewayName = value("AZURE_APP_GATEWAY_NAME");
  const workspaceId = value("AZURE_LOG_ANALYTICS_WORKSPACE_ID");
  const explicitDemo = value("AZURE_DEMO_MODE").toLowerCase();
  const npmplusLogDir = value("NPMPLUS_LOG_DIR");
  const npmplusAccessLog = value("NPMPLUS_ACCESS_LOG") || (npmplusLogDir ? `${npmplusLogDir}/access.log` : "");
  const npmplusErrorLog = value("NPMPLUS_ERROR_LOG") || (npmplusLogDir ? `${npmplusLogDir}/error.log` : "");

  const missingCore = [subscriptionId, resourceGroup, appGatewayName].filter((v) => !v).length > 0;
  const demo = explicitDemo === "1" || explicitDemo === "true" || missingCore;

  return {
    demo,
    title: value("AGW_DASHBOARD_TITLE", "AGW / WAF Command Center"),
    timezone: value("AGW_DASHBOARD_TIMEZONE", "UTC"),
    subscriptionId,
    resourceGroup,
    appGatewayName,
    wafPolicyName: value("AZURE_WAF_POLICY_NAME"),
    wafPolicyResourceGroup: value("AZURE_WAF_POLICY_RESOURCE_GROUP") || resourceGroup,
    workspaceId,
    metricsEndpoint: value("AZURE_METRICS_ENDPOINT", "https://eastus.metrics.monitor.azure.com"),
    metricsNamespace: value("AZURE_METRICS_NAMESPACE", "Microsoft.Network/applicationGateways"),
    logSchema: value("AZURE_LOG_SCHEMA", "resource").toLowerCase() === "classic" ? "classic" : "resource",
    accessLogTable: value("AZURE_ACCESS_LOG_TABLE", "AGWAccessLogs"),
    wafLogTable: value("AZURE_WAF_LOG_TABLE", "AGWFirewallLogs"),
    npmplusLogDir,
    npmplusAccessLog,
    npmplusErrorLog,
    npmplusBlockFile: value("NPMPLUS_BLOCK_FILE", "/data/custom_nginx/server_proxy.conf"),
    npmplusReloadCommand: value("NPMPLUS_RELOAD_COMMAND", ""),
    tenantId: value("AZURE_TENANT_ID"),
    clientId: value("AZURE_CLIENT_ID"),
    clientSecret: value("AZURE_CLIENT_SECRET"),
  };
}

export function missingConfig(config: DashboardConfig): string[] {
  const missing: string[] = [];
  if (!config.subscriptionId) missing.push("AZURE_SUBSCRIPTION_ID");
  if (!config.resourceGroup) missing.push("AZURE_RESOURCE_GROUP");
  if (!config.appGatewayName) missing.push("AZURE_APP_GATEWAY_NAME");
  if (!config.workspaceId) missing.push("AZURE_LOG_ANALYTICS_WORKSPACE_ID");
  if (!config.wafPolicyName) missing.push("AZURE_WAF_POLICY_NAME");
  if (!config.metricsEndpoint) missing.push("AZURE_METRICS_ENDPOINT");
  return missing;
}

export function appGatewayResourceId(config: DashboardConfig): string {
  return `/subscriptions/${config.subscriptionId}/resourceGroups/${config.resourceGroup}/providers/Microsoft.Network/applicationGateways/${config.appGatewayName}`;
}

export function wafPolicyResourceId(config: DashboardConfig): string {
  return `/subscriptions/${config.subscriptionId}/resourceGroups/${config.wafPolicyResourceGroup}/providers/Microsoft.Network/applicationGatewayWebApplicationFirewallPolicies/${config.wafPolicyName}`;
}

export function hasClientSecret(config: DashboardConfig): boolean {
  return Boolean(config.tenantId && config.clientId && config.clientSecret);
}
