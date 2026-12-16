// Edge Function: admin-reset-password
// Callable only by users whose profile role is 'admin'.
// Sets a one-time temporary password on another user, who is forced to change it on next login.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Avoids ambiguous characters (0/O, 1/l/I) so the password is easy to transcribe.
function generateTempPassword(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%";
  const arr = new Uint8Array(14);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join("");
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function err(message: string, status: number): Response {
  return json({ error: message }, status);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return err("Authentication required", 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Validate the calling user's session
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.slice(7);
  const { data: { user: callerUser }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !callerUser) {
    return err("Invalid or expired session", 401);
  }

  const adminClient = createClient(supabaseUrl, serviceKey);

  const { data: caller, error: callerError } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", callerUser.id)
    .single();
  if (callerError || caller?.role !== "admin") {
    return err("Apenas administradores podem resetar senhas.", 403);
  }

  let body: { user_id?: string };
  try {
    body = await req.json();
  } catch {
    return err("Invalid JSON body", 400);
  }

  const { user_id } = body;
  if (!user_id) return err("user_id is required", 400);
  if (user_id === callerUser.id) {
    return err("Para trocar a sua própria senha, use as configurações da conta.", 400);
  }

  const tempPassword = generateTempPassword();

  // Flag first: if the password update fails, the user is only asked to choose a new one.
  const { error: profileError } = await adminClient
    .from("profiles")
    .update({ first_login: true })
    .eq("id", user_id)
    .select("id")
    .single();
  if (profileError) {
    console.error("admin-reset-password profile error:", JSON.stringify(profileError));
    return err("Usuário não encontrado.", 404);
  }

  const { error: updateError } = await adminClient.auth.admin.updateUserById(user_id, {
    password: tempPassword,
  });
  if (updateError) {
    console.error("admin-reset-password error:", JSON.stringify(updateError));
    return err(updateError.message ?? "Failed to reset password", 400);
  }

  return json({ temp_password: tempPassword });
});
