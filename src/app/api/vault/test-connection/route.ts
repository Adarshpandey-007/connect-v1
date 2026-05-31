import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createS3Client } from '@/lib/s3/client-factory';

const TEST_FILE_KEY = '.connect-test-probe';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      providerType,
      bucketName,
      region,
      endpointUrl,
      accessKeyId,
      secretAccessKey,
    } = body;

    if (!providerType || !bucketName || !accessKeyId || !secretAccessKey) {
      return NextResponse.json(
        { error: 'Missing credentials fields to test connection' },
        { status: 400 }
      );
    }

    // Create client using the factory
    const s3Client = createS3Client({
      providerType,
      region: region || null,
      endpointUrl: endpointUrl || null,
      accessKeyId,
      secretAccessKey,
    });

    try {
      // 1. Try to PUT a small probe file
      await s3Client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: TEST_FILE_KEY,
          Body: 'connect_storage_test_probe_data',
          ContentType: 'text/plain',
        })
      );

      // 2. Try to DELETE the probe file
      await s3Client.send(
        new DeleteObjectCommand({
          Bucket: bucketName,
          Key: TEST_FILE_KEY,
        })
      );

      s3Client.destroy();

      return NextResponse.json({ success: true });
    } catch (s3Error: any) {
      s3Client.destroy();
      console.error('[test-connection] S3 operations failed:', s3Error);
      return NextResponse.json(
        { error: `Connection failed: ${s3Error.message || s3Error.name || 'Unknown S3 error'}. Check bucket name, credentials, and CORS configuration.` },
        { status: 400 }
      );
    }

  } catch (error: any) {
    console.error('[test-connection] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
