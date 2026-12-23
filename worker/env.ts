export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  BOT_TOKEN: string;
  ID_SALT: string;
  BOT_WEBHOOK_SECRET: string;
  BOT_USERNAME?: string;
  MINI_APP_NAME?: string;
  REPO_URL?: string;
  GROUP_CHAT_ID?: string;
  ADMIN_USER_IDS?: string;
  DEV_MODE?: string;
}
