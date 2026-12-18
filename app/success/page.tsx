"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Submission } from "@/lib/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import { StatusBadge, PaymentBadge } from "@/components/StatusBadge";
import {
  CheckCircle2,
  Printer,
  Search,
  Copy,
  Check,
  Shield,
  ShieldCheck,
  ArrowRight,
  Loader2,
  RefreshCw,
  AlertCircle,
  Download,
} from "lucide-react";

interface VerificationState {
  loading: boolean;
  paused?: boolean;
  configured?: boolean;
  status?: string;
  message?: string;
  result?: any;
  error?: string;
}

function getServiceLabel(serviceType: string): string {
  switch (serviceType) {
    case "VERIFICATION":
      return "NIN Verification";
    case "IPE":
      return "IPE Clearance";
    case "MOD_IPE":
      return "Mod IPE";
    case "VALIDATION":
      return "NIN Validation";
    case "MOD_VALIDATION":
      return "Mod Validation";
    case "MODIFICATION":
      return "NIN Modification";
    default:
      return serviceType;
  }
}

function extractResultFields(payload: any): Array<{ label: string; value: string }> {
  if (!payload || typeof payload !== "object") return [];
  const source =
    payload.responseBody && typeof payload.responseBody === "object" && !Array.isArray(payload.responseBody)
      ? payload.responseBody
      : payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
      ? payload.data
      : payload;
  const entries: Array<{ label: string; value: string }> = [];
  for (const [key, val] of Object.entries(source)) {
    if (key.startsWith("_")) continue;
    if (key === "photo" || key === "slip_pdf_url") continue;
    if (val === null || val === undefined || val === "") continue;
    if (typeof val === "object") continue;
    const strVal = String(val);
    if (strVal.length > 200 || strVal.startsWith("data:image/")) continue;
    entries.push({
      label: key.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2"),
      value: strVal,
    });
    if (entries.length >= 16) break;
  }
  return entries;
}

function getSafePhoto(payload: any): string | null {
  const source =
    payload?.data && typeof payload.data === "object" ? payload.data : payload;
  const photo = source?.photo;
  if (typeof photo === "string" && photo.startsWith("data:image/")) {
    return photo;
  }
  return null;
}

function getSafeSlipUrl(payload: any): string | null {
  const source =
    payload?.data && typeof payload.data === "object" ? payload.data : payload;
  const url = source?.slip_pdf_url;
  if (typeof url === "string") {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "https:") {
        return parsed.toString();
      }
    } catch {
      return null;
    }
  }
  return null;
}

function SuccessContent() {
  const searchParams = useSearchParams();
  const submissionId = searchParams.get("id") || "";

  const [submission, setSubmission] = useState<Submission | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [verification, setVerification] = useState<VerificationState>({ loading: false });
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    if (submissionId) {
      fetchSubmission();
    } else {
      setLoading(false);
    }
  }, [submissionId]);

  const runNinVerification = async (id: string) => {
    setVerification({ loading: true });
    try {
      const res = await fetch("/api/verify-nin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: id }),
      });
      const data: any = await res.json();
      if (!res.ok || !data.success) {
        setVerification({
          loading: false,
          configured: data.configured,
          error: data.message || "Unable to complete NIN verification.",
        });
        return;
      }

      if (data.paused === true) {
        setVerification({
          loading: false,
          paused: true,
          configured: true,
          status: data.status || "QUEUED_FOR_ADMIN",
          message: data.message,
        });
        return;
      }

      if (data.configured === false) {
        setVerification({
          loading: false,
          configured: false,
          status: data.status,
          message: data.message,
        });
        return;
      }

      setVerification({
        loading: false,
        configured: true,
        status: data.status || "COMPLETED",
        result: data.data,
      });
      setSubmission((prev) =>
        prev
          ? {
              ...prev,
              status: "COMPLETED",
              certificateRef: prev.certificateRef || `VER-${prev.trackingId}`,
            }
          : prev
      );
    } catch {
      setVerification({
        loading: false,
        error: "Network error while contacting the verification endpoint.",
      });
    }
  };

  const fetchSubmission = async () => {
    try {
      const res = await fetch(`/api/submissions/${submissionId}`);
      const data: any = await res.json();
      if (res.ok && data.success) {
        const sub: Submission = data.data;
        setSubmission(sub);

        if (sub.serviceType === "VERIFICATION" && sub.paymentStatus === "PAID") {
          let cachedResult: any = null;
          if (sub.additionalNotes) {
            try {
              const parsed = JSON.parse(sub.additionalNotes);
              if (parsed && parsed._type === "NIN_VERIFICATION_RESULT") {
                cachedResult = parsed;
              }
            } catch {}
          }

          if (cachedResult) {
            setVerification({
              loading: false,
              configured: true,
              status: "COMPLETED",
              result: cachedResult,
            });
          } else {
            runNinVerification(sub.id);
          }
        }
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  const copyTrackingId = () => {
    if (!submission) return;
    navigator.clipboard.writeText(submission.trackingId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
          <p className="text-sm text-slate-500">Generating transaction receipt...</p>
        </div>
      </div>
    );
  }

  if (!submission) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center space-y-4 max-w-md">
          <p className="text-slate-700">Submission not found.</p>
          <Link href="/" className="inline-block px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm">
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 sm:py-16">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="bg-emerald-600 rounded-3xl p-8 text-white shadow-xl flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left print:hidden">
          <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-10 h-10 text-white" />
          </div>
          <div className="space-y-2 flex-1">
            <span className="text-xs uppercase font-bold tracking-wider px-2.5 py-1 rounded bg-white/20 text-white inline-block">
              Payment Confirmed
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white">
              Application Successfully Submitted!
            </h1>
            <p className="text-sm text-emerald-100 leading-relaxed">
              Your payment has been reconciled. Your submission is now officially queued in the Admin Portal for
              administrative acceptance and processing.
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
          <div>
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">
              Application Tracking ID
            </span>
            <span className="font-mono text-xl sm:text-2xl font-bold text-slate-900 tracking-wider">
              {submission.trackingId}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={copyTrackingId}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy ID</span>
                </>
              )}
            </button>
            <Link
              href={`/track?q=${submission.trackingId}`}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm transition"
            >
              <Search className="w-4 h-4" />
              <span>Track Live Status</span>
            </Link>
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden p-8 sm:p-10 space-y-8 print:p-0 print:border-none print:shadow-none">
          <div className="flex items-center justify-between border-b border-slate-200 pb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-lg font-black text-slate-900 tracking-tight">
                  InstantIPE<span className="text-emerald-600">Submit</span>
                </h2>
                <p className="text-xs font-mono text-emerald-700">instantipesubmit.com.ng</p>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-400 block">Date Issued</span>
              <span className="text-xs font-semibold text-slate-800">{formatDate(submission.createdAt)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div className="space-y-3">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Service & Identifier
              </h3>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Service Category:</span>
                  <span className="font-semibold text-slate-900">{getServiceLabel(submission.serviceType)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">
                    {submission.serviceType === "IPE" || submission.serviceType === "MOD_IPE"
                      ? "15-Char Code:"
                      : "11-Digit NIN:"}
                  </span>
                  <span className="font-mono font-bold text-slate-900">{submission.identifierCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Current Status:</span>
                  <StatusBadge status={submission.status} />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Applicant Details
              </h3>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Full Name:</span>
                  <span className="font-semibold text-slate-900">{submission.applicantName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Email:</span>
                  <span className="text-slate-700">{submission.email}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Phone:</span>
                  <span className="text-slate-700">{submission.phone}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200/80 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Payment Reference:</span>
              <span className="font-mono font-semibold text-slate-800">
                {submission.paymentReference || "N/A"}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Payment Channel:</span>
              <span className="capitalize font-medium text-slate-800">
                {submission.paymentChannel?.replace("_", " ") || "Online Gateway"}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Payment Status:</span>
              <PaymentBadge status={submission.paymentStatus} />
            </div>
            <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-base font-bold text-slate-900">
              <span>Total Amount Paid:</span>
              <span className="text-xl text-emerald-600 font-extrabold">
                {formatCurrency(submission.amount)}
              </span>
            </div>
          </div>

          {submission.serviceType === "VERIFICATION" && submission.paymentStatus === "PAID" && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      NIN Verification Result
                    </h3>
                    <p className="text-xs text-slate-500">
                      Automated Verification API lookup for NIN {submission.identifierCode}
                    </p>
                  </div>
                </div>
                {!verification.loading && (
                  <button
                    type="button"
                    onClick={() => runNinVerification(submission.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition print:hidden"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{verification.result ? "Refresh" : "Retry Verification"}</span>
                  </button>
                )}
              </div>

              {verification.loading && (
                <div className="flex items-center gap-2.5 text-sm text-emerald-800 bg-white rounded-xl p-4 border border-emerald-100">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                  <span>Contacting Verification API for NIN {submission.identifierCode}...</span>
                </div>
              )}

              {!verification.loading && verification.paused && !verification.error && (
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-2.5 text-xs text-blue-900">
                  <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">Queued in Admin Portal</p>
                    <p className="leading-relaxed">
                      {verification.message ||
                        "Automated API lookup is currently paused. Your 11-digit NIN verification submission has been sent to the Admin Portal for processing."}
                    </p>
                  </div>
                </div>
              )}

              {!verification.loading && !verification.paused && verification.configured === false && !verification.error && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">Verification API Not Configured Yet</p>
                    <p className="leading-relaxed">
                      {verification.message ||
                        "Add your live MYNINVERIFY_API_KEY (mnv_live_...) to .env / .env.local (or Cloudflare Pages environment variables), then click Retry Verification."}
                    </p>
                  </div>
                </div>
              )}

              {!verification.loading && verification.error && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-2.5 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Verification Request Failed</p>
                    <p>{verification.error}</p>
                  </div>
                </div>
              )}

              {!verification.loading && verification.result && (() => {
                const fields = extractResultFields(verification.result.data);
                const photo = getSafePhoto(verification.result.data);
                const slipUrl = getSafeSlipUrl(verification.result.data);
                return (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row gap-4 items-start">
                      {photo && (
                        <div className="w-24 h-28 rounded-xl border-2 border-emerald-500 overflow-hidden shadow-md shrink-0 bg-white">
                          <img
                            src={photo}
                            alt="Verified Identity Portrait"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      {fields.length > 0 && (
                        <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {fields.map((field) => (
                            <div
                              key={field.label}
                              className="bg-white rounded-xl border border-emerald-100 px-3.5 py-2.5 text-xs"
                            >
                              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                                {field.label}
                              </span>
                              <span className="font-semibold text-slate-900 break-words">{field.value}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {slipUrl && (
                      <div className="flex flex-wrap items-center gap-3 print:hidden">
                        <a
                          href={slipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                        >
                          <Download className="w-4 h-4" />
                          <span>Download Official PDF Slip</span>
                        </a>
                      </div>
                    )}

                    <div className="print:hidden">
                      <button
                        type="button"
                        onClick={() => setShowRawJson((prev) => !prev)}
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline"
                      >
                        {showRawJson ? "Hide Raw API Response" : "View Raw API Response"}
                      </button>
                      {showRawJson && (
                        <pre className="mt-2 p-3 rounded-xl bg-slate-900 text-emerald-300 text-[11px] overflow-x-auto max-h-64">
                          {JSON.stringify(verification.result.data, null, 2)}
                        </pre>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          <div className="text-xs text-slate-500 leading-relaxed border-t border-slate-200 pt-4 space-y-1">
            <p className="font-bold text-slate-700">Next Steps & Processing Information:</p>
            {submission.serviceType === "VERIFICATION" ? (
              <>
                <p>
                  1. Your ₦150 NIN verification request is paid and linked to tracking ID{" "}
                  <strong>{submission.trackingId}</strong>.
                </p>
                <p>
                  2. Your 11-digit NIN verification submission is queued in the Admin Portal for officer review and
                  processing (automated API lookup is currently paused).
                </p>
                <p>
                  3. You can revisit this receipt or check <strong>/track</strong> at any time using{" "}
                  <strong>{submission.trackingId}</strong>.
                </p>
              </>
            ) : (
              <>
                <p>
                  1. Your application is now visible to the clearance administrators in the verification console.
                </p>
                <p>
                  2. An authorized officer will review your {submission.serviceType} submission and accept it into the
                  synchronization queue.
                </p>
                <p>
                  3. You can revisit this portal at any time and enter tracking ID <strong>{submission.trackingId}</strong> to
                  download your clearance slip upon completion.
                </p>
              </>
            )}
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 print:hidden">
            <button
              onClick={handlePrint}
              className="w-full sm:w-auto px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition"
            >
              <Printer className="w-4 h-4" />
              <span>Print Official Receipt</span>
            </button>

            <Link
              href="/"
              className="text-xs text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1"
            >
              <span>Return to Home</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
        </div>
      }
    >
      <SuccessContent />
    </Suspense>
  );
}

