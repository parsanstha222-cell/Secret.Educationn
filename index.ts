import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return json({ error: 'Server configuration is incomplete.' }, 500);

  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return json({ error: 'Authentication is required.' }, 401);
  const token = authHeader.slice('Bearer '.length);

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ error: 'Invalid or expired session.' }, 401);

  const { data: inviter, error: inviterError } = await admin
    .from('profiles')
    .select('organization_id, role, is_active')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (inviterError || !inviter || !inviter.is_active || inviter.role !== 'super_admin') {
    return json({ error: 'Only an active Super Admin can invite workspace users.' }, 403);
  }

  let body: { email?: string; full_name?: string; role?: string };
  try { body = await request.json(); } catch { return json({ error: 'Invalid JSON request body.' }, 400); }
  const email = body.email?.trim().toLowerCase();
  const fullName = body.full_name?.trim();
  const role = body.role;
  const allowedRoles = ['finance_manager', 'accountant', 'cashier', 'hr_payroll', 'auditor'];
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
  if (!fullName) return json({ error: 'Full name is required.' }, 400);
  if (!role || !allowedRoles.includes(role)) return json({ error: 'The selected role cannot be assigned.' }, 400);

  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
  });
  if (inviteError || !invited.user) return json({ error: inviteError?.message ?? 'Invitation failed.' }, 400);

  const { error: profileError } = await admin.from('profiles').insert({
    user_id: invited.user.id,
    organization_id: inviter.organization_id,
    full_name: fullName,
    role,
    is_active: true,
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(invited.user.id);
    return json({ error: `Invitation was rolled back because profile provisioning failed: ${profileError.message}` }, 500);
  }

  await admin.from('audit_events').insert({
    organization_id: inviter.organization_id,
    actor_id: authData.user.id,
    action: 'invite',
    entity_type: 'profile',
    entity_id: invited.user.id,
    new_values: { email, full_name: fullName, role },
  });

  return json({ invited: true, email, role, message: 'Invitation sent.' }, 200);
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
