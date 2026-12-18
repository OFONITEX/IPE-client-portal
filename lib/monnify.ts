const LIVE_MONNIFY_URL = "https://api.monnify.com";
const MONNIFY_TIMEOUT_MS = 20000;

export interface MonnifyConfig {
  baseUrl: string;
  apiKey: string;
  secretKey: string;
  contractCode: string;
  isConfigured: boolean;
  isVerificationConfigured: boolean;
  configError?: string;
}

function readEnv(env: any, key: string): string {
  const fromContext = env?.[key];
  if (typeof fromContext === "string" && fromContext.trim()) {
    return fromContext.trim();
  }
  const fromProcess = typeof process !== "undefined" ? process.env?.[key] : undefined;
  if (typeof fromProcess === "string" && fromProcess.trim()) {
    return fromProcess.trim();
  }
  return "";
}

function isPlaceholder(value: string): boolean {
  if (!value) return true;
  const lower = value.toLowerCase();
  return lower.includes("sample_") || lower.includes("your_") || lower.includes("placeholder");
}

function normalizeLiveBaseUrl(raw: string): string {
  const trimmed = (raw || LIVE_MONNIFY_URL).trim().replace(/\/+$/, "");
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:") {
    throw new Error("MONNIFY_BASE_URL must use HTTPS (https://api.monnify.com).");
  }
  if (parsed.hostname.toLowerCase().includes("sandbox")) {
    throw new Error(
      "Sandbox URLs are disabled. Set MONNIFY_BASE_URL=https://api.monnify.com and use live API keys."
    );
  }
  return parsed.origin;
}

export function getMonnifyConfig(env?: any): MonnifyConfig {
  const rawBaseUrl = readEnv(env, "MONNIFY_BASE_URL") || LIVE_MONNIFY_URL;
  const apiKey = readEnv(env, "MONNIFY_API_KEY");
  const secretKey = readEnv(env, "MONNIFY_SECRET_KEY");
  const contractCode = readEnv(env, "MONNIFY_CONTRACT_CODE");

  let baseUrl = LIVE_MONNIFY_URL;
  let configError: string | undefined;

  try {
    baseUrl = normalizeLiveBaseUrl(rawBaseUrl);
  } catch (err: any) {
    configError = err?.message || "Invalid MONNIFY_BASE_URL.";
  }

  if (!configError && apiKey.startsWith("MK_TEST_")) {
    configError = "Test API key detected. Use your live Monnify API key (MK_PROD_...).";
  }

  if (!configError && secretKey.startsWith("SK_TEST_")) {
    configError = "Test secret key detected. Use your live Monnify secret key.";
  }

  const hasAuthKeys = !configError && !isPlaceholder(apiKey) && !isPlaceholder(secretKey);

  return {
    baseUrl,
    apiKey,
    secretKey,
    contractCode,
    isConfigured: hasAuthKeys && !isPlaceholder(contractCode),
    isVerificationConfigured: hasAuthKeys,
    configError,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), MONNIFY_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getMonnifyAccessToken(config: MonnifyConfig): Promise<string> {
  const safeBaseUrl = normalizeLiveBaseUrl(config.baseUrl);
  const basicAuth = btoa(`${config.apiKey}:${config.secretKey}`);

  const res = await fetchWithTimeout(`${safeBaseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicAuth}`,
      "Content-Type": "application/json",
    },
  });

  const data: any = await res.json().catch(() => ({}));
  const token = data?.responseBody?.accessToken;
  if (!res.ok || !data?.requestSuccessful || typeof token !== "string" || !token) {
    const msg =
      typeof data?.responseMessage === "string" && data.responseMessage
        ? data.responseMessage
        : `Monnify authentication failed (status ${res.status}).`;
    throw new Error(msg);
  }

  return token;
}

export interface MonnifyInitParams {
  amount: number;
  customerName: string;
  customerEmail: string;
  paymentReference: string;
  paymentDescription: string;
  currencyCode: string;
  redirectUrl: string;
}

export async function initMonnifyTransaction(
  config: MonnifyConfig,
  params: MonnifyInitParams
): Promise<{ checkoutUrl?: string; transactionReference?: string }> {
  const safeBaseUrl = normalizeLiveBaseUrl(config.baseUrl);
  const accessToken = await getMonnifyAccessToken(config);

  const res = await fetchWithTimeout(
    `${safeBaseUrl}/api/v1/merchant/transactions/init-transaction`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: Number(params.amount),
        customerName: params.customerName,
        customerEmail: params.customerEmail,
        paymentReference: params.paymentReference,
        paymentDescription: params.paymentDescription,
        currencyCode: params.currencyCode || "NGN",
        contractCode: config.contractCode,
        redirectUrl: params.redirectUrl,
        paymentMethods: ["CARD", "ACCOUNT_TRANSFER", "USSD"],
      }),
    }
  );

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.requestSuccessful) {
    const msg =
      typeof data?.responseMessage === "string" && data.responseMessage
        ? data.responseMessage
        : `Monnify initialization failed (status ${res.status}).`;
    throw new Error(msg);
  }

  return {
    checkoutUrl: data?.responseBody?.checkoutUrl,
    transactionReference: data?.responseBody?.transactionReference,
  };
}

export async function verifyMonnifyTransaction(
  config: MonnifyConfig,
  paymentReference: string,
  transactionReference?: string
): Promise<{
  verified: boolean;
  paymentStatus: string;
  amountPaid: number;
  transactionReference?: string;
  paymentReference?: string;
  message?: string;
}> {
  const safeBaseUrl = normalizeLiveBaseUrl(config.baseUrl);
  const accessToken = await getMonnifyAccessToken(config);

  const queryParam = transactionReference
    ? `transactionReference=${encodeURIComponent(transactionReference)}`
    : `paymentReference=${encodeURIComponent(paymentReference)}`;

  const res = await fetchWithTimeout(
    `${safeBaseUrl}/api/v2/merchant/transactions/query?${queryParam}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.requestSuccessful || !data?.responseBody) {
    return {
      verified: false,
      paymentStatus: "FAILED",
      amountPaid: 0,
      message:
        typeof data?.responseMessage === "string" && data.responseMessage
          ? data.responseMessage
          : `Monnify verification returned status ${res.status}.`,
    };
  }

  const body = data.responseBody;
  const paymentStatus = String(body.paymentStatus || "").toUpperCase();
  const amountPaid = Number(body.amountPaid || 0);

  return {
    verified: paymentStatus === "PAID",
    paymentStatus,
    amountPaid,
    transactionReference: body.transactionReference,
    paymentReference: body.paymentReference,
    message: data.responseMessage,
  };
}

export async function verifyMonnifyNin(
  config: MonnifyConfig,
  nin: string
): Promise<{ ok: boolean; status: number; data: any; message?: string }> {
  const safeBaseUrl = normalizeLiveBaseUrl(config.baseUrl);
  const accessToken = await getMonnifyAccessToken(config);

  const res = await fetchWithTimeout(`${safeBaseUrl}/api/v1/vas/nin-details`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ nin }),
  });

  const data: any = await res.json().catch(() => ({}));
  const ok = res.ok && data?.requestSuccessful !== false;
  const message =
    typeof data?.responseMessage === "string" && data.responseMessage
      ? data.responseMessage
      : typeof data?.message === "string" && data.message
      ? data.message
      : !ok
      ? `Monnify NIN lookup returned status ${res.status}.`
      : undefined;

  return { ok, status: res.status, data, message };
}
