/**
 * Ask Modal to process one job immediately. The cron sweep in the worker is
 * still the safety net if this request fails or Modal is briefly unavailable.
 */
export async function triggerJobProcessing(jobId: string): Promise<void> {
  const url = process.env.MODAL_TRIGGER_URL;
  const secret = process.env.MODAL_TRIGGER_SECRET;
  if (!url || !secret) {
    console.warn("MODAL_TRIGGER_URL / MODAL_TRIGGER_SECRET not configured; cron sweep will pick up", jobId);
    return;
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-yogi-secret": secret },
      body: JSON.stringify({ job_id: jobId }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      console.error("Modal trigger returned", response.status, "for job", jobId);
    }
  } catch (error) {
    console.error("Modal trigger failed for job", jobId, error);
  }
}
