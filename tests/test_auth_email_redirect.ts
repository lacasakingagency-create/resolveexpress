import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  OFFICIAL_PRODUCTION_URL,
  resolveAuthEmailRedirectUrl,
  parseAuthCallbackFromLocation,
} from "../src/lib/supabase";

function run() {
  console.log("=== Testes de Confirmação de Email & Redirect Resolve Express ===");

  // 1. Produção: deve devolver https://resolveexpress.vercel.app mesmo com env/origin localhost acidental
  assert.equal(
    resolveAuthEmailRedirectUrl({
      isProd: true,
      windowOrigin: "http://localhost:3000",
      windowHostname: "localhost",
      envSiteUrl: "http://localhost:3000",
    }),
    OFFICIAL_PRODUCTION_URL,
    "Produção não pode usar localhost mesmo se envSiteUrl/origin apontar para localhost"
  );

  // 2. Host oficial da Vercel: sempre https://resolveexpress.vercel.app
  assert.equal(
    resolveAuthEmailRedirectUrl({
      isProd: false,
      windowOrigin: "https://resolveexpress.vercel.app",
      windowHostname: "resolveexpress.vercel.app",
      envSiteUrl: "",
    }),
    OFFICIAL_PRODUCTION_URL,
    "Domínio oficial Vercel deve resolver para https://resolveexpress.vercel.app"
  );

  // 3. Desenvolvimento: deve usar a URL local efetivamente utilizada
  assert.equal(
    resolveAuthEmailRedirectUrl({
      isProd: false,
      windowOrigin: "http://localhost:3000",
      windowHostname: "localhost",
      envSiteUrl: "",
    }),
    "http://localhost:3000",
    "Desenvolvimento deve respeitar http://localhost:3000 quando usado localmente"
  );
  assert.equal(
    resolveAuthEmailRedirectUrl({
      isProd: false,
      windowOrigin: "http://192.168.1.45:5173",
      windowHostname: "192.168.1.45",
      envSiteUrl: "",
    }),
    "http://192.168.1.45:5173",
    "Desenvolvimento deve respeitar a origem LAN/local efetiva"
  );

  // 4. Parsing de callback PKCE (?code=...)
  const pkce = parseAuthCallbackFromLocation({
    pathname: "/",
    search: "?code=abc-123-pkce",
    hash: "",
  });
  assert.equal(pkce.isCallback, true);
  assert.equal(pkce.code, "abc-123-pkce");
  assert.equal(pkce.error, null);

  // 5. Parsing de callback OTP (?token_hash=...&type=signup)
  const otp = parseAuthCallbackFromLocation({
    pathname: "/auth/callback",
    search: "?token_hash=hash-xyz&type=signup",
    hash: "",
  });
  assert.equal(otp.isCallback, true);
  assert.equal(otp.isCallbackPath, true);
  assert.equal(otp.tokenHash, "hash-xyz");
  assert.equal(otp.otpType, "signup");

  // 6. Parsing de callback Implícito (#access_token=...&type=signup)
  const implicit = parseAuthCallbackFromLocation({
    pathname: "/",
    search: "",
    hash: "#access_token=jwt.token.here&refresh_token=ref123&type=signup",
  });
  assert.equal(implicit.isCallback, true);
  assert.equal(implicit.accessToken, "jwt.token.here");
  assert.equal(implicit.refreshToken, "ref123");
  assert.equal(implicit.authType, "signup");

  // 7. Parsing de erro no callback (#error=access_denied&error_code=otp_expired...)
  const errCb = parseAuthCallbackFromLocation({
    pathname: "/",
    search: "",
    hash: "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
  });
  assert.equal(errCb.isCallback, true);
  assert.equal(errCb.error, "access_denied");
  assert.equal(errCb.errorCode, "otp_expired");

  // 8. Rotas normais do SPA (#/portal-cliente, #/, /entrar) NÃO devem ser tratadas como callback
  const normalRoute = parseAuthCallbackFromLocation({
    pathname: "/",
    search: "",
    hash: "#/portal-cliente",
  });
  assert.equal(normalRoute.isCallback, false);

  // 9. Verificação estrutural do fluxo em código-fonte e SQL
  const supabaseSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/supabase.ts"), "utf8");
  const authCtxSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/AuthContext.tsx"), "utf8");
  const migrationSql = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/20261125000000_functional_fixes_products_profiles.sql"),
    "utf8"
  );

  assert.ok(
    supabaseSrc.includes("emailRedirectTo") &&
      supabaseSrc.includes("getAuthRedirectUrl()") &&
      supabaseSrc.includes("exchangeCodeForSession") &&
      supabaseSrc.includes("verifyOtp"),
    "signUpWithSupabase e completeAuthCallbackFromUrl devem configurar emailRedirectTo e troca de código/OTP"
  );

  assert.ok(
    authCtxSrc.includes("completeAuthCallbackFromUrl") &&
      authCtxSrc.includes("ensureIfMissingClient: true") &&
      authCtxSrc.includes('"/portal-cliente"'),
    "AuthContext deve validar sessão, recuperar/criar perfil sem duplicação e redirecionar para /portal-cliente"
  );

  assert.ok(
    supabaseSrc.includes('{ onConflict: "id" }') &&
      migrationSql.includes("on conflict (id) do update"),
    "Criação/recuperação de perfil deve usar on conflict (id) para impedir perfis duplicados"
  );

  console.log("✅ Todos os testes de confirmação de email e callback passaram com sucesso!");
}

run();
