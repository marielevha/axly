import type { Config } from "drizzle-kit";

export default {
  schema: "./db/schema.ts",
  out: "./db/migrations",
  dialect: "postgresql",
  tablesFilter: ["*","!app_users","!app_roles","!app_permissions","!app_role_permissions","!app_user_roles","!app_access","!internal_users","!internal_sessions","!internal_login_attempts"],
  dbCredentials: { url: process.env.DATABASE_URL! },
} satisfies Config;
