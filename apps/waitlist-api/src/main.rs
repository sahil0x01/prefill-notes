//! prefill waitlist API.
//!
//! One job: accept an email for the launch list. Stores the email, the product
//! and a plan preference — nothing else. Duplicate signups get the same answer
//! as new ones, so the endpoint can't be used to check who is on the list.

use std::{
    collections::HashMap,
    net::{IpAddr, SocketAddr},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use axum::{
    extract::{ConnectInfo, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions},
    PgPool,
};
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

const RATE_LIMIT: u32 = 5;
const RATE_WINDOW: Duration = Duration::from_secs(10 * 60);
const PRODUCTS: &[&str] = &["notes"];
/// The schema this service owns inside a shared Postgres. One schema per product.
const DEFAULT_SCHEMA: &str = "prefill_notes";

#[derive(Clone)]
struct AppState {
    db: PgPool,
    limiter: Arc<RateLimiter>,
    trust_proxy: bool,
}

/// Fixed-window, in-memory limiter keyed by IP. IPs never touch the database.
#[derive(Default)]
struct RateLimiter {
    hits: Mutex<HashMap<IpAddr, (Instant, u32)>>,
}

impl RateLimiter {
    fn allow(&self, ip: IpAddr) -> bool {
        let now = Instant::now();
        let mut hits = self.hits.lock().unwrap();
        if hits.len() > 10_000 {
            hits.retain(|_, (start, _)| now.duration_since(*start) < RATE_WINDOW);
        }
        let entry = hits.entry(ip).or_insert((now, 0));
        if now.duration_since(entry.0) >= RATE_WINDOW {
            *entry = (now, 0);
        }
        entry.1 += 1;
        entry.1 <= RATE_LIMIT
    }
}

#[derive(Deserialize)]
struct SignupRequest {
    email: String,
    #[serde(default)]
    product: Option<String>,
    #[serde(default)]
    plan: Option<String>,
    /// Honeypot: hidden from people, filled in by naive bots.
    #[serde(default)]
    website: Option<String>,
}

#[derive(Serialize)]
struct ApiResponse {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<&'static str>,
}

fn reject(status: StatusCode, error: &'static str) -> (StatusCode, Json<ApiResponse>) {
    (status, Json(ApiResponse { ok: false, error: Some(error) }))
}

/// Deliberately simple: one @, a non-empty local part, a dotted domain, no
/// whitespace. Real verification happens when the launch email is delivered.
fn normalize_email(raw: &str) -> Option<String> {
    let email = raw.trim().to_lowercase();
    if email.len() > 254 || email.chars().any(char::is_whitespace) {
        return None;
    }
    let (local, domain) = email.split_once('@')?;
    let domain_ok = !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains("..");
    (!local.is_empty() && local.len() <= 64 && domain_ok).then_some(email)
}

fn normalize_plan(raw: Option<&str>) -> Option<&'static str> {
    match raw.map(str::trim).unwrap_or("") {
        "" | "undecided" => Some("undecided"),
        "self-host" => Some("self-host"),
        "hosted" => Some("hosted"),
        _ => None,
    }
}

/// Schema names are interpolated into `CREATE SCHEMA`, so only allow plain identifiers.
fn valid_schema(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase() || c == '_')
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && name.len() <= 63
        && !name.starts_with("pg_")
}

/// Create the schema if it is missing. Checks first, so a role that owns an
/// existing schema but cannot create schemas in the database still starts.
async fn ensure_schema(db: &PgPool, schema: &str) -> anyhow::Result<()> {
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = $1)")
        .bind(schema)
        .fetch_one(db)
        .await?;
    if !exists {
        // Safe: `schema` passed `valid_schema` (lowercase letters, digits, `_`).
        sqlx::query(sqlx::AssertSqlSafe(format!("CREATE SCHEMA \"{schema}\"")))
            .execute(db)
            .await?;
        tracing::info!(schema, "created schema");
    }
    Ok(())
}

fn client_ip(headers: &HeaderMap, peer: SocketAddr, trust_proxy: bool) -> IpAddr {
    if trust_proxy {
        if let Some(ip) = headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next())
            .and_then(|v| v.trim().parse().ok())
        {
            return ip;
        }
    }
    peer.ip()
}

async fn signup(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<SignupRequest>,
) -> (StatusCode, Json<ApiResponse>) {
    if !state.limiter.allow(client_ip(&headers, peer, state.trust_proxy)) {
        return reject(StatusCode::TOO_MANY_REQUESTS, "rate_limited");
    }
    // Pretend success for bots so they don't adapt.
    if req.website.as_deref().is_some_and(|w| !w.trim().is_empty()) {
        return (StatusCode::OK, Json(ApiResponse { ok: true, error: None }));
    }
    let Some(email) = normalize_email(&req.email) else {
        return reject(StatusCode::BAD_REQUEST, "invalid_email");
    };
    let Some(plan) = normalize_plan(req.plan.as_deref()) else {
        return reject(StatusCode::BAD_REQUEST, "invalid_plan");
    };
    let product = req.product.as_deref().unwrap_or("notes");
    if !PRODUCTS.contains(&product) {
        return reject(StatusCode::BAD_REQUEST, "invalid_product");
    }

    let result = sqlx::query(
        "INSERT INTO waitlist (id, email, product, plan) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email, product) DO UPDATE SET plan = CASE
             WHEN EXCLUDED.plan = 'undecided' THEN waitlist.plan
             ELSE EXCLUDED.plan
         END",
    )
    .bind(uuid::Uuid::new_v4())
    .bind(&email)
    .bind(product)
    .bind(plan)
    .execute(&state.db)
    .await;

    match result {
        Ok(_) => {
            tracing::info!(product, plan, "waitlist signup");
            (StatusCode::OK, Json(ApiResponse { ok: true, error: None }))
        }
        Err(err) => {
            tracing::error!(error = %err, "waitlist insert failed");
            reject(StatusCode::INTERNAL_SERVER_ERROR, "server_error")
        }
    }
}

async fn health(State(state): State<AppState>) -> StatusCode {
    match sqlx::query("SELECT 1").execute(&state.db).await {
        Ok(_) => StatusCode::OK,
        Err(_) => StatusCode::SERVICE_UNAVAILABLE,
    }
}

fn router(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/waitlist", post(signup))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    let json_logs = std::env::var("LOG_FORMAT").is_ok_and(|v| v == "json");
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("waitlist_api=info,tower_http=info"));
    if json_logs {
        tracing_subscriber::fmt().json().with_env_filter(filter).init();
    } else {
        tracing_subscriber::fmt().with_env_filter(filter).init();
    }

    let database_url = std::env::var("DATABASE_URL")
        .ok()
        .filter(|v| !v.is_empty())
        .ok_or_else(|| anyhow::anyhow!("DATABASE_URL is not set; point it at the shared Postgres"))?;
    let bind: SocketAddr = std::env::var("BIND_ADDR")
        .unwrap_or_else(|_| "127.0.0.1:8080".into())
        .parse()?;
    let trust_proxy = std::env::var("TRUST_PROXY").is_ok_and(|v| v == "1" || v == "true");

    let schema = std::env::var("DATABASE_SCHEMA").unwrap_or_else(|_| DEFAULT_SCHEMA.into());
    anyhow::ensure!(valid_schema(&schema), "DATABASE_SCHEMA must be a lowercase identifier, got {schema:?}");

    // Every connection resolves unqualified names in this schema only, so the
    // tables and sqlx's own `_sqlx_migrations` never land in `public` or in
    // another product's schema.
    let options = database_url
        .parse::<PgConnectOptions>()?
        .options([("search_path", schema.as_str())]);
    let db = PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(options)
        .await?;
    ensure_schema(&db, &schema).await?;
    sqlx::migrate!("./migrations").run(&db).await?;
    tracing::info!(schema, "migrations applied");

    let state = AppState { db, limiter: Arc::default(), trust_proxy };
    let listener = tokio::net::TcpListener::bind(bind).await?;
    tracing::info!(%bind, "waitlist-api listening");
    axum::serve(listener, router(state).into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emails() {
        assert_eq!(normalize_email("  Ada@Example.COM "), Some("ada@example.com".into()));
        assert_eq!(normalize_email("a@b.co"), Some("a@b.co".into()));
        for bad in ["", "ada", "ada@", "@example.com", "ada@example", "a b@c.com", "a@b@c.com", "a@.com", "a@b..com"] {
            assert_eq!(normalize_email(bad), None, "{bad}");
        }
    }

    #[test]
    fn plans() {
        assert_eq!(normalize_plan(None), Some("undecided"));
        assert_eq!(normalize_plan(Some("self-host")), Some("self-host"));
        assert_eq!(normalize_plan(Some("hosted")), Some("hosted"));
        assert_eq!(normalize_plan(Some("free")), None);
    }

    #[test]
    fn schema_names() {
        for ok in ["prefill_notes", "notes", "_x1"] {
            assert!(valid_schema(ok), "{ok}");
        }
        for bad in ["", "Notes", "1notes", "pg_temp", "a-b", "a\"; DROP", "public.x"] {
            assert!(!valid_schema(bad), "{bad}");
        }
    }

    #[test]
    fn rate_limit() {
        let limiter = RateLimiter::default();
        let ip: IpAddr = "10.0.0.1".parse().unwrap();
        for _ in 0..RATE_LIMIT {
            assert!(limiter.allow(ip));
        }
        assert!(!limiter.allow(ip));
        assert!(limiter.allow("10.0.0.2".parse().unwrap()));
    }
}
