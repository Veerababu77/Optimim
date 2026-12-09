import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD || 'Optimim@2026';

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Missing VITE_SUPABASE_URL / SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const DEPARTMENTS = [
  { code: 'molding', name: 'Molding', sort_order: 1 },
  { code: 'sintering', name: 'Sintering', sort_order: 2 },
  { code: 'quality', name: 'Quality', sort_order: 3 },
  { code: 'isp', name: 'ISP', sort_order: 4 },
  { code: 'npd', name: 'NPD', sort_order: 5 },
  { code: 'maintenance', name: 'Maintenance', sort_order: 6 },
  { code: 'ppc', name: 'Production Planning and Control', sort_order: 7 },
  { code: 'purchase', name: 'Purchase and Store', sort_order: 8 },
  { code: 'hr', name: 'HR and Administration', sort_order: 9 },
] as const;

// Minimal valid single-page PDF generator so PDF previews work with real content
function buildSamplePdfBuffer(title: string, subtitle: string, docNumber: string): Buffer {
  const safe = (s: string) => s.replace(/[()\\]/g, '');
  const streamContent = [
    'BT',
    '/F1 18 Tf',
    '50 750 Td',
    `(OPTIMIM GLOBAL - DOCUMENT CONTROL) Tj`,
    '0 -32 Td',
    '/F1 14 Tf',
    `(${safe(title)}) Tj`,
    '0 -22 Td',
    '/F1 11 Tf',
    `(Document No: ${safe(docNumber)}) Tj`,
    '0 -18 Td',
    `(${safe(subtitle)}) Tj`,
    '0 -24 Td',
    '(Controlled internal copy - Optimim Global A Vasantha Joint Venture) Tj',
    'ET',
  ].join('\n');

  const objects: string[] = [];
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n');
  objects.push('2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n');
  objects.push(
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
  );
  objects.push(
    `4 0 obj << /Length ${Buffer.byteLength(streamContent, 'utf8')} >> stream\n${streamContent}\nendstream\nendobj\n`,
  );
  objects.push(
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  );

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

async function ensureAuthUser(
  username: string,
  role: 'employee' | 'hod' | 'admin',
  departmentId: string | null,
  displayLabel: string,
) {
  const aliasEmail = `${username}@optimimglobal.internal`;

  // Check if already in app_users
  const { data: existingAppUser } = await supabase
    .from('app_users')
    .select('id, username')
    .eq('username', username)
    .maybeSingle();

  let userId = existingAppUser?.id;

  if (!userId) {
    // Check auth users list in case auth user exists without app_users row
    const { data: listData } = await supabase.auth.admin.listUsers({ perPage: 200 });
    const matched = listData?.users?.find((u) => u.email?.toLowerCase() === aliasEmail.toLowerCase());
    if (matched) {
      userId = matched.id;
    } else {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: aliasEmail,
        password: DEFAULT_PASSWORD,
        email_confirm: true,
        user_metadata: { username, role, display_label: displayLabel },
      });
      if (createErr || !created.user) {
        throw new Error(`Failed creating auth user ${username}: ${createErr?.message}`);
      }
      userId = created.user.id;
    }
  }

  const { error: upsertErr } = await supabase.from('app_users').upsert(
    {
      id: userId,
      username,
      alias_email: aliasEmail,
      role,
      department_id: departmentId,
      display_label: displayLabel,
      is_active: true,
    },
    { onConflict: 'id' },
  );
  if (upsertErr) {
    throw new Error(`Failed upserting app_users for ${username}: ${upsertErr.message}`);
  }
}

async function seed() {
  console.log('Seeding Optimim Global Document Management Portal...');

  // 1. Ensure Departments
  for (const dept of DEPARTMENTS) {
    await supabase.from('departments').upsert(dept, { onConflict: 'code' });
  }
  const { data: deptRows, error: deptErr } = await supabase
    .from('departments')
    .select('id, code, name')
    .order('sort_order');
  if (deptErr || !deptRows) throw deptErr;
  const deptByCode = new Map(deptRows.map((d) => [d.code, d]));

  // 2. Seed 19 Shared Logins
  await ensureAuthUser('admin', 'admin', null, 'Admin · Management Representative');
  for (const dept of deptRows) {
    await ensureAuthUser(`${dept.code}.emp`, 'employee', dept.id, `${dept.name} · Employee`);
    await ensureAuthUser(`${dept.code}.hod`, 'hod', dept.id, `${dept.name} · HOD`);
  }
  console.log('Seeded 19 shared logins (temporary password:', DEFAULT_PASSWORD, ')');

  // 3. Fetch Hierarchy
  const { data: categories } = await supabase.from('document_categories').select('*');
  const { data: subcategories } = await supabase.from('document_subcategories').select('*');
  if (!categories || !subcategories) throw new Error('Hierarchy not found. Run SQL migrations first.');

  const findCat = (level: number, name: string) =>
    categories.find((c) => c.level === level && c.name === name);
  const findSub = (name: string) => subcategories.find((s) => s.name === name);

  // 4. Sample Documents (Levels 1-4)
  const logoPath = path.resolve(process.cwd(), 'public/assets/optimim-logo.png');
  const logoBuffer = fs.existsSync(logoPath) ? fs.readFileSync(logoPath) : null;

  interface SampleDocSpec {
    name: string;
    doc_number: string;
    level: 1 | 2 | 3 | 4;
    categoryName: string;
    subcategoryName?: string;
    deptCode?: string;
    description: string;
    kind: 'pdf' | 'png' | 'csv';
    fileName: string;
  }

  const samples: SampleDocSpec[] = [
    // Level 1 (Common)
    {
      name: 'Optimim Global Quality Manual',
      doc_number: 'OG-QM-001',
      level: 1,
      categoryName: 'QM – Quality Manual',
      description: 'Corporate Quality Management System Manual covering ISO 9001 & IATF scope.',
      kind: 'pdf',
      fileName: 'OG-QM-001_Quality_Manual.pdf',
    },
    {
      name: 'Corporate Quality Policy & Objectives',
      doc_number: 'OG-QM-002',
      level: 1,
      categoryName: 'QM – Quality Manual',
      description: 'Annual company-wide quality policy statement and measurable objectives.',
      kind: 'pdf',
      fileName: 'OG-QM-002_Quality_Policy.pdf',
    },
    {
      name: 'Integrated Management Framework Overview',
      doc_number: 'OG-IMF-001',
      level: 1,
      categoryName: 'IMF',
      description: 'Unified IMS / EMS / OHS governance framework across Optimim Global.',
      kind: 'pdf',
      fileName: 'OG-IMF-001_Framework.pdf',
    },
    // Level 2
    {
      name: 'Injection & Compaction Molding Procedure',
      doc_number: 'OG-MLD-PR-001',
      level: 2,
      categoryName: 'Document Procedure',
      deptCode: 'molding',
      description: 'Standard documented procedure for powder molding machine setup and cycle verification.',
      kind: 'pdf',
      fileName: 'OG-MLD-PR-001_Molding_Procedure.pdf',
    },
    {
      name: 'Tool Changeover & Die Cleaning SOP',
      doc_number: 'OG-MLD-SOP-004',
      level: 2,
      categoryName: 'SOP',
      deptCode: 'molding',
      description: 'Standard operating procedure for safe die mounting and ultrasonic cleaning.',
      kind: 'pdf',
      fileName: 'OG-MLD-SOP-004_Die_Cleaning.pdf',
    },
    {
      name: 'Continuous Sintering Furnace Operation SOP',
      doc_number: 'OG-SNT-SOP-002',
      level: 2,
      categoryName: 'SOP',
      deptCode: 'sintering',
      description: 'Atmosphere control, belt speed, and temperature zone SOP for sintering furnaces.',
      kind: 'pdf',
      fileName: 'OG-SNT-SOP-002_Furnace_SOP.pdf',
    },
    {
      name: 'Non-Conforming Material Control Procedure',
      doc_number: 'OG-QLT-PR-003',
      level: 2,
      categoryName: 'Document Procedure',
      deptCode: 'quality',
      description: 'Containment, segregation, and MRB disposition procedure.',
      kind: 'pdf',
      fileName: 'OG-QLT-PR-003_NCR_Procedure.pdf',
    },
    // Level 3
    {
      name: 'Green Density & Weight Check Work Instruction',
      doc_number: 'OG-MLD-WI-011',
      level: 3,
      categoryName: 'Work Instructions',
      deptCode: 'molding',
      description: 'Operator work instruction for hourly green density sampling.',
      kind: 'pdf',
      fileName: 'OG-MLD-WI-011_Green_Density.pdf',
    },
    {
      name: 'Molding Process Flow Diagram (Visual)',
      doc_number: 'OG-MLD-PFD-001',
      level: 3,
      categoryName: 'PFD',
      deptCode: 'molding',
      description: 'Visual reference schematic for molding operations.',
      kind: 'png',
      fileName: 'OG-MLD-PFD-001_Flow_Reference.png',
    },
    {
      name: 'Final CMM Inspection Control Plan',
      doc_number: 'OG-QLT-CP-007',
      level: 3,
      categoryName: 'Control Plan',
      deptCode: 'quality',
      description: 'Dimensional tolerances and sampling frequencies for finished sintered parts.',
      kind: 'pdf',
      fileName: 'OG-QLT-CP-007_CMM_Control_Plan.pdf',
    },
    {
      name: 'Preventive Maintenance Schedule Matrix',
      doc_number: 'OG-MNT-SS-002',
      level: 3,
      categoryName: 'Spec Sheet',
      deptCode: 'maintenance',
      description: 'Equipment lubrication and hydraulic pressure specification limits.',
      kind: 'csv',
      fileName: 'OG-MNT-SS-002_PM_Limits.csv',
    },
    // Level 4
    {
      name: 'Daily Molding Production & Scrap Log Format',
      doc_number: 'OG-MLD-FM-018',
      level: 4,
      categoryName: 'Format and Records',
      subcategoryName: 'Production',
      deptCode: 'molding',
      description: 'Shift-wise molding output, cycle time, and scrap tracking sheet.',
      kind: 'csv',
      fileName: 'OG-MLD-FM-018_Production_Log.csv',
    },
    {
      name: 'Incoming Raw Powder Inspection Checklist',
      doc_number: 'OG-PUR-FM-005',
      level: 4,
      categoryName: 'Format and Records',
      subcategoryName: 'Purchase',
      deptCode: 'purchase',
      description: 'Lot COA verification and sieve analysis checklist.',
      kind: 'pdf',
      fileName: 'OG-PUR-FM-005_Powder_Checklist.pdf',
    },
    {
      name: 'Employee Safety Induction Record Format',
      doc_number: 'OG-HR-FM-009',
      level: 4,
      categoryName: 'Format and Records',
      subcategoryName: 'OHS',
      deptCode: 'hr',
      description: 'Mandatory EHS & PPE induction acknowledgment record.',
      kind: 'pdf',
      fileName: 'OG-HR-FM-009_Safety_Induction.pdf',
    },
  ];

  for (const s of samples) {
    const cat = findCat(s.level, s.categoryName);
    if (!cat) continue;
    const sub = s.subcategoryName ? findSub(s.subcategoryName) : null;
    const dept = s.deptCode ? deptByCode.get(s.deptCode) : null;

    // Skip if doc_number already seeded
    const { data: existingDoc } = await supabase
      .from('documents')
      .select('id')
      .eq('category_id', cat.id)
      .ilike('doc_number', s.doc_number)
      .maybeSingle();

    if (existingDoc) continue;

    let fileBuf: Buffer;
    let mimeType: string;
    let ext: string;

    if (s.kind === 'png' && logoBuffer) {
      fileBuf = logoBuffer;
      mimeType = 'image/png';
      ext = 'png';
    } else if (s.kind === 'csv') {
      fileBuf = Buffer.from(
        `Document Number,Title,Department,Status\n${s.doc_number},"${s.name}",${dept?.name || 'Common'},Active\n`,
        'utf8',
      );
      mimeType = 'text/csv';
      ext = 'csv';
    } else {
      fileBuf = buildSamplePdfBuffer(s.name, s.description, s.doc_number);
      mimeType = 'application/pdf';
      ext = 'pdf';
    }

    const docId = crypto.randomUUID();
    const scopeFolder = dept ? dept.id : 'common';
    const filePath = `live/${s.level}/${scopeFolder}/${docId}/v1_${s.fileName}`;

    const { error: uploadErr } = await supabase.storage
      .from('documents')
      .upload(filePath, fileBuf, { contentType: mimeType, upsert: true });

    if (uploadErr) {
      console.error(`Storage upload failed for ${s.doc_number}:`, uploadErr.message);
      continue;
    }

    const { error: docErr } = await supabase.from('documents').insert({
      id: docId,
      name: s.name,
      doc_number: s.doc_number,
      level: s.level,
      category_id: cat.id,
      subcategory_id: sub?.id ?? null,
      department_id: dept?.id ?? null,
      current_version: 1,
      effective_date: '2026-01-15',
      revision_date: '2026-01-15',
      uploaded_by: 'Admin · Management Representative',
      file_path: filePath,
      file_name: s.fileName,
      file_type: mimeType,
      file_extension: ext,
      file_size: fileBuf.byteLength,
      status: 'active',
      description: s.description,
    });

    if (docErr) {
      console.error(`Insert document failed for ${s.doc_number}:`, docErr.message);
      continue;
    }

    await supabase.from('document_versions').insert({
      document_id: docId,
      version_number: 1,
      file_path: filePath,
      file_name: s.fileName,
      file_type: mimeType,
      file_extension: ext,
      file_size: fileBuf.byteLength,
      changed_by: 'Admin · Management Representative',
      change_description: 'Initial controlled release (seeded)',
      source_type: 'initial_upload',
    });
  }

  console.log('Seed complete!');
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
