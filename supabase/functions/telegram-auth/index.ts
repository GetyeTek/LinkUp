import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
import { createRemoteJWKSet, jwtVerify } from "https://esm.sh/jose@5.2.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const TELEGRAM_ISSUER = "https://oauth.telegram.org";
const TELEGRAM_AUTH_URL = "https://oauth.telegram.org/auth";
const TELEGRAM_TOKEN_URL = "https://oauth.telegram.org/token";
const TELEGRAM_JWKS = createRemoteJWKSet(new URL("https://oauth.telegram.org/.well-known/jwks.json"));

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

async function sha256Base64Url(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return base64UrlEncode(new Uint8Array(digest));
}

function normalizePhone(rawPhone: unknown): string | null {
  if (!rawPhone) return null;
  const cleaned = rawPhone.toString().replace(/[\s\-()]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("+")) return cleaned;
  if (/^0[79]\d{8}$/.test(cleaned)) return "+251" + cleaned.substring(1);
  return "+" + cleaned;
}

function maskEmail(email: string): string {
  const parts = email.split("@");
  if (parts.length !== 2) return email;
  const [localPart, domainPart] = parts;
  const len = localPart.length;
  if (len <= 1) return `*@${domainPart}`;
  if (len === 2) return `${localPart[0]}*@${domainPart}`;
  if (len <= 4) return `${localPart[0]}${"*".repeat(len - 2)}${localPart[len - 1]}@${domainPart}`;
  return `${localPart.substring(0, 2)}${"*".repeat(len - 4)}${localPart.substring(len - 2)}@${domainPart}`;
}

function isDefaultAvatar(url: string | null | undefined): boolean {
  if (!url) return true;
  if (url.includes("googleusercontent.com") && url.includes("/a/") && !url.includes("/a-/")) return true;
  if (url.includes("ui-avatars.com")) return true;
  return false;
}

async function cacheTelegramAvatar(
  pictureUrl: string | null,
  tgId: number,
  supabaseUrl: string,
  serviceRoleKey: string
): Promise<string | null> {
  if (!pictureUrl) return null;
  try {
    const imgRes = await fetch(pictureUrl);
    if (!imgRes.ok) return pictureUrl;
    const imgBuffer = await imgRes.arrayBuffer();
    const contentType = imgRes.headers.get("content-type") || "image/jpeg";
    const ext = contentType.includes("png") ? "png" : "jpg";
    const storagePath = `telegram_${tgId}.${ext}`;

    const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/avatars/${storagePath}`, {
      method: "POST",
      headers: {
        "apikey": serviceRoleKey,
        "Authorization": `Bearer ${serviceRoleKey}`,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: imgBuffer,
    });

    if (uploadRes.ok) {
      return `${supabaseUrl}/storage/v1/object/public/avatars/${storagePath}`;
    }
    return pictureUrl;
  } catch (e) {
    console.error("Avatar cache skipped:", e);
    return pictureUrl;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const bodyText = await req.text();
    const body = bodyText ? JSON.parse(bodyText) : {};

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // =========================================================================
    // PATH 1: OFFICIAL TELEGRAM OIDC INIT
    // =========================================================================
    if (body.action === "oidc_init") {
      const clientId = Deno.env.get("TELEGRAM_CLIENT_ID")?.trim();
      if (!clientId) {
        throw new Error("Server configuration missing: TELEGRAM_CLIENT_ID.");
      }

      const mode = body.mode === "link" ? "link" : "login";
      const redirectUri = (body.redirect_uri || "").toString().trim();
      if (!redirectUri || (!redirectUri.startsWith("https://") && !redirectUri.startsWith("http://localhost") && !redirectUri.startsWith("http://127.0.0.1"))) {
        throw new Error("PREVIEW_UNSUPPORTED");
      }

      let linkUserId: string | null = null;
      if (mode === "link") {
        const authHeader = req.headers.get("Authorization") || "";
        const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
        if (!jwt) throw new Error("Authentication required to link Telegram.");

        const { data: userRes, error: userErr } = await supabase.auth.getUser(jwt);
        if (userErr || !userRes?.user) {
          throw new Error("Session expired. Please sign in again before linking Telegram.");
        }
        linkUserId = userRes.user.id;
      }

      const platformPrefix = body.platform === "android" ? "lu_tg_android_" : "lu_tg_";
      const state = `${platformPrefix}${randomToken(24)}`;
      const nonce = randomToken(24);
      const codeVerifier = randomToken(32);
      const codeChallenge = await sha256Base64Url(codeVerifier);
      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

      const { error: insertErr } = await supabase.from("telegram_login_tokens").insert({
        token_hash: `oidc_${state}`,
        telegram_id: 0,
        expires_at: expiresAt,
        metadata: {
          type: "oidc_state",
          mode,
          link_user_id: linkUserId,
          code_verifier: codeVerifier,
          nonce,
          redirect_uri: redirectUri,
          client_origin: body.client_origin || redirectUri,
        },
      });

      if (insertErr) {
        console.error("Failed to store OIDC state:", insertErr);
        throw new Error("Could not initialize Telegram authentication.");
      }

      const authUrl = new URL(TELEGRAM_AUTH_URL);
      authUrl.searchParams.set("client_id", clientId);
      authUrl.searchParams.set("redirect_uri", redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", "openid profile phone");
      authUrl.searchParams.set("state", state);
      authUrl.searchParams.set("nonce", nonce);
      authUrl.searchParams.set("code_challenge", codeChallenge);
      authUrl.searchParams.set("code_challenge_method", "S256");

      return new Response(JSON.stringify({ auth_url: authUrl.toString() }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // =========================================================================
    // PATH 2: OFFICIAL TELEGRAM OIDC CALLBACK EXCHANGE
    // =========================================================================
    if (body.action === "oidc_callback") {
      const { code, state } = body;
      if (!code || !state) {
        throw new Error("Missing authorization code or state.");
      }

      const clientId = Deno.env.get("TELEGRAM_CLIENT_ID")?.trim();
      const clientSecret = Deno.env.get("TELEGRAM_CLIENT_SECRET")?.trim();
      if (!clientId || !clientSecret) {
        throw new Error("Server configuration missing: TELEGRAM_CLIENT_ID or TELEGRAM_CLIENT_SECRET.");
      }

      // 1. Atomically consume stored PKCE & nonce state
      const { data: stateRow, error: stateErr } = await supabase
        .from("telegram_login_tokens")
        .delete()
        .eq("token_hash", `oidc_${state}`)
        .select()
        .single();

      if (stateErr || !stateRow) {
        throw new Error("Invalid or expired Telegram verification session. Please try again.");
      }
      if (new Date(stateRow.expires_at) < new Date()) {
        throw new Error("Telegram login session expired. Please try again.");
      }

      const meta = stateRow.metadata || {};
      if (meta.type !== "oidc_state" || !meta.code_verifier || !meta.redirect_uri) {
        throw new Error("Invalid OIDC state metadata.");
      }

      // 2. Verify caller identity if linking an existing account
      if (meta.mode === "link") {
        const authHeader = req.headers.get("Authorization") || "";
        const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
        if (!jwt) throw new Error("Authentication required to complete Telegram linking.");

        const { data: userRes, error: userErr } = await supabase.auth.getUser(jwt);
        if (userErr || !userRes?.user || userRes.user.id !== meta.link_user_id) {
          throw new Error("Session mismatch. Please try verifying Telegram again.");
        }
      }

      // 3. Exchange authorization code at Telegram token endpoint
      const basicAuth = btoa(`${clientId}:${clientSecret}`);
      const tokenRes = await fetch(TELEGRAM_TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Authorization": `Basic ${basicAuth}`,
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: code.toString(),
          redirect_uri: meta.redirect_uri,
          client_id: clientId,
          code_verifier: meta.code_verifier,
        }),
      });

      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok || !tokenJson?.id_token) {
        console.error("Telegram token exchange failed:", tokenJson);
        throw new Error(tokenJson?.error_description || tokenJson?.error || "Failed to verify code with Telegram.");
      }

      // 4. Cryptographically verify ID Token JWT against Telegram JWKS
      const { payload } = await jwtVerify(tokenJson.id_token, TELEGRAM_JWKS, {
        issuer: TELEGRAM_ISSUER,
      });

      if (String(payload.aud) !== String(clientId)) {
        throw new Error("Token audience mismatch.");
      }
      if (payload.nonce !== meta.nonce) {
        throw new Error("Token nonce mismatch.");
      }

      const tgId = Number(payload.id);
      if (!Number.isFinite(tgId) || tgId <= 0) {
        throw new Error("Missing valid numeric Telegram user ID.");
      }

      const fullName = (typeof payload.name === "string" && payload.name.trim()) ? payload.name.trim() : "Scholar";
      const tgUsername = typeof payload.preferred_username === "string"
        ? payload.preferred_username.replace(/^@/, "").trim() || null
        : null;
      const pictureUrl = typeof payload.picture === "string" ? payload.picture : null;
      const normalizedPhone = normalizePhone(payload.phone_number);

      // -----------------------------------------------------------------------
      // MODE A: LINK TELEGRAM TO CURRENTLY SIGNED-IN USER
      // -----------------------------------------------------------------------
      if (meta.mode === "link") {
        const targetUserId = meta.link_user_id as string;
        if (!normalizedPhone) {
          throw new Error("PHONE_PERMISSION_REQUIRED");
        }

        // Check phone collision with other verified accounts
        const { data: phoneCollision } = await supabase
          .from("profiles")
          .select("id")
          .eq("phone", normalizedPhone)
          .neq("id", targetUserId)
          .not("telegram_id", "is", null)
          .limit(1)
          .maybeSingle();

        if (phoneCollision) {
          throw new Error("PHONE_ALREADY_TAKEN");
        }

        // Prevent overwriting an account already bound to a different Telegram ID
        const { data: targetProfile } = await supabase
          .from("profiles")
          .select("registered_with_telegram, telegram_id, full_name, avatar_url")
          .eq("id", targetUserId)
          .maybeSingle();

        if (targetProfile?.registered_with_telegram && targetProfile?.telegram_id && Number(targetProfile.telegram_id) !== tgId) {
          throw new Error("TARGET_ALREADY_LINKED");
        }

        // Evict low-trust unverified claims holding this phone number
        await supabase
          .from("profiles")
          .update({ phone: null })
          .eq("phone", normalizedPhone)
          .is("telegram_id", null)
          .neq("id", targetUserId);

        // Check if this Telegram ID already belongs to another profile
        const { data: oldProfiles } = await supabase
          .from("profiles")
          .select("id")
          .eq("telegram_id", tgId)
          .neq("id", targetUserId);

        if (oldProfiles && oldProfiles.length > 0) {
          for (const oldP of oldProfiles) {
            const { data: oldUserData } = await supabase.auth.admin.getUserById(oldP.id);
            const oldEmail = oldUserData?.user?.email || "";

            if (oldEmail.endsWith("@linkup.invalid")) {
              const { error: mergeErr } = await supabase.rpc("merge_transient_account", {
                p_old_user_id: oldP.id,
                p_new_user_id: targetUserId,
              });
              if (mergeErr) {
                console.error("Transient merge failed:", mergeErr);
                throw new Error("Could not merge your previous guest progress.");
              }
              await supabase.auth.admin.deleteUser(oldP.id);
            } else {
              throw new Error(`REAL_ACCOUNT_EXISTS:${maskEmail(oldEmail)}`);
            }
          }
        }

        const linkPatch: Record<string, unknown> = {
          phone: normalizedPhone,
          telegram_id: tgId,
          telegram_username: tgUsername,
          registered_with_telegram: true,
        };

        if ((!targetProfile?.full_name || targetProfile.full_name === "New Scholar" || targetProfile.full_name === "New Student") && fullName !== "Scholar") {
          linkPatch.full_name = fullName;
        }
        if (isDefaultAvatar(targetProfile?.avatar_url) && pictureUrl) {
          const cachedAvatar = await cacheTelegramAvatar(pictureUrl, tgId, supabaseUrl, serviceRoleKey);
          if (cachedAvatar) linkPatch.avatar_url = cachedAvatar;
        }

        const { error: updateErr } = await supabase
          .from("profiles")
          .update(linkPatch)
          .eq("id", targetUserId);

        if (updateErr) {
          console.error("Link profile update failed:", updateErr);
          throw new Error("Could not save your Telegram verification.");
        }

        return new Response(
          JSON.stringify({
            mode: "link",
            success: true,
            phone: normalizedPhone,
            telegram_username: tgUsername,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // -----------------------------------------------------------------------
      // MODE B: LOGIN / SIGN UP VIA TELEGRAM
      // -----------------------------------------------------------------------
      let targetEmail = "";
      const { data: existingProfile } = await supabase
        .from("profiles")
        .select("id, phone, avatar_url, telegram_username")
        .eq("telegram_id", tgId)
        .maybeSingle();

      if (existingProfile) {
        const { data: userData, error: userErr } = await supabase.auth.admin.getUserById(existingProfile.id);
        if (userErr || !userData?.user) {
          throw new Error("Linked user account not found.");
        }
        targetEmail = userData.user.email!;

        const refreshPatch: Record<string, unknown> = {};
        if (tgUsername && tgUsername !== existingProfile.telegram_username) {
          refreshPatch.telegram_username = tgUsername;
        }
        if (!existingProfile.phone && normalizedPhone) {
          const { data: phoneOwner } = await supabase
            .from("profiles")
            .select("id")
            .eq("phone", normalizedPhone)
            .neq("id", existingProfile.id)
            .not("telegram_id", "is", null)
            .maybeSingle();
          if (!phoneOwner) {
            await supabase
              .from("profiles")
              .update({ phone: null })
              .eq("phone", normalizedPhone)
              .is("telegram_id", null);
            refreshPatch.phone = normalizedPhone;
          }
        }
        if (isDefaultAvatar(existingProfile.avatar_url) && pictureUrl) {
          const cachedAvatar = await cacheTelegramAvatar(pictureUrl, tgId, supabaseUrl, serviceRoleKey);
          if (cachedAvatar) refreshPatch.avatar_url = cachedAvatar;
        }
        if (Object.keys(refreshPatch).length > 0) {
          await supabase.from("profiles").update(refreshPatch).eq("id", existingProfile.id);
        }
      } else {
        if (!normalizedPhone) {
          throw new Error("PHONE_PERMISSION_REQUIRED");
        }

        // Evict low-trust unverified manual registrations claiming this phone
        await supabase
          .from("profiles")
          .update({ phone: null })
          .eq("phone", normalizedPhone)
          .is("telegram_id", null);

        const { data: phoneCheck } = await supabase
          .from("profiles")
          .select("id")
          .eq("phone", normalizedPhone)
          .maybeSingle();

        if (phoneCheck) {
          throw new Error("PHONE_ALREADY_TAKEN");
        }

        targetEmail = `tg_${tgId}@linkup.invalid`;
        const cachedAvatar = await cacheTelegramAvatar(pictureUrl, tgId, supabaseUrl, serviceRoleKey);

        const { data: createData, error: createError } = await supabase.auth.admin.createUser({
          email: targetEmail,
          password: crypto.randomUUID(),
          email_confirm: true,
          user_metadata: {
            full_name: fullName,
            avatar_url: cachedAvatar,
            phone: normalizedPhone,
          },
        });

        if (createError) {
          console.error("Create User Error:", createError);
          if (createError.status !== 422 && createError.message?.indexOf("already registered") === -1) {
            throw new Error(`GoTrue user creation failed: ${createError.message}`);
          }
        }

        if (createData?.user) {
          await supabase.from("profiles").update({
            telegram_id: tgId,
            telegram_username: tgUsername,
            registered_with_telegram: true,
          }).eq("id", createData.user.id);
        }
      }

      const clientOrigin = meta.client_origin || Deno.env.get("APP_URL") || "https://getyetek.github.io/LinkUp/";
      const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
        type: "magiclink",
        email: targetEmail,
        options: { redirectTo: clientOrigin },
      });

      if (linkError) {
        console.error("Link Generation Error:", linkError);
        throw linkError;
      }

      return new Response(
        JSON.stringify({
          mode: "login",
          action_link: linkData.properties?.action_link,
          token_hash: linkData.properties?.hashed_token || null,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // =========================================================================
    // PATH 3: LEGACY BOT TOKEN EXCHANGE (BACKWARD COMPATIBILITY)
    // =========================================================================
    const { auth_token } = body;
    if (!auth_token) throw new Error("Missing secure token.");

    // 1. Verify and Consume Token
    const { data: tokenData, error: tokenError } = await supabase
      .from('telegram_login_tokens')
      .delete()
      .eq('token_hash', auth_token)
      .select()
      .single();

    if (tokenError || !tokenData) {
        console.error("Token error:", tokenError);
        throw new Error("Invalid or expired login token.");
    }
    if (new Date(tokenData.expires_at) < new Date()) throw new Error("Login token has expired.");

    const tgId = tokenData.telegram_id;
    const meta = tokenData.metadata || {};

    // Security Guard: Reject web-link intent tokens from authenticating directly
    if (!tgId || tgId <= 0 || meta.type === 'link_intent' || meta.type === 'oidc_state') {
        console.error("Invalid token intent rejected for login:", tokenData);
        throw new Error("Invalid token type. This link cannot be used for authentication.");
    }

    let targetEmail = "";

    // 2. Resolve User Identity
    const { data: profile } = await supabase.from('profiles').select('id').eq('telegram_id', tgId).single();

    if (profile) {
      const { data: userData, error: userError } = await supabase.auth.admin.getUserById(profile.id);
      if (userError || !userData?.user) {
          console.error("User fetch error:", userError);
          throw new Error("Linked user account not found.");
      }
      targetEmail = userData.user.email!;
    } else {
      targetEmail = `tg_${tgId}@linkup.invalid`;
      const password = crypto.randomUUID(); 
      const fullName = [meta.first_name, meta.last_name].filter(Boolean).join(" ") || "Scholar";

      let normalizedPhone = meta.phone || null;
      if (normalizedPhone) {
          normalizedPhone = normalizedPhone.toString().replace(/\s+/g, '');
          if (!normalizedPhone.startsWith('+')) {
              normalizedPhone = '+' + normalizedPhone;
          }

          await supabase
              .from('profiles')
              .update({ phone: null })
              .eq('phone', normalizedPhone)
              .is('telegram_id', null);

          const { data: phoneCheck } = await supabase
              .from('profiles')
              .select('id')
              .eq('phone', normalizedPhone)
              .maybeSingle();

          if (phoneCheck) {
              throw new Error("PHONE_ALREADY_TAKEN");
          }
      }

      const { data: createData, error: createError } = await supabase.auth.admin.createUser({
        email: targetEmail,
        password: password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          avatar_url: meta.avatar_url || null,
          phone: normalizedPhone
        }
      });

      if (createError) {
          console.error("Create User Error:", createError);
          if (createError.status !== 422 && createError.message?.indexOf('already registered') === -1) {
              throw new Error(`GoTrue user creation failed: ${createError.message}`);
          }
      }

      if (createData?.user) {
          await supabase.from('profiles').update({
              telegram_id: tgId,
              telegram_username: meta.username || null,
              registered_with_telegram: true
          }).eq('id', createData.user.id);
      }
    }

    // 3. Generate Magic OTP Link with Environment-Aware Redirect
    const clientOrigin = meta.client_origin || Deno.env.get('APP_URL') || 'https://getyetek.github.io/LinkUp/';
    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: 'magiclink',
      email: targetEmail,
      options: { redirectTo: clientOrigin }
    });

    if (linkError) {
        console.error("Link Generation Error:", linkError);
        throw linkError;
    }

    return new Response(JSON.stringify({ action_link: linkData.properties.action_link }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });

  } catch (err) {
    console.error("Auth Edge Function Failed:", err);
    
    let errorMsg = "Internal Server Error";
    if (err instanceof Error) {
        errorMsg = err.message;
    } else if (err && typeof err === 'object' && (err as { message?: string }).message) {
        errorMsg = (err as { message: string }).message;
    } else if (typeof err === 'string') {
        errorMsg = err;
    }

    return new Response(JSON.stringify({ error: errorMsg }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});