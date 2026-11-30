import { NextResponse } from "next/server";
import { getConfig, missingConfig } from "@/lib/config";
import type { DashboardStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const config = getConfig();
  const missing = missingConfig(config);
  const body: DashboardStatus = {
    demo: config.demo,
    title: config.title,
    timezone: config.timezone,
    missing,
    config: {
      subscriptionId: config.subscriptionId,
      resourceGroup: config.resourceGroup,
      appGatewayName: config.appGatewayName,
      wafPolicyName: config.wafPolicyName,
      wafPolicyResourceGroup: config.wafPolicyResourceGroup,
      workspaceId: config.workspaceId,
      metricsEndpoint: config.metricsEndpoint,
      logSchema: config.logSchema,
    },
    features: {
      metrics: config.demo || Boolean(config.subscriptionId && config.resourceGroup && config.appGatewayName && config.metricsEndpoint),
      logs: config.demo || Boolean(config.workspaceId),
      customBlocks: config.demo || Boolean(config.wafPolicyName),
    },
    npmplus: {
      configured: Boolean(config.npmplusAccessLog),
      logDir: config.npmplusLogDir,
      accessLog: config.npmplusAccessLog,
      errorLog: config.npmplusErrorLog,
      blockFile: config.npmplusBlockFile,
      reloadConfigured: Boolean(config.npmplusReloadCommand),
    },
  };

  return NextResponse.json(body);
}
