/** Shared by playwright.config.ts (to start the server) and the super admin test (to sign in). */
export const SUPER_ADMIN_CODE = process.env.SUPER_ADMIN_CODE ?? "e2e-super-admin-code-that-is-long-enough";
