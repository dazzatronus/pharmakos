import { google } from "googleapis";
import * as fs from "fs/promises";
import * as path from "path";
import * as http from "http";
import { URL } from "url";
import { debug, info, warn, error } from "../../utils/logger.js";

const CONFIG_DIR = path.join(process.env.HOME || "~", ".pharmakos");
const CREDENTIALS_PATH = path.join(CONFIG_DIR, "credentials.json");
const TOKENS_PATH = path.join(CONFIG_DIR, "tokens.json");

const SCOPES = ["https://www.googleapis.com/auth/gmail.modify"];
const REDIRECT_PORT = 3847;
const REDIRECT_URI = `http://localhost:${REDIRECT_PORT}/oauth2callback`;

interface Credentials {
  clientId: string;
  clientSecret: string;
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiry: number;
}

async function ensureConfigDir() {
  await fs.mkdir(CONFIG_DIR, { recursive: true });
}

export async function checkAuth(): Promise<boolean> {
  debug("oauth", "Checking authentication status");
  try {
    await fs.access(TOKENS_PATH);
    const tokens = JSON.parse(await fs.readFile(TOKENS_PATH, "utf-8")) as Tokens;
    const hasAuth = !!tokens.refreshToken;
    info("oauth", `Auth check: ${hasAuth ? "authenticated" : "not authenticated"}`);
    return hasAuth;
  } catch {
    debug("oauth", "No tokens file found");
    return false;
  }
}

export async function saveCredentials(credentials: Credentials): Promise<void> {
  info("oauth", "Saving credentials");
  await ensureConfigDir();
  await fs.writeFile(CREDENTIALS_PATH, JSON.stringify(credentials, null, 2));
  debug("oauth", "Credentials saved");
}

export async function loadCredentials(): Promise<Credentials | null> {
  debug("oauth", "Loading credentials");
  try {
    const data = await fs.readFile(CREDENTIALS_PATH, "utf-8");
    debug("oauth", "Credentials loaded");
    return JSON.parse(data) as Credentials;
  } catch {
    debug("oauth", "No credentials found");
    return null;
  }
}

export async function saveTokens(tokens: Tokens): Promise<void> {
  info("oauth", "Saving tokens");
  await ensureConfigDir();
  await fs.writeFile(TOKENS_PATH, JSON.stringify(tokens, null, 2));
  debug("oauth", "Tokens saved");
}

export async function loadTokens(): Promise<Tokens | null> {
  debug("oauth", "Loading tokens");
  try {
    const data = await fs.readFile(TOKENS_PATH, "utf-8");
    debug("oauth", "Tokens loaded");
    return JSON.parse(data) as Tokens;
  } catch {
    debug("oauth", "No tokens found");
    return null;
  }
}

export async function startOAuthFlow(): Promise<void> {
  info("oauth", "Starting OAuth flow");
  const credentials = await loadCredentials();
  if (!credentials) {
    error("oauth", "No credentials found");
    throw new Error("No credentials found. Please run setup first.");
  }

  const oauth2Client = new google.auth.OAuth2(
    credentials.clientId,
    credentials.clientSecret,
    REDIRECT_URI
  );

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent",
  });

  debug("oauth", "Generated auth URL, opening browser");

  // Open browser (cross-platform)
  const { exec } = await import("child_process");
  const openCommand =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "start"
        : "xdg-open";

  exec(`${openCommand} "${authUrl}"`);
  info("oauth", `OAuth callback server listening on port ${REDIRECT_PORT}`);

  // Start local server to receive callback
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || "", `http://localhost:${REDIRECT_PORT}`);
        const code = url.searchParams.get("code");

        if (code) {
          info("oauth", "Received authorization code");
          const { tokens } = await oauth2Client.getToken(code);

          await saveTokens({
            accessToken: tokens.access_token || "",
            refreshToken: tokens.refresh_token || "",
            expiry: tokens.expiry_date || 0,
          });

          info("oauth", "OAuth flow completed successfully");
          res.writeHead(200, { "Content-Type": "text/html" });
          res.end(`
            <html>
              <body style="font-family: system-ui; text-align: center; padding: 50px;">
                <h1>Authentication Successful!</h1>
                <p>You can close this window and return to Pharmakos.</p>
              </body>
            </html>
          `);

          server.close();
          resolve();
        } else {
          warn("oauth", "No authorization code in callback");
          res.writeHead(400);
          res.end("No authorization code received");
        }
      } catch (err) {
        error("oauth", "OAuth callback error", err instanceof Error ? err.message : err);
        res.writeHead(500);
        res.end("Authentication failed");
        server.close();
        reject(err);
      }
    });

    server.listen(REDIRECT_PORT);

    // Timeout after 5 minutes
    setTimeout(() => {
      warn("oauth", "OAuth flow timed out");
      server.close();
      reject(new Error("OAuth timeout - no response received"));
    }, 5 * 60 * 1000);
  });
}

export async function getAuthClient() {
  const credentials = await loadCredentials();
  const tokens = await loadTokens();

  if (!credentials || !tokens) {
    throw new Error("Not authenticated. Please run setup first.");
  }

  const oauth2Client = new google.auth.OAuth2(
    credentials.clientId,
    credentials.clientSecret,
    REDIRECT_URI
  );

  oauth2Client.setCredentials({
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expiry_date: tokens.expiry,
  });

  // Handle token refresh
  oauth2Client.on("tokens", async (newTokens) => {
    await saveTokens({
      accessToken: newTokens.access_token || tokens.accessToken,
      refreshToken: newTokens.refresh_token || tokens.refreshToken,
      expiry: newTokens.expiry_date || tokens.expiry,
    });
  });

  return oauth2Client;
}
