import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { encryptSecret } from '@/lib/crypto/storage-encryption';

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
      secretAccessKey, // Plaintext
    } = body;

    // Validate required fields
    if (!providerType || !bucketName || !accessKeyId || !secretAccessKey) {
      return NextResponse.json(
        { error: 'Missing required fields: providerType, bucketName, accessKeyId, secretAccessKey' },
        { status: 400 }
      );
    }

    // Encrypt the secret access key
    const { encrypted, iv } = encryptSecret(secretAccessKey);

    // Deactivate any existing active provider for this user
    await supabase
      .from('storage_providers')
      .update({ is_active: false })
      .eq('user_id', user.id)
      .eq('is_active', true);

    // Insert the new provider
    const { data, error } = await supabase
      .from('storage_providers')
      .insert({
        user_id: user.id,
        provider_type: providerType,
        bucket_name: bucketName,
        region: region || null,
        endpoint_url: endpointUrl || null,
        access_key_id: accessKeyId,
        secret_key_encrypted: encrypted,
        iv,
        is_active: true,
      })
      .select()
      .single();

    if (error) {
      console.error('[storage-provider POST] DB insert error:', error);
      throw error;
    }

    return NextResponse.json({
      success: true,
      provider: {
        id: data.id,
        providerType: data.provider_type,
        bucketName: data.bucket_name,
        isActive: data.is_active,
      },
    });
  } catch (error: any) {
    console.error('[storage-provider POST] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to save storage provider' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: providers, error } = await supabase
      .from('storage_providers')
      .select('id, provider_type, bucket_name, region, endpoint_url, is_active, created_at')
      // NEVER select secret_key_encrypted, iv, or access_key_id in GET responses
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json({ providers: providers || [] });
  } catch (error: any) {
    console.error('[storage-provider GET] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch providers' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const providerId = searchParams.get('id');

    if (!providerId) {
      return NextResponse.json({ error: 'Provider ID required' }, { status: 400 });
    }

    const { error } = await supabase
      .from('storage_providers')
      .delete()
      .eq('id', providerId)
      .eq('user_id', user.id); // RLS + explicit check

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[storage-provider DELETE] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete provider' },
      { status: 500 }
    );
  }
}
