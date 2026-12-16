import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.atithiflow.crm",
  appName: "AtithiFlow CRM",
  webDir: "../web/out",
  android: {
    allowMixedContent: false,
  },
};

export default config;
