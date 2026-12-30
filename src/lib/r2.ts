import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

declare global {
  // eslint-disable-next-line no-var
  var __yogiR2Client: S3Client | undefined;
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

export function getR2Config() {
  return {
    accountId: requiredEnv("CLOUDFLARE_ACCOUNT_ID"),
    privateBucket: requiredEnv("R2_PRIVATE_BUCKET"),
    publicBucket: requiredEnv("R2_PUBLIC_BUCKET"),
    publicBaseUrl: requiredEnv("R2_PUBLIC_BASE_URL").replace(/\/$/, ""),
  };
}

export function getR2Client(): S3Client {
  if (!globalThis.__yogiR2Client) {
    globalThis.__yogiR2Client = new S3Client({
      region: "auto",
      endpoint: `https://${requiredEnv("CLOUDFLARE_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: requiredEnv("R2_ACCESS_KEY_ID"),
        secretAccessKey: requiredEnv("R2_SECRET_ACCESS_KEY"),
      },
    });
  }
  return globalThis.__yogiR2Client;
}

export async function presignPrivatePut(key: string, contentType: string, expiresIn = 900): Promise<string> {
  const { privateBucket } = getR2Config();
  const command = new PutObjectCommand({
    Bucket: privateBucket,
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(getR2Client(), command, { expiresIn });
}

export async function headPrivateObject(key: string): Promise<{ size: number; contentType: string } | null> {
  const { privateBucket } = getR2Config();
  try {
    const result = await getR2Client().send(new HeadObjectCommand({ Bucket: privateBucket, Key: key }));
    return { size: Number(result.ContentLength ?? 0), contentType: result.ContentType ?? "" };
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    if (status === 404) return null;
    throw error;
  }
}

export function publicUrl(key: string): string {
  const { publicBaseUrl } = getR2Config();
  return `${publicBaseUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
}
