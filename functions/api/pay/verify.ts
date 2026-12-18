import { getSubmissionById, updateSubmission } from "../../../lib/db";
import { getMonnifyConfig, verifyMonnifyTransaction } from "../../../lib/monnify";

export const onRequestPost = async (context: any) => {
  try {
    const { submissionId, reference, transactionReference } = (await context.request.json()) as any;

    if (!submissionId || !reference) {
      return Response.json(
        { success: false, message: "submissionId and reference are required" },
        { status: 400 }
      );
    }

    const submission = await getSubmissionById(submissionId, context.env);
    if (!submission) {
      return Response.json({ success: false, message: "Submission not found" }, { status: 404 });
    }

    const monnify = getMonnifyConfig(context.env);
    if (monnify.configError) {
      return Response.json({ success: false, message: monnify.configError }, { status: 400 });
    }

    if (!monnify.isConfigured) {
      return Response.json(
        {
          success: false,
          message:
            "Live Monnify API keys are not configured. Set MONNIFY_API_KEY, MONNIFY_SECRET_KEY, and MONNIFY_CONTRACT_CODE in .env / .env.local (or Cloudflare Pages environment variables).",
        },
        { status: 503 }
      );
    }

    let verifyResult;
    try {
      verifyResult = await verifyMonnifyTransaction(
        monnify,
        reference,
        typeof transactionReference === "string" ? transactionReference : undefined
      );
    } catch (err: any) {
      return Response.json(
        {
          success: false,
          message: err?.message || "Could not verify transaction with Monnify.",
        },
        { status: 502 }
      );
    }

    if (!verifyResult.verified) {
      return Response.json(
        {
          success: false,
          message:
            verifyResult.message ||
            `Monnify payment status is ${verifyResult.paymentStatus || "UNPAID"}.`,
        },
        { status: 400 }
      );
    }

    if (verifyResult.amountPaid < Number(submission.amount)) {
      return Response.json(
        {
          success: false,
          message: "Verified payment amount is less than the required service fee.",
        },
        { status: 400 }
      );
    }

    const updated = await updateSubmission(
      submission.id,
      {
        paymentStatus: "PAID",
        paymentReference: verifyResult.paymentReference || reference,
        paymentChannel: "monnify",
        paidAt: new Date().toISOString(),
        status: "PAID_PENDING_ACCEPTANCE",
      },
      context.env
    );

    return Response.json({
      success: true,
      message: "Payment successfully confirmed! Submission queued for processing.",
      data: updated,
    });
  } catch (error: any) {
    return Response.json({ success: false, message: error?.message || "Verification failed." }, { status: 500 });
  }
};
