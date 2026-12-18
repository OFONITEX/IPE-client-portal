import { getSubmissionById, updateSubmission } from "../../lib/db";
import { getMyNinVerifyConfig, verifyNinWithMyNinVerify } from "../../lib/myninverify";

function parseCachedResult(additionalNotes?: string): any | null {
  if (!additionalNotes) return null;
  try {
    const parsed = JSON.parse(additionalNotes);
    if (parsed && parsed._type === "NIN_VERIFICATION_RESULT") {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export const onRequestPost = async (context: any) => {
  try {
    const body = (await context.request.json().catch(() => ({}))) as { submissionId?: string };
    const submissionId = typeof body?.submissionId === "string" ? body.submissionId.trim() : "";

    if (!submissionId) {
      return Response.json(
        { success: false, message: "submissionId is required." },
        { status: 400 }
      );
    }

    const submission = await getSubmissionById(submissionId, context.env);
    if (!submission) {
      return Response.json(
        { success: false, message: "Submission not found." },
        { status: 404 }
      );
    }

    if (submission.serviceType !== "VERIFICATION") {
      return Response.json(
        { success: false, message: "This endpoint only supports VERIFICATION submissions." },
        { status: 400 }
      );
    }

    if (submission.paymentStatus !== "PAID") {
      return Response.json(
        { success: false, message: "Payment must be confirmed before running NIN verification." },
        { status: 402 }
      );
    }

    // Return cached result if verification has already completed for this submission
    const cached = parseCachedResult(submission.additionalNotes);
    if (cached) {
      return Response.json({
        success: true,
        configured: true,
        cached: true,
        status: "COMPLETED",
        data: cached,
      });
    }

    // External verification API calls are paused while focusing on Admin Portal linking.
    // Set ENABLE_LIVE_VERIFICATION_API=true in .env / .dev.vars / Cloudflare Pages to resume live lookups.
    const liveApiEnabled =
      String(context.env?.ENABLE_LIVE_VERIFICATION_API || "").toLowerCase() === "true";
    if (!liveApiEnabled) {
      return Response.json({
        success: true,
        paused: true,
        configured: true,
        status: "QUEUED_FOR_ADMIN",
        message:
          "Automated API lookup is currently paused. Your 11-digit NIN verification request has been sent to the Admin Portal for processing.",
      });
    }

    const config = getMyNinVerifyConfig(context.env);
    if (config.configError) {
      return Response.json(
        { success: false, configured: false, message: config.configError },
        { status: 400 }
      );
    }

    if (!config.isConfigured) {
      return Response.json({
        success: true,
        configured: false,
        status: "PENDING_API_CONFIG",
        message:
          "MyNINVerify API key is not configured yet. Add your live MYNINVERIFY_API_KEY (mnv_live_...) to .env / .env.local (or Cloudflare Pages environment variables) to enable live NIN verification.",
      });
    }

    const lookup = await verifyNinWithMyNinVerify(
      config,
      submission.identifierCode,
      submission.trackingId,
      config.defaultSlipType
    );

    if (!lookup.ok) {
      const responseStatus =
        lookup.errorCode === "RECORD_NOT_FOUND"
          ? 404
          : lookup.httpStatus >= 400 && lookup.httpStatus < 600
          ? lookup.httpStatus
          : 502;
      return Response.json(
        {
          success: false,
          configured: true,
          status: lookup.status,
          errorCode: lookup.errorCode,
          billing: lookup.billing,
          message: lookup.message || "NIN verification failed.",
        },
        { status: responseStatus }
      );
    }

    const resultRecord = {
      _type: "NIN_VERIFICATION_RESULT",
      verifiedAt: new Date().toISOString(),
      provider: "myninverify",
      nin: submission.identifierCode,
      reference: submission.trackingId,
      data: lookup.data,
      billing: lookup.billing,
    };

    const certRef =
      submission.certificateRef || lookup.billing?.reference || `VER-${submission.trackingId}`;
    await updateSubmission(
      submission.id,
      {
        status: "COMPLETED",
        certificateRef: certRef,
        additionalNotes: JSON.stringify(resultRecord),
      },
      context.env
    );

    return Response.json({
      success: true,
      configured: true,
      cached: false,
      status: "COMPLETED",
      data: resultRecord,
    });
  } catch {
    return Response.json(
      { success: false, message: "An unexpected error occurred during NIN verification." },
      { status: 500 }
    );
  }
};
