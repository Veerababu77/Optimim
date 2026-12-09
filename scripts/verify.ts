import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD || 'Optimim@2026';

if (!SUPABASE_URL || !ANON_KEY) {
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY');
  process.exit(1);
}

async function loginAs(username: string) {
  const client = createClient(SUPABASE_URL!, ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: `${username}@optimimglobal.internal`,
    password: PASSWORD,
  });
  if (error || !data.user) {
    throw new Error(`Login failed for ${username}: ${error?.message}`);
  }
  return client;
}

async function runVerification() {
  console.log('Running Optimim Global RLS & Workflow Verification...');

  const empClient = await loginAs('molding.emp');
  const hodClient = await loginAs('molding.hod');
  const adminClient = await loginAs('admin');

  // 1. Employee sees Level 1 + Molding only, never Sintering/Quality/etc., and ZERO change_requests
  const { data: empDocs, error: empDocErr } = await empClient.from('documents').select('id, level, department_id, doc_number');
  assert.ifError(empDocErr);
  const { data: empProfile } = await empClient.from('app_users').select('department_id, role').single();
  assert.equal(empProfile?.role, 'employee');
  for (const d of empDocs || []) {
    if (d.level === 1) {
      assert.equal(d.department_id, null);
    } else {
      assert.equal(d.department_id, empProfile?.department_id, `Employee saw foreign dept doc ${d.doc_number}`);
    }
  }
  const { data: empReqs } = await empClient.from('change_requests').select('id');
  assert.equal(empReqs?.length ?? 0, 0, 'Employee should never see any change requests');

  // Employee cannot insert into documents
  const { error: empInsertErr } = await empClient.from('documents').insert({
    name: 'Unauthorized',
    doc_number: 'UNAUTH-001',
    level: 1,
    category_id: (await empClient.from('document_categories').select('id').eq('level', 1).limit(1).single()).data!.id,
    uploaded_by: 'hacker',
    file_path: 'live/1/common/bad.txt',
    file_name: 'bad.txt',
  });
  assert.ok(empInsertErr, 'Employee direct insert into documents must fail RLS');

  // 2. HOD cannot directly insert into documents or upload to live/
  const { error: hodInsertErr } = await hodClient.from('documents').insert({
    name: 'Unauthorized HOD direct',
    doc_number: 'UNAUTH-HOD-001',
    level: 2,
    category_id: (await hodClient.from('document_categories').select('id').eq('level', 2).limit(1).single()).data!.id,
    department_id: empProfile?.department_id,
    uploaded_by: 'hod',
    file_path: 'live/2/bad.txt',
    file_name: 'bad.txt',
  });
  assert.ok(hodInsertErr, 'HOD direct insert into documents must fail RLS');

  // 3. HOD submits New Request -> Admin rejects -> HOD resubmits under SAME Request ID -> Admin approves -> Edit Request -> Admin approves -> Verify versions preserved
  const l2Cat = (await hodClient.from('document_categories').select('id').eq('level', 2).limit(1).single()).data!;
  const testDocNum = `VERIFY-${Date.now()}`;
  const reqFile1 = `requests/${empProfile!.department_id}/${crypto.randomUUID()}_v1.txt`;
  const { error: hodUpErr } = await hodClient.storage.from('documents').upload(reqFile1, Buffer.from('Draft v1'), { contentType: 'text/plain' });
  assert.ifError(hodUpErr);

  const { data: newReq, error: subErr } = await hodClient.rpc('submit_change_request', {
    p_request_type: 'new',
    p_document_id: null,
    p_requested_by_name: 'Ramesh K',
    p_change_description: 'Initial draft for verification',
    p_reason: 'Acceptance test',
    p_proposed_name: 'Verification Test SOP',
    p_proposed_doc_number: testDocNum,
    p_proposed_level: 2,
    p_proposed_category_id: l2Cat.id,
    p_proposed_subcategory_id: null,
    p_proposed_version: 1,
    p_proposed_effective_date: '2026-12-09',
    p_proposed_revision_date: '2026-12-09',
    p_proposed_description: 'Verification document',
    p_proposed_file_path: reqFile1,
    p_proposed_file_name: 'v1.txt',
    p_proposed_file_type: 'text/plain',
    p_proposed_file_extension: 'txt',
    p_proposed_file_size: 8,
  });
  assert.ifError(subErr);
  assert.equal(newReq.status, 'pending');

  // Reject
  const { data: rejectedReq, error: rejErr } = await adminClient.rpc('reject_change_request', {
    p_request_id: newReq.id,
    p_rejection_reason: 'Please add safety note',
    p_admin_comment: 'Check section 2',
  });
  assert.ifError(rejErr);
  assert.equal(rejectedReq.status, 'rejected');

  // Resubmit same request ID
  const reqFile1b = `requests/${empProfile!.department_id}/${crypto.randomUUID()}_v1b.txt`;
  await hodClient.storage.from('documents').upload(reqFile1b, Buffer.from('Draft v1 revised'), { contentType: 'text/plain' });
  const { data: resubReq, error: resubErr } = await hodClient.rpc('resubmit_change_request', {
    p_request_id: newReq.id,
    p_requested_by_name: 'Ramesh K',
    p_change_description: 'Added safety note',
    p_reason: 'Addressed admin feedback',
    p_proposed_file_path: reqFile1b,
    p_proposed_file_name: 'v1b.txt',
    p_proposed_file_type: 'text/plain',
    p_proposed_file_extension: 'txt',
    p_proposed_file_size: 16,
  });
  assert.ifError(resubErr);
  assert.equal(resubReq.id, newReq.id);
  assert.equal(resubReq.request_code, newReq.request_code);
  assert.equal(resubReq.status, 'resubmitted');
  assert.equal(resubReq.current_round, 2);

  // Approve
  const { data: approvedReq, error: appErr } = await adminClient.rpc('approve_change_request', {
    p_request_id: newReq.id,
    p_admin_comment: 'Looks good',
  });
  assert.ifError(appErr);
  assert.equal(approvedReq.status, 'approved');
  assert.ok(approvedReq.document_id);

  // Duplicate doc number blocked
  const { error: dupErr } = await hodClient.rpc('submit_change_request', {
    p_request_type: 'new',
    p_document_id: null,
    p_requested_by_name: 'Ramesh K',
    p_change_description: 'Duplicate test',
    p_reason: 'Should fail',
    p_proposed_name: 'Dup Test',
    p_proposed_doc_number: testDocNum,
    p_proposed_level: 2,
    p_proposed_category_id: l2Cat.id,
    p_proposed_file_path: reqFile1b,
    p_proposed_file_name: 'v1b.txt',
    p_proposed_file_type: 'text/plain',
    p_proposed_file_extension: 'txt',
    p_proposed_file_size: 16,
  });
  assert.ok(dupErr, 'Duplicate document number must be blocked');

  // Edit request -> Approve -> Verify v1 and v2 both exist
  const reqFile2 = `requests/${empProfile!.department_id}/${crypto.randomUUID()}_v2.txt`;
  await hodClient.storage.from('documents').upload(reqFile2, Buffer.from('Draft v2'), { contentType: 'text/plain' });
  const { data: editReq } = await hodClient.rpc('submit_change_request', {
    p_request_type: 'edit',
    p_document_id: approvedReq.document_id,
    p_requested_by_name: 'Ramesh K',
    p_change_description: 'Updated procedure step 3',
    p_reason: 'Process improvement',
    p_proposed_file_path: reqFile2,
    p_proposed_file_name: 'v2.txt',
    p_proposed_file_type: 'text/plain',
    p_proposed_file_extension: 'txt',
    p_proposed_file_size: 8,
  });
  await adminClient.rpc('approve_change_request', { p_request_id: editReq.id, p_admin_comment: 'Approved v2' });

  const { data: versions } = await empClient
    .from('document_versions')
    .select('version_number, file_name')
    .eq('document_id', approvedReq.document_id)
    .order('version_number', { ascending: true });

  assert.equal(versions?.length, 2, 'Both v1 and v2 must be preserved');
  assert.equal(versions?.[0].version_number, 1);
  assert.equal(versions?.[1].version_number, 2);

  // Archive the test document so it stays out of live counts
  await adminClient.rpc('admin_set_document_status', {
    p_document_id: approvedReq.document_id,
    p_status: 'archived',
    p_reason: 'Verification cleanup',
  });

  console.log('ALL VERIFICATION CHECKS PASSED!');
}

runVerification().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
