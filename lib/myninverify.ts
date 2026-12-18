const LIVE_MYNINVERIFY_BASE_URL = "https://myninverify.com/api/v1";
const MYNINVERIFY_TIMEOUT_MS = 25000;

export type MyNinVerifySlipType = "standard" | "regular" | "premium" | "vnin";

const VALID_SLIP_TYPES: MyNinVerifySlipType[] = ["standard", "regular", "premium", "vnin"];

export interface MyNinVerifyConfig {
  baseUrl: string;
  apiKey: string;
  defaultSlipType: MyNinVerifySlipType;
  isConfigured: boolean;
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
  return (
    lower.includes("your_api_key_here") ||
    lower.includes("sample_") ||
    lower.includes("placeholder")
  );
}

function normalizeLiveBaseUrl(raw: string): string {
  const trimmed = (raw || LIVE_MYNINVERIFY_BASE_URL).trim().replace(/\/+$/, "");
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:") {
    throw new Error("MYNINVERIFY_BASE_URL must use HTTPS.");
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
}

export function getMyNinVerifyConfig(env?: any): MyNinVerifyConfig {
  const rawBaseUrl = readEnv(env, "MYNINVERIFY_BASE_URL") || LIVE_MYNINVERIFY_BASE_URL;
  const apiKey = readEnv(env, "MYNINVERIFY_API_KEY");
  const rawSlipType = readEnv(env, "MYNINVERIFY_DEFAULT_SLIP_TYPE").toLowerCase();

  let baseUrl = LIVE_MYNINVERIFY_BASE_URL;
  let configError: string | undefined;

  try {
    baseUrl = normalizeLiveBaseUrl(rawBaseUrl);
  } catch (err: any) {
    configError = err?.message || "Invalid MYNINVERIFY_BASE_URL.";
  }

  if (!configError && apiKey.toLowerCase().startsWith("mnv_test_")) {
    configError = "Test API key detected. Use your live MyNINVerify API key (mnv_live_...).";
  }

  const defaultSlipType: MyNinVerifySlipType = VALID_SLIP_TYPES.includes(
    rawSlipType as MyNinVerifySlipType
  )
    ? (rawSlipType as MyNinVerifySlipType)
    : "premium";

  return {
    baseUrl,
    apiKey,
    defaultSlipType,
    isConfigured: !configError && !isPlaceholder(apiKey),
    configError,
  };
}

export interface MyNinVerifyResult {
  ok: boolean;
  httpStatus: number;
  status: string;
  errorCode?: string;
  message?: string;
  data?: any;
  billing?: {
    charged: boolean;
    amount_debited: number;
    cached_24h: boolean;
    idempotent_replay: boolean;
    additional_slip: boolean;
    reference: string | null;
  };
}

export async function verifyNinWithMyNinVerify(
  config: MyNinVerifyConfig,
  nin: string,
  idempotencyKey: string,
  slipType?: MyNinVerifySlipType
): Promise<MyNinVerifyResult> {
  const safeBaseUrl = normalizeLiveBaseUrl(config.baseUrl);
  const chosenSlipType =
    slipType && VALID_SLIP_TYPES.includes(slipType) ? slipType : config.defaultSlipType;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), MYNINVERIFY_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${safeBaseUrl}/verify/nin`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        nin,
        slip_type: chosenSlipType,
        idempotency_key: idempotencyKey,
      }),
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    const isAbort = err?.name === "AbortError";
    return {
      ok: false,
      httpStatus: isAbort ? 504 : 502,
      status: isAbort ? "TIMEOUT" : "ERROR",
      errorCode: isAbort ? "GATEWAY_TIMEOUT" : "NETWORK_ERROR",
      message: isAbort
        ? "MyNINVerify request timed out. Safe to retry with the same tracking reference."
        : "Could not reach MyNINVerify API gateway.",
    };
  }
  clearTimeout(timeoutId);

  const payload: any = await res.json().catch(() => ({}));
  const rawBilling = payload?.billing;
  // Omit remaining_balance so operator wallet balance is never stored or leaked to clients
  const safeBilling = rawBilling
    ? {
        charged: Boolean(rawBilling.charged),
        amount_debited: Number(rawBilling.amount_debited || 0),
        cached_24h: Boolean(rawBilling.cached_24h),
        idempotent_replay: Boolean(rawBilling.idempotent_replay),
        additional_slip: Boolean(rawBilling.additional_slip),
        reference: typeof rawBilling.reference === "string" ? rawBilling.reference : null,
      }
    : undefined;

  // Per MyNINVerify docs, RECORD_NOT_FOUND can return HTTP 200 with success: false.
  // Always check payload.success and payload.status instead of HTTP status alone.
  const isSuccess = res.ok && payload?.success === true && payload?.status === "COMPLETED";

  if (!isSuccess) {
    const errorCode =
      typeof payload?.error_code === "string" ? payload.error_code : undefined;
    let message =
      typeof payload?.error === "string" && payload.error
        ? payload.error
        : typeof payload?.message === "string" && payload.message
        ? payload.message
        : `MyNINVerify returned status ${res.status}.`;

    if (res.status === 401) {
      message = "Invalid MYNINVERIFY_API_KEY. Please verify your live API key.";
    } else if (res.status === 402 || errorCode === "INSUFFICIENT_FUNDS") {
      message = "Insufficient MyNINVerify API wallet balance. Please top up your wallet.";
    }

    return {
      ok: false,
      httpStatus: res.status,
      status: String(payload?.status || "FAILED"),
      errorCode,
      message,
      billing: safeBilling,
    };
  }

  return {
    ok: true,
    httpStatus: res.status,
    status: "COMPLETED",
    data: payload.data,
    billing: safeBilling,
  };
}
