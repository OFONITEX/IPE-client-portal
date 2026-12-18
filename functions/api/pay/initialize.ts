import { getSubmissionById, getSettings, updateSubmission } from "../../../lib/db";
import { generatePaymentReference } from "../../../lib/utils";
import { getMonnifyConfig, initMonnifyTransaction } from "../../../lib/monnify";

export const onRequestPost = async (context: any) => {
  try {
    const { submissionId } = (await context.request.json()) as any;

    if (!submissionId) {
      return Response.json({ success: false, message: "submissionId is required" }, { status: 400 });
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

    const settings = await getSettings(context.env);
    const reference = generatePaymentReference();
    const currency = settings.currency || "NGN";

    await updateSubmission(
      submission.id,
      {
        paymentReference: reference,
      },
      context.env
    );

    const origin = new URL(context.request.url).origin;
    const redirectUrl = `${origin}/pay?id=${encodeURIComponent(
      submission.id
    )}&paymentReference=${encodeURIComponent(reference)}`;

    const initResult = await initMonnifyTransaction(monnify, {
      amount: submission.amount,
      customerName: submission.applicantName,
      customerEmail: submission.email,
      paymentReference: reference,
      paymentDescription: `InstantIPESubmit ${submission.serviceType} (${submission.trackingId})`,
      currencyCode: currency,
      redirectUrl,
    });

    return Response.json({
      success: true,
      data: {
        reference,
        transactionReference: initResult.transactionReference,
        checkoutUrl: initResult.checkoutUrl,
        apiKey: monnify.apiKey,
        contractCode: monnify.contractCode,
        amount: submission.amount,
        email: submission.email,
        applicantName: submission.applicantName,
        serviceType: submission.serviceType,
        trackingId: submission.trackingId,
        currency,
      },
    });
  } catch (error: any) {
    return Response.json(
      { success: false, message: error?.message || "Failed to initialize Monnify payment." },
      { status: 502 }
    );
  }
};
