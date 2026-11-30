const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type,authorization" }
});
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const b64 = (bytes) => {
  const data = new Uint8Array(bytes);
  let binary = "";
  for (let offset = 0; offset < data.length; offset += 0x8000) binary += String.fromCharCode(...data.subarray(offset, offset + 0x8000));
  return btoa(binary);
};
async function signingKey(env) {
  if (!env.CATALOG_SIGNING_PRIVATE_KEY_PKCS8_B64) throw new Error("Catalog signing key is not configured");
  const raw = Uint8Array.from(atob(env.CATALOG_SIGNING_PRIVATE_KEY_PKCS8_B64), c => c.charCodeAt(0));
  return crypto.subtle.importKey("pkcs8", raw, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}
async function signedEnvelope(payload, env) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await signingKey(env), bytes);
  return json({ payload: b64(bytes), signature: b64(sig) });
}
function requireAdmin(request, env) {
  const token = request.headers.get("authorization") || "";
  if (!env.ADMIN_TOKEN || token !== `Bearer ${env.ADMIN_TOKEN}`) throw new Error("UNAUTHORIZED");
}
function scoreCandidate(candidate, identity) {
  const text = norm([candidate.title, ...(candidate.tags || []).map(t => t.name)].join(" "));
  const number = norm(identity.modelNumber);
  const code = norm(identity.codename);
  const brand = norm(identity.brand);
  const hasNumber = !!number && text.includes(number);
  const hasCode = !!code && text.includes(code);
  const hasBrand = !!brand && text.includes(brand);
  const exact = hasNumber || hasCode;
  const pixels = Number(candidate.width || 0) * Number(candidate.height || 0);
  const resolution = pixels >= 2500000 ? 20 : pixels >= 1200000 ? 15 : pixels >= 500000 ? 8 : 0;
  const license = ["cc0", "pdm", "by", "by-sa"].includes(String(candidate.license || "").toLowerCase()) ? 10 : 0;
  const photograph = candidate.category === "photograph" ? 10 : 0;
  const secure = String(candidate.url || "").startsWith("https://") ? 5 : 0;
  const matchScore = Math.min(100, (hasBrand ? 15 : 0) + (hasNumber ? 55 : 0) + (hasCode ? 35 : 0) + (exact ? 0 : 0));
  const qualityScore = Math.min(100, resolution + license + photograph + secure + (candidate.width && candidate.height ? 10 : 0) + 45);
  return { matchScore, qualityScore, exactIdentifierPresent: exact, hasBrand };
}
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type,authorization" } });
    const url = new URL(request.url);
    try {
      if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "UMFT Remote Device Image Catalog", version: env.CATALOG_VERSION || "1" });
      if (url.pathname === "/v1/catalog" && request.method === "GET") {
        const { results } = await env.DB.prepare("SELECT brand, model_name, model_number, codename, image_url, image_sha256, image_source, verification_status FROM device_images WHERE verification_status='VERIFIED' ORDER BY brand, model_name LIMIT 3000").all();
        const payload = { catalogVersion: env.CATALOG_VERSION || "1", records: results.map(r => ({ brand: r.brand, modelName: r.model_name, modelNumber: r.model_number, codename: r.codename, imageUrl: r.image_url, imageSha256: r.image_sha256, imageSource: r.image_source, verification: "VERIFIED" })) };
        return await signedEnvelope(payload, env);
      }
      if (url.pathname === "/v1/lookup" && request.method === "GET") {
        const brand = url.searchParams.get("brand") || "";
        const modelNumber = url.searchParams.get("modelNumber") || "";
        const codename = url.searchParams.get("codename") || "";
        if (!brand || !modelNumber || !codename) return json({ error: "brand, exact modelNumber and exact codename are required" }, 400);
        const { results } = await env.DB.prepare("SELECT brand, model_name, model_number, codename, image_url, image_sha256, image_source FROM device_images WHERE verification_status='VERIFIED' AND lower(brand)=lower(?) AND model_number=? AND codename=? LIMIT 2").bind(brand, modelNumber, codename).all();
        if (results.length !== 1) return json({ status: "NO_VERIFIED_EXACT_MATCH" }, 404);
        return json({ status: "VERIFIED", record: results[0] }, 200);
      }
      if (url.pathname === "/v1/discover" && request.method === "GET") {
        const brand = url.searchParams.get("brand") || "";
        const modelName = url.searchParams.get("modelName") || "";
        const modelNumber = url.searchParams.get("modelNumber") || "";
        const codename = url.searchParams.get("codename") || "";
        if (!brand || !modelName || (!modelNumber && !codename)) return json({ error: "Exact device identity is required" }, 400);
        const q = `${brand} ${modelName} ${modelNumber} ${codename} smartphone`;
        const api = new URL("https://api.openverse.org/v1/images/");
        api.searchParams.set("q", q.slice(0, 200)); api.searchParams.set("category", "photograph");
        api.searchParams.set("size", "large"); api.searchParams.set("license", "cc0,by,by-sa,pdm"); api.searchParams.set("page_size", "20");
        const response = await fetch(api, { headers: { "user-agent": "UMFT-DeviceImageCatalog/1.0" } });
        if (!response.ok) return json({ error: "Image discovery provider unavailable", providerStatus: response.status }, 502);
        const data = await response.json();
        const identity = { brand, modelNumber, codename };
        const candidates = (data.results || []).map(c => ({ id: c.id, title: c.title, imageUrl: c.url, thumbnail: c.thumbnail, source: c.source, sourcePageUrl: c.foreign_landing_url, creator: c.creator, license: c.license, licenseUrl: c.license_url, width: c.width, height: c.height, attribution: c.attribution, ...scoreCandidate(c, identity) }))
          .sort((a,b) => (b.matchScore * 0.7 + b.qualityScore * 0.3) - (a.matchScore * 0.7 + a.qualityScore * 0.3));
        return json({ status: "CANDIDATES_ONLY_REQUIRES_REVIEW", candidates });
      }
      if (url.pathname === "/v1/approve" && request.method === "POST") {
        requireAdmin(request, env);
        const body = await request.json();
        const required = ["brand","modelName","modelNumber","codename","imageUrl","imageSha256","imageSource","sourcePageUrl","creator","license","licenseUrl","width","height","matchScore","qualityScore"];
        if (required.some(k => body[k] === undefined || body[k] === null || String(body[k]).trim() === "")) return json({ error: "Missing required provenance or identity field" }, 400);
        if (!String(body.imageUrl).startsWith("https://") || !String(body.sourcePageUrl).startsWith("https://")) return json({ error: "HTTPS URLs required" }, 400);
        if (!/^[a-f0-9]{64}$/i.test(body.imageSha256)) return json({ error: "A verified SHA-256 digest is required" }, 400);
        if (Number(body.matchScore) < 95 || Number(body.qualityScore) < 70) return json({ error: "Candidate score below approval threshold" }, 400);
        if (!body.humanReviewed) return json({ error: "Human review is mandatory before approval" }, 400);
        const id = crypto.randomUUID();
        await env.DB.prepare(`INSERT INTO device_images (id,brand,model_name,model_number,codename,image_url,image_sha256,image_source,source_page_url,creator,license,license_url,width,height,match_score,quality_score,verification_status,verified_by,verified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'VERIFIED', ?, CURRENT_TIMESTAMP) ON CONFLICT(brand,model_number,codename) DO UPDATE SET model_name=excluded.model_name,image_url=excluded.image_url,image_sha256=excluded.image_sha256,image_source=excluded.image_source,source_page_url=excluded.source_page_url,creator=excluded.creator,license=excluded.license,license_url=excluded.license_url,width=excluded.width,height=excluded.height,match_score=excluded.match_score,quality_score=excluded.quality_score,verification_status='VERIFIED',verified_by=excluded.verified_by,verified_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP`).bind(id,body.brand,body.modelName,body.modelNumber,body.codename,body.imageUrl,body.imageSha256,body.imageSource,body.sourcePageUrl,body.creator,body.license,body.licenseUrl,Number(body.width),Number(body.height),Number(body.matchScore),Number(body.qualityScore),String(body.reviewer || "catalog-admin")).run();
        return json({ status: "VERIFIED_AND_SAVED", id });
      }
      return json({ error: "Not found" }, 404);
    } catch (e) {
      if (String(e.message) === "UNAUTHORIZED") return json({ error: "Unauthorized" }, 401);
      return json({ error: "Request failed", detail: String(e.message || e) }, 500);
    }
  }
};
