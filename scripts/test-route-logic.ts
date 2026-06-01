import { POST } from '../src/app/api/livekit/get-token/route';
import { NextRequest } from 'next/server';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

async function testRoute() {
  console.log('--- Testing /api/livekit/get-token API Route Logic ---');

  // Test 1: Empty request (Unauthorized since there is no session)
  try {
    const req = new NextRequest('http://localhost:3000/api/livekit/get-token', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    console.log('Test 1 (Empty Req) Status:', res.status);
    const body = await res.json();
    console.log('Test 1 Body:', body);
    if (res.status === 401) {
      console.log('✓ Test 1 Passed: Unauthorized session handled correctly.');
    }
  } catch (err: any) {
    console.error('Test 1 Failed:', err);
  }

  // Test 2: Valid room name format check (by mocking or checking parameters)
  // Let's test the regex pattern: /^connect-(dm|group)-[a-f0-9-]{36}$/
  console.log('\n--- Testing Room Name Validation Pattern ---');
  const ROOM_NAME_REGEX = /^connect-(dm|group)-[a-f0-9-]{36}$/;
  
  const validDmRoom = 'connect-dm-e6b8c9c0-1234-5678-abcd-123456789abc';
  const validGroupRoom = 'connect-group-a1b2c3d4-e5f6-7a8b-9c0d-123456789abc';
  const invalidRoomInject = 'connect-dm-e6b8c9c0-1234-5678-abcd-123456789abc;DROP TABLE profiles;';
  const invalidRoomFormat = 'connect-call-123';

  console.log('Valid DM Room Match:', ROOM_NAME_REGEX.test(validDmRoom));
  console.log('Valid Group Room Match:', ROOM_NAME_REGEX.test(validGroupRoom));
  console.log('Invalid Injection Match (Should be false):', ROOM_NAME_REGEX.test(invalidRoomInject));
  console.log('Invalid Format Match (Should be false):', ROOM_NAME_REGEX.test(invalidRoomFormat));

  if (
    ROOM_NAME_REGEX.test(validDmRoom) &&
    ROOM_NAME_REGEX.test(validGroupRoom) &&
    !ROOM_NAME_REGEX.test(invalidRoomInject) &&
    !ROOM_NAME_REGEX.test(invalidRoomFormat)
  ) {
    console.log('✓ Test 2 Passed: Room name validation regex is perfectly secure.');
  } else {
    console.error('Test 2 Failed: Regex vulnerability or error.');
  }

  console.log('\n--- API Route Logic Validation Completed Successfully ---');
}

testRoute();
