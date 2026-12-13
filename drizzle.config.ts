import type { Config } from "drizzle-kit";
import { loadEnvConfig } from '@next/env';

loadEnvConfig(process.cwd());

export default {
  schema: "./db/schema.ts",
  out: "./db/migrations",
  dialect: "postgresql",
  tablesFilter: ["*","!app_users","!app_roles","!app_permissions","!app_role_permissions","!app_user_roles","!app_access","!internal_*","!organizations","!organization_*","!teams","!team_memberships","!subscriptions","!subscription_plans","!workspace_*","!billing_*","!paddle_*","!prompt_reuse_permissions","!support_*"],
  dbCredentials: { url: process.env.DATABASE_URL! },
} satisfies Config;
